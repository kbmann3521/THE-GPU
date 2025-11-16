import { NextApiRequest, NextApiResponse } from 'next'
import { createClient } from '@supabase/supabase-js'
import OpenAI from 'openai'

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!
)

const openai = new OpenAI({
  apiKey: process.env.OPENAI_API_KEY,
})

async function createEmbedding(text: string) {
  const response = await fetch('https://api.openai.com/v1/embeddings', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${process.env.OPENAI_API_KEY}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      model: 'text-embedding-3-small',
      input: text,
    }),
  })

  const data = await response.json()
  return data.data[0].embedding
}

async function fetchNewChunks(productId: string, productInfo: any): Promise<any[]> {
  const searchQuery = `${productInfo.brand} ${productInfo.model} ${productInfo.family} ${productInfo.variant} review 2024`

  const extractionPrompt = `
You are a sentiment chunk extractor. Extract exactly 3-7 sentiment chunks about this GPU:
${productInfo.normalized_name}

From recent reviews, forum discussions, and user feedback, extract sentiment fragments in this format:

[
  {
    "source": "reddit|youtube|forum|review",
    "content": "exact quote or paraphrase",
    "category": "thermals|noise|performance|value|reliability",
    "sentiment": 0-100
  }
]

Return ONLY valid JSON array. Extract from the following context:

Context: Recent sentiment about ${productInfo.normalized_name} from ${productInfo.retail}

Requirements:
- Exactly 3-7 chunks (not more, not less unless insufficient data)
- Each chunk must be about THIS specific GPU model variant
- Sentiment: 0-100 where 0=very negative, 100=very positive
- Category must be one of: thermals, noise, performance, value, reliability
- Source must be real (reddit, youtube, forum, review, twitter, etc)
- Content must be specific and verifiable
`

  try {
    const response = await openai.chat.completions.create({
      model: 'gpt-4o',
      messages: [
        {
          role: 'user',
          content: extractionPrompt,
        },
      ],
      temperature: 0,
      response_format: { type: 'json_object' },
    })

    const content = response.choices[0].message.content
    if (!content) return []

    const result = JSON.parse(content)
    return Array.isArray(result) ? result : result.chunks || []
  } catch (error) {
    console.error(`Error fetching chunks for product ${productId}:`, error)
    return []
  }
}

function calculateSentimentOverall(chunks: any[]): number {
  if (chunks.length === 0) return 0

  const categoryWeights: Record<string, number> = {
    performance: 0.3,
    reliability: 0.25,
    thermals: 0.15,
    noise: 0.15,
    value: 0.15,
  }

  const categoryScores: Record<string, { sum: number; count: number }> = {
    performance: { sum: 0, count: 0 },
    reliability: { sum: 0, count: 0 },
    thermals: { sum: 0, count: 0 },
    noise: { sum: 0, count: 0 },
    value: { sum: 0, count: 0 },
  }

  chunks.forEach((chunk) => {
    const category = chunk.category || 'performance'
    if (categoryScores[category]) {
      categoryScores[category].sum += chunk.sentiment || 50
      categoryScores[category].count += 1
    }
  })

  let weightedSum = 0
  let totalWeight = 0

  Object.entries(categoryScores).forEach(([category, data]) => {
    if (data.count > 0) {
      const avg = data.sum / data.count
      const weight = categoryWeights[category] || 0.2
      weightedSum += avg * weight
      totalWeight += weight
    }
  })

  return totalWeight > 0 ? Math.round(weightedSum / totalWeight) : 0
}

function calculateValueScore(product: any, sentimentOverall: number): number {
  // Raw value = based on specs (VRAM, cooler type, features)
  let rawValue = product.vram_gb * 10 // Base value per GB
  if (product.cooler_type === 'triple') rawValue += 20
  else if (product.cooler_type === 'dual') rawValue += 10

  // Sentiment modifier (0-1)
  const sentimentModifier = sentimentOverall / 100

  // Feature bonus
  const featureBonus = (product.special_features?.split(',')?.length || 0) * 1.5

  // Final calculation
  const valueScore = rawValue * sentimentModifier + featureBonus

  return Math.min(100, Math.round(valueScore))
}

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse
) {
  // Only allow POST requests from Vercel Cron
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' })
  }

  // Optional: Add extra security with CRON_SECRET env variable
  const cronSecret = req.headers['x-vercel-cron-secret'] || req.query.secret
  if (process.env.CRON_SECRET && cronSecret !== process.env.CRON_SECRET) {
    return res.status(401).json({ error: 'Unauthorized' })
  }

  try {
    // Fetch all products
    const { data: products, error: productsError } = await supabase
      .from('products')
      .select('*')

    if (productsError || !products) {
      return res.status(500).json({ error: `Failed to fetch products: ${productsError?.message}` })
    }

    let updatedCount = 0
    const results: any[] = []

    // Process each product
    for (const product of products) {
      try {
        // Fetch new chunks
        const newChunks = await fetchNewChunks(product.id, product)

        if (newChunks.length === 0) {
          results.push({ productId: product.id, status: 'no_chunks' })
          continue
        }

        // Create embeddings and insert chunks
        const chunkRows = await Promise.all(
          newChunks.map(async (chunk) => {
            const embedding = await createEmbedding(chunk.content)
            return {
              product_id: product.id,
              source: chunk.source,
              content: chunk.content,
              category: chunk.category,
              sentiment: chunk.sentiment,
              embedding,
            }
          })
        )

        const { error: insertError } = await supabase
          .from('gpu_sentiment_chunks')
          .insert(chunkRows)

        if (insertError) throw insertError

        // Fetch all chunks for this product (to recalculate)
        const { data: allChunks, error: fetchError } = await supabase
          .from('gpu_sentiment_chunks')
          .select('*')
          .eq('product_id', product.id)

        if (fetchError || !allChunks) throw fetchError

        // Calculate scores
        const sentimentOverall = calculateSentimentOverall(allChunks)
        const sentimentValueScore = calculateValueScore(product, sentimentOverall)

        // Upsert sentiment summary
        const { error: updateError } = await supabase
          .from('gpu_sentiment')
          .upsert(
            [
              {
                product_id: product.id,
                sentiment_overall: sentimentOverall,
                sentiment_value_score: sentimentValueScore,
                sentiment_reliability_score: Math.round(
                  allChunks.filter((c) => c.category === 'reliability').reduce((sum, c) => sum + c.sentiment, 0) /
                    Math.max(allChunks.filter((c) => c.category === 'reliability').length, 1)
                ),
                sentiment_cooling_score: Math.round(
                  allChunks.filter((c) => c.category === 'thermals').reduce((sum, c) => sum + c.sentiment, 0) /
                    Math.max(allChunks.filter((c) => c.category === 'thermals').length, 1)
                ),
                sentiment_noise_score: Math.round(
                  allChunks.filter((c) => c.category === 'noise').reduce((sum, c) => sum + c.sentiment, 0) /
                    Math.max(allChunks.filter((c) => c.category === 'noise').length, 1)
                ),
                sentiment_performance_score: Math.round(
                  allChunks.filter((c) => c.category === 'performance').reduce((sum, c) => sum + c.sentiment, 0) /
                    Math.max(allChunks.filter((c) => c.category === 'performance').length, 1)
                ),
                updated_at: new Date().toISOString(),
              },
            ],
            { onConflict: 'product_id' }
          )

        if (updateError) throw updateError

        updatedCount++
        results.push({
          productId: product.id,
          productName: product.normalized_name,
          status: 'updated',
          chunksAdded: newChunks.length,
          sentimentOverall,
          sentimentValueScore,
        })
      } catch (error: any) {
        results.push({
          productId: product.id,
          status: 'error',
          error: error.message,
        })
      }
    }

    return res.status(200).json({
      success: true,
      updatedCount,
      totalProducts: products.length,
      results,
      timestamp: new Date().toISOString(),
    })
  } catch (error: any) {
    console.error('Cron job error:', error)
    return res.status(500).json({
      error: error.message || 'Cron job failed',
      timestamp: new Date().toISOString(),
    })
  }
}

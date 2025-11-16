import { NextApiRequest, NextApiResponse } from 'next'
import { createClient } from '@supabase/supabase-js'
import { OpenAI } from 'openai'

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!
)

const openai = new OpenAI({
  apiKey: process.env.OPENAI_API_KEY,
})

function cleanTextContent(text: string | null | undefined): string {
  if (!text) return ''

  let cleaned = text

  if (typeof cleaned === 'string') {
    cleaned = cleaned
      .replace(/^\[/, '')
      .replace(/\]$/, '')
      .replace(/^"/, '')
      .replace(/"$/, '')
      .replace(/\\"/g, '"')
      .split(',')
      .map(item => item.replace(/^["']|["']$/g, '').trim())
      .filter(item => item.length > 0)
      .join(', ')
  }

  return cleaned
}

const SUMMARIZATION_PROMPT = `You are an expert GPU sentiment analyzer.

You have been given:
1. Product identity (brand, model, family, variant, etc)
2. A list of raw user sentiment chunks from forums, reviews, and communities

Your job is to synthesize these chunks into:
- Overall sentiment score (0-100)
- Specific scores for: value, reliability, cooling, noise, performance, user_satisfaction, ai_confidence
- Pros (max 5, separated by comma)
- Cons (max 5, separated by comma)
- Summary (1-2 sentences)
- Recommended uses
- Boolean flags: best_for_1080p, best_for_1440p, best_for_4k, thermals_hot, noise_loud
- Competitors (array of similar GPUs)
- Better value alternatives (array of GPUs)

Analyze the sentiment chunks to extract patterns and trends.
Be conservative with scores — only assign high scores if sentiment clearly supports it.
Flag thermals_hot=true only if multiple chunks mention heat.
Flag noise_loud=true only if multiple chunks mention excessive noise.

IMPORTANT: For "pros" and "cons", provide plain text without any brackets, quotes, or array formatting.
Use comma separators only. Example: "Excellent cooling, Reliable performance, Good value for money"

Product: {{PRODUCT_IDENTITY}}

Sentiment chunks:
{{CHUNKS}}

Return a JSON object with these exact fields:
{
  "sentiment_overall": 0-100,
  "sentiment_value_score": 0-100,
  "sentiment_reliability_score": 0-100,
  "sentiment_cooling_score": 0-100,
  "sentiment_noise_score": 0-100,
  "sentiment_performance_score": 0-100,
  "sentiment_user_satisfaction": 0-100,
  "sentiment_ai_confidence": 0-100,
  "pros": "comma-separated plain text without brackets or quotes",
  "cons": "comma-separated plain text without brackets or quotes",
  "summary": "1-2 sentences",
  "recommended_uses": "description",
  "best_for_1080p": boolean,
  "best_for_1440p": boolean,
  "best_for_4k": boolean,
  "thermals_hot": boolean,
  "noise_loud": boolean,
  "competitors": ["gpu1", "gpu2"],
  "better_value_alternatives": ["gpu1", "gpu2"]
}`

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse
) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' })
  }

  try {
    const { productId } = req.body

    if (!productId) {
      return res.status(400).json({ error: 'Product ID is required' })
    }

    // Fetch product
    const { data: product, error: productError } = await supabase
      .from('products')
      .select('*')
      .eq('id', productId)
      .single()

    if (productError || !product) {
      return res.status(404).json({ error: 'Product not found' })
    }

    // Fetch chunks
    const { data: chunks, error: chunksError } = await supabase
      .from('gpu_sentiment_chunks')
      .select('*')
      .eq('product_id', productId)

    if (chunksError) {
      return res.status(500).json({ error: `Chunks fetch error: ${chunksError.message}` })
    }

    if (!chunks || chunks.length === 0) {
      return res.status(400).json({ error: 'No sentiment chunks found for this product' })
    }

    const productIdentity = `Brand: ${product.brand}, Model: ${product.model}, Family: ${product.family}, Variant: ${product.variant}, VRAM: ${product.vram_gb}GB, Cooler: ${product.cooler_type}`

    const chunksText = chunks
      .map(
        (chunk) =>
          `[${chunk.source}] ${chunk.content} (sentiment: ${chunk.sentiment}, category: ${chunk.category})`
      )
      .join('\n')

    const prompt = SUMMARIZATION_PROMPT.replace('{{PRODUCT_IDENTITY}}', productIdentity).replace(
      '{{CHUNKS}}',
      chunksText
    )

    // Call OpenAI
    const response = await openai.chat.completions.create({
      model: 'gpt-4-turbo',
      messages: [
        {
          role: 'user',
          content: prompt,
        },
      ],
      temperature: 0.3,
      response_format: { type: 'json_object' },
    })

    const content = response.choices[0].message.content
    if (!content) {
      return res.status(500).json({ error: 'No response from OpenAI' })
    }

    const summary = JSON.parse(content)

    const cleanedPros = cleanTextContent(summary.pros)
    const cleanedCons = cleanTextContent(summary.cons)

    // Upsert sentiment summary
    const { data: sentimentData, error: sentimentError } = await supabase
      .from('gpu_sentiment')
      .upsert(
        [
          {
            product_id: productId,
            sentiment_overall: summary.sentiment_overall,
            sentiment_value_score: summary.sentiment_value_score,
            sentiment_reliability_score: summary.sentiment_reliability_score,
            sentiment_cooling_score: summary.sentiment_cooling_score,
            sentiment_noise_score: summary.sentiment_noise_score,
            sentiment_performance_score: summary.sentiment_performance_score,
            sentiment_user_satisfaction: summary.sentiment_user_satisfaction,
            sentiment_ai_confidence: summary.sentiment_ai_confidence,
            pros: cleanedPros,
            cons: cleanedCons,
            summary: summary.summary,
            recommended_uses: summary.recommended_uses,
            best_for_1080p: summary.best_for_1080p,
            best_for_1440p: summary.best_for_1440p,
            best_for_4k: summary.best_for_4k,
            thermals_hot: summary.thermals_hot,
            noise_loud: summary.noise_loud,
            competitors: summary.competitors,
            better_value_alternatives: summary.better_value_alternatives,
          },
        ],
        { onConflict: 'product_id' }
      )
      .select()
      .single()

    if (sentimentError) {
      return res.status(500).json({ error: `Sentiment insert error: ${sentimentError.message}` })
    }

    return res.status(200).json({
      success: true,
      productId,
      summary: sentimentData,
    })
  } catch (error: any) {
    console.error('Summarization error:', error)
    return res.status(500).json({ error: error.message || 'Summarization failed' })
  }
}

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

interface ProductData {
  url: string
  brand: string
  model: string
  family: string
  variant: string
  vram_gb: number
  cooler_type: string
  product_title: string
  retailer: string
  special_features: string
  normalized_name: string
}

interface ChunkData {
  source: string
  content: string
  category: string
  sentiment: number
}

interface IngestionResult {
  product: ProductData
  chunks: ChunkData[]
}

const INGESTION_PROMPT = `You are an expert GPU identification and sentiment-ingestion system.

Your job is to do two things ONLY:

1. Extract the EXACT product identity for the GPU at this URL:
   {{URL}}

2. Collect raw sentiment fragments from the internet (using web_search)
   about THIS EXACT GPU model ONLY.

DO NOT mix data from other variants or similar GPUs.
DO NOT guess specs — use ONLY explicit info found via web_search.
DO NOT produce a final summary (that is a separate task).

---

# PART 1 — IDENTIFY THE GPU (for products table)

Extract ONLY the following fields:

- url: The URL provided
- brand: GPU manufacturer (NVIDIA, AMD, Intel)
- model: GPU model (e.g., "RTX 3060", "RTX 4070 Ti", "RX 7700")
- family: The product line/series from the manufacturer. MUST be one of: Ventus, Twin Edge, Eagle, Windforce, Aero ITX, Phoenix, TUF, ROG Strix, XLR8, Revel, Uprising, Epic-X, AMP, AMP White, Vision, XC, XC Black, NB, BattleAx, iChill, EX, EXOC, SG, Ultra, White Edition, Sakura, Cute Edition. If none match, use "Standard".
- variant: Product variant/edition (e.g., "OC", "LHR", "Dual OC"). If none specified, use "Standard".
- vram_gb: Integer VRAM in GB (must be a number, e.g., 6, 8, 12, 16)
- cooler_type: MUST be one of: "single", "dual", or "trio" (based on fan count)
- product_title: Full product name/title from the website
- retailer: Store/website name (e.g., "BestBuy", "Newegg", "Walmart")
- special_features: Cooling/tech features. MUST be one of: IceStorm, IceStorm 2.0, FireStorm Software, FREEZE Fan Stop, Active Fan Control, Axial-Tech Fans, 0dB Technology, MaxContact, AURA Sync RGB, Dual BIOS, Torx Fan 3.0, Torx Fan 4.0, Twin Frozr, Zero Frozr, TRI FROZR 2, Core Pipe, Mystic Light RGB, Windforce Cooling, Alternate Spinning, 3D Active Fan, Screen Cooling, RGB Fusion, EPIC-X RGB, iGame Center, FrostBlade Fans, None. If multiple features apply, list them comma-separated.
- normalized_name: Combine brand + model + family + variant (e.g., "MSI RTX 3060 Ventus OC")

CRITICAL: Do NOT return null for any field. Use sensible defaults:
- If family cannot be identified, use "Standard"
- If variant is not specified, use "Standard"
- If cooler_type cannot be determined, use "dual"
- If special_features cannot be identified, use "None"

---

# PART 2 — RAW SENTIMENT CHUNKS (for gpu_sentiment_chunks)

Generate 10–30 short fragments of real user sentiment from:

- Reddit
- YouTube reviews
- PCPartPicker comments
- BestBuy/Newegg review snippets
- Tech forums (LTT, Tom's Hardware)
- X/Twitter commentary (if relevant)

Each chunk must be structured:

{
  "source": "",
  "content": "",
  "category": "thermals|noise|reliability|performance|value",
  "sentiment": 0–100
}

Make them short (1–3 sentences).
NO final analysis or scoring.

---

# OUTPUT (JSON ONLY)

{
  "product": {
    "url": "",
    "brand": "",
    "model": "",
    "family": "",
    "variant": "",
    "vram_gb": 0,
    "cooler_type": "dual",
    "product_title": "",
    "retailer": "",
    "special_features": "",
    "normalized_name": ""
  },
  "chunks": [
    {
      "source": "",
      "content": "",
      "category": "",
      "sentiment": 0
    }
  ]
}`

async function embedText(text: string): Promise<number[]> {
  const response = await openai.embeddings.create({
    model: 'text-embedding-3-small',
    input: text,
  })
  return response.data[0].embedding
}

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse
) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' })
  }

  try {
    const { url } = req.body

    if (!url) {
      return res.status(400).json({ error: 'URL is required' })
    }

    // Call OpenAI with ingestion prompt
    const prompt = INGESTION_PROMPT.replace('{{URL}}', url)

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

    const result: IngestionResult = JSON.parse(content)

    // Insert product
    const { data: productData, error: productError } = await supabase
      .from('products')
      .insert([
        {
          url,
          ...result.product,
        },
      ])
      .select()
      .single()

    if (productError) {
      return res.status(500).json({ error: `Product insert error: ${productError.message}` })
    }

    const productId = productData.id

    // Insert chunks with embeddings
    const chunksWithEmbeddings = await Promise.all(
      result.chunks.map(async (chunk) => {
        const embedding = await embedText(chunk.content)
        return {
          product_id: productId,
          source: chunk.source,
          content: chunk.content,
          category: chunk.category,
          sentiment: chunk.sentiment,
          embedding,
        }
      })
    )

    const { error: chunksError } = await supabase
      .from('gpu_sentiment_chunks')
      .insert(chunksWithEmbeddings)

    if (chunksError) {
      return res.status(500).json({ error: `Chunks insert error: ${chunksError.message}` })
    }

    return res.status(200).json({
      success: true,
      productId,
      chunksCount: result.chunks.length,
      product: result.product,
    })
  } catch (error: any) {
    console.error('Ingestion error:', error)
    return res.status(500).json({ error: error.message || 'Ingestion failed' })
  }
}

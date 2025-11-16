// pages/api/ingest.ts
import { NextApiRequest, NextApiResponse } from 'next'
import { createClient } from '@supabase/supabase-js'
import { OpenAI } from 'openai'

const openai = new OpenAI({
  apiKey: process.env.OPENAI_API_KEY,
})
const openaiKey = process.env.OPENAI_API_KEY!

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!
)

interface ProductData {
  url: string
  brand: string | null
  model: string | null
  family: string | null
  variant: string | null
  vram_gb: number | null
  cooler_type: string | null
  product_title: string | null
  retailer: string | null
  special_features: string | null
  normalized_name: string | null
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

const INGESTION_PROMPT = `
You are an expert GPU identification and sentiment-ingestion system.

Your job is to do two things ONLY:

1. Extract the EXACT product identity for the GPU at this URL:
   {{URL}}

2. Collect raw sentiment fragments from the internet (via web_search)
   ONLY about this exact GPU (same brand + model + family + variant).

You MUST confirm that each sentiment chunk applies ONLY to the exact product and not a different SKU.

---

# PART 1 — IDENTIFY THE GPU (ANTI-HALLUCINATION RULES)

Extract ONLY the following fields by reading the ACTUAL page content:

- brand: AIB manufacturer (MSI, ASUS, Zotac, Gigabyte, EVGA)
- model: GPU core model only (e.g., "RTX 3060", "RTX 4070 Ti")

- family: MUST match EXACTLY on the page. Do NOT infer. Acceptable values:
  Ventus, Twin Edge, Eagle, Windforce, Aero ITX, Phoenix, TUF, ROG Strix,
  XLR8, Revel, Uprising, Epic-X, AMP, AMP White, Vision, XC, XC Black,
  NB, BattleAx, iChill, EX, EXOC, SG, Ultra, White Edition, Sakura, Cute Edition.
  ⚠️ ANTI-HALLUCINATION: If the detected family name does not appear EXACTLY in the product title or specs from the page, return null.
  ⚠️ ANTI-HALLUCINATION: Never use general knowledge or common naming patterns. Only use content VERIFIED by web_search.

- variant: e.g., OC, LHR, White Edition, Black Edition, Super.
  ⚠️ ANTI-HALLUCINATION: Only include if EXPLICITLY stated in product title or specs. Never assume. Return null if absent.

- vram_gb: Integer VRAM (6, 8, 12, 16). Must be stated on page.
- cooler_type: Determine ONLY from explicit evidence (fan count in images or specs).
  ⚠️ ANTI-HALLUCINATION: If you detect 3 fans or "3X"/"Triple", use "triple".
  ⚠️ ANTI-HALLUCINATION: If you detect 2 fans or "2X"/"Dual", use "dual".
  ⚠️ ANTI-HALLUCINATION: If you detect 1 fan or "Single", use "single".
  ⚠️ ANTI-HALLUCINATION: NEVER default to "dual" if uncertain. Return null instead.

- product_title: Full product name from the page. Copy exactly.
- retailer: Domain of the store (e.g., "bestbuy.com", "newegg.com")
- special_features: Comma-separated list of features that EXPLICITLY appear on the page.
  ⚠️ ANTI-HALLUCINATION: Only include special_features if they are EXPLICITLY listed on the retailer page.
  ⚠️ ANTI-HALLUCINATION: Never include features solely because they are typically associated with the brand (e.g., never assume Windforce features if not listed).
  Acceptable features:
  IceStorm, IceStorm 2.0, FireStorm Software, FREEZE Fan Stop, Active Fan Control,
  Axial-Tech Fans, 0dB Technology, MaxContact, AURA Sync RGB, Dual BIOS,
  Torx Fan 3.0, Torx Fan 4.0, Twin Frozr, Zero Frozr, TRI FROZR 2, Core Pipe,
  Mystic Light RGB, Windforce Cooling, Alternate Spinning, 3D Active Fan,
  Screen Cooling, RGB Fusion, EPIC-X RGB, iGame Center, FrostBlade Fans.
  Return null if none appear on the page.

- normalized_name:
  Combine brand + model + family + variant (omit nulls).
  Example: "MSI RTX 3060 Ventus 2X OC"

---

# PART 2 — RAW SENTIMENT CHUNKS (for gpu_sentiment_chunks)

Generate 10–30 fragments from:
- Reddit
- YouTube comments
- PCPartPicker
- BestBuy/Newegg reviews
- Tech forums

Each chunk:

{
  "source": "",
  "content": "",
  "category": "thermals|noise|performance|value|reliability",
  "sentiment": 0–100
}

NO final summary.

---

# FINAL OUTPUT (JSON ONLY)

{
  "product": {
    "url": "",
    "brand": "",
    "model": "",
    "family": "",
    "variant": "",
    "vram_gb": 0,
    "cooler_type": "",
    "product_title": "",
    "retailer": "",
    "special_features": "",
    "normalized_name": ""
  },
  "chunks": []
}
`

async function createEmbedding(text: string) {
  const response = await fetch("https://api.openai.com/v1/embeddings", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${openaiKey}`,
    },
    body: JSON.stringify({
      model: "text-embedding-3-small",
      input: text,
    }),
  })

  const data = await response.json()
  return data.data[0].embedding
}

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse
) {
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed" })
  }

  try {
    const { url } = req.body
    if (!url) return res.status(400).json({ error: "URL is required" })

    const prompt = INGESTION_PROMPT.replace("{{URL}}", url)

    // Call OpenAI Responses API with web_search tool enabled for accurate product identification
    const responsesResponse = await fetch("https://api.openai.com/v1/responses", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${openaiKey}`,
      },
      body: JSON.stringify({
        model: "gpt-4o",
        tools: [{ type: "web_search" }],
        input: [
          {
            role: "user",
            content: [{ type: "input_text", text: prompt }],
          },
        ],
        max_output_tokens: 2000,
        temperature: 0,
        response_format: { type: "json_object" },
      }),
    })

    if (!responsesResponse.ok) {
      const errorData = await responsesResponse.json()
      console.error("Responses API error:", errorData)
      return res.status(500).json({ error: `OpenAI Responses API error: ${responsesResponse.statusText}` })
    }

    const responsesData = await responsesResponse.json()
    const content = responsesData.output_text
    if (!content) {
      return res.status(500).json({ error: "No response from OpenAI" })
    }

    let output: IngestionResult
    try {
      output = JSON.parse(content)
    } catch (e: any) {
      console.error("JSON parse error:", e, "content:", content)
      return res.status(500).json({ error: `Invalid JSON from model: ${e.message}` })
    }

    if (!output.product || !output.chunks) {
      console.error("Missing product or chunks in response:", output)
      return res.status(500).json({ error: "Missing product or chunks in response" })
    }

    // Insert product record
    const { data: product, error: prodErr } = await supabase
      .from("products")
      .insert([
        {
          url,
          ...output.product,
        },
      ])
      .select()
      .single()

    if (prodErr)
      return res.status(500).json({ error: `Product insert error: ${prodErr.message}` })

    const productId = product.id

    // Insert sentiment chunks with embeddings
    const chunkRows = await Promise.all(
      output.chunks.map(async (chunk) => {
        const embedding = await createEmbedding(chunk.content)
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

    const { error: chunkErr } = await supabase
      .from("gpu_sentiment_chunks")
      .insert(chunkRows)

    if (chunkErr)
      return res.status(500).json({ error: `Chunk insert error: ${chunkErr.message}` })

    return res.status(200).json({
      success: true,
      productId,
      chunksInserted: chunkRows.length,
      product: output.product,
      debug: {
        prompt: prompt,
        openaiResponse: output,
      },
    })
  } catch (error: any) {
    console.error("Ingest Error:", error)
    return res.status(500).json({ error: error.message || "Unknown error" })
  }
}

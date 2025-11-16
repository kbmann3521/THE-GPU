import { NextApiRequest, NextApiResponse } from 'next'
import { createClient } from '@supabase/supabase-js'

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!
)

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse
) {
  if (req.method !== 'GET') {
    return res.status(405).json({ error: 'Method not allowed' })
  }

  try {
    const { limit = 50 } = req.query

    // Fetch products with their sentiment summaries
    const { data: products, error: productsError } = await supabase
      .from('products')
      .select(`
        id,
        url,
        brand,
        model,
        family,
        variant,
        normalized_name,
        created_at,
        gpu_sentiment (
          id,
          sentiment_overall,
          updated_at
        )
      `)
      .order('created_at', { ascending: false })
      .limit(parseInt(limit as string, 10))

    if (productsError) {
      return res.status(500).json({ error: `Products fetch error: ${productsError.message}` })
    }

    // Format logs
    const logs = (products || []).map((product) => {
      const sentiment = product.gpu_sentiment && product.gpu_sentiment.length > 0 ? product.gpu_sentiment[0] : null
      return {
        productId: product.id,
        productName: product.normalized_name || `${product.brand} ${product.model}`,
        url: product.url,
        ingestedAt: product.created_at,
        summarizedAt: sentiment?.updated_at || null,
        sentimentScore: sentiment?.sentiment_overall || null,
        status: sentiment ? 'summarized' : 'ingested',
      }
    })

    return res.status(200).json({
      success: true,
      logs,
      total: logs.length,
    })
  } catch (error: any) {
    console.error('Logs fetch error:', error)
    return res.status(500).json({ error: error.message || 'Failed to fetch logs' })
  }
}

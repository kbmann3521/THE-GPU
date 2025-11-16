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
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' })
  }

  try {
    // Delete in order to respect foreign key constraints
    // First delete sentiment chunks (references products)
    const { error: chunksError } = await supabase
      .from('gpu_sentiment_chunks')
      .delete()
      .neq('id', '00000000-0000-0000-0000-000000000000')

    if (chunksError) {
      return res.status(500).json({ error: `Failed to delete chunks: ${chunksError.message}` })
    }

    // Delete sentiment summaries (references products)
    const { error: sentimentError } = await supabase
      .from('gpu_sentiment')
      .delete()
      .neq('id', '00000000-0000-0000-0000-000000000000')

    if (sentimentError) {
      return res.status(500).json({ error: `Failed to delete sentiment: ${sentimentError.message}` })
    }

    // Delete products
    const { error: productsError } = await supabase
      .from('products')
      .delete()
      .neq('id', '00000000-0000-0000-0000-000000000000')

    if (productsError) {
      return res.status(500).json({ error: `Failed to delete products: ${productsError.message}` })
    }

    return res.status(200).json({
      success: true,
      message: 'All data cleared successfully',
    })
  } catch (error: any) {
    console.error('Clear data error:', error)
    return res.status(500).json({ error: error.message || 'Failed to clear data' })
  }
}

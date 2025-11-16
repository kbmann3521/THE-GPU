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
  if (req.method !== 'DELETE') {
    return res.status(405).json({ error: 'Method not allowed' })
  }

  try {
    const { productId } = req.query

    if (!productId || typeof productId !== 'string') {
      return res.status(400).json({ error: 'Product ID is required' })
    }

    // Delete sentiment chunks first (they reference gpu_sentiment)
    const { error: chunksError } = await supabase
      .from('gpu_sentiment_chunks')
      .delete()
      .eq('product_id', productId)

    if (chunksError) {
      console.error('Error deleting sentiment chunks:', chunksError)
      return res.status(500).json({ error: 'Failed to delete sentiment chunks' })
    }

    // Delete sentiment record
    const { error: sentimentError } = await supabase
      .from('gpu_sentiment')
      .delete()
      .eq('product_id', productId)

    if (sentimentError) {
      console.error('Error deleting sentiment:', sentimentError)
      return res.status(500).json({ error: 'Failed to delete sentiment data' })
    }

    // Delete the product
    const { error: productError } = await supabase
      .from('products')
      .delete()
      .eq('id', productId)

    if (productError) {
      console.error('Error deleting product:', productError)
      return res.status(500).json({ error: 'Failed to delete product' })
    }

    return res.status(200).json({
      success: true,
      message: `Product and associated data deleted successfully`,
    })
  } catch (error: any) {
    console.error('Delete product error:', error)
    return res.status(500).json({ error: error.message || 'Internal server error' })
  }
}

import React, { useState, useEffect } from 'react'
import { createClient } from '@supabase/supabase-js'
import styles from '@/styles/products.module.css'

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
)

interface Product {
  id: string
  normalized_name: string
  brand: string
  model: string
  family: string
  variant: string
  vram_gb: number
  cooler_type: string
  retailer: string | null
  url: string
  created_at: string
  gpu_sentiment: Array<{
    sentiment_overall: number
    sentiment_value_score: number
    sentiment_reliability_score: number
    sentiment_cooling_score: number
    sentiment_noise_score: number
    sentiment_performance_score: number
    sentiment_user_satisfaction: number
    sentiment_ai_confidence: number
    pros: string
    cons: string
    summary: string
    recommended_uses: string
    best_for_1080p: boolean
    best_for_1440p: boolean
    best_for_4k: boolean
    thermals_hot: boolean
    noise_loud: boolean
  }>
}

function ScoreBar({ value, label }: { value: number; label: string }) {
  return (
    <div className={styles.scoreBar}>
      <label className={styles.scoreLabel}>{label}</label>
      <div className={styles.scoreContainer}>
        <div
          className={styles.scoreValue}
          style={{
            width: `${value}%`,
            backgroundColor: value > 70 ? '#4caf50' : value > 50 ? '#ff9800' : '#f44336',
          }}
        />
      </div>
      <span className={styles.scoreNumber}>{value}</span>
    </div>
  )
}

export default function ProductsPage() {
  const [products, setProducts] = useState<Product[]>([])
  const [loading, setLoading] = useState(true)
  const [selectedProduct, setSelectedProduct] = useState<Product | null>(null)

  useEffect(() => {
    fetchProducts()
  }, [])

  const fetchProducts = async () => {
    try {
      const { data, error } = await supabase
        .from('products')
        .select(`
          id,
          normalized_name,
          brand,
          model,
          family,
          variant,
          vram_gb,
          cooler_type,
          retailer,
          url,
          created_at,
          gpu_sentiment (
            sentiment_overall,
            sentiment_value_score,
            sentiment_reliability_score,
            sentiment_cooling_score,
            sentiment_noise_score,
            sentiment_performance_score,
            sentiment_user_satisfaction,
            sentiment_ai_confidence,
            pros,
            cons,
            summary,
            recommended_uses,
            best_for_1080p,
            best_for_1440p,
            best_for_4k,
            thermals_hot,
            noise_loud
          )
        `)
        .order('created_at', { ascending: false })

      if (error) throw error
      setProducts((data as Product[]) || [])
    } catch (error) {
      console.error('Failed to fetch products:', error)
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className={styles.container}>
      <div className={styles.header}>
        <h1 className={styles.title}>GPU Intelligence Database</h1>
        <p className={styles.subtitle}>Sentiment-driven GPU reviews</p>
      </div>

      <div className={styles.content}>
        {loading ? (
          <div className={styles.loading}>Loading products...</div>
        ) : products.length === 0 ? (
          <div className={styles.empty}>No GPUs analyzed yet</div>
        ) : (
          <div className={styles.productsList}>
            {products.map((product) => {
              const sentiment = product.gpu_sentiment[0]
              const hasSentiment = !!sentiment

              return (
                <div
                  key={product.id}
                  className={styles.productCard}
                  onClick={() => setSelectedProduct(product)}
                >
                  <div className={styles.cardHeader}>
                    <div>
                      <h3 className={styles.productName}>{product.normalized_name}</h3>
                      <p className={styles.productSpecs}>
                        {product.vram_gb}GB • {product.cooler_type} • {product.family}
                      </p>
                      {product.retailer && (
                        <p className={styles.retailerName}>{product.retailer}</p>
                      )}
                    </div>
                    {hasSentiment && (
                      <div className={styles.trustScore}>
                        <div className={styles.scoreCircle}>
                          <span className={styles.scoreText}>{sentiment.sentiment_value_score}</span>
                        </div>
                        <p className={styles.scoreLabel}>Value Score</p>
                      </div>
                    )}
                  </div>

                  {hasSentiment && (
                    <div className={styles.cardBody}>
                      <p className={styles.summary}>{sentiment.summary}</p>
                      <div className={styles.flags}>
                        {sentiment.best_for_1080p && (
                          <span className={`${styles.flag} ${styles.positive}`}>Best for 1080p</span>
                        )}
                        {sentiment.best_for_1440p && (
                          <span className={`${styles.flag} ${styles.positive}`}>Best for 1440p</span>
                        )}
                        {sentiment.best_for_4k && (
                          <span className={`${styles.flag} ${styles.positive}`}>Best for 4K</span>
                        )}
                        {sentiment.thermals_hot && (
                          <span className={`${styles.flag} ${styles.warning}`}>Runs Hot</span>
                        )}
                        {sentiment.noise_loud && (
                          <span className={`${styles.flag} ${styles.warning}`}>Noisy</span>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        )}
      </div>

      {selectedProduct && (
        <div className={styles.modalOverlay} onClick={() => setSelectedProduct(null)}>
          <div className={styles.modal} onClick={(e) => e.stopPropagation()}>
            <button className={styles.closeButton} onClick={() => setSelectedProduct(null)}>
              ✕
            </button>

            <div className={styles.modalHeader}>
              <div>
                <h2 className={styles.modalTitle}>{selectedProduct.normalized_name}</h2>
                {selectedProduct.retailer && (
                  <p className={styles.modalRetailer}>{selectedProduct.retailer}</p>
                )}
              </div>
              {selectedProduct.gpu_sentiment[0] && (
                <div className={styles.modalScoreCircle}>
                  <span className={styles.modalScoreValue}>
                    {selectedProduct.gpu_sentiment[0].sentiment_value_score}
                  </span>
                  <span className={styles.modalScoreLabel}>Value</span>
                </div>
              )}
            </div>

            {selectedProduct.gpu_sentiment[0] ? (
              <>
                <div className={styles.specs}>
                  <div className={styles.specItem}>
                    <span className={styles.specLabel}>VRAM</span>
                    <span className={styles.specValue}>{selectedProduct.vram_gb}GB</span>
                  </div>
                  <div className={styles.specItem}>
                    <span className={styles.specLabel}>Cooler</span>
                    <span className={styles.specValue}>{selectedProduct.cooler_type}</span>
                  </div>
                  <div className={styles.specItem}>
                    <span className={styles.specLabel}>Family</span>
                    <span className={styles.specValue}>{selectedProduct.family}</span>
                  </div>
                  {selectedProduct.variant && (
                    <div className={styles.specItem}>
                      <span className={styles.specLabel}>Variant</span>
                      <span className={styles.specValue}>{selectedProduct.variant}</span>
                    </div>
                  )}
                </div>

                <div className={styles.summarySection}>
                  <p className={styles.summaryText}>{selectedProduct.gpu_sentiment[0].summary}</p>
                </div>

                <div className={styles.scoreSection}>
                  <h3 className={styles.scoreTitle}>Performance Scores</h3>
                  <ScoreBar
                    label="Overall"
                    value={selectedProduct.gpu_sentiment[0].sentiment_overall}
                  />
                  <ScoreBar
                    label="Performance"
                    value={selectedProduct.gpu_sentiment[0].sentiment_performance_score}
                  />
                  <ScoreBar
                    label="Reliability"
                    value={selectedProduct.gpu_sentiment[0].sentiment_reliability_score}
                  />
                  <ScoreBar
                    label="User Satisfaction"
                    value={selectedProduct.gpu_sentiment[0].sentiment_user_satisfaction}
                  />
                </div>

                <div className={styles.scoreSection}>
                  <h3 className={styles.scoreTitle}>Physical Characteristics</h3>
                  <ScoreBar
                    label="Cooling"
                    value={selectedProduct.gpu_sentiment[0].sentiment_cooling_score}
                  />
                  <ScoreBar
                    label="Noise"
                    value={selectedProduct.gpu_sentiment[0].sentiment_noise_score}
                  />
                </div>

                <div className={styles.scoreSection}>
                  <h3 className={styles.scoreTitle}>Value & Confidence</h3>
                  <ScoreBar
                    label="Value Score"
                    value={selectedProduct.gpu_sentiment[0].sentiment_value_score}
                  />
                  <ScoreBar
                    label="AI Confidence"
                    value={selectedProduct.gpu_sentiment[0].sentiment_ai_confidence}
                  />
                </div>

                <div className={styles.performanceFlags}>
                  <h3 className={styles.flagsTitle}>Performance Tiers</h3>
                  <div className={styles.flagsGrid}>
                    {selectedProduct.gpu_sentiment[0].best_for_1080p && (
                      <span className={`${styles.flag} ${styles.positive}`}>✓ Best for 1080p</span>
                    )}
                    {selectedProduct.gpu_sentiment[0].best_for_1440p && (
                      <span className={`${styles.flag} ${styles.positive}`}>✓ Best for 1440p</span>
                    )}
                    {selectedProduct.gpu_sentiment[0].best_for_4k && (
                      <span className={`${styles.flag} ${styles.positive}`}>✓ Best for 4K</span>
                    )}
                    {selectedProduct.gpu_sentiment[0].thermals_hot && (
                      <span className={`${styles.flag} ${styles.warning}`}>⚠ Runs Hot</span>
                    )}
                    {selectedProduct.gpu_sentiment[0].noise_loud && (
                      <span className={`${styles.flag} ${styles.warning}`}>⚠ Noisy</span>
                    )}
                  </div>
                </div>

                <div className={styles.proscons}>
                  <div className={styles.prosSection}>
                    <h4 className={styles.proTitle}>Strengths</h4>
                    <p className={styles.proText}>{selectedProduct.gpu_sentiment[0].pros}</p>
                  </div>
                  <div className={styles.consSection}>
                    <h4 className={styles.conTitle}>Weaknesses</h4>
                    <p className={styles.conText}>{selectedProduct.gpu_sentiment[0].cons}</p>
                  </div>
                </div>

                {selectedProduct.gpu_sentiment[0].recommended_uses && (
                  <div className={styles.usesSection}>
                    <h4 className={styles.usesTitle}>Recommended Uses</h4>
                    <p className={styles.usesText}>
                      {selectedProduct.gpu_sentiment[0].recommended_uses}
                    </p>
                  </div>
                )}

                <a
                  href={selectedProduct.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={styles.viewButton}
                >
                  View on Retailer
                </a>
              </>
            ) : (
              <div className={styles.noData}>
                Sentiment analysis pending for this product
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  )
}

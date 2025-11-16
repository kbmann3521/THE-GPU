import React from 'react'
import Link from 'next/link'
import styles from '@/styles/landing.module.css'

export default function Home() {
  return (
    <div className={styles.container}>
      <div className={styles.background} />

      <main className={styles.main}>
        <div className={styles.header}>
          <h1 className={styles.title}>GPU Intelligence Platform</h1>
          <p className={styles.subtitle}>
            AI-powered sentiment analysis for graphics processors
          </p>
        </div>

        <div className={styles.features}>
          <div className={styles.feature}>
            <div className={styles.featureIcon}>🔍</div>
            <h3 className={styles.featureName}>Smart Identification</h3>
            <p className={styles.featureDesc}>
              Automatically identifies GPU models from URLs and extracts exact product identity
            </p>
          </div>

          <div className={styles.feature}>
            <div className={styles.featureIcon}>💬</div>
            <h3 className={styles.featureName}>Sentiment Collection</h3>
            <p className={styles.featureDesc}>
              Collects real user sentiment from forums, reviews, and communities
            </p>
          </div>

          <div className={styles.feature}>
            <div className={styles.featureIcon}>🤖</div>
            <h3 className={styles.featureName}>AI Analysis</h3>
            <p className={styles.featureDesc}>
              Synthesizes raw sentiment into comprehensive scores and insights
            </p>
          </div>

          <div className={styles.feature}>
            <div className={styles.featureIcon}>⚡</div>
            <h3 className={styles.featureName}>Real-time Updates</h3>
            <p className={styles.featureDesc}>
              Sentiment data refreshes automatically each month for current insights
            </p>
          </div>
        </div>

        <div className={styles.cta}>
          <Link href="/products" className={styles.primaryButton}>
            Browse GPUs
          </Link>
          <Link href="/admin" className={styles.secondaryButton}>
            Admin Dashboard
          </Link>
        </div>

        <div className={styles.info}>
          <div className={styles.infoCard}>
            <h3 className={styles.infoTitle}>How it works</h3>
            <ol className={styles.infoList}>
              <li>Admin submits a GPU product URL</li>
              <li>System identifies product and collects sentiment chunks</li>
              <li>AI analyzes sentiment and generates scores</li>
              <li>Results display on the public database</li>
              <li>Monthly refresh keeps data current</li>
            </ol>
          </div>

          <div className={styles.infoCard}>
            <h3 className={styles.infoTitle}>Sentiment Scores</h3>
            <ul className={styles.infoList}>
              <li><strong>Overall:</strong> General user satisfaction</li>
              <li><strong>Performance:</strong> Gaming and compute capability</li>
              <li><strong>Cooling:</strong> Thermal management effectiveness</li>
              <li><strong>Noise:</strong> Fan noise levels</li>
              <li><strong>Reliability:</strong> Long-term durability</li>
              <li><strong>Value:</strong> Price-to-performance ratio</li>
            </ul>
          </div>
        </div>
      </main>

      <footer className={styles.footer}>
        <p>GPU Intelligence Platform • Powered by AI and Community Sentiment</p>
      </footer>
    </div>
  )
}

import React, { useState, useEffect } from 'react'
import styles from '@/styles/admin.module.css'

interface LogEntry {
  productId: string
  productName: string
  url: string
  ingestedAt: string
  summarizedAt: string | null
  sentimentScore: number | null
  status: string
}

export default function AdminDashboard() {
  const [url, setUrl] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')
  const [logs, setLogs] = useState<LogEntry[]>([])
  const [logsLoading, setLogsLoading] = useState(true)
  const [summarizing, setSummarizing] = useState<string | null>(null)
  const [deleting, setDeleting] = useState<string | null>(null)
  const [clearing, setClearing] = useState(false)
  const [debugInfo, setDebugInfo] = useState<any>(null)
  const [showDebug, setShowDebug] = useState(false)

  // Fetch logs on component mount
  useEffect(() => {
    fetchLogs()
    const interval = setInterval(fetchLogs, 5000)
    return () => clearInterval(interval)
  }, [])

  const fetchLogs = async () => {
    try {
      const response = await fetch('/api/admin/logs?limit=20')
      const data = await response.json()
      if (data.success) {
        setLogs(data.logs)
      }
      setLogsLoading(false)
    } catch (err) {
      console.error('Failed to fetch logs:', err)
      setLogsLoading(false)
    }
  }

  const handleIngest = async (e: React.FormEvent) => {
    e.preventDefault()
    setLoading(true)
    setError('')
    setSuccess('')

    try {
      const response = await fetch('/api/ingest-product', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url }),
      })

      const data = await response.json()

      if (response.ok) {
        setSuccess(`✓ ${data.product.normalized_name} — Ingestion complete`)
        setUrl('')
        setDebugInfo(data.debug)
        setShowDebug(true)

        // Auto-summarize after ingestion
        setTimeout(() => {
          handleSummarize(data.productId)
        }, 1000)

        // Refresh logs
        fetchLogs()
      } else {
        setError(`✗ ${data.error}`)
        setDebugInfo(data.debug)
        setShowDebug(true)
      }
    } catch (err: any) {
      setError(`✗ ${err.message}`)
    } finally {
      setLoading(false)
    }
  }

  const handleSummarize = async (productId: string) => {
    setSummarizing(productId)
    try {
      const response = await fetch('/api/summarize-product', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ productId }),
      })

      const data = await response.json()

      if (response.ok) {
        setSuccess(
          (prev) => `${prev || ''}\n✓ ${data.summary?.summary || 'Product'} — Summarized`
        )
        fetchLogs()
      } else {
        setError(`✗ Summarization failed: ${data.error}`)
      }
    } catch (err: any) {
      setError(`✗ ${err.message}`)
    } finally {
      setSummarizing(null)
    }
  }

  const handleDelete = async (productId: string, productName: string) => {
    if (!window.confirm(`Delete "${productName}" and all associated data?`)) {
      return
    }

    setDeleting(productId)
    try {
      const response = await fetch(`/api/admin/delete-product?productId=${productId}`, {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
      })

      const data = await response.json()

      if (response.ok) {
        setSuccess(`✓ ${productName} deleted successfully`)
        fetchLogs()
      } else {
        setError(`✗ Failed to delete: ${data.error}`)
      }
    } catch (err: any) {
      setError(`✗ ${err.message}`)
    } finally {
      setDeleting(null)
    }
  }

  const handleClearData = async () => {
    if (!window.confirm('Are you absolutely sure? This will delete ALL products and sentiment data.')) {
      return
    }

    setClearing(true)
    setError('')
    setSuccess('')

    try {
      const response = await fetch('/api/admin/clear-data', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
      })

      const data = await response.json()

      if (response.ok) {
        setSuccess('✓ All data cleared successfully')
        setUrl('')
        fetchLogs()
      } else {
        setError(`✗ ${data.error}`)
      }
    } catch (err: any) {
      setError(`✗ ${err.message}`)
    } finally {
      setClearing(false)
    }
  }

  return (
    <div className={styles.container}>
      <div className={styles.header}>
        <div className={styles.headerTop}>
          <div>
            <h1 className={styles.title}>GPU Intelligence Platform</h1>
            <p className={styles.subtitle}>Admin Dashboard</p>
          </div>
          <button
            onClick={handleClearData}
            className={styles.buttonDanger}
            disabled={clearing}
            title="Clear all data from the database"
          >
            {clearing ? 'Clearing...' : 'Clear All Data'}
          </button>
        </div>
      </div>

      <div className={styles.content}>
        {/* Ingestion Form */}
        <section className={styles.section}>
          <h2 className={styles.sectionTitle}>Ingest GPU Product</h2>
          <form onSubmit={handleIngest} className={styles.form}>
            <div className={styles.formGroup}>
              <label className={styles.label}>Product URL</label>
              <input
                type="url"
                placeholder="https://www.bestbuy.com/site/..."
                value={url}
                onChange={(e) => setUrl(e.target.value)}
                className={styles.input}
                required
              />
            </div>
            <button
              type="submit"
              className={styles.button}
              disabled={loading}
            >
              {loading ? 'Ingesting...' : 'Ingest GPU'}
            </button>
          </form>

          {error && <div className={styles.error}>{error}</div>}
          {success && <div className={styles.success}>{success}</div>}

          {debugInfo && showDebug && (
            <div className={styles.debugPanel}>
              <button
                className={styles.debugToggle}
                onClick={() => setShowDebug(!showDebug)}
              >
                {showDebug ? '▼' : '▶'} Debug Info
              </button>
              {showDebug && (
                <div className={styles.debugContent}>
                  <div className={styles.debugSection}>
                    <h4 className={styles.debugTitle}>OpenAI Response:</h4>
                    <pre className={styles.debugCode}>
                      {JSON.stringify(debugInfo.openaiResponse, null, 2)}
                    </pre>
                  </div>
                  <div className={styles.debugSection}>
                    <h4 className={styles.debugTitle}>Full Prompt:</h4>
                    <pre className={styles.debugCode}>{debugInfo.prompt}</pre>
                  </div>
                </div>
              )}
            </div>
          )}
        </section>

        {/* Logs Section */}
        <section className={styles.section}>
          <h2 className={styles.sectionTitle}>Ingestion Logs</h2>

          {logsLoading ? (
            <div className={styles.loading}>Loading logs...</div>
          ) : logs.length === 0 ? (
            <div className={styles.empty}>No products yet</div>
          ) : (
            <div className={styles.logsContainer}>
              {logs.map((log) => (
                <div key={log.productId} className={styles.logEntry}>
                  <div className={styles.logInfo}>
                    <h3 className={styles.logName}>{log.productName}</h3>
                    <p className={styles.logUrl}>{log.url}</p>
                    <div className={styles.logMeta}>
                      <span className={styles.metaItem}>
                        Ingested: {new Date(log.ingestedAt).toLocaleDateString()}
                      </span>
                      {log.summarizedAt && (
                        <span className={styles.metaItem}>
                          Summarized: {new Date(log.summarizedAt).toLocaleDateString()}
                        </span>
                      )}
                      {log.sentimentScore !== null && (
                        <span className={styles.metaItem}>
                          Score: {log.sentimentScore}/100
                        </span>
                      )}
                    </div>
                  </div>
                  <div className={styles.logActions}>
                    <span className={`${styles.badge} ${styles[log.status]}`}>
                      {log.status}
                    </span>
                    {log.status === 'ingested' && (
                      <button
                        onClick={() => handleSummarize(log.productId)}
                        className={styles.buttonSmall}
                        disabled={summarizing === log.productId}
                      >
                        {summarizing === log.productId ? 'Summarizing...' : 'Summarize'}
                      </button>
                    )}
                    <button
                      onClick={() => handleDelete(log.productId, log.productName)}
                      className={styles.buttonSmallDanger}
                      disabled={deleting === log.productId}
                    >
                      {deleting === log.productId ? 'Deleting...' : 'Delete'}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  )
}

import { useState, useEffect } from 'react'
import { X, Copy, Download, Check, Terminal } from 'lucide-react'

export default function SshConfigModal({ clientIds, onClose }) {
  const [config, setConfig] = useState('')
  const [loading, setLoading] = useState(true)
  const [copied, setCopied] = useState(false)

  useEffect(() => {
    fetch('/api/clients/ssh-config', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ids: clientIds })
    })
      .then(r => r.text())
      .then(setConfig)
      .catch(err => console.error('SSH config generation failed:', err))
      .finally(() => setLoading(false))
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  const handleCopy = async () => {
    await navigator.clipboard.writeText(config)
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }

  const handleDownload = () => {
    const blob = new Blob([config], { type: 'text/plain' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = 'config'
    a.click()
    URL.revokeObjectURL(url)
  }

  return (
    <>
      <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm" onClick={onClose} />

      <div className="fixed inset-0 z-50 flex items-center justify-center p-4 pointer-events-none">
        <div className="bg-slate-800 rounded-xl border border-slate-700 shadow-2xl w-full max-w-2xl pointer-events-auto">
          {/* Header */}
          <div className="flex items-center justify-between px-5 py-4 border-b border-slate-700">
            <div className="flex items-center gap-2">
              <Terminal className="w-5 h-5 text-blue-400" />
              <h2 className="text-white font-semibold">SSH Config</h2>
              <span className="text-xs text-gray-400">({clientIds.length} device{clientIds.length !== 1 ? 's' : ''})</span>
            </div>
            <button onClick={onClose} className="text-gray-400 hover:text-white transition-colors">
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="px-5 py-4 flex flex-col gap-4">
            {/* Config preview */}
            <textarea
              readOnly
              value={loading ? 'Generating...' : config}
              rows={16}
              className="w-full px-3 py-2 bg-slate-900 border border-slate-700 rounded text-green-400 font-mono text-xs resize-none focus:outline-none"
            />

            {/* Actions */}
            <div className="flex gap-3">
              <button
                onClick={handleCopy}
                disabled={!config || loading}
                className="flex items-center gap-2 px-4 py-2 bg-slate-700 hover:bg-slate-600 text-white text-sm rounded transition-colors disabled:opacity-40"
              >
                {copied ? <Check className="w-4 h-4 text-green-400" /> : <Copy className="w-4 h-4" />}
                {copied ? 'Copied!' : 'Copy'}
              </button>
              <button
                onClick={handleDownload}
                disabled={!config || loading}
                className="flex items-center gap-2 px-4 py-2 bg-blue-600 hover:bg-blue-500 text-white text-sm rounded transition-colors disabled:opacity-40"
              >
                <Download className="w-4 h-4" />
                Download as config file
              </button>
            </div>
          </div>
        </div>
      </div>
    </>
  )
}

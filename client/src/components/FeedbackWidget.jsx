import { useState } from 'react'
import { MessageSquare, X, Bug, Lightbulb, MessageCircle, Send, CheckCircle } from 'lucide-react'

const TYPES = [
  { id: 'bug',     label: 'Bug Report',       icon: Bug,           color: 'text-red-400 border-red-500/40 bg-red-500/10 hover:bg-red-500/20' },
  { id: 'feature', label: 'Feature Request',  icon: Lightbulb,     color: 'text-yellow-400 border-yellow-500/40 bg-yellow-500/10 hover:bg-yellow-500/20' },
  { id: 'general', label: 'General Feedback', icon: MessageCircle, color: 'text-blue-400 border-blue-500/40 bg-blue-500/10 hover:bg-blue-500/20' },
]

export default function FeedbackWidget() {
  const [open, setOpen] = useState(false)
  const [type, setType] = useState('bug')
  const [message, setMessage] = useState('')
  const [name, setName] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [submitted, setSubmitted] = useState(false)
  const [error, setError] = useState(null)

  const reset = () => {
    setType('bug')
    setMessage('')
    setName('')
    setSubmitted(false)
    setError(null)
  }

  const handleClose = () => {
    setOpen(false)
    setTimeout(reset, 300)
  }

  const handleSubmit = async (e) => {
    e.preventDefault()
    if (!message.trim()) return
    setSubmitting(true)
    setError(null)
    try {
      const res = await fetch('/api/feedback', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ type, message, name }),
      })
      if (!res.ok) {
        const data = await res.json()
        throw new Error(data.error || 'Failed to submit')
      }
      setSubmitted(true)
    } catch (err) {
      setError(err.message)
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <>
      {/* Floating button */}
      <button
        onClick={() => { setOpen(true) }}
        title="Send feedback"
        className="fixed bottom-6 right-6 z-40 w-12 h-12 rounded-full bg-blue-600 hover:bg-blue-500 text-white shadow-lg hover:shadow-blue-500/30 flex items-center justify-center transition-all hover:scale-110"
      >
        <MessageSquare className="w-5 h-5" />
      </button>

      {/* Backdrop */}
      {open && (
        <div
          className="fixed inset-0 z-40 bg-black/40 backdrop-blur-sm"
          onClick={handleClose}
        />
      )}

      {/* Modal */}
      {open && (
        <div className="fixed bottom-20 right-6 z-50 w-96 bg-slate-800 rounded-xl border border-slate-700 shadow-2xl">
          {/* Header */}
          <div className="flex items-center justify-between px-5 py-4 border-b border-slate-700">
            <h2 className="text-white font-semibold">Send Feedback</h2>
            <button onClick={handleClose} className="text-gray-400 hover:text-white transition-colors">
              <X className="w-4 h-4" />
            </button>
          </div>

          {submitted ? (
            <div className="px-5 py-10 flex flex-col items-center gap-3 text-center">
              <CheckCircle className="w-10 h-10 text-green-400" />
              <p className="text-white font-medium">Thanks for the feedback!</p>
              <p className="text-gray-400 text-sm">We'll look into it.</p>
              <button
                onClick={handleClose}
                className="mt-2 px-4 py-2 bg-slate-700 hover:bg-slate-600 text-white rounded-lg text-sm transition-colors"
              >
                Close
              </button>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="px-5 py-4 flex flex-col gap-4">
              {/* Type selector */}
              <div className="flex gap-2">
                {TYPES.map(({ id, label, icon: Icon, color }) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setType(id)}
                    className={`flex-1 flex flex-col items-center gap-1.5 py-2.5 rounded-lg border text-xs font-medium transition-all ${color} ${type === id ? 'ring-2 ring-offset-2 ring-offset-slate-800 ring-current' : ''}`}
                  >
                    <Icon className="w-4 h-4" />
                    {label}
                  </button>
                ))}
              </div>

              {/* Name */}
              <input
                type="text"
                placeholder="Your name (optional)"
                value={name}
                onChange={e => setName(e.target.value)}
                className="w-full bg-slate-900 border border-slate-600 rounded-lg px-3 py-2 text-sm text-white placeholder-gray-500 focus:outline-none focus:border-blue-500"
              />

              {/* Message */}
              <textarea
                placeholder="Describe the bug, feature, or feedback..."
                value={message}
                onChange={e => setMessage(e.target.value)}
                required
                rows={4}
                className="w-full bg-slate-900 border border-slate-600 rounded-lg px-3 py-2 text-sm text-white placeholder-gray-500 focus:outline-none focus:border-blue-500 resize-none"
              />

              {error && <p className="text-red-400 text-xs">{error}</p>}

              <button
                type="submit"
                disabled={submitting || !message.trim()}
                className="flex items-center justify-center gap-2 w-full py-2 rounded-lg bg-blue-600 hover:bg-blue-500 disabled:opacity-40 disabled:cursor-not-allowed text-white text-sm font-medium transition-colors"
              >
                <Send className="w-3.5 h-3.5" />
                {submitting ? 'Sending...' : 'Send'}
              </button>
            </form>
          )}
        </div>
      )}
    </>
  )
}

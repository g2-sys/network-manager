import { useState, useEffect, useRef, useCallback } from 'react'
import { Bell, Bug, Lightbulb, MessageCircle, X } from 'lucide-react'

const TYPE_META = {
  bug:     { label: 'Bug',     icon: Bug,           color: 'text-red-400' },
  feature: { label: 'Feature', icon: Lightbulb,     color: 'text-yellow-400' },
  general: { label: 'Feedback',icon: MessageCircle, color: 'text-blue-400' },
}

export default function FeedbackBell() {
  const [items, setItems] = useState([])
  const [open, setOpen] = useState(false)
  const ref = useRef(null)

  const fetchFeedback = useCallback(async () => {
    try {
      const res = await fetch('/api/feedback')
      if (res.ok) setItems(await res.json())
    } catch { /* silent */ }
  }, [])

  useEffect(() => {
    fetchFeedback()
    const timer = setInterval(fetchFeedback, 30000)
    return () => clearInterval(timer)
  }, [fetchFeedback])

  // Close dropdown when clicking outside
  useEffect(() => {
    const handler = (e) => { if (ref.current && !ref.current.contains(e.target)) setOpen(false) }
    document.addEventListener('mousedown', handler)
    return () => document.removeEventListener('mousedown', handler)
  }, [])

  const dismiss = async (id) => {
    try {
      const res = await fetch(`/api/feedback/${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ dismissed: true }),
      })
      if (res.ok) {
        setItems(prev => prev.map(i => i.id === id ? { ...i, dismissed: true } : i))
      }
    } catch { /* silent */ }
  }

  const active = items.filter(i => !i.dismissed)
  const count = active.length

  return (
    <div className="relative" ref={ref}>
      <button
        onClick={() => setOpen(o => !o)}
        title="Feedback inbox"
        className={`relative p-2 rounded-lg transition-colors ${
          open ? 'bg-slate-600 text-white' : 'text-gray-400 hover:text-white hover:bg-slate-700'
        }`}
      >
        <Bell className="w-5 h-5" />
        {count > 0 && (
          <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-red-500 text-white text-[10px] font-bold flex items-center justify-center leading-none">
            {count > 99 ? '99+' : count}
          </span>
        )}
      </button>

      {open && (
        <div className="absolute right-0 top-full mt-2 w-80 bg-slate-800 border border-slate-700 rounded-xl shadow-2xl z-50">
          <div className="flex items-center justify-between px-4 py-3 border-b border-slate-700">
            <h3 className="text-white text-sm font-semibold">
              Feedback Inbox
              {count > 0 && <span className="ml-2 text-gray-400 font-normal">({count} pending)</span>}
            </h3>
            <button onClick={() => setOpen(false)} className="text-gray-500 hover:text-white">
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="max-h-96 overflow-y-auto">
            {active.length === 0 ? (
              <p className="text-gray-500 text-sm text-center py-8">No pending feedback</p>
            ) : (
              active.map(item => {
                const meta = TYPE_META[item.type] || TYPE_META.general
                const Icon = meta.icon
                return (
                  <div key={item.id} className="px-4 py-3 border-b border-slate-700/50 last:border-0">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <Icon className={`w-3.5 h-3.5 shrink-0 ${meta.color}`} />
                        <span className={`text-xs font-medium ${meta.color}`}>{meta.label}</span>
                        {item.name && <span className="text-xs text-gray-500 truncate">· {item.name}</span>}
                      </div>
                      <button
                        onClick={() => dismiss(item.id)}
                        title="Dismiss"
                        className="text-gray-600 hover:text-gray-300 shrink-0 transition-colors"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    <p className="text-gray-300 text-xs mt-1.5 line-clamp-2">{item.message}</p>
                    <p className="text-gray-600 text-[10px] mt-1">
                      {new Date(item.timestamp).toLocaleString()}
                    </p>
                  </div>
                )
              })
            )}
          </div>
        </div>
      )}
    </div>
  )
}

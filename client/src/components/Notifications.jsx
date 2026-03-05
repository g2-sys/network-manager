import { X, Wifi, WifiOff, AlertCircle, Monitor, Terminal } from 'lucide-react'

function NotificationItem({ notification, onDismiss, onSelectClient }) {
  const icons = {
    'new-client': AlertCircle,
    'client-online': Wifi,
    'client-offline': WifiOff,
    'ssh-session-started': Terminal
  }

  const colors = {
    'new-client': 'border-yellow-500 bg-yellow-500/10',
    'client-online': 'border-green-500 bg-green-500/10',
    'client-offline': 'border-gray-500 bg-gray-500/10',
    'ssh-session-started': 'border-teal-500 bg-teal-500/10'
  }

  const iconColors = {
    'new-client': 'text-yellow-400',
    'client-online': 'text-green-400',
    'client-offline': 'text-gray-400',
    'ssh-session-started': 'text-teal-400'
  }

  const Icon = icons[notification.type] || Monitor

  const handleClick = () => {
    if (notification.client?.id) {
      onSelectClient(notification.client.id)
    }
    onDismiss(notification.id)
  }

  return (
    <div
      className={`
        animate-slide-in flex items-start gap-3 p-4 rounded-lg border-l-4
        bg-slate-800 shadow-lg cursor-pointer hover:bg-slate-750
        ${colors[notification.type]}
      `}
      onClick={handleClick}
    >
      <div className={`p-2 rounded-full bg-slate-700 ${iconColors[notification.type]}`}>
        <Icon className="w-5 h-5" />
      </div>

      <div className="flex-1 min-w-0">
        <h4 className="font-medium text-white">{notification.title}</h4>
        <p className="text-sm text-gray-400 truncate">{notification.message}</p>
        <p className="text-xs text-gray-500 mt-1">
          {new Date().toLocaleTimeString()}
        </p>
      </div>

      <button
        onClick={(e) => {
          e.stopPropagation()
          onDismiss(notification.id)
        }}
        className="p-1 rounded text-gray-400 hover:text-white hover:bg-slate-700"
      >
        <X className="w-4 h-4" />
      </button>
    </div>
  )
}

function Notifications({ notifications, onDismiss, onSelectClient }) {
  if (notifications.length === 0) return null

  return (
    <div className="fixed bottom-4 right-4 z-50 space-y-2 max-w-sm w-full">
      {notifications.map(notification => (
        <NotificationItem
          key={notification.id}
          notification={notification}
          onDismiss={onDismiss}
          onSelectClient={onSelectClient}
        />
      ))}
    </div>
  )
}

export default Notifications

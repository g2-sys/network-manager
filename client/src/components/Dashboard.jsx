import { Monitor, Wifi, WifiOff, AlertCircle } from 'lucide-react'

function StatCard({ icon: Icon, label, value, color = 'blue', subtext, onClick, isActive }) {
  const colorClasses = {
    blue: 'bg-blue-500/20 text-blue-400',
    green: 'bg-green-500/20 text-green-400',
    red: 'bg-red-500/20 text-red-400',
    yellow: 'bg-yellow-500/20 text-yellow-400'
  }

  const activeRing = {
    blue: 'ring-2 ring-blue-500',
    green: 'ring-2 ring-green-500',
    red: 'ring-2 ring-red-500',
    yellow: 'ring-2 ring-yellow-500'
  }

  return (
    <button
      onClick={onClick}
      className={`
        w-full text-left bg-slate-800 rounded-lg p-4 flex items-center gap-4
        transition-all hover:bg-slate-750 hover:scale-[1.02] cursor-pointer
        ${isActive ? activeRing[color] : 'ring-1 ring-transparent'}
      `}
    >
      <div className={`p-3 rounded-lg ${colorClasses[color]}`}>
        <Icon className="w-6 h-6" />
      </div>
      <div>
        <p className="text-2xl font-bold text-white">{value ?? '-'}</p>
        <p className="text-sm text-gray-400">{label}</p>
        {subtext && <p className="text-xs text-gray-500 mt-1">{subtext}</p>}
      </div>
    </button>
  )
}

function Dashboard({ stats, activeFilter, onFilterChange }) {
  const offlineCount = stats
    ? (parseInt(stats.total_clients) - parseInt(stats.online_clients))
    : null

  return (
    <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
      <StatCard
        icon={Monitor}
        label="Total Devices"
        value={stats?.total_clients}
        color="blue"
        isActive={activeFilter === 'all'}
        onClick={() => onFilterChange({ status: 'all', search: '' })}
      />
      <StatCard
        icon={Wifi}
        label="Online"
        value={stats?.online_clients}
        color="green"
        isActive={activeFilter === 'online'}
        onClick={() => onFilterChange({ status: 'online', search: '' })}
      />
      <StatCard
        icon={WifiOff}
        label="Offline"
        value={offlineCount}
        color="red"
        isActive={activeFilter === 'offline'}
        onClick={() => onFilterChange({ status: 'offline', search: '' })}
      />
      <StatCard
        icon={AlertCircle}
        label="New Today"
        value={stats?.new_today}
        color="yellow"
        subtext={stats?.known_clients ? `${stats.known_clients} known devices` : null}
        isActive={activeFilter === 'new'}
        onClick={() => onFilterChange({ status: 'new', search: '' })}
      />
    </div>
  )
}

export default Dashboard

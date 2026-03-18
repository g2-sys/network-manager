import { useState } from 'react'
import {
  Search, Filter, Monitor, Smartphone, Laptop, Cpu, Terminal, Star,
  Wifi, Cable, ArrowUpDown
} from 'lucide-react'

const deviceIcons = {
  'jetson-nx': Cpu,
  'jetson-thor': Cpu,
  'jetson-spark': Cpu,
  'simulator': Terminal,
  'work-laptop': Laptop,
  'personal-device': Smartphone,
  default: Monitor
}

function getDeviceIcon(deviceType) {
  return deviceIcons[deviceType?.toLowerCase()] || deviceIcons.default
}

function getNewLabel(firstSeen) {
  if (!firstSeen) return 'New to network'
  const now = Date.now()
  const seen = new Date(firstSeen).getTime()
  const diffMs = now - seen
  if (diffMs < 15 * 60 * 1000) return 'New on scan'
  const today = new Date()
  const seenDate = new Date(firstSeen)
  if (
    seenDate.getFullYear() === today.getFullYear() &&
    seenDate.getMonth() === today.getMonth() &&
    seenDate.getDate() === today.getDate()
  ) return 'New today'
  return 'New to network'
}

function ClientCard({ client, onSelect, isSelected, deviceTypes = [] }) {
  const getTypeLabel = (value) => {
    const found = deviceTypes.find(dt => dt.value === value)
    return found ? found.label : value
  }
  const Icon = getDeviceIcon(client.device_type)
  const displayName = client.friendly_name || client.hostname || client.ip_address

  return (
    <div
      onClick={() => onSelect(client.id)}
      className={`
        p-4 rounded-lg cursor-pointer transition-all border
        ${isSelected
          ? 'bg-blue-600/20 border-blue-500'
          : 'bg-slate-800 border-slate-700 hover:border-slate-600 hover:bg-slate-750'
        }
        ${!client.is_known && 'ring-2 ring-yellow-500/50'}
      `}
    >
      <div className="flex items-start justify-between">
        <div className="flex items-center gap-3">
          <div className={`
            p-2 rounded-lg
            ${client.is_online ? 'bg-green-500/20 text-green-400' : 'bg-gray-500/20 text-gray-400'}
          `}>
            <Icon className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h3 className="font-medium text-white truncate">{displayName}</h3>
              {client.is_favorite && <Star className="w-4 h-4 text-yellow-400 fill-yellow-400" />}
              {!client.is_known && (
                <span className="px-2 py-0.5 text-xs bg-yellow-500/20 text-yellow-400 rounded">
                  {getNewLabel(client.first_seen)}
                </span>
              )}
              {!client.mac_address && (
                <span className="px-1.5 py-0.5 text-xs font-medium bg-orange-100 text-orange-700 rounded">
                  Unidentified
                </span>
              )}
            </div>
            <p className="text-sm text-gray-400 truncate">{client.ip_address}</p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {client.ssh_active && (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium bg-teal-500/20 text-teal-400">
              <Terminal className="w-3 h-3" />
              SSH
            </span>
          )}
          {client.is_online ? (
            <span className="flex items-center gap-1 text-xs text-green-400">
              <span className="w-2 h-2 bg-green-400 rounded-full animate-pulse"></span>
              Online
            </span>
          ) : (
            <span className="flex items-center gap-1 text-xs text-gray-500">
              <span className="w-2 h-2 bg-gray-500 rounded-full"></span>
              Offline
            </span>
          )}
        </div>
      </div>

      <div className="mt-3 flex flex-wrap gap-2 text-xs">
        <span className={`px-2 py-1 rounded font-mono ${
          client.mac_address
            ? 'bg-slate-700 text-gray-300'
            : 'bg-gray-700 text-gray-500'
        }`}>
          MAC: {client.mac_address || 'unknown'}
        </span>
        {client.vendor && (
          <span className="px-2 py-1 bg-slate-700 rounded text-gray-300 truncate max-w-[150px]">
            {client.vendor}
          </span>
        )}
        {client.connection_type === 'wifi' && (
          <span className="flex items-center gap-1 px-2 py-1 bg-purple-500/20 text-purple-400 rounded">
            <Wifi className="w-3 h-3" /> WiFi
          </span>
        )}
        {client.connection_type === 'wired' && (
          <span className="flex items-center gap-1 px-2 py-1 bg-cyan-500/20 text-cyan-400 rounded">
            <Cable className="w-3 h-3" /> Wired
          </span>
        )}
        {client.ports && client.ports.length > 0 && (
          <span className="px-2 py-1 bg-blue-500/20 text-blue-400 rounded">
            {client.ports.length} port{client.ports.length !== 1 ? 's' : ''}
          </span>
        )}
      </div>

      {client.mac_address && (client.friendly_name || client.device_type || client.location || client.ssh_active) && (
        <div className="mt-2 flex flex-wrap gap-4 text-xs text-gray-500">
          {client.friendly_name && <span>User: {client.friendly_name}</span>}
          {client.device_type && <span>Type: {getTypeLabel(client.device_type)}</span>}
          {client.location && <span>Location: {client.location}</span>}
          {client.ssh_active && (
            <span className="text-teal-400">SSH: {client.ssh_session_user || 'active'}</span>
          )}
        </div>
      )}
    </div>
  )
}

function ClientList({ clients, filter, onFilterChange, onSelectClient, selectedClientId, deviceTypes = [] }) {
  const [showFilters, setShowFilters] = useState(false)
  const [deviceTypeFilter, setDeviceTypeFilter] = useState('all')
  const [sortBy, setSortBy] = useState('last_seen') // 'last_seen' | 'first_seen_asc' | 'first_seen_desc'
  const [showUnidentified, setShowUnidentified] = useState(
    () => JSON.parse(localStorage.getItem('showUnidentified') ?? 'false')
  )

  const toggleShowUnidentified = () => {
    const next = !showUnidentified
    setShowUnidentified(next)
    localStorage.setItem('showUnidentified', JSON.stringify(next))
  }

  const statusOptions = [
    { value: 'all', label: 'All' },
    { value: 'online', label: 'Online' },
    { value: 'offline', label: 'Offline' },
    { value: 'new', label: 'New' }
  ]

  const sortOptions = [
    { value: 'last_seen', label: 'Last seen' },
    { value: 'first_seen_desc', label: 'Newest first' },
    { value: 'first_seen_asc', label: 'Oldest first' },
  ]

  // Derive present device types from the current client list
  const presentTypes = [...new Set(clients.map(c => c.device_type).filter(Boolean))]
  const getTypeLabel = (value) => {
    const found = deviceTypes.find(dt => dt.value === value)
    return found ? found.label : value
  }

  const unidentifiedCount = clients.filter(c => !c.mac_address).length

  const displayedClients = [...clients]
    .filter(c => showUnidentified || !!c.mac_address)
    .filter(c => deviceTypeFilter === 'all' || c.device_type === deviceTypeFilter)
    .sort((a, b) => {
      if (sortBy === 'first_seen_asc') return new Date(a.first_seen) - new Date(b.first_seen)
      if (sortBy === 'first_seen_desc') return new Date(b.first_seen) - new Date(a.first_seen)
      // default last_seen: online first, then by last_seen desc
      if (a.is_online !== b.is_online) return a.is_online ? -1 : 1
      return new Date(b.last_seen) - new Date(a.last_seen)
    })

  return (
    <div className="bg-slate-800/50 rounded-lg">
      {/* Header and filters */}
      <div className="p-4 border-b border-slate-700">
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-lg font-semibold text-white">Devices</h2>
          <span className="text-sm text-gray-400">{displayedClients.length} devices</span>
        </div>

        <div className="flex gap-3">
          <div className="flex-1 relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
            <input
              type="text"
              placeholder="Search by name, IP, MAC, vendor..."
              value={filter.search}
              onChange={(e) => onFilterChange({ ...filter, search: e.target.value })}
              className="w-full pl-10 pr-4 py-2 bg-slate-700 border border-slate-600 rounded-lg text-white placeholder-gray-400 focus:outline-none focus:border-blue-500"
            />
          </div>

          <button
            onClick={() => setShowFilters(!showFilters)}
            className={`
              px-3 py-2 rounded-lg border transition-colors flex items-center gap-2
              ${showFilters
                ? 'bg-blue-600/20 border-blue-500 text-blue-400'
                : 'bg-slate-700 border-slate-600 text-gray-400 hover:text-white'
              }
            `}
          >
            <Filter className="w-4 h-4" />
          </button>

          <button
            onClick={toggleShowUnidentified}
            className={`
              px-3 py-2 rounded-lg border transition-colors flex items-center gap-2 text-sm whitespace-nowrap
              ${showUnidentified
                ? 'bg-orange-500/20 border-orange-500/50 text-orange-400'
                : 'bg-slate-700 border-slate-600 text-gray-400 hover:text-white'
              }
            `}
            title={showUnidentified ? 'Hide unidentified devices' : 'Show unidentified devices'}
          >
            {showUnidentified ? 'Hide unidentified' : 'Show unidentified'}
            {!showUnidentified && unidentifiedCount > 0 && (
              <span className="px-1.5 py-0.5 rounded-full bg-orange-500/20 text-orange-400 text-xs font-medium">
                {unidentifiedCount}
              </span>
            )}
          </button>
        </div>

        {showFilters && (
          <div className="mt-3 space-y-3">
            {/* Status filter */}
            <div className="flex gap-2 flex-wrap">
              {statusOptions.map(option => (
                <button
                  key={option.value}
                  onClick={() => onFilterChange({ ...filter, status: option.value })}
                  className={`
                    px-3 py-1.5 rounded text-sm transition-colors
                    ${filter.status === option.value
                      ? 'bg-blue-600 text-white'
                      : 'bg-slate-700 text-gray-400 hover:text-white'
                    }
                  `}
                >
                  {option.label}
                </button>
              ))}
            </div>

            {/* Device type filter */}
            {presentTypes.length > 0 && (
              <div className="flex gap-2 flex-wrap">
                <button
                  onClick={() => setDeviceTypeFilter('all')}
                  className={`
                    px-3 py-1.5 rounded text-sm transition-colors
                    ${deviceTypeFilter === 'all'
                      ? 'bg-purple-600 text-white'
                      : 'bg-slate-700 text-gray-400 hover:text-white'
                    }
                  `}
                >
                  All types
                </button>
                {presentTypes.map(type => (
                  <button
                    key={type}
                    onClick={() => setDeviceTypeFilter(type)}
                    className={`
                      px-3 py-1.5 rounded text-sm transition-colors
                      ${deviceTypeFilter === type
                        ? 'bg-purple-600 text-white'
                        : 'bg-slate-700 text-gray-400 hover:text-white'
                      }
                    `}
                  >
                    {getTypeLabel(type)}
                  </button>
                ))}
              </div>
            )}

            {/* Sort */}
            <div className="flex items-center gap-2">
              <ArrowUpDown className="w-3.5 h-3.5 text-gray-400 shrink-0" />
              <div className="flex gap-2 flex-wrap">
                {sortOptions.map(option => (
                  <button
                    key={option.value}
                    onClick={() => setSortBy(option.value)}
                    className={`
                      px-3 py-1.5 rounded text-sm transition-colors
                      ${sortBy === option.value
                        ? 'bg-green-700 text-white'
                        : 'bg-slate-700 text-gray-400 hover:text-white'
                      }
                    `}
                  >
                    {option.label}
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Client list */}
      <div className="p-4 space-y-3 min-h-[200px] max-h-[calc(100vh-320px)] overflow-y-auto">
        {displayedClients.length === 0 ? (
          <div className="text-center py-8 text-gray-400">
            <Monitor className="w-12 h-12 mx-auto mb-3 opacity-50" />
            <p>No devices found</p>
            {(filter.search || deviceTypeFilter !== 'all') && (
              <p className="text-sm mt-1">Try adjusting your filters</p>
            )}
          </div>
        ) : (
          displayedClients.map(client => (
            <ClientCard
              key={client.id}
              client={client}
              onSelect={onSelectClient}
              isSelected={selectedClientId === client.id}
              deviceTypes={deviceTypes}
            />
          ))
        )}
      </div>
    </div>
  )
}

export default ClientList

import { useState, useEffect, useCallback } from 'react'
import {
  X, Save, RefreshCw, Star, Plus,
  Clock, MapPin, User, FileText, Terminal, ChevronDown, ChevronRight
} from 'lucide-react'
import SshConfigModal from './SshConfigModal'

function ClientDetail({ client, onUpdate, onRescan, onClose, deviceTypes = [], onAddDeviceType, socket }) {
  const [editing, setEditing] = useState(false)
  const [saving, setSaving] = useState(false)
  const [rescanning, setRescanning] = useState(false)
  const [showSshModal, setShowSshModal] = useState(false)
  const [addingNewType, setAddingNewType] = useState(false)
  const [newTypeName, setNewTypeName] = useState('')
  const [formData, setFormData] = useState({
    friendly_name: client.friendly_name || '',
    device_type: client.device_type || '',
    connection_type: client.connection_type || 'unknown',
    location: client.location || '',
    owner: client.owner || '',
    notes: client.notes || '',
    is_favorite: client.is_favorite || false
  })

  // SSH Sessions state
  const [sshExpanded, setSshExpanded] = useState(false)
  const [sshSessions, setSshSessions] = useState({ active: [], history: [] })

  const hasSsh = !!(client.ports && client.ports.some(p => p.port === 22))

  const fetchSshSessions = useCallback(async () => {
    try {
      const res = await fetch(`/api/clients/${client.id}/ssh-sessions`)
      if (!res.ok) return
      const data = await res.json()
      if (data.active && data.history) setSshSessions(data)
    } catch {
      // silently ignore
    }
  }, [client.id])

  useEffect(() => {
    setFormData({
      friendly_name: client.friendly_name || '',
      device_type: client.device_type || '',
      connection_type: client.connection_type || 'unknown',
      location: client.location || '',
      owner: client.owner || '',
      notes: client.notes || '',
      is_favorite: client.is_favorite || false
    })
    setEditing(false)
    setSshExpanded(false)
  }, [client.id])

  // Live refresh SSH sessions when the section is open
  useEffect(() => {
    if (!sshExpanded || !socket) return

    fetchSshSessions()

    function onSshEvent(data) {
      if (data.clientId === client.id) fetchSshSessions()
    }

    socket.on('ssh-session-started', onSshEvent)
    socket.on('ssh-session-ended', onSshEvent)

    return () => {
      socket.off('ssh-session-started', onSshEvent)
      socket.off('ssh-session-ended', onSshEvent)
    }
  }, [sshExpanded, socket, client.id, fetchSshSessions])

  const handleSave = async () => {
    setSaving(true)
    try {
      await onUpdate(client.id, {
        ...formData,
        is_known: true
      })
      setEditing(false)
    } catch (err) {
      console.error('Failed to save:', err)
    } finally {
      setSaving(false)
    }
  }

  const handleRescan = async () => {
    setRescanning(true)
    try {
      await onRescan(client.id)
    } finally {
      setRescanning(false)
    }
  }

  const toggleFavorite = async () => {
    const newValue = !formData.is_favorite
    setFormData({ ...formData, is_favorite: newValue })
    await onUpdate(client.id, { is_favorite: newValue })
  }

  return (
    <div className="bg-slate-800 rounded-lg overflow-hidden">
      {/* Header */}
      <div className="p-4 bg-slate-700/50 border-b border-slate-700 flex items-center justify-between">
        <h2 className="font-semibold text-white">Device Details</h2>
        <div className="flex items-center gap-2">
          <button
            onClick={toggleFavorite}
            className={`p-2 rounded-lg transition-colors ${
              formData.is_favorite
                ? 'text-yellow-400 bg-yellow-500/20'
                : 'text-gray-400 hover:text-yellow-400'
            }`}
          >
            <Star className={`w-4 h-4 ${formData.is_favorite ? 'fill-current' : ''}`} />
          </button>
          <button
            onClick={onClose}
            className="p-2 rounded-lg text-gray-400 hover:text-white hover:bg-slate-600"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      <div className="p-4 space-y-4 max-h-[calc(100vh-300px)] overflow-y-auto">
        {/* Status badge */}
        <div className="flex items-center gap-3">
          <span className={`
            inline-flex items-center gap-2 px-3 py-1.5 rounded-full text-sm font-medium
            ${client.is_online
              ? 'bg-green-500/20 text-green-400'
              : 'bg-gray-500/20 text-gray-400'
            }
          `}>
            <span className={`w-2 h-2 rounded-full ${client.is_online ? 'bg-green-400 animate-pulse' : 'bg-gray-400'}`}></span>
            {client.is_online ? 'Online' : 'Offline'}
          </span>

          {!client.is_known && (
            <span className="px-3 py-1.5 rounded-full text-sm font-medium bg-yellow-500/20 text-yellow-400">
              New Device
            </span>
          )}
        </div>

        {/* Basic info (read-only) */}
        <div className="space-y-3">
          <div>
            <label className="text-xs text-gray-400 uppercase tracking-wide">IP Address</label>
            <p className="text-white font-mono">{client.ip_address}</p>
          </div>

          {client.mac_address && (
            <div>
              <label className="text-xs text-gray-400 uppercase tracking-wide">MAC Address</label>
              <p className="text-white font-mono">{client.mac_address}</p>
            </div>
          )}

          {client.hostname && (
            <div>
              <label className="text-xs text-gray-400 uppercase tracking-wide">Hostname</label>
              <p className="text-white">{client.hostname}</p>
            </div>
          )}

          {client.vendor && (
            <div>
              <label className="text-xs text-gray-400 uppercase tracking-wide">Vendor</label>
              <p className="text-white">{client.vendor}</p>
            </div>
          )}
        </div>

        {/* Timestamps */}
        <div className="flex gap-4 text-sm">
          <div className="flex items-center gap-2 text-gray-400">
            <Clock className="w-4 h-4" />
            <span>First seen: {new Date(client.first_seen).toLocaleDateString()}</span>
          </div>
        </div>

        {/* Open ports */}
        {client.ports && client.ports.length > 0 && (
          <div>
            <label className="text-xs text-gray-400 uppercase tracking-wide mb-2 block">
              Open Ports ({client.ports.length})
            </label>
            <div className="space-y-1">
              {client.ports.map((port, idx) => (
                <div key={idx} className="flex items-center justify-between px-3 py-2 bg-slate-700/50 rounded text-sm">
                  <span className="font-mono text-blue-400">{port.port}/{port.protocol}</span>
                  <span className="text-gray-300">{port.service || 'unknown'}</span>
                  {port.version && (
                    <span className="text-gray-500 text-xs truncate max-w-[120px]">{port.version}</span>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Editable fields */}
        <div className="border-t border-slate-700 pt-4 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-medium text-gray-300">Custom Information</h3>
            {!editing && (
              <button
                onClick={() => setEditing(true)}
                className="text-sm text-blue-400 hover:text-blue-300"
              >
                Edit
              </button>
            )}
          </div>

          {editing ? (
            <>
              <div>
                <label className="text-xs text-gray-400 uppercase tracking-wide mb-1 block">
                  User Name
                </label>
                <input
                  type="text"
                  value={formData.friendly_name}
                  onChange={(e) => setFormData({ ...formData, friendly_name: e.target.value })}
                  placeholder="e.g., John's Laptop"
                  className="w-full px-3 py-2 bg-slate-700 border border-slate-600 rounded text-white placeholder-gray-500 focus:outline-none focus:border-blue-500"
                />
              </div>

              <div>
                <label className="text-xs text-gray-400 uppercase tracking-wide mb-1 block">
                  Device Type
                </label>
                {addingNewType ? (
                  <div className="flex gap-2">
                    <input
                      autoFocus
                      type="text"
                      value={newTypeName}
                      onChange={(e) => setNewTypeName(e.target.value)}
                      onKeyDown={async (e) => {
                        if (e.key === 'Enter' && newTypeName.trim()) {
                          const val = await onAddDeviceType(newTypeName.trim())
                          setFormData({ ...formData, device_type: val })
                          setNewTypeName('')
                          setAddingNewType(false)
                        } else if (e.key === 'Escape') {
                          setNewTypeName('')
                          setAddingNewType(false)
                        }
                      }}
                      placeholder="e.g., Drone, Camera..."
                      className="flex-1 px-3 py-2 bg-slate-700 border border-blue-500 rounded text-white placeholder-gray-500 focus:outline-none"
                    />
                    <button
                      onClick={async () => {
                        if (newTypeName.trim()) {
                          const val = await onAddDeviceType(newTypeName.trim())
                          setFormData({ ...formData, device_type: val })
                          setNewTypeName('')
                          setAddingNewType(false)
                        }
                      }}
                      className="px-3 py-2 bg-blue-600 hover:bg-blue-500 text-white rounded transition-colors"
                    >
                      <Plus className="w-4 h-4" />
                    </button>
                    <button
                      onClick={() => { setNewTypeName(''); setAddingNewType(false) }}
                      className="px-3 py-2 bg-slate-600 hover:bg-slate-500 text-gray-300 rounded transition-colors"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                ) : (
                  <select
                    value={formData.device_type}
                    onChange={(e) => {
                      if (e.target.value === '__add_new__') {
                        setAddingNewType(true)
                      } else {
                        setFormData({ ...formData, device_type: e.target.value })
                      }
                    }}
                    className="w-full px-3 py-2 bg-slate-700 border border-slate-600 rounded text-white focus:outline-none focus:border-blue-500"
                  >
                    <option value="">Select type...</option>
                    {deviceTypes.map(type => (
                      <option key={type.value} value={type.value}>{type.label}</option>
                    ))}
                    <option value="__add_new__">+ Add new type...</option>
                  </select>
                )}
              </div>

              <div>
                <label className="text-xs text-gray-400 uppercase tracking-wide mb-1 block">
                  Connection Type
                </label>
                <select
                  value={formData.connection_type}
                  onChange={(e) => setFormData({ ...formData, connection_type: e.target.value })}
                  className="w-full px-3 py-2 bg-slate-700 border border-slate-600 rounded text-white focus:outline-none focus:border-blue-500"
                >
                  <option value="unknown">Unknown</option>
                  <option value="wifi">WiFi</option>
                  <option value="wired">Wired</option>
                </select>
              </div>

              <div>
                <label className="text-xs text-gray-400 uppercase tracking-wide mb-1 block">
                  <User className="w-3 h-3 inline mr-1" /> Owner
                </label>
                <input
                  type="text"
                  value={formData.owner}
                  onChange={(e) => setFormData({ ...formData, owner: e.target.value })}
                  placeholder="e.g., John Smith"
                  className="w-full px-3 py-2 bg-slate-700 border border-slate-600 rounded text-white placeholder-gray-500 focus:outline-none focus:border-blue-500"
                />
              </div>

              <div>
                <label className="text-xs text-gray-400 uppercase tracking-wide mb-1 block">
                  <MapPin className="w-3 h-3 inline mr-1" /> Location
                </label>
                <input
                  type="text"
                  value={formData.location}
                  onChange={(e) => setFormData({ ...formData, location: e.target.value })}
                  placeholder="e.g., Office, Living Room"
                  className="w-full px-3 py-2 bg-slate-700 border border-slate-600 rounded text-white placeholder-gray-500 focus:outline-none focus:border-blue-500"
                />
              </div>

              <div>
                <label className="text-xs text-gray-400 uppercase tracking-wide mb-1 block">
                  <FileText className="w-3 h-3 inline mr-1" /> Notes
                </label>
                <textarea
                  value={formData.notes}
                  onChange={(e) => setFormData({ ...formData, notes: e.target.value })}
                  placeholder="Any additional notes..."
                  rows={3}
                  className="w-full px-3 py-2 bg-slate-700 border border-slate-600 rounded text-white placeholder-gray-500 focus:outline-none focus:border-blue-500 resize-none"
                />
              </div>

              <div className="flex gap-2">
                <button
                  onClick={handleSave}
                  disabled={saving}
                  className="flex-1 flex items-center justify-center gap-2 px-4 py-2 bg-blue-600 hover:bg-blue-500 text-white rounded transition-colors disabled:opacity-50"
                >
                  <Save className="w-4 h-4" />
                  {saving ? 'Saving...' : 'Save'}
                </button>
                <button
                  onClick={() => setEditing(false)}
                  className="px-4 py-2 bg-slate-700 hover:bg-slate-600 text-gray-300 rounded transition-colors"
                >
                  Cancel
                </button>
              </div>
            </>
          ) : (
            <div className="space-y-2 text-sm">
              <div className="flex justify-between">
                <span className="text-gray-400">User Name:</span>
                <span className={formData.friendly_name ? 'text-white' : 'text-gray-600 italic'}>
                  {formData.friendly_name || '—'}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-gray-400">Type:</span>
                <span className={formData.device_type ? 'text-white capitalize' : 'text-gray-600 italic'}>
                  {formData.device_type || '—'}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-gray-400">Connection:</span>
                <span className={formData.connection_type && formData.connection_type !== 'unknown' ? 'text-white capitalize' : 'text-gray-600 italic'}>
                  {formData.connection_type && formData.connection_type !== 'unknown' ? formData.connection_type : '—'}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-gray-400">Owner:</span>
                <span className={formData.owner ? 'text-white' : 'text-gray-600 italic'}>
                  {formData.owner || '—'}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-gray-400">Location:</span>
                <span className={formData.location ? 'text-white' : 'text-gray-600 italic'}>
                  {formData.location || '—'}
                </span>
              </div>
              <div>
                <span className="text-gray-400 block mb-1">Notes:</span>
                <p className={`text-sm p-2 rounded ${formData.notes ? 'text-white bg-slate-700/50' : 'text-gray-600 italic'}`}>
                  {formData.notes || '—'}
                </p>
              </div>
            </div>
          )}
        </div>

        {/* Actions */}
        <div className="border-t border-slate-700 pt-4 space-y-2">
          <button
            onClick={handleRescan}
            disabled={rescanning || !client.is_online}
            className="w-full flex items-center justify-center gap-2 px-4 py-2 bg-slate-700 hover:bg-slate-600 text-gray-300 rounded transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
          >
            <RefreshCw className={`w-4 h-4 ${rescanning ? 'animate-spin' : ''}`} />
            {rescanning ? 'Scanning...' : 'Rescan Ports'}
          </button>
          {!client.is_online && (
            <p className="text-xs text-gray-500 text-center">Device must be online to rescan</p>
          )}
          <button
            onClick={() => setShowSshModal(true)}
            className="w-full flex items-center justify-center gap-2 px-4 py-2 bg-blue-600 hover:bg-blue-500 text-white rounded transition-colors"
          >
            <Terminal className="w-4 h-4" />
            Generate SSH Config
          </button>
        </div>

        {showSshModal && (
          <SshConfigModal
            clientIds={[client.id]}
            onClose={() => setShowSshModal(false)}
          />
        )}

        {/* Status history */}
        {client.status_history && client.status_history.length > 0 && (
          <div className="border-t border-slate-700 pt-4">
            <h3 className="text-sm font-medium text-gray-300 mb-2">Recent Activity</h3>
            <div className="space-y-1 max-h-32 overflow-y-auto">
              {client.status_history.slice(0, 10).map((entry, idx) => (
                <div key={idx} className="flex items-center justify-between text-xs py-1">
                  <span className={entry.status === 'online' ? 'text-green-400' : 'text-gray-500'}>
                    {entry.status === 'online' ? 'Came online' : 'Went offline'}
                  </span>
                  <span className="text-gray-500">
                    {new Date(entry.recorded_at).toLocaleString()}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* SSH Sessions */}
        {hasSsh && (
          <div className="border-t border-slate-700 pt-4">
            <button
              onClick={() => setSshExpanded(v => !v)}
              className="flex items-center justify-between w-full text-left"
            >
              <h3 className="text-sm font-medium text-gray-300 flex items-center gap-2">
                <Terminal className="w-4 h-4 text-teal-400" />
                SSH Sessions
                {client.ssh_active && (
                  <span className="px-1.5 py-0.5 rounded-full text-xs bg-teal-500/20 text-teal-400">active</span>
                )}
              </h3>
              {sshExpanded
                ? <ChevronDown className="w-4 h-4 text-gray-400" />
                : <ChevronRight className="w-4 h-4 text-gray-400" />
              }
            </button>

            {sshExpanded && (
              <div className="mt-3 space-y-3">
                {/* Active sessions */}
                {sshSessions.active.length > 0 ? (
                  <div className="space-y-1">
                    <p className="text-xs text-teal-400 uppercase tracking-wide">Active</p>
                    {sshSessions.active.map(s => (
                      <div key={s.id} className="px-3 py-2 rounded bg-teal-500/10 border border-teal-500/20 text-xs space-y-0.5">
                        <div className="flex justify-between">
                          <span className="font-mono text-teal-300">{s.username}</span>
                          <span className="text-gray-400">{s.terminal}</span>
                        </div>
                        {s.connected_from && (
                          <div className="text-gray-400 font-mono truncate">{s.connected_from}</div>
                        )}
                        <div className="text-gray-500">{new Date(s.detected_at).toLocaleString()}</div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-xs text-gray-500 italic">No active sessions</p>
                )}

                {/* Session history */}
                {sshSessions.history.filter(s => !s.is_active).length > 0 && (
                  <div className="space-y-1">
                    <p className="text-xs text-gray-400 uppercase tracking-wide">History</p>
                    <div className="max-h-40 overflow-y-auto space-y-1">
                      {sshSessions.history.filter(s => !s.is_active).map(s => {
                        const duration = s.ended_at
                          ? Math.round((new Date(s.ended_at) - new Date(s.detected_at)) / 1000)
                          : null
                        return (
                          <div key={s.id} className="flex items-center justify-between text-xs py-1 border-b border-slate-700/50">
                            <span className="font-mono text-gray-300">{s.username}</span>
                            <span className="text-gray-500">{s.terminal}</span>
                            <span className="text-gray-500">
                              {duration !== null
                                ? duration >= 60
                                  ? `${Math.floor(duration / 60)}m ${duration % 60}s`
                                  : `${duration}s`
                                : '—'}
                            </span>
                          </div>
                        )
                      })}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  )
}

export default ClientDetail

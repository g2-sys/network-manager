import { useState, useEffect, useCallback, useRef } from 'react'
import { io } from 'socket.io-client'
import Dashboard from './components/Dashboard'
import ClientList from './components/ClientList'
import ClientDetail from './components/ClientDetail'
import FindDevice from './components/FindDevice'
import Notifications from './components/Notifications'
import Header from './components/Header'
import AwsInstances from './components/AwsInstances'
import AwsPasswordModal from './components/AwsPasswordModal'
import FeedbackWidget from './components/FeedbackWidget'

const socket = io(window.location.origin, {
  transports: ['websocket', 'polling']
})

function App() {
  const [clients, setClients] = useState([])
  const [selectedClient, setSelectedClient] = useState(null)
  const [notifications, setNotifications] = useState([])
  const [scanStatus, setScanStatus] = useState({ isScanning: false })
  const [activeTab, setActiveTab] = useState('network')
  const [showAwsPasswordModal, setShowAwsPasswordModal] = useState(false)
  const [filter, setFilter] = useState({ status: 'all', search: '' })
  const [stats, setStats] = useState(null)
  const [deviceTypes, setDeviceTypes] = useState([
    { value: 'jetson-nx', label: 'Jetson NX' },
    { value: 'jetson-thor', label: 'Jetson Thor' },
    { value: 'jetson-spark', label: 'Jetson Spark' },
    { value: 'simulator', label: 'Simulator' },
    { value: 'work-laptop', label: 'Work Laptop' },
    { value: 'personal-device', label: 'Personal Device' },
    { value: 'router', label: 'Router' },
    { value: 'nuc', label: 'NUC' },
  ])

  const handleTabChange = (tab) => {
    if (tab === 'aws' && sessionStorage.getItem('awsAuthenticated') !== 'true') {
      setShowAwsPasswordModal(true)
    } else {
      setActiveTab(tab)
    }
  }

  // Find Device feature
  const [findDevicePhase, setFindDevicePhase] = useState(null) // null|'disconnect'|'scanning-baseline'|'waiting'|'scanning-compare'|'results'
  const [findDeviceResults, setFindDeviceResults] = useState([])
  const findDeviceBaselineRef = useRef(new Set()) // Set of IP strings from baseline quick scan

  // Fetch clients
  const fetchClients = useCallback(async () => {
    try {
      const params = new URLSearchParams()
      if (filter.status === 'new') {
        params.set('known', 'false')
      } else if (filter.status !== 'all') {
        params.set('status', filter.status)
      }
      if (filter.search) params.set('search', filter.search)

      const res = await fetch(`/api/clients?${params}`)
      const data = await res.json()
      setClients(data)
    } catch (err) {
      console.error('Failed to fetch clients:', err)
    }
  }, [filter])

  // Fetch stats
  const fetchStats = async () => {
    try {
      const res = await fetch('/api/clients/stats/summary')
      const data = await res.json()
      setStats(data)
    } catch (err) {
      console.error('Failed to fetch stats:', err)
    }
  }

  // Fetch scan status
  const fetchScanStatus = async () => {
    try {
      const res = await fetch('/api/scanner/status')
      const data = await res.json()
      setScanStatus(data)
    } catch (err) {
      console.error('Failed to fetch scan status:', err)
    }
  }

  // Fetch saved device types from settings (falls back to defaults if not saved yet)
  const fetchDeviceTypes = async () => {
    try {
      const res = await fetch('/api/settings/device_types')
      if (res.ok) {
        const data = await res.json()
        if (Array.isArray(data.value) && data.value.length > 0) {
          setDeviceTypes(data.value)
        }
      }
    } catch (err) {
      // silently fall back to defaults
    }
  }

  // Add a new device type and persist it
  const addDeviceType = async (label) => {
    const value = label.toLowerCase().replace(/\s+/g, '-').replace(/[^a-z0-9-]/g, '')
    const newType = { value, label }
    const updated = [...deviceTypes, newType]
    setDeviceTypes(updated)
    try {
      const res = await fetch('/api/settings/device_types', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ value: updated })
      })
      if (!res.ok) {
        setDeviceTypes(deviceTypes)
        console.error('Failed to save device types:', await res.text())
        addNotification({ type: 'error', message: 'Failed to save device type. Please try again.' })
      }
    } catch (err) {
      setDeviceTypes(deviceTypes)
      console.error('Failed to save device types:', err)
      addNotification({ type: 'error', message: 'Failed to save device type. Please try again.' })
    }
    return value
  }

  // Add notification
  const addNotification = (notification) => {
    const id = Date.now()
    setNotifications(prev => [...prev, { ...notification, id }])

    // Auto-remove after 10 seconds
    setTimeout(() => {
      setNotifications(prev => prev.filter(n => n.id !== id))
    }, 10000)
  }

  // Remove notification
  const removeNotification = (id) => {
    setNotifications(prev => prev.filter(n => n.id !== id))
  }

  // Trigger manual scan
  const triggerScan = async () => {
    try {
      await fetch('/api/scanner/scan', { method: 'POST' })
    } catch (err) {
      console.error('Failed to trigger scan:', err)
    }
  }

  // Stop current scan
  const stopScan = async () => {
    try {
      await fetch('/api/scanner/stop', { method: 'POST' })
    } catch (err) {
      console.error('Failed to stop scan:', err)
    }
  }

  // Find Device: open modal and ask user to disconnect device first
  const startFindDevice = () => {
    setFindDevicePhase('disconnect')
  }

  // Find Device: step 1 — user confirmed device is disconnected, run quick baseline scan
  const confirmDisconnected = async () => {
    setFindDevicePhase('scanning-baseline')
    try {
      const res = await fetch('/api/scanner/quick-scan', { method: 'POST' })
      const { hosts } = await res.json()
      findDeviceBaselineRef.current = new Set(hosts.map(h => h.ip))
    } catch (err) {
      console.error('Baseline scan failed:', err)
    }
    setFindDevicePhase('waiting')
  }

  // Find Device: step 2 — run quick compare scan after user connects device
  const scanForDevice = async () => {
    setFindDevicePhase('scanning-compare')
    try {
      const res = await fetch('/api/scanner/quick-scan', { method: 'POST' })
      const { hosts } = await res.json()
      const newHosts = hosts.filter(h => !findDeviceBaselineRef.current.has(h.ip))
      setFindDeviceResults(newHosts)
    } catch (err) {
      console.error('Compare scan failed:', err)
      setFindDeviceResults([])
    }
    setFindDevicePhase('results')
  }

  const closeFindDevice = () => {
    setFindDevicePhase(null)
    setFindDeviceResults([])
  }

  // Update client
  const updateClient = async (id, updates) => {
    try {
      const res = await fetch(`/api/clients/${id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(updates)
      })
      const updated = await res.json()

      setClients(prev => prev.map(c => c.id === id ? { ...c, ...updated } : c))

      if (selectedClient?.id === id) {
        setSelectedClient(prev => ({ ...prev, ...updated }))
      }

      return updated
    } catch (err) {
      console.error('Failed to update client:', err)
      throw err
    }
  }

  // Rescan client
  const rescanClient = async (id) => {
    try {
      const res = await fetch(`/api/clients/${id}/rescan`, { method: 'POST' })
      const updated = await res.json()

      setClients(prev => prev.map(c => c.id === id ? updated : c))

      if (selectedClient?.id === id) {
        setSelectedClient(updated)
      }
    } catch (err) {
      console.error('Failed to rescan client:', err)
    }
  }

  // Fetch client details
  const fetchClientDetails = async (id) => {
    try {
      const res = await fetch(`/api/clients/${id}`)
      const data = await res.json()
      setSelectedClient(data)
    } catch (err) {
      console.error('Failed to fetch client details:', err)
    }
  }

  // Initial data load
  useEffect(() => {
    fetchClients()
    fetchStats()
    fetchScanStatus()
    fetchDeviceTypes()
  }, [fetchClients])

  // Socket event handlers
  useEffect(() => {
    socket.on('connect', () => {
      console.log('Connected to server')
    })

    socket.on('scan-started', () => {
      setScanStatus(prev => ({ ...prev, isScanning: true }))
    })

    socket.on('scan-stopped', () => {
      setScanStatus(prev => ({ ...prev, isScanning: false }))
    })

    socket.on('scan-completed', (data) => {
      setScanStatus(prev => ({ ...prev, isScanning: false, lastScan: data }))
      fetchClients()
      fetchStats()
    })

    socket.on('new-client', (client) => {
      addNotification({
        type: 'new-client',
        title: 'New Device Detected!',
        message: `${client.hostname || client.ip_address} (${client.vendor || 'Unknown vendor'})`,
        client
      })
      // Add device immediately to state so it appears as soon as it's discovered,
      // not after the full scan completes
      setClients(prev => {
        if (prev.some(c => c.id === client.id)) return prev
        return [client, ...prev]
      })
      fetchStats()
    })

    socket.on('client-online', (data) => {
      addNotification({
        type: 'client-online',
        title: 'Device Online',
        message: `${data.friendly_name || data.hostname || data.ip} is now online`
      })
      setClients(prev => prev.map(c =>
        c.id === data.id ? { ...c, is_online: true, ip_address: data.ip || c.ip_address } : c
      ))
    })

    socket.on('client-offline', (data) => {
      addNotification({
        type: 'client-offline',
        title: 'Device Offline',
        message: `${data.friendly_name || data.hostname || data.ip} went offline`
      })
      setClients(prev => prev.map(c =>
        c.id === data.id ? { ...c, is_online: false } : c
      ))
    })

    socket.on('client-updated', (client) => {
      setClients(prev => prev.map(c => c.id === client.id ? { ...c, ...client } : c))
      if (selectedClient?.id === client.id) {
        setSelectedClient(prev => ({ ...prev, ...client }))
      }
    })

    socket.on('client-ports-updated', ({ clientId, ports }) => {
      setClients(prev => prev.map(c =>
        c.id === clientId ? { ...c, ports } : c
      ))
      if (selectedClient?.id === clientId) {
        setSelectedClient(prev => ({ ...prev, ports }))
      }
    })

    socket.on('ssh-session-started', ({ clientId, friendlyName, ipAddress, username }) => {
      setClients(prev => prev.map(c =>
        c.id === clientId ? { ...c, ssh_active: true } : c
      ))
      addNotification({
        type: 'ssh-session-started',
        title: 'SSH Session Opened',
        message: `${friendlyName || ipAddress} — ${username}`
      })
    })

    socket.on('ssh-session-ended', ({ clientId }) => {
      setClients(prev => prev.map(c =>
        c.id === clientId ? { ...c, ssh_active: false } : c
      ))
    })

    return () => {
      socket.off('connect')
      socket.off('scan-started')
      socket.off('scan-stopped')
      socket.off('scan-completed')
      socket.off('new-client')
      socket.off('client-online')
      socket.off('client-offline')
      socket.off('client-updated')
      socket.off('client-ports-updated')
      socket.off('ssh-session-started')
      socket.off('ssh-session-ended')
    }
  }, [selectedClient?.id, fetchClients])

  return (
    <div className="min-h-screen bg-slate-900">
      <Header
        scanStatus={scanStatus}
        onTriggerScan={triggerScan}
        onStopScan={stopScan}
        onFindDevice={startFindDevice}
        activeTab={activeTab}
        onTabChange={handleTabChange}
      />

      <div className="container mx-auto px-4 py-6">
        {activeTab === 'aws' ? (
          <AwsInstances socket={socket} />
        ) : (
          <>
            <Dashboard
              stats={stats}
              activeFilter={filter.status}
              onFilterChange={setFilter}
            />

            <div className="mt-6 grid grid-cols-1 lg:grid-cols-3 gap-6">
              <div className="lg:col-span-2">
                <ClientList
                  clients={clients}
                  filter={filter}
                  onFilterChange={setFilter}
                  onSelectClient={fetchClientDetails}
                  selectedClientId={selectedClient?.id}
                  deviceTypes={deviceTypes}
                />
              </div>

              <div className="lg:col-span-1">
                {selectedClient ? (
                  <ClientDetail
                    client={selectedClient}
                    onUpdate={updateClient}
                    onRescan={rescanClient}
                    onClose={() => setSelectedClient(null)}
                    deviceTypes={deviceTypes}
                    onAddDeviceType={addDeviceType}
                    socket={socket}
                  />
                ) : (
                  <div className="bg-slate-800 rounded-lg p-6 text-center text-gray-400">
                    <p>Select a device to view details</p>
                  </div>
                )}
              </div>
            </div>
          </>
        )}
      </div>

      <Notifications
        notifications={notifications}
        onDismiss={removeNotification}
        onSelectClient={fetchClientDetails}
      />

      <FeedbackWidget />

      {showAwsPasswordModal && (
        <AwsPasswordModal
          onSuccess={() => { setShowAwsPasswordModal(false); setActiveTab('aws') }}
          onCancel={() => setShowAwsPasswordModal(false)}
        />
      )}

      {findDevicePhase && (
        <FindDevice
          phase={findDevicePhase}
          results={findDeviceResults}
          onConfirmDisconnected={confirmDisconnected}
          onScanForDevice={scanForDevice}
          onClose={closeFindDevice}
        />
      )}
    </div>
  )
}

export default App

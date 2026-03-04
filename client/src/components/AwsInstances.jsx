import { useState, useEffect, useCallback, useRef } from 'react'
import { RefreshCw, Play, Square, Cloud, AlertTriangle, Server, DollarSign, Clock, User, MapPin } from 'lucide-react'

const STATE_COLORS = {
  running:      'text-green-400 bg-green-400/10 border-green-400/20',
  stopped:      'text-gray-400 bg-gray-400/10 border-gray-400/20',
  pending:      'text-yellow-400 bg-yellow-400/10 border-yellow-400/20',
  stopping:     'text-orange-400 bg-orange-400/10 border-orange-400/20',
  'shutting-down': 'text-red-400 bg-red-400/10 border-red-400/20',
  terminated:   'text-red-400 bg-red-400/10 border-red-400/20',
}

function StateBadge({ state }) {
  const color = STATE_COLORS[state] || 'text-gray-400 bg-gray-400/10 border-gray-400/20'
  const isRunning = state === 'running'
  const isTransitioning = state === 'pending' || state === 'stopping' || state === 'shutting-down'

  return (
    <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium border ${color}`}>
      <span className={`w-1.5 h-1.5 rounded-full ${
        isRunning ? 'bg-green-400 animate-pulse' :
        isTransitioning ? 'bg-yellow-400 animate-pulse' :
        'bg-gray-500'
      }`} />
      {state}
    </span>
  )
}

function calcCost(hourlyRate, launchTime) {
  if (!hourlyRate || !launchTime) return null
  const hours = (Date.now() - new Date(launchTime).getTime()) / 3_600_000
  return hourlyRate * hours
}


function CostTicker({ hourlyRate, launchTime, state }) {
  const [cost, setCost] = useState(null)

  useEffect(() => {
    if (state !== 'running' || !hourlyRate || !launchTime) {
      setCost(null)
      return
    }
    const update = () => setCost(calcCost(hourlyRate, launchTime))
    update()
    const timer = setInterval(update, 60000)
    return () => clearInterval(timer)
  }, [hourlyRate, launchTime, state])

  if (cost === null) return <span className="text-gray-500 text-xs">N/A</span>
  return <span>${cost.toFixed(2)}</span>
}

function UptimeTicker({ launchTime, state }) {
  const [uptime, setUptime] = useState('')

  useEffect(() => {
    if (state !== 'running' || !launchTime) {
      setUptime('—')
      return
    }

    function calc() {
      const ms = Date.now() - new Date(launchTime).getTime()
      if (ms <= 0) { setUptime('0m'); return }
      const totalMinutes = Math.floor(ms / 60000)
      const days = Math.floor(totalMinutes / 1440)
      const hours = Math.floor((totalMinutes % 1440) / 60)
      const minutes = totalMinutes % 60
      if (days > 0) setUptime(`${days}d ${hours}h ${minutes}m`)
      else if (hours > 0) setUptime(`${hours}h ${minutes}m`)
      else setUptime(`${minutes}m`)
    }

    calc()
    const timer = setInterval(calc, 60000)
    return () => clearInterval(timer)
  }, [launchTime, state])

  return <span>{uptime}</span>
}

function InstanceCard({ instance, onStart, onStop, onForceStop }) {
  const [loading, setLoading] = useState(false)
  const [forceLoading, setForceLoading] = useState(false)
  const [localState, setLocalState] = useState(instance.state)

  useEffect(() => {
    setLocalState(instance.state)
  }, [instance.state])

  const isRunning = localState === 'running'
  const isStopped = localState === 'stopped'
  const isStopping = localState === 'stopping'
  const isTransitioning = localState === 'pending' || localState === 'stopping' || localState === 'shutting-down'

  const handleStart = async () => {
    setLoading(true)
    setLocalState('pending')
    try { await onStart(instance.region, instance.instanceId) }
    catch { setLocalState(instance.state) }
    finally { setLoading(false) }
  }

  const handleStop = async () => {
    setLoading(true)
    setLocalState('stopping')
    try { await onStop(instance.region, instance.instanceId) }
    catch { setLocalState(instance.state) }
    finally { setLoading(false) }
  }

  const handleForceStop = async () => {
    setForceLoading(true)
    try { await onForceStop(instance.region, instance.instanceId) }
    catch { /* state will be refreshed by poll */ }
    finally { setForceLoading(false) }
  }

  return (
    <div className="bg-slate-800 rounded-lg p-5 border border-slate-700 hover:border-slate-600 transition-colors">
      <div className="flex items-start justify-between gap-4">
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <h3 className="text-white font-semibold truncate">{instance.name}</h3>
            <StateBadge state={localState} />
          </div>
          <p className="text-gray-500 text-xs font-mono mt-0.5">{instance.instanceId}</p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {isRunning && (
            <button
              onClick={handleStop}
              disabled={loading || isTransitioning}
              title="Stop instance"
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm font-medium bg-red-600/20 hover:bg-red-600/40 text-red-400 border border-red-500/20 disabled:opacity-40 disabled:cursor-not-allowed transition-all"
            >
              {loading ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Square className="w-3.5 h-3.5 fill-current" />}
              Stop
            </button>
          )}
          {isStopped && (
            <button
              onClick={handleStart}
              disabled={loading || isTransitioning}
              title="Start instance"
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm font-medium bg-green-600/20 hover:bg-green-600/40 text-green-400 border border-green-500/20 disabled:opacity-40 disabled:cursor-not-allowed transition-all"
            >
              {loading ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Play className="w-3.5 h-3.5 fill-current" />}
              Start
            </button>
          )}
          {isTransitioning && (
            <span className="flex items-center gap-1.5 px-3 py-1.5 text-sm text-yellow-400">
              <RefreshCw className="w-3.5 h-3.5 animate-spin" />
              {localState}...
            </span>
          )}
          {isStopping && (
            <button
              onClick={handleForceStop}
              disabled={forceLoading}
              title="Force stop — immediately cuts power, may cause data loss"
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm font-medium bg-orange-600/20 hover:bg-orange-600/40 text-orange-400 border border-orange-500/20 disabled:opacity-40 disabled:cursor-not-allowed transition-all"
            >
              {forceLoading ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Square className="w-3.5 h-3.5 fill-current" />}
              Force Stop
            </button>
          )}
        </div>
      </div>

      <div className="mt-4 grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="flex items-center gap-2 text-sm">
          <Server className="w-3.5 h-3.5 text-gray-500 shrink-0" />
          <span className="text-gray-400 truncate">{instance.instanceType}</span>
        </div>

        <div className="flex items-center gap-2 text-sm">
          <MapPin className="w-3.5 h-3.5 text-gray-500 shrink-0" />
          <span className="text-gray-400 truncate">{instance.region}</span>
        </div>

        <div className="flex items-center gap-2 text-sm">
          <Clock className="w-3.5 h-3.5 text-gray-500 shrink-0" />
          <span className="text-gray-400">
            <UptimeTicker launchTime={instance.launchTime} state={localState} />
          </span>
        </div>

        <div className="flex items-center gap-2 text-sm">
          <User className="w-3.5 h-3.5 text-gray-500 shrink-0" />
          <span className="text-gray-400 truncate" title={instance.launchedBy ? `Created by: ${instance.launchedBy}` : undefined}>
            {instance.lastStartedBy || instance.launchedBy || 'Unknown'}
          </span>
        </div>
      </div>

      <div className="mt-3 pt-3 border-t border-slate-700 flex items-center justify-between">
        <div className="flex items-center gap-1.5 text-sm text-emerald-400">
          <DollarSign className="w-3.5 h-3.5" />
          <CostTicker hourlyRate={instance.hourlyRate} launchTime={instance.launchTime} state={localState} />
          {instance.hourlyRate && isRunning && <span className="text-gray-500 text-xs">estimated so far</span>}
        </div>
        {instance.hourlyRate && (
          <span className="text-xs text-gray-500">${instance.hourlyRate}/hr</span>
        )}
      </div>

      {(instance.publicIp || instance.privateIp) && (
        <div className="mt-2 flex flex-wrap gap-2">
          {instance.publicIp && (
            <span className="text-xs text-gray-500 font-mono">pub: {instance.publicIp}</span>
          )}
          {instance.privateIp && (
            <span className="text-xs text-gray-500 font-mono">pri: {instance.privateIp}</span>
          )}
        </div>
      )}
    </div>
  )
}

export default function AwsInstances({ socket }) {
  const [instances, setInstances] = useState([])
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [error, setError] = useState(null)
  const [unconfigured, setUnconfigured] = useState(false)
  const [lastUpdated, setLastUpdated] = useState(null)
  const intervalRef = useRef(null)

  const fetchInstances = useCallback(async (isBackground = false) => {
    if (!isBackground) setLoading(true)
    else setRefreshing(true)
    setError(null)

    try {
      const res = await fetch('/api/aws/instances')
      const data = await res.json()

      if (!res.ok) {
        if (data.unconfigured) { setUnconfigured(true); return }
        throw new Error(data.error || 'Failed to fetch instances')
      }

      setInstances(data)
      setLastUpdated(new Date())
      setUnconfigured(false)
    } catch (err) {
      setError(err.message)
    } finally {
      setLoading(false)
      setRefreshing(false)
    }
  }, [])

  const TRANSITIONAL = ['pending', 'stopping', 'shutting-down']
  const hasTransitioning = instances.some(i => TRANSITIONAL.includes(i.state))

  useEffect(() => {
    fetchInstances()
  }, [fetchInstances])

  useEffect(() => {
    clearInterval(intervalRef.current)
    const interval = hasTransitioning ? 5000 : 30000
    intervalRef.current = setInterval(() => fetchInstances(true), interval)
    return () => clearInterval(intervalRef.current)
  }, [fetchInstances, hasTransitioning])

  // Listen for socket state updates from start/stop actions
  useEffect(() => {
    if (!socket) return
    const handler = ({ instanceId, region, state }) => {
      setInstances(prev => prev.map(inst =>
        inst.instanceId === instanceId && inst.region === region
          ? { ...inst, state }
          : inst
      ))
    }
    socket.on('aws-instance-updated', handler)
    return () => socket.off('aws-instance-updated', handler)
  }, [socket])

  const startInstance = async (region, instanceId) => {
    const res = await fetch(`/api/aws/instances/${region}/${instanceId}/start`, { method: 'POST' })
    if (!res.ok) {
      const data = await res.json()
      throw new Error(data.error || 'Failed to start instance')
    }
  }

  const stopInstance = async (region, instanceId) => {
    const res = await fetch(`/api/aws/instances/${region}/${instanceId}/stop`, { method: 'POST' })
    if (!res.ok) {
      const data = await res.json()
      throw new Error(data.error || 'Failed to stop instance')
    }
  }

  const forceStopInstance = async (region, instanceId) => {
    const res = await fetch(`/api/aws/instances/${region}/${instanceId}/force-stop`, { method: 'POST' })
    if (!res.ok) {
      const data = await res.json()
      throw new Error(data.error || 'Failed to force stop instance')
    }
  }

  const running = instances.filter(i => i.state === 'running')
  const stopped = instances.filter(i => i.state === 'stopped')

  const [costPeriod, setCostPeriod] = useState('monthly')
  const [costs, setCosts] = useState({ daily: null, weekly: null, monthly: null })
  const [costsError, setCostsError] = useState(null)

  const fetchCosts = useCallback(async () => {
    try {
      const res = await fetch('/api/aws/costs')
      const data = await res.json()
      if (res.ok) {
        setCosts({ daily: data.daily, weekly: data.weekly, monthly: data.monthly })
        setCostsError(data.stale ? 'Using cached data' : null)
      } else {
        setCostsError(data.error || 'Cost data unavailable')
      }
    } catch {
      setCostsError('Cost data unavailable')
    }
  }, [])

  useEffect(() => {
    fetchCosts()
    const timer = setInterval(fetchCosts, 60 * 60 * 1000)
    return () => clearInterval(timer)
  }, [fetchCosts])

  if (unconfigured) {
    return (
      <div className="max-w-2xl mx-auto mt-12 bg-slate-800 rounded-lg p-8 border border-slate-700 text-center">
        <Cloud className="w-12 h-12 text-gray-500 mx-auto mb-4" />
        <h2 className="text-white text-xl font-semibold mb-2">AWS Not Configured</h2>
        <p className="text-gray-400 mb-6">Add your AWS credentials to the <code className="text-blue-400">.env</code> file to get started.</p>
        <div className="bg-slate-900 rounded-lg p-4 text-left text-sm font-mono">
          <p className="text-gray-500"># .env</p>
          <p className="text-green-400">AWS_ACCESS_KEY_ID=<span className="text-gray-300">your_key</span></p>
          <p className="text-green-400">AWS_SECRET_ACCESS_KEY=<span className="text-gray-300">your_secret</span></p>
          <p className="text-green-400">AWS_REGIONS=<span className="text-gray-300">us-east-1,eu-west-1</span></p>
        </div>
        <p className="text-gray-500 text-sm mt-4">Required IAM permissions: <code className="text-gray-400">ec2:DescribeInstances, ec2:StartInstances, ec2:StopInstances</code></p>
      </div>
    )
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center py-20">
        <RefreshCw className="w-8 h-8 text-blue-500 animate-spin" />
        <span className="ml-3 text-gray-400">Loading AWS instances...</span>
      </div>
    )
  }

  if (error) {
    return (
      <div className="max-w-2xl mx-auto mt-12 bg-slate-800 rounded-lg p-8 border border-red-500/20 text-center">
        <AlertTriangle className="w-10 h-10 text-red-400 mx-auto mb-3" />
        <h2 className="text-white font-semibold mb-1">Error fetching instances</h2>
        <p className="text-gray-400 text-sm mb-4">{error}</p>
        <button
          onClick={() => fetchInstances()}
          className="px-4 py-2 bg-blue-600 hover:bg-blue-500 text-white rounded-lg text-sm font-medium transition-colors"
        >
          Retry
        </button>
      </div>
    )
  }

  return (
    <div>
      {/* Stats bar */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 mb-6">
        <div className="bg-slate-800 rounded-lg p-4 border border-slate-700">
          <p className="text-gray-400 text-sm">Total Instances</p>
          <p className="text-2xl font-bold text-white mt-1">{instances.length}</p>
        </div>
        <div className="bg-slate-800 rounded-lg p-4 border border-slate-700">
          <p className="text-gray-400 text-sm">Running</p>
          <p className="text-2xl font-bold text-green-400 mt-1">{running.length}</p>
        </div>
        <div className="bg-slate-800 rounded-lg p-4 border border-slate-700">
          <p className="text-gray-400 text-sm">Stopped</p>
          <p className="text-2xl font-bold text-gray-400 mt-1">{stopped.length}</p>
        </div>
        <div className="bg-slate-800 rounded-lg p-4 border border-slate-700">
          <div className="flex items-center justify-between mb-1">
            <p className="text-gray-400 text-sm">Est. Cost</p>
            <div className="flex gap-1">
              {[['daily', 'Today'], ['weekly', 'Week'], ['monthly', 'Month']].map(([val, label]) => (
                <button
                  key={val}
                  onClick={() => setCostPeriod(val)}
                  className={`px-1.5 py-0.5 rounded text-xs transition-colors ${
                    costPeriod === val ? 'bg-emerald-600 text-white' : 'text-gray-500 hover:text-gray-300'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
          <p className="text-2xl font-bold text-emerald-400">
            {costs[costPeriod] !== null ? `$${costs[costPeriod].toFixed(2)}` : '—'}
          </p>
          {costsError && <p className="text-xs text-yellow-500 mt-0.5">{costsError}</p>}
        </div>
      </div>

      {/* Header row */}
      <div className="flex items-center justify-between mb-4">
        <h2 className="text-white font-semibold text-lg">EC2 Instances</h2>
        <div className="flex items-center gap-3">
          {lastUpdated && (
            <span className="text-gray-500 text-xs">
              Updated {lastUpdated.toLocaleTimeString()}
            </span>
          )}
          <button
            onClick={() => fetchInstances(true)}
            disabled={refreshing}
            className="flex items-center gap-2 px-3 py-1.5 rounded-lg text-sm font-medium bg-slate-700 hover:bg-slate-600 text-gray-300 disabled:opacity-50 transition-all"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>
      </div>

      {/* Instance list */}
      {instances.length === 0 ? (
        <div className="bg-slate-800 rounded-lg p-12 border border-slate-700 text-center">
          <Cloud className="w-10 h-10 text-gray-600 mx-auto mb-3" />
          <p className="text-gray-400">No instances found in the configured regions.</p>
          <p className="text-gray-500 text-sm mt-1">Check your <code className="text-gray-400">AWS_REGIONS</code> setting.</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
          {instances.map(instance => (
            <InstanceCard
              key={`${instance.region}-${instance.instanceId}`}
              instance={instance}
              onStart={startInstance}
              onStop={stopInstance}
              onForceStop={forceStopInstance}
            />
          ))}
        </div>
      )}
    </div>
  )
}

import { X, RefreshCw, Wifi, CheckCircle, AlertCircle, Copy, WifiOff } from 'lucide-react'

// phase: 'disconnect' | 'scanning-baseline' | 'waiting' | 'scanning-compare' | 'results'
function FindDevice({ phase, results, onConfirmDisconnected, onScanForDevice, onClose }) {
  const copyToClipboard = (text) => {
    navigator.clipboard.writeText(text).catch(() => {})
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm">
      <div className="bg-slate-800 rounded-xl shadow-2xl border border-slate-700 w-full max-w-md mx-4">

        {/* Header */}
        <div className="flex items-center justify-between p-5 border-b border-slate-700">
          <div className="flex items-center gap-3">
            <div className="p-2 bg-blue-500/20 rounded-lg">
              <Wifi className="w-5 h-5 text-blue-400" />
            </div>
            <h2 className="text-lg font-semibold text-white">Find a Device</h2>
          </div>
          <button
            onClick={onClose}
            className="p-2 rounded-lg text-gray-400 hover:text-white hover:bg-slate-700 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-5">

          {/* Step indicators */}
          <div className="flex items-center gap-2 text-xs">
            <StepDot
              n={1}
              label="Disconnect"
              done={phase !== 'disconnect'}
              active={phase === 'disconnect'}
            />
            <div className="flex-1 h-px bg-slate-700" />
            <StepDot
              n={2}
              label="Baseline scan"
              done={phase !== 'disconnect' && phase !== 'scanning-baseline'}
              active={phase === 'scanning-baseline'}
            />
            <div className="flex-1 h-px bg-slate-700" />
            <StepDot
              n={3}
              label="Connect device"
              done={phase === 'scanning-compare' || phase === 'results'}
              active={phase === 'waiting'}
            />
            <div className="flex-1 h-px bg-slate-700" />
            <StepDot
              n={4}
              label="Results"
              done={phase === 'results'}
              active={phase === 'scanning-compare'}
            />
          </div>

          {/* Phase content */}
          {phase === 'disconnect' && (
            <div className="space-y-4">
              <div className="flex items-start gap-3 p-4 bg-yellow-500/10 border border-yellow-500/30 rounded-lg">
                <WifiOff className="w-5 h-5 text-yellow-400 mt-0.5 shrink-0" />
                <div>
                  <p className="text-white font-medium">Disconnect the device first</p>
                  <p className="text-sm text-gray-400 mt-1">
                    Make sure the device you're looking for is <span className="text-yellow-400 font-medium">not connected</span> to the network before scanning the baseline.
                  </p>
                </div>
              </div>
              <button
                onClick={onConfirmDisconnected}
                className="w-full flex items-center justify-center gap-2 px-4 py-3 bg-blue-600 hover:bg-blue-500 text-white font-medium rounded-lg transition-colors"
              >
                <CheckCircle className="w-4 h-4" />
                It's disconnected — Start baseline scan
              </button>
            </div>
          )}

          {phase === 'scanning-baseline' && (
            <div className="text-center py-6 space-y-3">
              <RefreshCw className="w-10 h-10 text-blue-400 animate-spin mx-auto" />
              <p className="text-white font-medium">Scanning the network...</p>
              <p className="text-sm text-gray-400">
                Taking a snapshot of all current devices. This takes about 10–30 seconds.
              </p>
            </div>
          )}

          {phase === 'waiting' && (
            <div className="space-y-4">
              <div className="flex items-start gap-3 p-4 bg-blue-500/10 border border-blue-500/30 rounded-lg">
                <CheckCircle className="w-5 h-5 text-blue-400 mt-0.5 shrink-0" />
                <div>
                  <p className="text-white font-medium">Baseline captured</p>
                  <p className="text-sm text-gray-400 mt-1">
                    Now connect the device you're looking for to the network, then click the button below.
                  </p>
                </div>
              </div>
              <button
                onClick={onScanForDevice}
                className="w-full flex items-center justify-center gap-2 px-4 py-3 bg-blue-600 hover:bg-blue-500 text-white font-medium rounded-lg transition-colors"
              >
                <RefreshCw className="w-4 h-4" />
                Device is connected — Scan now
              </button>
            </div>
          )}

          {phase === 'scanning-compare' && (
            <div className="text-center py-6 space-y-3">
              <RefreshCw className="w-10 h-10 text-green-400 animate-spin mx-auto" />
              <p className="text-white font-medium">Scanning for new devices...</p>
              <p className="text-sm text-gray-400">
                Comparing to baseline to find your device.
              </p>
            </div>
          )}

          {phase === 'results' && (
            <div className="space-y-3">
              {results.length === 0 ? (
                <div className="text-center py-6 space-y-2">
                  <AlertCircle className="w-10 h-10 text-yellow-400 mx-auto" />
                  <p className="text-white font-medium">No new devices found</p>
                  <p className="text-sm text-gray-400">
                    Make sure the device is connected and try again.
                  </p>
                  <button
                    onClick={onScanForDevice}
                    className="mt-2 flex items-center gap-2 mx-auto px-4 py-2 bg-slate-700 hover:bg-slate-600 text-gray-300 rounded-lg transition-colors text-sm"
                  >
                    <RefreshCw className="w-4 h-4" />
                    Try again
                  </button>
                </div>
              ) : (
                <>
                  <div className="flex items-center gap-2 text-green-400">
                    <CheckCircle className="w-4 h-4" />
                    <p className="text-sm font-medium">
                      {results.length} new device{results.length !== 1 ? 's' : ''} found
                    </p>
                  </div>
                  <div className="space-y-2">
                    {results.map(host => (
                      <div
                        key={host.ip}
                        className="flex items-center justify-between p-3 bg-green-500/10 border border-green-500/30 rounded-lg"
                      >
                        <div>
                          <p className="text-white font-mono font-medium">{host.ip}</p>
                          {host.mac && (
                            <p className="text-xs text-gray-500 font-mono">{host.mac}</p>
                          )}
                        </div>
                        <button
                          onClick={() => copyToClipboard(host.ip)}
                          title="Copy IP address"
                          className="p-2 text-gray-400 hover:text-white hover:bg-slate-700 rounded-lg transition-colors"
                        >
                          <Copy className="w-4 h-4" />
                        </button>
                      </div>
                    ))}
                  </div>
                </>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}

function StepDot({ n, label, done, active }) {
  return (
    <div className="flex flex-col items-center gap-1">
      <div className={`
        w-6 h-6 rounded-full flex items-center justify-center text-xs font-bold transition-colors
        ${done ? 'bg-green-500 text-white' : active ? 'bg-blue-500 text-white' : 'bg-slate-700 text-gray-500'}
      `}>
        {done ? <CheckCircle className="w-4 h-4" /> : n}
      </div>
      <span className={`text-xs whitespace-nowrap ${active ? 'text-white' : 'text-gray-500'}`}>
        {label}
      </span>
    </div>
  )
}

export default FindDevice

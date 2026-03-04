import { RefreshCw, Wifi, Search, Square, Cloud } from 'lucide-react'
import FeedbackBell from './FeedbackBell'

function Header({ scanStatus, onTriggerScan, onStopScan, onFindDevice, activeTab, onTabChange }) {
  return (
    <header className="bg-slate-800 border-b border-slate-700 sticky top-0 z-40">
      <div className="container mx-auto px-4 py-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 bg-blue-600 rounded-lg flex items-center justify-center">
              <Wifi className="w-6 h-6" />
            </div>
            <div>
              <h1 className="text-xl font-bold text-white">Network Monitor</h1>
              <p className="text-sm text-gray-400">
                Monitoring: {scanStatus.network || '10.0.0.0/24'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <FeedbackBell />
            {activeTab === 'network' && (
              <>
                {scanStatus.lastScan && (
                  <div className="text-sm text-gray-400 hidden sm:block">
                    Last scan: {new Date(scanStatus.lastScan.completed_at || scanStatus.lastScan.timestamp).toLocaleTimeString()}
                  </div>
                )}

                <button
                  onClick={onFindDevice}
                  disabled={scanStatus.isScanning}
                  className="flex items-center gap-2 px-4 py-2 rounded-lg font-medium transition-all bg-slate-700 hover:bg-slate-600 text-gray-300 disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  <Search className="w-4 h-4" />
                  Find Device
                </button>

                {scanStatus.isScanning ? (
                  <button
                    onClick={onStopScan}
                    className="flex items-center gap-2 px-4 py-2 rounded-lg font-medium transition-all bg-red-600 hover:bg-red-500 text-white"
                  >
                    <Square className="w-4 h-4 fill-current" />
                    Stop Scan
                  </button>
                ) : (
                  <button
                    onClick={onTriggerScan}
                    className="flex items-center gap-2 px-4 py-2 rounded-lg font-medium transition-all bg-blue-600 hover:bg-blue-500 text-white"
                  >
                    <RefreshCw className="w-4 h-4" />
                    Scan Now
                  </button>
                )}
              </>
            )}
          </div>
        </div>

        {/* Tab navigation */}
        <div className="flex gap-1 mt-3 border-t border-slate-700 pt-3">
          <button
            onClick={() => onTabChange('network')}
            className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium transition-all ${
              activeTab === 'network'
                ? 'bg-blue-600 text-white'
                : 'text-gray-400 hover:text-white hover:bg-slate-700'
            }`}
          >
            <Wifi className="w-4 h-4" />
            Network
          </button>
          <button
            onClick={() => onTabChange('aws')}
            className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium transition-all ${
              activeTab === 'aws'
                ? 'bg-blue-600 text-white'
                : 'text-gray-400 hover:text-white hover:bg-slate-700'
            }`}
          >
            <Cloud className="w-4 h-4" />
            AWS Instances
          </button>
        </div>
      </div>
    </header>
  )
}

export default Header

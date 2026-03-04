# Network Monitor

A real-time network monitoring dashboard that discovers and tracks devices on your local network using nmap.

## Features

- **Automatic Device Discovery**: Scans your network periodically to find all connected devices
- **Real-time Updates**: WebSocket-powered live updates when devices come online/offline
- **Device Details**: Shows IP, MAC address, hostname, vendor, and open ports
- **Custom Information**: Add friendly names, device types, owners, locations, and notes
- **New Device Alerts**: Pop-up notifications when new devices are detected
- **Port Scanning**: Detailed service detection on discovered hosts
- **Status History**: Track when devices come online and go offline

## Prerequisites

- **Node.js** 18+
- **PostgreSQL** 12+
- **nmap** installed on your Linux server

### Install nmap

```bash
# Ubuntu/Debian
sudo apt-get install nmap

# CentOS/RHEL
sudo yum install nmap

# Arch
sudo pacman -S nmap
```

## Installation

1. **Clone and install dependencies**:
```bash
cd network-monitor
npm run install:all
```

2. **Configure environment**:
```bash
cp .env.example .env
# Edit .env with your settings
```

3. **Create PostgreSQL database**:
```bash
sudo -u postgres psql
CREATE DATABASE network_monitor;
CREATE USER your_user WITH PASSWORD 'your_password';
GRANT ALL PRIVILEGES ON DATABASE network_monitor TO your_user;
\q
```

4. **Run database migrations**:
```bash
npm run db:migrate
```

5. **Start the application**:
```bash
# Development mode (with hot reload)
npm run dev

# Production mode
npm run build
npm start
```

## Configuration

Edit `.env` file:

```env
# Database
DB_HOST=localhost
DB_PORT=5432
DB_NAME=network_monitor
DB_USER=postgres
DB_PASSWORD=your_password

# Server
PORT=3001
NODE_ENV=production

# Network Scanner
SCAN_NETWORK=10.0.0.0/24    # Your network range
SCAN_INTERVAL_MS=60000       # Scan every 60 seconds
NMAP_PATH=/usr/bin/nmap
```

## Running as a Service (systemd)

Create `/etc/systemd/system/network-monitor.service`:

```ini
[Unit]
Description=Network Monitor
After=network.target postgresql.service

[Service]
Type=simple
User=your_user
WorkingDirectory=/path/to/network-monitor
ExecStart=/usr/bin/node server/index.js
Restart=on-failure
Environment=NODE_ENV=production

[Install]
WantedBy=multi-user.target
```

Enable and start:
```bash
sudo systemctl enable network-monitor
sudo systemctl start network-monitor
```

## Running with Root Privileges (for better nmap results)

Some nmap features (like MAC address detection) require root privileges. You can either:

1. **Run the service as root** (not recommended for production)
2. **Give nmap cap_net_raw capability**:
```bash
sudo setcap cap_net_raw,cap_net_admin,cap_net_bind_service+eip $(which nmap)
```

## API Endpoints

### Clients
- `GET /api/clients` - List all clients (supports `?status=online|offline&search=term`)
- `GET /api/clients/:id` - Get single client with ports and history
- `PUT /api/clients/:id` - Update client info (friendly_name, device_type, etc.)
- `DELETE /api/clients/:id` - Delete a client
- `POST /api/clients/:id/rescan` - Rescan a specific client for open ports
- `GET /api/clients/stats/summary` - Get dashboard statistics

### Scanner
- `POST /api/scanner/scan` - Trigger manual scan
- `GET /api/scanner/status` - Get current scan status
- `GET /api/scanner/history` - Get scan history
- `PUT /api/scanner/config` - Update scanner configuration

### Settings
- `GET /api/settings` - Get all settings
- `PUT /api/settings/:key` - Update a setting

## WebSocket Events

The server emits these events:
- `scan-started` - Network scan has begun
- `scan-completed` - Scan finished with results
- `new-client` - New device discovered
- `client-online` - Known device came online
- `client-offline` - Device went offline
- `client-updated` - Client info was updated
- `client-ports-updated` - Port scan completed

## Tech Stack

- **Backend**: Node.js, Express, Socket.io
- **Frontend**: React, Tailwind CSS, Vite
- **Database**: PostgreSQL
- **Network Scanning**: nmap

## Troubleshooting

### nmap permission denied
```bash
# Check nmap path
which nmap

# Test nmap manually
nmap -sn 10.0.0.0/24
```

### Database connection failed
```bash
# Check PostgreSQL is running
sudo systemctl status postgresql

# Check connection
psql -h localhost -U your_user -d network_monitor
```

### No devices found
- Verify the `SCAN_NETWORK` in .env matches your actual network
- Check if nmap can see devices: `nmap -sn YOUR_NETWORK`
- Ensure the server can reach the network (firewall rules)

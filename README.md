# Network Monitor

A real-time network monitoring dashboard that discovers and tracks devices on your local network using nmap, with optional AWS EC2 instance management.

## Features

- **Automatic Device Discovery**: Scans your network periodically to find all connected devices
- **Real-time Updates**: WebSocket-powered live updates when devices come online/offline
- **Device Details**: Shows IP, MAC address, hostname, vendor, and open ports
- **Custom Information**: Add friendly names, device types, owners, locations, and notes
- **Connection Type Tracking**: Mark devices as WiFi, Wired, or Unknown
- **Device Favorites**: Star devices for quick identification
- **New Device Alerts**: Pop-up notifications when new devices are detected
- **Port Scanning**: Service detection on top 100 ports for discovered hosts
- **Status History**: Track when devices come online and go offline
- **Find Device Wizard**: 4-step flow to identify a newly connected device by IP/MAC
- **Hostname Resolution**: Multi-method resolution (DNS, NetBIOS, mDNS, getent)
- **Batch Hostname Resolution**: Resolve hostnames for all devices at once
- **SSH Config Generator**: Generate ready-to-use `~/.ssh/config` blocks for selected devices
- **AWS EC2 Management**: View, start, and stop EC2 instances across multiple regions
- **AWS Cost Tracking**: Live estimated costs per instance plus daily/weekly/monthly totals
- **User Feedback System**: In-app bug/feature/feedback submission with inbox view

## Prerequisites

- **Node.js** 18+
- **PostgreSQL** 12+
- **nmap** installed on your Linux server
- **nmblookup** (optional, for NetBIOS hostname resolution — part of `samba-common`)
- **avahi-resolve** (optional, for mDNS hostname resolution — part of `avahi-utils`)

### Install nmap

```bash
# Ubuntu/Debian
sudo apt-get install nmap

# CentOS/RHEL
sudo yum install nmap

# Arch
sudo pacman -S nmap
```

### Install optional hostname tools

```bash
# Ubuntu/Debian
sudo apt-get install samba-common avahi-utils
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

# AWS (optional — omit to disable the AWS tab)
AWS_ACCESS_KEY_ID=your_key_id
AWS_SECRET_ACCESS_KEY=your_secret
AWS_REGIONS=us-east-1,us-west-2   # Comma-separated list
```

### Required IAM permissions for AWS

```
ec2:DescribeInstances
ec2:StartInstances
ec2:StopInstances
cloudtrail:LookupEvents
ce:GetCostAndUsage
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
- `GET /api/clients` - List all clients (supports `?status=online|offline&search=term&known=true|false`)
- `GET /api/clients/:id` - Get single client with ports and history
- `PUT /api/clients/:id` - Update client info (friendly_name, device_type, connection_type, owner, location, notes, icon, is_known, is_favorite, aws_instance_id)
- `DELETE /api/clients/:id` - Delete a client
- `GET /api/clients/:id/history` - Get status history for a client (`?limit=100`)
- `POST /api/clients/:id/rescan` - Rescan a specific client for open ports
- `POST /api/clients/:id/resolve-hostname` - Re-resolve hostname via DNS/NetBIOS/mDNS
- `POST /api/clients/resolve-all-hostnames` - Batch resolve hostnames for all clients
- `POST /api/clients/ssh-config` - Generate SSH config blocks (`{ ids: [uuid, ...] }`)
- `GET /api/clients/stats/summary` - Get dashboard statistics

### Scanner
- `POST /api/scanner/scan` - Trigger manual full network scan
- `POST /api/scanner/quick-scan` - Fast ping scan (used by Find Device wizard)
- `POST /api/scanner/stop` - Abort an in-progress scan
- `GET /api/scanner/status` - Get current scan status
- `GET /api/scanner/history` - Get scan history (`?limit=50`)
- `PUT /api/scanner/config` - Update scanner configuration (`{ network?, interval? }`)

### Settings
- `GET /api/settings` - Get all settings
- `GET /api/settings/:key` - Get a specific setting
- `PUT /api/settings/:key` - Update a setting

### AWS
- `GET /api/aws/instances` - List EC2 instances across all configured regions with cost estimates
- `POST /api/aws/instances/:region/:instanceId/start` - Start an instance
- `POST /api/aws/instances/:region/:instanceId/stop` - Stop an instance
- `POST /api/aws/instances/:region/:instanceId/force-stop` - Force-stop an instance
- `GET /api/aws/costs` - Get aggregated EC2 costs (daily/weekly/monthly); 1-hour cache

### Feedback
- `GET /api/feedback` - List all non-dismissed feedback items
- `POST /api/feedback` - Submit feedback (`{ type: 'bug'|'feature'|'general', message, name? }`)
- `PATCH /api/feedback/:id` - Dismiss a feedback item (`{ dismissed: true }`)

## WebSocket Events

### Server → Client
- `scan-started` - Network scan has begun
- `scan-completed` - Scan finished with results
- `new-client` - New device discovered
- `client-online` - Known device came online
- `client-offline` - Device went offline
- `client-updated` - Client info was updated
- `client-deleted` - Client was deleted
- `client-ports-updated` - Port scan completed for a device
- `aws-instance-updated` - AWS instance state changed (start/stop)

### Client → Server
- `request-scan` - Trigger a manual scan from the frontend

## Database Schema

| Table | Key Columns | Purpose |
|-------|-------------|---------|
| `clients` | `id (UUID), mac_address, ip_address, hostname, vendor, friendly_name, device_type, connection_type, owner, location, notes, icon, is_online, is_known, is_favorite, first_seen, last_seen` | Core device records |
| `client_ports` | `client_id, port, protocol, service, version, state` | Open ports per device (unique by client+port+protocol) |
| `scan_history` | `scan_type, network, hosts_found, new_hosts, hosts_went_offline, duration_ms, started_at, completed_at` | Scan execution logs |
| `client_status_history` | `client_id, status, ip_address, recorded_at` | Online/offline timeline per device |
| `settings` | `key (PK), value (JSONB)` | App-wide key/value configuration |

Feedback is stored as a JSON file at `feedback/feedback.json` (not in PostgreSQL).

## Tech Stack

- **Backend**: Node.js, Express, Socket.io
- **Frontend**: React 18, Tailwind CSS, Vite, lucide-react
- **Database**: PostgreSQL
- **Network Scanning**: nmap (spawned as child process)
- **AWS**: @aws-sdk/client-ec2, @aws-sdk/client-cost-explorer, @aws-sdk/client-cloudtrail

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

### AWS tab not visible
- Verify `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`, and `AWS_REGIONS` are set in `.env`
- Check IAM permissions (see required permissions above)
- Inspect server logs for AWS SDK errors on startup

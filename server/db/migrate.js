require('dotenv').config({ path: require('path').join(__dirname, '../../.env') });
const { Pool } = require('pg');

const pool = new Pool({
  host: process.env.DB_HOST || 'localhost',
  port: parseInt(process.env.DB_PORT) || 5432,
  database: process.env.DB_NAME || 'network_monitor',
  user: process.env.DB_USER || 'postgres',
  password: process.env.DB_PASSWORD || 'postgres'
});

const migrations = `
-- Clients table: stores all discovered network clients
CREATE TABLE IF NOT EXISTS clients (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  mac_address VARCHAR(17) UNIQUE,
  ip_address INET,
  hostname VARCHAR(255),
  vendor VARCHAR(255),

  -- User-editable fields
  friendly_name VARCHAR(255),
  device_type VARCHAR(100),
  location VARCHAR(255),
  owner VARCHAR(255),
  notes TEXT,
  icon VARCHAR(100),

  -- Status tracking
  is_online BOOLEAN DEFAULT false,
  is_known BOOLEAN DEFAULT false,
  is_favorite BOOLEAN DEFAULT false,

  -- Timestamps
  first_seen TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
  last_seen TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- Open ports discovered on clients
CREATE TABLE IF NOT EXISTS client_ports (
  id SERIAL PRIMARY KEY,
  client_id UUID REFERENCES clients(id) ON DELETE CASCADE,
  port INTEGER NOT NULL,
  protocol VARCHAR(10) DEFAULT 'tcp',
  service VARCHAR(100),
  version VARCHAR(255),
  state VARCHAR(20) DEFAULT 'open',
  discovered_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(client_id, port, protocol)
);

-- Scan history for tracking network changes
CREATE TABLE IF NOT EXISTS scan_history (
  id SERIAL PRIMARY KEY,
  scan_type VARCHAR(50) DEFAULT 'discovery',
  network VARCHAR(50),
  hosts_found INTEGER DEFAULT 0,
  new_hosts INTEGER DEFAULT 0,
  hosts_went_offline INTEGER DEFAULT 0,
  duration_ms INTEGER,
  started_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
  completed_at TIMESTAMP WITH TIME ZONE
);

-- Client status history for tracking online/offline changes
CREATE TABLE IF NOT EXISTS client_status_history (
  id SERIAL PRIMARY KEY,
  client_id UUID REFERENCES clients(id) ON DELETE CASCADE,
  status VARCHAR(20) NOT NULL,
  ip_address INET,
  recorded_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- Settings table for app configuration
CREATE TABLE IF NOT EXISTS settings (
  key VARCHAR(100) PRIMARY KEY,
  value JSONB,
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- Create indexes for better query performance
CREATE INDEX IF NOT EXISTS idx_clients_mac ON clients(mac_address);
CREATE INDEX IF NOT EXISTS idx_clients_ip ON clients(ip_address);
CREATE INDEX IF NOT EXISTS idx_clients_online ON clients(is_online);
CREATE INDEX IF NOT EXISTS idx_clients_last_seen ON clients(last_seen);
CREATE INDEX IF NOT EXISTS idx_client_ports_client ON client_ports(client_id);
CREATE INDEX IF NOT EXISTS idx_status_history_client ON client_status_history(client_id);
CREATE INDEX IF NOT EXISTS idx_status_history_time ON client_status_history(recorded_at);

-- Prevent duplicate no-MAC devices at the same IP address
CREATE UNIQUE INDEX IF NOT EXISTS idx_clients_unique_ip_no_mac
  ON clients(ip_address) WHERE mac_address IS NULL;

-- Add connection_type column (safe to run on existing DB)
ALTER TABLE clients ADD COLUMN IF NOT EXISTS connection_type VARCHAR(20) DEFAULT 'unknown';

-- Add aws_instance_id column (safe to run on existing DB)
ALTER TABLE clients ADD COLUMN IF NOT EXISTS aws_instance_id VARCHAR(255);

-- SSH session monitoring columns
ALTER TABLE clients
  ADD COLUMN IF NOT EXISTS ssh_user VARCHAR(64),
  ADD COLUMN IF NOT EXISTS ssh_active BOOLEAN NOT NULL DEFAULT false;

-- SSH sessions table: tracks active and historical SSH sessions per device
CREATE TABLE IF NOT EXISTS ssh_sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  client_id UUID NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
  username VARCHAR(64),
  terminal VARCHAR(32),
  connected_from VARCHAR(255),
  detected_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  ended_at TIMESTAMPTZ,
  is_active BOOLEAN NOT NULL DEFAULT true
);

CREATE INDEX IF NOT EXISTS idx_ssh_sessions_client_id ON ssh_sessions(client_id);
CREATE INDEX IF NOT EXISTS idx_ssh_sessions_is_active ON ssh_sessions(is_active);

-- Prevent duplicate active rows for the same session on re-poll
CREATE UNIQUE INDEX IF NOT EXISTS idx_ssh_sessions_active_unique
  ON ssh_sessions(client_id, username, terminal)
  WHERE is_active = true;

-- ssh_user column replaced by friendly_name as the SSH username
ALTER TABLE clients DROP COLUMN IF EXISTS ssh_user;

-- Insert default settings
INSERT INTO settings (key, value) VALUES
  ('scan_network', '"10.0.0.0/24"'),
  ('scan_interval_ms', '60000'),
  ('notification_sound', 'true'),
  ('notification_new_client', 'true'),
  ('notification_client_offline', 'true')
ON CONFLICT (key) DO NOTHING;

-- Function to update timestamps automatically
CREATE OR REPLACE FUNCTION update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = CURRENT_TIMESTAMP;
  RETURN NEW;
END;
$$ language 'plpgsql';

-- Trigger to auto-update timestamps
DROP TRIGGER IF EXISTS update_clients_updated_at ON clients;
CREATE TRIGGER update_clients_updated_at
  BEFORE UPDATE ON clients
  FOR EACH ROW
  EXECUTE FUNCTION update_updated_at_column();
`;

async function migrate() {
  console.log('Running database migrations...');

  try {
    await pool.query(migrations);
    console.log('Migrations completed successfully!');
  } catch (err) {
    console.error('Migration failed:', err);
    process.exit(1);
  } finally {
    await pool.end();
  }
}

migrate();

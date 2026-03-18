const { spawn, exec } = require('child_process');
const fs = require('fs/promises');
const { v4: uuidv4 } = require('uuid');
const dns = require('dns');
const { promisify } = require('util');
const { closeSessionsForClient } = require('./sshPoller');

const execAsync = promisify(exec);
const dnsReverse = promisify(dns.reverse);

class NetworkScanner {
  constructor(config, io, db) {
    this.network = config.network || '10.0.0.0/24';
    this.interval = config.interval || 60000;
    this.nmapPath = config.nmapPath || '/usr/bin/nmap';
    this.io = io;
    this.db = db;
    this.scanTimer = null;
    this.isScanning = false;
    this.nmapProcess = null;
    this.aborted = false;
  }

  abortScan() {
    this.aborted = true;
    if (this.nmapProcess) {
      this.nmapProcess.kill('SIGTERM');
      this.nmapProcess = null;
    }
  }

  // Resolve hostname using multiple methods
  async resolveHostname(ip) {
    const hostnames = [];

    // Method 1: DNS reverse lookup
    try {
      const names = await dnsReverse(ip);
      if (names && names.length > 0) {
        hostnames.push(...names);
      }
    } catch (err) {
      // DNS reverse lookup failed, continue with other methods
    }

    // Method 2: NetBIOS name (for Windows machines)
    try {
      const { stdout } = await execAsync(`nmblookup -A ${ip} 2>/dev/null | grep '<00>' | head -1 | awk '{print $1}'`, { timeout: 5000 });
      const netbiosName = stdout.trim();
      if (netbiosName && netbiosName.length > 0 && !netbiosName.includes('failed')) {
        hostnames.push(netbiosName);
      }
    } catch (err) {
      // nmblookup not available or failed
    }

    // Method 3: mDNS/Avahi (for Apple/Linux devices)
    try {
      const { stdout } = await execAsync(`avahi-resolve -a ${ip} 2>/dev/null | awk '{print $2}'`, { timeout: 5000 });
      const mdnsName = stdout.trim();
      if (mdnsName && mdnsName.length > 0) {
        hostnames.push(mdnsName);
      }
    } catch (err) {
      // avahi-resolve not available or failed
    }

    // Method 4: getent hosts (system resolver)
    try {
      const { stdout } = await execAsync(`getent hosts ${ip} 2>/dev/null | awk '{print $2}'`, { timeout: 3000 });
      const getentName = stdout.trim();
      if (getentName && getentName.length > 0) {
        hostnames.push(getentName);
      }
    } catch (err) {
      // getent failed
    }

    // Return the best hostname (prefer shorter, more readable names)
    if (hostnames.length === 0) return null;

    // Sort by preference: shorter names without dots first, then by length
    hostnames.sort((a, b) => {
      const aHasDot = a.includes('.');
      const bHasDot = b.includes('.');
      if (aHasDot !== bHasDot) return aHasDot ? 1 : -1;
      return a.length - b.length;
    });

    return hostnames[0];
  }

  start() {
    console.log(`Starting network scanner for ${this.network}`);
    // Run initial scan immediately
    this.scan();
    // Then schedule periodic scans
    this.scanTimer = setInterval(() => this.scan(), this.interval);
  }

  stop() {
    if (this.scanTimer) {
      clearInterval(this.scanTimer);
      this.scanTimer = null;
    }
    console.log('Network scanner stopped');
  }

  async scan() {
    if (this.isScanning) {
      console.log('Scan already in progress, skipping...');
      return;
    }

    this.isScanning = true;
    this.aborted = false;
    const startTime = Date.now();
    console.log(`Starting network scan of ${this.network}...`);

    this.io.emit('scan-started', { network: this.network, timestamp: new Date() });

    try {
      // Run nmap discovery scan
      const hosts = await this.runNmapDiscovery();

      // If the scan was aborted, stop here without touching the database
      if (this.aborted) {
        console.log('Scan was stopped by user');
        this.io.emit('scan-stopped', { timestamp: new Date() });
        return;
      }

      // Enrich with ARP cache for hosts where nmap didn't capture MAC
      // (nmap requires root for ARP; /proc/net/arp is populated by the kernel for free)
      const arpCache = await this.getArpCache();
      let arpEnriched = 0;
      for (const host of hosts) {
        if (!host.mac && arpCache.has(host.ip)) {
          host.mac = arpCache.get(host.ip);
          arpEnriched++;
        }
      }
      if (arpEnriched > 0) {
        console.log(`ARP cache enriched ${arpEnriched} host(s) with MAC addresses`);
      }

      console.log(`Discovery found ${hosts.length} hosts`);

      // Process discovered hosts
      const results = await this.processHosts(hosts);

      if (this.aborted) {
        this.io.emit('scan-stopped', { timestamp: new Date() });
        return;
      }

      // Mark hosts that weren't found as offline
      const offlineCount = await this.markOfflineHosts(hosts);

      // Clean up stale no-MAC devices
      await this.cleanupStaleNoMacClients(hosts);

      const duration = Date.now() - startTime;

      // Record scan in history
      await this.recordScanHistory(hosts.length, results.newHosts, offlineCount, duration);

      // Emit scan completed event
      this.io.emit('scan-completed', {
        timestamp: new Date(),
        duration,
        hostsFound: hosts.length,
        newHosts: results.newHosts,
        hostsWentOffline: offlineCount
      });

      console.log(`Scan completed in ${duration}ms - Found: ${hosts.length}, New: ${results.newHosts}, Offline: ${offlineCount}`);

    } catch (err) {
      if (this.aborted) {
        this.io.emit('scan-stopped', { timestamp: new Date() });
        return;
      }
      console.error('Scan failed:', err);
      this.io.emit('scan-error', { error: err.message, timestamp: new Date() });
    } finally {
      this.isScanning = false;
      this.aborted = false;
    }
  }

  runNmapDiscovery() {
    return new Promise((resolve, reject) => {
      const hosts = [];

      // nmap -sn for ping scan (host discovery)
      // -R forces DNS resolution for all hosts
      // -oX - for XML output to stdout
      const args = ['-sn', '-R', '--system-dns', '-oX', '-', this.network];

      const nmap = spawn(this.nmapPath, args);
      this.nmapProcess = nmap;
      let xmlOutput = '';
      let stderrOutput = '';

      nmap.stdout.on('data', (data) => {
        xmlOutput += data.toString();
      });

      nmap.stderr.on('data', (data) => {
        stderrOutput += data.toString();
      });

      nmap.on('close', (code, signal) => {
        this.nmapProcess = null;
        // Killed by abortScan() — resolve with empty array so scan() can check this.aborted
        if (signal || this.aborted) {
          return resolve([]);
        }
        if (code !== 0) {
          return reject(new Error(`nmap exited with code ${code}: ${stderrOutput}`));
        }

        try {
          const parsedHosts = this.parseNmapXML(xmlOutput);
          resolve(parsedHosts);
        } catch (parseErr) {
          reject(parseErr);
        }
      });

      nmap.on('error', (err) => {
        this.nmapProcess = null;
        reject(new Error(`Failed to start nmap: ${err.message}. Make sure nmap is installed.`));
      });
    });
  }

  parseNmapXML(xml) {
    const hosts = [];

    // Parse host blocks
    const hostRegex = /<host[^>]*>[\s\S]*?<\/host>/g;
    const hostMatches = xml.match(hostRegex) || [];

    for (const hostBlock of hostMatches) {
      // Check if host is up
      if (!hostBlock.includes('state="up"')) continue;

      const host = {
        ip: null,
        mac: null,
        vendor: null,
        hostname: null
      };

      // Extract IP address
      const ipMatch = hostBlock.match(/<address addr="([^"]+)" addrtype="ipv4"/);
      if (ipMatch) {
        host.ip = ipMatch[1];
      }

      // Extract MAC address
      const macMatch = hostBlock.match(/<address addr="([^"]+)" addrtype="mac"(?:\s+vendor="([^"]*)")?/);
      if (macMatch) {
        host.mac = macMatch[1].toUpperCase();
        host.vendor = macMatch[2] || null;
      }

      // Extract hostname
      const hostnameMatch = hostBlock.match(/<hostname name="([^"]+)"/);
      if (hostnameMatch) {
        host.hostname = hostnameMatch[1];
      }

      if (host.ip) {
        hosts.push(host);
      }
    }

    return hosts;
  }

  async runDetailedScan(ip) {
    return new Promise((resolve, reject) => {
      // Run service detection on common ports
      const args = ['-sV', '-T4', '--top-ports', '100', '-oX', '-', ip];

      const nmap = spawn(this.nmapPath, args);
      let xmlOutput = '';

      nmap.stdout.on('data', (data) => {
        xmlOutput += data.toString();
      });

      nmap.on('close', (code) => {
        if (code !== 0) {
          return resolve({ ports: [] }); // Don't fail on detailed scan errors
        }

        try {
          const ports = this.parsePortsFromXML(xmlOutput);
          resolve({ ports });
        } catch (err) {
          resolve({ ports: [] });
        }
      });

      nmap.on('error', () => {
        resolve({ ports: [] });
      });
    });
  }

  parsePortsFromXML(xml) {
    const ports = [];

    const portRegex = /<port protocol="([^"]+)" portid="(\d+)">[\s\S]*?<\/port>/g;
    let match;

    while ((match = portRegex.exec(xml)) !== null) {
      const portBlock = match[0];
      const protocol = match[1];
      const portNum = parseInt(match[2]);

      // Check if port is open
      if (!portBlock.includes('state="open"')) continue;

      const port = {
        port: portNum,
        protocol,
        service: null,
        version: null
      };

      // Extract service info
      const serviceMatch = portBlock.match(/<service name="([^"]*)"(?:\s+product="([^"]*)")?(?:\s+version="([^"]*)")?/);
      if (serviceMatch) {
        port.service = serviceMatch[1] || null;
        const product = serviceMatch[2] || '';
        const version = serviceMatch[3] || '';
        port.version = [product, version].filter(Boolean).join(' ') || null;
      }

      ports.push(port);
    }

    return ports;
  }

  async getArpCache() {
    try {
      const content = await fs.readFile('/proc/net/arp', 'utf8');
      const map = new Map();
      for (const line of content.trim().split('\n').slice(1)) {
        const parts = line.trim().split(/\s+/);
        // /proc/net/arp columns: IP | HW type | Flags | HW address | Mask | Device
        const ip = parts[0];
        const flags = parseInt(parts[2], 16);
        const mac = parts[3];
        if (ip && mac && mac !== '00:00:00:00:00:00' && flags >= 2) {
          map.set(ip, mac.toUpperCase());
        }
      }
      return map;
    } catch {
      return new Map(); // graceful degradation on non-Linux or missing cache
    }
  }

  async processHosts(hosts) {
    let newHosts = 0;

    for (const host of hosts) {
      if (this.aborted) break;
      try {
        // If nmap didn't find a hostname, try additional resolution methods
        if (!host.hostname) {
          console.log(`Resolving hostname for ${host.ip}...`);
          host.hostname = await this.resolveHostname(host.ip);
          if (host.hostname) {
            console.log(`Resolved ${host.ip} -> ${host.hostname}`);
          }
        }

        // Check if client exists (by MAC or IP if no MAC)
        let client = null;

        if (host.mac) {
          let result = await this.db.query(
            'SELECT * FROM clients WHERE mac_address = $1',
            [host.mac]
          );
          client = result.rows[0];

          // Migration: no MAC record found — check for a legacy null-mac record at same IP.
          // Handles devices stored before ARP enrichment was added.
          if (!client) {
            result = await this.db.query(
              'SELECT * FROM clients WHERE ip_address = $1 AND mac_address IS NULL',
              [host.ip]
            );
            if (result.rows[0]) {
              await this.db.query(
                'UPDATE clients SET mac_address = $1 WHERE id = $2',
                [host.mac, result.rows[0].id]
              );
              client = { ...result.rows[0], mac_address: host.mac };
              console.log(`Migrated null-mac record id=${result.rows[0].id} (${host.ip}) → MAC ${host.mac}`);
            }
          }
        } else {
          const result = await this.db.query(
            'SELECT * FROM clients WHERE ip_address = $1 ORDER BY (mac_address IS NOT NULL) DESC LIMIT 1',
            [host.ip]
          );
          client = result.rows[0];
        }

        if (client) {
          // Update existing client
          await this.updateClient(client, host);

          // Check if client was previously offline
          if (!client.is_online) {
            this.io.emit('client-online', {
              id: client.id,
              ip: host.ip,
              mac: host.mac,
              hostname: host.hostname || client.hostname,
              friendly_name: client.friendly_name,
              timestamp: new Date()
            });
          }
        } else {
          // New client discovered!
          const newClient = await this.createClient(host);
          newHosts++;

          // Run detailed scan for new clients to get port info
          this.runDetailedScanAndUpdate(newClient.id, host.ip);

          // Emit new client event
          this.io.emit('new-client', {
            ...newClient,
            timestamp: new Date()
          });

          console.log(`New client discovered: ${host.ip} (${host.mac || 'no MAC'}) hostname: ${host.hostname || 'unknown'}`);
        }
      } catch (err) {
        console.error(`Error processing host ${host.ip}:`, err);
      }
    }

    return { newHosts };
  }

  async createClient(host) {
    const result = await this.db.query(
      `INSERT INTO clients (mac_address, ip_address, hostname, vendor, is_online, first_seen, last_seen)
       VALUES ($1, $2, $3, $4, true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
       ON CONFLICT (mac_address) DO UPDATE SET
         ip_address = EXCLUDED.ip_address,
         hostname   = COALESCE(EXCLUDED.hostname, clients.hostname),
         vendor     = COALESCE(EXCLUDED.vendor, clients.vendor),
         is_online  = true,
         last_seen  = CURRENT_TIMESTAMP
       RETURNING *`,
      [host.mac, host.ip, host.hostname, host.vendor]
    );

    const client = result.rows[0];

    // Record status history
    await this.db.query(
      'INSERT INTO client_status_history (client_id, status, ip_address) VALUES ($1, $2, $3)',
      [client.id, 'online', host.ip]
    );

    return client;
  }

  async updateClient(client, host) {
    await this.db.query(
      `UPDATE clients SET
        ip_address = $1,
        hostname = COALESCE($2, hostname),
        vendor = COALESCE($3, vendor),
        is_online = true,
        last_seen = CURRENT_TIMESTAMP
       WHERE id = $4`,
      [host.ip, host.hostname, host.vendor, client.id]
    );

    // Record status change if client was offline
    if (!client.is_online) {
      await this.db.query(
        'INSERT INTO client_status_history (client_id, status, ip_address) VALUES ($1, $2, $3)',
        [client.id, 'online', host.ip]
      );
    }
  }

  async runDetailedScanAndUpdate(clientId, ip) {
    try {
      const details = await this.runDetailedScan(ip);

      for (const port of details.ports) {
        await this.db.query(
          `INSERT INTO client_ports (client_id, port, protocol, service, version)
           VALUES ($1, $2, $3, $4, $5)
           ON CONFLICT (client_id, port, protocol)
           DO UPDATE SET service = $4, version = $5, discovered_at = CURRENT_TIMESTAMP`,
          [clientId, port.port, port.protocol, port.service, port.version]
        );
      }

      if (details.ports.length > 0) {
        this.io.emit('client-ports-updated', { clientId, ports: details.ports });
      }
    } catch (err) {
      console.error(`Detailed scan failed for ${ip}:`, err);
    }
  }

  async markOfflineHosts(currentHosts) {
    const currentIPs = currentHosts.map(h => h.ip);
    const currentMACs = currentHosts.filter(h => h.mac).map(h => h.mac);

    // Find clients that were online but not in current scan
    let query = 'SELECT * FROM clients WHERE is_online = true';
    const result = await this.db.query(query);

    let offlineCount = 0;

    for (const client of result.rows) {
      const foundByMAC = client.mac_address && currentMACs.includes(client.mac_address);
      const foundByIP = currentIPs.includes(client.ip_address);

      if (!foundByMAC && !foundByIP) {
        // Mark as offline
        await this.db.query(
          'UPDATE clients SET is_online = false WHERE id = $1',
          [client.id]
        );

        // Record status history
        await this.db.query(
          'INSERT INTO client_status_history (client_id, status, ip_address) VALUES ($1, $2, $3)',
          [client.id, 'offline', client.ip_address]
        );

        this.io.emit('client-offline', {
          id: client.id,
          friendly_name: client.friendly_name,
          hostname: client.hostname,
          ip: client.ip_address,
          mac: client.mac_address,
          timestamp: new Date()
        });

        // Close any active SSH sessions for this device
        closeSessionsForClient(client.id, this.io);

        offlineCount++;
      }
    }

    return offlineCount;
  }

  async cleanupStaleNoMacClients(currentHosts) {
    const currentIPs = currentHosts.map(h => h.ip);
    const thresholdMinutes = parseInt(process.env.STALE_NO_MAC_THRESHOLD_MINUTES)
      || Math.ceil((parseInt(process.env.SCAN_INTERVAL_MS) || 60000) / 1000 / 60) * 2;

    try {
      const result = await this.db.query(
        `DELETE FROM clients
         WHERE mac_address IS NULL
           AND ip_address != ALL($1::inet[])
           AND last_seen < NOW() - ($2 || ' minutes')::INTERVAL
         RETURNING id, ip_address`,
        [currentIPs, thresholdMinutes]
      );

      if (result.rows.length > 0) {
        console.log(`Cleaned up ${result.rows.length} stale no-MAC client(s)`);
      }
    } catch (err) {
      console.error('Cleanup stale no-MAC clients failed:', err);
    }
  }

  async recordScanHistory(hostsFound, newHosts, offlineHosts, duration) {
    await this.db.query(
      `INSERT INTO scan_history (network, hosts_found, new_hosts, hosts_went_offline, duration_ms, completed_at)
       VALUES ($1, $2, $3, $4, $5, CURRENT_TIMESTAMP)`,
      [this.network, hostsFound, newHosts, offlineHosts, duration]
    );
  }

  async scanSingleHost(ip) {
    console.log(`Running detailed scan on ${ip}...`);
    return await this.runDetailedScan(ip);
  }

  quickScan() {
    return new Promise((resolve) => {
      const args = ['-sn', '-T4', '--min-rate', '5000', '-oX', '-', this.network];
      const nmap = spawn(this.nmapPath, args);
      let xmlOutput = '';

      nmap.stdout.on('data', (data) => { xmlOutput += data.toString(); });

      nmap.on('close', (code, signal) => {
        if (signal || code !== 0) return resolve([]);
        try {
          const hosts = this.parseNmapXML(xmlOutput);
          resolve(hosts.map(h => ({ ip: h.ip, mac: h.mac || null })));
        } catch { resolve([]); }
      });

      nmap.on('error', () => resolve([]));
    });
  }
}

module.exports = NetworkScanner;

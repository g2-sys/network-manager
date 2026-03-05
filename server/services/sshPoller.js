const { exec } = require('child_process');
const db = require('../db');

const SSH_KEY_PATH = process.env.SSH_KEY_PATH || '~/.ssh/network_monitor_id';
const SSH_POLL_INTERVAL_MS = parseInt(process.env.SSH_POLL_INTERVAL_MS) || 30000;

// Parse one line of `ss -tnp` output into { remoteIp, pid }.
// Example: "tcp  ESTAB  0  0  10.0.0.1:22  10.0.0.5:54321  users:(("sshd",pid=1234,fd=3))"
// Used only to resolve IPs for notty sessions by pid.
function parseSsLine(line) {
  const fields = line.trim().split(/\s+/);
  if (fields.length < 6) return null;

  // fields[4] = local address:port — must end with :22 (inbound SSH)
  if (!fields[4].endsWith(':22')) return null;

  const peer = fields[5];

  // Handle IPv6 bracket notation: [::1]:54321
  let remoteIp;
  const ipv6Match = peer.match(/^\[([^\]]+)\]:(\d+)$/);
  if (ipv6Match) {
    remoteIp = ipv6Match[1];
  } else {
    const lastColon = peer.lastIndexOf(':');
    if (lastColon === -1) return null;
    remoteIp = peer.substring(0, lastColon);
  }

  // Strip IPv4-mapped IPv6 prefix (::ffff:10.0.0.1 → 10.0.0.1)
  remoteIp = remoteIp.replace(/^::ffff:/i, '');

  // Extract pid from process column: users:(("sshd",pid=1234,fd=3))
  let pid = null;
  const processField = fields[6] || '';
  const pidMatch = processField.match(/pid=(\d+)/);
  if (pidMatch) pid = parseInt(pidMatch[1]);

  return { remoteIp, pid };
}

// Parse one line of `ps aux | grep 'sshd:.*@'` into { pid, username, terminal }.
// Examples:
//   "root  1234  ...  sshd: yair@pts/0"   → { pid:1234, username:'yair', terminal:'pts/0' }
//   "root  1235  ...  sshd: yair@notty"   → { pid:1235, username:'yair', terminal:null }
// [priv] processes are excluded by the 'sshd:.*@' grep pattern before reaching this parser.
function parsePsSshdLine(line) {
  const fields = line.trim().split(/\s+/);
  if (fields.length < 11) return null;
  const pid = parseInt(fields[1]);
  if (isNaN(pid)) return null;

  const command = fields.slice(10).join(' ');
  const match = command.match(/^sshd:\s+([^@\s]+)@(\S+)/);
  if (!match) return null;

  const username = match[1];
  const tty = match[2];
  const terminal = tty !== 'notty' ? tty : null;

  return { pid, username, terminal };
}

// Parse one line of `who` output — used for pts/X IP enrichment.
// Example: "yair     pts/2        2026-02-17 17:56 (10.0.0.5)"
function parseWhoLine(line) {
  const match = line.match(/^(\S+)\s+(\S+)\s+[\d-]+ [\d:]+(?: \(([^)]*)\))?/);
  if (!match) return null;
  return {
    username: match[1],
    terminal: match[2],
    connected_from: match[3] || null
  };
}

// Run ps + who + ss over a single SSH connection. Returns enriched session array.
function pollClient(client) {
  return new Promise((resolve, reject) => {
    const remoteCmd =
      "(ps aux | grep 'sshd:.*@' | grep -v grep || true; " +
      'echo __WHO__; who 2>/dev/null; ' +
      "echo __SS__; ss -tn 2>/dev/null | grep ESTABLISHED | grep ':22' || true)";

    const cmd = [
      'ssh',
      `-i ${SSH_KEY_PATH}`,
      '-o ConnectTimeout=5',
      '-o StrictHostKeyChecking=no',
      '-o BatchMode=yes',
      `${client.friendly_name}@${client.ip_address}`,
      `"${remoteCmd}"`
    ].join(' ');

    exec(cmd, { timeout: 10000 }, (err, stdout, stderr) => {
      if (err) return reject(Object.assign(err, { stderr }));

      const [psPart, rest1 = ''] = stdout.split('__WHO__');
      const [whoPart, ssPart = ''] = rest1.split('__SS__');

      // Primary: parse ps → list of { pid, username, terminal }
      const psSessions = (psPart || '').split('\n')
        .map(l => parsePsSshdLine(l.trim()))
        .filter(Boolean);

      // Enrichment 1: who → terminal → IP (for pts/X sessions)
      const whoByTerminal = new Map();
      (whoPart || '').split('\n').forEach(l => {
        const s = parseWhoLine(l.trim());
        if (s && s.terminal && s.connected_from &&
            /^[\d.]+$|^\[?[0-9a-f:]+\]?$/i.test(s.connected_from)) {
          whoByTerminal.set(s.terminal, s.connected_from);
        }
      });

      // Enrichment 2: ss → remote IPs (for notty sessions, assigned positionally)
      const ssIps = [];
      (ssPart || '').split('\n').forEach(l => {
        const s = parseSsLine(l.trim());
        if (s && s.remoteIp) ssIps.push(s.remoteIp);
      });

      console.log('[sshPoller] psSessions:', JSON.stringify(psSessions));
      console.log('[sshPoller] whoByTerminal:', JSON.stringify([...whoByTerminal]));
      console.log('[sshPoller] ssIps:', JSON.stringify(ssIps));

      // Enrich each ps session with an IP
      let nottyIndex = 0;
      const sessions = psSessions.map(session => {
        let connected_from = null;
        if (session.terminal !== null) {
          // pts/X: look up by terminal in who output
          connected_from = whoByTerminal.get(session.terminal) || null;
        } else {
          // notty: assign positionally from ss remote IPs
          connected_from = ssIps[nottyIndex++] ?? null;
        }
        return {
          username: session.username,
          terminal: session.terminal,
          connected_from
        };
      });

      resolve(sessions);
    });
  });
}

// Close all active SSH sessions for a client and emit ssh-session-ended for each.
// Called by the poller diff loop and by NetworkScanner when a device goes offline.
async function closeSessionsForClient(clientId, io) {
  try {
    const result = await db.query(
      `UPDATE ssh_sessions
       SET is_active = false, ended_at = NOW()
       WHERE client_id = $1 AND is_active = true
       RETURNING username, terminal`,
      [clientId]
    );

    if (result.rows.length === 0) return;

    await db.query(
      `UPDATE clients SET ssh_active = false WHERE id = $1`,
      [clientId]
    );

    const ended_at = new Date();
    for (const row of result.rows) {
      io.emit('ssh-session-ended', {
        clientId,
        username: row.username,
        terminal: row.terminal,
        ended_at
      });
    }
  } catch (err) {
    console.error(`[sshPoller] Error closing sessions for client ${clientId}:`, err.message);
  }
}

// Composite key unique per session:
//   pts/X  → "yair:pts/0"     (unique per terminal)
//   notty  → "yair:10.0.0.5"  (unique per remote IP)
//   unknown→ "yair:unknown"   (fallback)
function sessionKey(s) {
  return `${s.username}:${s.terminal ?? s.connected_from ?? 'unknown'}`;
}

// Process one poll cycle for a single client.
async function processPollResult(client, liveSessions, io) {
  const { rows: dbSessions } = await db.query(
    `SELECT id, username, terminal, connected_from FROM ssh_sessions
     WHERE client_id = $1 AND is_active = true`,
    [client.id]
  );

  const dbKeys   = new Set(dbSessions.map(sessionKey));
  const liveKeys = new Set(liveSessions.map(sessionKey));

  // New sessions
  for (const session of liveSessions) {
    if (!dbKeys.has(sessionKey(session))) {
      const insertResult = await db.query(
        `INSERT INTO ssh_sessions (client_id, username, terminal, connected_from)
         VALUES ($1, $2, $3, $4)
         ON CONFLICT (client_id, username, terminal) WHERE is_active = true DO NOTHING
         RETURNING id, detected_at`,
        [client.id, session.username, session.terminal, session.connected_from]
      );
      if (insertResult.rows.length > 0) {
        io.emit('ssh-session-started', {
          clientId: client.id,
          friendlyName: client.friendly_name || null,
          ipAddress: client.ip_address,
          username: session.username,
          terminal: session.terminal,
          connected_from: session.connected_from,
          detected_at: insertResult.rows[0].detected_at
        });
      }
    }
  }

  // Ended sessions
  for (const dbSession of dbSessions) {
    if (!liveKeys.has(sessionKey(dbSession))) {
      const ended_at = new Date();
      await db.query(
        `UPDATE ssh_sessions SET is_active = false, ended_at = $1 WHERE id = $2`,
        [ended_at, dbSession.id]
      );
      io.emit('ssh-session-ended', {
        clientId: client.id,
        username: dbSession.username,
        terminal: dbSession.terminal,
        ended_at
      });
    }
  }

  // Sync ssh_active flag on clients table
  const wasActive = dbKeys.size > 0;
  const isNowActive = liveKeys.size > 0;
  if (wasActive !== isNowActive) {
    await db.query(
      `UPDATE clients SET ssh_active = $1 WHERE id = $2`,
      [isNowActive, client.id]
    );
  }
}

async function runPollCycle(io) {
  let eligibleClients;
  try {
    const { rows } = await db.query(
      `SELECT DISTINCT c.id, c.ip_address, c.friendly_name
       FROM clients c
       JOIN client_ports cp ON cp.client_id = c.id
       WHERE c.is_online = true
         AND c.friendly_name IS NOT NULL
         AND cp.port = 22`
    );
    eligibleClients = rows;
  } catch (err) {
    console.error('[sshPoller] Failed to query eligible clients:', err.message);
    return;
  }

  await Promise.allSettled(
    eligibleClients.map(async (client) => {
      try {
        const liveSessions = await pollClient(client);
        await processPollResult(client, liveSessions, io);
      } catch (err) {
        // SSH failure — log and skip; do not alter session state
        console.error(`[sshPoller] SSH error for ${client.ip_address} (${client.friendly_name}):`, err.message, err.stderr);
      }
    })
  );
}

function startSshPoller(io) {
  if (!process.env.SSH_KEY_PATH) {
    console.log('[sshPoller] SSH_KEY_PATH not set — SSH session polling disabled.');
    return;
  }

  console.log(`[sshPoller] Starting SSH poller (interval: ${SSH_POLL_INTERVAL_MS}ms, key: ${SSH_KEY_PATH})`);

  // Initial cycle after a short delay so the server is fully ready
  setTimeout(() => runPollCycle(io), 5000);
  setInterval(() => runPollCycle(io), SSH_POLL_INTERVAL_MS);
}

module.exports = { startSshPoller, closeSessionsForClient };

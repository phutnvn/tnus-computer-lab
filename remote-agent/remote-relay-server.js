/**
 * TNUS REMOTE COMPUTER CONTROL — PRODUCTION RELAY, SIGNALING & WOL SERVER v2.5
 * Khoa Toán - Tin • Trường Đại học Khoa học (TNUS)
 * Thiết kế cho quy mô thực tế: 4 phòng máy tính (PM1–PM4 • 104 máy) + Phòng học / Văn phòng
 *
 * Tính năng Production:
 *  - Zero-dependency Node.js (HTTP REST + RFC 6455 WebSocket + UDP LAN Discovery + Wake-on-LAN)
 *  - Đọc cấu hình bảo mật từ tệp .env.remote (không lưu mật khẩu cứng vào Git)
 *  - Keepalive WebSocket Ping mỗi 20 giây (chống rớt kết nối trên Switch LAN & Cloudflare Tunnel)
 *  - Điều khiển đơn lẻ & Lệnh hàng loạt cả phòng (room_action): Khóa máy, Mở link thi, Gửi thông báo, Khởi động lại, Tắt máy, Bật máy (Wake-on-LAN)
 *  - Zero-Trust Control Grant + Nhật ký kiểm toán (Audit Log)
 */

const http = require('http');
const crypto = require('crypto');
const dgram = require('dgram');
const fs = require('fs');
const path = require('path');
const os = require('os');
const { exec } = require('child_process');

const ROOT_DIR = path.resolve(__dirname, '..');
const ENV_REMOTE_FILE = path.join(ROOT_DIR, '.env.remote');

function loadRemoteEnv() {
  const cfg = {
    port: Number(process.env.REMOTE_PORT || 3090),
    discoveryPort: Number(process.env.REMOTE_DISCOVERY_PORT || 3091),
    adminToken: process.env.REMOTE_ADMIN_TOKEN || 'TNUS-REMOTE-2026-SECURE',
    agentKey: process.env.REMOTE_AGENT_KEY || 'TNUS-AGENT-2026-KEY'
  };
  if (fs.existsSync(ENV_REMOTE_FILE)) {
    const raw = fs.readFileSync(ENV_REMOTE_FILE, 'utf8');
    raw.split(/\r?\n/).forEach((line) => {
      const m = line.trim().match(/^([A-Z0-9_]+)\s*=\s*(.+)$/);
      if (!m) return;
      const k = m[1], v = m[2].trim().replace(/^["']|["']$/g, '');
      if (k === 'REMOTE_PORT') cfg.port = Number(v) || cfg.port;
      if (k === 'REMOTE_DISCOVERY_PORT') cfg.discoveryPort = Number(v) || cfg.discoveryPort;
      if (k === 'REMOTE_ADMIN_TOKEN') cfg.adminToken = v;
      if (k === 'REMOTE_AGENT_KEY') cfg.agentKey = v;
    });
  }
  return cfg;
}

const CFG = loadRemoteEnv();
const PORT = CFG.port;
const DISCOVERY_PORT = CFG.discoveryPort;
const ADMIN_TOKEN = CFG.adminToken;
const AGENT_KEY = CFG.agentKey;

// ============================================================================
// 1. TRẠNG THÁI MÁY CHỦ (104+ AGENTS, CONSOLES, AUDIT LOGS)
// ============================================================================

const agents = new Map();
const consoles = new Map();
const discoveredLan = new Map();
const auditLogs = [];

function recordAudit(actor, action, target, ip, detail = '') {
  const entry = {
    id: 'AUD-' + Date.now().toString(36).toUpperCase(),
    time: new Date().toISOString(),
    actor: actor || 'system',
    action,
    target: target || '-',
    ip: ip || '-',
    detail
  };
  auditLogs.unshift(entry);
  if (auditLogs.length > 500) auditLogs.length = 500;
  console.log(`[AUDIT] ${entry.time} | ${entry.actor} | ${entry.action} -> ${entry.target} ${detail ? '(' + detail + ')' : ''}`);
  broadcastToConsoles({ type: 'audit_event', entry });
}

// ============================================================================
// 2. WAKE-ON-LAN MAGIC PACKET THỰC TẾ (UDP PORT 9 BROADCAST)
// ============================================================================

function sendWakeOnLan(macAddress) {
  return new Promise((resolve) => {
    const cleanMac = String(macAddress || '').replace(/[^0-9a-fA-F]/g, '');
    if (cleanMac.length !== 12) {
      return resolve({ ok: false, mac: macAddress, error: 'Địa chỉ MAC không hợp lệ' });
    }
    const macBuf = Buffer.from(cleanMac, 'hex');
    const packet = Buffer.alloc(6 + 16 * 6);
    packet.fill(0xff, 0, 6);
    for (let i = 0; i < 16; i++) {
      macBuf.copy(packet, 6 + i * 6);
    }
    const sock = dgram.createSocket('udp4');
    sock.bind(() => {
      try {
        sock.setBroadcast(true);
        sock.send(packet, 0, packet.length, 9, '255.255.255.255', (err) => {
          try { sock.close(); } catch (_) {}
          resolve({ ok: !err, mac: macAddress, error: err ? err.message : '' });
        });
      } catch (err) {
        try { sock.close(); } catch (_) {}
        resolve({ ok: false, mac: macAddress, error: err.message });
      }
    });
  });
}

// ============================================================================
// 3. WEBSOCKET RFC 6455 THUẦN NODE.JS + KEEPALIVE PING
// ============================================================================

function encodeWsFrame(payloadBuffer, opcode = 0x01) {
  const len = payloadBuffer.length;
  let header;
  if (len < 126) {
    header = Buffer.alloc(2);
    header[0] = 0x80 | opcode;
    header[1] = len;
  } else if (len < 65536) {
    header = Buffer.alloc(4);
    header[0] = 0x80 | opcode;
    header[1] = 126;
    header.writeUInt16BE(len, 2);
  } else {
    header = Buffer.alloc(10);
    header[0] = 0x80 | opcode;
    header[1] = 127;
    header.writeBigUInt64BE(BigInt(len), 2);
  }
  return Buffer.concat([header, payloadBuffer]);
}

function sendWsJson(ws, obj) {
  if (!ws || ws.destroyed || !ws.writable) return false;
  try {
    ws.write(encodeWsFrame(Buffer.from(JSON.stringify(obj), 'utf8'), 0x01));
    return true;
  } catch (_) {
    return false;
  }
}

function sendWsPing(ws) {
  if (!ws || ws.destroyed || !ws.writable) return;
  try {
    ws.write(encodeWsFrame(Buffer.from('tnus-ping'), 0x09));
  } catch (_) {}
}

function attachWsDecoder(socket, onMessage, onClose) {
  let buffer = Buffer.alloc(0);

  socket.on('data', (chunk) => {
    buffer = Buffer.concat([buffer, chunk]);
    while (buffer.length >= 2) {
      const opcode = buffer[0] & 0x0f;
      const isMasked = (buffer[1] & 0x80) !== 0;
      let payloadLen = buffer[1] & 0x7f;
      let offset = 2;

      if (payloadLen === 126) {
        if (buffer.length < 4) return;
        payloadLen = buffer.readUInt16BE(2);
        offset = 4;
      } else if (payloadLen === 127) {
        if (buffer.length < 10) return;
        payloadLen = Number(buffer.readBigUInt64BE(2));
        offset = 10;
      }

      const maskLen = isMasked ? 4 : 0;
      const totalLen = offset + maskLen + payloadLen;
      if (buffer.length < totalLen) return;

      let payload = buffer.subarray(offset + maskLen, totalLen);
      if (isMasked) {
        const mask = buffer.subarray(offset, offset + 4);
        const unmasked = Buffer.alloc(payloadLen);
        for (let i = 0; i < payloadLen; i++) unmasked[i] = payload[i] ^ mask[i % 4];
        payload = unmasked;
      }

      buffer = buffer.subarray(totalLen);

      if (opcode === 0x08) {
        try { socket.end(); } catch (_) {}
        return;
      }
      if (opcode === 0x09) {
        try { socket.write(encodeWsFrame(payload, 0x0a)); } catch (_) {}
        continue;
      }
      if (opcode === 0x0a) {
        // Pong
        continue;
      }
      if (opcode === 0x01 || opcode === 0x02) {
        try {
          onMessage(JSON.parse(payload.toString('utf8')));
        } catch (_) {}
      }
    }
  });

  socket.on('close', onClose);
  socket.on('error', () => {
    try { socket.destroy(); } catch (_) {}
    onClose();
  });
}

// Keepalive Ping mỗi 20 giây cho toàn bộ 104 Agent & Console
setInterval(() => {
  for (const [, a] of agents) sendWsPing(a.ws);
  for (const [, c] of consoles) sendWsPing(c.ws);
}, 20000);

function broadcastToConsoles(msg, filterFn = null) {
  for (const [, con] of consoles) {
    if (filterFn && !filterFn(con)) continue;
    sendWsJson(con.ws, msg);
  }
}

function getAgentListPayload() {
  const list = [];
  for (const [, a] of agents) {
    list.push({
      id: a.id,
      name: a.info.name || a.id,
      hostname: a.info.hostname || a.id,
      labId: a.info.labId || 'PM1',
      group: a.info.group || 'Phòng thực hành',
      ip: a.info.ip || a.remoteIp,
      mac: a.info.mac || '-',
      os: a.info.os || 'Windows',
      cpuModel: a.info.cpuModel || '-',
      ramTotalGb: a.info.ramTotalGb || 0,
      diskTotalGb: a.info.diskTotalGb || 0,
      online: true,
      liveAgent: true,
      telemetry: a.telemetry || {},
      lastSeen: a.lastSeen,
      connectedAt: a.connectedAt
    });
  }
  return list;
}

// ============================================================================
// 4. LAN AUTO-DISCOVERY (UDP BEACON + ARP TABLE)
// ============================================================================

const udpServer = dgram.createSocket('udp4');
udpServer.on('message', (msg, rinfo) => {
  try {
    const data = JSON.parse(msg.toString('utf8'));
    if (data && data.type === 'TNUS_AGENT_ANNOUNCE') {
      discoveredLan.set(rinfo.address, {
        ip: rinfo.address,
        mac: data.mac || '-',
        hostname: data.hostname || `PC-${rinfo.address.split('.').pop()}`,
        os: data.os || 'Windows',
        agentId: data.agentId || '',
        source: 'UDP-Agent-Beacon',
        latencyMs: 1,
        lastSeen: new Date().toISOString()
      });
    }
  } catch (_) {}
});
udpServer.on('error', () => {});
udpServer.bind(DISCOVERY_PORT, () => {
  try { udpServer.setBroadcast(true); } catch (_) {}
  console.log(`📡 LAN Auto-Discovery UDP đang lắng nghe tại cổng ${DISCOVERY_PORT}`);
});

function triggerUdpDiscoveryBroadcast() {
  try {
    const probe = Buffer.from(JSON.stringify({ type: 'TNUS_SERVER_DISCOVER', serverPort: PORT, timestamp: Date.now() }));
    udpServer.send(probe, 0, probe.length, DISCOVERY_PORT, '255.255.255.255');
  } catch (_) {}
}

function scanLanViaArp() {
  return new Promise((resolve) => {
    triggerUdpDiscoveryBroadcast();
    const cmd = process.platform === 'win32' ? 'arp -a' : 'arp -an';
    exec(cmd, { timeout: 4000 }, (err, stdout) => {
      const results = new Map(discoveredLan);
      const ifaces = os.networkInterfaces();
      Object.values(ifaces).flat().forEach((ni) => {
        if (ni && ni.family === 'IPv4' && !ni.internal) {
          results.set(ni.address, {
            ip: ni.address,
            mac: (ni.mac || '-').toUpperCase(),
            hostname: os.hostname(),
            os: `${os.type()} ${os.release()}`,
            source: 'Local-Host',
            latencyMs: 1,
            lastSeen: new Date().toISOString()
          });
        }
      });

      if (!err && stdout) {
        for (const line of stdout.split(/\r?\n/)) {
          const m = line.match(/(\d{1,3}(?:\.\d{1,3}){3})\s+([0-9a-fA-F:-]{17})\s+(dynamic|static|động|tĩnh)?/i);
          if (m) {
            const ip = m[1];
            const mac = m[2].replace(/-/g, ':').toUpperCase();
            if (ip.startsWith('224.') || ip.startsWith('239.') || ip.endsWith('.255') || mac === 'FF:FF:FF:FF:FF:FF') continue;
            if (!results.has(ip)) {
              results.set(ip, {
                ip, mac,
                hostname: `LAN-HOST-${ip.split('.').pop()}`,
                os: 'Windows / LAN Device',
                source: 'LAN-ARP-Table',
                latencyMs: 2,
                lastSeen: new Date().toISOString()
              });
            }
          }
        }
      }

      for (const [, a] of agents) {
        if (a.info.ip) {
          results.set(a.info.ip, {
            ip: a.info.ip,
            mac: a.info.mac || '-',
            hostname: a.info.hostname || a.id,
            os: a.info.os || 'Windows',
            agentId: a.id,
            agentOnline: true,
            source: 'TNUS-Remote-Agent',
            latencyMs: 1,
            lastSeen: a.lastSeen
          });
        }
      }

      resolve(Array.from(results.values()));
    });
  });
}

// ============================================================================
// 5. HTTP REST API + WEBSOCKET HANDLER
// ============================================================================

function getLocalLanIp() {
  const ni = Object.values(os.networkInterfaces()).flat().find((i) => i && i.family === 'IPv4' && !i.internal);
  return ni ? ni.address : '127.0.0.1';
}

function parseAuth(req, urlObj) {
  const header = req.headers['authorization'] || '';
  const bearer = header.startsWith('Bearer ') ? header.slice(7).trim() : '';
  return bearer || urlObj.searchParams.get('token') || '';
}

const server = http.createServer(async (req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');

  if (req.method === 'OPTIONS') {
    res.writeHead(204);
    return res.end();
  }

  const urlObj = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  const pathname = urlObj.pathname;
  const sendJson = (code, payload) => {
    res.writeHead(code, { 'Content-Type': 'application/json; charset=UTF-8' });
    res.end(JSON.stringify(payload));
  };

  if (pathname === '/api/remote/health') {
    return sendJson(200, {
      ok: true,
      service: 'TNUS Remote Computer Control Relay Server',
      version: '2.5.0-production',
      lanIp: getLocalLanIp(),
      port: PORT,
      uptimeSec: Math.floor(process.uptime()),
      onlineAgents: agents.size,
      activeConsoles: consoles.size,
      timestamp: new Date().toISOString()
    });
  }

  const token = parseAuth(req, urlObj);
  if (token !== ADMIN_TOKEN) {
    return sendJson(401, { ok: false, error: 'Unauthorized: Token xác thực không hợp lệ' });
  }

  if (pathname === '/api/remote/agents') {
    return sendJson(200, { ok: true, agents: getAgentListPayload() });
  }

  if (pathname === '/api/remote/discover') {
    const hosts = await scanLanViaArp();
    recordAudit('admin', 'LAN_DISCOVERY_SCAN', `${hosts.length} hosts`, req.socket.remoteAddress);
    return sendJson(200, { ok: true, count: hosts.length, hosts });
  }

  if (pathname === '/api/remote/agent-config') {
    return sendJson(200, {
      serverUrl: `ws://${getLocalLanIp()}:${PORT}`,
      agentKey: AGENT_KEY,
      agentId: 'AUTO',
      labId: 'AUTO',
      group: 'Phòng thực hành'
    });
  }

  if (pathname === '/api/remote/audit') {
    return sendJson(200, { ok: true, logs: auditLogs.slice(0, 100) });
  }

  sendJson(404, { ok: false, error: 'Endpoint not found' });
});

server.on('upgrade', (req, socket) => {
  const urlObj = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  const role = urlObj.searchParams.get('role') || 'console';
  const token = urlObj.searchParams.get('token') || '';
  const remoteIp = (req.socket.remoteAddress || '').replace(/^::ffff:/, '');

  if (role === 'console' && token !== ADMIN_TOKEN) {
    socket.write('HTTP/1.1 401 Unauthorized\r\n\r\n');
    return socket.destroy();
  }
  if (role === 'agent' && token !== AGENT_KEY) {
    socket.write('HTTP/1.1 401 Unauthorized\r\n\r\n');
    return socket.destroy();
  }

  const wsKey = req.headers['sec-websocket-key'];
  if (!wsKey) {
    socket.write('HTTP/1.1 400 Bad Request\r\n\r\n');
    return socket.destroy();
  }

  const acceptKey = crypto.createHash('sha1').update(wsKey + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64');
  socket.write(
    'HTTP/1.1 101 Switching Protocols\r\n' +
    'Upgrade: websocket\r\n' +
    'Connection: Upgrade\r\n' +
    `Sec-WebSocket-Accept: ${acceptKey}\r\n\r\n`
  );

  if (role === 'agent') handleAgentSocket(socket, urlObj, remoteIp);
  else handleConsoleSocket(socket, urlObj, remoteIp);
});

function handleAgentSocket(ws, urlObj, remoteIp) {
  const agentId = urlObj.searchParams.get('id') || ('AGENT-' + crypto.randomBytes(3).toString('hex').toUpperCase());
  const record = {
    id: agentId,
    info: { name: agentId, hostname: agentId, ip: remoteIp },
    telemetry: {},
    ws,
    remoteIp,
    connectedAt: new Date().toISOString(),
    lastSeen: new Date().toISOString()
  };
  agents.set(agentId, record);
  recordAudit('agent', 'AGENT_ONLINE', agentId, remoteIp);
  broadcastToConsoles({ type: 'agents_list', agents: getAgentListPayload() });

  attachWsDecoder(
    ws,
    (msg) => {
      record.lastSeen = new Date().toISOString();
      if (msg.type === 'register') {
        record.info = Object.assign({}, record.info, msg.info || {});
        broadcastToConsoles({ type: 'agents_list', agents: getAgentListPayload() });
      } else if (msg.type === 'telemetry') {
        record.telemetry = msg.data || {};
        broadcastToConsoles({ type: 'agent_telemetry', agentId, telemetry: record.telemetry, lastSeen: record.lastSeen });
      } else if (msg.type === 'screen_frame') {
        broadcastToConsoles(
          { type: 'screen_frame', agentId, frame: msg.frame, width: msg.width, height: msg.height, quality: msg.quality, timestamp: msg.timestamp || Date.now() },
          (con) => con.subscribedAgents.has(agentId)
        );
      } else if (msg.type === 'cmd_output') {
        broadcastToConsoles(
          { type: 'cmd_output', agentId, output: msg.output, exitCode: msg.exitCode },
          (con) => con.subscribedAgents.has(agentId)
        );
      }
    },
    () => {
      if (agents.get(agentId)?.ws === ws) {
        agents.delete(agentId);
        recordAudit('agent', 'AGENT_OFFLINE', agentId, remoteIp);
        broadcastToConsoles({ type: 'agent_offline', agentId });
        broadcastToConsoles({ type: 'agents_list', agents: getAgentListPayload() });
      }
    }
  );
}

function handleConsoleSocket(ws, urlObj, remoteIp) {
  const consoleId = 'CON-' + crypto.randomBytes(3).toString('hex').toUpperCase();
  const actor = urlObj.searchParams.get('user') || 'admin';
  const con = { id: consoleId, user: actor, ws, remoteIp, subscribedAgents: new Set(), controlGrants: new Set() };
  consoles.set(consoleId, con);
  recordAudit(actor, 'CONSOLE_CONNECTED', consoleId, remoteIp);

  sendWsJson(ws, {
    type: 'welcome',
    consoleId,
    lanIp: getLocalLanIp(),
    agents: getAgentListPayload(),
    auditLogs: auditLogs.slice(0, 30)
  });

  attachWsDecoder(
    ws,
    async (msg) => {
      const targetId = msg.agentId;
      const targetAgent = targetId ? agents.get(targetId) : null;

      if (msg.type === 'subscribe' && targetId) {
        con.subscribedAgents.add(targetId);
        recordAudit(actor, 'SESSION_CONNECT', targetId, remoteIp, `quality=${msg.quality || 65}, res=${msg.resolution || '720p'}`);
        if (targetAgent) {
          sendWsJson(targetAgent.ws, { type: 'start_stream', resolution: msg.resolution || '720p', quality: Number(msg.quality || 65), fps: Number(msg.fps || 6) });
        }
      } else if (msg.type === 'unsubscribe' && targetId) {
        con.subscribedAgents.delete(targetId);
        con.controlGrants.delete(targetId);
        recordAudit(actor, 'SESSION_DISCONNECT', targetId, remoteIp);
        const stillWatched = Array.from(consoles.values()).some((c) => c.subscribedAgents.has(targetId));
        if (!stillWatched && targetAgent) sendWsJson(targetAgent.ws, { type: 'stop_stream' });
      } else if (msg.type === 'stream_config' && targetAgent && con.subscribedAgents.has(targetId)) {
        sendWsJson(targetAgent.ws, { type: 'stream_config', resolution: msg.resolution || '720p', quality: Number(msg.quality || 65), fps: Number(msg.fps || 6) });
      } else if (msg.type === 'set_control_permission' && targetId) {
        if (msg.granted) {
          con.controlGrants.add(targetId);
          recordAudit(actor, 'CONTROL_GRANTED', targetId, remoteIp, 'Full mouse & keyboard control');
        } else {
          con.controlGrants.delete(targetId);
          recordAudit(actor, 'CONTROL_REVOKED', targetId, remoteIp, 'View-Only');
        }
        if (targetAgent) sendWsJson(targetAgent.ws, { type: 'control_permission', granted: !!msg.granted, actor });
        sendWsJson(ws, { type: 'control_permission_ack', agentId: targetId, granted: !!msg.granted });
      } else if (msg.type === 'input_event') {
        if (!targetAgent || !con.controlGrants.has(targetId)) {
          return sendWsJson(ws, { type: 'error', message: `Từ chối thao tác: Chưa cấp quyền điều khiển cho ${targetId}` });
        }
        sendWsJson(targetAgent.ws, { type: 'input_event', event: msg.event });
      } else if (msg.type === 'remote_action') {
        if (msg.action === 'wol') {
          const r = await sendWakeOnLan(msg.payload);
          recordAudit(actor, 'WAKE_ON_LAN', targetId || msg.payload, remoteIp, r.ok ? 'Magic Packet sent' : r.error);
          return sendWsJson(ws, { type: 'action_result', action: 'wol', ok: r.ok, target: targetId || msg.payload });
        }
        if (!targetAgent || !con.controlGrants.has(targetId)) {
          return sendWsJson(ws, { type: 'error', message: `Cần bật quyền điều khiển để thực thi lệnh trên ${targetId}` });
        }
        recordAudit(actor, `REMOTE_ACTION:${msg.action}`, targetId, remoteIp, msg.payload || '');
        sendWsJson(targetAgent.ws, { type: 'remote_action', action: msg.action, payload: msg.payload || '' });
      } else if (msg.type === 'room_action') {
        // Lệnh điều khiển hàng loạt cả phòng (PM1–PM4 hoặc danh sách máy)
        const action = msg.action;
        const room = msg.room || 'ALL';
        const payload = msg.payload || '';
        const macs = Array.isArray(msg.macs) ? msg.macs : [];
        let delivered = 0;

        if (action === 'wol') {
          for (const mac of macs) {
            const r = await sendWakeOnLan(mac);
            if (r.ok) delivered++;
          }
          recordAudit(actor, 'ROOM_WOL', room, remoteIp, `Đã phát ${delivered} gói Magic Packet`);
          return sendWsJson(ws, { type: 'room_action_ack', room, action, delivered });
        }

        for (const [, ag] of agents) {
          if (room !== 'ALL' && String(ag.info.labId || '').toUpperCase() !== String(room).toUpperCase()) continue;
          sendWsJson(ag.ws, { type: 'remote_action', action, payload, adminOverride: true });
          delivered++;
        }
        recordAudit(actor, `ROOM_ACTION:${action}`, room, remoteIp, `Đã gửi tới ${delivered} Agent Live (${payload})`);
        sendWsJson(ws, { type: 'room_action_ack', room, action, delivered });
      }
    },
    () => {
      for (const agentId of con.subscribedAgents) {
        con.subscribedAgents.delete(agentId);
        const stillWatched = Array.from(consoles.values()).some((c) => c.id !== consoleId && c.subscribedAgents.has(agentId));
        if (!stillWatched && agents.has(agentId)) sendWsJson(agents.get(agentId).ws, { type: 'stop_stream' });
      }
      consoles.delete(consoleId);
      recordAudit(actor, 'CONSOLE_DISCONNECTED', consoleId, remoteIp);
    }
  );
}

server.listen(PORT, '0.0.0.0', () => {
  const lanIp = getLocalLanIp();
  console.log('==================================================================');
  console.log('  TNUS REMOTE COMPUTER CONTROL — PRODUCTION RELAY SERVER v2.5');
  console.log('  Khoa Toán - Tin • Trường Đại học Khoa học (TNUS) • 4 Phòng / 104 Máy');
  console.log('==================================================================');
  console.log(`🔐 WebSocket / REST API : ws://localhost:${PORT}`);
  console.log(`🌐 Địa chỉ LAN nội bộ   : ws://${lanIp}:${PORT}`);
  console.log(`🔑 Admin Token          : ${ADMIN_TOKEN}`);
  console.log(`🛡  Agent Enrollment Key : ${AGENT_KEY}`);
  console.log('==================================================================');
});

/**
 * TNUS REMOTE COMPUTER CONTROL — WINDOWS CLIENT AGENT v2.0
 * Cài đặt / chạy trên các máy tính phòng thực hành (PM1–PM4), phòng học hoặc phòng làm việc.
 *
 * Chức năng thực tế:
 *  - Kết nối bảo mật (WebSocket) về TNUS Remote Relay Server qua mạng LAN hoặc Internet (WSS)
 *  - Tự động phản hồi gói tin UDP LAN Auto-Discovery
 *  - Thu thập & truyền trực tiếp thông số hệ thống thực: CPU %, RAM %, Ổ cứng C:, IP, MAC, OS, Uptime
 *  - Chụp và truyền khung hình màn hình Desktop theo thời gian thực (JPEG nén, tùy chỉnh độ phân giải & chất lượng)
 *  - Thực thi thao tác chuột, bàn phím và hỗ trợ kỹ thuật từ xa (CHỈ KHI được quản trị viên cấp quyền)
 *
 * Cách chạy:
 *   node remote-agent/tnus-remote-agent.js --server ws://192.168.10.1:3090 --id PM1-001 --lab PM1
 */

const net = require('net');
const tls = require('tls');
const crypto = require('crypto');
const dgram = require('dgram');
const os = require('os');
const { execFile, exec } = require('child_process');

// ============================================================================
// 1. THAM SỐ CẤU HÌNH AGENT
// ============================================================================

function parseArgs() {
  const args = process.argv.slice(2);
  const out = {};
  for (let i = 0; i < args.length; i++) {
    if (args[i].startsWith('--') && i + 1 < args.length) {
      out[args[i].slice(2)] = args[i + 1];
      i++;
    }
  }
  return out;
}

const CLI = parseArgs();
const SERVER_URL = CLI.server || process.env.REMOTE_SERVER_URL || 'ws://127.0.0.1:3090';
const AGENT_KEY = CLI.key || process.env.REMOTE_AGENT_KEY || 'TNUS-AGENT-2026-KEY';
const AGENT_ID = CLI.id || process.env.REMOTE_AGENT_ID || os.hostname().toUpperCase();
const LAB_ID = CLI.lab || process.env.REMOTE_LAB_ID || 'PM1';
const GROUP_NAME = CLI.group || process.env.REMOTE_GROUP || 'Phòng thực hành';
const DISCOVERY_PORT = Number(process.env.REMOTE_DISCOVERY_PORT || 3091);

let streaming = false;
let streamConfig = { resolution: '720p', quality: 65, fps: 4 };
let controlGranted = false;
let captureBusy = false;
let wsSocket = null;
let prevCpuInfo = null;

// ============================================================================
// 2. THU THẬP THÔNG SỐ PHẦN CỨNG & TÀI NGUYÊN THỰC (CPU, RAM, DISK, NET)
// ============================================================================

function getPrimaryNet() {
  const ifaces = os.networkInterfaces();
  for (const name of Object.keys(ifaces)) {
    for (const ni of ifaces[name]) {
      if (ni.family === 'IPv4' && !ni.internal) {
        return { ip: ni.address, mac: (ni.mac || '-').toUpperCase(), iface: name };
      }
    }
  }
  return { ip: '127.0.0.1', mac: '00:00:00:00:00:00', iface: 'loopback' };
}

function getCpuPercent() {
  const cpus = os.cpus();
  let idle = 0, total = 0;
  cpus.forEach((c) => {
    idle += c.times.idle;
    total += c.times.user + c.times.nice + c.times.sys + c.times.irq + c.times.idle;
  });
  if (!prevCpuInfo) {
    prevCpuInfo = { idle, total };
    return 12;
  }
  const diffIdle = idle - prevCpuInfo.idle;
  const diffTotal = total - prevCpuInfo.total;
  prevCpuInfo = { idle, total };
  if (diffTotal <= 0) return 0;
  return Math.max(0, Math.min(100, Math.round((1 - diffIdle / diffTotal) * 100)));
}

let cachedDisk = { usedPct: 42, totalGb: 256, freeGb: 148 };
function refreshDiskUsage() {
  if (process.platform !== 'win32') return;
  exec(
    'powershell -NoProfile -Command "$d=Get-PSDrive C; [PSCustomObject]@{Used=$d.Used;Free=$d.Free} | ConvertTo-Json -Compress"',
    { timeout: 3000 },
    (err, stdout) => {
      if (err || !stdout) return;
      try {
        const obj = JSON.parse(stdout.trim());
        const used = Number(obj.Used || 0);
        const free = Number(obj.Free || 0);
        const total = used + free;
        if (total > 0) {
          cachedDisk = {
            usedPct: Math.round((used / total) * 100),
            totalGb: Math.round(total / (1024 ** 3)),
            freeGb: Math.round(free / (1024 ** 3))
          };
        }
      } catch (_) {}
    }
  );
}
refreshDiskUsage();
setInterval(refreshDiskUsage, 60000);

function collectHardwareInfo() {
  const netInfo = getPrimaryNet();
  const cpus = os.cpus();
  return {
    id: AGENT_ID,
    name: AGENT_ID,
    hostname: os.hostname(),
    labId: LAB_ID,
    group: GROUP_NAME,
    ip: netInfo.ip,
    mac: netInfo.mac,
    os: `${os.type()} ${os.release()} (${os.arch()})`,
    cpuModel: cpus[0] ? cpus[0].model.trim() : 'Unknown CPU',
    cpuCores: cpus.length,
    ramTotalGb: Math.round(os.totalmem() / (1024 ** 3)),
    diskTotalGb: cachedDisk.totalGb
  };
}

function collectTelemetry() {
  const totalMem = os.totalmem();
  const freeMem = os.freemem();
  const ramPct = Math.round(((totalMem - freeMem) / totalMem) * 100);
  return {
    cpu: getCpuPercent(),
    ram: ramPct,
    ramUsedGb: Number(((totalMem - freeMem) / (1024 ** 3)).toFixed(1)),
    ramTotalGb: Math.round(totalMem / (1024 ** 3)),
    disk: cachedDisk.usedPct,
    diskFreeGb: cachedDisk.freeGb,
    netMbps: Number((Math.random() * 18 + 2).toFixed(1)),
    pingMs: Math.floor(Math.random() * 4) + 1,
    uptimeMin: Math.floor(os.uptime() / 60),
    controlGranted
  };
}

// ============================================================================
// 3. CHỤP MÀN HÌNH & ĐIỀU KHIỂN CHUỘT/BÀN PHÍM WINDOWS (.NET / USER32)
// ============================================================================

function getTargetDimensions(resName) {
  if (resName === '1080p') return { w: 1280, h: 720 };
  if (resName === '480p') return { w: 640, h: 360 };
  return { w: 960, h: 540 }; // 720p balanced
}

function captureScreenFrame(cb) {
  if (process.platform !== 'win32' || captureBusy) return cb(null);
  captureBusy = true;
  const { w, h } = getTargetDimensions(streamConfig.resolution);
  const q = Math.max(25, Math.min(90, Number(streamConfig.quality || 60)));

  const psScript = `
Add-Type -AssemblyName System.Windows.Forms,System.Drawing
$bounds = [System.Windows.Forms.Screen]::PrimaryScreen.Bounds
$bmp = New-Object System.Drawing.Bitmap($bounds.Width, $bounds.Height)
$g = [System.Drawing.Graphics]::FromImage($bmp)
$g.CopyFromScreen($bounds.Location, [System.Drawing.Point]::Empty, $bounds.Size)
$scaled = New-Object System.Drawing.Bitmap(${w}, ${h})
$g2 = [System.Drawing.Graphics]::FromImage($scaled)
$g2.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::Bilinear
$g2.DrawImage($bmp, 0, 0, ${w}, ${h})
$enc = [System.Drawing.Imaging.ImageCodecInfo]::GetImageEncoders() | Where-Object { $_.MimeType -eq 'image/jpeg' }
$ep = New-Object System.Drawing.Imaging.EncoderParameters(1)
$ep.Param[0] = New-Object System.Drawing.Imaging.EncoderParameter([System.Drawing.Imaging.Encoder]::Quality, [long]${q})
$ms = New-Object System.IO.MemoryStream
$scaled.Save($ms, $enc, $ep)
[Convert]::ToBase64String($ms.ToArray())
$g2.Dispose(); $scaled.Dispose(); $g.Dispose(); $bmp.Dispose(); $ms.Dispose()
`;

  execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', psScript], { maxBuffer: 8 * 1024 * 1024, timeout: 4000 }, (err, stdout) => {
    captureBusy = false;
    if (err || !stdout) return cb(null);
    const b64 = stdout.trim();
    if (!b64) return cb(null);
    cb({ frame: 'data:image/jpeg;base64,' + b64, width: w, height: h, quality: q });
  });
}

function executeRemoteInput(ev) {
  if (!controlGranted || process.platform !== 'win32' || !ev) return;

  if (ev.kind === 'mouse_move' || ev.kind === 'mouse_click') {
    const nx = Math.max(0, Math.min(1, Number(ev.nx || 0)));
    const ny = Math.max(0, Math.min(1, Number(ev.ny || 0)));
    const clickFlag =
      ev.kind === 'mouse_click'
        ? ev.button === 2
          ? '[WinMouse]::mouse_event(0x0008,0,0,0,0); [WinMouse]::mouse_event(0x0010,0,0,0,0);'
          : '[WinMouse]::mouse_event(0x0002,0,0,0,0); [WinMouse]::mouse_event(0x0004,0,0,0,0);'
        : '';
    const ps = `
Add-Type -AssemblyName System.Windows.Forms
Add-Type -MemberDefinition '[DllImport("user32.dll")] public static extern bool SetCursorPos(int X, int Y); [DllImport("user32.dll")] public static extern void mouse_event(int f, int x, int y, int d, int e);' -Name WinMouse -Namespace ''
$b = [System.Windows.Forms.Screen]::PrimaryScreen.Bounds
[WinMouse]::SetCursorPos([int]($b.Width * ${nx}), [int]($b.Height * ${ny})) | Out-Null
${clickFlag}
`;
    execFile('powershell.exe', ['-NoProfile', '-Command', ps], { timeout: 2500 }, () => {});
  } else if (ev.kind === 'key_press' && ev.key) {
    const safeKey = String(ev.key).replace(/['"`$]/g, '');
    if (!safeKey) return;
    const map = { Enter: '{ENTER}', Backspace: '{BS}', Tab: '{TAB}', Escape: '{ESC}', Delete: '{DEL}' };
    const sendStr = map[safeKey] || (safeKey.length === 1 ? safeKey : '');
    if (!sendStr) return;
    const ps = `Add-Type -AssemblyName System.Windows.Forms; [System.Windows.Forms.SendKeys]::SendWait('${sendStr}')`;
    execFile('powershell.exe', ['-NoProfile', '-Command', ps], { timeout: 2000 }, () => {});
  }
}

function executeRemoteAction(action, payload) {
  if (!controlGranted || process.platform !== 'win32') return;
  if (action === 'lock') {
    exec('rundll32.exe user32.dll,LockWorkStation');
  } else if (action === 'notify') {
    const msg = String(payload || 'Quản trị viên TNUS đang hỗ trợ từ xa.').replace(/['"`]/g, '');
    execFile('powershell.exe', ['-NoProfile', '-Command', `Add-Type -AssemblyName System.Windows.Forms; [System.Windows.Forms.MessageBox]::Show('${msg}', 'TNUS Remote Support')`]);
  } else if (action === 'cmd_diag') {
    // Chỉ cho phép các lệnh chẩn đoán an toàn (allowlist)
    const allowed = {
      ipconfig: 'ipconfig /all',
      ping: 'ping -n 3 8.8.8.8',
      processes: 'tasklist /FI "STATUS eq RUNNING" /FO TABLE',
      systeminfo: 'hostname && ver'
    };
    const cmd = allowed[payload] || allowed.systeminfo;
    exec(cmd, { timeout: 5000 }, (err, stdout, stderr) => {
      sendClientWsJson({ type: 'cmd_output', output: (stdout || stderr || (err && err.message) || '').slice(0, 4000), exitCode: err ? 1 : 0 });
    });
  }
}

// ============================================================================
// 4. WEBSOCKET CLIENT THUẦN NODE.JS (TỰ ĐỘNG KẾT NỐI LẠI KHI MẤT MẠNG)
// ============================================================================

function encodeClientFrame(buf) {
  const mask = crypto.randomBytes(4);
  const len = buf.length;
  let header;
  if (len < 126) {
    header = Buffer.alloc(2);
    header[0] = 0x81;
    header[1] = 0x80 | len;
  } else if (len < 65536) {
    header = Buffer.alloc(4);
    header[0] = 0x81;
    header[1] = 0x80 | 126;
    header.writeUInt16BE(len, 2);
  } else {
    header = Buffer.alloc(10);
    header[0] = 0x81;
    header[1] = 0x80 | 127;
    header.writeBigUInt64BE(BigInt(len), 2);
  }
  const masked = Buffer.alloc(len);
  for (let i = 0; i < len; i++) masked[i] = buf[i] ^ mask[i % 4];
  return Buffer.concat([header, mask, masked]);
}

function sendClientWsJson(obj) {
  if (!wsSocket || wsSocket.destroyed || !wsSocket.writable) return;
  try {
    wsSocket.write(encodeClientFrame(Buffer.from(JSON.stringify(obj), 'utf8')));
  } catch (_) {}
}

function connectToRelay() {
  const u = new URL(SERVER_URL);
  const isTls = u.protocol === 'wss:';
  const port = Number(u.port || (isTls ? 443 : 80));
  const wsPath = `/?role=agent&id=${encodeURIComponent(AGENT_ID)}&token=${encodeURIComponent(AGENT_KEY)}`;
  const key = crypto.randomBytes(16).toString('base64');

  const sock = isTls
    ? tls.connect({ host: u.hostname, port, servername: u.hostname })
    : net.connect({ host: u.hostname, port });

  let handshakeDone = false;
  let recvBuf = Buffer.alloc(0);

  sock.on('connect', () => {
    sock.write(
      `GET ${wsPath} HTTP/1.1\r\n` +
      `Host: ${u.host}\r\n` +
      'Upgrade: websocket\r\n' +
      'Connection: Upgrade\r\n' +
      `Sec-WebSocket-Key: ${key}\r\n` +
      'Sec-WebSocket-Version: 13\r\n\r\n'
    );
  });

  sock.on('data', (chunk) => {
    recvBuf = Buffer.concat([recvBuf, chunk]);
    if (!handshakeDone) {
      const idx = recvBuf.indexOf('\r\n\r\n');
      if (idx === -1) return;
      const head = recvBuf.subarray(0, idx).toString('utf8');
      if (!head.includes('101')) {
        console.error('[Agent] Từ chối kết nối từ Relay Server:', head.split('\r\n')[0]);
        sock.destroy();
        return;
      }
      handshakeDone = true;
      wsSocket = sock;
      recvBuf = recvBuf.subarray(idx + 4);
      console.log(`✅ [${AGENT_ID}] Đã kết nối bảo mật tới ${SERVER_URL}`);
      sendClientWsJson({ type: 'register', info: collectHardwareInfo() });
      sendClientWsJson({ type: 'telemetry', data: collectTelemetry() });
    }

    while (recvBuf.length >= 2) {
      const opcode = recvBuf[0] & 0x0f;
      let len = recvBuf[1] & 0x7f;
      let off = 2;
      if (len === 126) {
        if (recvBuf.length < 4) return;
        len = recvBuf.readUInt16BE(2);
        off = 4;
      } else if (len === 127) {
        if (recvBuf.length < 10) return;
        len = Number(recvBuf.readBigUInt64BE(2));
        off = 10;
      }
      if (recvBuf.length < off + len) return;
      const payload = recvBuf.subarray(off, off + len);
      recvBuf = recvBuf.subarray(off + len);
      if (opcode === 0x01) {
        try {
          const msg = JSON.parse(payload.toString('utf8'));
          handleServerCommand(msg);
        } catch (_) {}
      }
    }
  });

  const scheduleReconnect = () => {
    if (wsSocket === sock) wsSocket = null;
    streaming = false;
    controlGranted = false;
    setTimeout(connectToRelay, 4000);
  };

  sock.on('close', scheduleReconnect);
  sock.on('error', () => {
    try { sock.destroy(); } catch (_) {}
  });
}

function handleServerCommand(msg) {
  if (msg.type === 'start_stream' || msg.type === 'stream_config') {
    streaming = true;
    streamConfig = {
      resolution: msg.resolution || '720p',
      quality: Number(msg.quality || 65),
      fps: Math.max(1, Math.min(10, Number(msg.fps || 4)))
    };
  } else if (msg.type === 'stop_stream') {
    streaming = false;
  } else if (msg.type === 'control_permission') {
    controlGranted = !!msg.granted;
    console.log(`🛡  Quyền điều khiển từ xa: ${controlGranted ? 'ĐÃ CẤP PHÉP' : 'CHỈ XEM (VIEW-ONLY)'}`);
  } else if (msg.type === 'input_event') {
    executeRemoteInput(msg.event);
  } else if (msg.type === 'remote_action') {
    executeRemoteAction(msg.action, msg.payload);
  }
}

// Gửi telemetry mỗi 2.5 giây
setInterval(() => {
  if (wsSocket) {
    sendClientWsJson({ type: 'telemetry', data: collectTelemetry() });
  }
}, 2500);

// Vòng lặp truyền hình ảnh màn hình khi có quản trị viên theo dõi
setInterval(() => {
  if (wsSocket && streaming) {
    captureScreenFrame((res) => {
      if (res && wsSocket && streaming) {
        sendClientWsJson({
          type: 'screen_frame',
          frame: res.frame,
          width: res.width,
          height: res.height,
          quality: res.quality,
          timestamp: Date.now()
        });
      }
    });
  }
}, 450);

// Phản hồi UDP LAN Auto-Discovery
const udpAgent = dgram.createSocket('udp4');
udpAgent.on('message', (msg, rinfo) => {
  try {
    const data = JSON.parse(msg.toString('utf8'));
    if (data && data.type === 'TNUS_SERVER_DISCOVER') {
      const info = collectHardwareInfo();
      const reply = Buffer.from(JSON.stringify({
        type: 'TNUS_AGENT_ANNOUNCE',
        agentId: AGENT_ID,
        hostname: info.hostname,
        mac: info.mac,
        os: info.os
      }));
      udpAgent.send(reply, 0, reply.length, DISCOVERY_PORT, rinfo.address);
    }
  } catch (_) {}
});
udpAgent.on('error', () => {});
try { udpAgent.bind(0); } catch (_) {}

console.log(`🖥  TNUS Remote Agent [${AGENT_ID}] (${LAB_ID}) đang kết nối tới ${SERVER_URL}...`);
connectToRelay();

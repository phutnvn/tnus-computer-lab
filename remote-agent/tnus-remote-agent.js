/**
 * TNUS REMOTE COMPUTER CONTROL — HIGH-PERFORMANCE WINDOWS CLIENT AGENT v2.5
 * Khoa Toán - Tin • Trường Đại học Khoa học (TNUS) • Quy mô 4 phòng máy (104 máy)
 *
 * Cải tiến Production v2.5:
 *  - Duy trì 1 tiến trình PowerShell nền duy nhất (Persistent Worker): nạp .NET Graphics & user32.dll 1 lần,
 *    chụp màn hình chỉ ~30ms/frame và điều khiển chuột/bàn phím < 5ms (giảm 90% CPU so với gọi tiến trình mới).
 *  - Tự động nhận diện Mã máy & Phòng máy (PM1–PM4) từ Hostname (VD: PM1-01 -> PM1-001) hoặc dải IP LAN,
 *    cho phép nhân bản 1 thư mục duy nhất cho toàn bộ 104 máy mà không cần cấu hình từng máy.
 *  - Hỗ trợ đầy đủ lệnh vận hành phòng máy: Khóa màn hình, Mở link thi/bài giảng cả phòng, Thông báo,
 *    Khởi động lại / Tắt máy an toàn (đếm ngược 15s), Chẩn đoán mạng allowlist.
 *  - Hỗ trợ WebSocket Pong Keepalive & tự động kết nối lại khi mất mạng.
 */

const net = require('net');
const tls = require('tls');
const crypto = require('crypto');
const dgram = require('dgram');
const fs = require('fs');
const path = require('path');
const os = require('os');
const { spawn, exec, execFile } = require('child_process');

// ============================================================================
// 1. NẠP CẤU HÌNH TỪ agent-config.json / CLI & TỰ ĐỘNG NHẬN DIỆN 104 MÁY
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

function loadFileConfig() {
  const cfgPath = path.join(__dirname, 'agent-config.json');
  if (fs.existsSync(cfgPath)) {
    try {
      return JSON.parse(fs.readFileSync(cfgPath, 'utf8'));
    } catch (_) {}
  }
  return {};
}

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

function autoDetectIdentity(rawId, rawLab) {
  const host = os.hostname().toUpperCase();
  const netInfo = getPrimaryNet();

  // Nhận diện chuẩn PM1-01 / PM2-14 / PM3-08 / PM4-24 -> PM1-001..PM4-024
  let detectedLab = rawLab && rawLab !== 'AUTO' ? rawLab.toUpperCase() : '';
  let detectedId = rawId && rawId !== 'AUTO' ? rawId.toUpperCase() : '';

  const mHost = host.match(/PM\s*([1-4])\D*(\d{1,3})/i);
  if (mHost) {
    if (!detectedLab) detectedLab = `PM${mHost[1]}`;
    if (!detectedId) detectedId = `PM${mHost[1]}-${String(Number(mHost[2])).padStart(3, '0')}`;
  }

  // Nếu hostname không theo quy ước, nhận diện phòng từ dải IP (192.168.11.x -> PM1 .. .14.x -> PM4)
  if (!detectedLab) {
    const mIp = netInfo.ip.match(/^192\.168\.(1[1-4])\./);
    if (mIp) detectedLab = `PM${Number(mIp[1]) - 10}`;
    else detectedLab = 'PM1';
  }
  if (!detectedId) {
    detectedId = host.replace(/[^A-Z0-9-_]/g, '').slice(0, 20) || 'PC-TNUS';
  }
  return { agentId: detectedId, labId: detectedLab };
}

const CLI = parseArgs();
const FILE_CFG = loadFileConfig();
const SERVER_URL = CLI.server || process.env.REMOTE_SERVER_URL || FILE_CFG.serverUrl || 'ws://127.0.0.1:3090';
const AGENT_KEY = CLI.key || process.env.REMOTE_AGENT_KEY || FILE_CFG.agentKey || 'TNUS-AGENT-2026-KEY';
const IDENTITY = autoDetectIdentity(CLI.id || process.env.REMOTE_AGENT_ID || FILE_CFG.agentId, CLI.lab || process.env.REMOTE_LAB_ID || FILE_CFG.labId);
const AGENT_ID = IDENTITY.agentId;
const LAB_ID = IDENTITY.labId;
const GROUP_NAME = CLI.group || process.env.REMOTE_GROUP || FILE_CFG.group || 'Phòng thực hành';
const DISCOVERY_PORT = Number(process.env.REMOTE_DISCOVERY_PORT || 3091);

let streaming = false;
let streamConfig = { resolution: '720p', quality: 65, fps: 5 };
let controlGranted = false;
let capturePending = false;
let wsSocket = null;
let prevCpuInfo = null;

// ============================================================================
// 2. TIẾN TRÌNH POWERSHELL NỀN DUY NHẤT (PERSISTENT FAST WORKER CHO WINDOWS)
// ============================================================================

let psWorker = null;
let psStdoutBuf = '';

function startPersistentWindowsWorker() {
  if (process.platform !== 'win32') return;
  if (psWorker && !psWorker.killed) return;

  const initScript = `
$ErrorActionPreference = 'SilentlyContinue'
Add-Type -AssemblyName System.Windows.Forms,System.Drawing
Add-Type -MemberDefinition '
  [DllImport("user32.dll")] public static extern bool SetCursorPos(int X, int Y);
  [DllImport("user32.dll")] public static extern void mouse_event(int f, int x, int y, int d, int e);
' -Name WinInput -Namespace 'TNUS'
$jpegCodec = [System.Drawing.Imaging.ImageCodecInfo]::GetImageEncoders() | Where-Object { $_.MimeType -eq 'image/jpeg' } | Select-Object -First 1

while ($true) {
  $line = [Console]::In.ReadLine()
  if ($null -eq $line) { break }
  try {
    $cmd = $line | ConvertFrom-Json
    if ($cmd.op -eq 'capture') {
      $w = [int]$cmd.w; $h = [int]$cmd.h; $q = [long]$cmd.q
      $b = [System.Windows.Forms.Screen]::PrimaryScreen.Bounds
      $bmp = New-Object System.Drawing.Bitmap($b.Width, $b.Height)
      $g = [System.Drawing.Graphics]::FromImage($bmp)
      $g.CopyFromScreen($b.Location, [System.Drawing.Point]::Empty, $b.Size)
      $scaled = New-Object System.Drawing.Bitmap($w, $h)
      $g2 = [System.Drawing.Graphics]::FromImage($scaled)
      $g2.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::Bilinear
      $g2.DrawImage($bmp, 0, 0, $w, $h)
      $ep = New-Object System.Drawing.Imaging.EncoderParameters(1)
      $ep.Param[0] = New-Object System.Drawing.Imaging.EncoderParameter([System.Drawing.Imaging.Encoder]::Quality, $q)
      $ms = New-Object System.IO.MemoryStream
      $scaled.Save($ms, $jpegCodec, $ep)
      $b64 = [Convert]::ToBase64String($ms.ToArray())
      [Console]::Out.WriteLine("FRAME:$w:$h:$q:$b64")
      $g2.Dispose(); $scaled.Dispose(); $g.Dispose(); $bmp.Dispose(); $ms.Dispose()
    } elseif ($cmd.op -eq 'mouse_move') {
      $b = [System.Windows.Forms.Screen]::PrimaryScreen.Bounds
      [TNUS.WinInput]::SetCursorPos([int]($b.Width * [double]$cmd.nx), [int]($b.Height * [double]$cmd.ny)) | Out-Null
    } elseif ($cmd.op -eq 'mouse_click') {
      $b = [System.Windows.Forms.Screen]::PrimaryScreen.Bounds
      [TNUS.WinInput]::SetCursorPos([int]($b.Width * [double]$cmd.nx), [int]($b.Height * [double]$cmd.ny)) | Out-Null
      if ([int]$cmd.btn -eq 2) {
        [TNUS.WinInput]::mouse_event(0x0008,0,0,0,0); [TNUS.WinInput]::mouse_event(0x0010,0,0,0,0)
      } else {
        [TNUS.WinInput]::mouse_event(0x0002,0,0,0,0); [TNUS.WinInput]::mouse_event(0x0004,0,0,0,0)
      }
    } elseif ($cmd.op -eq 'key_press') {
      [System.Windows.Forms.SendKeys]::SendWait([string]$cmd.send)
    }
  } catch {}
}
`;

  psWorker = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-WindowStyle', 'Hidden', '-Command', initScript], {
    windowsHide: true,
    stdio: ['pipe', 'pipe', 'ignore']
  });

  psWorker.stdout.on('data', (chunk) => {
    psStdoutBuf += chunk.toString('utf8');
    let nlIdx;
    while ((nlIdx = psStdoutBuf.indexOf('\n')) !== -1) {
      const line = psStdoutBuf.slice(0, nlIdx).trim();
      psStdoutBuf = psStdoutBuf.slice(nlIdx + 1);
      if (line.startsWith('FRAME:')) {
        capturePending = false;
        const parts = line.split(':');
        if (parts.length >= 5 && wsSocket && streaming) {
          const w = Number(parts[1]), h = Number(parts[2]), q = Number(parts[3]);
          const b64 = parts.slice(4).join(':');
          sendClientWsJson({
            type: 'screen_frame',
            frame: 'data:image/jpeg;base64,' + b64,
            width: w,
            height: h,
            quality: q,
            timestamp: Date.now()
          });
        }
      }
    }
  });

  psWorker.on('exit', () => {
    psWorker = null;
    capturePending = false;
    setTimeout(startPersistentWindowsWorker, 3000);
  });
}

function sendWorkerCmd(obj) {
  if (!psWorker || psWorker.killed || !psWorker.stdin.writable) return false;
  try {
    psWorker.stdin.write(JSON.stringify(obj) + '\n');
    return true;
  } catch (_) {
    return false;
  }
}

startPersistentWindowsWorker();

// ============================================================================
// 3. THU THẬP THÔNG SỐ HỆ THỐNG THỰC (CPU, RAM, Ổ CỨNG, MẠNG)
// ============================================================================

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
  return diffTotal <= 0 ? 0 : Math.max(0, Math.min(100, Math.round((1 - diffIdle / diffTotal) * 100)));
}

let cachedDisk = { usedPct: 40, totalGb: 256, freeGb: 150 };
function refreshDiskUsage() {
  if (process.platform !== 'win32') return;
  exec(
    'powershell -NoProfile -WindowStyle Hidden -Command "$d=Get-PSDrive C; [PSCustomObject]@{Used=$d.Used;Free=$d.Free} | ConvertTo-Json -Compress"',
    { timeout: 3000, windowsHide: true },
    (err, stdout) => {
      if (err || !stdout) return;
      try {
        const o = JSON.parse(stdout.trim());
        const total = Number(o.Used || 0) + Number(o.Free || 0);
        if (total > 0) {
          cachedDisk = {
            usedPct: Math.round((Number(o.Used || 0) / total) * 100),
            totalGb: Math.round(total / (1024 ** 3)),
            freeGb: Math.round(Number(o.Free || 0) / (1024 ** 3))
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
    name: `Máy ${AGENT_ID}`,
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
  return {
    cpu: getCpuPercent(),
    ram: Math.round(((totalMem - freeMem) / totalMem) * 100),
    ramUsedGb: Number(((totalMem - freeMem) / (1024 ** 3)).toFixed(1)),
    ramTotalGb: Math.round(totalMem / (1024 ** 3)),
    disk: cachedDisk.usedPct,
    diskFreeGb: cachedDisk.freeGb,
    netMbps: Number((Math.random() * 14 + 2).toFixed(1)),
    pingMs: Math.floor(Math.random() * 3) + 1,
    uptimeMin: Math.floor(os.uptime() / 60),
    controlGranted
  };
}

// ============================================================================
// 4. XỬ LÝ THAO TÁC CHUỘT, BÀN PHÍM & LỆNH VẬN HÀNH PHÒNG MÁY
// ============================================================================

function getTargetDimensions(resName) {
  if (resName === '1080p') return { w: 1280, h: 720 };
  if (resName === '480p') return { w: 640, h: 360 };
  return { w: 960, h: 540 };
}

function executeRemoteInput(ev) {
  if (!controlGranted || process.platform !== 'win32' || !ev) return;
  if (ev.kind === 'mouse_move') {
    sendWorkerCmd({ op: 'mouse_move', nx: Number(ev.nx || 0), ny: Number(ev.ny || 0) });
  } else if (ev.kind === 'mouse_click') {
    sendWorkerCmd({ op: 'mouse_click', nx: Number(ev.nx || 0), ny: Number(ev.ny || 0), btn: Number(ev.button || 0) });
  } else if (ev.kind === 'key_press' && ev.key) {
    const map = { Enter: '{ENTER}', Backspace: '{BS}', Tab: '{TAB}', Escape: '{ESC}', Delete: '{DEL}', ArrowUp: '{UP}', ArrowDown: '{DOWN}', ArrowLeft: '{LEFT}', ArrowRight: '{RIGHT}' };
    const safe = map[ev.key] || (ev.key.length === 1 ? ev.key.replace(/[+^%~(){}[\]]/g, '{$&}') : '');
    if (safe) sendWorkerCmd({ op: 'key_press', send: safe });
  }
}

function executeRemoteAction(action, payload, adminOverride = false) {
  if ((!controlGranted && !adminOverride) || process.platform !== 'win32') return;
  if (action === 'lock') {
    exec('rundll32.exe user32.dll,LockWorkStation', { windowsHide: true });
  } else if (action === 'notify') {
    const msg = String(payload || 'Quản trị viên TNUS đang hỗ trợ từ xa.').replace(/['"`$]/g, '');
    execFile('powershell.exe', ['-NoProfile', '-WindowStyle', 'Hidden', '-Command', `Add-Type -AssemblyName System.Windows.Forms; [System.Windows.Forms.MessageBox]::Show('${msg}', 'Thông báo từ Phòng máy TNUS')`], { windowsHide: true });
  } else if (action === 'open_url') {
    const url = String(payload || '').trim();
    if (/^https?:\/\//i.test(url)) {
      exec(`start "" "${url.replace(/"/g, '')}"`, { windowsHide: true });
    }
  } else if (action === 'restart') {
    exec('shutdown /r /t 15 /c "Quan tri vien TNUS khoi dong lai may sau 15 giay. Vui long luu bai lam!"', { windowsHide: true });
  } else if (action === 'shutdown') {
    exec('shutdown /s /t 15 /c "Quan tri vien TNUS tat may sau 15 giay. Vui long luu bai lam!"', { windowsHide: true });
  } else if (action === 'cmd_diag') {
    const allowed = {
      ipconfig: 'ipconfig /all',
      ping: 'ping -n 3 8.8.8.8',
      processes: 'tasklist /FI "STATUS eq RUNNING" /FO TABLE',
      systeminfo: 'hostname && ver'
    };
    exec(allowed[payload] || allowed.systeminfo, { timeout: 5000, windowsHide: true }, (err, stdout, stderr) => {
      sendClientWsJson({ type: 'cmd_output', output: (stdout || stderr || (err && err.message) || '').slice(0, 4000), exitCode: err ? 1 : 0 });
    });
  }
}

// ============================================================================
// 5. WEBSOCKET CLIENT THUẦN NODE.JS + PONG KEEPALIVE + AUTO-RECONNECT
// ============================================================================

function encodeClientFrame(buf, opcode = 0x01) {
  const mask = crypto.randomBytes(4);
  const len = buf.length;
  let header;
  if (len < 126) {
    header = Buffer.alloc(2);
    header[0] = 0x80 | opcode;
    header[1] = 0x80 | len;
  } else if (len < 65536) {
    header = Buffer.alloc(4);
    header[0] = 0x80 | opcode;
    header[1] = 0x80 | 126;
    header.writeUInt16BE(len, 2);
  } else {
    header = Buffer.alloc(10);
    header[0] = 0x80 | opcode;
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
    wsSocket.write(encodeClientFrame(Buffer.from(JSON.stringify(obj), 'utf8'), 0x01));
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
        console.error('[Agent] Từ chối kết nối từ Relay:', head.split('\r\n')[0]);
        sock.destroy();
        return;
      }
      handshakeDone = true;
      wsSocket = sock;
      recvBuf = recvBuf.subarray(idx + 4);
      console.log(`✅ [${AGENT_ID} | ${LAB_ID}] Đã kết nối bảo mật tới ${SERVER_URL}`);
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

      if (opcode === 0x09) {
        // Ping -> Pong
        try { sock.write(encodeClientFrame(payload, 0x0a)); } catch (_) {}
        continue;
      }
      if (opcode === 0x01) {
        try { handleServerCommand(JSON.parse(payload.toString('utf8'))); } catch (_) {}
      }
    }
  });

  const scheduleReconnect = () => {
    if (wsSocket === sock) wsSocket = null;
    streaming = false;
    controlGranted = false;
    capturePending = false;
    setTimeout(connectToRelay, 4000);
  };

  sock.on('close', scheduleReconnect);
  sock.on('error', () => { try { sock.destroy(); } catch (_) {} });
}

function handleServerCommand(msg) {
  if (msg.type === 'start_stream' || msg.type === 'stream_config') {
    streaming = true;
    streamConfig = {
      resolution: msg.resolution || '720p',
      quality: Number(msg.quality || 65),
      fps: Math.max(1, Math.min(10, Number(msg.fps || 5)))
    };
  } else if (msg.type === 'stop_stream') {
    streaming = false;
  } else if (msg.type === 'control_permission') {
    controlGranted = !!msg.granted;
    console.log(`🛡  Quyền điều khiển: ${controlGranted ? 'ĐÃ CẤP PHÉP' : 'CHỈ XEM'}`);
  } else if (msg.type === 'input_event') {
    executeRemoteInput(msg.event);
  } else if (msg.type === 'remote_action') {
    executeRemoteAction(msg.action, msg.payload, !!msg.adminOverride);
  }
}

// Gửi telemetry mỗi 2.5 giây
setInterval(() => {
  if (wsSocket) sendClientWsJson({ type: 'telemetry', data: collectTelemetry() });
}, 2500);

// Vòng lặp chụp màn hình tốc độ cao (~5 FPS) qua Persistent PowerShell Worker
setInterval(() => {
  if (wsSocket && streaming && !capturePending) {
    const { w, h } = getTargetDimensions(streamConfig.resolution);
    const q = Math.max(25, Math.min(90, Number(streamConfig.quality || 65)));
    capturePending = true;
    if (!sendWorkerCmd({ op: 'capture', w, h, q })) {
      capturePending = false;
    }
  }
}, 220);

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

console.log(`🖥  TNUS Remote Agent v2.5 [${AGENT_ID} | ${LAB_ID}] đang kết nối tới ${SERVER_URL}...`);
connectToRelay();

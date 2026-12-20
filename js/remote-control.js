/**
 * TNUS REMOTE COMPUTER CONTROL SYSTEM — FRONTEND CONSOLE v2.0
 * Khoa Toán - Tin • Trường Đại học Khoa học (TNUS)
 *
 * Tính năng:
 *  - Quản lý tập trung máy tính (Phòng thực hành PM1–PM4, Phòng học, Phòng làm việc)
 *  - Tự động phát hiện máy tính trong mạng LAN (Relay ARP/UDP Discovery + LAN Sweep)
 *  - Thêm, sửa, xóa, phân nhóm máy tính & lưu trữ bền vững
 *  - Giám sát thời gian thực: Online/Offline, CPU %, RAM %, Ổ cứng %, Mạng (Mbps/ms)
 *  - Điều khiển máy tính từ xa đa phiên (Multi-session) & Quan sát đa màn hình (Multi-view Wall)
 *  - Phân quyền phiên: Chỉ xem (View-Only) ↔ Cấp quyền Chuột & Bàn phím (Full Control)
 *  - Tùy chỉnh độ phân giải (1080p/720p/480p), chất lượng hình ảnh (40%–85%), Toàn màn hình (Fullscreen)
 *  - Kết nối thực tế tới Remote Relay Server (LAN ws:// hoặc Internet wss://) + Chế độ Mô phỏng LAN tương tác
 */

(function () {
  'use strict';

  const STORAGE_KEY = 'tnus_remote_control_state_v2';

  const DEFAULT_EXTRA_MACHINES = [
    {
      id: 'GV-A1-201',
      name: 'Máy Giảng đường A1-201',
      area: 'Phòng học',
      room: 'A1-201',
      group: 'Phòng học thông minh',
      ip: '192.168.20.11',
      mac: '3C:7C:3F:A1:20:01',
      os: 'Windows 11 Pro 23H2',
      cpuModel: 'Intel Core i5-12400 (6C/12T)',
      ramSpec: '16GB DDR4',
      diskSpec: 'SSD 512GB NVMe',
      online: true,
      custom: true
    },
    {
      id: 'GV-A1-302',
      name: 'Máy Giảng đường A1-302',
      area: 'Phòng học',
      room: 'A1-302',
      group: 'Phòng học thông minh',
      ip: '192.168.20.12',
      mac: '3C:7C:3F:A1:30:02',
      os: 'Windows 11 Pro 23H2',
      cpuModel: 'Intel Core i5-12400 (6C/12T)',
      ramSpec: '16GB DDR4',
      diskSpec: 'SSD 512GB NVMe',
      online: true,
      custom: true
    },
    {
      id: 'VP-KHOA-01',
      name: 'Máy Trực Văn phòng Khoa Toán - Tin',
      area: 'Phòng làm việc',
      room: 'VP Khoa (A1-401)',
      group: 'Hành chính Khoa',
      ip: '192.168.30.10',
      mac: 'D8:BB:C1:40:01:10',
      os: 'Windows 11 Pro',
      cpuModel: 'Intel Core i7-13700',
      ramSpec: '16GB DDR5',
      diskSpec: 'SSD 512GB NVMe',
      online: true,
      custom: true
    },
    {
      id: 'BM-CNTT-01',
      name: 'Máy Bộ môn Khoa học Máy tính',
      area: 'Phòng làm việc',
      room: 'BM KHMT (A1-405)',
      group: 'Phòng Bộ môn',
      ip: '192.168.30.21',
      mac: 'D8:BB:C1:40:05:21',
      os: 'Windows 10 Pro',
      cpuModel: 'Intel Core i5-13400',
      ramSpec: '16GB DDR4',
      diskSpec: 'SSD 512GB NVMe',
      online: true,
      custom: true
    }
  ];

  const state = {
    initialized: false,
    relayUrl: 'ws://localhost:3090',
    relayToken: 'TNUS-REMOTE-2026-SECURE',
    relayConnected: false,
    ws: null,
    liveAgents: new Map(),      // id -> agent payload from relay
    machines: [],               // unified fleet list
    customMachines: [],         // persisted additions/overrides
    deletedIds: [],             // persisted deleted ids
    telemetry: new Map(),       // id -> { cpu, ram, disk, netMbps, pingMs, uptimeMin }
    sessions: new Map(),        // id -> { id, connectedAt, controlGranted, resolution, quality, fps, bandwidthKbps, liveFrameImg, cursor, terminalLines, openApp, locked }
    activeSessionId: null,
    consoleViewMode: 'single',  // 'single' | 'multiwall'
    listViewMode: 'grid',       // 'grid' | 'table'
    filters: {
      search: '',
      area: 'ALL',
      room: 'ALL',
      status: 'ALL'
    },
    auditLogs: [],
    telemetryTimer: null,
    renderFrameTimer: null
  };

  // ============================================================================
  // 1. LƯU TRỮ & ĐỒNG BỘ DANH SÁCH MÁY TÍNH
  // ============================================================================

  function loadPersisted() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed.relayUrl) state.relayUrl = parsed.relayUrl;
        if (parsed.relayToken) state.relayToken = parsed.relayToken;
        if (Array.isArray(parsed.customMachines)) state.customMachines = parsed.customMachines;
        if (Array.isArray(parsed.deletedIds)) state.deletedIds = parsed.deletedIds;
        if (Array.isArray(parsed.auditLogs)) state.auditLogs = parsed.auditLogs.slice(0, 80);
      } else {
        state.customMachines = JSON.parse(JSON.stringify(DEFAULT_EXTRA_MACHINES));
      }
    } catch (_) {
      state.customMachines = JSON.parse(JSON.stringify(DEFAULT_EXTRA_MACHINES));
    }
  }

  function savePersisted() {
    try {
      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({
          relayUrl: state.relayUrl,
          relayToken: state.relayToken,
          customMachines: state.customMachines,
          deletedIds: state.deletedIds,
          auditLogs: state.auditLogs.slice(0, 80)
        })
      );
    } catch (_) {}
  }

  function getActorName() {
    const u = window.appState?.currentUser;
    return u ? `${u.fullName || u.name || u.username} (${u.role || 'admin'})` : 'Quản trị viên (admin)';
  }

  function addAudit(action, target, detail = '') {
    const entry = {
      id: 'RM-' + Date.now().toString(36).toUpperCase(),
      time: new Date().toLocaleTimeString('vi-VN', { hour12: false }) + ' ' + new Date().toLocaleDateString('vi-VN'),
      actor: getActorName(),
      action,
      target,
      detail
    };
    state.auditLogs.unshift(entry);
    if (state.auditLogs.length > 80) state.auditLogs.length = 80;
    savePersisted();

    // Ghi đồng bộ vào Nhật ký hoạt động tổng của hệ thống nếu có
    if (typeof window.logActivity === 'function') {
      try {
        window.logActivity('remote_control', `[Remote] ${action} — ${target}${detail ? ': ' + detail : ''}`);
      } catch (_) {}
    }
    renderAuditPanel();
  }

  function rebuildMachinesList() {
    const map = new Map();
    const deletedSet = new Set(state.deletedIds);

    // 1. Nạp 104 máy phòng thực hành chính thức từ hệ thống
    const labComputers = (window.appState && Array.isArray(window.appState.computers) && window.appState.computers.length)
      ? window.appState.computers
      : (typeof INITIAL_COMPUTERS !== 'undefined' ? INITIAL_COMPUTERS : []);

    labComputers.forEach((c, idx) => {
      if (!c || !c.id || deletedSet.has(c.id)) return;
      const roomNum = Number(String(c.labId || 'PM1').replace(/\D/g, '')) || 1;
      const hostNum = Number(c.num || idx + 1);
      const isBroken = /hỏng|ngừng|offline/i.test(String(c.status || ''));
      map.set(c.id, {
        id: c.id,
        name: c.name || `Máy ${c.id}`,
        area: 'Phòng thực hành',
        room: c.labId || 'PM1',
        group: `${c.labId || 'PM1'} • Tầng 5 Nhà A1`,
        ip: c.ip || `192.168.${10 + roomNum}.${10 + hostNum}`,
        mac: c.mac || `00:1A:2B:0${roomNum}:${String(hostNum).padStart(2, '0')}:A1`,
        os: c.os || (c.labId === 'PM2' ? 'Windows 11 Pro' : 'Windows 10 Pro'),
        cpuModel: c.cpu || (c.labId === 'PM1' ? 'Intel Core i5-14400' : 'Intel Core i5-10505'),
        ramSpec: c.ram || (c.labId === 'PM1' ? '16GB DDR4' : '8GB DDR4'),
        diskSpec: c.storage || 'SSD 256GB NVMe',
        online: !isBroken,
        liveAgent: false,
        custom: false
      });
    });

    // 2. Hợp nhất máy tùy chỉnh (Phòng học, Phòng làm việc, máy đã chỉnh sửa)
    state.customMachines.forEach((cm) => {
      if (!cm || !cm.id || deletedSet.has(cm.id)) return;
      const existing = map.get(cm.id) || {};
      map.set(cm.id, Object.assign({}, existing, cm));
    });

    // 3. Hợp nhất Live Agents đang kết nối thực tế từ Remote Relay Server
    for (const [agentId, ag] of state.liveAgents) {
      const existing = map.get(agentId) || {};
      map.set(agentId, {
        id: agentId,
        name: existing.name || ag.name || agentId,
        area: existing.area || ag.group || 'Phòng thực hành',
        room: existing.room || ag.labId || 'LAN',
        group: existing.group || ag.group || 'Agent Thực (Live)',
        ip: ag.ip || existing.ip || '127.0.0.1',
        mac: ag.mac || existing.mac || '-',
        os: ag.os || existing.os || 'Windows',
        cpuModel: ag.cpuModel || existing.cpuModel || 'Live CPU',
        ramSpec: ag.ramTotalGb ? `${ag.ramTotalGb}GB RAM` : (existing.ramSpec || '16GB'),
        diskSpec: ag.diskTotalGb ? `SSD ${ag.diskTotalGb}GB` : (existing.diskSpec || 'SSD 256GB'),
        online: true,
        liveAgent: true,
        custom: existing.custom || false
      });
      if (ag.telemetry) {
        state.telemetry.set(agentId, Object.assign({ cpu: 15, ram: 40, disk: 45, netMbps: 5.2, pingMs: 2, uptimeMin: 60 }, ag.telemetry));
      }
    }

    state.machines = Array.from(map.values());

    // Khởi tạo telemetry ban đầu cho các máy chưa có
    state.machines.forEach((m) => {
      if (!state.telemetry.has(m.id)) {
        const seed = m.id.split('').reduce((acc, ch) => acc + ch.charCodeAt(0), 0);
        state.telemetry.set(m.id, {
          cpu: m.online ? (14 + (seed * 7) % 48) : 0,
          ram: m.online ? (28 + (seed * 11) % 42) : 0,
          disk: 32 + (seed * 5) % 44,
          netMbps: m.online ? Number(((seed % 25) + 1.4).toFixed(1)) : 0,
          pingMs: m.online ? (1 + (seed % 5)) : 0,
          uptimeMin: m.online ? (45 + (seed * 13) % 380) : 0
        });
      }
    });
  }

  // ============================================================================
  // 2. KẾT NỐI WEBSOCKET TỚI REMOTE RELAY SERVER (LAN / INTERNET)
  // ============================================================================

  function connectRelay(silent = false) {
    disconnectRelay(true);
    const urlStr = `${state.relayUrl.replace(/\/$/, '')}/?role=console&token=${encodeURIComponent(state.relayToken)}&user=${encodeURIComponent(getActorName())}`;
    try {
      const ws = new WebSocket(urlStr);
      state.ws = ws;

      ws.onopen = () => {
        state.relayConnected = true;
        updateRelayBadgeUI();
        if (!silent) showToast('Đã kết nối bảo mật tới Remote Relay Server!', 'success');
      };

      ws.onmessage = (ev) => {
        try {
          const msg = JSON.parse(ev.data);
          handleRelayMessage(msg);
        } catch (_) {}
      };

      ws.onclose = () => {
        const wasConnected = state.relayConnected;
        state.relayConnected = false;
        state.liveAgents.clear();
        rebuildMachinesList();
        updateRelayBadgeUI();
        if (wasConnected && !silent) {
          showToast('Đã ngắt kết nối Relay Server — Chuyển sang chế độ Mô phỏng LAN.', 'info');
        }
      };

      ws.onerror = () => {
        state.relayConnected = false;
        updateRelayBadgeUI();
      };
    } catch (_) {
      state.relayConnected = false;
      updateRelayBadgeUI();
    }
  }

  function disconnectRelay(silent = false) {
    if (state.ws) {
      try { state.ws.close(); } catch (_) {}
      state.ws = null;
    }
    state.relayConnected = false;
    state.liveAgents.clear();
    if (!silent) {
      updateRelayBadgeUI();
      rebuildMachinesList();
      renderFleet();
    }
  }

  function sendRelay(obj) {
    if (state.ws && state.ws.readyState === WebSocket.OPEN) {
      state.ws.send(JSON.stringify(obj));
      return true;
    }
    return false;
  }

  function handleRelayMessage(msg) {
    if (msg.type === 'welcome' || msg.type === 'agents_list') {
      state.liveAgents.clear();
      (msg.agents || []).forEach((a) => state.liveAgents.set(a.id, a));
      rebuildMachinesList();
      renderRoomQuickTabs();
      renderKPIs();
      renderFleet();
    } else if (msg.type === 'agent_telemetry' && msg.agentId) {
      state.telemetry.set(msg.agentId, Object.assign(state.telemetry.get(msg.agentId) || {}, msg.telemetry || {}));
      updateMachineTelemetryDom(msg.agentId);
    } else if (msg.type === 'screen_frame' && msg.agentId && msg.frame) {
      const sess = state.sessions.get(msg.agentId);
      if (sess) {
        const img = new Image();
        img.onload = () => {
          sess.liveFrameImg = img;
          sess.lastFrameAt = Date.now();
          sess.bandwidthKbps = Math.round((msg.frame.length * 0.75) / 1024);
          if (state.activeSessionId === msg.agentId && state.consoleViewMode === 'single') {
            drawSingleSessionCanvas();
          }
        };
        img.src = msg.frame;
      }
    } else if (msg.type === 'cmd_output' && msg.agentId) {
      const sess = state.sessions.get(msg.agentId);
      if (sess) {
        String(msg.output || '').split(/\r?\n/).slice(0, 14).forEach((l) => sess.terminalLines.push(l));
        if (sess.terminalLines.length > 40) sess.terminalLines = sess.terminalLines.slice(-40);
        if (state.activeSessionId === msg.agentId) drawSingleSessionCanvas();
      }
    } else if (msg.type === 'room_action_ack') {
      showToast(`Đã gửi lệnh "${msg.action}" tới ${msg.room} (${msg.delivered} máy nhận thực tế)!`, 'success');
    } else if (msg.type === 'action_result' && msg.action === 'wol') {
      showToast(msg.ok ? `Đã phát gói Wake-on-LAN tới ${msg.target}` : `Lỗi WOL ${msg.target}`, msg.ok ? 'success' : 'warning');
    } else if (msg.type === 'error' && msg.message) {
      showToast(msg.message, 'warning');
    }
  }

  // ============================================================================
  // 3. VÒNG LẶP GIÁM SÁT TÀI NGUYÊN & RENDER MÀN HÌNH THỜI GIAN THỰC
  // ============================================================================

  function startBackgroundLoops() {
    if (state.telemetryTimer) clearInterval(state.telemetryTimer);
    state.telemetryTimer = setInterval(() => {
      if (window.appState?.currentTab !== 'remote') return;
      state.machines.forEach((m) => {
        if (m.liveAgent) return; // Agent thực tự cập nhật qua WS
        const t = state.telemetry.get(m.id);
        if (!t) return;
        if (!m.online) {
          t.cpu = 0; t.ram = 0; t.netMbps = 0; t.pingMs = 0;
          return;
        }
        const jitter = (v, min, max, step) => Math.max(min, Math.min(max, Math.round(v + (Math.random() - 0.5) * step)));
        t.cpu = jitter(t.cpu, 6, 94, 10);
        t.ram = jitter(t.ram, 22, 92, 6);
        t.netMbps = Number(Math.max(0.4, Math.min(98, t.netMbps + (Math.random() - 0.5) * 4)).toFixed(1));
        t.pingMs = Math.max(1, Math.min(18, Math.round(t.pingMs + (Math.random() - 0.5) * 2)));
        t.uptimeMin += 0.04;
      });
      renderKPIs();
      state.machines.forEach((m) => updateMachineTelemetryDom(m.id));
    }, 2500);

    if (state.renderFrameTimer) clearInterval(state.renderFrameTimer);
    state.renderFrameTimer = setInterval(() => {
      if (window.appState?.currentTab !== 'remote') return;
      if (state.sessions.size === 0) return;
      if (state.consoleViewMode === 'single') {
        drawSingleSessionCanvas();
      } else {
        drawMultiWallCanvases();
      }
    }, 450);
  }

  // ============================================================================
  // 4. RENDER GIAO DIỆN CHÍNH (MODERN ACADEMIC ENTERPRISE UI)
  // ============================================================================

  function esc(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function showToast(title, icon = 'success') {
    if (typeof Swal !== 'undefined') {
      Swal.fire({
        toast: true,
        position: 'top-end',
        icon,
        title,
        showConfirmButton: false,
        timer: 2600,
        timerProgressBar: true
      });
    }
  }

  function renderMainLayout() {
    const root = document.getElementById('remote-control-root');
    if (!root) return;

    root.innerHTML = `
      <!-- HERO HEADER & RELAY STATUS -->
      <div class="bg-gradient-to-r from-[#0B223C] via-[#12345A] to-[#1565C0] rounded-2xl p-5 sm:p-6 text-white shadow-lg border border-white/10">
        <div class="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div class="space-y-1.5">
            <div class="flex flex-wrap items-center gap-2">
              <span class="px-2.5 py-0.5 rounded-full text-[10px] font-extrabold uppercase tracking-wider bg-emerald-400/20 text-emerald-200 border border-emerald-300/30">
                <i class="fa-solid fa-shield-halved mr-1"></i> Zero-Trust Remote Control
              </span>
              <span id="rc-relay-badge" class="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-sky-400/20 text-sky-100 border border-sky-300/30">
                <i class="fa-solid fa-circle text-[7px] mr-1 text-sky-300"></i> Chế độ Mô phỏng LAN Tương tác
              </span>
            </div>
            <h2 class="text-xl sm:text-2xl font-extrabold tracking-tight">Trung tâm Điều khiển & Giám sát Máy tính Từ xa</h2>
            <p class="text-xs sm:text-sm text-sky-100/90 max-w-3xl">
              Quản lý tập trung máy tính Phòng thực hành (PM1–PM4), Phòng học và Phòng làm việc qua mạng LAN / Internet — hỗ trợ quan sát màn hình thời gian thực, điều khiển chuột & bàn phím có cấp quyền, đa phiên và hỗ trợ kỹ thuật từ xa.
            </p>
          </div>
          <div class="flex flex-wrap items-center gap-2 shrink-0">
            <button onclick="window.remoteControlManager.openLanDiscoveryModal()" class="px-3.5 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-600 text-white text-xs font-bold shadow-md transition flex items-center gap-2 cursor-pointer">
              <i class="fa-solid fa-satellite-dish"></i> Quét máy LAN
            </button>
            <button onclick="window.remoteControlManager.openComputerFormModal()" class="px-3.5 py-2 rounded-xl bg-white/15 hover:bg-white/25 text-white border border-white/20 text-xs font-bold transition flex items-center gap-2 cursor-pointer">
              <i class="fa-solid fa-plus"></i> Thêm máy tính
            </button>
            <button onclick="window.remoteControlManager.openRelayConfigModal()" class="px-3.5 py-2 rounded-xl bg-white text-[#12345A] hover:bg-sky-50 text-xs font-extrabold shadow-sm transition flex items-center gap-2 cursor-pointer">
              <i class="fa-solid fa-plug-circle-bolt text-[#1976D2]"></i> Kết nối LAN / Internet
            </button>
          </div>
        </div>
      </div>

      <!-- KPI STRIP -->
      <div id="rc-kpi-strip" class="grid grid-cols-2 lg:grid-cols-5 gap-3"></div>

      <!-- THANH CHỌN NHANH 4 PHÒNG MÁY (104 MÁY) & ĐIỀU KHIỂN HÀNG LOẠT CẢ PHÒNG -->
      <div class="bg-white rounded-2xl border border-slate-200/90 p-3.5 shadow-2xs space-y-3">
        <div id="rc-room-tabs" class="flex flex-wrap items-center gap-1.5"></div>
        <div class="pt-2.5 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div class="flex items-center gap-2 text-slate-600">
            <span class="px-2 py-0.5 rounded-lg bg-blue-50 text-[#1976D2] font-extrabold text-[11px]" id="rc-batch-scope-label">Phạm vi: Toàn bộ 4 phòng</span>
            <span class="text-[11px] text-slate-400 hidden sm:inline">Thao tác đồng loạt cho tất cả máy thuộc phòng đang chọn</span>
          </div>
          <div class="flex flex-wrap items-center gap-1.5">
            <button onclick="window.remoteControlManager.runRoomBatchAction('wol')" class="px-2.5 py-1.5 rounded-xl bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 text-[11px] font-bold transition cursor-pointer" title="Gửi Magic Packet bật máy hàng loạt (Wake-on-LAN)">
              <i class="fa-solid fa-bolt mr-1"></i>Bật máy (WOL)
            </button>
            <button onclick="window.remoteControlManager.runRoomBatchAction('open_url')" class="px-2.5 py-1.5 rounded-xl bg-sky-50 hover:bg-sky-100 text-sky-800 border border-sky-200 text-[11px] font-bold transition cursor-pointer" title="Đẩy đường dẫn thi trực tuyến / bài giảng mở đồng loạt trên cả phòng">
              <i class="fa-solid fa-globe mr-1"></i>Mở link thi cả phòng
            </button>
            <button onclick="window.remoteControlManager.runRoomBatchAction('notify')" class="px-2.5 py-1.5 rounded-xl bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 text-[11px] font-bold transition cursor-pointer" title="Gửi thông báo nổi tới toàn bộ màn hình trong phòng">
              <i class="fa-solid fa-bullhorn mr-1"></i>Thông báo
            </button>
            <button onclick="window.remoteControlManager.runRoomBatchAction('lock')" class="px-2.5 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-200 text-[11px] font-bold transition cursor-pointer" title="Khóa màn hình toàn bộ phòng máy">
              <i class="fa-solid fa-lock mr-1"></i>Khóa cả phòng
            </button>
            <button onclick="window.remoteControlManager.runRoomBatchAction('restart')" class="px-2.5 py-1.5 rounded-xl bg-orange-50 hover:bg-orange-100 text-orange-700 border border-orange-200 text-[11px] font-bold transition cursor-pointer" title="Khởi động lại toàn bộ phòng máy (đếm ngược 15 giây)">
              <i class="fa-solid fa-rotate-right mr-1"></i>Khởi động lại
            </button>
            <button onclick="window.remoteControlManager.runRoomBatchAction('shutdown')" class="px-2.5 py-1.5 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-[11px] font-bold transition cursor-pointer" title="Tắt toàn bộ máy tính cuối buổi thực hành">
              <i class="fa-solid fa-power-off mr-1"></i>Tắt máy
            </button>
          </div>
        </div>
      </div>

      <!-- REMOTE DESKTOP MULTI-SESSION CONSOLE (HIỂN THỊ KHI CÓ PHIÊN ĐANG MỞ) -->
      <div id="rc-console-wrapper" class="hidden bg-slate-950 rounded-2xl border border-slate-800 shadow-2xl overflow-hidden text-white">
        <!-- Multi-Session Tab Bar -->
        <div class="bg-slate-900 border-b border-slate-800 px-3 py-2 flex flex-wrap items-center justify-between gap-2">
          <div id="rc-session-tabs" class="flex items-center gap-1.5 overflow-x-auto py-0.5"></div>
          <div class="flex items-center gap-1.5 shrink-0">
            <button id="rc-btn-multiwall" onclick="window.remoteControlManager.toggleConsoleViewMode()" class="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-[11px] font-bold text-sky-300 border border-slate-700 transition cursor-pointer" title="Chuyển chế độ 1 màn hình / Quan sát đa màn hình">
              <i class="fa-solid fa-table-cells-large mr-1"></i> Đa màn hình
            </button>
            <button onclick="window.remoteControlManager.disconnectAllSessions()" class="px-2.5 py-1.5 rounded-lg bg-rose-500/20 hover:bg-rose-600 text-rose-300 hover:text-white text-[11px] font-bold border border-rose-500/30 transition cursor-pointer">
              <i class="fa-solid fa-power-off mr-1"></i> Ngắt tất cả
            </button>
          </div>
        </div>

        <!-- Single Session Control Toolbar -->
        <div id="rc-single-toolbar" class="bg-slate-900/90 border-b border-slate-800 px-3.5 py-2 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div class="flex flex-wrap items-center gap-2">
            <button id="rc-btn-control-toggle" onclick="window.remoteControlManager.toggleControlPermission()" class="px-3 py-1.5 rounded-lg font-bold text-xs transition flex items-center gap-1.5 cursor-pointer">
              <i class="fa-solid fa-eye"></i> Chỉ xem (View-Only)
            </button>
            <select id="rc-select-resolution" onchange="window.remoteControlManager.updateStreamSettings()" class="bg-slate-800 border border-slate-700 rounded-lg px-2 py-1.5 text-[11px] font-semibold text-slate-200 focus:outline-none">
              <option value="1080p">1920×1080 (FHD)</option>
              <option value="720p" selected>1280×720 (HD)</option>
              <option value="480p">854×480 (Tiết kiệm)</option>
            </select>
            <select id="rc-select-quality" onchange="window.remoteControlManager.updateStreamSettings()" class="bg-slate-800 border border-slate-700 rounded-lg px-2 py-1.5 text-[11px] font-semibold text-slate-200 focus:outline-none">
              <option value="85">Chất lượng Cao (85%)</option>
              <option value="65" selected>Cân bằng (65%)</option>
              <option value="40">Băng thông thấp (40%)</option>
            </select>
            <span id="rc-stream-metrics" class="hidden sm:inline-flex items-center gap-2 px-2.5 py-1 rounded-lg bg-slate-800/80 text-[11px] font-mono text-emerald-300 border border-slate-700/80">
              <span>1280×720</span> • <span>2 ms</span> • <span>65%</span>
            </span>
          </div>

          <div class="flex flex-wrap items-center gap-1.5">
            <button onclick="window.remoteControlManager.sendQuickAction('ctrl_alt_del')" class="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-[11px] font-semibold border border-slate-700 cursor-pointer" title="Gửi tổ hợp Ctrl+Alt+Del">Ctrl+Alt+Del</button>
            <button onclick="window.remoteControlManager.sendQuickAction('lock')" class="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-amber-600 text-[11px] font-semibold border border-slate-700 cursor-pointer" title="Khóa màn hình máy trạm (Win+L)"><i class="fa-solid fa-lock"></i></button>
            <button onclick="window.remoteControlManager.sendQuickAction('notify')" class="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-sky-600 text-[11px] font-semibold border border-slate-700 cursor-pointer" title="Gửi thông báo hỗ trợ tới màn hình máy trạm"><i class="fa-solid fa-message"></i></button>
            <button onclick="window.remoteControlManager.sendQuickAction('diag')" class="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-indigo-600 text-[11px] font-semibold border border-slate-700 cursor-pointer" title="Chẩn đoán mạng & tiến trình từ xa (Remote CMD)"><i class="fa-solid fa-terminal"></i> Hỗ trợ KT</button>
            <button onclick="window.remoteControlManager.captureScreenshot()" class="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-emerald-600 text-[11px] font-semibold border border-slate-700 cursor-pointer" title="Chụp ảnh màn hình (PNG)"><i class="fa-solid fa-camera"></i></button>
            <button onclick="window.remoteControlManager.toggleFullscreen()" class="px-2.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-[11px] font-bold cursor-pointer" title="Chế độ toàn màn hình"><i class="fa-solid fa-expand"></i> Toàn màn hình</button>
            <button onclick="window.remoteControlManager.disconnectActiveSession()" class="px-2.5 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-[11px] font-bold cursor-pointer" title="Ngắt kết nối phiên này"><i class="fa-solid fa-xmark"></i></button>
          </div>
        </div>

        <!-- Viewport Area: Single Interactive Screen OR Multi-View Wall -->
        <div id="rc-viewport-container" class="relative bg-black flex items-center justify-center min-h-[420px] sm:min-h-[500px]">
          <div id="rc-single-view" class="w-full flex flex-col items-center justify-center p-2">
            <canvas id="rc-remote-canvas" width="960" height="540" tabindex="0" class="w-full max-w-[1040px] aspect-video rounded-lg border border-slate-700 shadow-2xl cursor-crosshair outline-none bg-slate-950"></canvas>
            <div class="mt-2 flex flex-wrap items-center justify-between w-full max-w-[1040px] text-[11px] text-slate-400 px-1 gap-2">
              <span id="rc-input-hint"><i class="fa-solid fa-circle-info text-sky-400 mr-1"></i> Đang ở chế độ <strong>Chỉ xem</strong>. Bật <strong>Cấp quyền Điều khiển</strong> để thao tác chuột & bàn phím trực tiếp.</span>
              <span id="rc-session-hw-summary" class="font-mono text-slate-300"></span>
            </div>
          </div>
          <div id="rc-multiwall-view" class="hidden w-full p-3 grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3"></div>
        </div>
      </div>

      <!-- FILTER BAR & FLEET CONTROLS -->
      <div class="bg-white rounded-2xl border border-slate-200/90 p-4 shadow-2xs space-y-3">
        <div class="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div class="flex flex-wrap items-center gap-2 flex-1">
            <div class="relative flex-1 min-w-[200px] max-w-xs">
              <i class="fa-solid fa-magnifying-glass text-slate-400 text-xs absolute left-3 top-1/2 -translate-y-1/2"></i>
              <input id="rc-filter-search" type="text" oninput="window.remoteControlManager.setFilter('search', this.value)" placeholder="Tìm mã máy, IP, OS, nhóm..." class="w-full pl-8 pr-3 py-2 rounded-xl border border-slate-200 text-xs focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500">
            </div>
            <select id="rc-filter-area" onchange="window.remoteControlManager.setFilter('area', this.value)" class="px-3 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 bg-white">
              <option value="ALL">Tất cả khu vực</option>
              <option value="Phòng thực hành">Phòng thực hành (PM1–PM4)</option>
              <option value="Phòng học">Phòng học / Giảng đường</option>
              <option value="Phòng làm việc">Phòng làm việc / Bộ môn</option>
            </select>
            <select id="rc-filter-room" onchange="window.remoteControlManager.setFilter('room', this.value)" class="px-3 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 bg-white">
              <option value="ALL">Tất cả phòng / nhóm</option>
            </select>
            <select id="rc-filter-status" onchange="window.remoteControlManager.setFilter('status', this.value)" class="px-3 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 bg-white">
              <option value="ALL">Tất cả trạng thái</option>
              <option value="online">Đang Online</option>
              <option value="offline">Offline</option>
              <option value="connected">Đang mở phiên điều khiển</option>
              <option value="highload">Cảnh báo CPU/RAM cao (&gt;75%)</option>
            </select>
          </div>
          <div class="flex items-center gap-1.5 shrink-0">
            <button onclick="window.remoteControlManager.openQuickMultiConnect()" class="px-3 py-2 rounded-xl bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 text-xs font-bold transition cursor-pointer" title="Mở đồng thời 4 màn hình để giám sát song song">
              <i class="fa-solid fa-layer-group mr-1"></i> Mở Đa phiên (4 máy)
            </button>
            <div class="inline-flex rounded-xl border border-slate-200 overflow-hidden bg-slate-50 p-0.5">
              <button id="rc-view-grid-btn" onclick="window.remoteControlManager.setListViewMode('grid')" class="px-2.5 py-1.5 rounded-lg text-xs font-bold bg-white text-[#1976D2] shadow-2xs cursor-pointer"><i class="fa-solid fa-grip"></i></button>
              <button id="rc-view-table-btn" onclick="window.remoteControlManager.setListViewMode('table')" class="px-2.5 py-1.5 rounded-lg text-xs font-bold text-slate-500 hover:text-slate-800 cursor-pointer"><i class="fa-solid fa-list"></i></button>
            </div>
          </div>
        </div>

        <!-- FLEET CONTAINER -->
        <div id="rc-fleet-container"></div>
      </div>

      <!-- SECURITY AUDIT LOG PANEL -->
      <div class="bg-white rounded-2xl border border-slate-200/90 p-4 shadow-2xs">
        <div class="flex items-center justify-between mb-3">
          <div class="flex items-center gap-2">
            <span class="w-8 h-8 rounded-xl bg-slate-900 text-emerald-400 flex items-center justify-center text-xs"><i class="fa-solid fa-shield-cat"></i></span>
            <div>
              <h3 class="text-sm font-extrabold text-slate-800">Nhật ký Bảo mật & Phiên Điều khiển Từ xa (Audit Log)</h3>
              <p class="text-[11px] text-slate-500">Ghi nhận mọi kết nối, cấp quyền chuột/bàn phím, quét mạng LAN và lệnh hỗ trợ kỹ thuật</p>
            </div>
          </div>
          <span class="text-[11px] font-mono text-slate-500" id="rc-audit-count">0 sự kiện</span>
        </div>
        <div id="rc-audit-list" class="max-h-48 overflow-y-auto divide-y divide-slate-100 text-xs"></div>
      </div>
    `;

    bindCanvasEvents();
    populateRoomFilterOptions();
    renderRoomQuickTabs();
    updateRelayBadgeUI();
    renderKPIs();
    renderFleet();
    renderConsoleUI();
    renderAuditPanel();
  }

  function updateRelayBadgeUI() {
    const el = document.getElementById('rc-relay-badge');
    if (!el) return;
    if (state.relayConnected) {
      el.className = 'px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/25 text-emerald-200 border border-emerald-400/40';
      el.innerHTML = `<i class="fa-solid fa-circle text-[7px] mr-1 text-emerald-400 animate-pulse"></i> Relay Live (${esc(state.relayUrl)}) • ${state.liveAgents.size} Agent thực`;
    } else {
      el.className = 'px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-sky-400/20 text-sky-100 border border-sky-300/30';
      el.innerHTML = `<i class="fa-solid fa-circle text-[7px] mr-1 text-sky-300"></i> Chế độ Mô phỏng LAN Tương tác (Sẵn sàng nối Relay)`;
    }
  }

  function renderRoomQuickTabs() {
    const el = document.getElementById('rc-room-tabs');
    const lbl = document.getElementById('rc-batch-scope-label');
    if (!el) return;

    const tabs = [
      { id: 'ALL', label: 'Tất cả máy', sub: '' },
      { id: 'PM1', label: 'PM1 (A1-503)', sub: '30 máy' },
      { id: 'PM2', label: 'PM2 (A1-504)', sub: '26 máy' },
      { id: 'PM3', label: 'PM3 (A1-505)', sub: '24 máy' },
      { id: 'PM4', label: 'PM4 (A1-506)', sub: '24 máy' }
    ];

    const activeRoom = state.filters.room || 'ALL';
    el.innerHTML = tabs.map((tb) => {
      const list = tb.id === 'ALL' ? state.machines : state.machines.filter((m) => m.room === tb.id);
      const onlineCnt = list.filter((m) => m.online).length;
      const liveCnt = list.filter((m) => m.liveAgent).length;
      const isAct = activeRoom === tb.id;
      return `
        <button onclick="window.remoteControlManager.selectRoomTab('${tb.id}')" class="px-3 py-2 rounded-xl text-xs font-bold transition flex items-center gap-2 cursor-pointer border ${isAct ? 'bg-[#12345A] text-white border-[#12345A] shadow-sm' : 'bg-slate-50 hover:bg-slate-100 text-slate-700 border-slate-200'}">
          <span>${tb.label}</span>
          <span class="px-1.5 py-0.5 rounded-md text-[10px] font-mono ${isAct ? 'bg-white/20 text-white' : 'bg-white text-slate-600 border border-slate-200'}">${onlineCnt}/${list.length}</span>
          ${liveCnt > 0 ? `<span class="px-1.5 py-0.5 rounded-md text-[9.5px] font-extrabold bg-emerald-500 text-white">${liveCnt} LIVE</span>` : ''}
        </button>
      `;
    }).join('');

    if (lbl) {
      const scopeMachines = activeRoom === 'ALL' ? state.machines : state.machines.filter((m) => m.room === activeRoom);
      lbl.textContent = activeRoom === 'ALL'
        ? `Phạm vi: Toàn bộ hệ thống (${scopeMachines.length} máy)`
        : `Phạm vi: Phòng ${activeRoom} (${scopeMachines.length} máy)`;
    }
  }

  async function runRoomBatchAction(action) {
    if (typeof Swal === 'undefined') return;
    const room = state.filters.room || 'ALL';
    const targets = room === 'ALL' ? state.machines : state.machines.filter((m) => m.room === room);
    const scopeName = room === 'ALL' ? `toàn bộ ${targets.length} máy` : `phòng ${room} (${targets.length} máy)`;

    let payload = '';
    if (action === 'open_url') {
      const { value: url } = await Swal.fire({
        title: `Mở đường dẫn đồng loạt cho ${scopeName}`,
        input: 'url',
        inputPlaceholder: 'https://thi.tnus.edu.vn hoặc link bài giảng...',
        inputValue: 'https://phutnvn.github.io/tnus-computer-lab/',
        showCancelButton: true,
        confirmButtonText: 'Mở ngay trên cả phòng',
        cancelButtonText: 'Hủy',
        confirmButtonColor: '#1976D2'
      });
      if (!url) return;
      payload = url;
    } else if (action === 'notify') {
      const { value: msg } = await Swal.fire({
        title: `Gửi thông báo tới ${scopeName}`,
        input: 'text',
        inputValue: 'Các em sinh viên chuẩn bị nộp bài và kiểm tra lại kết nối mạng!',
        showCancelButton: true,
        confirmButtonText: 'Phát thông báo',
        cancelButtonText: 'Hủy',
        confirmButtonColor: '#1976D2'
      });
      if (!msg) return;
      payload = msg;
    } else if (action === 'restart' || action === 'shutdown' || action === 'lock' || action === 'wol') {
      const labels = {
        wol: 'Bật nguồn hàng loạt (Wake-on-LAN)',
        lock: 'Khóa màn hình toàn bộ',
        restart: 'Khởi động lại (đếm ngược 15 giây)',
        shutdown: 'Tắt nguồn toàn bộ (đếm ngược 15 giây)'
      };
      const confirm = await Swal.fire({
        icon: action === 'shutdown' || action === 'restart' ? 'warning' : 'question',
        title: `${labels[action]}`,
        text: `Xác nhận thực thi lệnh cho ${scopeName}?`,
        showCancelButton: true,
        confirmButtonText: 'Thực thi ngay',
        cancelButtonText: 'Hủy',
        confirmButtonColor: action === 'shutdown' ? '#e11d48' : '#1976D2'
      });
      if (!confirm.isConfirmed) return;
    }

    const macs = targets.map((m) => m.mac).filter(Boolean);
    const sentViaRelay = sendRelay({ type: 'room_action', room, action, payload, macs });

    // Cập nhật trạng thái mô phỏng ngay cho các phiên đang mở trong phòng
    targets.forEach((m) => {
      const sess = state.sessions.get(m.id);
      if (sess) {
        if (action === 'lock') sess.locked = true;
        else if (action === 'open_url') sess.terminalLines.push(`[Room Broadcast] Mở trình duyệt: ${payload}`);
        else if (action === 'notify') sess.terminalLines.push(`[Thông báo cả phòng]: "${payload}"`);
        else if (action === 'restart') sess.terminalLines.push('[Room Broadcast] Lệnh khởi động lại sau 15 giây...');
        else if (action === 'shutdown') sess.terminalLines.push('[Room Broadcast] Lệnh tắt máy sau 15 giây...');
      }
    });
    if (state.sessions.size > 0) drawSingleSessionCanvas();

    addAudit(`ROOM_${action.toUpperCase()}`, room === 'ALL' ? 'ALL (4 Phòng)' : room, payload || `${targets.length} máy (${sentViaRelay ? 'Relay Live' : 'Mô phỏng'})`);
    if (!sentViaRelay) {
      showToast(`Đã phát lệnh "${action}" tới ${scopeName} (Chế độ Mô phỏng — Bật Relay Server để thực thi trên máy thật)`, 'info');
    }
  }

  function downloadAgentConfigJson() {
    const cfg = {
      serverUrl: state.relayUrl,
      agentKey: 'TNUS-AGENT-2026-KEY',
      agentId: 'AUTO',
      labId: 'AUTO',
      group: 'Phòng thực hành'
    };
    const blob = new Blob([JSON.stringify(cfg, null, 2)], { type: 'application/json;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'agent-config.json';
    a.click();
    showToast('Đã tải tệp agent-config.json (chép vào thư mục remote-agent để cài 104 máy)!', 'success');
  }

  function populateRoomFilterOptions() {
    const sel = document.getElementById('rc-filter-room');
    if (!sel) return;
    const rooms = Array.from(new Set(state.machines.map((m) => m.room).filter(Boolean))).sort();
    const cur = state.filters.room;
    sel.innerHTML = `<option value="ALL">Tất cả phòng / nhóm (${rooms.length})</option>` +
      rooms.map((r) => `<option value="${esc(r)}" ${cur === r ? 'selected' : ''}>${esc(r)}</option>`).join('');
  }

  function renderKPIs() {
    const el = document.getElementById('rc-kpi-strip');
    if (!el) return;
    const total = state.machines.length;
    const online = state.machines.filter((m) => m.online).length;
    const offline = total - online;
    const activeSessions = state.sessions.size;
    let highLoad = 0;
    let avgCpu = 0;
    state.machines.forEach((m) => {
      const t = state.telemetry.get(m.id);
      if (m.online && t) {
        avgCpu += t.cpu;
        if (t.cpu > 75 || t.ram > 80) highLoad++;
      }
    });
    avgCpu = online ? Math.round(avgCpu / online) : 0;

    el.innerHTML = `
      <div class="bg-white rounded-2xl border border-slate-200/90 p-3.5 shadow-2xs">
        <div class="text-[11px] font-bold text-slate-500 uppercase">Tổng máy quản lý</div>
        <div class="mt-1 flex items-baseline justify-between">
          <span class="text-2xl font-extrabold text-[#12345A]">${total}</span>
          <span class="text-[11px] font-semibold text-sky-600">${state.liveAgents.size} Agent Live</span>
        </div>
      </div>
      <div class="bg-white rounded-2xl border border-slate-200/90 p-3.5 shadow-2xs">
        <div class="text-[11px] font-bold text-slate-500 uppercase">Trạng thái Online</div>
        <div class="mt-1 flex items-baseline justify-between">
          <span class="text-2xl font-extrabold text-emerald-600">${online}</span>
          <span class="text-[11px] font-semibold text-slate-400">${offline} Offline</span>
        </div>
      </div>
      <div class="bg-white rounded-2xl border border-slate-200/90 p-3.5 shadow-2xs">
        <div class="text-[11px] font-bold text-slate-500 uppercase">Phiên đang điều khiển</div>
        <div class="mt-1 flex items-baseline justify-between">
          <span class="text-2xl font-extrabold text-[#1976D2]">${activeSessions}</span>
          <span class="text-[11px] font-semibold text-blue-600">Đa phiên đồng thời</span>
        </div>
      </div>
      <div class="bg-white rounded-2xl border border-slate-200/90 p-3.5 shadow-2xs">
        <div class="text-[11px] font-bold text-slate-500 uppercase">Tải CPU trung bình</div>
        <div class="mt-1 flex items-baseline justify-between">
          <span class="text-2xl font-extrabold text-slate-800">${avgCpu}%</span>
          <span class="text-[11px] font-semibold text-emerald-600">LAN 1 Gbps</span>
        </div>
      </div>
      <div class="bg-white rounded-2xl border border-slate-200/90 p-3.5 shadow-2xs col-span-2 lg:col-span-1">
        <div class="text-[11px] font-bold text-slate-500 uppercase">Cảnh báo tài nguyên</div>
        <div class="mt-1 flex items-baseline justify-between">
          <span class="text-2xl font-extrabold ${highLoad > 0 ? 'text-amber-600' : 'text-emerald-600'}">${highLoad}</span>
          <span class="text-[11px] font-semibold text-slate-500">CPU/RAM &gt; 75%</span>
        </div>
      </div>
    `;
  }

  function getFilteredMachines() {
    const q = state.filters.search.trim().toLowerCase();
    return state.machines.filter((m) => {
      if (state.filters.area !== 'ALL' && m.area !== state.filters.area) return false;
      if (state.filters.room !== 'ALL' && m.room !== state.filters.room) return false;
      if (state.filters.status === 'online' && !m.online) return false;
      if (state.filters.status === 'offline' && m.online) return false;
      if (state.filters.status === 'connected' && !state.sessions.has(m.id)) return false;
      if (state.filters.status === 'highload') {
        const t = state.telemetry.get(m.id);
        if (!t || (t.cpu <= 75 && t.ram <= 80)) return false;
      }
      if (q) {
        const hay = `${m.id} ${m.name} ${m.ip} ${m.mac} ${m.os} ${m.room} ${m.area} ${m.group}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }

  function barColor(pct) {
    if (pct >= 80) return 'bg-rose-500';
    if (pct >= 60) return 'bg-amber-500';
    return 'bg-emerald-500';
  }

  function renderFleet() {
    const container = document.getElementById('rc-fleet-container');
    if (!container) return;
    const list = getFilteredMachines();

    if (list.length === 0) {
      container.innerHTML = `
        <div class="py-12 text-center text-slate-400">
          <i class="fa-solid fa-desktop text-3xl mb-2 opacity-50"></i>
          <p class="text-sm font-semibold text-slate-600">Không tìm thấy máy tính phù hợp với bộ lọc.</p>
        </div>
      `;
      return;
    }

    if (state.listViewMode === 'table') {
      container.innerHTML = `
        <div class="overflow-x-auto">
          <table class="w-full text-left text-xs border-collapse">
            <thead>
              <tr class="bg-slate-50 border-y border-slate-200 text-[11px] text-slate-500 uppercase">
                <th class="py-2.5 px-3 font-bold">Máy tính / IP</th>
                <th class="py-2.5 px-3 font-bold">Khu vực / Phòng</th>
                <th class="py-2.5 px-3 font-bold">Hệ điều hành & Phần cứng</th>
                <th class="py-2.5 px-3 font-bold">Trạng thái</th>
                <th class="py-2.5 px-3 font-bold">CPU / RAM / Ổ cứng</th>
                <th class="py-2.5 px-3 font-bold">Mạng</th>
                <th class="py-2.5 px-3 font-bold text-right">Thao tác</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-slate-100">
              ${list.map((m) => {
                const t = state.telemetry.get(m.id) || { cpu: 0, ram: 0, disk: 0, netMbps: 0, pingMs: 0 };
                const isConn = state.sessions.has(m.id);
                return `
                  <tr class="hover:bg-slate-50/80 transition ${isConn ? 'bg-blue-50/50' : ''}">
                    <td class="py-2.5 px-3">
                      <div class="font-extrabold text-slate-800 flex items-center gap-1.5">
                        ${esc(m.id)}
                        ${m.liveAgent ? '<span class="px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-700 text-[9px] font-extrabold">AGENT LIVE</span>' : ''}
                      </div>
                      <div class="text-[11px] font-mono text-slate-500">${esc(m.ip)}</div>
                    </td>
                    <td class="py-2.5 px-3">
                      <div class="font-semibold text-slate-700">${esc(m.room)}</div>
                      <div class="text-[10.5px] text-slate-400">${esc(m.area)}</div>
                    </td>
                    <td class="py-2.5 px-3">
                      <div class="font-medium text-slate-700 truncate max-w-[200px]">${esc(m.os)}</div>
                      <div class="text-[10.5px] text-slate-400 truncate max-w-[220px]">${esc(m.cpuModel)} • ${esc(m.ramSpec)}</div>
                    </td>
                    <td class="py-2.5 px-3">
                      ${m.online
                        ? `<span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 font-bold text-[10.5px] border border-emerald-200"><span class="w-1.5 h-1.5 rounded-full bg-emerald-500"></span>Online</span>`
                        : `<span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-slate-100 text-slate-500 font-bold text-[10.5px] border border-slate-200"><span class="w-1.5 h-1.5 rounded-full bg-slate-400"></span>Offline</span>`
                      }
                    </td>
                    <td class="py-2.5 px-3 font-mono text-[11px]" data-rc-tel="${esc(m.id)}">
                      CPU <b>${t.cpu}%</b> • RAM <b>${t.ram}%</b> • Disk <b>${t.disk}%</b>
                    </td>
                    <td class="py-2.5 px-3 font-mono text-[11px] text-slate-600">
                      ${m.online ? `${t.netMbps} Mbps (${t.pingMs}ms)` : '-'}
                    </td>
                    <td class="py-2.5 px-3 text-right whitespace-nowrap space-x-1">
                      <button onclick="window.remoteControlManager.connectSession('${esc(m.id)}', true)" ${!m.online ? 'disabled' : ''} class="px-2.5 py-1 rounded-lg ${isConn ? 'bg-emerald-600 text-white' : 'bg-[#1976D2] hover:bg-[#1565C0] text-white'} disabled:opacity-40 text-[11px] font-bold cursor-pointer">
                        <i class="fa-solid fa-desktop mr-1"></i>${isConn ? 'Đang mở' : 'Điều khiển'}
                      </button>
                      <button onclick="window.remoteControlManager.openComputerFormModal('${esc(m.id)}')" class="px-2 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-[11px] cursor-pointer" title="Sửa"><i class="fa-solid fa-pen"></i></button>
                      <button onclick="window.remoteControlManager.deleteComputer('${esc(m.id)}')" class="px-2 py-1 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-600 text-[11px] cursor-pointer" title="Xóa"><i class="fa-solid fa-trash"></i></button>
                    </td>
                  </tr>
                `;
              }).join('')}
            </tbody>
          </table>
        </div>
      `;
      return;
    }

    // GRID VIEW (Cards with mini telemetry bars)
    container.innerHTML = `
      <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3">
        ${list.map((m) => {
          const t = state.telemetry.get(m.id) || { cpu: 0, ram: 0, disk: 0, netMbps: 0, pingMs: 0 };
          const isConn = state.sessions.has(m.id);
          return `
            <div class="rounded-2xl border ${isConn ? 'border-blue-500 ring-2 ring-blue-500/20 bg-blue-50/20' : 'border-slate-200 bg-white'} p-3.5 hover:shadow-md transition flex flex-col justify-between gap-2.5">
              <div>
                <div class="flex items-start justify-between gap-2">
                  <div class="min-w-0">
                    <div class="flex items-center gap-1.5">
                      <span class="w-2 h-2 rounded-full ${m.online ? 'bg-emerald-500' : 'bg-slate-300'} shrink-0"></span>
                      <h4 class="font-extrabold text-sm text-slate-800 truncate">${esc(m.id)}</h4>
                      ${m.liveAgent ? '<span class="px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-700 text-[9px] font-extrabold shrink-0">LIVE</span>' : ''}
                    </div>
                    <p class="text-[11px] text-slate-500 truncate mt-0.5">${esc(m.name)}</p>
                  </div>
                  <span class="px-2 py-0.5 rounded-lg bg-slate-100 text-slate-700 text-[10px] font-bold shrink-0">${esc(m.room)}</span>
                </div>

                <div class="mt-2 grid grid-cols-2 gap-1 text-[10.5px] text-slate-500 bg-slate-50 rounded-xl p-2 border border-slate-100">
                  <div class="font-mono truncate" title="IP"><i class="fa-solid fa-network-wired text-sky-500 mr-1"></i>${esc(m.ip)}</div>
                  <div class="truncate text-right" title="Khu vực">${esc(m.area)}</div>
                  <div class="col-span-2 truncate text-slate-600" title="OS & Phần cứng"><i class="fa-brands fa-windows text-blue-500 mr-1"></i>${esc(m.os)} • ${esc(m.ramSpec)}</div>
                </div>

                <!-- Live Resource Bars -->
                <div class="mt-2.5 space-y-1.5 text-[10.5px]" data-rc-card-tel="${esc(m.id)}">
                  <div class="flex items-center gap-2">
                    <span class="w-8 font-bold text-slate-500">CPU</span>
                    <div class="flex-1 h-1.5 bg-slate-100 rounded-full overflow-hidden"><div class="h-full ${barColor(t.cpu)} transition-all duration-500" style="width:${t.cpu}%"></div></div>
                    <span class="w-8 text-right font-mono font-bold text-slate-700">${t.cpu}%</span>
                  </div>
                  <div class="flex items-center gap-2">
                    <span class="w-8 font-bold text-slate-500">RAM</span>
                    <div class="flex-1 h-1.5 bg-slate-100 rounded-full overflow-hidden"><div class="h-full ${barColor(t.ram)} transition-all duration-500" style="width:${t.ram}%"></div></div>
                    <span class="w-8 text-right font-mono font-bold text-slate-700">${t.ram}%</span>
                  </div>
                  <div class="flex items-center justify-between text-[10px] text-slate-500 pt-0.5">
                    <span><i class="fa-solid fa-hard-drive mr-1 text-slate-400"></i>Disk ${t.disk}%</span>
                    <span class="font-mono">${m.online ? `<i class="fa-solid fa-wifi text-emerald-500 mr-1"></i>${t.netMbps} Mbps • ${t.pingMs}ms` : 'Offline'}</span>
                  </div>
                </div>
              </div>

              <div class="pt-2 border-t border-slate-100 flex items-center justify-between gap-1.5">
                <button onclick="window.remoteControlManager.connectSession('${esc(m.id)}', false)" ${!m.online ? 'disabled' : ''} class="flex-1 py-1.5 px-2 rounded-xl bg-slate-100 hover:bg-slate-200 disabled:opacity-40 text-slate-700 text-[11px] font-bold transition cursor-pointer" title="Quan sát màn hình (Chỉ xem)">
                  <i class="fa-solid fa-eye mr-1"></i>Xem
                </button>
                <button onclick="window.remoteControlManager.connectSession('${esc(m.id)}', true)" ${!m.online ? 'disabled' : ''} class="flex-1 py-1.5 px-2 rounded-xl ${isConn ? 'bg-emerald-600 hover:bg-emerald-700' : 'bg-[#1976D2] hover:bg-[#1565C0]'} disabled:opacity-40 text-white text-[11px] font-bold transition cursor-pointer" title="Kết nối điều khiển từ xa">
                  <i class="fa-solid fa-desktop mr-1"></i>${isConn ? 'Mở phiên' : 'Điều khiển'}
                </button>
                <button onclick="window.remoteControlManager.openComputerFormModal('${esc(m.id)}')" class="p-1.5 rounded-xl bg-slate-50 hover:bg-slate-200 text-slate-600 text-[11px] cursor-pointer" title="Sửa thông tin"><i class="fa-solid fa-pen"></i></button>
                <button onclick="window.remoteControlManager.deleteComputer('${esc(m.id)}')" class="p-1.5 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-600 text-[11px] cursor-pointer" title="Xóa máy"><i class="fa-solid fa-trash"></i></button>
              </div>
            </div>
          `;
        }).join('')}
      </div>
    `;
  }

  function updateMachineTelemetryDom(id) {
    const t = state.telemetry.get(id);
    const m = state.machines.find((x) => x.id === id);
    if (!t || !m) return;
    const cardEl = document.querySelector(`[data-rc-card-tel="${CSS.escape(id)}"]`);
    if (cardEl) {
      cardEl.innerHTML = `
        <div class="flex items-center gap-2">
          <span class="w-8 font-bold text-slate-500">CPU</span>
          <div class="flex-1 h-1.5 bg-slate-100 rounded-full overflow-hidden"><div class="h-full ${barColor(t.cpu)} transition-all duration-500" style="width:${t.cpu}%"></div></div>
          <span class="w-8 text-right font-mono font-bold text-slate-700">${t.cpu}%</span>
        </div>
        <div class="flex items-center gap-2">
          <span class="w-8 font-bold text-slate-500">RAM</span>
          <div class="flex-1 h-1.5 bg-slate-100 rounded-full overflow-hidden"><div class="h-full ${barColor(t.ram)} transition-all duration-500" style="width:${t.ram}%"></div></div>
          <span class="w-8 text-right font-mono font-bold text-slate-700">${t.ram}%</span>
        </div>
        <div class="flex items-center justify-between text-[10px] text-slate-500 pt-0.5">
          <span><i class="fa-solid fa-hard-drive mr-1 text-slate-400"></i>Disk ${t.disk}%</span>
          <span class="font-mono">${m.online ? `<i class="fa-solid fa-wifi text-emerald-500 mr-1"></i>${t.netMbps} Mbps • ${t.pingMs}ms` : 'Offline'}</span>
        </div>
      `;
    }
    const rowEl = document.querySelector(`[data-rc-tel="${CSS.escape(id)}"]`);
    if (rowEl) {
      rowEl.innerHTML = `CPU <b>${t.cpu}%</b> • RAM <b>${t.ram}%</b> • Disk <b>${t.disk}%</b>`;
    }
  }

  function renderAuditPanel() {
    const listEl = document.getElementById('rc-audit-list');
    const countEl = document.getElementById('rc-audit-count');
    if (!listEl) return;
    if (countEl) countEl.textContent = `${state.auditLogs.length} sự kiện`;
    if (state.auditLogs.length === 0) {
      listEl.innerHTML = `<div class="py-4 text-center text-slate-400">Chưa có sự kiện điều khiển từ xa nào được ghi nhận.</div>`;
      return;
    }
    listEl.innerHTML = state.auditLogs.slice(0, 20).map((a) => `
      <div class="py-2 flex flex-wrap items-center justify-between gap-2">
        <div class="flex items-center gap-2 min-w-0">
          <span class="px-2 py-0.5 rounded bg-slate-100 text-slate-700 font-mono font-bold text-[10px] shrink-0">${esc(a.action)}</span>
          <span class="font-bold text-slate-800">${esc(a.target)}</span>
          <span class="text-slate-500 truncate">${esc(a.detail)}</span>
        </div>
        <div class="text-[10.5px] text-slate-400 font-mono shrink-0">${esc(a.actor)} • ${esc(a.time)}</div>
      </div>
    `).join('');
  }

  // ============================================================================
  // 5. QUẢN LÝ PHIÊN ĐIỀU KHIỂN ĐA MÁY (MULTI-SESSION CONSOLE)
  // ============================================================================

  function connectSession(machineId, requestControl = false) {
    const m = state.machines.find((x) => x.id === machineId);
    if (!m || !m.online) {
      showToast(`Máy ${machineId} hiện đang Offline.`, 'warning');
      return;
    }

    if (!state.sessions.has(machineId)) {
      state.sessions.set(machineId, {
        id: machineId,
        connectedAt: Date.now(),
        controlGranted: !!requestControl,
        resolution: '720p',
        quality: 65,
        fps: 5,
        bandwidthKbps: 180,
        liveFrameImg: null,
        cursor: { nx: 0.5, ny: 0.5 },
        openApp: 'terminal',
        locked: false,
        inputBuffer: '',
        terminalLines: [
          `TNUS Remote Support Shell [Version 10.0.22631] — ${m.id} (${m.ip})`,
          `User: student@${m.room} | OS: ${m.os}`,
          `Kết nối bảo mật TLS/Token thành công. Gõ lệnh 'help', 'ipconfig', 'status', 'cls'...`
        ]
      });

      if (m.liveAgent) {
        sendRelay({ type: 'subscribe', agentId: machineId, resolution: '720p', quality: 65, fps: 5 });
        if (requestControl) {
          sendRelay({ type: 'set_control_permission', agentId: machineId, granted: true });
        }
      }

      addAudit(
        requestControl ? 'CONNECT_FULL_CONTROL' : 'CONNECT_VIEW_ONLY',
        machineId,
        `${m.ip} (${m.liveAgent ? 'Agent Thực' : 'LAN Simulation'})`
      );
    } else if (requestControl) {
      const sess = state.sessions.get(machineId);
      if (!sess.controlGranted) {
        sess.controlGranted = true;
        if (m.liveAgent) sendRelay({ type: 'set_control_permission', agentId: machineId, granted: true });
        addAudit('GRANT_CONTROL', machineId, 'Cấp quyền chuột & bàn phím');
      }
    }

    state.activeSessionId = machineId;
    state.consoleViewMode = 'single';
    renderKPIs();
    renderFleet();
    renderConsoleUI();

    const wrap = document.getElementById('rc-console-wrapper');
    if (wrap) wrap.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }

  function disconnectSession(machineId) {
    if (!state.sessions.has(machineId)) return;
    const m = state.machines.find((x) => x.id === machineId);
    if (m && m.liveAgent) {
      sendRelay({ type: 'unsubscribe', agentId: machineId });
    }
    state.sessions.delete(machineId);
    addAudit('DISCONNECT', machineId, 'Đã đóng phiên điều khiển');

    if (state.activeSessionId === machineId) {
      const next = state.sessions.keys().next();
      state.activeSessionId = next.done ? null : next.value;
    }
    renderKPIs();
    renderFleet();
    renderConsoleUI();
  }

  function disconnectAllSessions() {
    Array.from(state.sessions.keys()).forEach((id) => {
      const m = state.machines.find((x) => x.id === id);
      if (m && m.liveAgent) sendRelay({ type: 'unsubscribe', agentId: id });
    });
    const count = state.sessions.size;
    state.sessions.clear();
    state.activeSessionId = null;
    if (count > 0) addAudit('DISCONNECT_ALL', `${count} phiên`, 'Ngắt toàn bộ kết nối từ xa');
    renderKPIs();
    renderFleet();
    renderConsoleUI();
  }

  function openQuickMultiConnect() {
    const candidates = getFilteredMachines().filter((m) => m.online).slice(0, 4);
    if (candidates.length === 0) {
      showToast('Không có máy Online nào để mở đa phiên.', 'warning');
      return;
    }
    candidates.forEach((m) => connectSession(m.id, false));
    state.consoleViewMode = 'multiwall';
    renderConsoleUI();
    showToast(`Đã mở giám sát đồng thời ${candidates.length} màn hình!`, 'success');
  }

  function renderConsoleUI() {
    const wrap = document.getElementById('rc-console-wrapper');
    const tabsEl = document.getElementById('rc-session-tabs');
    const singleView = document.getElementById('rc-single-view');
    const singleToolbar = document.getElementById('rc-single-toolbar');
    const multiView = document.getElementById('rc-multiwall-view');
    const multiBtn = document.getElementById('rc-btn-multiwall');

    if (!wrap) return;
    if (state.sessions.size === 0) {
      wrap.classList.add('hidden');
      return;
    }
    wrap.classList.remove('hidden');

    // Render Tabs
    tabsEl.innerHTML = Array.from(state.sessions.values()).map((s) => {
      const active = s.id === state.activeSessionId && state.consoleViewMode === 'single';
      return `
        <div onclick="window.remoteControlManager.focusSession('${esc(s.id)}')" class="flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer transition border ${active ? 'bg-blue-600 text-white border-blue-400 shadow' : 'bg-slate-800 text-slate-300 border-slate-700 hover:bg-slate-700'}">
          <span class="w-2 h-2 rounded-full ${s.controlGranted ? 'bg-emerald-400' : 'bg-sky-400'}"></span>
          <span>${esc(s.id)}</span>
          <i class="fa-solid ${s.controlGranted ? 'fa-computer-mouse text-emerald-200' : 'fa-eye text-slate-400'} text-[10px]"></i>
          <button onclick="event.stopPropagation(); window.remoteControlManager.disconnectSession('${esc(s.id)}')" class="ml-1 text-slate-300 hover:text-rose-300" title="Đóng phiên"><i class="fa-solid fa-xmark text-[10px]"></i></button>
        </div>
      `;
    }).join('');

    if (state.consoleViewMode === 'multiwall') {
      singleView.classList.add('hidden');
      singleToolbar.classList.add('hidden');
      multiView.classList.remove('hidden');
      multiBtn.innerHTML = '<i class="fa-solid fa-desktop mr-1"></i> 1 Màn hình';
      renderMultiWallGrid();
      drawMultiWallCanvases();
      return;
    }

    // Single interactive mode
    singleView.classList.remove('hidden');
    singleToolbar.classList.remove('hidden');
    multiView.classList.add('hidden');
    multiBtn.innerHTML = `<i class="fa-solid fa-table-cells-large mr-1"></i> Đa màn hình (${state.sessions.size})`;

    const sess = state.sessions.get(state.activeSessionId);
    const m = state.machines.find((x) => x.id === state.activeSessionId);
    if (!sess || !m) return;

    const btnCtrl = document.getElementById('rc-btn-control-toggle');
    if (btnCtrl) {
      if (sess.controlGranted) {
        btnCtrl.className = 'px-3 py-1.5 rounded-lg font-bold text-xs transition flex items-center gap-1.5 cursor-pointer bg-emerald-600 hover:bg-emerald-700 text-white shadow';
        btnCtrl.innerHTML = '<i class="fa-solid fa-computer-mouse"></i> Đang Điều khiển (Chuột & Phím)';
      } else {
        btnCtrl.className = 'px-3 py-1.5 rounded-lg font-bold text-xs transition flex items-center gap-1.5 cursor-pointer bg-amber-500/20 hover:bg-amber-500/30 text-amber-300 border border-amber-400/40';
        btnCtrl.innerHTML = '<i class="fa-solid fa-eye"></i> Chỉ xem (Bấm để Cấp quyền)';
      }
    }

    const resSel = document.getElementById('rc-select-resolution');
    const qSel = document.getElementById('rc-select-quality');
    if (resSel) resSel.value = sess.resolution;
    if (qSel) qSel.value = String(sess.quality);

    const hintEl = document.getElementById('rc-input-hint');
    if (hintEl) {
      hintEl.innerHTML = sess.controlGranted
        ? `<i class="fa-solid fa-check-circle text-emerald-400 mr-1"></i> <strong>Đã cấp quyền điều khiển</strong>: Nhấp chuột vào màn hình và gõ phím để thao tác trực tiếp trên <strong>${esc(m.id)}</strong>.`
        : `<i class="fa-solid fa-lock text-amber-400 mr-1"></i> Đang ở chế độ <strong>Chỉ xem (View-Only)</strong>. Bật nút <strong>Cấp quyền</strong> để điều khiển chuột & bàn phím.`;
    }

    const hwEl = document.getElementById('rc-session-hw-summary');
    if (hwEl) {
      hwEl.textContent = `${m.ip} • ${m.os} • ${m.cpuModel} • ${m.ramSpec}`;
    }

    updateMetricsBadge(sess, m);
    drawSingleSessionCanvas();
  }

  function updateMetricsBadge(sess, m) {
    const el = document.getElementById('rc-stream-metrics');
    if (!el || !sess || !m) return;
    const t = state.telemetry.get(m.id) || { pingMs: 2 };
    const resMap = { '1080p': '1920×1080', '720p': '1280×720', '480p': '854×480' };
    const bw = sess.liveFrameImg ? sess.bandwidthKbps : Math.round((sess.quality * (sess.resolution === '1080p' ? 4.2 : sess.resolution === '720p' ? 2.4 : 1.1)));
    el.innerHTML = `<span>${resMap[sess.resolution] || '1280×720'}</span> • <span>${t.pingMs || 2} ms</span> • <span>${bw} KB/s</span>`;
  }

  function renderMultiWallGrid() {
    const multiView = document.getElementById('rc-multiwall-view');
    if (!multiView) return;
    multiView.innerHTML = Array.from(state.sessions.values()).map((s) => {
      const m = state.machines.find((x) => x.id === s.id);
      return `
        <div onclick="window.remoteControlManager.focusSession('${esc(s.id)}')" class="rounded-xl bg-slate-900 border border-slate-700 hover:border-blue-400 overflow-hidden cursor-pointer transition group">
          <div class="px-2.5 py-1.5 bg-slate-800/90 flex items-center justify-between text-[11px]">
            <span class="font-bold text-white flex items-center gap-1.5">
              <span class="w-1.5 h-1.5 rounded-full bg-emerald-400"></span>${esc(s.id)}
              <span class="text-slate-400 font-mono text-[10px]">${esc(m?.ip || '')}</span>
            </span>
            <span class="text-[10px] font-bold ${s.controlGranted ? 'text-emerald-300' : 'text-sky-300'}">${s.controlGranted ? 'Điều khiển' : 'Chỉ xem'}</span>
          </div>
          <canvas data-wall-canvas="${esc(s.id)}" width="480" height="270" class="w-full aspect-video block bg-black"></canvas>
        </div>
      `;
    }).join('');
  }

  // ============================================================================
  // 6. VẼ MÀN HÌNH REMOTE DESKTOP (LIVE AGENT JPEG HOẶC MÔ PHỎNG TƯƠNG TÁC)
  // ============================================================================

  function drawDesktopToCanvas(canvas, sess, m) {
    if (!canvas || !sess || !m) return;
    const ctx = canvas.getContext('2d');
    const W = canvas.width;
    const H = canvas.height;
    const t = state.telemetry.get(m.id) || { cpu: 22, ram: 45, disk: 40, netMbps: 8.5, pingMs: 2 };

    // Nếu đang có khung hình thật từ Windows Agent -> vẽ trực tiếp
    if (sess.liveFrameImg) {
      ctx.drawImage(sess.liveFrameImg, 0, 0, W, H);
      // Overlay góc trạng thái nhỏ
      ctx.fillStyle = 'rgba(15, 23, 42, 0.72)';
      ctx.fillRect(10, 10, 210, 26);
      ctx.fillStyle = '#34d399';
      ctx.font = 'bold 12px Inter, sans-serif';
      ctx.fillText(`● LIVE AGENT: ${m.id} (${m.ip})`, 18, 27);
      return;
    }

    // Màn hình khóa (Win+L)
    if (sess.locked) {
      const grd = ctx.createLinearGradient(0, 0, W, H);
      grd.addColorStop(0, '#0f172a');
      grd.addColorStop(1, '#1e3a8a');
      ctx.fillStyle = grd;
      ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = '#ffffff';
      ctx.textAlign = 'center';
      ctx.font = `bold ${Math.round(H * 0.13)}px Inter, sans-serif`;
      ctx.fillText(new Date().toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' }), W / 2, H * 0.44);
      ctx.font = `600 ${Math.round(H * 0.04)}px Inter, sans-serif`;
      ctx.fillStyle = '#93c5fd';
      ctx.fillText(`MÀN HÌNH ĐÃ KHÓA TỪ XA — ${m.id}`, W / 2, H * 0.56);
      ctx.font = `${Math.round(H * 0.028)}px Inter, sans-serif`;
      ctx.fillStyle = '#cbd5e1';
      ctx.fillText('Nhấp nút Khóa lần nữa để mở khóa phiên làm việc', W / 2, H * 0.64);
      ctx.textAlign = 'left';
      return;
    }

    // Nền Windows 11 / TNUS Wallpaper
    const bg = ctx.createLinearGradient(0, 0, W, H);
    bg.addColorStop(0, '#0b223c');
    bg.addColorStop(0.55, '#12345a');
    bg.addColorStop(1, '#0e4c92');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);

    // Hiệu ứng ánh sáng mềm trên hình nền
    ctx.fillStyle = 'rgba(56, 189, 248, 0.12)';
    ctx.beginPath();
    ctx.arc(W * 0.78, H * 0.3, H * 0.35, 0, Math.PI * 2);
    ctx.fill();

    // Biểu tượng Desktop bên trái
    const icons = [
      { label: 'Terminal', color: '#38bdf8', y: 24 },
      { label: 'VS Code', color: '#60a5fa', y: 94 },
      { label: 'Task Mgr', color: '#34d399', y: 164 },
      { label: 'TNUS Lab', color: '#fbbf24', y: 234 }
    ];
    const scale = W / 960;
    icons.forEach((ic) => {
      ctx.fillStyle = 'rgba(255,255,255,0.12)';
      ctx.fillRect(18 * scale, ic.y * scale, 54 * scale, 54 * scale);
      ctx.fillStyle = ic.color;
      ctx.fillRect(30 * scale, (ic.y + 10) * scale, 30 * scale, 22 * scale);
      ctx.fillStyle = '#e2e8f0';
      ctx.font = `600 ${Math.max(9, Math.round(11 * scale))}px Inter, sans-serif`;
      ctx.fillText(ic.label, 20 * scale, (ic.y + 47) * scale);
    });

    // Cửa sổ ứng dụng chính trên Remote Desktop
    const winX = 110 * scale, winY = 34 * scale, winW = 790 * scale, winH = 430 * scale;
    ctx.fillStyle = 'rgba(15, 23, 42, 0.94)';
    ctx.fillRect(winX, winY, winW, winH);
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.35)';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(winX, winY, winW, winH);

    // Title bar cửa sổ
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(winX, winY, winW, 30 * scale);
    ctx.fillStyle = '#f8fafc';
    ctx.font = `bold ${Math.max(10, Math.round(12 * scale))}px Inter, sans-serif`;
    ctx.fillText(`🖥  ${m.id} (${m.ip}) — TNUS Remote Desktop & Diagnostics`, winX + 12 * scale, winY + 19 * scale);

    // 3 nút cửa sổ
    ['#f59e0b', '#10b981', '#ef4444'].forEach((col, i) => {
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.arc(winX + winW - (52 - i * 18) * scale, winY + 15 * scale, 5 * scale, 0, Math.PI * 2);
      ctx.fill();
    });

    // Thanh thông số tài nguyên trực tiếp bên trong cửa sổ
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(winX + 12 * scale, winY + 40 * scale, winW - 24 * scale, 48 * scale);
    ctx.font = `bold ${Math.max(9, Math.round(11.5 * scale))}px "JetBrains Mono", monospace`;
    ctx.fillStyle = '#38bdf8';
    ctx.fillText(`CPU: ${t.cpu}%`, winX + 24 * scale, winY + 69 * scale);
    ctx.fillStyle = '#34d399';
    ctx.fillText(`RAM: ${t.ram}% (${m.ramSpec})`, winX + 145 * scale, winY + 69 * scale);
    ctx.fillStyle = '#fbbf24';
    ctx.fillText(`DISK: ${t.disk}%`, winX + 390 * scale, winY + 69 * scale);
    ctx.fillStyle = '#a78bfa';
    ctx.fillText(`NET: ${t.netMbps} Mbps (${t.pingMs}ms)`, winX + 520 * scale, winY + 69 * scale);

    // Terminal output tương tác
    ctx.font = `${Math.max(9, Math.round(12.5 * scale))}px "JetBrains Mono", monospace`;
    ctx.fillStyle = '#cbd5e1';
    const visibleLines = sess.terminalLines.slice(-13);
    visibleLines.forEach((line, idx) => {
      ctx.fillText(line.slice(0, 96), winX + 18 * scale, winY + (114 + idx * 21) * scale);
    });

    // Dòng nhập lệnh hiện tại
    const promptY = winY + (114 + visibleLines.length * 21) * scale;
    ctx.fillStyle = '#34d399';
    const caret = Math.floor(Date.now() / 500) % 2 === 0 ? '█' : '';
    ctx.fillText(`PS C:\\TNUS\\${m.room}> ${sess.inputBuffer || ''}${sess.controlGranted ? caret : ''}`, winX + 18 * scale, Math.min(winY + winH - 16 * scale, promptY));

    // Windows Taskbar dưới đáy
    const tbH = 38 * scale;
    ctx.fillStyle = 'rgba(15, 23, 42, 0.92)';
    ctx.fillRect(0, H - tbH, W, tbH);
    ctx.fillStyle = '#38bdf8';
    ctx.fillRect(14 * scale, H - tbH + 9 * scale, 20 * scale, 20 * scale);
    ctx.fillStyle = '#e2e8f0';
    ctx.font = `600 ${Math.max(9, Math.round(11 * scale))}px Inter, sans-serif`;
    ctx.fillText(`${m.room} • ${m.os}`, 46 * scale, H - tbH + 23 * scale);
    ctx.textAlign = 'right';
    ctx.fillText(new Date().toLocaleTimeString('vi-VN'), W - 16 * scale, H - tbH + 23 * scale);
    ctx.textAlign = 'left';

    // Con trỏ chuột từ xa (Remote Cursor)
    if (sess.cursor) {
      const cx = sess.cursor.nx * W;
      const cy = sess.cursor.ny * H;
      ctx.fillStyle = sess.controlGranted ? '#34d399' : '#38bdf8';
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(cx + 12 * scale, cy + 12 * scale);
      ctx.lineTo(cx + 5 * scale, cy + 13 * scale);
      ctx.lineTo(cx + 2 * scale, cy + 19 * scale);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 1.2;
      ctx.stroke();
    }
  }

  function drawSingleSessionCanvas() {
    const canvas = document.getElementById('rc-remote-canvas');
    const sess = state.sessions.get(state.activeSessionId);
    const m = state.machines.find((x) => x.id === state.activeSessionId);
    if (!canvas || !sess || !m) return;
    drawDesktopToCanvas(canvas, sess, m);
    updateMetricsBadge(sess, m);
  }

  function drawMultiWallCanvases() {
    document.querySelectorAll('canvas[data-wall-canvas]').forEach((cv) => {
      const id = cv.getAttribute('data-wall-canvas');
      const sess = state.sessions.get(id);
      const m = state.machines.find((x) => x.id === id);
      if (sess && m) drawDesktopToCanvas(cv, sess, m);
    });
  }

  // ============================================================================
  // 7. BẮT SỰ KIỆN CHUỘT & BÀN PHÍM TỪ XA TRÊN CANVAS
  // ============================================================================

  function bindCanvasEvents() {
    const canvas = document.getElementById('rc-remote-canvas');
    if (!canvas || canvas.dataset.bound === '1') return;
    canvas.dataset.bound = '1';

    let lastMoveSent = 0;

    canvas.addEventListener('mousemove', (e) => {
      const sess = state.sessions.get(state.activeSessionId);
      const m = state.machines.find((x) => x.id === state.activeSessionId);
      if (!sess || !m) return;
      const rect = canvas.getBoundingClientRect();
      const nx = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
      const ny = Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height));
      sess.cursor = { nx, ny };
      if (!sess.liveFrameImg) drawSingleSessionCanvas();

      if (sess.controlGranted && m.liveAgent && Date.now() - lastMoveSent > 90) {
        lastMoveSent = Date.now();
        sendRelay({ type: 'input_event', agentId: m.id, event: { kind: 'mouse_move', nx, ny } });
      }
    });

    canvas.addEventListener('mousedown', (e) => {
      canvas.focus();
      const sess = state.sessions.get(state.activeSessionId);
      const m = state.machines.find((x) => x.id === state.activeSessionId);
      if (!sess || !m) return;
      if (!sess.controlGranted) {
        showToast('Đang ở chế độ Chỉ xem — Bật nút "Cấp quyền" để điều khiển chuột & bàn phím.', 'info');
        return;
      }
      const rect = canvas.getBoundingClientRect();
      const nx = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
      const ny = Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height));
      sess.cursor = { nx, ny };

      if (m.liveAgent) {
        sendRelay({ type: 'input_event', agentId: m.id, event: { kind: 'mouse_click', nx, ny, button: e.button } });
      } else {
        sess.terminalLines.push(`[Mouse ${e.button === 2 ? 'Right' : 'Left'} Click @ (${Math.round(nx * 1920)}, ${Math.round(ny * 1080)})]`);
        drawSingleSessionCanvas();
      }
    });

    canvas.addEventListener('contextmenu', (e) => e.preventDefault());

    canvas.addEventListener('keydown', (e) => {
      const sess = state.sessions.get(state.activeSessionId);
      const m = state.machines.find((x) => x.id === state.activeSessionId);
      if (!sess || !m || !sess.controlGranted) return;
      e.preventDefault();

      if (m.liveAgent) {
        sendRelay({ type: 'input_event', agentId: m.id, event: { kind: 'key_press', key: e.key } });
        return;
      }

      // Mô phỏng nhập lệnh trực tiếp vào Remote Terminal
      if (e.key === 'Backspace') {
        sess.inputBuffer = (sess.inputBuffer || '').slice(0, -1);
      } else if (e.key === 'Enter') {
        const cmd = (sess.inputBuffer || '').trim();
        sess.terminalLines.push(`PS C:\\TNUS\\${m.room}> ${cmd}`);
        sess.inputBuffer = '';
        runSimulatedCommand(sess, m, cmd);
      } else if (e.key.length === 1) {
        sess.inputBuffer = (sess.inputBuffer || '') + e.key;
      }
      drawSingleSessionCanvas();
    });
  }

  function runSimulatedCommand(sess, m, cmd) {
    const low = cmd.toLowerCase();
    const t = state.telemetry.get(m.id) || { cpu: 20, ram: 45, disk: 40, netMbps: 10, pingMs: 2 };
    if (!low) return;
    if (low === 'cls' || low === 'clear') {
      sess.terminalLines = [];
    } else if (low === 'help') {
      sess.terminalLines.push('Lệnh hỗ trợ: ipconfig | ping | status | tasklist | whoami | cls');
    } else if (low === 'ipconfig') {
      sess.terminalLines.push(`Ethernet LAN: IPv4 ${m.ip} | MAC ${m.mac} | Gateway 192.168.10.1`);
    } else if (low === 'ping') {
      sess.terminalLines.push(`Reply from 192.168.10.1: bytes=32 time=${t.pingMs}ms TTL=64 (0% loss)`);
    } else if (low === 'status') {
      sess.terminalLines.push(`${m.id} | CPU ${t.cpu}% | RAM ${t.ram}% | Disk ${t.disk}% | Net ${t.netMbps} Mbps`);
    } else if (low === 'tasklist') {
      sess.terminalLines.push('code.exe (210MB) | chrome.exe (380MB) | python.exe (48MB) | tnus-agent.exe (18MB)');
    } else if (low === 'whoami') {
      sess.terminalLines.push(`tnus\\${m.id.toLowerCase()}$ (Managed by ${getActorName()})`);
    } else {
      sess.terminalLines.push(`Đã thực thi '${cmd}' trên ${m.id} (exit code 0).`);
    }
  }

  // ============================================================================
  // 8. MODALS: QUÉT MẠNG LAN, CRUD MÁY TÍNH, CẤU HÌNH RELAY / AGENT
  // ============================================================================

  async function openLanDiscoveryModal() {
    if (typeof Swal === 'undefined') return;
    Swal.fire({
      title: 'Đang quét thiết bị trong mạng LAN...',
      html: `<div class="text-xs text-slate-600">Đang gửi gói tin UDP Discovery & đọc bảng ARP nội bộ (192.168.x.0/24)...</div>`,
      allowOutsideClick: false,
      didOpen: () => Swal.showLoading()
    });

    let hosts = [];
    // Thử gọi Relay Server thật nếu đang chạy
    try {
      const httpBase = state.relayUrl.replace(/^ws:/i, 'http:').replace(/^wss:/i, 'https:').replace(/\/$/, '');
      const res = await fetch(`${httpBase}/api/remote/discover?token=${encodeURIComponent(state.relayToken)}`);
      if (res.ok) {
        const data = await res.json();
        if (data.ok && Array.isArray(data.hosts)) hosts = data.hosts;
      }
    } catch (_) {}

    // Fallback: tạo danh sách máy phát hiện được trong LAN TNUS
    if (hosts.length === 0) {
      await new Promise((r) => setTimeout(r, 700));
      hosts = [
        { ip: '192.168.10.105', mac: 'A4:BB:6D:10:01:05', hostname: 'LAB-NEW-PM1-31', os: 'Windows 11 Pro', source: 'LAN-ARP-Scan', latencyMs: 2 },
        { ip: '192.168.20.45', mac: '3C:7C:3F:20:04:45', hostname: 'GIANGDUONG-A1-204', os: 'Windows 10 Pro', source: 'UDP-Discovery', latencyMs: 3 },
        { ip: '192.168.30.88', mac: 'D8:BB:C1:30:08:88', hostname: 'VP-BO-MON-TOAN', os: 'Windows 11 Pro', source: 'LAN-ARP-Scan', latencyMs: 1 },
        { ip: '192.168.10.200', mac: '00:1A:2B:99:88:01', hostname: 'TNUS-FILESERVER-01', os: 'Windows Server 2022', source: 'UDP-Discovery', latencyMs: 1 }
      ];
    }

    const existingIps = new Set(state.machines.map((m) => m.ip));
    addAudit('LAN_DISCOVERY', `${hosts.length} thiết bị`, 'Hoàn tất quét tự động mạng LAN');

    const rowsHtml = hosts.map((h, idx) => {
      const exists = existingIps.has(h.ip);
      return `
        <tr class="border-b border-slate-100">
          <td class="py-2 px-2 font-bold text-slate-800">${esc(h.hostname)}</td>
          <td class="py-2 px-2 font-mono text-sky-700">${esc(h.ip)}</td>
          <td class="py-2 px-2 font-mono text-[10px] text-slate-500">${esc(h.mac)}</td>
          <td class="py-2 px-2 text-slate-600">${esc(h.os)}</td>
          <td class="py-2 px-2 text-right">
            ${exists
              ? '<span class="px-2 py-0.5 rounded bg-slate-100 text-slate-500 text-[10px] font-bold">Đã có</span>'
              : `<button type="button" onclick="window.remoteControlManager._addDiscoveredHost(${idx})" data-add-host="${idx}" class="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[10.5px] font-bold cursor-pointer">+ Thêm</button>`
            }
          </td>
        </tr>
      `;
    }).join('');

    window.remoteControlManager._lastDiscoveredHosts = hosts;

    Swal.fire({
      title: `Phát hiện ${hosts.length} máy tính trong mạng LAN`,
      width: 740,
      html: `
        <div class="text-left text-xs space-y-3">
          <p class="text-slate-500">Chọn <strong>+ Thêm</strong> để đưa máy tính phát hiện được vào hệ thống quản lý & điều khiển tập trung.</p>
          <div class="max-h-72 overflow-y-auto border border-slate-200 rounded-xl">
            <table class="w-full text-left text-[11px]">
              <thead class="bg-slate-50 text-slate-500 uppercase text-[10px]">
                <tr><th class="py-2 px-2">Tên máy</th><th class="py-2 px-2">IP</th><th class="py-2 px-2">MAC</th><th class="py-2 px-2">Hệ điều hành</th><th class="py-2 px-2 text-right">Thao tác</th></tr>
              </thead>
              <tbody>${rowsHtml}</tbody>
            </table>
          </div>
        </div>
      `,
      confirmButtonText: 'Đóng',
      confirmButtonColor: '#12345A'
    });
  }

  function _addDiscoveredHost(idx) {
    const hosts = window.remoteControlManager._lastDiscoveredHosts || [];
    const h = hosts[idx];
    if (!h) return;
    const id = h.hostname.toUpperCase().replace(/[^A-Z0-9-_]/g, '').slice(0, 18) || ('LAN-' + Date.now().toString().slice(-4));
    const newMachine = {
      id,
      name: h.hostname,
      area: /VP|BO-MON/i.test(id) ? 'Phòng làm việc' : /GIANGDUONG/i.test(id) ? 'Phòng học' : 'Phòng thực hành',
      room: /VP|BO-MON/i.test(id) ? 'VP Khoa' : /GIANGDUONG/i.test(id) ? 'A1-204' : 'PM1',
      group: 'Phát hiện tự động LAN',
      ip: h.ip,
      mac: h.mac || '-',
      os: h.os || 'Windows 11 Pro',
      cpuModel: 'Intel Core i5 (LAN)',
      ramSpec: '16GB DDR4',
      diskSpec: 'SSD 256GB',
      online: true,
      custom: true
    };
    state.customMachines = state.customMachines.filter((x) => x.id !== id);
    state.customMachines.push(newMachine);
    state.deletedIds = state.deletedIds.filter((x) => x !== id);
    savePersisted();
    rebuildMachinesList();
    populateRoomFilterOptions();
    renderKPIs();
    renderFleet();
    addAudit('ADD_LAN_HOST', id, `${h.ip} (${h.mac})`);

    const btn = document.querySelector(`[data-add-host="${idx}"]`);
    if (btn) {
      btn.disabled = true;
      btn.textContent = 'Đã thêm ✓';
      btn.className = 'px-2.5 py-1 rounded-lg bg-slate-200 text-slate-600 text-[10.5px] font-bold';
    }
  }

  async function openComputerFormModal(editId = null) {
    if (typeof Swal === 'undefined') return;
    const existing = editId ? state.machines.find((m) => m.id === editId) : null;
    const isEdit = !!existing;

    const { value: form } = await Swal.fire({
      title: isEdit ? `Chỉnh sửa máy tính ${existing.id}` : 'Thêm máy tính quản lý từ xa',
      width: 560,
      html: `
        <div class="text-left text-xs space-y-2.5">
          <div class="grid grid-cols-2 gap-2.5">
            <div>
              <label class="font-bold text-slate-600">Mã máy *</label>
              <input id="rc-f-id" ${isEdit ? 'disabled' : ''} value="${esc(existing?.id || '')}" placeholder="VD: VP-KHOA-02" class="w-full mt-1 px-2.5 py-2 rounded-lg border border-slate-300 text-xs">
            </div>
            <div>
              <label class="font-bold text-slate-600">Tên hiển thị *</label>
              <input id="rc-f-name" value="${esc(existing?.name || '')}" placeholder="VD: Máy Văn phòng 02" class="w-full mt-1 px-2.5 py-2 rounded-lg border border-slate-300 text-xs">
            </div>
            <div>
              <label class="font-bold text-slate-600">Khu vực</label>
              <select id="rc-f-area" class="w-full mt-1 px-2.5 py-2 rounded-lg border border-slate-300 text-xs">
                ${['Phòng thực hành', 'Phòng học', 'Phòng làm việc'].map((a) => `<option value="${a}" ${existing?.area === a ? 'selected' : ''}>${a}</option>`).join('')}
              </select>
            </div>
            <div>
              <label class="font-bold text-slate-600">Phòng / Nhóm *</label>
              <input id="rc-f-room" value="${esc(existing?.room || 'PM1')}" placeholder="PM1, A1-201, VP Khoa..." class="w-full mt-1 px-2.5 py-2 rounded-lg border border-slate-300 text-xs">
            </div>
            <div>
              <label class="font-bold text-slate-600">Địa chỉ IP *</label>
              <input id="rc-f-ip" value="${esc(existing?.ip || '192.168.10.')}" placeholder="192.168.10.50" class="w-full mt-1 px-2.5 py-2 rounded-lg border border-slate-300 text-xs font-mono">
            </div>
            <div>
              <label class="font-bold text-slate-600">Địa chỉ MAC</label>
              <input id="rc-f-mac" value="${esc(existing?.mac || '')}" placeholder="AA:BB:CC:DD:EE:FF" class="w-full mt-1 px-2.5 py-2 rounded-lg border border-slate-300 text-xs font-mono">
            </div>
            <div>
              <label class="font-bold text-slate-600">Hệ điều hành</label>
              <input id="rc-f-os" value="${esc(existing?.os || 'Windows 11 Pro')}" class="w-full mt-1 px-2.5 py-2 rounded-lg border border-slate-300 text-xs">
            </div>
            <div>
              <label class="font-bold text-slate-600">Trạng thái</label>
              <select id="rc-f-online" class="w-full mt-1 px-2.5 py-2 rounded-lg border border-slate-300 text-xs">
                <option value="1" ${existing?.online !== false ? 'selected' : ''}>Online (Sẵn sàng)</option>
                <option value="0" ${existing?.online === false ? 'selected' : ''}>Offline</option>
              </select>
            </div>
            <div>
              <label class="font-bold text-slate-600">CPU</label>
              <input id="rc-f-cpu" value="${esc(existing?.cpuModel || 'Intel Core i5-14400')}" class="w-full mt-1 px-2.5 py-2 rounded-lg border border-slate-300 text-xs">
            </div>
            <div>
              <label class="font-bold text-slate-600">RAM / Ổ cứng</label>
              <input id="rc-f-ram" value="${esc(existing?.ramSpec || '16GB DDR4')}" class="w-full mt-1 px-2.5 py-2 rounded-lg border border-slate-300 text-xs">
            </div>
          </div>
        </div>
      `,
      showCancelButton: true,
      confirmButtonText: isEdit ? 'Lưu thay đổi' : 'Thêm máy tính',
      cancelButtonText: 'Hủy',
      confirmButtonColor: '#1976D2',
      preConfirm: () => {
        const id = document.getElementById('rc-f-id').value.trim().toUpperCase();
        const name = document.getElementById('rc-f-name').value.trim();
        const ip = document.getElementById('rc-f-ip').value.trim();
        if (!id || !name || !ip) {
          Swal.showValidationMessage('Vui lòng nhập đầy đủ Mã máy, Tên hiển thị và Địa chỉ IP.');
          return false;
        }
        return {
          id,
          name,
          area: document.getElementById('rc-f-area').value,
          room: document.getElementById('rc-f-room').value.trim() || 'PM1',
          group: document.getElementById('rc-f-area').value,
          ip,
          mac: document.getElementById('rc-f-mac').value.trim() || '-',
          os: document.getElementById('rc-f-os').value.trim() || 'Windows 11 Pro',
          cpuModel: document.getElementById('rc-f-cpu').value.trim() || 'Intel Core i5',
          ramSpec: document.getElementById('rc-f-ram').value.trim() || '16GB DDR4',
          diskSpec: existing?.diskSpec || 'SSD 256GB NVMe',
          online: document.getElementById('rc-f-online').value === '1',
          custom: true
        };
      }
    });

    if (!form) return;
    state.customMachines = state.customMachines.filter((x) => x.id !== form.id);
    state.customMachines.push(form);
    state.deletedIds = state.deletedIds.filter((x) => x !== form.id);
    savePersisted();
    rebuildMachinesList();
    populateRoomFilterOptions();
    renderKPIs();
    renderFleet();
    addAudit(isEdit ? 'UPDATE_MACHINE' : 'ADD_MACHINE', form.id, `${form.room} • ${form.ip}`);
    showToast(isEdit ? `Đã cập nhật máy ${form.id}` : `Đã thêm máy ${form.id} vào hệ thống`);
  }

  async function deleteComputer(id) {
    if (typeof Swal === 'undefined') return;
    const res = await Swal.fire({
      icon: 'warning',
      title: `Xóa máy tính ${id}?`,
      text: 'Máy tính sẽ bị gỡ khỏi danh sách điều khiển từ xa (có thể thêm lại hoặc quét LAN bất cứ lúc nào).',
      showCancelButton: true,
      confirmButtonText: 'Xóa máy',
      cancelButtonText: 'Hủy',
      confirmButtonColor: '#e11d48'
    });
    if (!res.isConfirmed) return;

    disconnectSession(id);
    state.customMachines = state.customMachines.filter((x) => x.id !== id);
    if (!state.deletedIds.includes(id)) state.deletedIds.push(id);
    savePersisted();
    rebuildMachinesList();
    populateRoomFilterOptions();
    renderKPIs();
    renderFleet();
    addAudit('DELETE_MACHINE', id, 'Đã gỡ khỏi danh sách quản lý');
    showToast(`Đã xóa máy ${id}`, 'info');
  }

  async function openRelayConfigModal() {
    if (typeof Swal === 'undefined') return;
    const { value } = await Swal.fire({
      title: 'Cấu hình Kết nối LAN / Internet & Agent',
      width: 620,
      html: `
        <div class="text-left text-xs space-y-3">
          <div class="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
            <div>
              <label class="font-bold text-slate-700">Địa chỉ Remote Relay Server (LAN ws:// hoặc Internet wss://)</label>
              <input id="rc-cfg-url" value="${esc(state.relayUrl)}" class="w-full mt-1 px-2.5 py-2 rounded-lg border border-slate-300 font-mono text-xs">
            </div>
            <div>
              <label class="font-bold text-slate-700">Security Admin Token (Bearer / Zero-Trust)</label>
              <input id="rc-cfg-token" type="password" value="${esc(state.relayToken)}" class="w-full mt-1 px-2.5 py-2 rounded-lg border border-slate-300 font-mono text-xs">
            </div>
          </div>
          <div class="p-3 rounded-xl bg-blue-50/70 border border-blue-200 space-y-1.5 text-[11px] text-slate-700">
            <div class="flex items-center justify-between gap-2">
              <span class="font-extrabold text-[#12345A]"><i class="fa-solid fa-server mr-1 text-[#1976D2]"></i> Triển khai thực tế cho 4 phòng (104 máy):</span>
              <button type="button" onclick="window.remoteControlManager.downloadAgentConfigJson()" class="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-[10.5px] cursor-pointer">
                <i class="fa-solid fa-download mr-1"></i>Tải agent-config.json
              </button>
            </div>
            <p>1. Trên máy chủ quản trị: chạy <code>Chay_Remote_Server.bat</code> (mở cổng Firewall TCP <code>3090</code> &amp; UDP <code>3091</code>).</p>
            <p>2. Tải tệp <code>agent-config.json</code> đè vào thư mục <code>remote-agent/</code> rồi chép qua USB/LAN lên 104 máy và chạy <strong><code>Cai_Dat_Agent_104_May.bat</code></strong> (tự khởi chạy ngầm cùng Windows &amp; tự nhận diện PM1–PM4).</p>
            <p>3. Để điều khiển từ nhà qua <strong>Internet</strong>: chạy <code>cloudflared tunnel --url http://localhost:3090</code> và dán URL <code>wss://...</code> vào ô trên.</p>
          </div>
        </div>
      `,
      showCancelButton: true,
      confirmButtonText: 'Lưu & Kết nối ngay',
      cancelButtonText: 'Đóng',
      confirmButtonColor: '#1976D2',
      preConfirm: () => ({
        url: document.getElementById('rc-cfg-url').value.trim(),
        token: document.getElementById('rc-cfg-token').value.trim()
      })
    });

    if (!value || !value.url) return;
    state.relayUrl = value.url;
    state.relayToken = value.token;
    savePersisted();
    connectRelay(false);
  }

  // ============================================================================
  // 9. API CÔNG KHAI CHO GIAO DIỆN (window.remoteControlManager)
  // ============================================================================

  window.remoteControlManager = {
    initAndRender() {
      if (!state.initialized) {
        loadPersisted();
        rebuildMachinesList();
        state.initialized = true;
        startBackgroundLoops();
        // Thử kết nối nhẹ nhàng tới Relay Server cục bộ nếu đang chạy ở localhost
        if (/^(localhost|127\.0\.0\.1)$/i.test(window.location.hostname)) {
          connectRelay(true);
        }
      } else {
        rebuildMachinesList();
      }
      renderMainLayout();
    },

    setFilter(key, val) {
      state.filters[key] = val;
      if (key === 'room') renderRoomQuickTabs();
      renderFleet();
    },

    selectRoomTab(roomId) {
      state.filters.room = roomId;
      const sel = document.getElementById('rc-filter-room');
      if (sel) sel.value = roomId;
      renderRoomQuickTabs();
      renderFleet();
    },

    runRoomBatchAction,
    downloadAgentConfigJson,

    setListViewMode(mode) {
      state.listViewMode = mode;
      const gBtn = document.getElementById('rc-view-grid-btn');
      const tBtn = document.getElementById('rc-view-table-btn');
      if (gBtn && tBtn) {
        gBtn.className = mode === 'grid' ? 'px-2.5 py-1.5 rounded-lg text-xs font-bold bg-white text-[#1976D2] shadow-2xs cursor-pointer' : 'px-2.5 py-1.5 rounded-lg text-xs font-bold text-slate-500 hover:text-slate-800 cursor-pointer';
        tBtn.className = mode === 'table' ? 'px-2.5 py-1.5 rounded-lg text-xs font-bold bg-white text-[#1976D2] shadow-2xs cursor-pointer' : 'px-2.5 py-1.5 rounded-lg text-xs font-bold text-slate-500 hover:text-slate-800 cursor-pointer';
      }
      renderFleet();
    },

    connectSession,
    disconnectSession,
    disconnectAllSessions,
    openQuickMultiConnect,
    openLanDiscoveryModal,
    openComputerFormModal,
    deleteComputer,
    openRelayConfigModal,
    _addDiscoveredHost,

    focusSession(id) {
      if (!state.sessions.has(id)) return;
      state.activeSessionId = id;
      state.consoleViewMode = 'single';
      renderConsoleUI();
    },

    disconnectActiveSession() {
      if (state.activeSessionId) disconnectSession(state.activeSessionId);
    },

    toggleConsoleViewMode() {
      state.consoleViewMode = state.consoleViewMode === 'single' ? 'multiwall' : 'single';
      renderConsoleUI();
    },

    toggleControlPermission() {
      const sess = state.sessions.get(state.activeSessionId);
      const m = state.machines.find((x) => x.id === state.activeSessionId);
      if (!sess || !m) return;
      sess.controlGranted = !sess.controlGranted;
      if (m.liveAgent) {
        sendRelay({ type: 'set_control_permission', agentId: m.id, granted: sess.controlGranted });
      }
      addAudit(
        sess.controlGranted ? 'GRANT_CONTROL' : 'REVOKE_CONTROL',
        m.id,
        sess.controlGranted ? 'Cho phép điều khiển chuột & bàn phím' : 'Chuyển về chế độ Chỉ xem'
      );
      renderConsoleUI();
    },

    updateStreamSettings() {
      const sess = state.sessions.get(state.activeSessionId);
      const m = state.machines.find((x) => x.id === state.activeSessionId);
      if (!sess || !m) return;
      sess.resolution = document.getElementById('rc-select-resolution')?.value || '720p';
      sess.quality = Number(document.getElementById('rc-select-quality')?.value || 65);
      if (m.liveAgent) {
        sendRelay({ type: 'stream_config', agentId: m.id, resolution: sess.resolution, quality: sess.quality, fps: 5 });
      }
      updateMetricsBadge(sess, m);
      showToast(`Đã áp dụng ${sess.resolution} • Chất lượng ${sess.quality}%`, 'info');
    },

    async sendQuickAction(action) {
      const sess = state.sessions.get(state.activeSessionId);
      const m = state.machines.find((x) => x.id === state.activeSessionId);
      if (!sess || !m) return;
      if (!sess.controlGranted) {
        showToast('Vui lòng bật "Cấp quyền Điều khiển" trước khi gửi lệnh hệ thống!', 'warning');
        return;
      }

      if (action === 'lock') {
        sess.locked = !sess.locked;
        if (m.liveAgent) sendRelay({ type: 'remote_action', agentId: m.id, action: 'lock' });
        addAudit('REMOTE_LOCK', m.id, sess.locked ? 'Khóa màn hình máy trạm' : 'Mở khóa mô phỏng');
        drawSingleSessionCanvas();
      } else if (action === 'ctrl_alt_del') {
        sess.terminalLines.push('[System] Đã gửi tín hiệu bảo mật SAS (Ctrl + Alt + Del) tới máy trạm.');
        addAudit('SEND_SAS', m.id, 'Ctrl+Alt+Del');
        drawSingleSessionCanvas();
      } else if (action === 'notify') {
        const { value: msg } = await Swal.fire({
          title: `Gửi thông báo tới ${m.id}`,
          input: 'text',
          inputValue: 'Kỹ thuật viên TNUS đang hỗ trợ kiểm tra máy tính từ xa.',
          showCancelButton: true,
          confirmButtonText: 'Gửi ngay',
          cancelButtonText: 'Hủy'
        });
        if (msg) {
          if (m.liveAgent) sendRelay({ type: 'remote_action', agentId: m.id, action: 'notify', payload: msg });
          sess.terminalLines.push(`[Hỗ trợ KT -> Màn hình]: "${msg}"`);
          addAudit('SEND_NOTICE', m.id, msg);
          drawSingleSessionCanvas();
        }
      } else if (action === 'diag') {
        if (m.liveAgent) {
          sendRelay({ type: 'remote_action', agentId: m.id, action: 'cmd_diag', payload: 'ipconfig' });
        } else {
          runSimulatedCommand(sess, m, 'ipconfig');
          runSimulatedCommand(sess, m, 'status');
          runSimulatedCommand(sess, m, 'tasklist');
        }
        addAudit('REMOTE_DIAGNOSTICS', m.id, 'Chẩn đoán mạng & tiến trình');
        drawSingleSessionCanvas();
      }
    },

    captureScreenshot() {
      const canvas = document.getElementById('rc-remote-canvas');
      if (!canvas || !state.activeSessionId) return;
      const a = document.createElement('a');
      a.href = canvas.toDataURL('image/png');
      a.download = `TNUS_Remote_${state.activeSessionId}_${Date.now()}.png`;
      a.click();
      addAudit('SCREENSHOT', state.activeSessionId, 'Tải ảnh chụp màn hình PNG');
      showToast(`Đã lưu ảnh chụp màn hình ${state.activeSessionId}!`);
    },

    toggleFullscreen() {
      const el = document.getElementById('rc-console-wrapper');
      if (!el) return;
      if (!document.fullscreenElement) {
        if (el.requestFullscreen) el.requestFullscreen().catch(() => {});
      } else {
        if (document.exitFullscreen) document.exitFullscreen().catch(() => {});
      }
    }
  };
})();

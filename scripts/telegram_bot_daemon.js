/**
 * BOT TELEGRAM TƯƠNG TÁC TRỰC TIẾP — PHÒNG MÁY TÍNH TNUS (v2.0 PRODUCTION)
 * Khoa Toán - Tin • Trường Đại học Khoa học (TNUS)
 *
 * Tính năng:
 * - Hỗ trợ nhiều người nhận / nhóm cùng lúc (tự động thêm Chat ID vào .env.telegram, không ghi đè)
 * - Nút bấm tương tác trực tiếp (Inline Keyboard) ngay trong khung chat Telegram
 * - Tra cứu lịch thực tế: /homnay, /ngaymai, /sapdienra, /pm1../pm4
 * - Tra cứu tình trạng 104 máy & sự cố trực tiếp từ Supabase Postgres: /trangthai, /suco
 */

const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT_DIR = path.resolve(__dirname, '..');
const ENV_FILE = path.join(ROOT_DIR, '.env.telegram');

const SUPABASE_URL = process.env.SUPABASE_URL || 'https://pjsglgmrlokhtfjwnshi.supabase.co';
const SUPABASE_KEY =
  process.env.SUPABASE_PUBLISHABLE_KEY || 'sb_publishable_2SO1rQkw4zUt835-aqsVhA_ICFKbqe1';

function loadEnv() {
  const cfg = {
    token: process.env.TELEGRAM_BOT_TOKEN || '',
    chatIds: (process.env.TELEGRAM_CHAT_ID || '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean),
  };
  if (fs.existsSync(ENV_FILE)) {
    fs.readFileSync(ENV_FILE, 'utf8')
      .split(/\r?\n/)
      .forEach((line) => {
        const m = line.trim().match(/^([A-Z0-9_]+)\s*=\s*(.*)$/);
        if (!m) return;
        const val = m[2].trim().replace(/^["']|["']$/g, '');
        if (m[1] === 'TELEGRAM_BOT_TOKEN' && !cfg.token) cfg.token = val;
        if (m[1] === 'TELEGRAM_CHAT_ID' && val) {
          val
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean)
            .forEach((id) => {
              if (!cfg.chatIds.includes(id)) cfg.chatIds.push(id);
            });
        }
      });
  }
  return cfg;
}

function registerChatId(token, newChatId) {
  const cfg = loadEnv();
  const idStr = String(newChatId).trim();
  if (idStr && !cfg.chatIds.includes(idStr)) {
    cfg.chatIds.push(idStr);
    fs.writeFileSync(
      ENV_FILE,
      `TELEGRAM_BOT_TOKEN=${token}\nTELEGRAM_CHAT_ID=${cfg.chatIds.join(',')}\n`,
      'utf8'
    );
  }
  return cfg.chatIds;
}

function formatDateISO(d) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function formatDateVN(iso) {
  const [y, m, d] = iso.split('-');
  return `${d}/${m}/${y}`;
}

function esc(s) {
  return String(s || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function loadAllValidSchedules() {
  const code = fs.readFileSync(path.join(ROOT_DIR, 'js', 'data.js'), 'utf8');
  const sb = { window: {}, console };
  vm.createContext(sb);
  vm.runInContext(code + '\nwindow.__S = INITIAL_SCHEDULES;', sb);
  return (sb.window.__S || []).filter((s) => {
    if (!s || !s.date) return false;
    const isExam = s.type === 'Thi kết thúc học phần' || String(s.id || '').startsWith('EXAM-');
    if (!isExam) {
      if (/vũ\s*thị\s*phương/i.test(String(s.lecturer || ''))) return false;
      if (/tin\s*(học\s*)?đại\s*cương/i.test(String(s.subject || ''))) return false;
      const m = String(s.note || '').match(/(\d{2})\/(\d{2})\/(\d{4})\s*[-–]\s*(\d{2})\/(\d{2})\/(\d{4})/);
      if (m) {
        const courseEnd = `${m[6]}-${m[5]}-${m[4]}`;
        if (s.date > courseEnd) return false;
      }
    }
    return true;
  });
}

function getSchedulesForDate(targetDate, roomFilter = null) {
  return loadAllValidSchedules()
    .filter((s) => s.date === targetDate && (!roomFilter || s.labId === roomFilter))
    .sort(
      (a, b) =>
        String(a.labId).localeCompare(String(b.labId)) ||
        String(a.startTime || a.shift).localeCompare(String(b.startTime || b.shift))
    );
}

function formatScheduleHtml(targetDate, items, titlePrefix = '') {
  const vn = formatDateVN(targetDate);
  if (items.length === 0) {
    return (
      `📅 <b>${titlePrefix}LỊCH THI - THỰC HÀNH TNUS (${vn})</b>\n\n` +
      `✅ Không có ca thi / thực hành nào.\n` +
      `🌐 <a href="https://phutnvn.github.io/tnus-computer-lab/">Mở hệ thống phòng máy</a>`
    );
  }
  const byRoom = new Map();
  items.forEach((s) => {
    if (!byRoom.has(s.labId)) byRoom.set(s.labId, []);
    byRoom.get(s.labId).push(s);
  });
  const lines = [
    `📅 <b>${titlePrefix}LỊCH THI - THỰC HÀNH TNUS (${vn})</b>`,
    `Tổng: <b>${items.length} ca</b>`,
    `━━━━━━━━━━━━━━━━━━━━`,
  ];
  for (const r of ['PM1', 'PM2', 'PM3', 'PM4']) {
    const arr = byRoom.get(r) || [];
    if (!arr.length) continue;
    lines.push(`\n🖥 <b>${r} (${arr.length} ca)</b>`);
    arr.forEach((s, i) => {
      const time = esc(s.shift || `${s.startTime || ''} - ${s.endTime || ''}`);
      const sv = s.studentCount ? ` (${s.studentCount} SV)` : '';
      lines.push(`  ${i + 1}. <code>${time}</code> | <b>${esc(s.subject)}</b>${sv}`);
    });
  }
  lines.push(`\n🌐 <a href="https://phutnvn.github.io/tnus-computer-lab/">Xem chi tiết & Phòng máy 3D</a>`);
  return lines.join('\n');
}

function formatUpcomingSummaryHtml(todayISO) {
  const upcoming = loadAllValidSchedules()
    .filter((s) => s.date >= todayISO)
    .sort((a, b) => a.date.localeCompare(b.date));
  if (upcoming.length === 0) {
    return `🔜 <b>CÁC NGÀY SẮP DIỄN RA</b>\n\n✅ Hiện không còn lịch thi / thực hành sắp tới.`;
  }
  const byDate = new Map();
  upcoming.forEach((s) => {
    if (!byDate.has(s.date)) byDate.set(s.date, { total: 0, rooms: new Set() });
    const entry = byDate.get(s.date);
    entry.total++;
    entry.rooms.add(s.labId);
  });
  const lines = [
    `🔜 <b>TỔNG HỢP LỊCH SẮP DIỄN RA (từ ${formatDateVN(todayISO)})</b>`,
    `Tổng cộng: <b>${upcoming.length} ca</b> trong <b>${byDate.size} ngày</b>`,
    `━━━━━━━━━━━━━━━━━━━━`,
  ];
  for (const [d, info] of byDate.entries()) {
    const roomsStr = Array.from(info.rooms).sort().join(', ');
    lines.push(`• <b>${formatDateVN(d)}</b>: <b>${info.total} ca</b> (${roomsStr})`);
  }
  lines.push(`\n🌐 <a href="https://phutnvn.github.io/tnus-computer-lab/">Mở cổng Lịch Thi - Thực hành</a>`);
  return lines.join('\n');
}

async function fetchSupabaseLabStatusHtml() {
  try {
    const headers = { apikey: SUPABASE_KEY, Authorization: `Bearer ${SUPABASE_KEY}` };
    const [compRes, incRes] = await Promise.all([
      fetch(`${SUPABASE_URL}/rest/v1/lab_computers?select=room_id,status,inventoried`, { headers }),
      fetch(`${SUPABASE_URL}/rest/v1/lab_incidents?select=id,computer_id,room_id,title,kanban_stage&kanban_stage=neq.done`, { headers }),
    ]);
    const comps = await compRes.json();
    const incs = await incRes.json();
    if (!Array.isArray(comps)) throw new Error('Không đọc được dữ liệu Supabase');

    const lines = [
      `🖥 <b>TRẠNG THÁI 104 MÁY TÍNH (SUPABASE LIVE)</b>`,
      `━━━━━━━━━━━━━━━━━━━━`,
    ];
    for (const r of ['PM1', 'PM2', 'PM3', 'PM4']) {
      const rc = comps.filter((c) => c.room_id === r);
      const err = rc.filter((c) => c.status === 'error').length;
      const mnt = rc.filter((c) => c.status === 'maintenance').length;
      const inv = rc.filter((c) => c.inventoried).length;
      lines.push(`• <b>${r}</b> (${rc.length} máy): Lỗi <b>${err}</b> | Bảo trì <b>${mnt}</b> | Đã kiểm kê <b>${inv}/${rc.length}</b>`);
    }
    const openIncs = Array.isArray(incs) ? incs : [];
    lines.push(`\n🚨 Phiếu sự cố đang mở: <b>${openIncs.length}</b>`);
    openIncs.slice(0, 5).forEach((i, idx) => {
      lines.push(`  ${idx + 1}. <code>${esc(i.computer_id)}</code> — ${esc(i.title)}`);
    });
    lines.push(`\n🌐 <a href="https://phutnvn.github.io/tnus-computer-lab/3d/">Mở Phòng máy 3D</a>`);
    return lines.join('\n');
  } catch (err) {
    return `⚠️ Không thể kết nối Supabase lúc này: ${esc(err.message)}`;
  }
}

const MAIN_KEYBOARD = {
  inline_keyboard: [
    [
      { text: '📅 Lịch hôm nay', callback_data: 'cmd_homnay' },
      { text: '🗓 Lịch ngày mai', callback_data: 'cmd_ngaymai' },
    ],
    [
      { text: '🔜 Các ngày sắp tới', callback_data: 'cmd_sapdienra' },
      { text: '🖥 Trạng thái 104 máy', callback_data: 'cmd_trangthai' },
    ],
    [
      { text: 'PM1', callback_data: 'cmd_pm1' },
      { text: 'PM2', callback_data: 'cmd_pm2' },
      { text: 'PM3', callback_data: 'cmd_pm3' },
      { text: 'PM4', callback_data: 'cmd_pm4' },
    ],
  ],
};

async function sendText(token, chatId, html, replyMarkup = undefined) {
  const chunks = [];
  if (html.length <= 3900) {
    chunks.push(html);
  } else {
    const parts = html.split('\n\n');
    let cur = '';
    for (const p of parts) {
      if ((cur + '\n\n' + p).length > 3800 && cur) {
        chunks.push(cur);
        cur = p;
      } else {
        cur = cur ? `${cur}\n\n${p}` : p;
      }
    }
    if (cur) chunks.push(cur);
  }
  for (let i = 0; i < chunks.length; i++) {
    const body = {
      chat_id: chatId,
      text: chunks[i],
      parse_mode: 'HTML',
      disable_web_page_preview: true,
    };
    if (replyMarkup && i === chunks.length - 1) {
      body.reply_markup = replyMarkup;
    }
    await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
  }
}

async function handleCommand(token, chatId, cmd) {
  const today = new Date();
  const tomorrow = new Date();
  tomorrow.setDate(today.getDate() + 1);
  const todayISO = formatDateISO(today);
  const tomorrowISO = formatDateISO(tomorrow);

  if (cmd === '/start' || cmd === '/trogiup' || cmd === 'cmd_help') {
    const allIds = registerChatId(token, chatId);
    await sendText(
      token,
      chatId,
      `✅ <b>Kết nối thành công Bot Phòng máy tính TNUS!</b>\n` +
        `🆔 Chat ID: <code>${chatId}</code> (đang đăng ký: ${allIds.length} kênh nhận lịch tự động <b>17:30 hằng ngày</b>).\n\n` +
        `👇 Bấm trực tiếp các nút bên dưới để tra cứu nhanh:`,
      MAIN_KEYBOARD
    );
    return;
  }

  if (cmd === '/homnay' || cmd === 'cmd_homnay') {
    const items = getSchedulesForDate(todayISO);
    await sendText(token, chatId, formatScheduleHtml(todayISO, items, 'HÔM NAY — '), MAIN_KEYBOARD);
    return;
  }

  if (cmd === '/ngaymai' || cmd === 'cmd_ngaymai') {
    const items = getSchedulesForDate(tomorrowISO);
    await sendText(token, chatId, formatScheduleHtml(tomorrowISO, items, 'NGÀY MAI — '), MAIN_KEYBOARD);
    return;
  }

  if (cmd === '/sapdienra' || cmd === 'cmd_sapdienra') {
    await sendText(token, chatId, formatUpcomingSummaryHtml(todayISO), MAIN_KEYBOARD);
    return;
  }

  if (cmd === '/trangthai' || cmd === '/suco' || cmd === 'cmd_trangthai') {
    const statusHtml = await fetchSupabaseLabStatusHtml();
    await sendText(token, chatId, statusHtml, MAIN_KEYBOARD);
    return;
  }

  const pmMatch = cmd.match(/^(?:\/|cmd_)(pm[1-4])/i);
  if (pmMatch) {
    const room = pmMatch[1].toUpperCase();
    const items = getSchedulesForDate(tomorrowISO, room);
    await sendText(token, chatId, formatScheduleHtml(tomorrowISO, items, `${room} NGÀY MAI — `), MAIN_KEYBOARD);
    return;
  }

  await sendText(
    token,
    chatId,
    `🤖 <b>Bot Phòng máy TNUS</b> sẵn sàng! Hãy chọn nhanh chức năng bên dưới:`,
    MAIN_KEYBOARD
  );
}

async function runBot() {
  const cfg = loadEnv();
  if (!cfg.token) {
    console.error('❌ Thiếu TELEGRAM_BOT_TOKEN trong .env.telegram');
    process.exit(1);
  }

  // Xóa webhook cũ nếu có để đảm bảo polling hoạt động ổn định
  await fetch(`https://api.telegram.org/bot${cfg.token}/deleteWebhook`).catch(() => {});

  // Đăng ký danh sách lệnh hiển thị trên menu Telegram
  await fetch(`https://api.telegram.org/bot${cfg.token}/setMyCommands`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      commands: [
        { command: 'start', description: 'Kích hoạt nhận lịch tự động 17:30 & mở menu' },
        { command: 'homnay', description: 'Xem lịch Thi - Thực hành hôm nay' },
        { command: 'ngaymai', description: 'Xem lịch Thi - Thực hành ngày mai' },
        { command: 'sapdienra', description: 'Tổng hợp các ngày có lịch sắp diễn ra' },
        { command: 'trangthai', description: 'Xem trạng thái 104 máy & sự cố từ Supabase' },
        { command: 'pm1', description: 'Lịch ngày mai phòng PM1' },
        { command: 'pm2', description: 'Lịch ngày mai phòng PM2' },
        { command: 'pm3', description: 'Lịch ngày mai phòng PM3' },
        { command: 'pm4', description: 'Lịch ngày mai phòng PM4' },
      ],
    }),
  });

  console.log(
    `🤖 [${new Date().toLocaleTimeString('vi-VN')}] Bot Telegram TNUS v2.0 đang chạy (${cfg.chatIds.length} Chat ID đã đăng ký: ${cfg.chatIds.join(', ') || 'chưa có'})...`
  );
  let offset = 0;

  while (true) {
    try {
      const res = await fetch(
        `https://api.telegram.org/bot${cfg.token}/getUpdates?timeout=25&offset=${offset}`
      );
      const data = await res.json();
      if (data.ok && Array.isArray(data.result)) {
        for (const u of data.result) {
          offset = u.update_id + 1;

          // Xử lý bấm nút Inline Keyboard
          if (u.callback_query && u.callback_query.message?.chat?.id) {
            const cbId = u.callback_query.id;
            const chatId = String(u.callback_query.message.chat.id);
            const cbData = String(u.callback_query.data || '');
            fetch(`https://api.telegram.org/bot${cfg.token}/answerCallbackQuery`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ callback_query_id: cbId }),
            }).catch(() => {});
            await handleCommand(cfg.token, chatId, cbData);
            continue;
          }

          const msg = u.message;
          if (!msg || !msg.chat || !msg.text) continue;
          const chatId = String(msg.chat.id);
          const cmd = msg.text.trim().split(/\s+/)[0].replace(/@\w+$/, '').toLowerCase();
          registerChatId(cfg.token, chatId);
          await handleCommand(cfg.token, chatId, cmd);
        }
      }
    } catch {
      await new Promise((r) => setTimeout(r, 3000));
    }
  }
}

runBot();

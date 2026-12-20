/**
 * GỬI LỊCH THI - THỰC HÀNH PHÒNG MÁY TNUS TỰ ĐỘNG QUA TELEGRAM BOT
 * Khoa Toán - Tin • Trường Đại học Khoa học (TNUS)
 *
 * Cách dùng:
 *   node scripts/send_telegram_schedule.js                 -> Gửi lịch NGÀY MAI
 *   node scripts/send_telegram_schedule.js --today         -> Gửi lịch HÔM NAY
 *   node scripts/send_telegram_schedule.js --date 2026-12-19
 *   node scripts/send_telegram_schedule.js --get-chat-id   -> Tự động tìm Chat ID sau khi bạn nhắn /start cho bot
 *
 * Cấu hình bảo mật (KHÔNG commit lên Git):
 *   Lưu TELEGRAM_BOT_TOKEN và TELEGRAM_CHAT_ID vào tệp .env.telegram ở thư mục gốc dự án
 *   hoặc đặt biến môi trường TELEGRAM_BOT_TOKEN / TELEGRAM_CHAT_ID.
 */

const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT_DIR = path.resolve(__dirname, '..');
const ENV_FILE = path.join(ROOT_DIR, '.env.telegram');

function loadTelegramEnv() {
  const cfg = {
    token: process.env.TELEGRAM_BOT_TOKEN || '',
    chatId: process.env.TELEGRAM_CHAT_ID || '',
  };
  if (fs.existsSync(ENV_FILE)) {
    const raw = fs.readFileSync(ENV_FILE, 'utf8');
    raw.split(/\r?\n/).forEach((line) => {
      const m = line.trim().match(/^([A-Z0-9_]+)\s*=\s*(.+)$/);
      if (!m) return;
      const key = m[1];
      const val = m[2].trim().replace(/^["']|["']$/g, '');
      if (key === 'TELEGRAM_BOT_TOKEN' && !cfg.token) cfg.token = val;
      if (key === 'TELEGRAM_CHAT_ID' && !cfg.chatId) cfg.chatId = val;
    });
  }
  return cfg;
}

function formatDateISO(d) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function formatDateVN(iso) {
  const [y, m, d] = iso.split('-');
  return `${d}/${m}/${y}`;
}

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function loadSchedulesForDate(targetDate) {
  const dataCode = fs.readFileSync(path.join(ROOT_DIR, 'js', 'data.js'), 'utf8');
  const sb = { window: {}, console };
  vm.createContext(sb);
  vm.runInContext(dataCode + '\nwindow.__S = INITIAL_SCHEDULES;', sb);
  const all = sb.window.__S || [];

  return all
    .filter((s) => {
      if (!s || s.date !== targetDate) return false;
      const isExam = s.type === 'Thi kết thúc học phần' || String(s.id || '').startsWith('EXAM-');
      if (!isExam) {
        if (/vũ\s*thị\s*phương/i.test(String(s.lecturer || ''))) return false;
        if (/tin\s*(học\s*)?đại\s*cương/i.test(String(s.subject || ''))) return false;
        const m = String(s.note || '').match(/(\d{2})\/(\d{2})\/(\d{4})\s*[-–]\s*(\d{2})\/(\d{2})\/(\d{4})/);
        if (m) {
          const courseEnd = `${m[6]}-${m[5]}-${m[4]}`;
          if (targetDate > courseEnd) return false;
        }
      }
      return true;
    })
    .sort(
      (a, b) =>
        String(a.labId || '').localeCompare(String(b.labId || '')) ||
        String(a.startTime || a.shift || '').localeCompare(String(b.startTime || b.shift || ''))
    );
}

function buildTelegramMessages(targetDate, items) {
  const vnDate = formatDateVN(targetDate);
  if (items.length === 0) {
    return [
      `📅 <b>LỊCH THI - THỰC HÀNH PHÒNG MÁY TNUS</b>\n` +
        `🗓 Ngày: <b>${vnDate}</b>\n\n` +
        `✅ Không có ca thi / thực hành nào tại 4 phòng PM1–PM4.\n\n` +
        `🌐 <a href="https://phutnvn.github.io/tnus-computer-lab/">Mở hệ thống quản lý phòng máy</a>`,
    ];
  }

  const byRoom = new Map();
  items.forEach((s) => {
    const r = s.labId || 'PM1';
    if (!byRoom.has(r)) byRoom.set(r, []);
    byRoom.get(r).push(s);
  });

  const blocks = [];
  blocks.push(
    `📅 <b>LỊCH THI - THỰC HÀNH PHÒNG MÁY TNUS</b>\n` +
      `🗓 Ngày: <b>${vnDate}</b> • Tổng: <b>${items.length} ca</b> (4 phòng PM1–PM4)\n` +
      `━━━━━━━━━━━━━━━━━━━━`
  );

  for (const room of ['PM1', 'PM2', 'PM3', 'PM4']) {
    const rItems = byRoom.get(room) || [];
    if (rItems.length === 0) continue;
    const lines = [`\n🖥 <b>${room} (${rItems.length} ca)</b>`];
    rItems.forEach((s, i) => {
      const time = escapeHtml(s.shift || `${s.startTime || ''} - ${s.endTime || ''}`);
      const subj = escapeHtml(s.subject || '');
      const cls = s.className ? ` • ${escapeHtml(s.className)}` : '';
      const sv = s.studentCount ? ` (${s.studentCount} SV)` : '';
      const lect = s.lecturer ? ` — <i>${escapeHtml(s.lecturer)}</i>` : '';
      lines.push(`  ${i + 1}. <code>${time}</code> | <b>${subj}</b>${cls}${sv}${lect}`);
    });
    blocks.push(lines.join('\n'));
  }

  blocks.push(
    `\n━━━━━━━━━━━━━━━━━━━━\n` +
      `🌐 <a href="https://phutnvn.github.io/tnus-computer-lab/">Xem chi tiết & Phòng máy 3D</a>\n` +
      `🏫 Khoa Toán - Tin • Trường Đại học Khoa học (TNUS)`
  );

  // Tự động chia nhỏ nếu vượt giới hạn 4000 ký tự của Telegram
  const chunks = [];
  let current = '';
  for (const b of blocks) {
    if ((current + '\n' + b).length > 3800 && current) {
      chunks.push(current.trim());
      current = b;
    } else {
      current = current ? `${current}\n${b}` : b;
    }
  }
  if (current) chunks.push(current.trim());
  return chunks;
}

async function getChatIds(token) {
  const res = await fetch(`https://api.telegram.org/bot${token}/getUpdates`);
  const data = await res.json();
  if (!data.ok) {
    throw new Error(`Telegram API lỗi: ${data.description || 'Unknown'}`);
  }
  const chats = new Map();
  (data.result || []).forEach((u) => {
    const chat = u.message?.chat || u.my_chat_member?.chat || u.channel_post?.chat;
    if (chat && chat.id) {
      chats.set(String(chat.id), {
        id: String(chat.id),
        type: chat.type,
        title: chat.title || `${chat.first_name || ''} ${chat.last_name || ''}`.trim() || chat.username || '',
      });
    }
  });
  return Array.from(chats.values());
}

async function sendTelegramMessage(token, chatId, htmlText) {
  const res = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      chat_id: chatId,
      text: htmlText,
      parse_mode: 'HTML',
      disable_web_page_preview: true,
    }),
  });
  const data = await res.json();
  if (!data.ok) {
    throw new Error(`Gửi Telegram thất bại: ${data.description || JSON.stringify(data)}`);
  }
  return data.result;
}

async function main() {
  const args = process.argv.slice(2);
  const cfg = loadTelegramEnv();

  if (!cfg.token) {
    console.error('❌ Thiếu TELEGRAM_BOT_TOKEN. Hãy cấu hình trong tệp .env.telegram hoặc biến môi trường.');
    process.exit(1);
  }

  if (args.includes('--get-chat-id')) {
    const chats = await getChatIds(cfg.token);
    if (chats.length === 0) {
      console.log('⚠️ Chưa thấy tin nhắn nào. Hãy mở Telegram, tìm bot của bạn và bấm Start (/start), sau đó chạy lại.');
    } else {
      console.log('✅ Danh sách Chat ID tìm thấy:');
      chats.forEach((c) => console.log(`  - Chat ID: ${c.id} | Loại: ${c.type} | Tên: ${c.title}`));
    }
    return;
  }

  const chatIds = String(cfg.chatId || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

  if (chatIds.length === 0) {
    console.error('❌ Thiếu TELEGRAM_CHAT_ID. Chạy kèm --get-chat-id hoặc nhắn /start tới @tnus_lab_schedule_bot.');
    process.exit(1);
  }

  let targetDate;
  const dateIdx = args.indexOf('--date');
  if (dateIdx >= 0 && args[dateIdx + 1]) {
    targetDate = args[dateIdx + 1];
  } else {
    const d = new Date();
    if (!args.includes('--today')) d.setDate(d.getDate() + 1);
    targetDate = formatDateISO(d);
  }

  const items = loadSchedulesForDate(targetDate);
  const messages = buildTelegramMessages(targetDate, items);

  for (const chatId of chatIds) {
    for (let i = 0; i < messages.length; i++) {
      const sent = await sendTelegramMessage(cfg.token, chatId, messages[i]);
      console.log(
        `✅ Đã gửi phần ${i + 1}/${messages.length} tới Chat ID ${chatId} (message_id=${sent.message_id}) cho ngày ${targetDate} (${items.length} ca).`
      );
    }
  }
}

main().catch((err) => {
  console.error('❌ Lỗi:', err.message);
  process.exit(1);
});

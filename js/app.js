/**
 * MAIN APP CONTROLLER - HỆ THỐNG MÔ PHỎNG PHÒNG MÁY TÍNH TNUS
 * Điều hướng SPA, Quản lý State, LocalStorage, Modal tương tác máy tính, Xuất Excel/JSON
 */

const STORAGE_KEY = 'tnus_lab_simulation_data_v11';

// Khởi tạo State toàn cục
window.appState = {
  labs: [],
  computers: [],
  schedules: [],
  maintenance: [],
  users: [],
  currentUser: null,
  activityLogs: [],
  currentTab: 'dashboard'
};

// Lưu state vào LocalStorage
window.saveStateToLocalStorage = function() {
  try {
    const dataToSave = {
      labs: window.appState.labs,
      computers: window.appState.computers,
      schedules: window.appState.schedules,
      completedCourses: window.appState.completedCourses || [],
      maintenance: window.appState.maintenance,
      users: window.appState.users,
      deletedUserIds: window.appState.deletedUserIds || [],
      roles: window.appState.roles,
      rolePermissions: window.appState.rolePermissions,
      currentUser: window.appState.currentUser,
      activityLogs: window.appState.activityLogs
    };
    localStorage.setItem(STORAGE_KEY, JSON.stringify(dataToSave));
  } catch (err) {
    console.error('Lỗi khi lưu LocalStorage:', err);
  }
};

// Tải state từ LocalStorage hoặc khởi tạo mặc định
function loadState() {
  const saved = localStorage.getItem(STORAGE_KEY);
  if (saved) {
    try {
      const parsed = JSON.parse(saved);
      // Luôn đồng bộ danh mục phòng chuẩn mới nhất từ INITIAL_LABS (Tầng 5, Nhà A1)
      window.appState.labs = INITIAL_LABS;
      window.appState.computers = parsed.computers || INITIAL_COMPUTERS;
      window.appState.schedules = parsed.schedules || INITIAL_SCHEDULES;
      // Luôn tự động đồng bộ đầy đủ lịch thực hành học kỳ và tuần hiện tại theo dữ liệu đào tạo đưa lên
      if (!Array.isArray(window.appState.schedules) || window.appState.schedules.length === 0) {
        window.appState.schedules = [...INITIAL_SCHEDULES];
      } else {
        // Tự động bổ sung các ca học còn thiếu từ INITIAL_SCHEDULES (Tuần 13, 14, 15, 16, 17)
        const existingIds = new Set(window.appState.schedules.map(s => s.id));
        const missingFromInit = INITIAL_SCHEDULES.filter(s => !existingIds.has(s.id));
        if (missingFromInit.length > 0) {
          window.appState.schedules = window.appState.schedules.concat(missingFromInit);
        }
      }

      // Đảm bảo tuần hiện hành luôn có lịch thực hành tự động cập nhật
      const now = new Date();
      const curToday = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
      const curMonday = typeof getMondayOfDateStr === 'function' ? getMondayOfDateStr(curToday) : '2026-11-23';
      const curSaturday = typeof addDaysToDate === 'function' ? addDaysToDate(curMonday, 5) : '2026-11-28';
      const hasCurrentWeekSchedule = window.appState.schedules.some(s => s.date >= curMonday && s.date <= curSaturday);

      if (!hasCurrentWeekSchedule && typeof generateWeekSchedulesFromBase === 'function') {
        const curWeekItems = generateWeekSchedulesFromBase(INITIAL_SCHEDULES, curMonday, 'AUTO');
        window.appState.schedules = window.appState.schedules.concat(curWeekItems);
      }

      // Tự động dọn bỏ các lịch giảng dạy thực hành đã kết thúc (GV Vũ Thị Phương, học phần Tin học đại cương) khỏi cache trình duyệt (giữ nguyên lịch thi EXAM-)
      if (Array.isArray(window.appState.schedules)) {
        window.appState.schedules = window.appState.schedules.filter(s => {
          const isExam = (s.type === 'Thi kết thúc học phần') || (s.id && String(s.id).startsWith('EXAM-'));
          if (isExam) return true;
          const isVuThiPhuong = /vũ\s*thị\s*phương/i.test(String(s.lecturer || ''));
          const isTinDaiCuong = /tin\s*(học\s*)?đại\s*cương/i.test(String(s.subject || ''));
          if (isVuThiPhuong || isTinDaiCuong) return false;
          return true;
        });
      }
      window.appState.completedCourses = Array.isArray(parsed.completedCourses) ? parsed.completedCourses : [];

      // Chuẩn hóa và nâng cấp toàn bộ ca học theo bảng Tiết học TNUS chuẩn thời gian thực (bảo toàn khung giờ riêng của ca thi)
      if (Array.isArray(window.appState.schedules)) {
        window.appState.schedules.forEach(s => {
          if (s.type === 'Thi kết thúc học phần' || (s.id && s.id.startsWith('EXAM-'))) {
            return;
          }
          if (typeof parseShiftTiming === 'function') {
            const timing = parseShiftTiming(s.shift || `${s.startTime || '07:00'} - ${s.endTime || '11:50'}`);
            s.shift = timing.shift;
            s.startTime = s.startTime || timing.startTime;
            s.endTime = s.endTime || timing.endTime;
            s.startPeriod = s.startPeriod || timing.startPeriod;
            s.endPeriod = s.endPeriod || timing.endPeriod;
          }
        });
      }
      window.appState.maintenance = parsed.maintenance || INITIAL_MAINTENANCE;

      // 1. Khởi tạo & đồng bộ danh sách 5 Vai trò chuẩn (SYSTEM_ROLES)
      window.appState.roles = [...SYSTEM_ROLES];

      // 2. Khởi tạo & nạp Ma trận phân quyền (ROLE_PERMISSIONS)
      window.appState.rolePermissions = Object.assign({}, JSON.parse(JSON.stringify(DEFAULT_ROLE_PERMISSIONS)), parsed.rolePermissions || {});
      // Admin luôn luôn có toàn quyền 42/42 chức năng trên toàn hệ thống
      window.appState.rolePermissions.admin = [...DEFAULT_ROLE_PERMISSIONS.admin];
      // Quản lý phòng máy luôn được đồng bộ đúng chuẩn quyền vận hành thiết bị, lịch & bảo trì
      window.appState.rolePermissions.lab_manager = [...DEFAULT_ROLE_PERMISSIONS.lab_manager];
      // Giảng viên luôn được đồng bộ đúng chuẩn quyền giảng dạy, đăng ký lịch & báo hỏng
      window.appState.rolePermissions.teacher = [...DEFAULT_ROLE_PERMISSIONS.teacher];
      // Sinh viên luôn được đồng bộ đúng chuẩn quyền tra cứu chỉ đọc
      window.appState.rolePermissions.student = [...DEFAULT_ROLE_PERMISSIONS.student];

      // 3. Đồng bộ danh sách tài khoản (USERS)
      window.appState.deletedUserIds = Array.isArray(parsed.deletedUserIds) ? parsed.deletedUserIds : [];
      const deletedSet = new Set(window.appState.deletedUserIds.map(x => String(x).toLowerCase()));

      if (parsed.users && Array.isArray(parsed.users)) {
        window.appState.users = parsed.users;
        // Chuyển đổi mọi vai trò super_admin cũ sang admin chuẩn
        window.appState.users.forEach(u => {
          if (u.role === 'super_admin') {
            u.role = 'admin';
            u.roleName = 'Quản trị viên';
          }
        });
        // Đảm bảo luôn có Quản trị viên (Admin) gốc USR-01 (ThS. Trịnh Minh Phú)
        let rootAdmin = window.appState.users.find(u => u.id === 'USR-01' || u.username === 'admin');
        if (!rootAdmin) {
          window.appState.users.unshift({ ...INITIAL_USERS[0] });
        } else {
          rootAdmin.id = 'USR-01';
          rootAdmin.username = 'admin';
          rootAdmin.role = 'admin';
          rootAdmin.roleName = 'Quản trị viên';
          rootAdmin.name = 'ThS. Trịnh Minh Phú';
          rootAdmin.phone = '0975.090.666';
          rootAdmin.email = 'phutm@tnus.edu.vn';
          rootAdmin.department = 'Khoa Toán - Tin, TNUS';
          rootAdmin.status = 'active';
        }

        // Đồng bộ tài khoản Quản lý phòng máy (Trịnh Thị Linh - @linhtt) nếu chưa bị Admin xóa
        if (!deletedSet.has('usr-02') && !deletedSet.has('linhtt')) {
          let managerUser = window.appState.users.find(u => u.username === 'linhtt' || u.id === 'USR-02');
          if (!managerUser) {
            managerUser = { ...INITIAL_USERS[1] };
            window.appState.users.splice(1, 0, managerUser);
          } else {
            managerUser.name = 'Trịnh Thị Linh';
            managerUser.role = 'lab_manager';
            managerUser.roleName = 'Quản lý phòng máy';
            if (!managerUser.department) managerUser.department = 'Tổ Quản trị Phòng máy - Khoa Toán - Tin';
          }
        }

        // Xóa bỏ vĩnh viễn các tài khoản giảng viên mặc định cũ (toannv, anhnt / anhnth ThS. Nguyễn Tuấn Anh)
        if (Array.isArray(window.appState.users)) {
          window.appState.users = window.appState.users.filter(u => {
            if (!u) return false;
            if (u.role === 'lab_staff' || u.username === 'ktvlab') return false;
            if (u.username === 'toannv') return false;
            if (u.username === 'anhnt' || u.username === 'anhnth') {
              if (u.name === 'ThS. Nguyễn Tuấn Anh' || (u.phone && u.phone.includes('0983.123.456')) || (u.email && u.email.includes('anhnt@tnus.edu.vn'))) {
                return false;
              }
            }
            return true;
          });
        }

        // Chuẩn hóa lịch thực hành cũ nếu còn tên giảng viên không tồn tại (Trịnh Anh Thư -> Hoàng Xuân Long)
        if (Array.isArray(window.appState.schedules)) {
          window.appState.schedules.forEach(s => {
            if (s.lecturer === 'Trịnh Anh Thư') s.lecturer = 'Hoàng Xuân Long';
          });
        }

        // Đồng bộ chuẩn hóa tài khoản Giảng viên chuẩn (giangvien) nếu chưa bị Admin xóa
        if (!deletedSet.has('usr-03') && !deletedSet.has('giangvien') && !deletedSet.has('thuta')) {
          let teacherUser = window.appState.users.find(u => u.username === 'giangvien' || u.username === 'thuta' || (u.role === 'teacher' && u.name && u.name.includes('Anh Thư')));
          if (!teacherUser) {
            window.appState.users.push({ ...INITIAL_USERS[2] });
          } else {
            teacherUser.username = 'giangvien';
            teacherUser.name = 'Giảng viên Khoa Toán - Tin';
            teacherUser.role = 'teacher';
            teacherUser.roleName = 'Giảng viên';
            teacherUser.department = 'Bộ môn Tin học - Khoa Toán - Tin, TNUS';
            teacherUser.email = 'giangvien@tnus.edu.vn';
            if (!teacherUser.initialPassword) teacherUser.initialPassword = 'Tnus@2026';
            if (!teacherUser.status) teacherUser.status = 'active';
          }
        }

        // Đồng bộ tài khoản Sinh viên / Khách (student) nếu chưa bị Admin xóa
        if (!deletedSet.has('usr-04') && !deletedSet.has('student')) {
          let studentUser = window.appState.users.find(u => u.username === 'student' || u.role === 'student');
          if (!studentUser) {
            window.appState.users.push({ ...INITIAL_USERS[3] });
          }
        }

        // Chuẩn hóa mật khẩu khởi tạo cho các tài khoản hiện có
        window.appState.users.forEach(u => {
          if (!u.initialPassword) {
            u.initialPassword = (u.role === 'admin' ? 'Tnus@Admin2026' : 'Tnus@2026');
          }
        });

        // Nếu người dùng hiện hành là toannv hoặc anhnt mặc định vừa bị xóa, đưa về tài khoản quản trị
        if (window.appState.currentUser) {
          const curUname = (window.appState.currentUser.username || '').toLowerCase();
          if (curUname === 'toannv' || (curUname === 'anhnt' && window.appState.currentUser.name === 'ThS. Nguyễn Tuấn Anh')) {
            window.appState.currentUser = window.appState.users[0] || null;
          }
        }
        if (typeof window.saveStateToLocalStorage === 'function') {
          window.saveStateToLocalStorage();
        }
      } else {
        window.appState.users = (typeof INITIAL_USERS !== 'undefined') ? [...INITIAL_USERS] : [];
      }

      // 4. Đồng bộ phiên đăng nhập hiện hành
      if (parsed.currentUser) {
        if (window.appState.users.some(u => u.id === parsed.currentUser.id)) {
          window.appState.currentUser = window.appState.users.find(u => u.id === parsed.currentUser.id);
        } else if (parsed.currentUser.role && parsed.currentUser.role !== 'admin' && parsed.currentUser.role !== 'lab_staff') {
          // Duy trì phiên làm việc theo vai trò đã chọn (lab_manager, teacher, student)
          window.appState.currentUser = parsed.currentUser;
        } else {
          window.appState.currentUser = window.appState.users[0];
        }
      } else {
        window.appState.currentUser = window.appState.users[0];
      }

      window.appState.activityLogs = (parsed.activityLogs && parsed.activityLogs.length) ? parsed.activityLogs : (typeof INITIAL_ACTIVITY_LOGS !== 'undefined' ? [...INITIAL_ACTIVITY_LOGS] : []);
      return;
    } catch (e) {
      console.warn('Dữ liệu lưu không hợp lệ, tải lại mặc định.', e);
    }
  }

  // Khởi tạo mặc định lần đầu
  window.appState.labs = INITIAL_LABS;
  window.appState.computers = INITIAL_COMPUTERS;
  window.appState.schedules = INITIAL_SCHEDULES;
  window.appState.maintenance = INITIAL_MAINTENANCE;
  window.appState.users = [...INITIAL_USERS];
  window.appState.currentUser = INITIAL_USERS[0];
  window.appState.activityLogs = (typeof INITIAL_ACTIVITY_LOGS !== 'undefined' ? [...INITIAL_ACTIVITY_LOGS] : []);
  window.saveStateToLocalStorage();
}

window.updateDashboardKPIs = function() {
  const comps = window.appState.computers;
  const total = comps.length;
  const good = comps.filter(c => c.status === 'good').length;
  const inUse = comps.filter(c => c.status === 'in_use').length;
  const warning = comps.filter(c => c.status === 'warning').length;
  const broken = comps.filter(c => c.status === 'broken').length;
  const inactive = comps.filter(c => c.status === 'inactive').length;
  const activeTotal = good + inUse;
  const readiness = total > 0 ? ((activeTotal / total) * 100).toFixed(1) : 0;
  const issueTotal = warning + broken;

  const setEl = (id, val) => {
    const el = document.getElementById(id);
    if (el) el.textContent = val;
  };

  // 1. Cập nhật 4 thẻ KPI Chính (Master KPI Cards) & Dải 4 chỉ số chi tiết
  setEl('kpi-total-comps', total);
  setEl('kpi-total-labs', window.appState.labs.length);
  setEl('kpi-readiness-rate', `${readiness}%`);
  setEl('kpi-active-total', activeTotal);
  setEl('kpi-inuse-comps', inUse);
  setEl('kpi-issue-total', issueTotal);
  setEl('kpi-warning-comps', warning);
  setEl('kpi-broken-comps', broken);
  setEl('kpi-strip-good', good);
  setEl('kpi-strip-inuse', inUse);
  setEl('kpi-strip-warning', warning);
  setEl('kpi-strip-broken', broken);

  const readinessBar = document.getElementById('kpi-readiness-bar');
  if (readinessBar) {
    readinessBar.style.width = `${readiness}%`;
  }

  // 2. Cập nhật các thẻ chú thích dưới Biểu đồ tròn (Doughnut Legend)
  setEl('chart-legend-good', good);
  setEl('chart-legend-inuse', inUse);
  setEl('chart-legend-warning', warning);
  setEl('chart-legend-broken', broken);
  setEl('chart-legend-inactive', inactive);

  // 3. Đồng bộ các chỉ số Quản lý Thiết bị (Tab 3 Asset Management)
  setEl('asset-summary-total', total);
  setEl('asset-summary-active', activeTotal);
  setEl('asset-summary-rate', `${readiness}%`);
  setEl('asset-summary-issue', issueTotal);
  setEl('chart-legend-readiness', `${readiness}%`);

  // 3. Cập nhật Mini-status bar và số lượng cho 4 phòng máy
  ['PM1', 'PM2', 'PM3', 'PM4'].forEach(labId => {
    const labComps = comps.filter(c => c.labId === labId);
    const labTotal = labComps.length;
    const lGood = labComps.filter(c => c.status === 'good').length;
    const lInUse = labComps.filter(c => c.status === 'in_use').length;
    const lWarn = labComps.filter(c => c.status === 'warning').length;
    const lBroken = labComps.filter(c => c.status === 'broken').length;
    const lInactive = labComps.filter(c => c.status === 'inactive').length;

    const countEl = document.getElementById(`lab-summary-counts-${labId.toLowerCase()}`);
    if (countEl) {
      const cols = lInactive > 0 ? 'grid-cols-5' : 'grid-cols-4';
      countEl.innerHTML = `
        <div class="grid ${cols} gap-1 py-1.5 px-1 bg-slate-50/90 rounded-xl border border-slate-100 text-center shadow-2xs">
          <div title="Tốt: ${lGood} máy">
            <div class="text-[10px] text-slate-500 font-medium">Tốt</div>
            <div class="text-xs font-black text-emerald-600 leading-tight">${lGood}</div>
          </div>
          <div class="border-l border-slate-200/80" title="Đang dùng: ${lInUse} máy">
            <div class="text-[10px] text-slate-500 font-medium">Dùng</div>
            <div class="text-xs font-black text-blue-600 leading-tight">${lInUse}</div>
          </div>
          <div class="border-l border-slate-200/80" title="Cần kiểm tra: ${lWarn} máy">
            <div class="text-[10px] text-slate-500 font-medium">Cần KT</div>
            <div class="text-xs font-black ${lWarn > 0 ? 'text-amber-600 font-extrabold' : 'text-slate-400'} leading-tight">${lWarn}</div>
          </div>
          <div class="border-l border-slate-200/80" title="Đang hỏng: ${lBroken} máy">
            <div class="text-[10px] text-slate-500 font-medium">Hỏng</div>
            <div class="text-xs font-black ${lBroken > 0 ? 'text-rose-600 font-extrabold' : 'text-slate-400'} leading-tight">${lBroken}</div>
          </div>
          ${lInactive > 0 ? `
          <div class="border-l border-slate-200/80" title="Ngừng dùng: ${lInactive} máy">
            <div class="text-[10px] text-slate-500 font-medium">Nghỉ</div>
            <div class="text-xs font-black text-slate-400 leading-tight">${lInactive}</div>
          </div>` : ''}
        </div>
      `;
    }

    // Mini bar
    const barEl = document.getElementById(`lab-minibar-${labId.toLowerCase()}`);
    if (barEl && labTotal > 0) {
      const pGood = (lGood / labTotal) * 100;
      const pInUse = (lInUse / labTotal) * 100;
      const pWarn = (lWarn / labTotal) * 100;
      const pBroken = (lBroken / labTotal) * 100;
      const pInactive = (lInactive / labTotal) * 100;
      barEl.innerHTML = `
        <div style="width: ${pGood}%" class="bg-emerald-500 h-full transition-all" title="Tốt: ${lGood}"></div>
        <div style="width: ${pInUse}%" class="bg-blue-500 h-full transition-all" title="Đang dùng: ${lInUse}"></div>
        <div style="width: ${pWarn}%" class="bg-amber-400 h-full transition-all" title="Cần KT: ${lWarn}"></div>
        <div style="width: ${pBroken}%" class="bg-rose-500 h-full transition-all" title="Hỏng: ${lBroken}"></div>
        ${pInactive > 0 ? `<div style="width: ${pInactive}%" class="bg-slate-400 h-full transition-all" title="Ngừng dùng: ${lInactive}"></div>` : ''}
      `;
    }
  });

  // 4. Render danh sách ca học hôm nay trên Dashboard
  renderDashboardTodaySchedules();

  // 5. Render danh sách sự cố gần nhất trên Dashboard
  renderDashboardRecentIncidents();

  // 5B. Render danh sách thiết bị cần bảo trì & Nhật ký hoạt động gần đây & Thông báo Header
  if (typeof renderDashboardMaintenanceDevices === 'function') renderDashboardMaintenanceDevices();
  if (typeof renderDashboardRecentLogs === 'function') renderDashboardRecentLogs();
  if (typeof window.updateHeaderNotifications === 'function') window.updateHeaderNotifications();

  // 6. Cập nhật biểu đồ nếu có
  if (window.chartManager) {
    window.chartManager.refresh();
  }
};

// Render ca học hôm nay trên Dashboard với tính toán ngày động
function renderDashboardTodaySchedules() {
  const container = document.getElementById('dashboard-today-schedules');
  const titleEl = document.getElementById('dashboard-today-schedule-title');
  const shiftCountEl = document.getElementById('dashboard-today-shift-count');
  if (!container) return;

  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  const actualToday = `${y}-${m}-${d}`;

  // Kiểm tra xem hôm nay có lịch không
  let targetDate = actualToday;
  let schedules = (window.appState.schedules || []).filter(s => s.date === targetDate);

  // Nếu ngày hiện tại chưa có lịch, lấy ngày có lịch gần nhất trong tập dữ liệu
  if (schedules.length === 0) {
    const allDates = [...new Set((window.appState.schedules || []).map(s => s.date))].sort();
    if (allDates.length > 0) {
      targetDate = allDates[allDates.length - 1]; // Ngày có lịch mới nhất
      schedules = window.appState.schedules.filter(s => s.date === targetDate);
    }
  }

  // Định dạng ngày hiển thị (DD/MM/YYYY)
  const [tY, tM, tD] = targetDate.split('-');
  const formattedDate = `${tD}/${tM}/${tY}`;
  const isActualToday = (targetDate === actualToday);

  if (titleEl) {
    titleEl.textContent = isActualToday 
      ? `Ca Thực Hành Hôm Nay (${formattedDate})` 
      : `Lịch Thực Hành Gần Nhất (${formattedDate})`;
  }

  if (shiftCountEl) {
    shiftCountEl.textContent = `${isActualToday ? 'Hôm nay' : 'Theo lịch'}: ${schedules.length} ca học`;
  }

  if (schedules.length === 0) {
    container.innerHTML = `
      <div class="py-6 text-center text-slate-400 text-xs">
        <i class="fa-regular fa-calendar-check text-2xl mb-1 block text-slate-300"></i>
        Không có ca học nào được xếp lịch cho ngày ${formattedDate}.
      </div>
    `;
    return;
  }

  // Sắp xếp ca học theo thời gian bắt đầu
  const sorted = [...schedules].sort((a, b) => (a.startTime || '').localeCompare(b.startTime || ''));

  container.innerHTML = sorted.slice(0, 8).map(sch => {
    let statusClass = 'bg-blue-100 text-blue-800 border-blue-200';
    if (sch.status === 'Đang diễn ra') {
      statusClass = 'bg-emerald-100 text-emerald-800 border-emerald-300 animate-pulse';
    } else if (sch.status === 'Sắp diễn ra') {
      statusClass = 'bg-cyan-100 text-cyan-800 border-cyan-300';
    }

    return `
      <div onclick="window.scheduleManager ? window.scheduleManager.showScheduleDetailModal('${sch.id}') : null" 
        class="p-2.5 rounded-lg border border-slate-100 hover:border-blue-300 bg-slate-50/60 hover:bg-blue-50/40 transition flex items-center justify-between gap-3 text-xs cursor-pointer group shadow-2xs">
        <div class="flex items-center space-x-2.5 min-w-0">
          <span onclick="event.stopPropagation(); window.navigateToLab('${sch.labId}')" title="Mở Sơ đồ 2D phòng ${sch.labId}" 
            class="px-2 py-1 rounded bg-blue-600 hover:bg-blue-700 text-white font-mono font-bold text-[11px] shadow-xs flex-shrink-0 cursor-pointer transition flex items-center gap-1">
            ${sch.labId} <i class="fa-solid fa-arrow-up-right-from-square text-[9px] opacity-80 group-hover:opacity-100"></i>
          </span>
          <div class="min-w-0">
            <div class="font-bold text-slate-800 group-hover:text-blue-700 transition truncate" title="${sch.subject}">${sch.subject}</div>
            <div class="text-[11px] text-slate-500 truncate">
              <span class="font-semibold text-slate-700">${sch.shift}</span> • <span>GV: ${sch.lecturer}</span> • <span class="italic text-slate-400">${sch.className || ''}</span>
            </div>
          </div>
        </div>
        <div class="text-right flex-shrink-0">
          <span class="inline-block px-2 py-0.5 rounded-full text-[10px] font-bold border ${statusClass}">${sch.status || 'Chính khóa'}</span>
          <div class="text-[10px] text-slate-400 font-mono mt-0.5">${sch.studentCount || 0} SV</div>
        </div>
      </div>
    `;
  }).join('');
}

// Render sự cố cảnh báo gần nhất trên Dashboard
function renderDashboardRecentIncidents() {
  const container = document.getElementById('dashboard-recent-incidents');
  if (!container) return;

  const incidents = window.appState.maintenance || [];
  if (incidents.length === 0) {
    container.innerHTML = `
      <div class="py-6 text-center text-slate-400 text-xs">
        <i class="fa-solid fa-circle-check text-2xl mb-1 block text-emerald-400"></i>
        Tất cả thiết bị đều hoạt động ổn định, không có sự cố nào!
      </div>
    `;
    return;
  }

  // Sắp xếp sự cố mới nhất lên trước
  const sorted = [...incidents].sort((a, b) => (b.reportDate || '').localeCompare(a.reportDate || ''));

  container.innerHTML = sorted.slice(0, 5).map(inc => {
    let statusBadge = '<span class="px-2 py-0.5 rounded text-[10px] font-bold bg-rose-100 text-rose-700 border border-rose-200">Chờ xử lý</span>';
    if (inc.status === 'in_progress') {
      statusBadge = '<span class="px-2 py-0.5 rounded text-[10px] font-bold bg-amber-100 text-amber-700 border border-amber-200">Đang sửa</span>';
    } else if (inc.status === 'completed') {
      statusBadge = '<span class="px-2 py-0.5 rounded text-[10px] font-bold bg-emerald-100 text-emerald-700 border border-emerald-200">Đã xử lý</span>';
    }

    return `
      <div onclick="window.maintenanceManager ? window.maintenanceManager.showIncidentDetailModal('${inc.id}') : null" 
        class="p-2.5 rounded-lg border border-slate-100 hover:border-rose-300 bg-slate-50/60 hover:bg-rose-50/30 transition flex items-center justify-between gap-3 text-xs cursor-pointer group shadow-2xs">
        <div class="flex items-center space-x-2.5 min-w-0">
          <span onclick="event.stopPropagation(); window.locateComputerOn2D('${inc.computerId}')" title="Định vị máy ${inc.computerId} trên Sơ đồ 2D" 
            class="px-2 py-1 rounded bg-rose-100 hover:bg-rose-200 text-rose-800 font-mono font-bold text-[11px] border border-rose-200 flex-shrink-0 cursor-pointer transition flex items-center gap-1">
            ${inc.computerId} <i class="fa-solid fa-map-location-dot text-[10px] text-rose-600"></i>
          </span>
          <div class="min-w-0">
            <div class="font-bold text-slate-800 group-hover:text-rose-700 transition truncate" title="${inc.title}">${inc.title}</div>
            <div class="text-[11px] text-slate-500 truncate">Phòng ${inc.labId} • Người báo: ${inc.reportedBy}</div>
          </div>
        </div>
        <div class="text-right flex-shrink-0">
          <div>${statusBadge}</div>
          <div class="text-[10px] text-slate-400 font-mono mt-0.5">${inc.reportDate}</div>
        </div>
      </div>
    `;
  }).join('');
}

// Render danh sách thiết bị cần bảo trì / hỏng trên Dashboard (100% từ appState.computers)
function renderDashboardMaintenanceDevices() {
  const container = document.getElementById('dashboard-maintenance-devices');
  if (!container) return;

  const issueComps = (window.appState.computers || []).filter(c => c.status === 'warning' || c.status === 'broken');
  if (issueComps.length === 0) {
    container.innerHTML = `
      <div class="py-6 text-center text-slate-400 text-xs">
        <i class="fa-solid fa-shield-check text-2xl mb-1 block text-emerald-400"></i>
        Cả 104 máy tính đều đang sẵn sàng, không có thiết bị cần bảo trì!
      </div>
    `;
    return;
  }

  container.innerHTML = issueComps.slice(0, 8).map(c => {
    const isBroken = c.status === 'broken';
    const badge = isBroken
      ? '<span class="px-2 py-0.5 rounded text-[10px] font-bold bg-rose-100 text-rose-700 border border-rose-200">Đang hỏng</span>'
      : '<span class="px-2 py-0.5 rounded text-[10px] font-bold bg-amber-100 text-amber-700 border border-amber-200">Cần kiểm tra</span>';
    return `
      <div onclick="window.locateComputerOn2D('${c.id}')" class="p-2.5 rounded-lg border border-slate-100 hover:border-amber-300 bg-slate-50/70 hover:bg-amber-50/30 transition flex items-center justify-between gap-2 text-xs cursor-pointer">
        <div class="flex items-center gap-2.5 min-w-0">
          <span class="px-2 py-1 rounded bg-white border border-slate-200 font-mono font-bold text-[11px] text-[#12345A] shrink-0">${c.id}</span>
          <div class="min-w-0">
            <div class="font-bold text-slate-800 truncate">${c.labId} • ${c.brand || 'PC'} (${c.ip || 'LAN'})</div>
            <div class="text-[11px] text-slate-500 truncate">${c.note || 'Cần kiểm tra phần cứng / phần mềm'}</div>
          </div>
        </div>
        <div class="shrink-0">${badge}</div>
      </div>
    `;
  }).join('');
}

// Render nhật ký hoạt động gần đây trên Dashboard (100% từ appState.activityLogs)
function renderDashboardRecentLogs() {
  const container = document.getElementById('dashboard-recent-logs');
  if (!container) return;

  const logs = window.appState.activityLogs || [];
  if (logs.length === 0) {
    container.innerHTML = `
      <div class="py-6 text-center text-slate-400 text-xs">
        <i class="fa-regular fa-clock text-2xl mb-1 block text-slate-300"></i>
        Chưa có nhật ký hoạt động gần đây.
      </div>
    `;
    return;
  }

  container.innerHTML = logs.slice(0, 6).map(log => `
    <div class="p-2.5 rounded-lg border border-slate-100 bg-slate-50/60 flex items-start justify-between gap-2.5 text-xs">
      <div class="min-w-0">
        <div class="font-bold text-slate-800 truncate">${log.action || 'Thao tác hệ thống'}</div>
        <div class="text-[11px] text-slate-500 truncate">${log.detail || log.target || ''} • <span class="font-semibold text-[#1976D2]">${log.actor || 'Hệ thống'}</span></div>
      </div>
      <span class="text-[10px] font-mono text-slate-400 shrink-0 whitespace-nowrap">${log.time || ''}</span>
    </div>
  `).join('');
}

// Cập nhật Thông báo Hệ thống trên Header từ dữ liệu thực tế
window.updateHeaderNotifications = function() {
  const badge = document.getElementById('header-notif-badge');
  const summary = document.getElementById('header-notif-summary');
  const list = document.getElementById('header-notif-list');
  if (!badge || !list) return;

  const comps = window.appState.computers || [];
  const broken = comps.filter(c => c.status === 'broken');
  const warning = comps.filter(c => c.status === 'warning');
  const pendingMaint = (window.appState.maintenance || []).filter(m => m.status === 'pending' || m.status === 'in_progress');
  const pendingSch = (window.appState.schedules || []).filter(s => s.status === 'pending');

  const items = [];
  broken.forEach(c => items.push({
    icon: 'fa-circle-exclamation text-rose-600',
    bg: 'bg-rose-50',
    title: `Máy ${c.id} (${c.labId}) đang hỏng`,
    desc: c.note || 'Cần xử lý kỹ thuật ngay',
    action: `window.locateComputerOn2D('${c.id}')`
  }));
  warning.slice(0, 5).forEach(c => items.push({
    icon: 'fa-triangle-exclamation text-amber-600',
    bg: 'bg-amber-50',
    title: `Máy ${c.id} (${c.labId}) cần kiểm tra`,
    desc: c.note || 'Cảnh báo trạng thái thiết bị',
    action: `window.locateComputerOn2D('${c.id}')`
  }));
  pendingMaint.slice(0, 5).forEach(m => items.push({
    icon: 'fa-wrench text-blue-600',
    bg: 'bg-blue-50',
    title: `Phiếu bảo trì ${m.computerId}: ${m.title}`,
    desc: `Trạng thái: ${m.status === 'pending' ? 'Chờ tiếp nhận' : 'Đang sửa chữa'}`,
    action: `window.switchTab('maintenance')`
  }));
  if (pendingSch.length > 0) {
    items.push({
      icon: 'fa-calendar-check text-indigo-600',
      bg: 'bg-indigo-50',
      title: `Có ${pendingSch.length} lịch thực hành chờ duyệt`,
      desc: 'Nhấn để mở phân hệ Lịch thực hành',
      action: `window.switchTab('schedule')`
    });
  }

  const totalNotif = broken.length + warning.length + pendingMaint.length + pendingSch.length;
  if (totalNotif > 0) {
    badge.textContent = totalNotif > 99 ? '99+' : String(totalNotif);
    badge.classList.remove('hidden');
    if (summary) summary.textContent = `${totalNotif} cảnh báo`;
  } else {
    badge.classList.add('hidden');
    if (summary) summary.textContent = 'Hệ thống ổn định';
  }

  if (items.length === 0) {
    list.innerHTML = '<div class="p-5 text-center text-slate-400 text-xs"><i class="fa-solid fa-circle-check text-emerald-500 text-xl mb-1 block"></i>Không có cảnh báo hoặc sự cố tồn đọng.</div>';
  } else {
    list.innerHTML = items.map(it => `
      <div onclick="document.getElementById('header-notif-dropdown').classList.add('hidden'); ${it.action}" class="px-4 py-2.5 hover:bg-slate-50 cursor-pointer flex items-start gap-2.5 transition">
        <span class="w-7 h-7 rounded-lg ${it.bg} flex items-center justify-center shrink-0 mt-0.5"><i class="fa-solid ${it.icon} text-xs"></i></span>
        <div class="min-w-0">
          <div class="font-bold text-slate-800 truncate">${it.title}</div>
          <div class="text-[11px] text-slate-500 truncate">${it.desc}</div>
        </div>
      </div>
    `).join('');
  }
};

window.toggleHeaderNotifications = function() {
  const dd = document.getElementById('header-notif-dropdown');
  if (!dd) return;
  if (typeof window.updateHeaderNotifications === 'function') window.updateHeaderNotifications();
  dd.classList.toggle('hidden');
};

// Chạy đồng hồ thời gian thực
function startDashboardClock() {
  const clockEl = document.getElementById('dashboard-realtime-clock');
  if (!clockEl) return;

  let tickCount = 0;
  const update = () => {
    const now = new Date();
    const days = ['Chủ Nhật', 'Thứ Hai', 'Thứ Ba', 'Thứ Tư', 'Thứ Năm', 'Thứ Sáu', 'Thứ Bảy'];
    const dayName = days[now.getDay()];
    const dateStr = now.toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit', year: 'numeric' });
    const timeStr = now.toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
    const isAutoOn = window.autoShiftConfig?.enabled !== false;
    clockEl.innerHTML = `<i class="fa-regular fa-clock mr-1.5 text-blue-400"></i><strong>${dayName}</strong>, ${dateStr} • <span class="font-mono text-cyan-300 font-bold">${timeStr}</span> <span class="ml-2 px-1.5 py-0.5 rounded ${isAutoOn ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40' : 'bg-slate-700 text-slate-400'} text-[10px] font-bold"><span class="w-1.5 h-1.5 rounded-full ${isAutoOn ? 'bg-emerald-400 animate-pulse' : 'bg-slate-500'} inline-block mr-1"></span>${isAutoOn ? 'Tự động vào ca: BẬT' : 'Tự động: TẮT'}</span>`;

    tickCount++;
    if (tickCount % 10 === 0) {
      if (window.scheduleManager && typeof window.scheduleManager.checkAndAutoActivateShifts === 'function') {
        window.scheduleManager.checkAndAutoActivateShifts();
      }
    }
  };

  update();
  setInterval(update, 1000);
}

// Đóng / Mở menu Sidebar trên màn hình di động & máy tính bảng
window.toggleSidebar = function() {
  const sidebar = document.getElementById('app-sidebar');
  const backdrop = document.getElementById('sidebar-backdrop');
  if (sidebar) {
    sidebar.classList.toggle('-translate-x-full');
  }
  if (backdrop) {
    backdrop.classList.toggle('hidden');
  }
};

// Hàm chuyển tab tập trung & an toàn tuyệt đối (Hỗ trợ gọi từ nút bấm, mã sự kiện hoặc inline onclick)
window.switchTab = function(targetTab) {
  if (!targetTab) return;

  const curUser = window.appState?.currentUser || (window.appState?.users && window.appState.users[0]);
  const role = curUser ? (window.normalizeRole ? window.normalizeRole(curUser.role) : curUser.role) : 'student';

  // Với vai trò Sinh viên: CHỈ HIỂN THỊ VÀ TRUY CẬP DUY NHẤT LỊCH THỰC HÀNH, CÁC CHỨC NĂNG KHÁC ẨN
  if (role === 'student' && targetTab !== 'schedule') {
    targetTab = 'schedule';
  }
  if (targetTab === 'computers' && (role === 'student' || role === 'teacher')) {
    if (typeof Swal !== 'undefined') {
      const isTeacher = (role === 'teacher');
      Swal.fire({
        icon: 'warning',
        title: 'CHỨC NĂNG DÀNH CHO CÁN BỘ QUẢN LÝ THIẾT BỊ',
        html: `
          <div class="text-left text-xs space-y-2">
            <p>Phân hệ <strong>Quản lý Thiết bị (104 máy)</strong> dành riêng cho Cán bộ Quản lý phòng máy để theo dõi vòng đời tài sản, cấu hình IP/MAC và kiểm kê thiết bị.</p>
            <p class="text-slate-600">${isTeacher ? 'Giảng viên vui lòng mở <strong>Thời khóa biểu</strong> để quản lý ca dạy hoặc tra cứu cấu hình và vị trí máy trên <strong>Sơ đồ Mô phỏng 2D</strong>.' : 'Sinh viên vui lòng tra cứu trực quan sơ đồ phòng máy, máy tính trống khả dụng và thông số tại phân hệ <strong>Sơ đồ Mô phỏng 2D</strong>.'}</p>
          </div>
        `,
        confirmButtonColor: '#2563eb',
        confirmButtonText: isTeacher ? 'Đến Thời Khóa Biểu' : 'Đến Sơ đồ Mô phỏng 2D'
      }).then(() => {
        window.switchTab(isTeacher ? 'schedule' : 'simulation');
      });
    }
    return;
  }

  // Kiểm tra thẩm quyền khi truy cập Tab Bảo trì & Sự cố (Tab 5) - Khóa với Sinh viên / Khách
  if (targetTab === 'maintenance' && role === 'student') {
    if (typeof Swal !== 'undefined') {
      Swal.fire({
        icon: 'warning',
        title: 'CHỨC NĂNG BẢO TRÌ & SỰ CỐ',
        html: `
          <div class="text-left text-xs space-y-2">
            <p>Phân hệ <strong>Bảo trì & Sự cố</strong> dành riêng cho Cán bộ Quản lý và Giảng viên xử lý kỹ thuật.</p>
            <p class="text-slate-600">Sinh viên khi phát hiện sự cố máy tính vui lòng báo trực tiếp với Giảng viên phụ trách ca dạy hoặc Cán bộ quản lý phòng máy.</p>
          </div>
        `,
        confirmButtonColor: '#2563eb'
      });
    }
    return;
  }

  // Kiểm tra thẩm quyền khi truy cập Tab Điều khiển Từ xa (Chỉ dành cho Admin & Quản lý phòng máy)
  if (targetTab === 'remote' && role !== 'admin' && role !== 'lab_manager') {
    if (typeof Swal !== 'undefined') {
      Swal.fire({
        icon: 'warning',
        title: 'BẢO MẬT ĐIỀU KHIỂN TỪ XA (ACCESS DENIED)',
        html: `
          <div class="text-left text-xs space-y-2">
            <p>Phân hệ <strong>Điều khiển & Giám sát Máy tính Từ xa</strong> yêu cầu quyền <strong>Quản trị viên (Admin)</strong> hoặc <strong>Cán bộ Quản lý phòng máy</strong> để đảm bảo an toàn thông tin.</p>
            <p class="text-slate-500">Vai trò hiện tại của bạn: <strong class="text-rose-600">${curUser?.roleName || role}</strong>.</p>
          </div>
        `,
        confirmButtonColor: '#2563eb'
      });
    }
    return;
  }

  // Kiểm tra thẩm quyền khi truy cập Tab Phân quyền & Người dùng (Tab 6) - Độc quyền Quản trị viên (Admin)
  if (targetTab === 'users') {
    if (role !== 'admin') {
      if (typeof Swal !== 'undefined') {
        Swal.fire({
          icon: 'error',
          title: 'TỪ CHỐI TRUY CẬP (ACCESS DENIED)',
          html: `
            <div class="text-left text-xs space-y-2">
              <p>Phân hệ <strong>Quản trị Người dùng & Phân quyền</strong> chỉ dành riêng cho Quản trị viên hệ thống (Admin - ThS. Trịnh Minh Phú).</p>
              <p class="text-slate-500">Vai trò hiện tại của bạn: <strong class="text-rose-600">${curUser?.roleName || role}</strong> không có thẩm quyền truy cập cấu hình hệ thống & phân quyền RBAC.</p>
            </div>
          `,
          confirmButtonColor: '#2563eb'
        });
      }
      return;
    }
  }

  // Đóng sidebar tự động trên thiết bị di động sau khi chọn tab
  if (window.innerWidth < 1024) {
    const sidebar = document.getElementById('app-sidebar');
    const backdrop = document.getElementById('sidebar-backdrop');
    if (sidebar) sidebar.classList.add('-translate-x-full');
    if (backdrop) backdrop.classList.add('hidden');
  }

  const navButtons = document.querySelectorAll('.nav-tab-link');
  const tabContents = document.querySelectorAll('.tab-content-panel');

  // 1. Cập nhật trạng thái active trên thanh điều hướng Sidebar (chỉ dùng nav-tab-active để tương thích nền #12345A)
  navButtons.forEach(btn => {
    const isTarget = btn.getAttribute('data-tab') === targetTab;
    if (isTarget) {
      btn.classList.add('nav-tab-active');
      btn.classList.remove('text-slate-300', 'bg-blue-50', 'text-blue-700');
    } else {
      btn.classList.remove('nav-tab-active', 'bg-blue-50', 'text-blue-700', 'font-bold');
      btn.classList.add('text-slate-200');
    }
  });
  document.querySelectorAll('.nav-admin-sublink').forEach(el => {
    el.classList.remove('nav-tab-active');
  });

  // 2. Chuyển đổi khung nội dung các màn hình (Panel)
  let foundPanel = false;
  tabContents.forEach(panel => {
    if (panel.id === `tab-pane-${targetTab}`) {
      panel.classList.remove('hidden');
      foundPanel = true;
    } else {
      panel.classList.add('hidden');
    }
  });

  if (!foundPanel) {
    console.warn(`[Navigation] Không tìm thấy panel: #tab-pane-${targetTab}`);
  }

  if (window.appState) {
    window.appState.currentTab = targetTab;
  }

  // 2B. Cập nhật Breadcrumb động theo phân hệ
  const breadcrumbMap = {
    dashboard: 'Dashboard Tổng quan',
    simulation: 'Phòng máy 3D',
    remote: 'Điều khiển & Giám sát Máy tính Từ xa',
    computers: 'Quản lý Thiết bị (104 máy)',
    schedule: 'Lịch Thi - Thực hành',
    maintenance: 'Bảo trì & Sự cố',
    reports: 'Báo cáo – Thống kê',
    users: 'Quản trị Hệ thống & Phân quyền'
  };
  const bcEl = document.getElementById('breadcrumb-current-section');
  if (bcEl) {
    bcEl.textContent = breadcrumbMap[targetTab] || 'Dashboard Tổng quan';
  }

  // 3. Xử lý reload dữ liệu an toàn cho từng màn hình khi kích hoạt
  try {
    if (targetTab === 'dashboard') {
      if (typeof window.updateDashboardKPIs === 'function') window.updateDashboardKPIs();
      if (window.chartManager && typeof window.chartManager.initDashboardCharts === 'function') {
        window.chartManager.initDashboardCharts();
      }
    } else if (targetTab === 'simulation') {
      if (typeof window.ensure3DLabIframe === 'function') {
        window.ensure3DLabIframe();
      }
    } else if (targetTab === 'computers') {
      if (typeof renderComputerTable === 'function') renderComputerTable();
    } else if (targetTab === 'schedule') {
      if (window.scheduleManager && typeof window.scheduleManager.loadScheduleTable === 'function') {
        window.scheduleManager.loadScheduleTable();
      }
    } else if (targetTab === 'maintenance') {
      if (window.maintenanceManager && typeof window.maintenanceManager.loadMaintenanceTable === 'function') {
        window.maintenanceManager.loadMaintenanceTable();
      }
    } else if (targetTab === 'reports') {
      if (typeof window.renderReportsModule === 'function') window.renderReportsModule();
    } else if (targetTab === 'remote') {
      if (window.remoteControlManager && typeof window.remoteControlManager.initAndRender === 'function') {
        window.remoteControlManager.initAndRender();
      }
    } else if (targetTab === 'users') {
      if (typeof window.renderUserAccountsTable === 'function') window.renderUserAccountsTable();
      if (typeof window.updateUserKPIs === 'function') window.updateUserKPIs();
      if (typeof window.renderActivityLogs === 'function') window.renderActivityLogs();
      if (typeof window.syncAdminSidebarHighlight === 'function') {
        window.syncAdminSidebarHighlight(window.rbacCurrentSubTab || 'users');
      }
    }

    // 4. Tự động điều khiển hiển thị nút lệnh vai trò và chức năng 4 vai trò trên Header theo phân hệ (Đã ẩn hoàn toàn theo yêu cầu)
    const headerRoleBox = document.getElementById('header-role-switcher-container');
    const headerRolesCompBtn = document.getElementById('btn-header-roles-comparison');
    if (headerRolesCompBtn) headerRolesCompBtn.style.display = 'none';
    if (headerRoleBox) headerRoleBox.style.display = 'none';
  } catch (err) {
    console.warn(`[Navigation] Cảnh báo kích hoạt dữ liệu tab ${targetTab}:`, err);
  }
};

// ============================================================================
// ĐIỀU HƯỚNG LIÊN KẾT ĐỒNG BỘ GIỮA CÁC PHÂN HỆ (CROSS-MODULE DEEP LINKING • 3D)
// ============================================================================

window.get3DLabBaseUrl = function() {
  const href = (typeof window !== 'undefined' && window.location) ? window.location.href : '';
  if (/script\.google|googleusercontent|file:/i.test(href)) {
    return 'https://phutnvn.github.io/tnus-computer-lab/3d/index.html';
  }
  return './3d/index.html';
};

window.ensure3DLabIframe = function(roomId, computerId) {
  const iframe = document.getElementById('lab-3d-iframe');
  if (!iframe) return;
  const isDark = document.documentElement.classList.contains('dark');
  const params = new URLSearchParams();
  params.set('embed', '1');
  if (roomId) params.set('room', String(roomId).toUpperCase());
  if (computerId) params.set('comp', String(computerId).trim());
  params.set('theme', isDark ? 'dark' : 'light');

  if (!iframe.dataset.loaded) {
    iframe.dataset.loaded = '1';
    iframe.src = `${window.get3DLabBaseUrl()}?${params.toString()}`;
    return;
  }

  // Nếu iframe đã nạp sẵn → gửi lệnh postMessage chuyển phòng / định vị máy tức thì (không reload)
  if ((roomId || computerId) && iframe.contentWindow) {
    try {
      iframe.contentWindow.postMessage(
        { type: 'TNUS_SELECT_ROOM', roomId: roomId || '', computerId: computerId || '' },
        '*'
      );
    } catch (e) {}
  }
};

window.open3DLabFullscreen = function() {
  window.open(window.get3DLabBaseUrl(), '_blank');
};

// 1. Chuyển thẳng đến Phòng máy 3D cụ thể (PM1, PM2, PM3, PM4)
window.navigateToLab = function(labId) {
  if (!labId) return;
  const upperLab = labId.toUpperCase();
  window.switchTab('simulation');
  setTimeout(() => {
    if (typeof window.ensure3DLabIframe === 'function') {
      window.ensure3DLabIframe(upperLab);
    }
  }, 60);
};

// 2. Định vị máy tính trên Phòng máy 3D từ bất kỳ phân hệ nào (Dashboard, Thiết bị, Lịch học, Sự cố)
window.locateComputerOn2D = function(computerId) {
  if (!computerId) return;
  const compId = computerId.trim();
  const comp = (window.appState?.computers || []).find(c => c.id === compId);
  const labId = comp ? comp.labId : compId.split('-')[0].toUpperCase();

  window.switchTab('simulation');
  setTimeout(() => {
    if (typeof window.ensure3DLabIframe === 'function') {
      window.ensure3DLabIframe(labId, compId);
    }
  }, 60);
};

// Điều hướng Single Page Application (Tabs)
function initNavigation() {
  const navButtons = document.querySelectorAll('.nav-tab-link');

  navButtons.forEach(btn => {
    btn.onclick = (e) => {
      e.preventDefault();
      const targetTab = btn.getAttribute('data-tab');
      window.switchTab(targetTab);
    };
  });

  // Ủy quyền sự kiện click trên toàn document cho bất kỳ phần tử nào có data-tab
  document.addEventListener('click', (e) => {
    const tabEl = e.target.closest('[data-tab]');
    if (tabEl && tabEl.classList.contains('nav-tab-link')) {
      e.preventDefault();
      const targetTab = tabEl.getAttribute('data-tab');
      window.switchTab(targetTab);
    }
  });
}

// Khởi tạo toàn bộ ứng dụng TNUS an toàn & chống xung đột
function initApplication() {
  if (window.__tnusAppInitialized) return;
  window.__tnusAppInitialized = true;

  // 1. Nạp trạng thái lưu trữ LocalStorage / Mặc định
  try {
    loadState();
  } catch (e) {
    console.warn('Lỗi loadState:', e);
  }

  // 2. Khởi tạo điều hướng Menu Tabs NGAY ĐẦU TIÊN (đảm bảo luôn luôn click chuyển tab được)
  try {
    initNavigation();
  } catch (e) {
    console.warn('Lỗi initNavigation:', e);
  }

  // 3. Khởi tạo Chart Manager (được bọc an toàn tránh lỗi CDN chặn)
  try {
    window.chartManager = new ChartManager();
    window.chartManager.initDashboardCharts();
  } catch (e) {
    console.warn('Lỗi ChartManager:', e);
  }

  // 4. Khởi tạo Mô phỏng 2D
  try {
    window.labSimulation = new LabSimulation('lab-simulation-container', {
      initialLabId: 'PM1',
      onComputerClick: (comp) => {
        window.openComputerDetailModal(comp.id);
      }
    });
  } catch (e) {
    console.warn('Lỗi LabSimulation:', e);
  }

  // 5. Khởi tạo Quản lý Thời khóa biểu
  try {
    window.scheduleManager = new ScheduleManager();
    window.scheduleManager.init();
  } catch (e) {
    console.warn('Lỗi ScheduleManager:', e);
  }

  // 6. Khởi tạo Quản lý Bảo trì & Sự cố
  try {
    window.maintenanceManager = new MaintenanceManager();
    window.maintenanceManager.init();
  } catch (e) {
    console.warn('Lỗi MaintenanceManager:', e);
  }

  // 7. Khởi tạo các phân hệ phụ trợ & Kiểm tra tham số URL
  // 7. Khởi tạo các phân hệ phụ trợ & Kiểm tra tham số URL
  try { if (typeof initUserRoleSwitcher === 'function') initUserRoleSwitcher(); } catch (e) { console.warn('Lỗi initUserRoleSwitcher:', e); }
  try { if (typeof initUserModule === 'function') initUserModule(); } catch (e) { console.warn('Lỗi initUserModule:', e); }
  try { if (typeof initComputerListTable === 'function') initComputerListTable(); } catch (e) { console.warn('Lỗi initComputerListTable:', e); }
  try { if (typeof initQuickModals === 'function') initQuickModals(); } catch (e) { console.warn('Lỗi initQuickModals:', e); }
  try { if (typeof startDashboardClock === 'function') startDashboardClock(); } catch (e) { console.warn('Lỗi startDashboardClock:', e); }
  try { if (typeof window.updateDashboardKPIs === 'function') window.updateDashboardKPIs(); } catch (e) {}
  try { if (typeof initUrlParamsHandler === 'function') initUrlParamsHandler(); } catch (e) { console.warn('Lỗi initUrlParamsHandler:', e); }

  // Hỗ trợ phím tắt Alt + L hoặc bấm vào tiêu đề trường để mở hộp thoại Đăng nhập khi ở giao diện Sinh viên
  try {
    window.addEventListener('keydown', (e) => {
      if ((e.altKey && (e.key === 'l' || e.key === 'L')) || (e.ctrlKey && e.shiftKey && (e.key === 'L' || e.key === 'l'))) {
        e.preventDefault();
        if (typeof window.openLoginModal === 'function') window.openLoginModal();
      }
    });
    const headerTitleEl = document.querySelector('header h1');
    if (headerTitleEl) {
      headerTitleEl.addEventListener('click', () => {
        const curRole = window.appState.currentUser?.role;
        if (!curRole || curRole === 'student') {
          if (typeof window.openLoginModal === 'function') window.openLoginModal();
        }
      });
    }
  } catch (e) {}
}

// ============================================================================
// HỆ THỐNG PHÂN QUYỀN RBAC & QUẢN TRỊ TÀI KHOẢN NGƯỜI DÙNG
// KHOA TOÁN - TIN • TRƯỜNG ĐẠI HỌC KHOA HỌC (TNUS)
// ============================================================================

// Bảng ánh xạ quyền hạn tương thích ngược từ khóa cũ sang chuẩn module.action mới
const RBAC_LEGACY_MAP = {
  view_simulation: 'simulation.view',
  view_schedule: 'schedule.view',
  view_devices: 'computers.view',
  view_maintenance: 'maintenance.view',
  control_power: 'simulation.manage',
  edit_device: 'computers.edit',
  delete_device: 'computers.delete',
  import_export_devices: 'computers.export',
  manage_schedule: 'schedule.create',
  start_shift: 'schedule.manage',
  create_ticket: 'maintenance.create',
  resolve_ticket: 'maintenance.edit',
  manage_users: 'users.manage',
  system_backup: 'users.manage',
  print_asset_tag: 'computers.export',
  broadcast_screen: 'simulation.manage'
};

// =========================================================================
// MÃ HÓA & GIẢI MÃ THÔNG TIN TÀI KHOẢN AN TOÀN URL-SAFE
// Cho phép bàn giao liên kết đăng nhập hoạt động 100% trên MỌI thiết bị / trình duyệt
// =========================================================================
window.encodeUserPayload = function(user) {
  if (!user) return '';
  try {
    const payload = {
      id: user.id,
      u: (user.username || '').replace(/^@+/, ''),
      n: user.name || '',
      r: user.role || 'teacher',
      rn: user.roleName || '',
      d: user.department || '',
      e: user.email || '',
      p: user.phone || '',
      av: user.avatar || '👨‍🏫',
      pw: user.initialPassword || 'Tnus@2026',
      pwh: user.passwordHash || '',
      s: user.salt || 'TNUS_KHOA_TOAN_TIN_2026',
      ts: Date.now()
    };
    const jsonStr = JSON.stringify(payload);
    let b64 = '';
    if (typeof Buffer !== 'undefined') {
      b64 = Buffer.from(jsonStr, 'utf8').toString('base64');
    } else {
      b64 = btoa(encodeURIComponent(jsonStr).replace(/%([0-9A-F]{2})/g, (match, p1) => String.fromCharCode('0x' + p1)));
    }
    return b64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  } catch (e) {
    console.warn('Lỗi encodeUserPayload:', e);
    return '';
  }
};

window.decodeUserPayload = function(tokenStr) {
  if (!tokenStr) return null;
  try {
    let b64 = tokenStr.replace(/-/g, '+').replace(/_/g, '/');
    while (b64.length % 4) b64 += '=';
    let jsonStr = '';
    if (typeof Buffer !== 'undefined') {
      jsonStr = Buffer.from(b64, 'base64').toString('utf8');
    } else {
      jsonStr = decodeURIComponent(Array.prototype.map.call(atob(b64), (c) => '%' + ('00' + c.charCodeAt(0).toString(16)).slice(-2)).join(''));
    }
    const data = JSON.parse(jsonStr);
    if (!data || !data.u || !data.r) return null;
    const salt = data.s || 'TNUS_KHOA_TOAN_TIN_2026';
    const initPw = data.pw || 'Tnus@2026';
    const pwh = data.pwh || (typeof hashPassword === 'function' ? hashPassword(initPw, salt) : '');
    const defaultPerms = (typeof DEFAULT_ROLE_PERMISSIONS !== 'undefined' && DEFAULT_ROLE_PERMISSIONS[data.r]) ? [...DEFAULT_ROLE_PERMISSIONS[data.r]] : [];
    return {
      id: data.id || `USR-${Date.now().toString().slice(-4)}`,
      username: data.u,
      name: data.n || data.u,
      role: data.r,
      roleName: data.rn || (data.r === 'teacher' ? 'Giảng viên' : (data.r === 'lab_manager' ? 'Quản lý phòng máy' : data.r)),
      department: data.d || 'Khoa Toán - Tin, TNUS',
      email: data.e || `${data.u}@tnus.edu.vn`,
      phone: data.p || '',
      avatar: data.av || '👨‍🏫',
      status: 'active',
      initialPassword: initPw,
      passwordHash: pwh,
      salt: salt,
      permissions: defaultPerms,
      failedLogins: 0,
      createdAt: new Date().toISOString().split('T')[0],
      lastLogin: 'Chưa đăng nhập'
    };
  } catch (e) {
    console.warn('Lỗi decodeUserPayload:', e);
    return null;
  }
};

// Chuẩn hóa mã vai trò và xử lý các bí danh URL (manager -> lab_manager, staff -> lab_manager)
window.normalizeRole = function(r) {
  if (!r) return 'student';
  const str = String(r).toLowerCase().trim().replace(/^@+/, '');
  if (str === 'manager' || str === 'qlpm' || str === 'qlphong' || str === 'lab_manager' || str === 'quanly' || str === 'quanlyphongmay' || str === 'linhtt') return 'lab_manager';
  if (str === 'staff' || str === 'ktv' || str === 'kythuat' || str === 'lab_staff' || str === 'technician') return 'lab_manager';
  if (str === 'teacher' || str === 'giangvien' || str === 'gv') return 'teacher';
  if (str === 'student' || str === 'sinhvien' || str === 'khach' || str === 'guest' || str === 'sv') return 'student';
  if (str === 'admin' || str === 'administrator' || str === 'quantri' || str === 'quantrivien' || str === 'phutm') return 'admin';
  
  // Nếu là username hoặc ID của một user trong hệ thống (kể cả do Admin tạo mới), lấy vai trò tương ứng:
  if (window.appState && Array.isArray(window.appState.users)) {
    const matched = window.appState.users.find(u => 
      (u.username && u.username.toLowerCase().replace(/^@+/, '') === str) || 
      (u.id && u.id.toLowerCase() === str)
    );
    if (matched && matched.role && matched.role !== r) {
      return window.normalizeRole(matched.role);
    }
  }
  return str;
};

// Tìm tài khoản người dùng theo vai trò, nếu chưa có trong danh sách thì dùng tài khoản chuẩn của vai trò đó
window.getRoleUser = function(roleParam) {
  const norm = window.normalizeRole(roleParam);
  // 1. Tìm trong danh sách tài khoản đã cấp phát trong appState.users (ưu tiên tài khoản do Admin tạo)
  const found = (window.appState?.users || []).find(u => 
    u && u.role && window.normalizeRole(u.role) === norm && (u.status || 'active') === 'active'
  );
  if (found) return found;

  // 2. Nếu chưa khởi tạo trong bảng danh sách, dùng tài khoản đại diện chuẩn của vai trò đó
  const standard = (typeof STANDARD_ROLE_ACCOUNTS !== 'undefined' ? STANDARD_ROLE_ACCOUNTS : window.STANDARD_ROLE_ACCOUNTS);
  if (standard && standard[norm]) {
    return { ...standard[norm] };
  }
  return standard?.student || { id: 'GUEST', username: 'student', name: 'Sinh viên TNUS (Khách)', role: 'student', roleName: 'Sinh viên', status: 'active' };
};

// Hàm kiểm tra quyền hạn của người dùng hiện hành đối với bất kỳ thao tác nào
window.checkPermission = function(permKey, actionName = 'thực hiện thao tác này', showNotification = true) {
  const user = window.appState.currentUser || (window.appState.users && window.appState.users[0]);
  if (!user) return false;

  // A. Kiểm tra khóa tài khoản: Tài khoản bị khóa không được làm bất cứ thao tác nào
  if (user.status === 'locked') {
    if (showNotification && typeof Swal !== 'undefined') {
      Swal.fire({
        icon: 'error',
        title: 'TÀI KHOẢN ĐANG BỊ KHÓA',
        html: `
          <div class="text-left text-xs space-y-2">
            <p>Tài khoản <strong>${user.name}</strong> (@${user.username}) hiện đang ở trạng thái khóa an toàn.</p>
            <p class="text-slate-500">Vui lòng liên hệ ThS. Trịnh Minh Phú (0975.090.666) để mở khóa tài khoản.</p>
          </div>
        `,
        confirmButtonColor: '#2563eb'
      });
    }
    return false;
  }

  // Chuẩn hóa khóa quyền (Hỗ trợ cả dạng 'module.action' lẫn khóa tương thích cũ)
  const canonicalKey = (typeof RBAC_LEGACY_MAP !== 'undefined' && RBAC_LEGACY_MAP[permKey]) ? RBAC_LEGACY_MAP[permKey] : permKey;

  // B. Quản trị viên (Admin) luôn có toàn quyền tuyệt đối trên toàn hệ thống
  const userRole = (window.normalizeRole ? window.normalizeRole(user.role) : (user.role || 'student')).toLowerCase();
  if (userRole === 'admin' || user.role === 'admin') return true;

  // Lấy ma trận quyền hiện hành của vai trò này (trong State hoặc mặc định)
  const matrix = window.appState.rolePermissions || DEFAULT_ROLE_PERMISSIONS;
  const rolePerms = matrix[userRole] || (DEFAULT_ROLE_PERMISSIONS[userRole] || []);

  const hasPerm = rolePerms.includes(canonicalKey);

  if (!hasPerm) {
    if (showNotification && typeof Swal !== 'undefined') {
      // Tìm tên vai trò
      const rObj = (window.appState.roles || SYSTEM_ROLES).find(r => r.id === userRole);
      const roleTitle = rObj ? rObj.name : userRole;

      Swal.fire({
        icon: 'error',
        title: 'TỪ CHỐI TRUY CẬP (ACCESS DENIED)',
        html: `
          <div class="text-left text-xs space-y-2.5">
            <p class="text-slate-700">
              Tài khoản <strong>${user.name}</strong> với vai trò <span class="font-bold text-rose-600">[${roleTitle}]</span> không có quyền <strong>${actionName}</strong>.
            </p>
            <div class="p-2.5 bg-rose-50 border border-rose-200 rounded-lg text-rose-800 text-[11px] leading-relaxed">
              <i class="fa-solid fa-shield-halved mr-1"></i>
              Mã kiểm tra: <code class="font-mono bg-white px-1.5 py-0.5 rounded border border-rose-300 font-bold">${canonicalKey}</code><br>
              Hệ thống RBAC 3.0 chỉ cho phép các vai trò được cấp phép trong Ma trận phân quyền thực hiện chức năng này.
            </div>
            <p class="text-slate-500 italic text-[11px]">
              Vui lòng chuyển sang vai trò Quản trị viên trên thanh điều hướng hoặc liên hệ ThS. Trịnh Minh Phú (0975.090.666) để được cấp thẩm quyền.
            </p>
          </div>
        `,
        confirmButtonColor: '#2563eb',
        confirmButtonText: 'Đã hiểu'
      });
    }

    if (typeof window.logUserActivity === 'function') {
      window.logUserActivity('Từ chối quyền', `Từ chối thao tác '${actionName}' (Yêu cầu quyền: ${canonicalKey})`, '10.10.5.1', 'warning');
    }
    return false;
  }

  return true;
};

// Ghi nhận nhật ký thao tác kiểm toán (Audit Trail)
window.logUserActivity = function(action, details, ip = '10.10.5.1') {
  if (!window.appState.activityLogs) {
    window.appState.activityLogs = [];
  }

  const user = window.appState.currentUser || (window.appState.users && window.appState.users[0]) || {
    username: 'system',
    name: 'Hệ thống TNUS',
    role: 'admin'
  };

  const now = new Date();
  const pad = n => n.toString().padStart(2, '0');
  const timestamp = `${now.getFullYear()}-${pad(now.getMonth()+1)}-${pad(now.getDate())} ${pad(now.getHours())}:${pad(now.getMinutes())}:${pad(now.getSeconds())}`;

  const logEntry = {
    id: 'LOG-' + Date.now().toString().slice(-6),
    timestamp: timestamp,
    username: user.username,
    userName: user.name,
    role: user.role,
    action: action,
    details: details,
    ip: ip
  };

  window.appState.activityLogs.unshift(logEntry);

  // Giới hạn lưu tối đa 150 mục nhật ký gần nhất
  if (window.appState.activityLogs.length > 150) {
    window.appState.activityLogs = window.appState.activityLogs.slice(0, 150);
  }

  window.saveStateToLocalStorage();

  // Cập nhật lại giao diện bảng log nếu đang ở tab users
  if (window.appState.currentTab === 'users' && typeof window.renderActivityLogs === 'function') {
    window.renderActivityLogs();
  }
};

// Cập nhật giao diện người dùng trên Header & Profile
window.updateUserUI = function() {
  const u = window.appState.currentUser || (window.appState.users && window.appState.users[0]);
  if (!u) return;

  const role = window.normalizeRole ? window.normalizeRole(u.role) : (u.role || 'student');
  const isAdmin = (role === 'admin');
  const isStudent = (role === 'student');
  const roleContainer = document.getElementById('header-role-switcher-container');
  const select = document.getElementById('user-role-select');
  const staticBadge = document.getElementById('header-role-static-badge');
  const staticName = document.getElementById('header-role-static-name');
  const roleLabel = document.getElementById('header-role-label');
  const userDisplay = document.getElementById('current-user-display');
  const roleDisplay = document.getElementById('current-role-display');
  const badgeAvatar = document.getElementById('user-header-badge-avatar');

  if (userDisplay) userDisplay.textContent = u.name;
  if (roleDisplay) roleDisplay.textContent = `${u.roleName || role} • TNUS`;
  if (badgeAvatar) badgeAvatar.textContent = u.avatar || '👤';

  // KIỂM SOÁT BẢO MẬT & ĐIỀU KHIỂN HEADER:
  // - Ẩn roleContainer cho mọi vai trò không phải Admin, VÀ ẩn luôn tại giao diện phân quyền của Admin theo yêu cầu
  const isUsersTab = (window.appState && window.appState.currentTab === 'users');
  if (roleContainer && roleContainer.style) {
    roleContainer.style.display = 'none';
  }

  if (select && select.style) {
    select.value = role;
    select.style.display = 'none';
    select.setAttribute('disabled', 'true');
    if (staticBadge && staticBadge.style) staticBadge.style.display = 'none';
    if (roleLabel && roleLabel.style) roleLabel.style.display = 'none';
  }

  // Cập nhật thẻ profile trên Tab 6
  const headerAvatar = document.getElementById('user-header-avatar');
  const headerName = document.getElementById('user-header-name');
  const headerRole = document.getElementById('user-header-role');

  if (headerAvatar) headerAvatar.textContent = u.avatar || '👤';
  if (headerName) headerName.textContent = u.name;
  if (headerRole) {
    const roleCfg = (typeof ROLE_PERMISSIONS !== 'undefined' && ROLE_PERMISSIONS[role]) ? ROLE_PERMISSIONS[role] : { label: u.roleName || role };
    headerRole.innerHTML = `<i class="fa-solid fa-circle-check text-[10px]"></i><span>${roleCfg.label}</span>`;
  }

  // Tự động áp dụng giới hạn giao diện theo vai trò (RBAC UI Enforcement)
  if (typeof window.applyRoleRestrictionsToUI === 'function') {
    window.applyRoleRestrictionsToUI();
  }
};

// Chuyển đổi vai trò người dùng (Role Switcher trên Header - CHỈ DÀNH CHO ADMIN)
function initUserRoleSwitcher() {
  const select = document.getElementById('user-role-select');

  window.updateUserUI();

  if (select) {
    select.addEventListener('change', (e) => {
      const curUser = window.appState.currentUser;
      const curRole = window.normalizeRole ? window.normalizeRole(curUser?.role) : (curUser?.role || 'student');

      // Chặn ngay lập tức nếu vai trò hiện hành không phải Admin
      if (curRole !== 'admin') {
        e.preventDefault();
        e.stopPropagation();
        select.value = curRole;
        window.updateUserUI();
        Swal.fire({
          icon: 'warning',
          title: 'Không được phép chuyển đổi vai trò',
          text: 'Chức năng chuyển đổi vai trò chỉ dành riêng cho Quản trị viên (Admin). Các tài khoản Quản lý phòng máy, Giảng viên và Sinh viên không được phép tự ý chuyển đổi.',
          confirmButtonColor: '#2563eb'
        });
        return false;
      }

      const selectedRole = e.target.value;

      // Sinh viên / Khách: Cho phép chuyển xem trực quan ngay
      if (selectedRole === 'student') {
        const targetUser = window.getRoleUser(selectedRole);
        if (targetUser) {
          window.appState.currentUser = targetUser;
          window.saveStateToLocalStorage();
          window.updateUserUI();
          if (window.applyRoleRestrictionsToUI) window.applyRoleRestrictionsToUI();
          window.logUserActivity('Đổi vai trò', `Chuyển sang vai trò: Sinh viên / Tra cứu`);
          window.switchTab('simulation');
        }
        return;
      }

      // Quản lý phòng máy, Giảng viên, Sinh viên: BẮT BUỘC ĐĂNG NHẬP XÁC THỰC
      // Chỉ kích hoạt giao diện khi đăng nhập thành công!
      if (selectedRole !== 'admin') {
        select.value = curRole; // Giữ nguyên vai trò hiện hành cho tới khi xác thực thành công
        if (typeof window.openRoleLoginModal === 'function') {
          window.openRoleLoginModal(selectedRole);
        }
        return;
      }

      const targetUser = window.getRoleUser(selectedRole);
      if (targetUser) {
        window.appState.currentUser = targetUser;
        window.saveStateToLocalStorage();
        window.updateUserUI();
        if (window.applyRoleRestrictionsToUI) window.applyRoleRestrictionsToUI();
        window.logUserActivity('Đổi vai trò', `Chuyển sang vai trò: ${targetUser.roleName} (${targetUser.name})`);
        
        if (window.renderUserAccountsTable) window.renderUserAccountsTable();
        if (window.updateUserKPIs) window.updateUserKPIs();

        Swal.fire({
          icon: 'info',
          title: `Đã chuyển vai trò: ${targetUser.roleName}`,
          text: `Đang thao tác với quyền: ${targetUser.name} (${targetUser.roleName})`,
          timer: 1500,
          showConfirmButton: false
        });
      }
    });
  }
}

// Chuyển phiên làm việc sang một tài khoản cụ thể (CHỈ DÀNH CHO ADMIN)
window.switchToUser = function(userId) {
  const curUser = window.appState.currentUser;
  const curRole = window.normalizeRole ? window.normalizeRole(curUser?.role) : (curUser?.role || 'student');
  if (curRole !== 'admin') {
    Swal.fire({
      icon: 'warning',
      title: 'Không có quyền chuyển đổi tài khoản',
      text: 'Chức năng chuyển đổi tài khoản chỉ dành riêng cho Quản trị viên (Admin). Các tài khoản Quản lý phòng máy, Giảng viên và Sinh viên không được phép thực hiện.',
      confirmButtonColor: '#2563eb'
    });
    return;
  }

  const targetUser = window.appState.users.find(u => u.id === userId);
  if (!targetUser) return;

  if (targetUser.status === 'locked') {
    Swal.fire({
      icon: 'error',
      title: 'Tài khoản đã bị khóa',
      text: `Tài khoản ${targetUser.name} (@${(targetUser.username || '').replace(/^@+/, '')}) hiện đang ở trạng thái khóa an toàn. Vui lòng mở khóa trước khi kích hoạt phiên làm việc.`,
      confirmButtonColor: '#2563eb'
    });
    return;
  }

  // Đặt người dùng hiện hành là targetUser
  window.appState.currentUser = targetUser;
  window.saveStateToLocalStorage();
  window.updateUserUI();
  if (typeof window.applyRoleRestrictionsToUI === 'function') {
    window.applyRoleRestrictionsToUI();
  }
  window.logUserActivity('Đổi phiên đăng nhập', `Quản trị viên chuyển sang làm việc dưới danh nghĩa ${targetUser.name} (${targetUser.roleName})`, 'users', 'SUCCESS');

  if (window.renderUserAccountsTable) window.renderUserAccountsTable();
  if (window.updateUserKPIs) window.updateUserKPIs();

  // Tự động chuyển hướng không gian làm việc phù hợp với vai trò được kích hoạt
  const targetRole = window.normalizeRole ? window.normalizeRole(targetUser.role) : targetUser.role;
  let targetTab = 'dashboard';
  let tabName = 'Dashboard Tổng quan';

  if (targetRole === 'teacher' || targetRole === 'student') {
    targetTab = 'schedule';
    tabName = 'Lịch Thi - Thực hành';
  } else if (targetRole === 'lab_manager') {
    targetTab = 'computers';
    tabName = 'Quản lý Thiết bị (104 máy)';
  } else if (targetRole === 'admin') {
    targetTab = 'dashboard';
    tabName = 'Dashboard Tổng quan';
  }

  if (typeof window.switchTab === 'function') {
    window.switchTab(targetTab);
  }

  Swal.fire({
    icon: 'success',
    title: `Đã kích hoạt: ${targetUser.name}`,
    html: `
      <div class="text-xs text-slate-600 text-left space-y-2 mt-1">
        <div>Vai trò: <strong class="text-blue-600 font-bold">${targetUser.roleName || targetRole}</strong> • Username: <span class="font-mono font-bold">@${(targetUser.username || '').replace(/^@+/, '')}</span></div>
        <div>Đơn vị: ${targetUser.department || 'Khoa Toán - Tin, TNUS'}</div>
        <div class="p-2 bg-blue-50 border border-blue-200 rounded-lg text-blue-700 text-xs flex items-center gap-1.5 font-semibold">
          <i class="fa-solid fa-arrow-right text-blue-600"></i>
          <span>Đã tự động chuyển đến không gian làm việc: <strong>${tabName}</strong></span>
        </div>
        <p class="text-2xs text-slate-400 italic">Khi hoàn tất kiểm tra, bạn có thể ấn nút "Đăng xuất" ở thanh menu trên cùng để đăng nhập lại tài khoản Admin.</p>
      </div>
    `,
    timer: 2200,
    showConfirmButton: false
  });
};

// Khởi tạo Module Quản lý người dùng
window.initUserModule = function() {
  const searchInput = document.getElementById('user-search-input');
  const roleFilter = document.getElementById('user-role-filter');
  const statusFilter = document.getElementById('user-status-filter');
  const auditSearch = document.getElementById('audit-log-search');

  let debounceTimer = null;
  if (searchInput) {
    searchInput.addEventListener('input', () => {
      clearTimeout(debounceTimer);
      debounceTimer = setTimeout(() => {
        if (window.userPagination) window.userPagination.page = 1;
        window.renderUserAccountsTable();
      }, 200);
    });
  }

  if (roleFilter) {
    roleFilter.addEventListener('change', () => {
      const currentVal = roleFilter.value || 'all';
      const roleKeys = ['all', 'admin', 'lab_manager', 'teacher', 'student'];
      roleKeys.forEach(r => {
        const card = document.getElementById(`kpi-card-${r}`);
        if (card) {
          if (r === currentVal) {
            card.classList.add('ring-2', 'ring-blue-500', 'ring-offset-1', 'shadow-md');
          } else {
            card.classList.remove('ring-2', 'ring-blue-500', 'ring-offset-1', 'shadow-md');
          }
        }
      });
      window.renderUserAccountsTable();
    });
  }

  if (statusFilter) {
    statusFilter.addEventListener('change', () => {
      window.renderUserAccountsTable();
    });
  }

  if (auditSearch) {
    auditSearch.addEventListener('input', (e) => {
      window.renderActivityLogs(e.target.value);
    });
  }

  window.renderUserAccountsTable();
  window.updateUserKPIs();
  window.renderActivityLogs();
};

// Làm mới bộ lọc và nạp lại danh sách tài khoản
window.resetUserFilters = function() {
  const searchInput = document.getElementById('user-search-input');
  const roleFilter = document.getElementById('user-role-filter');
  const statusFilter = document.getElementById('user-status-filter');
  if (searchInput) searchInput.value = '';
  if (roleFilter) roleFilter.value = 'all';
  if (statusFilter) statusFilter.value = 'all';
  if (window.userPagination) window.userPagination.page = 1;

  const roleKeys = ['all', 'admin', 'lab_manager', 'teacher', 'student'];
  roleKeys.forEach(r => {
    const card = document.getElementById(`kpi-card-${r}`);
    if (card) {
      if (r === 'all') {
        card.classList.add('ring-2', 'ring-blue-500', 'ring-offset-1', 'shadow-md');
      } else {
        card.classList.remove('ring-2', 'ring-blue-500', 'ring-offset-1', 'shadow-md');
      }
    }
  });

  window.renderUserAccountsTable();
  window.updateUserKPIs();
  Swal.fire({
    toast: true,
    position: 'top-end',
    icon: 'success',
    title: 'Đã làm mới danh sách tài khoản!',
    showConfirmButton: false,
    timer: 1500
  });
};

// Kết xuất bảng tài khoản người dùng
window.renderUserAccountsTable = function() {
  const tbody = document.getElementById('user-accounts-table-body');
  const emptyState = document.getElementById('user-accounts-empty-state');
  if (!tbody) return;

  const searchVal = (document.getElementById('user-search-input')?.value || '').toLowerCase().trim();
  const roleVal = document.getElementById('user-role-filter')?.value || 'all';
  const statusVal = document.getElementById('user-status-filter')?.value || 'all';

  let list = [...(window.appState.users || [])];

  if (roleVal !== 'all') {
    list = list.filter(u => u.role === roleVal);
  }

  if (statusVal !== 'all') {
    list = list.filter(u => (u.status || 'active') === statusVal);
  }

  if (searchVal) {
    list = list.filter(u => 
      (u.id && u.id.toLowerCase().includes(searchVal)) ||
      (u.name && u.name.toLowerCase().includes(searchVal)) ||
      (u.username && u.username.toLowerCase().includes(searchVal)) ||
      (u.email && u.email.toLowerCase().includes(searchVal)) ||
      (u.phone && u.phone.includes(searchVal)) ||
      (u.department && u.department.toLowerCase().includes(searchVal))
    );
  }

  const totalFiltered = list.length;

  // Cập nhật phân trang
  const pageSize = window.userPagination?.pageSize || 8;
  const totalPages = Math.ceil(totalFiltered / pageSize) || 1;
  if (window.userPagination.page > totalPages) window.userPagination.page = totalPages;
  const currentPage = window.userPagination.page || 1;

  const startIdx = (currentPage - 1) * pageSize;
  const endIdx = Math.min(startIdx + pageSize, totalFiltered);
  const pagedList = list.slice(startIdx, endIdx);

  // Cập nhật thanh hiển thị phân trang
  const pStart = document.getElementById('user-page-start');
  const pEnd = document.getElementById('user-page-end');
  const pTotal = document.getElementById('user-page-total');
  const pCurrent = document.getElementById('user-page-current');
  const btnPrev = document.getElementById('btn-user-prev');
  const btnNext = document.getElementById('btn-user-next');

  if (pStart) pStart.textContent = totalFiltered > 0 ? (startIdx + 1) : 0;
  if (pEnd) pEnd.textContent = endIdx;
  if (pTotal) pTotal.textContent = totalFiltered;
  if (pCurrent) pCurrent.textContent = currentPage;
  if (btnPrev) btnPrev.disabled = currentPage <= 1;
  if (btnNext) btnNext.disabled = currentPage >= totalPages;

  if (totalFiltered === 0) {
    tbody.innerHTML = '';
    if (emptyState) emptyState.classList.remove('hidden');
    return;
  }

  if (emptyState) emptyState.classList.add('hidden');

  const currentUserId = window.appState.currentUser?.id;

  const roleBadges = {
    admin: { label: 'Quản trị viên (Admin)', bg: 'bg-blue-100 text-blue-800 border-blue-200' },
    lab_manager: { label: 'Quản lý phòng máy', bg: 'bg-indigo-100 text-indigo-800 border-indigo-200' },
    teacher: { label: 'Giảng viên', bg: 'bg-emerald-100 text-emerald-800 border-emerald-200' },
    student: { label: 'Sinh viên', bg: 'bg-purple-100 text-purple-800 border-purple-200' }
  };

  tbody.innerHTML = pagedList.map(user => {
    const isCurrent = user.id === currentUserId;
    const isLocked = user.status === 'locked';
    const isRootAdmin = user.id === 'USR-01';
    const roleCfg = roleBadges[user.role] || { label: user.roleName || user.role, bg: 'bg-slate-100 text-slate-800 border-slate-200' };

    return `
      <tr class="hover:bg-slate-50/90 transition border-b border-slate-100 ${isCurrent ? 'bg-blue-50/40 font-medium' : ''}">
        <!-- Cột Mã (Hiển thị rõ nét, không gãy dòng) -->
        <td class="py-3 px-3 text-center whitespace-nowrap">
          <span class="font-mono font-extrabold text-blue-700 bg-blue-50 px-2.5 py-0.5 rounded-lg border border-blue-200 text-xs shadow-2xs">${user.id}</span>
        </td>

        <!-- Cột Thông tin người dùng -->
        <td class="py-3 px-4 min-w-[210px]">
          <div class="flex items-center space-x-2.5">
            <div class="w-9 h-9 rounded-xl bg-slate-100 border border-slate-200 flex items-center justify-center text-lg shadow-xs shrink-0">
              ${user.avatar || '👤'}
            </div>
            <div class="min-w-0">
              <div class="font-bold text-slate-900 text-xs flex items-center gap-1.5 flex-wrap">
                <span class="truncate">${user.name}</span>
                ${isCurrent ? '<span class="px-1.5 py-0.2 rounded text-[9px] bg-blue-600 text-white font-extrabold uppercase shadow-2xs">Bạn</span>' : ''}
              </div>
              <div class="text-[11px] text-slate-500 font-mono">@${(user.username || '').replace(/^@+/, '')}</div>
            </div>
          </div>
        </td>

        <!-- Cột Vai trò phân quyền (Hiển thị rõ chức năng & quyền hạn) -->
        <td class="py-3 px-3 min-w-[150px]">
          <div class="flex flex-col items-start gap-1">
            <span class="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-bold border shadow-2xs ${roleCfg.bg}">
              ${roleCfg.label}
            </span>
            <div class="text-[10px] text-slate-500 font-medium leading-tight">
              ${window.getRoleDutySummary ? window.getRoleDutySummary(user.role) : (user.roleName || user.role)}
            </div>
            <button onclick="window.viewRoleDetailModal('${user.role}')" class="text-[10px] text-blue-600 hover:text-blue-800 hover:underline flex items-center gap-1 font-semibold transition" title="Xem danh sách quyền hạn chi tiết của vai trò này">
              <i class="fa-solid fa-shield-halved text-[9px]"></i>
              <span>Xem quyền hạn</span>
            </button>
          </div>
        </td>

        <!-- Cột Đơn vị & Liên hệ -->
        <td class="py-3 px-3 min-w-[190px] text-xs">
          <div class="text-slate-800 font-semibold truncate max-w-[220px]" title="${user.department || 'Khoa Toán - Tin, TNUS'}">${user.department || 'Khoa Toán - Tin, TNUS'}</div>
          <div class="text-slate-500 font-mono text-[11px] flex flex-col gap-0.5 mt-1">
            <span class="flex items-center gap-1 text-slate-600 truncate max-w-[220px]" title="${user.email || 'Chưa có email'}"><i class="fa-regular fa-envelope text-slate-400"></i>${user.email || 'chua_co@tnus.edu.vn'}</span>
            ${user.phone ? `<span class="flex items-center gap-1 text-blue-700 font-bold"><i class="fa-solid fa-phone text-blue-500"></i>${user.phone}</span>` : ''}
          </div>
        </td>

        <!-- Cột Trạng thái -->
        <td class="py-3 px-3 text-center whitespace-nowrap">
          ${isLocked ? `
            <span class="inline-flex items-center px-2.5 py-1 rounded-full text-[11px] font-bold bg-rose-100 text-rose-700 border border-rose-200 shadow-2xs">
              <i class="fa-solid fa-lock mr-1 text-[10px]"></i>Đã khóa
            </span>
          ` : `
            <span class="inline-flex items-center px-2.5 py-1 rounded-full text-[11px] font-bold bg-emerald-100 text-emerald-700 border border-emerald-200 shadow-2xs">
              <i class="fa-solid fa-circle-check mr-1 text-[10px] text-emerald-600"></i>Hoạt động
            </span>
          `}
        </td>

        <!-- Cột Đăng nhập cuối -->
        <td class="py-3 px-3 text-center font-mono text-[11px] text-slate-500 whitespace-nowrap">
          ${user.lastLogin || 'Chưa đăng nhập'}
        </td>

        <!-- Cột Thao tác: Nhóm 6 nút thao tác chuẩn TNUS -->
        <td class="py-3 px-4 text-center whitespace-nowrap">
          <div class="flex items-center justify-center gap-1.5 flex-nowrap">
            <!-- Nút Kích hoạt / Đang dùng -->
            ${isCurrent ? `
              <span class="px-2 py-1 bg-slate-100 text-slate-500 border border-slate-200 rounded-md text-[11px] font-bold inline-flex items-center gap-1 cursor-default">
                <i class="fa-solid fa-check text-blue-600"></i>Đang dùng
              </span>
            ` : `
              <button onclick="window.switchToUser('${user.id}')" class="px-2 py-1 bg-blue-50 hover:bg-blue-600 hover:text-white text-blue-700 border border-blue-200 rounded-md text-[11px] font-bold transition shadow-2xs inline-flex items-center gap-1" title="Kích hoạt phiên làm việc của tài khoản này">
                <i class="fa-solid fa-right-to-bracket"></i>Kích hoạt
              </button>
            `}

            <!-- Nút Sao chép thông tin tài khoản (Gửi Zalo / Email) -->
            <button onclick="window.copyUserCredentials('${user.id}')" class="px-2 py-1 bg-cyan-50 hover:bg-cyan-600 hover:text-white text-cyan-700 border border-cyan-200 rounded-md text-[11px] font-bold transition shadow-2xs inline-flex items-center gap-1" title="Sao chép thông tin đăng nhập để gửi cho Cán bộ / Giảng viên">
              <i class="fa-regular fa-copy"></i>
              <span>Sao chép</span>
            </button>

            <!-- Nút Sửa -->
            <button onclick="window.showEditUserModal('${user.id}')" class="px-2 py-1 bg-amber-50 hover:bg-amber-600 hover:text-white text-amber-700 border border-amber-200 rounded-md text-[11px] font-bold transition shadow-2xs inline-flex items-center gap-1" title="Chỉnh sửa thông tin tài khoản">
              <i class="fa-solid fa-pen-to-square"></i>
              <span>Sửa</span>
            </button>

            <!-- Nút Reset MK -->
            <button onclick="window.resetUserPassword('${user.id}')" class="px-2 py-1 bg-purple-50 hover:bg-purple-600 hover:text-white text-purple-700 border border-purple-200 rounded-md text-[11px] font-bold transition shadow-2xs inline-flex items-center gap-1" title="Đặt lại mật khẩu về mặc định (Tnus@2026)">
              <i class="fa-solid fa-key"></i>
              <span>Reset MK</span>
            </button>

            <!-- Nút Khóa / Mở khóa -->
            ${isRootAdmin ? `
              <button disabled class="px-2 py-1 bg-slate-50 text-slate-300 border border-slate-200 rounded-md text-[11px] cursor-not-allowed" title="Tài khoản Quản trị viên gốc không thể bị khóa">
                <i class="fa-solid fa-shield"></i>
              </button>
            ` : `
              <button onclick="window.toggleUserStatus('${user.id}')" class="px-2 py-1 ${isLocked ? 'bg-emerald-50 text-emerald-700 border-emerald-300 hover:bg-emerald-600 hover:text-white' : 'bg-rose-50 text-rose-700 border-rose-300 hover:bg-rose-600 hover:text-white'} rounded-md text-[11px] font-bold transition shadow-2xs inline-flex items-center gap-1" title="${isLocked ? 'Mở khóa tài khoản này' : 'Khóa tài khoản này'}">
                <i class="fa-solid ${isLocked ? 'fa-lock-open' : 'fa-lock'}"></i>
                <span>${isLocked ? 'Mở' : 'Khóa'}</span>
              </button>
            `}

            <!-- Nút Xóa -->
            ${isRootAdmin ? `
              <button disabled class="px-2 py-1 bg-slate-50 text-slate-300 border border-slate-200 rounded-md text-[11px] cursor-not-allowed" title="Tài khoản Quản trị viên gốc không thể xóa">
                <i class="fa-solid fa-lock"></i>
              </button>
            ` : `
              <button onclick="window.deleteUser('${user.id}')" class="px-2 py-1 bg-slate-50 hover:bg-rose-600 hover:text-white text-slate-600 hover:border-rose-600 border border-slate-300 rounded-md text-[11px] font-bold transition shadow-2xs inline-flex items-center gap-1" title="Xóa tài khoản này">
                <i class="fa-regular fa-trash-can"></i>
                <span>Xóa</span>
              </button>
            `}
          </div>
        </td>
      </tr>
    `;
  }).join('');

  if (typeof window.updateRoleAccessCards === 'function') {
    window.updateRoleAccessCards();
  }
};

// Cập nhật thẻ hiển thị vai trò Giảng viên tại phân hệ Link Phân Quyền Web App (Tab 6)
window.updateRoleAccessCards = function() {
  const users = window.appState.users || [];
  const teachers = users.filter(u => {
    const r = window.normalizeRole ? window.normalizeRole(u.role) : u.role;
    return r === 'teacher' && (u.status || 'active') === 'active';
  });

  const nameEl = document.getElementById('role-access-teacher-name');
  const countEl = document.getElementById('role-access-teacher-count');
  const descEl = document.getElementById('role-access-teacher-desc');
  const btnEnter = document.getElementById('btn-role-access-teacher-enter');

  if (teachers.length > 0) {
    // Ưu tiên tài khoản giảng viên mới nhất được thêm vào
    const latestTeacher = teachers[teachers.length - 1];
    const cleanU = (latestTeacher.username || '').replace(/^@+/, '');
    if (nameEl) {
      nameEl.innerHTML = `<span>${latestTeacher.name}</span> <span class="text-[10px] text-emerald-600 font-mono font-normal">(@${cleanU})</span>`;
    }
    if (countEl) {
      countEl.textContent = teachers.length > 1 ? `${teachers.length} tài khoản` : 'teacher';
      countEl.title = `Hệ thống có ${teachers.length} tài khoản Giảng viên khả dụng`;
    }
    if (descEl) {
      descEl.textContent = teachers.length > 1 
        ? `${teachers.length} Giảng viên đã cấp quyền • Mở TKB & vào ca dạy` 
        : 'Mở thẳng Thời khóa biểu & vào ca dạy';
    }
    if (btnEnter) {
      btnEnter.title = `Đăng nhập tài khoản Giảng viên (${latestTeacher.name} - @${cleanU})`;
    }
  }
};

// Mở modal đăng nhập cho Giảng viên hiện hành / mới nhất
window.openCurrentTeacherLoginModal = function() {
  const users = window.appState.users || [];
  const teachers = users.filter(u => {
    const r = window.normalizeRole ? window.normalizeRole(u.role) : u.role;
    return r === 'teacher' && (u.status || 'active') === 'active';
  });

  if (teachers.length === 0) {
    window.openRoleLoginModal('teacher', 'schedule', 'giangvien');
    return;
  }
  if (teachers.length === 1) {
    const cleanU = (teachers[0].username || '').replace(/^@+/, '');
    window.openRoleLoginModal('teacher', 'schedule', cleanU);
    return;
  }
  // Nếu có nhiều giảng viên, ưu tiên tài khoản mới nhất do Admin tạo
  const latestTeacher = teachers[teachers.length - 1];
  const cleanU = (latestTeacher.username || '').replace(/^@+/, '');
  window.openRoleLoginModal('teacher', 'schedule', cleanU);
};

// Cập nhật thống kê KPI tài khoản
window.updateUserKPIs = function() {
  const users = window.appState.users || [];
  const total = users.length;
  // Quản trị viên (Admin)
  const adminCount = users.filter(u => u.role === 'admin').length;
  const managerCount = users.filter(u => u.role === 'lab_manager').length;
  const teacherCount = users.filter(u => u.role === 'teacher').length;
  const studentCount = users.filter(u => u.role === 'student').length;
  const activeCount = users.filter(u => (u.status || 'active') === 'active').length;

  const setEl = (id, val) => {
    const el = document.getElementById(id);
    if (el) el.textContent = val;
  };

  setEl('user-kpi-total', total);
  setEl('user-kpi-admin', adminCount);
  setEl('user-kpi-manager', managerCount);
  setEl('user-kpi-teacher', teacherCount);
  setEl('user-kpi-student', studentCount);
  setEl('user-kpi-active', `${activeCount}/${total}`);
};

// Hàm sao chép thông tin tài khoản để bàn giao cho Giảng viên / Cán bộ
window.copyUserCredentials = function(userId) {
  if (typeof window.checkPermission === 'function' && !window.checkPermission('manage_users', 'Sao chép thông tin đăng nhập tài khoản')) return;

  const user = (window.appState.users || []).find(u => u.id === userId);
  if (!user) return;

  const roleName = user.roleName || (window.appState.roles?.find(r => r.id === user.role)?.name) || user.role;
  const pass = user.initialPassword || (user.role === 'admin' ? 'Tnus@Admin2026' : 'Tnus@2026');
  const cleanUname = (user.username || '').replace(/^@+/, '');
  const baseUrl = (typeof window.getCanonicalAppUrl === 'function' ? window.getCanonicalAppUrl() : (window.location.origin + window.location.pathname)).split('?')[0].split('#')[0];
  const userNormRole = window.normalizeRole ? window.normalizeRole(user.role) : user.role;
  const userDestTab = (userNormRole === 'teacher' ? 'schedule' : (userNormRole === 'lab_manager' ? 'computers' : (userNormRole === 'student' ? 'schedule' : 'dashboard')));
  const uToken = (typeof window.encodeUserPayload === 'function') ? window.encodeUserPayload(user) : '';
  const directLoginUrl = `${baseUrl}?role=${userNormRole}&user=${cleanUname}&tab=${userDestTab}${uToken ? '&u_data=' + uToken : ''}`;

  const textToCopy = 
`KHOA TOÁN - TIN • TRƯỜNG ĐẠI HỌC KHOA HỌC (TNUS)
THÔNG TIN TÀI KHOẢN HỆ THỐNG PHÒNG MÁY:
• Họ và tên: ${user.name}
• Vai trò: ${roleName}
• Tên đăng nhập: @${cleanUname}
• Mật khẩu: ${pass}
• Đơn vị: ${user.department || 'Khoa Toán - Tin, TNUS'}
• Trạng thái: ${user.status === 'locked' ? 'Đang khóa' : 'Đang hoạt động'}
• Link đăng nhập trực tiếp: ${directLoginUrl}
---------------------------------------------
Quản trị viên hỗ trợ: ThS. Trịnh Minh Phú (0975.090.666 - phutm@tnus.edu.vn)`;

  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(textToCopy).catch(() => {});
  }

  Swal.fire({
    title: 'Sao Chép Thông Tin Tài Khoản',
    html: `
      <div class="text-left text-xs space-y-3 mt-1">
        <p class="text-slate-600">Thông tin tài khoản đã sẵn sàng để gửi cho Cán bộ / Giảng viên qua Zalo hoặc Email:</p>
        <div class="p-3 bg-slate-50 border border-slate-200 rounded-xl space-y-2 font-sans">
          <div class="flex items-center space-x-2 pb-2 border-b border-slate-200">
            <span class="text-2xl">${user.avatar || '👤'}</span>
            <div>
              <div class="font-bold text-slate-800 text-sm">${user.name}</div>
              <div class="text-slate-500 font-mono text-[11px]">${roleName} • ID: ${user.id}</div>
            </div>
          </div>
          <div class="grid grid-cols-2 gap-2 pt-1 text-[11px]">
            <div><span class="text-slate-500">Tên đăng nhập:</span> <strong class="font-mono text-blue-600 font-bold block">@${cleanUname}</strong></div>
            <div><span class="text-slate-500">Mật khẩu:</span> <strong class="font-mono text-emerald-600 font-bold block">${pass}</strong></div>
            <div><span class="text-slate-500">Email:</span> <span class="font-mono text-slate-700 block truncate">${user.email || 'Chưa cập nhật'}</span></div>
            <div><span class="text-slate-500">Trạng thái:</span> <span class="${user.status === 'locked' ? 'text-rose-600 font-bold' : 'text-emerald-600 font-bold'} block">${user.status === 'locked' ? 'Đã khóa' : 'Hoạt động'}</span></div>
          </div>
          <div class="pt-2 border-t border-slate-200">
            <span class="text-slate-500 text-[10px]">Link đăng nhập trực tiếp (tự động điền tài khoản):</span>
            <div class="p-1.5 bg-blue-50 border border-blue-200 rounded text-[10px] font-mono text-blue-700 truncate select-all">${directLoginUrl}</div>
          </div>
        </div>
        <div>
          <label class="block font-bold text-slate-700 mb-1">Nội dung chi tiết (Copy & Paste):</label>
          <textarea id="copy-user-raw-text" readonly class="w-full h-28 p-2 bg-slate-100 border border-slate-300 rounded-lg font-mono text-[11px] text-slate-700 focus:outline-none resize-none">${textToCopy}</textarea>
        </div>
      </div>
    `,
    showCancelButton: true,
    confirmButtonText: '<i class="fa-regular fa-copy mr-1.5"></i>Sao chép toàn bộ',
    cancelButtonText: 'Đóng',
    confirmButtonColor: '#0284c7',
    cancelButtonColor: '#64748b',
    width: '520px',
    didOpen: () => {
      const textarea = document.getElementById('copy-user-raw-text');
      if (textarea) textarea.select();
    }
  }).then(res => {
    if (res.isConfirmed) {
      const textarea = document.getElementById('copy-user-raw-text');
      if (textarea) {
        textarea.select();
        try { document.execCommand('copy'); } catch (e) {}
      }
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(textToCopy).catch(() => {});
      }
      Swal.fire({
        toast: true,
        position: 'top-end',
        icon: 'success',
        title: 'Đã sao chép vào bộ nhớ tạm!',
        text: `Đã sao chép thông tin tài khoản của ${user.name}`,
        showConfirmButton: false,
        timer: 2000
      });
    }
  });
};

// Hàm tự động gợi ý Username từ Họ và tên theo chuẩn TNUS
function generateUsernameFromName(name) {
  if (!name) return '';
  let clean = name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D');
  clean = clean.replace(/^(ThS|TS|PGS|GS|CN|KS)\.?\s+/i, '').trim();
  const parts = clean.split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '';
  if (parts.length === 1) return parts[0].toLowerCase().replace(/[^a-z0-9]/g, '');
  const lastName = parts[parts.length - 1].toLowerCase().replace(/[^a-z0-9]/g, '');
  const initials = parts.slice(0, -1).map(p => p[0].toLowerCase().replace(/[^a-z0-9]/g, '')).join('');
  return (lastName + initials).slice(0, 20);
}

// Modal Thêm người dùng mới
window.showAddUserModal = function() {
  if (!window.checkPermission('manage_users', 'Tạo tài khoản người dùng mới')) return;

  let maxIdNum = 0;
  (window.appState.users || []).forEach(u => {
    const match = (u.id || '').match(/USR-(\d+)/);
    if (match) {
      const num = parseInt(match[1], 10);
      if (num > maxIdNum) maxIdNum = num;
    }
  });
  const defaultId = 'USR-' + (maxIdNum + 1).toString().padStart(2, '0');

  Swal.fire({
    title: `
      <div class="flex items-center justify-between pb-3 border-b border-slate-200 w-full">
        <div class="flex items-center space-x-3 text-left">
          <div class="w-10 h-10 rounded-xl bg-gradient-to-br from-blue-500 to-indigo-600 text-white flex items-center justify-center text-lg shadow-sm">
            <i class="fa-solid fa-user-plus"></i>
          </div>
          <div>
            <div class="text-base font-black text-slate-900 leading-tight">Thêm Mới Tài Khoản Hệ Thống</div>
            <div class="text-xs text-slate-500 font-normal mt-0.5">Khoa Toán - Tin • Trường Đại học Khoa học (TNUS)</div>
          </div>
        </div>
        <div class="text-right">
          <span class="px-2.5 py-1 bg-blue-50 text-blue-700 border border-blue-200 rounded-lg text-xs font-mono font-bold tracking-wider">
            ${defaultId}
          </span>
        </div>
      </div>
    `,
    html: `
      <form id="form-add-user" class="text-left space-y-3.5 text-xs pt-2">
        <!-- 1. CHỌN VAI TRÒ HỆ THỐNG (ROLE CARDS) -->
        <div>
          <label class="block font-bold text-slate-700 mb-1.5 flex items-center justify-between">
            <span>1. Chọn vai trò tài khoản <span class="text-rose-500">*</span></span>
            <span class="text-2xs text-slate-400 font-normal">Xác định phân quyền trên 4 phòng máy</span>
          </label>
          <div class="grid grid-cols-2 sm:grid-cols-4 gap-2" id="add-user-role-cards">
            <!-- Quản lý PM -->
            <div class="cursor-pointer border-2 border-blue-600 bg-blue-50/70 rounded-xl p-2.5 text-center transition-all shadow-xs role-card flex flex-col items-center justify-center" data-role="lab_manager" data-avatar="🏢">
              <span class="text-2xl mb-1">🏢</span>
              <span class="font-bold text-blue-900 text-xs block leading-tight">Quản lý PM</span>
              <span class="text-[10px] text-blue-600/80 mt-0.5">Điều phối 4 phòng</span>
            </div>

            <!-- Giảng viên -->
            <div class="cursor-pointer border border-slate-200 bg-white hover:border-emerald-400 hover:bg-emerald-50/30 rounded-xl p-2.5 text-center transition-all hover:shadow-xs role-card flex flex-col items-center justify-center" data-role="teacher" data-avatar="👨‍🏫">
              <span class="text-2xl mb-1">👨‍🏫</span>
              <span class="font-bold text-slate-800 text-xs block leading-tight">Giảng viên</span>
              <span class="text-[10px] text-slate-500 mt-0.5">Dạy & Báo hỏng</span>
            </div>

            <!-- Admin -->
            <div class="cursor-pointer border border-slate-200 bg-white hover:border-indigo-400 hover:bg-indigo-50/30 rounded-xl p-2.5 text-center transition-all hover:shadow-xs role-card flex flex-col items-center justify-center" data-role="admin" data-avatar="🛡️">
              <span class="text-2xl mb-1">🛡️</span>
              <span class="font-bold text-slate-800 text-xs block leading-tight">Quản trị viên</span>
              <span class="text-[10px] text-slate-500 mt-0.5">Toàn quyền Admin</span>
            </div>

            <!-- Sinh viên -->
            <div class="cursor-pointer border border-slate-200 bg-white hover:border-purple-400 hover:bg-purple-50/30 rounded-xl p-2.5 text-center transition-all hover:shadow-xs role-card flex flex-col items-center justify-center" data-role="student" data-avatar="👨‍🎓">
              <span class="text-2xl mb-1">👨‍🎓</span>
              <span class="font-bold text-slate-800 text-xs block leading-tight">Sinh viên</span>
              <span class="text-[10px] text-slate-500 mt-0.5">Tra cứu & Sơ đồ 2D</span>
            </div>
          </div>
          <input type="hidden" id="add-user-role-val" value="lab_manager">
          <input type="hidden" id="add-user-avatar-val" value="🏢">
        </div>

        <!-- 2. HỌ VÀ TÊN & TÊN ĐĂNG NHẬP -->
        <div class="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
          <div>
            <label class="block font-bold text-slate-700 mb-1">
              2. Họ và tên cán bộ / giảng viên <span class="text-rose-500">*</span>
            </label>
            <div class="relative">
              <span class="absolute inset-y-0 left-0 pl-3 flex items-center text-slate-400 pointer-events-none">
                <i class="fa-solid fa-user text-xs"></i>
              </span>
              <input type="text" id="add-user-name" placeholder="vd: ThS. Trần Thu Hường" class="w-full pl-8 pr-3 py-2 border border-slate-300 rounded-lg text-xs font-semibold focus:ring-2 focus:ring-blue-500 focus:border-blue-500 focus:outline-none transition">
            </div>
          </div>

          <div>
            <label class="block font-bold text-slate-700 mb-1 flex items-center justify-between">
              <span>3. Tên đăng nhập (Username) <span class="text-rose-500">*</span></span>
              <span class="text-2xs text-blue-600 font-semibold" id="label-username-hint">Gợi ý tự động</span>
            </label>
            <div class="relative">
              <span class="absolute inset-y-0 left-0 pl-3 flex items-center text-slate-400 font-mono text-xs font-bold pointer-events-none">@</span>
              <input type="text" id="add-user-username" placeholder="qlphongmay hoặc huongtt" class="w-full pl-7 pr-3 py-2 border border-slate-300 rounded-lg font-mono text-xs font-bold text-slate-800 focus:ring-2 focus:ring-blue-500 focus:border-blue-500 focus:outline-none transition">
            </div>
          </div>
        </div>

        <!-- 3. MẬT KHẨU BAN ĐẦU & EMAIL TNUS -->
        <div class="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-0.5">
          <div>
            <label class="block font-bold text-slate-700 mb-1 flex items-center justify-between">
              <span>4. Mật khẩu khởi tạo <span class="text-rose-500">*</span></span>
              <span class="text-2xs text-slate-400 font-normal">Tối thiểu 6 ký tự</span>
            </label>
            <div class="relative">
              <span class="absolute inset-y-0 left-0 pl-3 flex items-center text-slate-400 pointer-events-none">
                <i class="fa-solid fa-key text-xs"></i>
              </span>
              <input type="password" id="add-user-password" value="Tnus@2026" class="w-full pl-8 pr-8 py-2 border border-slate-300 rounded-lg font-mono text-xs font-bold text-slate-800 focus:ring-2 focus:ring-blue-500 focus:border-blue-500 focus:outline-none transition">
              <button type="button" id="btn-toggle-add-pass" class="absolute inset-y-0 right-0 pr-2.5 flex items-center text-slate-400 hover:text-blue-600 transition cursor-pointer" title="Ẩn/Hiện mật khẩu">
                <i class="fa-solid fa-eye-slash text-xs" id="icon-toggle-add-pass"></i>
              </button>
            </div>
            <div class="flex items-center space-x-1.5 mt-1.5">
              <button type="button" id="btn-set-default-pass" class="px-2 py-0.5 bg-slate-100 hover:bg-slate-200 text-slate-600 text-2xs font-semibold rounded border border-slate-200 transition">
                Mặc định: Tnus@2026
              </button>
              <button type="button" id="btn-generate-rand-pass" class="px-2 py-0.5 bg-blue-50 hover:bg-blue-100 text-blue-700 text-2xs font-semibold rounded border border-blue-200 transition">
                <i class="fa-solid fa-wand-magic-sparkles mr-0.5"></i>Tạo ngẫu nhiên
              </button>
            </div>
          </div>

          <div>
            <label class="block font-bold text-slate-700 mb-1">
              5. Email ĐH Khoa học (TNUS)
            </label>
            <div class="relative">
              <span class="absolute inset-y-0 left-0 pl-3 flex items-center text-slate-400 pointer-events-none">
                <i class="fa-solid fa-envelope text-xs"></i>
              </span>
              <input type="email" id="add-user-email" placeholder="huongtt@tnus.edu.vn" class="w-full pl-8 pr-3 py-2 border border-slate-300 rounded-lg font-mono text-xs focus:ring-2 focus:ring-blue-500 focus:border-blue-500 focus:outline-none transition">
            </div>
            <p class="text-2xs text-slate-400 mt-1 italic leading-tight">Nhận thông báo lịch thực hành & xác thực mật khẩu</p>
          </div>
        </div>

        <!-- 4. THÔNG TIN BỔ SUNG: SỐ ĐIỆN THOẠI & ĐƠN VỊ CÔNG TÁC -->
        <div class="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-0.5">
          <div>
            <label class="block font-bold text-slate-700 mb-1">Số điện thoại liên hệ</label>
            <div class="relative">
              <span class="absolute inset-y-0 left-0 pl-3 flex items-center text-slate-400 pointer-events-none">
                <i class="fa-solid fa-phone text-xs"></i>
              </span>
              <input type="text" id="add-user-phone" placeholder="09xx.xxx.xxx" class="w-full pl-8 pr-3 py-2 border border-slate-300 rounded-lg text-xs focus:ring-2 focus:ring-blue-500 focus:border-blue-500 focus:outline-none transition">
            </div>
          </div>

          <div>
            <label class="block font-bold text-slate-700 mb-1">Đơn vị công tác / Bộ môn</label>
            <div class="relative">
              <span class="absolute inset-y-0 left-0 pl-3 flex items-center text-slate-400 pointer-events-none">
                <i class="fa-solid fa-building text-xs"></i>
              </span>
              <input type="text" id="add-user-dept" value="Tổ Quản trị Phòng máy - Khoa Toán - Tin" class="w-full pl-8 pr-3 py-2 border border-slate-300 rounded-lg text-xs focus:ring-2 focus:ring-blue-500 focus:border-blue-500 focus:outline-none transition">
            </div>
          </div>
        </div>
      </form>
    `,
    showCancelButton: true,
    confirmButtonText: '<i class="fa-solid fa-user-plus mr-1.5"></i>Tạo tài khoản',
    cancelButtonText: 'Hủy bỏ',
    confirmButtonColor: '#2563eb',
    cancelButtonColor: '#64748b',
    width: '620px',
    padding: '1.25rem',
    didOpen: () => {
      const nameInput = document.getElementById('add-user-name');
      const usernameInput = document.getElementById('add-user-username');
      const emailInput = document.getElementById('add-user-email');
      const passInput = document.getElementById('add-user-password');
      const deptInput = document.getElementById('add-user-dept');
      const btnTogglePass = document.getElementById('btn-toggle-add-pass');
      const iconTogglePass = document.getElementById('icon-toggle-add-pass');
      const btnSetDefaultPass = document.getElementById('btn-set-default-pass');
      const btnGenRandPass = document.getElementById('btn-generate-rand-pass');
      const roleCards = document.querySelectorAll('.role-card');
      const roleValInput = document.getElementById('add-user-role-val');
      const avatarValInput = document.getElementById('add-user-avatar-val');

      // Tương tác Role Cards
      roleCards.forEach(card => {
        card.addEventListener('click', () => {
          roleCards.forEach(c => {
            c.className = 'cursor-pointer border border-slate-200 bg-white hover:border-slate-300 rounded-xl p-2.5 text-center transition-all hover:shadow-xs role-card flex flex-col items-center justify-center';
            const spans = c.querySelectorAll('span');
            if (spans[1]) spans[1].className = 'font-bold text-slate-800 text-xs block leading-tight';
            if (spans[2]) spans[2].className = 'text-[10px] text-slate-500 mt-0.5';
          });

          const r = card.dataset.role;
          const av = card.dataset.avatar;
          roleValInput.value = r;
          avatarValInput.value = av;

          const spans = card.querySelectorAll('span');
          if (r === 'lab_manager') {
            card.className = 'cursor-pointer border-2 border-blue-600 bg-blue-50/70 rounded-xl p-2.5 text-center transition-all shadow-xs role-card flex flex-col items-center justify-center';
            if (spans[1]) spans[1].className = 'font-bold text-blue-900 text-xs block leading-tight';
            if (spans[2]) spans[2].className = 'text-[10px] text-blue-600/80 mt-0.5';
          } else if (r === 'teacher') {
            card.className = 'cursor-pointer border-2 border-emerald-600 bg-emerald-50/70 rounded-xl p-2.5 text-center transition-all shadow-xs role-card flex flex-col items-center justify-center';
            if (spans[1]) spans[1].className = 'font-bold text-emerald-900 text-xs block leading-tight';
            if (spans[2]) spans[2].className = 'text-[10px] text-emerald-600/80 mt-0.5';
          } else if (r === 'admin') {
            card.className = 'cursor-pointer border-2 border-indigo-600 bg-indigo-50/70 rounded-xl p-2.5 text-center transition-all shadow-xs role-card flex flex-col items-center justify-center';
            if (spans[1]) spans[1].className = 'font-bold text-indigo-900 text-xs block leading-tight';
            if (spans[2]) spans[2].className = 'text-[10px] text-indigo-600/80 mt-0.5';
          } else {
            card.className = 'cursor-pointer border-2 border-purple-600 bg-purple-50/70 rounded-xl p-2.5 text-center transition-all shadow-xs role-card flex flex-col items-center justify-center';
            if (spans[1]) spans[1].className = 'font-bold text-purple-900 text-xs block leading-tight';
            if (spans[2]) spans[2].className = 'text-[10px] text-purple-600/80 mt-0.5';
          }

          // Cập nhật gợi ý đơn vị
          if (deptInput && !deptInput.dataset.customized) {
            if (r === 'lab_manager') {
              deptInput.value = 'Tổ Quản trị Phòng máy - Khoa Toán - Tin';
            } else if (r === 'teacher') {
              deptInput.value = 'Bộ môn Tin học - Khoa Toán - Tin, TNUS';
            } else if (r === 'student') {
              deptInput.value = 'Sinh viên - Khoa Toán - Tin, TNUS';
            } else {
              deptInput.value = 'Khoa Toán - Tin, TNUS';
            }
          }
        });
      });

      // Tự động sinh Username & Email khi gõ họ tên nếu admin chưa gõ Username riêng
      let userTypedUsername = false;
      let userTypedEmail = false;

      if (usernameInput) {
        usernameInput.addEventListener('input', () => {
          userTypedUsername = true;
          const cleaned = usernameInput.value.toLowerCase().replace(/[^a-z0-9_.-]/g, '');
          if (usernameInput.value !== cleaned) usernameInput.value = cleaned;
          if (!userTypedEmail && emailInput) {
            emailInput.value = cleaned ? `${cleaned}@tnus.edu.vn` : '';
          }
        });
      }

      if (emailInput) {
        emailInput.addEventListener('input', () => {
          userTypedEmail = true;
        });
      }

      if (nameInput) {
        nameInput.addEventListener('input', () => {
          if (!userTypedUsername && usernameInput) {
            const suggested = generateUsernameFromName(nameInput.value);
            usernameInput.value = suggested;
            if (!userTypedEmail && emailInput) {
              emailInput.value = suggested ? `${suggested}@tnus.edu.vn` : '';
            }
          }
        });
      }

      if (deptInput) {
        deptInput.addEventListener('input', () => {
          deptInput.dataset.customized = 'true';
        });
      }

      // Ẩn/Hiện mật khẩu
      if (btnTogglePass && passInput && iconTogglePass) {
        btnTogglePass.addEventListener('click', () => {
          if (passInput.type === 'password') {
            passInput.type = 'text';
            iconTogglePass.className = 'fa-solid fa-eye text-xs text-blue-600';
          } else {
            passInput.type = 'password';
            iconTogglePass.className = 'fa-solid fa-eye-slash text-xs text-slate-400';
          }
        });
      }

      // Nút mật khẩu mặc định
      if (btnSetDefaultPass && passInput) {
        btnSetDefaultPass.addEventListener('click', () => {
          passInput.value = 'Tnus@2026';
          if (passInput.type === 'password') {
            passInput.type = 'text';
            if (iconTogglePass) iconTogglePass.className = 'fa-solid fa-eye text-xs text-blue-600';
          }
        });
      }

      // Nút tạo mật khẩu ngẫu nhiên
      if (btnGenRandPass && passInput) {
        btnGenRandPass.addEventListener('click', () => {
          const randNum = Math.floor(1000 + Math.random() * 9000);
          passInput.value = `Tnus@${randNum}`;
          passInput.type = 'text';
          if (iconTogglePass) iconTogglePass.className = 'fa-solid fa-eye text-xs text-blue-600';
        });
      }
    },
    preConfirm: () => {
      const username = (document.getElementById('add-user-username')?.value || '').trim().toLowerCase();
      const name = (document.getElementById('add-user-name')?.value || '').trim();
      const role = document.getElementById('add-user-role-val')?.value || 'lab_manager';
      const avatar = document.getElementById('add-user-avatar-val')?.value || '🏢';
      const dept = (document.getElementById('add-user-dept')?.value || '').trim();
      const email = (document.getElementById('add-user-email')?.value || '').trim();
      const phone = (document.getElementById('add-user-phone')?.value || '').trim();
      const rawPass = (document.getElementById('add-user-password')?.value || '').trim();

      if (!name) {
        Swal.showValidationMessage('Vui lòng nhập Họ và Tên Cán bộ / Giảng viên');
        return false;
      }

      if (!username) {
        Swal.showValidationMessage('Vui lòng nhập Tên Đăng Nhập (Username)');
        return false;
      }
      if (username.length < 3) {
        Swal.showValidationMessage('Tên đăng nhập phải có ít nhất 3 ký tự');
        return false;
      }
      if (!/^[a-z0-9_.-]+$/.test(username)) {
        Swal.showValidationMessage('Tên đăng nhập chỉ được chứa chữ thường, số và dấu gạch (_ . -)');
        return false;
      }
      if ((window.appState.users || []).some(u => (u.username || '').toLowerCase() === username)) {
        Swal.showValidationMessage(`Tên đăng nhập '@${username}' đã tồn tại! Vui lòng chọn tên khác.`);
        return false;
      }

      if (!rawPass) {
        Swal.showValidationMessage('Vui lòng nhập Mật Khẩu khởi tạo');
        return false;
      }
      if (rawPass.length < 6) {
        Swal.showValidationMessage('Mật khẩu phải có độ dài tối thiểu 6 ký tự để bảo mật');
        return false;
      }

      const roleObj = (window.appState.roles || SYSTEM_ROLES || []).find(r => r.id === role);
      const roleName = roleObj ? roleObj.name : (role === 'lab_manager' ? 'Quản lý phòng máy' : (role === 'teacher' ? 'Giảng viên' : (role === 'admin' ? 'Quản trị viên' : 'Sinh viên')));
      const salt = 'TNUS_KHOA_TOAN_TIN_2026';
      const rolePerms = (typeof DEFAULT_ROLE_PERMISSIONS !== 'undefined' && DEFAULT_ROLE_PERMISSIONS[role]) 
        ? [...DEFAULT_ROLE_PERMISSIONS[role]] 
        : [];

      return {
        id: defaultId,
        username,
        name,
        role,
        roleName,
        department: dept || (role === 'lab_manager' ? 'Tổ Quản trị Phòng máy - Khoa Toán - Tin' : (role === 'teacher' ? 'Bộ môn Tin học - Khoa Toán - Tin, TNUS' : 'Khoa Toán - Tin, TNUS')),
        avatar,
        email: email || `${username}@tnus.edu.vn`,
        phone: phone || '',
        status: 'active',
        initialPassword: rawPass,
        passwordHash: typeof hashPassword === 'function' ? hashPassword(rawPass, salt) : 'sha256_' + rawPass,
        salt: salt,
        permissions: rolePerms,
        failedLogins: 0,
        createdAt: new Date().toISOString().split('T')[0],
        lastLogin: 'Chưa đăng nhập'
      };
    }
  }).then(result => {
    if (result.isConfirmed && result.value) {
      const newUser = result.value;
      if (!Array.isArray(window.appState.users)) window.appState.users = [];
      if (Array.isArray(window.appState.deletedUserIds)) {
        const cleanU = (newUser.username || '').toLowerCase().replace(/^@+/, '');
        window.appState.deletedUserIds = window.appState.deletedUserIds.filter(x => {
          const lx = String(x).toLowerCase();
          return lx !== cleanU && lx !== String(newUser.id || '').toLowerCase();
        });
      }
      window.appState.users.push(newUser);
      window.saveStateToLocalStorage();
      window.logUserActivity('Thêm tài khoản', `Tạo tài khoản mới ${newUser.name} (@${newUser.username}) với vai trò ${newUser.roleName}`);
      window.renderUserAccountsTable();
      window.updateUserKPIs();
      if (typeof window.updateRoleAccessCards === 'function') window.updateRoleAccessCards();

      // Hiển thị Card bàn giao tài khoản kèm nút Sao chép 1-click
      const baseUrl = (typeof window.getCanonicalAppUrl === 'function' ? window.getCanonicalAppUrl() : (window.location.origin + window.location.pathname)).split('?')[0].split('#')[0];
      const newRoleNorm = window.normalizeRole ? window.normalizeRole(newUser.role) : newUser.role;
      const newDestTab = (newRoleNorm === 'teacher' ? 'schedule' : (newRoleNorm === 'lab_manager' ? 'computers' : (newRoleNorm === 'student' ? 'schedule' : 'dashboard')));
      const uToken = (typeof window.encodeUserPayload === 'function') ? window.encodeUserPayload(newUser) : '';
      const directLoginUrl = `${baseUrl}?role=${newRoleNorm}&user=${newUser.username}&tab=${newDestTab}${uToken ? '&u_data=' + uToken : ''}`;
      const textToCopy = 
`KHOA TOÁN - TIN • TRƯỜNG ĐẠI HỌC KHOA HỌC (TNUS)
THÔNG TIN TÀI KHOẢN HỆ THỐNG PHÒNG MÁY:
• Họ và tên: ${newUser.name}
• Vai trò: ${newUser.roleName}
• Tên đăng nhập: @${newUser.username}
• Mật khẩu: ${newUser.initialPassword}
• Đơn vị: ${newUser.department}
• Link đăng nhập trực tiếp: ${directLoginUrl}
---------------------------------------------
Quản trị viên hỗ trợ: ThS. Trịnh Minh Phú (0975.090.666 - phutm@tnus.edu.vn)`;

      Swal.fire({
        icon: 'success',
        title: 'Tạo Tài Khoản Thành Công!',
        html: `
          <div class="text-left text-xs space-y-3 mt-1">
            <p class="text-slate-600">Tài khoản đã sẵn sàng trong hệ thống. Quản trị viên có thể sao chép thông tin dưới đây để gửi cho cán bộ qua Zalo/Email:</p>
            <div class="p-3.5 bg-slate-50 border border-slate-200 rounded-xl space-y-2">
              <div class="flex items-center space-x-3 pb-2 border-b border-slate-200">
                <span class="text-3xl">${newUser.avatar}</span>
                <div>
                  <div class="font-bold text-slate-800 text-sm">${newUser.name}</div>
                  <div class="text-slate-500 font-mono">${newUser.roleName} • ID: ${newUser.id}</div>
                </div>
              </div>
              <div class="grid grid-cols-2 gap-2 pt-1">
                <div><span class="text-slate-500">Tên đăng nhập:</span> <strong class="font-mono text-blue-600 font-bold block text-sm">@${newUser.username}</strong></div>
                <div><span class="text-slate-500">Mật khẩu:</span> <strong class="font-mono text-emerald-600 font-bold block text-sm">${newUser.initialPassword}</strong></div>
                <div><span class="text-slate-500">Email:</span> <span class="font-mono text-slate-700 block">${newUser.email}</span></div>
                <div><span class="text-slate-500">Đơn vị:</span> <span class="text-slate-700 block">${newUser.department}</span></div>
              </div>
            </div>
            <div class="p-2.5 bg-amber-50 border border-amber-200 rounded-lg text-amber-800 text-2xs flex items-center space-x-2">
              <i class="fa-solid fa-circle-info text-amber-600 text-sm shrink-0"></i>
              <span>Cán bộ có thể dùng ngay Tên đăng nhập và Mật khẩu này để đăng nhập vào phân hệ phòng máy.</span>
            </div>
          </div>
        `,
        showCancelButton: true,
        confirmButtonText: '<i class="fa-regular fa-copy mr-1.5"></i>Sao chép thông tin tài khoản',
        cancelButtonText: 'Đóng',
        confirmButtonColor: '#0284c7',
        cancelButtonColor: '#64748b',
        width: '560px'
      }).then(copyRes => {
        if (copyRes.isConfirmed) {
          if (navigator.clipboard && navigator.clipboard.writeText) {
            navigator.clipboard.writeText(textToCopy).then(() => {
              Swal.fire({
                icon: 'success',
                title: 'Đã sao chép vào bộ nhớ tạm!',
                text: 'Bạn có thể dán (Ctrl+V) để gửi cho Cán bộ / Giảng viên.',
                timer: 2200,
                showConfirmButton: false
              });
            }).catch(() => {
              prompt('Sao chép thông tin tài khoản dưới đây:', textToCopy);
            });
          } else {
            prompt('Sao chép thông tin tài khoản dưới đây:', textToCopy);
          }
        }
      });
    }
  });
};

// Modal Chỉnh sửa người dùng
window.showEditUserModal = function(userId) {
  if (!window.checkPermission('manage_users', 'Chỉnh sửa tài khoản người dùng')) return;

  const user = window.appState.users.find(u => u.id === userId);
  if (!user) return;

  Swal.fire({
    title: `
      <div class="flex items-center space-x-2 text-left">
        <div class="w-8 h-8 rounded-lg bg-amber-100 text-amber-600 flex items-center justify-center text-base">
          <i class="fa-solid fa-user-pen"></i>
        </div>
        <div>
          <div class="text-base font-bold text-slate-900">Cập Nhật Tài Khoản ${user.id}</div>
          <div class="text-xs text-slate-500 font-normal">@${user.username} • Khoa Toán - Tin TNUS</div>
        </div>
      </div>
    `,
    html: `
      <form id="form-edit-user" class="text-left space-y-3 text-xs max-h-[70vh] overflow-y-auto pr-1">
        <div class="grid grid-cols-2 gap-3">
          <div>
            <label class="block font-bold text-slate-700 mb-1">Mã Tài Khoản</label>
            <input type="text" value="${user.id}" readonly class="w-full p-2 bg-slate-100 border border-slate-300 rounded font-mono font-bold text-slate-600 text-xs">
          </div>
          <div>
            <label class="block font-bold text-slate-700 mb-1">Tên Đăng Nhập (Username) ${user.id === 'USR-01' ? '' : '<span class="text-rose-500">*</span>'}</label>
            <div class="relative">
              <span class="absolute inset-y-0 left-0 pl-2.5 flex items-center text-slate-400 font-mono text-xs font-bold pointer-events-none">@</span>
              <input type="text" id="edit-user-username" value="${(user.username || '').replace(/^@+/, '')}" ${user.id === 'USR-01' ? 'readonly class="w-full pl-7 pr-2 py-2 bg-slate-100 border border-slate-300 rounded font-mono text-slate-600 text-xs cursor-not-allowed"' : 'class="w-full pl-7 pr-2 py-2 border border-slate-300 rounded font-mono text-xs font-bold text-slate-800 focus:ring-1 focus:ring-blue-500 focus:outline-none"'}>
            </div>
          </div>
        </div>

        <div class="grid grid-cols-2 gap-3">
          <div>
            <label class="block font-bold text-slate-700 mb-1">Họ và Tên Cán Bộ <span class="text-rose-500">*</span></label>
            <input type="text" id="edit-user-name" value="${user.name}" class="w-full p-2 border border-slate-300 rounded text-xs focus:ring-1 focus:ring-blue-500 focus:outline-none">
          </div>
          <div>
            <label class="block font-bold text-slate-700 mb-1">Vai Trò Phân Quyền</label>
            <select id="edit-user-role" class="w-full p-2 border border-slate-300 rounded text-xs focus:ring-1 focus:ring-blue-500 bg-white" ${user.id === 'USR-01' ? 'disabled' : ''}>
              <option value="admin" ${user.role === 'admin' ? 'selected' : ''}>Admin (Quản trị viên)</option>
              <option value="lab_manager" ${user.role === 'lab_manager' ? 'selected' : ''}>Quản lý phòng máy (Lab Manager)</option>
              <option value="teacher" ${user.role === 'teacher' ? 'selected' : ''}>Giảng viên (Teacher)</option>
              <option value="student" ${user.role === 'student' ? 'selected' : ''}>Sinh viên / Khách (Student)</option>
            </select>
          </div>
        </div>

        <div class="grid grid-cols-2 gap-3">
          <div>
            <label class="block font-bold text-slate-700 mb-1">Đơn Vị Công Tác / Bộ Môn</label>
            <input type="text" id="edit-user-dept" value="${user.department || 'Khoa Toán - Tin, TNUS'}" class="w-full p-2 border border-slate-300 rounded text-xs focus:ring-1 focus:ring-blue-500 focus:outline-none">
          </div>
          <div>
            <label class="block font-bold text-slate-700 mb-1">Biểu Tượng Avatar</label>
            <select id="edit-user-avatar" class="w-full p-2 border border-slate-300 rounded text-xs focus:ring-1 focus:ring-blue-500 bg-white">
              <option value="👨‍💼" ${user.avatar === '👨‍💼' ? 'selected' : ''}>👨‍💼 Quản trị viên</option>
              <option value="🏢" ${user.avatar === '🏢' ? 'selected' : ''}>🏢 Quản lý phòng máy</option>
              <option value="👨‍🏫" ${user.avatar === '👨‍🏫' ? 'selected' : ''}>👨‍🏫 Giảng viên nam</option>
              <option value="👩‍🏫" ${user.avatar === '👩‍🏫' ? 'selected' : ''}>👩‍🏫 Giảng viên nữ</option>
              <option value="👨‍🎓" ${user.avatar === '👨‍🎓' ? 'selected' : ''}>👨‍🎓 Sinh viên nam</option>
              <option value="👩‍🎓" ${user.avatar === '👩‍🎓' ? 'selected' : ''}>👩‍🎓 Sinh viên nữ</option>
            </select>
          </div>
        </div>

        <div class="grid grid-cols-2 gap-3">
          <div>
            <label class="block font-bold text-slate-700 mb-1">Email Liên Hệ</label>
            <input type="email" id="edit-user-email" value="${user.email || ''}" class="w-full p-2 border border-slate-300 rounded font-mono text-xs focus:ring-1 focus:ring-blue-500 focus:outline-none">
          </div>
          <div>
            <label class="block font-bold text-slate-700 mb-1">Số Điện Thoại</label>
            <input type="text" id="edit-user-phone" value="${user.phone || ''}" class="w-full p-2 border border-slate-300 rounded font-mono text-xs focus:ring-1 focus:ring-blue-500 focus:outline-none">
          </div>
        </div>

        <div class="grid grid-cols-2 gap-3">
          <div>
            <label class="block font-bold text-slate-700 mb-1">Trạng Thái Truy Cập</label>
            <select id="edit-user-status" class="w-full p-2 border border-slate-300 rounded text-xs focus:ring-1 focus:ring-blue-500 bg-white">
              <option value="active" ${(user.status || 'active') === 'active' ? 'selected' : ''}>Đang hoạt động</option>
              <option value="locked" ${user.status === 'locked' ? 'selected' : ''}>Khóa truy cập</option>
            </select>
          </div>
          <div>
            <label class="block font-bold text-slate-700 mb-1">Đặt Lại Mật Khẩu</label>
            <input type="password" id="edit-user-newpass" placeholder="Để trống nếu không đổi" class="w-full p-2 border border-slate-300 rounded font-mono text-xs focus:ring-1 focus:ring-blue-500 focus:outline-none">
          </div>
        </div>
      </form>
    `,
    showCancelButton: true,
    confirmButtonText: 'Lưu thay đổi',
    cancelButtonText: 'Hủy',
    confirmButtonColor: '#2563eb',
    width: '580px',
    preConfirm: () => {
      const name = document.getElementById('edit-user-name').value.trim();
      const role = document.getElementById('edit-user-role').value;
      const dept = document.getElementById('edit-user-dept').value.trim();
      const avatar = document.getElementById('edit-user-avatar').value;
      const email = document.getElementById('edit-user-email').value.trim();
      const phone = document.getElementById('edit-user-phone').value.trim();
      const status = document.getElementById('edit-user-status').value;

      if (!name) {
        Swal.showValidationMessage('Vui lòng nhập họ và tên');
        return false;
      }

      if (user.id === 'USR-01' && role !== 'admin') {
        Swal.showValidationMessage('Tài khoản Quản trị viên gốc (USR-01) bắt buộc phải có vai trò Quản trị viên!');
        return false;
      }
      if (user.id === 'USR-01' && status === 'locked') {
        Swal.showValidationMessage('Không thể khóa tài khoản Quản trị viên gốc (USR-01)!');
        return false;
      }
      if (user.id === window.appState.currentUser?.id && status === 'locked') {
        Swal.showValidationMessage('Không thể tự khóa tài khoản bạn đang sử dụng!');
        return false;
      }

      const newUname = (document.getElementById('edit-user-username')?.value || '').trim().toLowerCase().replace(/^@+/, '');
      if (user.id !== 'USR-01') {
        if (!newUname || newUname.length < 3) {
          Swal.showValidationMessage('Tên đăng nhập phải có ít nhất 3 ký tự!');
          return false;
        }
        if (!/^[a-z0-9_.-]+$/.test(newUname)) {
          Swal.showValidationMessage('Tên đăng nhập chỉ được chứa chữ thường, số và dấu (_ . -)!');
          return false;
        }
        const duplicate = (window.appState.users || []).find(u => u.id !== user.id && (u.username || '').toLowerCase().replace(/^@+/, '') === newUname);
        if (duplicate) {
          Swal.showValidationMessage(`Tên đăng nhập "@${newUname}" đã được sử dụng bởi ${duplicate.name}!`);
          return false;
        }
      }

      const newPass = document.getElementById('edit-user-newpass')?.value?.trim();
      return { name, username: newUname, role, dept, avatar, email, phone, status, newPass };
    }
  }).then(result => {
    if (result.isConfirmed && result.value) {
      const val = result.value;
      const roleObj = (window.appState.roles || SYSTEM_ROLES).find(r => r.id === val.role);
      user.name = val.name;
      if (user.id !== 'USR-01' && val.username) {
        user.username = val.username;
      }
      user.role = val.role;
      user.roleName = roleObj ? roleObj.name : val.role;
      user.permissions = (typeof DEFAULT_ROLE_PERMISSIONS !== 'undefined' && DEFAULT_ROLE_PERMISSIONS[val.role]) 
        ? [...DEFAULT_ROLE_PERMISSIONS[val.role]] 
        : (user.permissions || []);
      user.department = val.dept;
      user.avatar = val.avatar;
      user.email = val.email;
      user.phone = val.phone;
      user.status = val.status;
      if (val.newPass) {
        user.salt = user.salt || 'TNUS_KHOA_TOAN_TIN_2026';
        user.initialPassword = val.newPass;
        user.passwordHash = typeof hashPassword === 'function' ? hashPassword(val.newPass, user.salt) : 'hashed_' + val.newPass;
        user.failedLogins = 0;
      }
      if (user.status === 'active') {
        user.failedLogins = 0;
      }

      if (window.appState.currentUser?.id === user.id) {
        window.appState.currentUser = user;
        window.updateUserUI();
      }

      window.saveStateToLocalStorage();
      window.logUserActivity('Sửa tài khoản', `Cập nhật thông tin tài khoản ${user.name} (@${user.username})`, 'users', 'SUCCESS');
      window.renderUserAccountsTable();
      window.updateUserKPIs();

      Swal.fire({
        icon: 'success',
        title: 'Đã lưu thay đổi!',
        text: `Thông tin tài khoản ${user.name} (@${user.username}) đã được cập nhật thành công.`,
        timer: 1500,
        showConfirmButton: false
      });
    }
  });
};

// Khóa / Mở khóa tài khoản
window.toggleUserStatus = function(userId) {
  if (!window.checkPermission('manage_users', 'Khóa / Mở khóa tài khoản người dùng')) return;

  const user = window.appState.users.find(u => u.id === userId);
  if (!user) return;

  if (user.id === 'USR-01') {
    Swal.fire({
      icon: 'error',
      title: 'Bảo vệ hệ thống',
      text: 'Tài khoản Quản trị viên mặc định (ThS. Trịnh Minh Phú) không thể bị khóa!',
      confirmButtonColor: '#2563eb'
    });
    return;
  }

  if (user.id === window.appState.currentUser?.id) {
    Swal.fire({
      icon: 'warning',
      title: 'Thao tác không hợp lệ',
      text: 'Bạn không thể tự khóa tài khoản hiện đang đăng nhập của chính mình!',
      confirmButtonColor: '#2563eb'
    });
    return;
  }

  const isLocked = user.status === 'locked';
  const newStatus = isLocked ? 'active' : 'locked';
  const actionText = isLocked ? 'Mở khóa' : 'Khóa';

  Swal.fire({
    title: `${actionText} tài khoản này?`,
    html: `Bạn có chắc muốn ${actionText.toLowerCase()} tài khoản <strong>${user.name}</strong> (@${(user.username || '').replace(/^@+/, '')})?<br>${!isLocked ? '<span class="text-xs text-rose-500 mt-1 block">Tài khoản sau khi khóa sẽ không thể đăng nhập hoặc thao tác trên hệ thống.</span>' : '<span class="text-xs text-emerald-600 mt-1 block">Tài khoản sẽ được mở khóa và có thể đăng nhập bình thường.</span>'}`,
    icon: isLocked ? 'info' : 'warning',
    showCancelButton: true,
    confirmButtonText: `<i class="fa-solid ${isLocked ? 'fa-lock-open' : 'fa-lock'} mr-1"></i>${actionText}`,
    cancelButtonText: 'Hủy',
    confirmButtonColor: isLocked ? '#10b981' : '#ef4444'
  }).then(res => {
    if (res.isConfirmed) {
      user.status = newStatus;
      if (newStatus === 'active') {
        user.failedLogins = 0;
      }
      window.saveStateToLocalStorage();
      window.logUserActivity(`${actionText} tài khoản`, `${actionText} tài khoản ${user.name} (@${user.username})`, 'users', newStatus === 'active' ? 'SUCCESS' : 'WARNING');
      window.renderUserAccountsTable();
      window.updateUserKPIs();

      Swal.fire({
        icon: 'success',
        title: `Đã ${actionText.toLowerCase()} thành công!`,
        text: `Tài khoản ${user.name} hiện ${newStatus === 'active' ? 'đã được mở khóa và có thể đăng nhập bình thường' : 'đã bị khóa an toàn'}.`,
        timer: 1800,
        showConfirmButton: false
      });
    }
  });
};

// Xóa tài khoản người dùng
window.deleteUser = function(userId) {
  if (!window.checkPermission('manage_users', 'Xóa tài khoản người dùng')) return;

  const user = window.appState.users.find(u => u.id === userId);
  if (!user) return;

  if (user.id === window.appState.currentUser?.id) {
    Swal.fire({
      icon: 'warning',
      title: 'Không thể xóa',
      text: 'Bạn không thể xóa tài khoản hiện đang sử dụng để đăng nhập!',
      confirmButtonColor: '#2563eb'
    });
    return;
  }

  if (user.id === 'USR-01') {
    Swal.fire({
      icon: 'error',
      title: 'Bảo vệ hệ thống',
      text: 'Tài khoản Quản trị viên mặc định (ThS. Trịnh Minh Phú) không thể bị xóa!',
      confirmButtonColor: '#2563eb'
    });
    return;
  }

  Swal.fire({
    title: 'Xóa vĩnh viễn tài khoản?',
    html: `Bạn có chắc chắn muốn xóa tài khoản <strong>${user.name}</strong> (@${(user.username || '').replace(/^@+/, '')} - ${user.roleName})?<br><span class="text-xs text-rose-500 mt-1 block">Tài khoản này sẽ bị xóa khỏi danh sách và không thể đăng nhập vào hệ thống nữa. Hành động này không thể hoàn tác.</span>`,
    icon: 'warning',
    showCancelButton: true,
    confirmButtonText: '<i class="fa-regular fa-trash-can mr-1"></i>Đồng ý xóa',
    cancelButtonText: 'Hủy',
    confirmButtonColor: '#ef4444'
  }).then(res => {
    if (res.isConfirmed) {
      if (!Array.isArray(window.appState.deletedUserIds)) {
        window.appState.deletedUserIds = [];
      }
      const cleanUname = (user.username || '').toLowerCase().replace(/^@+/, '');
      if (userId && !window.appState.deletedUserIds.includes(userId)) {
        window.appState.deletedUserIds.push(userId);
      }
      if (cleanUname && !window.appState.deletedUserIds.includes(cleanUname)) {
        window.appState.deletedUserIds.push(cleanUname);
      }
      window.appState.users = window.appState.users.filter(u => u.id !== userId);
      window.saveStateToLocalStorage();
      window.logUserActivity('Xóa tài khoản', `Xóa tài khoản ${user.name} (@${user.username}) khỏi hệ thống`, 'users', 'WARNING');
      window.renderUserAccountsTable();
      window.updateUserKPIs();

      Swal.fire({
        icon: 'success',
        title: 'Đã xóa tài khoản!',
        text: `Tài khoản ${user.name} (@${user.username}) đã được xóa khỏi hệ thống.`,
        timer: 1800,
        showConfirmButton: false
      });
    }
  });
};

// Modal Xem & Cập nhật Hồ sơ cá nhân người dùng hiện hành
window.showUserProfileModal = function() {
  const user = window.appState.currentUser || (window.appState.users && window.appState.users[0]);
  if (!user) return;

  const roleCfg = (typeof ROLE_PERMISSIONS !== 'undefined' && ROLE_PERMISSIONS[user.role]) ? ROLE_PERMISSIONS[user.role] : { label: user.roleName || user.role, permissions: [] };

  const permissionLabels = {
    view_simulation: 'Quan sát sơ đồ 2D & trạng thái 104 máy',
    view_schedule: 'Tra cứu Thời khóa biểu 4 phòng',
    view_devices: 'Xem danh mục & thông số thiết bị',
    view_maintenance: 'Tra cứu phiếu bảo trì & sự cố',
    control_power: 'Điều khiển nguồn (Wake-on-LAN)',
    edit_device: 'Sửa cấu hình phần cứng thiết bị',
    delete_device: 'Xóa thiết bị khỏi danh mục',
    import_export_devices: 'Xuất & Nhập dữ liệu Excel',
    manage_schedule: 'Đăng ký & xếp lịch thực hành',
    start_shift: 'Kích hoạt vào ca thực hành',
    create_ticket: 'Lập phiếu báo hỏng khi giảng dạy',
    resolve_ticket: 'Tiếp nhận xử lý & quyết toán chi phí sửa chữa',
    manage_users: 'Quản lý tài khoản & phân quyền (RBAC)',
    system_backup: 'Sao lưu & khôi phục toàn bộ hệ thống',
    print_asset_tag: 'In tem kiểm kê tài sản QR Code TNUS'
  };

  const permsHtml = (roleCfg.permissions || []).map(p => `
    <div class="flex items-center space-x-2 text-xs py-1 border-b border-slate-100 last:border-0">
      <i class="fa-solid fa-circle-check text-emerald-500 text-[11px]"></i>
      <span class="text-slate-700">${permissionLabels[p] || p}</span>
    </div>
  `).join('');

  Swal.fire({
    title: `
      <div class="flex items-center space-x-2.5 text-left">
        <div class="w-9 h-9 rounded-xl bg-blue-600 text-white flex items-center justify-center text-xl shadow">
          ${user.avatar || '👨‍💼'}
        </div>
        <div>
          <div class="text-base font-bold text-slate-900">${user.name}</div>
          <div class="text-xs text-blue-600 font-semibold">${user.roleName} • @${user.username}</div>
        </div>
      </div>
    `,
    html: `
      <div class="text-left space-y-3.5 text-xs max-h-[72vh] overflow-y-auto pr-1">
        <!-- Thông tin cá nhân -->
        <div class="p-3 bg-slate-50 rounded-xl border border-slate-200 space-y-2">
          <div class="font-bold text-slate-800 text-[11px] uppercase tracking-wider flex items-center justify-between">
            <span><i class="fa-solid fa-id-card text-blue-600 mr-1.5"></i>Hồ Sơ Cán Bộ</span>
            <span class="font-mono text-slate-500">${user.id}</span>
          </div>
          <div class="grid grid-cols-2 gap-2 text-[11px] text-slate-600 pt-1 border-t border-slate-200">
            <div><strong>Đơn vị:</strong> ${user.department || 'Khoa Toán - Tin, TNUS'}</div>
            <div><strong>Trạng thái:</strong> <span class="text-emerald-600 font-bold">Đang hoạt động</span></div>
            <div><strong>Email:</strong> <span class="font-mono">${user.email || 'phutm@tnus.edu.vn'}</span></div>
            <div><strong>Điện thoại:</strong> <span class="font-mono text-blue-700 font-bold">${user.phone || '0975.090.666'}</span></div>
          </div>
        </div>

        <!-- Cập nhật liên hệ & Đổi mật khẩu -->
        <div class="p-3 bg-white rounded-xl border border-slate-200 space-y-2.5">
          <div class="font-bold text-slate-800 text-[11px] uppercase tracking-wider">
            <i class="fa-solid fa-lock text-amber-600 mr-1.5"></i>Cập Nhật Liên Hệ & Mật Khẩu
          </div>
          <div class="space-y-2">
            <div>
              <label class="block text-slate-600 font-medium text-[11px] mb-0.5">Số điện thoại liên hệ</label>
              <input type="text" id="profile-edit-phone" value="${user.phone || ''}" class="w-full p-2 border border-slate-300 rounded font-mono text-xs focus:ring-1 focus:ring-blue-500 focus:outline-none">
            </div>
            <div>
              <label class="block text-slate-600 font-medium text-[11px] mb-0.5">Email thông báo</label>
              <input type="email" id="profile-edit-email" value="${user.email || ''}" class="w-full p-2 border border-slate-300 rounded font-mono text-xs focus:ring-1 focus:ring-blue-500 focus:outline-none">
            </div>
            <div>
              <label class="block text-slate-600 font-medium text-[11px] mb-0.5">Mật khẩu mới (Để trống nếu không đổi)</label>
              <input type="password" id="profile-edit-newpass" placeholder="Nhập mật khẩu mới..." class="w-full p-2 border border-slate-300 rounded font-mono text-xs focus:ring-1 focus:ring-blue-500 focus:outline-none">
            </div>
          </div>
        </div>

        <!-- Danh sách thẩm quyền của vai trò này -->
        <div class="p-3 bg-slate-50 rounded-xl border border-slate-200">
          <div class="font-bold text-slate-800 text-[11px] uppercase tracking-wider mb-2 flex items-center justify-between">
            <span><i class="fa-solid fa-shield-check text-emerald-600 mr-1.5"></i>Danh Mục Quyền Hạn Của Vai Trò</span>
            <span class="text-[10px] text-slate-500 font-normal">${(roleCfg.permissions || []).length} thẩm quyền</span>
          </div>
          <div class="max-h-40 overflow-y-auto space-y-0.5 bg-white p-2 rounded-lg border border-slate-200">
            ${permsHtml}
          </div>
        </div>

        <!-- Tùy chọn đăng xuất an toàn khỏi hệ thống -->
        <div class="pt-2 border-t border-slate-200 flex items-center justify-between">
          <button type="button" onclick="Swal.close(); window.logoutUser();" class="px-3 py-1.5 bg-rose-50 hover:bg-rose-600 hover:text-white text-rose-700 border border-rose-200 rounded-lg text-xs font-bold transition flex items-center gap-1.5 shadow-2xs cursor-pointer" title="Đăng xuất phiên làm việc hiện tại">
            <i class="fa-solid fa-power-off"></i>
            <span>Đăng xuất phiên làm việc</span>
          </button>
          <span class="text-[10px] text-slate-400">Phiên bảo mật TNUS 2026</span>
        </div>
      </div>
    `,
    showCancelButton: true,
    confirmButtonText: 'Lưu thông tin',
    cancelButtonText: 'Đóng',
    confirmButtonColor: '#2563eb',
    width: '560px',
    preConfirm: () => {
      const phone = document.getElementById('profile-edit-phone').value.trim();
      const email = document.getElementById('profile-edit-email').value.trim();
      const newPass = document.getElementById('profile-edit-newpass').value.trim();
      return { phone, email, newPass };
    }
  }).then(result => {
    if (result.isConfirmed && result.value) {
      user.phone = result.value.phone;
      user.email = result.value.email;
      if (result.value.newPass) {
        user.initialPassword = result.value.newPass;
        user.passwordHash = typeof hashPassword === 'function' ? hashPassword(result.value.newPass, user.salt || 'TNUS_KHOA_TOAN_TIN_2026') : 'hashed_' + result.value.newPass;
      }
      window.saveStateToLocalStorage();
      window.updateUserUI();
      window.logUserActivity('Cập nhật hồ sơ', `Cập nhật thông tin liên hệ của ${user.name}`);

      Swal.fire({
        icon: 'success',
        title: 'Đã cập nhật hồ sơ!',
        text: result.value.newPass ? 'Thông tin liên hệ và mật khẩu mới đã được lưu thành công.' : 'Thông tin liên hệ đã được lưu thành công.',
        timer: 1500,
        showConfirmButton: false
      });
    }
  });
};

// =========================================================================
// XUẤT DANH SÁCH TÀI KHOẢN RA EXCEL (CHỈ DÀNH CHO ADMIN)
// =========================================================================
window.exportUsersToExcel = function() {
  if (typeof XLSX === 'undefined') {
    Swal.fire('Lỗi', 'Thư viện XLSX chưa tải xong. Vui lòng thử lại sau giây lát.', 'error');
    return;
  }

  const users = window.appState.users || [];
  if (users.length === 0) {
    Swal.fire('Thông báo', 'Không có dữ liệu tài khoản để xuất file Excel.', 'info');
    return;
  }

  const roleNameMap = {
    admin: 'Quản trị viên (Admin)',
    lab_manager: 'Quản lý phòng máy',
    teacher: 'Giảng viên',
    student: 'Sinh viên / Khách'
  };

  const exportData = users.map((u, idx) => ({
    'STT': idx + 1,
    'Mã tài khoản': u.id,
    'Tên đăng nhập': u.username,
    'Họ và tên': u.name,
    'Vai trò hệ thống': u.roleName || roleNameMap[u.role] || u.role,
    'Mã vai trò (RBAC)': u.role,
    'Đơn vị công tác': u.department || 'Khoa Toán - Tin, TNUS',
    'Email': u.email || `${u.username}@tnus.edu.vn`,
    'Số điện thoại': u.phone || '',
    'Trạng thái': (u.status || 'active') === 'active' ? 'Đang hoạt động' : 'Đã khóa',
    'Ngày cấp tài khoản': u.createdAt || '2026-10-15',
    'Lần đăng nhập cuối': u.lastLogin || 'Chưa đăng nhập'
  }));

  let downloadedFileName = `TNUS_DanhSach_TaiKhoan_RBAC_${new Date().toISOString().split('T')[0]}.xlsx`;

  if (typeof XLSX !== 'undefined') {
    const worksheet = XLSX.utils.json_to_sheet(exportData);

    // Định dạng độ rộng cột tối ưu, chống tràn chữ
    worksheet['!cols'] = [
      { wch: 6 },  // STT
      { wch: 14 }, // Mã tài khoản
      { wch: 18 }, // Tên đăng nhập
      { wch: 28 }, // Họ và tên
      { wch: 24 }, // Vai trò hệ thống
      { wch: 18 }, // Mã vai trò (RBAC)
      { wch: 32 }, // Đơn vị công tác
      { wch: 28 }, // Email
      { wch: 16 }, // Số điện thoại
      { wch: 16 }, // Trạng thái
      { wch: 18 }, // Ngày cấp
      { wch: 22 }  // Lần đăng nhập cuối
    ];

    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, "DanhSach_TaiKhoan_TNUS");

    // Sheet 2: Thông tin hệ thống & Cán bộ phụ trách
    const metaData = [
      { 'Thuộc tính': 'Đơn vị quản lý', 'Nội dung': 'KHOA TOÁN - TIN • TRƯỜNG ĐẠI HỌC KHOA HỌC (TNUS)' },
      { 'Thuộc tính': 'Hệ thống vận hành', 'Nội dung': 'Hệ thống Mô phỏng & Quản trị Phòng máy tính TNUS (Tầng 5, Nhà A1)' },
      { 'Thuộc tính': 'Cán bộ phụ trách', 'Nội dung': 'ThS. Trịnh Minh Phú (0975.090.666 - phutm@tnus.edu.vn)' },
      { 'Thuộc tính': 'Tổng số tài khoản', 'Nội dung': `${users.length} tài khoản` },
      { 'Thuộc tính': 'Mô hình phân quyền', 'Nội dung': 'RBAC Enterprise 3.0 (4 vai trò: Admin, QL Phòng, Giảng viên, Sinh viên)' },
      { 'Thuộc tính': 'Thời gian kết xuất', 'Nội dung': new Date().toLocaleString('vi-VN') }
    ];
    const metaSheet = XLSX.utils.json_to_sheet(metaData);
    metaSheet['!cols'] = [{ wch: 24 }, { wch: 65 }];
    XLSX.utils.book_append_sheet(workbook, metaSheet, "ThongTin_DonVi");

    XLSX.writeFile(workbook, downloadedFileName);
  } else {
    // Fallback xuất CSV chuẩn UTF-8 có BOM mở trực tiếp trên Excel không bị lỗi font
    downloadedFileName = `TNUS_DanhSach_TaiKhoan_RBAC_${new Date().toISOString().split('T')[0]}.csv`;
    const headers = ['STT', 'Mã tài khoản', 'Tên đăng nhập', 'Họ và tên', 'Vai trò hệ thống', 'Mã vai trò (RBAC)', 'Đơn vị công tác', 'Email', 'Số điện thoại', 'Trạng thái', 'Ngày cấp tài khoản', 'Lần đăng nhập cuối'];
    const csvRows = [headers.join(',')];
    exportData.forEach(row => {
      const values = headers.map(h => `"${String(row[h] || '').replace(/"/g, '""')}"`);
      csvRows.push(values.join(','));
    });
    const blob = new Blob(['\uFEFF' + csvRows.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = downloadedFileName;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  }

  window.logUserActivity('Xuất Excel', `Xuất danh sách ${users.length} tài khoản người dùng ra file ${downloadedFileName}`);

  Swal.fire({
    icon: 'success',
    title: 'Xuất danh sách thành công!',
    html: `Đã kết xuất danh sách <strong>${users.length}</strong> tài khoản ra tệp: <br><code class="text-xs text-blue-600 bg-blue-50 px-2 py-0.5 rounded mt-1 inline-block">${downloadedFileName}</code>`,
    timer: 2000,
    showConfirmButton: false
  });
};

// =========================================================================
// TẢI FILE MẪU EXCEL CHUẨN ĐỂ NHẬP TÀI KHOẢN
// =========================================================================
window.downloadUserExcelTemplate = function() {
  if (typeof XLSX === 'undefined') {
    Swal.fire('Lỗi', 'Thư viện XLSX chưa tải xong.', 'error');
    return;
  }

  const sampleRows = [
    {
      'STT': 1,
      'Mã tài khoản': 'USR-01',
      'Tên đăng nhập': 'admin',
      'Họ và tên': 'ThS. Trịnh Minh Phú',
      'Mã vai trò (RBAC)': 'admin',
      'Vai trò hệ thống': 'Quản trị viên',
      'Đơn vị công tác': 'Khoa Toán - Tin, TNUS',
      'Email': 'phutm@tnus.edu.vn',
      'Số điện thoại': '0975.090.666',
      'Trạng thái': 'Đang hoạt động'
    },
    {
      'STT': 2,
      'Mã tài khoản': 'USR-02',
      'Tên đăng nhập': 'linhtt',
      'Họ và tên': 'Trịnh Thị Linh',
      'Mã vai trò (RBAC)': 'lab_manager',
      'Vai trò hệ thống': 'Quản lý phòng máy',
      'Đơn vị công tác': 'Tổ Quản trị Phòng máy - Khoa Toán - Tin',
      'Email': 'linhtt@tnus.edu.vn',
      'Số điện thoại': '0978.889.991',
      'Trạng thái': 'Đang hoạt động'
    },
    {
      'STT': 3,
      'Mã tài khoản': 'USR-03',
      'Tên đăng nhập': 'giangvien',
      'Họ và tên': 'Giảng viên Khoa Toán - Tin',
      'Mã vai trò (RBAC)': 'teacher',
      'Vai trò hệ thống': 'Giảng viên',
      'Đơn vị công tác': 'Bộ môn Tin học - Khoa Toán - Tin, TNUS',
      'Email': 'giangvien@tnus.edu.vn',
      'Số điện thoại': '0912.345.678',
      'Trạng thái': 'Đang hoạt động'
    },
    {
      'STT': 4,
      'Mã tài khoản': 'USR-04',
      'Tên đăng nhập': 'student',
      'Họ và tên': 'Sinh viên / Khách tra cứu',
      'Mã vai trò (RBAC)': 'student',
      'Vai trò hệ thống': 'Sinh viên',
      'Đơn vị công tác': 'Khoa Toán - Tin, TNUS',
      'Email': 'sinhvien@tnus.edu.vn',
      'Số điện thoại': '0208.3855.564',
      'Trạng thái': 'Đang hoạt động'
    }
  ];

  const worksheet = XLSX.utils.json_to_sheet(sampleRows);
  worksheet['!cols'] = [
    { wch: 6 },
    { wch: 14 },
    { wch: 18 },
    { wch: 26 },
    { wch: 18 },
    { wch: 22 },
    { wch: 32 },
    { wch: 26 },
    { wch: 16 },
    { wch: 16 }
  ];

  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, "Mau_TaiKhoan_TNUS");

  const fileName = 'TNUS_Mau_Nhap_TaiKhoan_RBAC.xlsx';
  XLSX.writeFile(workbook, fileName);

  Swal.fire({
    icon: 'success',
    title: 'Đã tải tệp mẫu Excel!',
    html: `Tệp <strong>${fileName}</strong> đã được tải về máy của bạn.<br><span class="text-xs text-slate-500">Mở tệp, điền danh sách tài khoản theo các cột mẫu và nạp lại vào hệ thống.</span>`,
    confirmButtonColor: '#2563eb'
  });
};

// =========================================================================
// HỘP THOẠI NHẬP DANH SÁCH TÀI KHOẢN TỪ EXCEL
// =========================================================================
window.showImportUsersModal = function() {
  if (!window.checkPermission('manage_users', 'Nhập danh sách tài khoản từ Excel')) return;

  Swal.fire({
    title: `
      <div class="flex items-center space-x-2 text-left pb-2 border-b border-slate-200">
        <div class="w-8 h-8 rounded-lg bg-slate-800 text-white flex items-center justify-center text-sm shadow-xs">
          <i class="fa-solid fa-file-excel"></i>
        </div>
        <div>
          <div class="text-base font-bold text-slate-900 leading-tight">Nhập Danh Sách Tài Khoản từ Excel</div>
          <div class="text-[11px] text-slate-500 font-normal">Khoa Toán - Tin • Trường Đại học Khoa học (TNUS)</div>
        </div>
      </div>
    `,
    html: `
      <div class="text-left space-y-3.5 text-xs pt-2">
        <div class="p-3 bg-blue-50/80 border border-blue-200 rounded-xl space-y-2">
          <div class="font-bold text-blue-900 flex items-center gap-1.5">
            <i class="fa-solid fa-circle-info text-blue-600"></i>
            <span>Hướng dẫn quy chuẩn tệp Excel:</span>
          </div>
          <p class="text-slate-600 leading-relaxed text-[11px]">
            Hệ thống nhận dạng file <code>.xlsx</code> hoặc <code>.xls</code> với các cột: <strong>Tên đăng nhập</strong> (bắt buộc), <strong>Họ và tên</strong>, <strong>Mã vai trò (RBAC)</strong>, <strong>Đơn vị công tác</strong>, <strong>Email</strong>, <strong>Số điện thoại</strong>.
          </p>
          <div class="pt-1">
            <button onclick="window.downloadUserExcelTemplate()" class="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-bold transition flex items-center gap-1.5 shadow-xs">
              <i class="fa-solid fa-download"></i>
              <span>Tải file Excel mẫu chuẩn TNUS (.xlsx)</span>
            </button>
          </div>
        </div>

        <div class="border-2 border-dashed border-slate-300 hover:border-blue-500 rounded-xl p-5 text-center transition bg-slate-50 hover:bg-blue-50/30 cursor-pointer" onclick="document.getElementById('input-import-users-modal').click()">
          <i class="fa-solid fa-cloud-arrow-up text-3xl text-blue-600 mb-2"></i>
          <div class="font-bold text-slate-800 text-sm">Bấm vào đây để chọn tệp Excel từ máy tính</div>
          <div class="text-slate-500 text-[11px] mt-0.5">Hỗ trợ định dạng .xlsx, .xls (Tối đa 5MB)</div>
          <input type="file" id="input-import-users-modal" class="hidden" accept=".xlsx, .xls, .csv" onchange="window.handleUserExcelImportFromModal(event)">
        </div>

        <div class="bg-slate-50 p-2.5 rounded-lg border border-slate-200 text-[11px] text-slate-600 space-y-1">
          <div class="font-bold text-slate-700">Quy tắc nạp dữ liệu:</div>
          <div>• <strong>4 Vai trò hợp lệ:</strong> <code>admin</code> (Quản trị), <code>lab_manager</code> (Quản lý PM), <code>teacher</code> (Giảng viên), <code>student</code> (Sinh viên).</div>
          <div>• Tài khoản đã tồn tại (trùng username) sẽ được <strong>tự động cập nhật</strong> thông tin mới.</div>
          <div>• Tài khoản mới sẽ được cấp mật khẩu mặc định: <strong class="text-blue-700 font-mono">Tnus@2026</strong>.</div>
        </div>
      </div>
    `,
    showConfirmButton: false,
    showCloseButton: true,
    width: '560px'
  });
};

window.handleUserExcelImportFromModal = function(event) {
  Swal.close();
  window.handleUserExcelImport(event);
};

// =========================================================================
// XỬ LÝ NẠP DỮ LIỆU TÀI KHOẢN TỪ FILE EXCEL
// =========================================================================
window.handleUserExcelImport = function(event) {
  if (!window.checkPermission('manage_users', 'Nhập danh sách tài khoản từ Excel')) return;

  const file = event.target.files[0];
  if (!file) return;

  if (typeof XLSX === 'undefined') {
    Swal.fire('Lỗi', 'Thư viện SheetJS XLSX chưa được tải.', 'error');
    return;
  }

  const reader = new FileReader();
  reader.onload = function(e) {
    try {
      const data = new Uint8Array(e.target.result);
      const workbook = XLSX.read(data, { type: 'array' });
      const firstSheetName = workbook.SheetNames[0];
      const worksheet = workbook.Sheets[firstSheetName];
      const rows = XLSX.utils.sheet_to_json(worksheet);

      if (!rows || rows.length === 0) {
        Swal.fire('Lỗi', 'Tệp Excel không có dữ liệu tài khoản hợp lệ.', 'error');
        return;
      }

      let addedCount = 0;
      let updatedCount = 0;
      const roleNames = {
        admin: 'Quản trị viên',
        lab_manager: 'Quản lý phòng máy',
        teacher: 'Giảng viên',
        student: 'Sinh viên'
      };

      const avatarMap = {
        admin: '👨‍💼',
        lab_manager: '🏢',
        teacher: '👨‍🏫',
        student: '👨‍🎓'
      };

      // Tìm số USR lớn nhất hiện tại để sinh mã tự động liên tục
      let maxIdNum = 0;
      (window.appState.users || []).forEach(u => {
        const match = (u.id || '').match(/USR-(\d+)/);
        if (match) {
          const num = parseInt(match[1], 10);
          if (num > maxIdNum) maxIdNum = num;
        }
      });

      rows.forEach(r => {
        const username = (r['Tên đăng nhập'] || r['username'] || r['Tên tài khoản'] || '').toString().trim().toLowerCase();
        if (!username) return;

        const roleRaw = (r['Mã vai trò (RBAC)'] || r['role'] || r['Vai trò hệ thống'] || r['Vai trò'] || '').toString().toLowerCase();
        let role = 'student';
        if (roleRaw.includes('admin') || roleRaw.includes('quản trị')) role = 'admin';
        else if (roleRaw.includes('manager') || roleRaw.includes('quản lý') || roleRaw.includes('lab_manager') || roleRaw.includes('staff') || roleRaw.includes('kỹ thuật') || roleRaw.includes('ktv')) role = 'lab_manager';
        else if (roleRaw.includes('teach') || roleRaw.includes('giảng viên') || roleRaw.includes('gv')) role = 'teacher';

        const existing = window.appState.users.find(u => u.username.toLowerCase() === username);
        if (existing) {
          existing.name = (r['Họ và tên'] || r['name'] || r['Họ tên'] || existing.name).toString().trim();
          existing.role = role;
          existing.roleName = roleNames[role] || role;
          existing.permissions = (typeof DEFAULT_ROLE_PERMISSIONS !== 'undefined' && DEFAULT_ROLE_PERMISSIONS[role]) 
            ? [...DEFAULT_ROLE_PERMISSIONS[role]] 
            : (existing.permissions || []);
          existing.department = (r['Đơn vị công tác'] || r['department'] || r['Bộ môn'] || existing.department).toString().trim();
          existing.email = (r['Email'] || r['email'] || existing.email).toString().trim();
          existing.phone = (r['Số điện thoại'] || r['phone'] || r['SĐT'] || existing.phone).toString().trim();
          const statusRaw = (r['Trạng thái'] || r['status'] || '').toString().toLowerCase();
          if (statusRaw.includes('khóa') || statusRaw.includes('locked')) existing.status = 'locked';
          else if (statusRaw.includes('hoạt động') || statusRaw.includes('active')) existing.status = 'active';
          updatedCount++;
        } else {
          maxIdNum++;
          const nextId = 'USR-' + maxIdNum.toString().padStart(2, '0');
          const defaultPass = (role === 'admin') ? 'Tnus@Admin2026' : 'Tnus@2026';
          const salt = 'TNUS_KHOA_TOAN_TIN_2026';
          const rolePerms = (typeof DEFAULT_ROLE_PERMISSIONS !== 'undefined' && DEFAULT_ROLE_PERMISSIONS[role]) 
            ? [...DEFAULT_ROLE_PERMISSIONS[role]] 
            : [];
          window.appState.users.push({
            id: r['Mã tài khoản'] || nextId,
            username: username,
            name: (r['Họ và tên'] || r['name'] || r['Họ tên'] || username).toString().trim(),
            role: role,
            roleName: roleNames[role] || role,
            department: (r['Đơn vị công tác'] || r['department'] || r['Bộ môn'] || (role === 'lab_manager' ? 'Tổ Quản trị Phòng máy - Khoa Toán - Tin' : (role === 'teacher' ? 'Bộ môn Tin học - Khoa Toán - Tin, TNUS' : 'Khoa Toán - Tin, TNUS'))).toString().trim(),
            avatar: avatarMap[role] || '👤',
            email: (r['Email'] || r['email'] || `${username}@tnus.edu.vn`).toString().trim(),
            phone: (r['Số điện thoại'] || r['phone'] || r['SĐT'] || '').toString().trim(),
            status: ((r['Trạng thái'] || r['status'] || '').toString().toLowerCase().includes('khóa') || (r['Trạng thái'] || '').toString().toLowerCase().includes('locked')) ? 'locked' : 'active',
            initialPassword: defaultPass,
            passwordHash: typeof hashPassword === 'function' ? hashPassword(defaultPass, salt) : 'hashed_' + defaultPass,
            salt: salt,
            permissions: rolePerms,
            failedLogins: 0,
            createdAt: new Date().toISOString().split('T')[0],
            lastLogin: 'Chưa đăng nhập'
          });
          addedCount++;
        }
      });

      window.saveStateToLocalStorage();
      window.logUserActivity('Nhập Excel', `Nhập danh sách tài khoản từ Excel: thêm mới ${addedCount}, cập nhật ${updatedCount}`);
      window.renderUserAccountsTable();
      window.updateUserKPIs();

      Swal.fire({
        icon: 'success',
        title: 'Nhập Excel thành công!',
        html: `
          <div class="text-left text-xs space-y-2">
            <p>Đã xử lý xong tệp Excel dữ liệu tài khoản:</p>
            <div class="p-3 bg-slate-50 border border-slate-200 rounded-lg space-y-1">
              <div>• Thêm mới thành công: <strong class="text-emerald-600">${addedCount}</strong> tài khoản</div>
              <div>• Cập nhật thông tin: <strong class="text-blue-600">${updatedCount}</strong> tài khoản</div>
              <div>• Tổng số tài khoản hiện có: <strong>${window.appState.users.length}</strong> tài khoản</div>
            </div>
            <p class="text-slate-500 text-[11px]">Tất cả tài khoản mới đều có thể đăng nhập ngay với mật khẩu mặc định <code>Tnus@2026</code>.</p>
          </div>
        `,
        confirmButtonColor: '#2563eb'
      });
    } catch (err) {
      console.error(err);
      Swal.fire('Lỗi', 'Không thể xử lý tệp Excel. Vui lòng kiểm tra định dạng tệp.', 'error');
    }
  };

  reader.readAsArrayBuffer(file);
  event.target.value = '';
};

// Khôi phục danh sách người dùng về ban đầu
window.resetUsersToDefault = function() {
  if (!window.checkPermission('system_backup', 'Khôi phục danh sách tài khoản gốc')) return;

  Swal.fire({
    title: 'Khôi phục tài khoản gốc?',
    text: 'Hệ thống sẽ đặt lại danh sách người dùng về 4 tài khoản mặc định ban đầu của Khoa Toán - Tin TNUS.',
    icon: 'warning',
    showCancelButton: true,
    confirmButtonText: 'Khôi phục ngay',
    cancelButtonText: 'Hủy',
    confirmButtonColor: '#2563eb'
  }).then(res => {
    if (res.isConfirmed) {
      window.appState.deletedUserIds = [];
      window.appState.users = JSON.parse(JSON.stringify(INITIAL_USERS));
      window.appState.currentUser = window.appState.users[0];
      window.saveStateToLocalStorage();
      window.updateUserUI();
      window.logUserActivity('Khôi phục tài khoản', 'Đặt lại danh sách tài khoản về cấu hình mặc định ban đầu');
      window.renderUserAccountsTable();
      window.updateUserKPIs();

      Swal.fire({
        icon: 'success',
        title: 'Đã khôi phục mặc định!',
        timer: 1500,
        showConfirmButton: false
      });
    }
  });
};

// Kết xuất bảng nhật ký kiểm toán (Activity Logs)
window.renderActivityLogs = function(filterText = '') {
  const tbody = document.getElementById('user-activity-log-body');
  if (!tbody) return;

  const logs = window.appState.activityLogs || [];
  const term = (filterText || '').toLowerCase().trim();

  let filtered = logs;
  if (term) {
    filtered = logs.filter(l => 
      (l.action && l.action.toLowerCase().includes(term)) ||
      (l.details && l.details.toLowerCase().includes(term)) ||
      (l.userName && l.userName.toLowerCase().includes(term)) ||
      (l.username && l.username.toLowerCase().includes(term)) ||
      (l.ip && l.ip.includes(term))
    );
  }

  if (filtered.length === 0) {
    tbody.innerHTML = `<tr><td colspan="5" class="py-6 text-center text-slate-400 font-sans italic text-xs">Không có nhật ký nào phù hợp</td></tr>`;
    return;
  }

  const roleBadges = {
    admin: 'bg-blue-100 text-blue-800',
    lab_manager: 'bg-indigo-100 text-indigo-800',
    teacher: 'bg-emerald-100 text-emerald-800',
    student: 'bg-purple-100 text-purple-800'
  };

  tbody.innerHTML = filtered.map(item => `
    <tr class="hover:bg-slate-50 transition">
      <td class="py-2.5 px-4 text-slate-500 text-[11px] whitespace-nowrap">
        ${item.timestamp}
      </td>
      <td class="py-2.5 px-4 whitespace-nowrap">
        <div class="flex items-center space-x-1.5 font-sans">
          <span class="font-bold text-slate-800 text-xs">${item.userName || item.username}</span>
          <span class="px-1.5 py-0.2 rounded text-[9px] font-bold ${roleBadges[item.role] || 'bg-slate-100 text-slate-700'}">${item.role}</span>
        </div>
      </td>
      <td class="py-2.5 px-4 font-sans font-bold text-slate-700 text-xs whitespace-nowrap">
        ${item.action}
      </td>
      <td class="py-2.5 px-4 text-slate-600 font-sans text-xs">
        ${item.details}
      </td>
      <td class="py-2.5 px-4 text-right text-slate-400 font-mono text-[11px] whitespace-nowrap">
        ${item.ip || '10.10.5.1'}
      </td>
    </tr>
  `).join('');
};

// Xóa nhật ký hoạt động
window.clearActivityLogs = function() {
  if (!window.checkPermission('manage_users', 'Xóa nhật ký hoạt động hệ thống')) return;

  Swal.fire({
    title: 'Xóa toàn bộ nhật ký?',
    text: 'Lịch sử nhật ký kiểm toán hệ thống sẽ được xóa sạch. Hành động này không thể hoàn tác.',
    icon: 'warning',
    showCancelButton: true,
    confirmButtonText: 'Đồng ý xóa',
    cancelButtonText: 'Hủy',
    confirmButtonColor: '#ef4444'
  }).then(res => {
    if (res.isConfirmed) {
      window.appState.activityLogs = [];
      window.logUserActivity('Khởi tạo nhật ký', 'Nhật ký kiểm toán đã được làm mới bởi Quản trị viên');
      window.saveStateToLocalStorage();
      window.renderActivityLogs();

      Swal.fire({
        icon: 'success',
        title: 'Đã xóa nhật ký!',
        timer: 1500,
        showConfirmButton: false
      });
    }
  });
};

// Modal Xem Chi Tiết & Tương Tác Trực Tiếp Với Từng Máy Tính
window.openComputerDetailModal = function(computerId) {
  const comp = window.appState.computers.find(c => c.id === computerId);
  if (!comp) return;

  const curUser = window.appState.currentUser;
  const role = curUser ? (window.normalizeRole ? window.normalizeRole(curUser.role) : curUser.role) : 'student';
  const canManageStatus = (role === 'admin' || role === 'lab_manager');

  const cfg = STATUS_CONFIG[comp.status] || STATUS_CONFIG.good;
  const isPowerOn = comp.powerState === 'on';

  const historyHtml = (comp.history && comp.history.length > 0) ? comp.history.map(h => `
    <div class="border-l-2 border-blue-500 pl-3 py-1 my-1.5 text-xs">
      <div class="flex items-center justify-between text-slate-500 font-mono text-[10px]">
        <span>${h.date}</span>
        <span class="font-semibold text-slate-700">${h.technician}</span>
      </div>
      <div class="font-bold text-slate-800">${h.action}</div>
      <div class="text-slate-600">${h.note}</div>
    </div>
  `).join('') : '<div class="text-slate-400 text-xs italic">Chưa có lịch sử bảo trì ghi nhận.</div>';

  Swal.fire({
    title: `
      <div class="flex items-center justify-between border-b pb-2 text-left">
        <div>
          <span class="text-xl font-black font-mono text-blue-600">${comp.id}</span>
          <span class="text-sm font-semibold text-slate-700 ml-2">(${comp.name})</span>
        </div>
        <span class="px-2.5 py-0.5 rounded-full text-xs font-bold text-white shadow-sm" style="background-color: ${cfg.hex};">
          ${cfg.label}
        </span>
      </div>
    `,
    html: `
      <div class="text-left space-y-4 max-h-[70vh] overflow-y-auto pr-1">
        <!-- Thông tin cấu hình chính -->
        <div class="bg-slate-50 p-3 rounded-xl border border-slate-200">
          <div class="text-xs font-bold uppercase tracking-wider text-slate-500 mb-2 flex items-center">
            <i class="fa-solid fa-microchip text-blue-500 mr-1.5"></i>Cấu hình phần cứng
          </div>
          <div class="grid grid-cols-2 gap-2 text-xs">
            <div><span class="text-slate-500">Thương hiệu:</span> <strong>${comp.brand}</strong></div>
            <div><span class="text-slate-500">Phân loại:</span> <strong>${comp.model}</strong></div>
            <div><span class="text-slate-500">CPU:</span> <strong>${comp.cpu}</strong></div>
            <div><span class="text-slate-500">Bộ nhớ RAM:</span> <strong>${comp.ram}</strong></div>
            <div><span class="text-slate-500">Ổ cứng:</span> <strong>${comp.storage}</strong></div>
            <div><span class="text-slate-500">Màn hình:</span> <strong>${comp.monitor}</strong></div>
            <div><span class="text-slate-500">Hệ điều hành:</span> <strong>${comp.os}</strong></div>
            <div><span class="text-slate-500">Bản quyền:</span> <strong class="text-emerald-600">${comp.license || 'Đã xác minh'}</strong></div>
          </div>
          ${comp.software ? `
            <div class="mt-2 pt-2 border-t border-slate-200 text-xs">
              <span class="text-slate-500 font-semibold">Phần mềm cài sẵn:</span>
              <div class="font-mono text-blue-700 bg-blue-50/80 p-1.5 rounded mt-0.5">${comp.software}</div>
            </div>
          ` : ''}
        </div>

        <!-- Mạng và vị trí -->
        <div class="grid grid-cols-2 gap-3 text-xs">
          <div class="p-2.5 bg-blue-50/60 border border-blue-200 rounded-lg">
            <div class="text-[11px] font-bold text-blue-700 uppercase mb-1">Mạng & Kết nối</div>
            <div>IP: <span class="font-mono font-bold text-blue-800">${comp.ipAddress}</span></div>
            <div>MAC: <span class="font-mono text-slate-600">${comp.macAddress}</span></div>
            <div>Ngày đưa vào SD: <span class="font-mono">${comp.installDate || '2026-10-30'}</span></div>
          </div>
          <div class="p-2.5 bg-slate-100 border border-slate-200 rounded-lg">
            <div class="text-[11px] font-bold text-slate-700 uppercase mb-1">Vị trí & Kiểm định</div>
            <div>Phòng: <strong>${comp.labId}</strong></div>
            <div>Vị trí: Hàng ${comp.position.row}, Cột ${comp.position.col}</div>
            <div>Kiểm tra gần nhất: <span class="font-mono font-bold text-slate-800">${comp.lastInspected}</span></div>
          </div>
        </div>

        ${comp.notes ? `
          <div class="bg-slate-50 border border-slate-200 text-slate-600 p-2 rounded text-[11px]">
            <i class="fa-solid fa-circle-info text-blue-500 mr-1"></i>${comp.notes}
          </div>
        ` : ''}

        ${comp.issue ? `
          <div class="bg-rose-50 border border-rose-200 text-rose-800 p-2.5 rounded-lg text-xs">
            <div class="font-bold flex items-center"><i class="fa-solid fa-triangle-exclamation mr-1.5"></i>Sự cố ghi nhận:</div>
            <div class="mt-1">${comp.issue}</div>
          </div>
        ` : ''}

        ${canManageStatus ? `
        <!-- Thay đổi nhanh trạng thái máy -->
        <div class="p-3 bg-slate-50 rounded-xl border border-slate-200">
          <div class="text-xs font-bold text-slate-700 mb-2">Cập nhật nhanh trạng thái:</div>
          <div class="grid grid-cols-3 gap-2">
            <button onclick="window.changeComputerStatus('${comp.id}', 'good')" class="p-1.5 bg-emerald-500 hover:bg-emerald-600 text-white rounded text-xs font-semibold">🟢 Hoạt động tốt</button>
            <button onclick="window.changeComputerStatus('${comp.id}', 'in_use')" class="p-1.5 bg-blue-500 hover:bg-blue-600 text-white rounded text-xs font-semibold">🔵 Đang sử dụng</button>
            <button onclick="window.changeComputerStatus('${comp.id}', 'warning')" class="p-1.5 bg-amber-500 hover:bg-amber-600 text-white rounded text-xs font-semibold">🟡 Cần kiểm tra</button>
            <button onclick="window.changeComputerStatus('${comp.id}', 'broken')" class="p-1.5 bg-rose-500 hover:bg-rose-600 text-white rounded text-xs font-semibold">🔴 Đang hỏng</button>
            <button onclick="window.changeComputerStatus('${comp.id}', 'inactive')" class="p-1.5 bg-slate-500 hover:bg-slate-600 text-white rounded text-xs font-semibold">⚪ Ngừng sử dụng</button>
            <button onclick="window.toggleSinglePower('${comp.id}')" class="p-1.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded text-xs font-semibold">⚡ ${isPowerOn ? 'Tắt nguồn' : 'Bật nguồn'}</button>
          </div>
        </div>
        ` : `
        <div class="p-2.5 bg-slate-50 rounded-xl border border-slate-200 text-xs flex items-center justify-between">
          <span class="text-slate-600"><i class="fa-solid fa-power-off ${isPowerOn ? 'text-emerald-500' : 'text-slate-400'} mr-1.5"></i>Nguồn máy tính: <strong class="${isPowerOn ? 'text-emerald-600' : 'text-slate-500'}">${isPowerOn ? 'Đang BẬT' : 'Đang TẮT'}</strong></span>
          <span class="text-slate-400 text-[11px] font-mono">Quản lý nguồn bởi Tổ PM</span>
        </div>
        `}

        <!-- Thao tác kiểm tra mạng, Desktop ảo, Định vị 2D & Báo hỏng -->
        <div class="flex flex-wrap items-center justify-between gap-2 pt-1">
          <div class="flex items-center space-x-2">
            <button onclick="window.openVirtualDesktopModal('${comp.id}')" class="px-3 py-1.5 bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 text-white text-xs font-bold rounded-lg shadow-sm flex items-center">
              <i class="fa-solid fa-display mr-1.5"></i>Màn hình ảo (Desktop)
            </button>
            <button onclick="Swal.close(); window.locateComputerOn2D('${comp.id}')" class="px-3 py-1.5 bg-teal-50 hover:bg-teal-100 text-teal-700 border border-teal-300 text-xs font-bold rounded-lg flex items-center shadow-2xs">
              <i class="fa-solid fa-map-location-dot mr-1.5 text-teal-600"></i>Xem trên Sơ đồ 2D
            </button>
          </div>
          <div class="flex items-center space-x-2">
            <button onclick="window.pingTestComputer('${comp.id}', '${comp.ipAddress}')" class="px-3 py-1.5 bg-slate-200 hover:bg-slate-300 text-slate-800 text-xs font-semibold rounded-lg flex items-center">
              <i class="fa-solid fa-network-wired mr-1.5 text-blue-600"></i>Ping Test
            </button>
            ${role !== 'student' ? `
            <button onclick="window.reportIncidentFromModal('${comp.id}')" class="px-3 py-1.5 bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-300 text-xs font-semibold rounded-lg flex items-center">
              <i class="fa-solid fa-flag mr-1.5 text-rose-600"></i>Báo hỏng
            </button>` : ''}
          </div>
        </div>

        <!-- Lịch sử bảo trì -->
        <div>
          <div class="text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">Lịch sử bảo dưỡng & sửa chữa:</div>
          <div class="bg-white p-2.5 rounded-lg border border-slate-200 max-h-32 overflow-y-auto">
            ${historyHtml}
          </div>
        </div>
      </div>
    `,
    width: '620px',
    showConfirmButton: true,
    confirmButtonText: 'Đóng',
    confirmButtonColor: '#2563eb'
  });
};

// Cập nhật trạng thái máy
window.changeComputerStatus = function(computerId, newStatus) {
  if (typeof window.checkPermission === 'function' && !window.checkPermission('control_power', 'Thay đổi trạng thái thiết bị')) return;
  const comp = window.appState.computers.find(c => c.id === computerId);
  if (!comp) return;

  comp.status = newStatus;
  if (newStatus === 'broken' || newStatus === 'inactive') {
    comp.powerState = 'off';
  } else if (newStatus === 'in_use' || newStatus === 'good') {
    comp.powerState = 'on';
  }

  // Ghi nhận lịch sử
  comp.history.unshift({
    date: new Date().toISOString().split('T')[0],
    action: `Đổi trạng thái sang ${STATUS_CONFIG[newStatus].label}`,
    technician: window.appState.currentUser.name,
    note: `Thao tác trực tiếp từ bảng điều khiển`
  });

  window.saveStateToLocalStorage();
  window.updateDashboardKPIs();

  if (window.labSimulation) {
    window.labSimulation.loadLab(window.labSimulation.currentLabId);
  }
  if (window.appState.currentTab === 'computers') {
    renderComputerTable();
  }

  Swal.close();
  setTimeout(() => {
    window.openComputerDetailModal(computerId);
  }, 200);
};

// Bật / Tắt nguồn từng máy
window.toggleSinglePower = function(computerId) {
  if (typeof window.checkPermission === 'function' && !window.checkPermission('control_power', 'Bật / Tắt nguồn thiết bị')) return;
  const comp = window.appState.computers.find(c => c.id === computerId);
  if (!comp) return;

  comp.powerState = comp.powerState === 'on' ? 'off' : 'on';
  window.saveStateToLocalStorage();

  if (window.labSimulation) {
    window.labSimulation.loadLab(window.labSimulation.currentLabId);
  }

  Swal.close();
  setTimeout(() => {
    window.openComputerDetailModal(computerId);
  }, 200);
};

// Mô phỏng Ping Test IP máy tính
window.pingTestComputer = function(computerId, ip) {
  Swal.fire({
    title: `Ping kiểm tra ${computerId} (${ip})`,
    html: `
      <div class="bg-slate-900 text-green-400 font-mono text-left p-3 rounded text-xs space-y-1">
        <div>Pinging ${ip} with 32 bytes of data:</div>
        <div id="ping-line-1" class="hidden">Reply from ${ip}: bytes=32 time=1ms TTL=128</div>
        <div id="ping-line-2" class="hidden">Reply from ${ip}: bytes=32 time=1ms TTL=128</div>
        <div id="ping-line-3" class="hidden">Reply from ${ip}: bytes=32 time=2ms TTL=128</div>
        <div id="ping-line-4" class="hidden">Reply from ${ip}: bytes=32 time=1ms TTL=128</div>
        <div id="ping-summary" class="hidden text-white pt-2 border-t border-slate-700">Ping statistics for ${ip}: Packets: Sent = 4, Received = 4, Lost = 0 (0% loss). Status: ONLINE OK!</div>
      </div>
    `,
    showConfirmButton: true,
    confirmButtonText: 'Đóng',
    didOpen: () => {
      setTimeout(() => document.getElementById('ping-line-1')?.classList.remove('hidden'), 300);
      setTimeout(() => document.getElementById('ping-line-2')?.classList.remove('hidden'), 600);
      setTimeout(() => document.getElementById('ping-line-3')?.classList.remove('hidden'), 900);
      setTimeout(() => document.getElementById('ping-line-4')?.classList.remove('hidden'), 1200);
      setTimeout(() => document.getElementById('ping-summary')?.classList.remove('hidden'), 1500);
    }
  });
};

window.reportIncidentFromModal = function(computerId) {
  Swal.close();
  setTimeout(() => {
    window.maintenanceManager.showCreateIncidentModal(computerId);
  }, 250);
};

// Mô phỏng Màn hình Desktop ảo (Remote Desktop Preview)
window.openVirtualDesktopModal = function(computerId) {
  const comp = window.appState.computers.find(c => c.id === computerId);
  if (!comp) return;

  const isPowerOn = comp.powerState === 'on';

  Swal.fire({
    title: `
      <div class="flex items-center justify-between border-b pb-2 text-left">
        <div class="flex items-center space-x-2">
          <span class="w-3 h-3 rounded-full ${isPowerOn ? 'bg-emerald-500 animate-pulse' : 'bg-slate-400'}"></span>
          <span class="text-sm font-bold font-mono text-slate-800">Remote Desktop • ${comp.id} (${comp.ipAddress})</span>
        </div>
        <span class="text-xs bg-blue-100 text-blue-800 px-2 py-0.5 rounded font-mono font-bold">1920x1080 • 60Hz</span>
      </div>
    `,
    html: isPowerOn ? `
      <div class="virtual-screen-frame bg-slate-900 rounded-xl overflow-hidden border-2 border-slate-700 text-left font-mono relative mt-2 shadow-2xl">
        <!-- Windows Title Bar -->
        <div class="bg-slate-800 px-3 py-1.5 flex items-center justify-between text-xs text-slate-300 border-b border-slate-700">
          <div class="flex items-center space-x-2">
            <i class="fa-brands fa-windows text-blue-400"></i>
            <span class="text-[11px] font-sans font-semibold">Visual Studio Code - [TNUS_Algorithms.py] • Python 3.12</span>
          </div>
          <div class="flex items-center space-x-2 text-slate-400 text-xs">
            <i class="fa-solid fa-minus hover:text-white cursor-pointer"></i>
            <i class="fa-regular fa-square hover:text-white cursor-pointer"></i>
            <i class="fa-solid fa-xmark hover:text-rose-400 cursor-pointer"></i>
          </div>
        </div>

        <!-- Editor Area -->
        <div class="p-3 bg-[#1e1e1e] text-slate-200 text-xs font-mono space-y-1 overflow-x-auto">
          <div class="text-emerald-400"># KHOA TOAN - TIN • TRUONG DAI HOC KHOA HOC (TNUS)</div>
          <div class="text-slate-400"># Phong may: ${comp.labId} • May tram: ${comp.id} • IP: ${comp.ipAddress}</div>
          <div class="text-blue-300 mt-2">def <span class="text-yellow-300">dijkstra_shortest_path</span>(graph, start_node):</div>
          <div class="text-slate-300 pl-4">""" Thuat toan tim duong di ngan nhat tren do thi """</div>
          <div class="text-slate-300 pl-4">distances = {node: float('inf') for node in graph}</div>
          <div class="text-slate-300 pl-4">distances[start_node] = 0</div>
          <div class="text-cyan-400 pl-4">print(f"[TNUS Lab] Thuc thi giai thuat tu may: {start_node}")</div>
          <div class="text-purple-300 pl-4">return distances</div>
        </div>

        <!-- Terminal Output -->
        <div class="bg-black/90 p-2.5 border-t border-slate-700 text-[11px] font-mono space-y-1">
          <div class="text-slate-400">PS C:\\Users\\Student\\TNUS_Workspace&gt; python TNUS_Algorithms.py</div>
          <div class="text-emerald-400">[SUCCESS] Ket noi Server phong thuc hanh: 192.168.1.1 (Cisco Gigabit LAN OK)</div>
          <div class="text-blue-300">[INFO] CPU: ${comp.cpu} | RAM Used: 4.8GB / ${comp.ram} | OS: ${comp.os}</div>
          <div class="text-amber-400">[TEST] 5/5 Test cases PASSED (Thoi gian thuc thi: 0.042s). Dat 100/100 diem!</div>
        </div>

        <!-- Windows Taskbar -->
        <div class="bg-slate-950 px-3 py-1.5 flex items-center justify-between border-t border-slate-800 text-xs">
          <div class="flex items-center space-x-3">
            <i class="fa-brands fa-windows text-blue-500 text-sm hover:scale-110 transition"></i>
            <i class="fa-regular fa-folder text-amber-400 hover:scale-110 transition"></i>
            <i class="fa-brands fa-edge text-blue-400 hover:scale-110 transition"></i>
            <i class="fa-solid fa-code text-blue-400 hover:scale-110 transition"></i>
            <i class="fa-solid fa-terminal text-emerald-400 hover:scale-110 transition"></i>
          </div>
          <div class="flex items-center space-x-2 text-[10px] text-slate-400 font-sans">
            <span>ENG</span>
            <span><i class="fa-solid fa-wifi text-emerald-400 mr-1"></i>1Gbps</span>
            <span><i class="fa-solid fa-volume-high mr-1"></i>100%</span>
            <span class="font-mono">2026-11-13</span>
          </div>
        </div>
      </div>
    ` : `
      <div class="bg-slate-900 text-slate-400 p-8 rounded-xl text-center space-y-3 border-2 border-slate-700">
        <i class="fa-solid fa-power-off text-4xl text-slate-600"></i>
        <div class="text-base font-bold text-slate-200">Máy tính đang tắt nguồn (Offline)</div>
        <p class="text-xs text-slate-400 max-w-sm mx-auto">Không thể kết nối Remote Desktop khi máy đang ở chế độ Standby hoặc chưa cấp nguồn điện.</p>
        <button onclick="window.toggleSinglePower('${comp.id}'); window.openVirtualDesktopModal('${comp.id}');" class="px-4 py-2 bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg text-xs font-bold transition shadow">
          <i class="fa-solid fa-bolt mr-1.5"></i>Bật nguồn máy này ngay
        </button>
      </div>
    `,
    width: '740px',
    showConfirmButton: true,
    confirmButtonText: 'Đóng cửa sổ Remote',
    confirmButtonColor: '#2563eb'
  });
};

// Quản lý Bảng Danh Sách 104 Thiết Bị (Tab 3: Quản lý Thiết bị - ITAM)
let compFilter = {
  lab: 'all',
  status: 'all',
  brand: 'all',
  search: '',
  page: 1,
  pageSize: 15,
  selectedIds: new Set()
};

function initComputerListTable() {
  const labSelect = document.getElementById('table-filter-lab');
  const statusSelect = document.getElementById('table-filter-status');
  const brandSelect = document.getElementById('table-filter-brand');
  const pageSizeSelect = document.getElementById('table-page-size');
  const searchInput = document.getElementById('table-search-input');
  const exportBtn = document.getElementById('btn-export-excel');
  const addCompBtn = document.getElementById('btn-add-computer');
  const batchBtn = document.getElementById('btn-batch-actions');
  const printQrAllBtn = document.getElementById('btn-print-qr-all');
  const importInput = document.getElementById('input-import-excel');
  const checkAllBox = document.getElementById('check-all-computers');

  if (labSelect) {
    labSelect.addEventListener('change', (e) => {
      compFilter.lab = e.target.value;
      compFilter.page = 1;
      renderComputerTable();
    });
  }

  if (statusSelect) {
    statusSelect.addEventListener('change', (e) => {
      compFilter.status = e.target.value;
      compFilter.page = 1;
      renderComputerTable();
    });
  }

  if (brandSelect) {
    brandSelect.addEventListener('change', (e) => {
      compFilter.brand = e.target.value;
      compFilter.page = 1;
      renderComputerTable();
    });
  }

  if (pageSizeSelect) {
    pageSizeSelect.addEventListener('change', (e) => {
      compFilter.pageSize = parseInt(e.target.value, 10) || 15;
      compFilter.page = 1;
      renderComputerTable();
    });
  }

  if (searchInput) {
    searchInput.addEventListener('input', (e) => {
      compFilter.search = e.target.value.trim().toUpperCase();
      compFilter.page = 1;
      renderComputerTable();
    });
  }

  if (checkAllBox) {
    checkAllBox.addEventListener('change', (e) => {
      const isChecked = e.target.checked;
      const filteredList = getFilteredComputers();
      const startIndex = (compFilter.page - 1) * compFilter.pageSize;
      const pageItems = filteredList.slice(startIndex, startIndex + compFilter.pageSize);
      
      pageItems.forEach(c => {
        if (isChecked) {
          compFilter.selectedIds.add(c.id);
        } else {
          compFilter.selectedIds.delete(c.id);
        }
      });
      renderComputerTable();
    });
  }

  if (batchBtn) {
    batchBtn.addEventListener('click', () => {
      if (typeof window.showBatchActionsModal === 'function') window.showBatchActionsModal();
    });
  }

  if (printQrAllBtn) {
    printQrAllBtn.addEventListener('click', () => {
      if (typeof window.showPrintAllAssetTagsModal === 'function') window.showPrintAllAssetTagsModal();
    });
  }

  if (importInput) {
    importInput.addEventListener('change', (e) => {
      if (typeof handleExcelImport === 'function') handleExcelImport(e);
      else if (typeof window.handleExcelImport === 'function') window.handleExcelImport(e);
    });
  }

  if (exportBtn) {
    exportBtn.addEventListener('click', () => {
      if (typeof exportComputersToExcel === 'function') exportComputersToExcel();
      else if (typeof window.exportComputersToExcel === 'function') window.exportComputersToExcel();
    });
  }

  if (addCompBtn) {
    addCompBtn.addEventListener('click', () => {
      if (typeof showAddComputerModal === 'function') showAddComputerModal();
      else if (typeof window.showAddComputerModal === 'function') window.showAddComputerModal();
    });
  }
}

// Lọc danh sách máy tính theo các tiêu chí kết hợp
function getFilteredComputers() {
  let list = [...window.appState.computers];

  if (compFilter.lab !== 'all') {
    list = list.filter(c => c.labId === compFilter.lab);
  }
  if (compFilter.status !== 'all') {
    list = list.filter(c => c.status === compFilter.status);
  }
  if (compFilter.brand !== 'all') {
    list = list.filter(c => {
      const b = (c.brand || '').toLowerCase();
      if (compFilter.brand === 'FPT') return b.includes('fpt');
      if (compFilter.brand === 'Dell') return b.includes('dell');
      if (compFilter.brand === 'Asus') return b.includes('asus');
      return true;
    });
  }
  if (compFilter.search) {
    const s = compFilter.search;
    list = list.filter(c => 
      (c.id && c.id.toUpperCase().includes(s)) ||
      (c.brand && c.brand.toUpperCase().includes(s)) ||
      (c.model && c.model.toUpperCase().includes(s)) ||
      (c.cpu && c.cpu.toUpperCase().includes(s)) ||
      (c.ram && c.ram.toUpperCase().includes(s)) ||
      (c.storage && c.storage.toUpperCase().includes(s)) ||
      (c.ipAddress && c.ipAddress.toUpperCase().includes(s)) ||
      (c.macAddress && c.macAddress.toUpperCase().includes(s)) ||
      (c.serialNumber && c.serialNumber.toUpperCase().includes(s)) ||
      (c.name && c.name.toUpperCase().includes(s))
    );
  }
  return list;
}

// Toggle chọn từng máy tính qua checkbox
window.toggleSelectComputer = function(id, isChecked) {
  if (isChecked) {
    compFilter.selectedIds.add(id);
  } else {
    compFilter.selectedIds.delete(id);
  }
  updateSelectedCountUI();
};

function updateSelectedCountUI() {
  const badge = document.getElementById('selected-count-badge');
  const count = compFilter.selectedIds.size;
  if (badge) {
    if (count > 0) {
      badge.textContent = count;
      badge.classList.remove('hidden');
    } else {
      badge.classList.add('hidden');
    }
  }

  const filteredList = getFilteredComputers();
  const startIndex = (compFilter.page - 1) * compFilter.pageSize;
  const pageItems = filteredList.slice(startIndex, startIndex + compFilter.pageSize);
  const allChecked = pageItems.length > 0 && pageItems.every(c => compFilter.selectedIds.has(c.id));
  const checkAllBox = document.getElementById('check-all-computers');
  if (checkAllBox) {
    checkAllBox.checked = allChecked;
  }
  
  const countInfo = document.getElementById('table-count-info');
  if (countInfo) {
    countInfo.textContent = `Hiển thị ${pageItems.length}/${filteredList.length} máy tính ${count > 0 ? `(Đã chọn ${count} máy)` : ''}`;
  }
}

// Render bảng danh sách thiết bị
function renderComputerTable() {
  const tbody = document.getElementById('computer-table-body');
  if (!tbody) return;

  const curUser = window.appState?.currentUser;
  const curRole = curUser ? (window.normalizeRole ? window.normalizeRole(curUser.role) : curUser.role) : 'student';
  const canDeleteComp = (curRole === 'admin' || curRole === 'lab_manager');

  const list = getFilteredComputers();
  const totalItems = list.length;
  const totalPages = Math.ceil(totalItems / compFilter.pageSize) || 1;
  const startIndex = (compFilter.page - 1) * compFilter.pageSize;
  const pageItems = list.slice(startIndex, startIndex + compFilter.pageSize);

  updateSelectedCountUI();

  // Cập nhật Asset KPI tóm tắt
  const allComps = window.appState.computers;
  const totalComps = allComps.length;
  const activeComps = allComps.filter(c => c.status === 'good' || c.status === 'in_use').length;
  const issueComps = allComps.filter(c => c.status === 'warning' || c.status === 'broken').length;
  const rate = totalComps > 0 ? ((activeComps / totalComps) * 100).toFixed(1) : 0;

  const setEl = (id, val) => {
    const el = document.getElementById(id);
    if (el) el.textContent = val;
  };
  setEl('asset-summary-total', totalComps);
  setEl('asset-summary-active', activeComps);
  setEl('asset-summary-rate', `${rate}%`);
  setEl('asset-summary-issue', issueComps);

  if (pageItems.length === 0) {
    tbody.innerHTML = `
      <tr>
        <td colspan="9" class="py-12 text-center text-slate-400">
          <i class="fa-solid fa-magnifying-glass text-3xl mb-2 block text-slate-300"></i>
          <span class="text-sm font-semibold">Không tìm thấy máy tính nào phù hợp với bộ lọc.</span>
          <p class="text-xs text-slate-400 mt-1">Thử thay đổi từ khóa hoặc đặt lại tiêu chí lọc phòng, hãng máy.</p>
        </td>
      </tr>
    `;
    renderPagination(totalPages);
    return;
  }

  const labMap = {
    'PM1': { name: 'PM 1', code: 'A1-503', badge: 'bg-blue-50 text-blue-700 border-blue-200' },
    'PM2': { name: 'PM2', code: 'A1-504', badge: 'bg-indigo-50 text-indigo-700 border-indigo-200' },
    'PM3': { name: 'PM3', code: 'A1-505', badge: 'bg-cyan-50 text-cyan-700 border-cyan-200' },
    'PM4': { name: 'PM4', code: 'A1-506', badge: 'bg-teal-50 text-teal-700 border-teal-200' }
  };

  tbody.innerHTML = pageItems.map(c => {
    const cfg = STATUS_CONFIG[c.status] || STATUS_CONFIG.good;
    const isPowerOn = c.powerState === 'on';
    const isSelected = compFilter.selectedIds.has(c.id);
    const labInfo = labMap[c.labId] || { name: c.labId, code: c.labId, badge: 'bg-slate-50 text-slate-700 border-slate-200' };

    return `
      <tr class="hover:bg-slate-50/80 transition cursor-pointer ${isSelected ? 'bg-blue-50/40' : ''}" onclick="window.openComputerDetailModal('${c.id}')">
        <!-- Checkbox chọn -->
        <td class="py-3 px-3 text-center" onclick="event.stopPropagation()">
          <input type="checkbox" class="comp-row-checkbox rounded border-slate-300 text-blue-600 focus:ring-blue-500 cursor-pointer" 
            ${isSelected ? 'checked' : ''} 
            onchange="window.toggleSelectComputer('${c.id}', this.checked)">
        </td>

        <!-- Mã máy & Trạng thái nguồn -->
        <td class="py-3 px-3">
          <div class="flex items-center space-x-1.5">
            <span class="w-2 h-2 rounded-full ${isPowerOn ? 'bg-emerald-500 shadow-xs' : 'bg-slate-300'}" title="${isPowerOn ? 'Nguồn: BẬT' : 'Nguồn: TẮT'}"></span>
            <span onclick="event.stopPropagation(); window.locateComputerOn2D('${c.id}')" class="font-mono font-bold text-blue-700 hover:text-blue-900 hover:underline cursor-pointer flex items-center gap-1" title="Định vị máy ${c.id} trên Sơ đồ 2D">
              ${c.id} <i class="fa-solid fa-map-location-dot text-[10px] text-teal-600 opacity-70 hover:opacity-100"></i>
            </span>
          </div>
          <div class="text-[10px] text-slate-400 font-mono">${c.name || ''}</div>
        </td>

        <!-- Phòng máy & vị trí -->
        <td class="py-3 px-3">
          <div class="flex items-center space-x-1">
            <span class="px-1.5 py-0.5 rounded text-[10px] font-mono font-bold border ${labInfo.badge}">${labInfo.code}</span>
            <span class="font-semibold text-slate-800">${labInfo.name}</span>
          </div>
          <div class="text-[10px] text-slate-500 mt-0.5">Hàng ${c.position?.row || 1}, Cột ${c.position?.col || 1}</div>
        </td>

        <!-- Hãng & Serial -->
        <td class="py-3 px-3">
          <div class="font-bold text-slate-800">${c.brand}</div>
          <div class="text-[11px] text-slate-500">${c.model}</div>
          <div class="text-[10px] font-mono text-slate-400">SN: ${c.serialNumber || ('SN-' + c.id)}</div>
        </td>

        <!-- Cấu hình CPU / RAM / SSD -->
        <td class="py-3 px-3">
          <div class="font-mono text-slate-800 font-medium">${c.cpu}</div>
          <div class="text-[11px] text-slate-500 font-medium mt-0.5">${c.ram} • ${c.storage}</div>
          <div class="text-[10px] text-slate-400">${c.monitor || 'LED FHD'}</div>
        </td>

        <!-- Mạng & Kết nối -->
        <td class="py-3 px-3">
          <div class="font-mono text-blue-700 font-semibold flex items-center">
            <i class="fa-solid fa-network-wired text-[10px] text-slate-400 mr-1"></i>${c.ipAddress}
          </div>
          <div class="font-mono text-[10px] text-slate-400 mt-0.5">${c.macAddress}</div>
        </td>

        <!-- Trạng thái -->
        <td class="py-3 px-3">
          <span class="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-bold text-white shadow-xs" style="background-color: ${cfg.hex};">
            <span class="w-1.5 h-1.5 rounded-full bg-white mr-1.5"></span>${cfg.label}
          </span>
        </td>

        <!-- Kiểm định -->
        <td class="py-3 px-3">
          <div class="font-mono text-slate-700 text-[11px]">${c.lastInspected}</div>
          <div class="text-[10px] text-emerald-600 font-medium">Bảo dưỡng OK</div>
        </td>

        <!-- Nhóm Thao tác -->
        <td class="py-3 px-3 text-right" onclick="event.stopPropagation()">
          <div class="flex items-center justify-end space-x-1">
            <button onclick="window.openComputerDetailModal('${c.id}')" class="p-1.5 text-blue-600 hover:bg-blue-100/70 rounded transition" title="Xem chi tiết">
              <i class="fa-regular fa-eye"></i>
            </button>
            <button onclick="window.locateComputerOn2D('${c.id}')" class="p-1.5 text-teal-600 hover:bg-teal-100/70 rounded transition" title="Định vị máy trên sơ đồ 2D">
              <i class="fa-solid fa-map-location-dot"></i>
            </button>
            <button onclick="window.openVirtualDesktopModal('${c.id}')" class="p-1.5 text-indigo-600 hover:bg-indigo-100/70 rounded transition" title="Màn hình ảo (Desktop)">
              <i class="fa-solid fa-desktop"></i>
            </button>
            <button onclick="window.showEditComputerModal('${c.id}')" class="p-1.5 text-amber-600 hover:bg-amber-100/70 rounded transition" title="Chỉnh sửa thông số">
              <i class="fa-solid fa-pen-to-square"></i>
            </button>
            <button onclick="window.showPrintAssetTagModal('${c.id}')" class="p-1.5 text-purple-600 hover:bg-purple-100/70 rounded transition" title="In tem mã QR tài sản">
              <i class="fa-solid fa-qrcode"></i>
            </button>
            <button onclick="window.reportIncidentForComputer('${c.id}')" class="p-1.5 text-rose-500 hover:bg-rose-100/70 rounded transition" title="Báo sự cố">
              <i class="fa-solid fa-triangle-exclamation"></i>
            </button>
            ${canDeleteComp ? `
            <button onclick="window.deleteComputer('${c.id}')" class="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded transition" title="Xóa thiết bị">
              <i class="fa-regular fa-trash-can"></i>
            </button>` : ''}
          </div>
        </td>
      </tr>
    `;
  }).join('');

  renderPagination(totalPages);
}

function renderPagination(totalPages) {
  const container = document.getElementById('table-pagination');
  if (!container) return;

  let html = '';
  for (let i = 1; i <= totalPages; i++) {
    html += `
      <button onclick="window.changeTablePage(${i})" class="px-2.5 py-1 text-xs rounded border ${i === compFilter.page ? 'bg-blue-600 text-white border-blue-600 font-bold' : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'}">
        ${i}
      </button>
    `;
  }
  container.innerHTML = html;
}

window.changeTablePage = function(page) {
  compFilter.page = page;
  renderComputerTable();
};

// 1. CHỈNH SỬA TOÀN DIỆN THÔNG TIN MÁY TÍNH (ENTERPRISE IT EDIT MODAL)
window.showEditComputerModal = function(computerId) {
  if (typeof window.checkPermission === 'function' && !window.checkPermission('edit_device', 'Chỉnh sửa cấu hình thông số máy tính')) return;
  const comp = window.appState.computers.find(c => c.id === computerId);
  if (!comp) return;

  Swal.fire({
    title: `
      <div class="flex items-center space-x-2 text-left">
        <div class="w-8 h-8 rounded-lg bg-amber-100 text-amber-600 flex items-center justify-center text-base">
          <i class="fa-solid fa-pen-to-square"></i>
        </div>
        <div>
          <div class="text-base font-bold text-slate-900">Cập Nhật Thông Số Thiết Bị ${comp.id}</div>
          <div class="text-xs text-slate-500 font-normal">Quản lý vòng đời tài sản CNTT • Khoa Toán - Tin TNUS</div>
        </div>
      </div>
    `,
    html: `
      <form id="form-edit-computer" class="text-left space-y-4 text-xs max-h-[72vh] overflow-y-auto pr-1">
        <!-- Nhóm Định danh & Phòng máy -->
        <div class="p-3 bg-slate-50 rounded-xl border border-slate-200">
          <div class="font-bold text-slate-700 uppercase tracking-wider text-[11px] mb-2 flex items-center">
            <i class="fa-solid fa-tag text-blue-600 mr-1.5"></i>Định danh & Vị trí lắp đặt
          </div>
          <div class="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <div>
              <label class="block font-semibold text-slate-600 mb-1">Mã máy (Asset ID)</label>
              <input type="text" id="edit-comp-id" value="${comp.id}" readonly class="w-full p-2 bg-slate-200/80 border border-slate-300 rounded font-mono font-bold text-slate-700 cursor-not-allowed">
            </div>
            <div>
              <label class="block font-semibold text-slate-600 mb-1">Tên thiết bị</label>
              <input type="text" id="edit-comp-name" value="${comp.name || ''}" class="w-full p-2 bg-white border border-slate-300 rounded focus:ring-1 focus:ring-blue-500">
            </div>
            <div>
              <label class="block font-semibold text-slate-600 mb-1">Phòng máy trực thuộc *</label>
              <select id="edit-comp-lab" class="w-full p-2 bg-white border border-slate-300 rounded font-semibold text-blue-700 focus:ring-1 focus:ring-blue-500">
                <option value="PM1" ${comp.labId === 'PM1' ? 'selected' : ''}>PM 1 (A1-503) - FPT Elead</option>
                <option value="PM2" ${comp.labId === 'PM2' ? 'selected' : ''}>PM2 (A1-504) - Asus / FPT</option>
                <option value="PM3" ${comp.labId === 'PM3' ? 'selected' : ''}>PM3 (A1-505) - Dell OptiPlex</option>
                <option value="PM4" ${comp.labId === 'PM4' ? 'selected' : ''}>PM4 (A1-506) - Dell OptiPlex</option>
              </select>
            </div>
          </div>
          <div class="grid grid-cols-2 gap-2.5 mt-2.5">
            <div>
              <label class="block font-semibold text-slate-600 mb-1">Vị trí hàng (Row)</label>
              <input type="number" min="1" max="10" id="edit-comp-row" value="${comp.position?.row || 1}" class="w-full p-2 bg-white border border-slate-300 rounded">
            </div>
            <div>
              <label class="block font-semibold text-slate-600 mb-1">Vị trí cột (Column)</label>
              <input type="number" min="1" max="10" id="edit-comp-col" value="${comp.position?.col || 1}" class="w-full p-2 bg-white border border-slate-300 rounded">
            </div>
          </div>
        </div>

        <!-- Nhóm Cấu hình phần cứng -->
        <div class="p-3 bg-slate-50 rounded-xl border border-slate-200">
          <div class="font-bold text-slate-700 uppercase tracking-wider text-[11px] mb-2 flex items-center">
            <i class="fa-solid fa-microchip text-indigo-600 mr-1.5"></i>Cấu hình phần cứng chi tiết
          </div>
          <div class="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <div>
              <label class="block font-semibold text-slate-600 mb-1">Thương hiệu (Brand)</label>
              <input type="text" id="edit-comp-brand" value="${comp.brand}" class="w-full p-2 bg-white border border-slate-300 rounded">
            </div>
            <div>
              <label class="block font-semibold text-slate-600 mb-1">Dòng máy (Model)</label>
              <input type="text" id="edit-comp-model" value="${comp.model}" class="w-full p-2 bg-white border border-slate-300 rounded">
            </div>
            <div>
              <label class="block font-semibold text-slate-600 mb-1">Số Serial (S/N)</label>
              <input type="text" id="edit-comp-serial" value="${comp.serialNumber || ('SN-' + comp.id)}" class="w-full p-2 bg-white border border-slate-300 rounded font-mono">
            </div>
          </div>
          <div class="grid grid-cols-1 sm:grid-cols-3 gap-2.5 mt-2.5">
            <div>
              <label class="block font-semibold text-slate-600 mb-1">Vi xử lý (CPU)</label>
              <input type="text" id="edit-comp-cpu" value="${comp.cpu}" class="w-full p-2 bg-white border border-slate-300 rounded font-mono">
            </div>
            <div>
              <label class="block font-semibold text-slate-600 mb-1">Bộ nhớ RAM</label>
              <input type="text" id="edit-comp-ram" value="${comp.ram}" class="w-full p-2 bg-white border border-slate-300 rounded font-mono">
            </div>
            <div>
              <label class="block font-semibold text-slate-600 mb-1">Ổ cứng (Storage)</label>
              <input type="text" id="edit-comp-storage" value="${comp.storage}" class="w-full p-2 bg-white border border-slate-300 rounded font-mono">
            </div>
          </div>
          <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5 mt-2.5">
            <div>
              <label class="block font-semibold text-slate-600 mb-1">Màn hình hiển thị</label>
              <input type="text" id="edit-comp-monitor" value="${(comp.monitor || 'LED FHD 22 inch').replace(/"/g, '&quot;')}" class="w-full p-2 bg-white border border-slate-300 rounded">
            </div>
            <div>
              <label class="block font-semibold text-slate-600 mb-1">Card đồ họa (GPU)</label>
              <input type="text" id="edit-comp-gpu" value="${comp.gpu || 'Intel UHD Graphics'}" class="w-full p-2 bg-white border border-slate-300 rounded">
            </div>
          </div>
        </div>

        <!-- Nhóm Mạng & Phần mềm -->
        <div class="p-3 bg-slate-50 rounded-xl border border-slate-200">
          <div class="font-bold text-slate-700 uppercase tracking-wider text-[11px] mb-2 flex items-center">
            <i class="fa-solid fa-network-wired text-cyan-600 mr-1.5"></i>Mạng, Hệ điều hành & Bản quyền
          </div>
          <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <div>
              <label class="block font-semibold text-slate-600 mb-1">Địa chỉ IP tĩnh</label>
              <input type="text" id="edit-comp-ip" value="${comp.ipAddress}" class="w-full p-2 bg-white border border-slate-300 rounded font-mono text-blue-700 font-bold">
            </div>
            <div>
              <label class="block font-semibold text-slate-600 mb-1">Địa chỉ MAC Card mạng</label>
              <input type="text" id="edit-comp-mac" value="${comp.macAddress}" class="w-full p-2 bg-white border border-slate-300 rounded font-mono text-slate-600">
            </div>
          </div>
          <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5 mt-2.5">
            <div>
              <label class="block font-semibold text-slate-600 mb-1">Hệ điều hành (OS)</label>
              <input type="text" id="edit-comp-os" value="${comp.os || 'Windows 11 Pro 64-bit'}" class="w-full p-2 bg-white border border-slate-300 rounded">
            </div>
            <div>
              <label class="block font-semibold text-slate-600 mb-1">Bản quyền phần mềm</label>
              <input type="text" id="edit-comp-license" value="${comp.license || 'OEM TNUS Kỹ thuật số'}" class="w-full p-2 bg-white border border-slate-300 rounded text-emerald-700 font-semibold">
            </div>
          </div>
        </div>

        <!-- Nhóm Trạng thái vận hành & Ghi chú -->
        <div class="p-3 bg-slate-50 rounded-xl border border-slate-200">
          <div class="font-bold text-slate-700 uppercase tracking-wider text-[11px] mb-2 flex items-center">
            <i class="fa-solid fa-sliders text-emerald-600 mr-1.5"></i>Trạng thái vận hành & Bảo dưỡng
          </div>
          <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <div>
              <label class="block font-semibold text-slate-600 mb-1">Tình trạng máy</label>
              <select id="edit-comp-status" class="w-full p-2 bg-white border border-slate-300 rounded font-bold">
                <option value="good" ${comp.status === 'good' ? 'selected' : ''}>🟢 Hoạt động tốt</option>
                <option value="in_use" ${comp.status === 'in_use' ? 'selected' : ''}>🔵 Đang học / Đang dùng</option>
                <option value="warning" ${comp.status === 'warning' ? 'selected' : ''}>🟡 Cần kiểm tra</option>
                <option value="broken" ${comp.status === 'broken' ? 'selected' : ''}>🔴 Đang hỏng</option>
                <option value="inactive" ${comp.status === 'inactive' ? 'selected' : ''}>⚪ Ngừng sử dụng</option>
              </select>
            </div>
            <div>
              <label class="block font-semibold text-slate-600 mb-1">Nguồn điện</label>
              <select id="edit-comp-power" class="w-full p-2 bg-white border border-slate-300 rounded font-bold">
                <option value="on" ${comp.powerState === 'on' ? 'selected' : ''}>⚡ BẬT (Power ON)</option>
                <option value="off" ${comp.powerState === 'off' ? 'selected' : ''}>💤 TẮT (Power OFF)</option>
              </select>
            </div>
          </div>
          <div class="mt-2.5">
            <label class="block font-semibold text-slate-600 mb-1">Ghi chú kỹ thuật / Lịch sử kiểm định</label>
            <textarea id="edit-comp-notes" rows="2" class="w-full p-2 bg-white border border-slate-300 rounded placeholder-slate-400" placeholder="Ghi chú chi tiết về tình trạng hoặc kiểm tra...">${comp.notes || ''}</textarea>
          </div>
        </div>
      </form>
    `,
    width: '680px',
    showCancelButton: true,
    confirmButtonText: '<i class="fa-solid fa-floppy-disk mr-1.5"></i>Lưu Thay Đổi',
    cancelButtonText: 'Hủy bỏ',
    confirmButtonColor: '#2563eb',
    preConfirm: () => {
      const name = document.getElementById('edit-comp-name').value.trim();
      const labId = document.getElementById('edit-comp-lab').value;
      const row = parseInt(document.getElementById('edit-comp-row').value, 10) || 1;
      const col = parseInt(document.getElementById('edit-comp-col').value, 10) || 1;
      const brand = document.getElementById('edit-comp-brand').value.trim();
      const model = document.getElementById('edit-comp-model').value.trim();
      const serial = document.getElementById('edit-comp-serial').value.trim();
      const cpu = document.getElementById('edit-comp-cpu').value.trim();
      const ram = document.getElementById('edit-comp-ram').value.trim();
      const storage = document.getElementById('edit-comp-storage').value.trim();
      const monitor = document.getElementById('edit-comp-monitor').value.trim();
      const gpu = document.getElementById('edit-comp-gpu').value.trim();
      const ip = document.getElementById('edit-comp-ip').value.trim();
      const mac = document.getElementById('edit-comp-mac').value.trim();
      const os = document.getElementById('edit-comp-os').value.trim();
      const license = document.getElementById('edit-comp-license').value.trim();
      const status = document.getElementById('edit-comp-status').value;
      const power = document.getElementById('edit-comp-power').value;
      const notes = document.getElementById('edit-comp-notes').value.trim();

      if (!brand || !cpu || !ip) {
        Swal.showValidationMessage('Vui lòng điền đầy đủ thương hiệu, CPU và địa chỉ IP!');
        return false;
      }

      return {
        name, labId, row, col, brand, model, serial, cpu, ram, storage,
        monitor, gpu, ip, mac, os, license, status, power, notes
      };
    }
  }).then(result => {
    if (result.isConfirmed && result.value) {
      const v = result.value;
      comp.name = v.name;
      comp.labId = v.labId;
      comp.position = { row: v.row, col: v.col };
      comp.brand = v.brand;
      comp.model = v.model;
      comp.serialNumber = v.serial;
      comp.cpu = v.cpu;
      comp.ram = v.ram;
      comp.storage = v.storage;
      comp.monitor = v.monitor;
      comp.gpu = v.gpu;
      comp.ipAddress = v.ip;
      comp.macAddress = v.mac;
      comp.os = v.os;
      comp.license = v.license;
      comp.status = v.status;
      comp.powerState = v.power;
      comp.notes = v.notes;
      comp.lastInspected = new Date().toISOString().split('T')[0];

      if (!comp.history) comp.history = [];
      comp.history.unshift({
        date: new Date().toISOString().split('T')[0],
        action: 'Cập nhật thông số kỹ thuật & kiểm định',
        technician: window.appState.currentUser.name,
        note: v.notes || 'Cập nhật định kỳ thông số phần cứng và mạng'
      });

      window.saveStateToLocalStorage();
      renderComputerTable();
      window.updateDashboardKPIs();
      if (window.labSimulation) window.labSimulation.render();

      Swal.fire({
        icon: 'success',
        title: 'Cập nhật thành công!',
        text: `Đã lưu thay đổi cho máy ${comp.id}.`,
        timer: 1600,
        showConfirmButton: false
      });
    }
  });
};

// 2. THAO TÁC HÀNG LOẠT (BATCH OPERATIONS FOR SELECTED COMPUTERS)
window.showBatchActionsModal = function() {
  if (typeof window.checkPermission === 'function' && !window.checkPermission('control_power', 'Thao tác điều khiển trạng thái hàng loạt')) return;
  const selectedCount = compFilter.selectedIds.size;
  if (selectedCount === 0) {
    Swal.fire({
      icon: 'info',
      title: 'Chưa chọn thiết bị',
      text: 'Vui lòng tích chọn ít nhất 1 máy tính từ danh sách để thực hiện thao tác hàng loạt.',
      confirmButtonText: 'Đã hiểu',
      confirmButtonColor: '#2563eb'
    });
    return;
  }

  const curUser = window.appState?.currentUser;
  const curRole = curUser ? (window.normalizeRole ? window.normalizeRole(curUser.role) : curUser.role) : 'student';
  const canDeleteComp = (curRole === 'admin' || curRole === 'lab_manager');

  Swal.fire({
    title: `
      <div class="text-left">
        <div class="text-base font-bold text-slate-800 flex items-center">
          <i class="fa-solid fa-check-double text-indigo-600 mr-2"></i>Thao Tác Hàng Loạt (${selectedCount} máy)
        </div>
        <div class="text-xs text-slate-500 font-normal mt-0.5">Chọn một hành động quản trị áp dụng cho tất cả máy đã tích chọn</div>
      </div>
    `,
    html: `
      <div class="text-left space-y-3 text-xs pt-1">
        <!-- Hành động 1: Cập nhật trạng thái -->
        <div class="p-3 bg-slate-50 border border-slate-200 rounded-xl space-y-2">
          <label class="font-bold text-slate-700 flex items-center">
            <i class="fa-solid fa-traffic-light text-blue-600 mr-1.5"></i>1. Cập nhật trạng thái đồng loạt:
          </label>
          <div class="flex items-center space-x-2">
            <select id="batch-status-val" class="flex-1 p-2 bg-white border border-slate-300 rounded font-semibold text-slate-800">
              <option value="">-- Chọn trạng thái mới --</option>
              <option value="good">🟢 Hoạt động tốt</option>
              <option value="in_use">🔵 Đang sử dụng</option>
              <option value="warning">🟡 Cần kiểm tra</option>
              <option value="broken">🔴 Đang hỏng</option>
              <option value="inactive">⚪ Ngừng sử dụng</option>
            </select>
            <button onclick="window.applyBatchStatus()" class="px-3 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded font-bold transition">
              Áp dụng
            </button>
          </div>
        </div>

        <!-- Hành động 2: Nguồn điện -->
        <div class="p-3 bg-slate-50 border border-slate-200 rounded-xl space-y-2">
          <label class="font-bold text-slate-700 flex items-center">
            <i class="fa-solid fa-bolt text-amber-500 mr-1.5"></i>2. Điều khiển nguồn điện (Wake-on-LAN):
          </label>
          <div class="grid grid-cols-2 gap-2">
            <button onclick="window.applyBatchPower('on')" class="p-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded font-bold transition flex items-center justify-center space-x-1">
              <i class="fa-solid fa-power-off"></i>
              <span>Bật nguồn tất cả</span>
            </button>
            <button onclick="window.applyBatchPower('off')" class="p-2 bg-slate-700 hover:bg-slate-800 text-white rounded font-bold transition flex items-center justify-center space-x-1">
              <i class="fa-solid fa-power-off"></i>
              <span>Tắt nguồn tất cả</span>
            </button>
          </div>
        </div>

        <!-- Hành động 3: In tem tài sản QR -->
        <div class="p-3 bg-slate-50 border border-slate-200 rounded-xl flex items-center justify-between">
          <div>
            <div class="font-bold text-slate-700 flex items-center">
              <i class="fa-solid fa-qrcode text-purple-600 mr-1.5"></i>3. In tem QR tài sản CNTT
            </div>
            <div class="text-[11px] text-slate-500 mt-0.5">Xuất mẫu in tem chuẩn TNUS cho ${selectedCount} máy tính đã chọn</div>
          </div>
          <button onclick="Swal.close(); window.showPrintAllAssetTagsModal(true)" class="px-3 py-2 bg-purple-600 hover:bg-purple-700 text-white rounded font-bold transition">
            In tem ngay
          </button>
        </div>

        <!-- Hành động 4: Ghi chú bảo dưỡng -->
        <div class="p-3 bg-slate-50 border border-slate-200 rounded-xl space-y-2">
          <label class="font-bold text-slate-700 flex items-center">
            <i class="fa-solid fa-clipboard-check text-emerald-600 mr-1.5"></i>4. Cập nhật ngày kiểm tra & ghi chú bảo dưỡng:
          </label>
          <div class="flex items-center space-x-2">
            <input type="text" id="batch-note-val" placeholder="Nhập ghi chú chung (VD: Đã vệ sinh quạt gió, tra keo tản nhiệt)..." class="flex-1 p-2 bg-white border border-slate-300 rounded">
            <button onclick="window.applyBatchNote()" class="px-3 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded font-bold transition whitespace-nowrap">
              Cập nhật
            </button>
          </div>
        </div>

        ${canDeleteComp ? `
        <!-- Hành động 5: Xóa máy -->
        <div class="p-3 bg-rose-50/70 border border-rose-200 rounded-xl flex items-center justify-between">
          <div>
            <div class="font-bold text-rose-700 flex items-center">
              <i class="fa-solid fa-trash-can text-rose-600 mr-1.5"></i>5. Xóa các thiết bị đã chọn
            </div>
            <div class="text-[11px] text-rose-600">Thao tác này sẽ gỡ bỏ ${selectedCount} máy tính khỏi hệ thống</div>
          </div>
          <button onclick="window.applyBatchDelete()" class="px-3 py-1.5 bg-rose-600 hover:bg-rose-700 text-white rounded font-bold transition">
            Xóa máy
          </button>
        </div>` : ''}
      </div>
    `,
    showConfirmButton: false,
    showCancelButton: true,
    cancelButtonText: 'Đóng hộp thoại',
    width: '560px'
  });
};

window.applyBatchStatus = function() {
  const val = document.getElementById('batch-status-val')?.value;
  if (!val) {
    Swal.showValidationMessage('Vui lòng chọn trạng thái cần áp dụng!');
    return;
  }
  const count = compFilter.selectedIds.size;
  window.appState.computers.forEach(c => {
    if (compFilter.selectedIds.has(c.id)) {
      c.status = val;
      c.lastInspected = new Date().toISOString().split('T')[0];
    }
  });
  window.saveStateToLocalStorage();
  renderComputerTable();
  window.updateDashboardKPIs();
  if (window.labSimulation) window.labSimulation.render();
  Swal.fire('Thành công', `Đã đổi trạng thái cho ${count} máy tính thành công.`, 'success');
};

window.applyBatchPower = function(state) {
  const count = compFilter.selectedIds.size;
  window.appState.computers.forEach(c => {
    if (compFilter.selectedIds.has(c.id)) {
      c.powerState = state;
    }
  });
  window.saveStateToLocalStorage();
  renderComputerTable();
  window.updateDashboardKPIs();
  if (window.labSimulation) window.labSimulation.render();
  Swal.fire('Thành công', `Đã ${state === 'on' ? 'bật nguồn (Wake-on-LAN)' : 'tắt nguồn'} cho ${count} máy tính.`, 'success');
};

window.applyBatchNote = function() {
  const note = document.getElementById('batch-note-val')?.value.trim();
  if (!note) {
    Swal.showValidationMessage('Vui lòng nhập nội dung ghi chú!');
    return;
  }
  const count = compFilter.selectedIds.size;
  const today = new Date().toISOString().split('T')[0];
  window.appState.computers.forEach(c => {
    if (compFilter.selectedIds.has(c.id)) {
      c.notes = note;
      c.lastInspected = today;
      if (!c.history) c.history = [];
      c.history.unshift({
        date: today,
        action: 'Bảo dưỡng thiết bị định kỳ (Hàng loạt)',
        technician: window.appState.currentUser.name,
        note: note
      });
    }
  });
  window.saveStateToLocalStorage();
  renderComputerTable();
  Swal.fire('Thành công', `Đã cập nhật bảo dưỡng cho ${count} máy tính.`, 'success');
};

window.applyBatchDelete = function() {
  const curUser = window.appState?.currentUser;
  const curRole = curUser ? (window.normalizeRole ? window.normalizeRole(curUser.role) : curUser.role) : 'student';
  if (curRole !== 'admin' && curRole !== 'lab_manager') {
    Swal.fire({
      icon: 'error',
      title: 'Truy cập bị từ chối',
      html: 'Chỉ <strong>Quản trị viên (Admin)</strong> và <strong>Quản lý phòng máy</strong> mới có thẩm quyền xóa bỏ tài sản máy tính khỏi hệ thống.'
    });
    return;
  }
  const count = compFilter.selectedIds.size;
  Swal.fire({
    title: 'Xác nhận xóa hàng loạt?',
    text: `Bạn có chắc chắn muốn xóa ${count} máy tính đã chọn khỏi cơ sở dữ liệu?`,
    icon: 'warning',
    showCancelButton: true,
    confirmButtonColor: '#e11d48',
    confirmButtonText: 'Đồng ý xóa vĩnh viễn',
    cancelButtonText: 'Hủy'
  }).then(res => {
    if (res.isConfirmed) {
      window.appState.computers = window.appState.computers.filter(c => !compFilter.selectedIds.has(c.id));
      compFilter.selectedIds.clear();
      window.saveStateToLocalStorage();
      renderComputerTable();
      window.updateDashboardKPIs();
      if (window.labSimulation) window.labSimulation.render();
      Swal.fire('Đã xóa', `Đã xóa ${count} máy tính khỏi hệ thống.`, 'success');
    }
  });
};

// 3. IN TEM MÃ QR TÀI SẢN CNTT (PRINT UNIVERSITY ASSET TAGS)
function generateSingleAssetTagHtml(comp) {
  const labMap = {
    'PM1': { name: 'PM 1 (A1-503)', room: 'Phòng A1-503 • Tầng 5, Nhà A1' },
    'PM2': { name: 'PM2 (A1-504)', room: 'Phòng A1-504 • Tầng 5, Nhà A1' },
    'PM3': { name: 'PM3 (A1-505)', room: 'Phòng A1-505 • Tầng 5, Nhà A1' },
    'PM4': { name: 'PM4 (A1-506)', room: 'Phòng A1-506 • Tầng 5, Nhà A1' }
  };
  const lab = labMap[comp.labId] || { name: comp.labId, room: 'Tầng 5, Nhà A1' };
  const qrData = JSON.stringify({
    assetId: `TNUS-ITAM-${comp.id}`,
    room: comp.labId,
    specs: `${comp.brand} - ${comp.cpu} - ${comp.ram}`,
    ip: comp.ipAddress,
    mac: comp.macAddress,
    manager: 'ThS. Trịnh Minh Phú (0975.090.666)'
  });
  const qrUrl = `https://api.qrserver.com/v1/create-qr-code/?size=150x150&data=${encodeURIComponent(qrData)}`;

  return `
    <div class="tag-card p-4 shadow-sm relative overflow-hidden flex flex-col justify-between border-2 border-slate-800 bg-white rounded-lg" style="min-height: 230px;">
      <!-- Tiêu đề tem trường TNUS -->
      <div class="border-b-2 border-slate-800 pb-2 mb-2 flex items-center justify-between">
        <div>
          <div class="text-[9px] font-black uppercase tracking-tight text-slate-900 leading-tight">TRƯỜNG ĐẠI HỌC KHOA HỌC (TNUS)</div>
          <div class="text-[8px] font-bold text-blue-700 tracking-wider uppercase">KHOA TOÁN - TIN • TRUNG TÂM PHÒNG THỰC HÀNH MÁY TÍNH</div>
        </div>
        <div class="text-right">
          <span class="inline-block px-1.5 py-0.5 bg-blue-700 text-white font-mono font-black text-[10px] rounded">ITAM-2026</span>
        </div>
      </div>

      <!-- Phần thân tem: Mã QR & Thông số chi tiết -->
      <div class="grid grid-cols-12 gap-3 items-center my-auto">
        <!-- Mã QR và Mã vạch -->
        <div class="col-span-4 flex flex-col items-center justify-center text-center border-r border-dashed border-slate-300 pr-2">
          <img src="${qrUrl}" alt="QR ${comp.id}" class="w-24 h-24 object-contain border border-slate-200 p-0.5 rounded bg-white">
          <span class="font-mono font-black text-[11px] text-slate-900 mt-1 tracking-wider">${comp.id}</span>
        </div>

        <!-- Thông số cấu hình & mạng -->
        <div class="col-span-8 pl-1 text-[11px] leading-tight space-y-1 text-slate-800">
          <div><span class="text-slate-500 font-medium">Vị trí:</span> <strong class="text-blue-800">${lab.name}</strong> (Hàng ${comp.position?.row || 1}, Cột ${comp.position?.col || 1})</div>
          <div><span class="text-slate-500 font-medium">Địa điểm:</span> <span class="font-medium">${lab.room}</span></div>
          <div><span class="text-slate-500 font-medium">Thiết bị:</span> <strong>${comp.brand}</strong> - ${comp.model}</div>
          <div><span class="text-slate-500 font-medium">Cấu hình:</span> <span class="font-mono text-[10px] font-semibold">${comp.cpu}</span></div>
          <div><span class="text-slate-500 font-medium">Bộ nhớ:</span> <span class="font-mono text-[10px]">${comp.ram} • ${comp.storage}</span></div>
          <div><span class="text-slate-500 font-medium">Mạng:</span> <span class="font-mono text-[10px] text-blue-700 font-bold">IP ${comp.ipAddress}</span></div>
          <div class="text-[9px] text-slate-400 font-mono">MAC: ${comp.macAddress}</div>
        </div>
      </div>

      <!-- Chân tem: Cán bộ quản lý -->
      <div class="border-t border-slate-200 pt-1.5 mt-2 flex items-center justify-between text-[9px] text-slate-600">
        <div>Phụ trách: <strong>ThS. Trịnh Minh Phú</strong> • <span class="font-mono font-bold text-blue-700">0975.090.666</span></div>
        <div class="font-mono text-slate-400">Kiểm định: ${comp.lastInspected}</div>
      </div>
    </div>
  `;
}

function printHtmlContent(title, htmlContent) {
  const printWindow = window.open('', '_blank', 'width=950,height=750');
  if (!printWindow) {
    Swal.fire('Lỗi', 'Trình duyệt chặn mở cửa sổ in (popup). Vui lòng cho phép popup để xem bản in tem.', 'warning');
    return;
  }
  printWindow.document.write(`
    <!DOCTYPE html>
    <html lang="vi">
    <head>
      <meta charset="UTF-8">
      <title>${title}</title>
      ${'<scr' + 'ipt src="https://cdn.tailwindcss.com"></scr' + 'ipt>'}
      <link rel="stylesheet" href="https://cdnjs.cloudflare.com/ajax/libs/font-awesome/6.4.0/css/all.min.css">
      <style>
        @page { size: A4; margin: 10mm; }
        @media print {
          body { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
          .no-print { display: none !important; }
          .page-break { page-break-after: always; }
        }
        body { font-family: 'Segoe UI', Arial, sans-serif; background-color: #f8fafc; color: #1e293b; margin: 0; padding: 20px; }
        .tag-card { border: 2px solid #0f172a; border-radius: 8px; background: white; break-inside: avoid; }
      </style>
    </head>
    <body>
      <div class="no-print mb-6 p-4 bg-blue-50 border border-blue-200 rounded-xl flex items-center justify-between shadow-sm">
        <div>
          <h2 class="font-bold text-blue-900 text-base flex items-center"><i class="fa-solid fa-print mr-2"></i>Bản In Tem Quản Lý Thiết Bị CNTT - TNUS</h2>
          <p class="text-xs text-blue-700 mt-0.5">Đã tối ưu hóa định dạng chuẩn tem kiểm kê tài sản (Khổ A4 / Decal tem 70x50mm)</p>
        </div>
        <button onclick="window.print()" class="px-5 py-2.5 bg-blue-600 hover:bg-blue-700 text-white font-bold rounded-lg shadow transition flex items-center space-x-2 text-sm">
          <i class="fa-solid fa-print"></i>
          <span>Bấm Để In Ngay</span>
        </button>
      </div>
      <div class="print-content">
        ${htmlContent}
      </div>
    </body>
    </html>
  `);
  printWindow.document.close();
  printWindow.focus();
}

window.showPrintAssetTagModal = function(computerId) {
  if (typeof window.checkPermission === 'function' && !window.checkPermission('print_asset_tag', 'In tem kiểm kê tài sản QR Code')) return;
  const comp = window.appState.computers.find(c => c.id === computerId);
  if (!comp) return;

  const tagHtml = generateSingleAssetTagHtml(comp);

  Swal.fire({
    title: `
      <div class="flex items-center space-x-2 text-left">
        <div class="w-8 h-8 rounded-lg bg-purple-100 text-purple-600 flex items-center justify-center text-base">
          <i class="fa-solid fa-qrcode"></i>
        </div>
        <div>
          <div class="text-base font-bold text-slate-900">Tem Quản Lý Tài Sản ${comp.id}</div>
          <div class="text-xs text-slate-500 font-normal">Mã QR quét thông tin định danh & vị trí phòng máy TNUS</div>
        </div>
      </div>
    `,
    html: `
      <div class="pt-2">
        ${tagHtml}
      </div>
    `,
    width: '600px',
    showCancelButton: true,
    confirmButtonText: '<i class="fa-solid fa-print mr-1.5"></i>In Tem Này',
    cancelButtonText: 'Đóng',
    confirmButtonColor: '#7c3aed'
  }).then(res => {
    if (res.isConfirmed) {
      printHtmlContent(`Tem Tài Sản CNTT - ${comp.id}`, `<div class="max-w-md mx-auto">${tagHtml}</div>`);
    }
  });
};

window.showPrintAllAssetTagsModal = function(onlySelected = false) {
  let targetComps = [];
  if (onlySelected && compFilter.selectedIds.size > 0) {
    targetComps = window.appState.computers.filter(c => compFilter.selectedIds.has(c.id));
  } else {
    targetComps = getFilteredComputers();
  }

  if (targetComps.length === 0) {
    Swal.fire('Thông báo', 'Không có máy tính nào phù hợp để in tem.', 'info');
    return;
  }

  const tagsGridHtml = `
    <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
      ${targetComps.map(c => generateSingleAssetTagHtml(c)).join('')}
    </div>
  `;

  printHtmlContent(`Danh Sách ${targetComps.length} Tem Tài Sản CNTT - TNUS`, tagsGridHtml);
};

// 4. NHẬP DỮ LIỆU EXCEL / CSV (BULK ASSET IMPORT)
function handleExcelImport(event) {
  const file = event.target.files[0];
  if (!file) return;

  if (typeof XLSX === 'undefined') {
    Swal.fire('Lỗi', 'Thư viện SheetJS XLSX chưa được tải.', 'error');
    return;
  }

  const reader = new FileReader();
  reader.onload = function(e) {
    try {
      const data = new Uint8Array(e.target.result);
      const workbook = XLSX.read(data, { type: 'array' });
      const firstSheetName = workbook.SheetNames[0];
      const worksheet = workbook.Sheets[firstSheetName];
      const rows = XLSX.utils.sheet_to_json(worksheet);

      if (!rows || rows.length === 0) {
        Swal.fire('Thông báo', 'Tệp Excel không có dữ liệu máy tính.', 'warning');
        return;
      }

      let addedCount = 0;
      let updatedCount = 0;

      rows.forEach((row, idx) => {
        const id = (row['Mã thiết bị'] || row['Mã máy'] || row['id'] || row['ID'] || `COMP-${Date.now()}-${idx}`).toString().trim().toUpperCase();
        const labId = (row['Phòng máy'] || row['labId'] || row['Phòng'] || 'PM1').toString().trim().toUpperCase();
        const brand = (row['Hãng máy'] || row['Thương hiệu'] || row['brand'] || 'Đồng bộ FPT').toString().trim();
        const model = (row['Loại máy'] || row['Model'] || row['model'] || 'Standard Edition').toString().trim();
        const cpu = (row['CPU'] || row['cpu'] || 'Intel Core i5').toString().trim();
        const ram = (row['RAM'] || row['ram'] || '16 GB').toString().trim();
        const storage = (row['Ổ cứng'] || row['storage'] || 'SSD 256GB').toString().trim();
        const monitor = (row['Màn hình'] || row['monitor'] || 'LED FHD 22"').toString().trim();
        const ip = (row['Địa chỉ IP'] || row['IP'] || row['ipAddress'] || `192.168.1.${100 + idx}`).toString().trim();
        const mac = (row['Địa chỉ MAC'] || row['MAC'] || row['macAddress'] || '00:1B:44:11:3A:B7').toString().trim();
        const statusRaw = (row['Tình trạng'] || row['Trạng thái'] || row['status'] || 'good').toString().trim().toLowerCase();
        
        let status = 'good';
        if (statusRaw.includes('dùng') || statusRaw.includes('in_use')) status = 'in_use';
        else if (statusRaw.includes('tra') || statusRaw.includes('warning') || statusRaw.includes('cảnh báo')) status = 'warning';
        else if (statusRaw.includes('hỏng') || statusRaw.includes('broken') || statusRaw.includes('lỗi')) status = 'broken';
        else if (statusRaw.includes('ngừng') || statusRaw.includes('inactive')) status = 'inactive';

        const existing = window.appState.computers.find(c => c.id === id);
        if (existing) {
          existing.labId = labId;
          existing.brand = brand;
          existing.model = model;
          existing.cpu = cpu;
          existing.ram = ram;
          existing.storage = storage;
          existing.monitor = monitor;
          existing.ipAddress = ip;
          existing.macAddress = mac;
          existing.status = status;
          existing.lastInspected = new Date().toISOString().split('T')[0];
          updatedCount++;
        } else {
          window.appState.computers.push({
            id,
            labId,
            name: `Máy tính ${id}`,
            brand,
            model,
            serialNumber: `SN-${id}`,
            ipAddress: ip,
            macAddress: mac,
            status,
            powerState: 'on',
            cpu,
            ram,
            storage,
            monitor,
            gpu: 'Intel Integrated Graphics',
            os: 'Windows 11 Pro 64-bit',
            license: 'OEM Kỹ thuật số TNUS',
            keyboardMouse: 'Combo USB Phím Chuột',
            position: { row: Math.floor(idx / 6) + 1, col: (idx % 6) + 1 },
            installDate: new Date().toISOString().split('T')[0],
            lastInspected: new Date().toISOString().split('T')[0],
            notes: 'Nhập khẩu từ Excel',
            history: [{
              date: new Date().toISOString().split('T')[0],
              action: 'Nhập khẩu dữ liệu thiết bị từ Excel',
              technician: window.appState.currentUser.name,
              note: 'Tạo mới từ tệp bảng tính'
            }]
          });
          addedCount++;
        }
      });

      window.saveStateToLocalStorage();
      renderComputerTable();
      window.updateDashboardKPIs();
      if (window.labSimulation) window.labSimulation.render();

      Swal.fire({
        icon: 'success',
        title: 'Nhập dữ liệu thành công!',
        html: `
          <div class="text-left text-xs space-y-1.5 pt-1">
            <p>Đã xử lý xong tệp <strong>${file.name}</strong>:</p>
            <p class="text-emerald-600 font-bold"><i class="fa-solid fa-plus-circle mr-1"></i>Thêm mới: ${addedCount} thiết bị</p>
            <p class="text-blue-600 font-bold"><i class="fa-solid fa-arrows-rotate mr-1"></i>Cập nhật thông số: ${updatedCount} thiết bị</p>
            <p class="text-slate-500 pt-2 border-t mt-2">Tổng số thiết bị trong hệ thống: <strong>${window.appState.computers.length} máy</strong></p>
          </div>
        `
      });
    } catch (err) {
      console.error('Lỗi khi đọc file Excel:', err);
      Swal.fire('Lỗi định dạng', 'Không thể đọc dữ liệu từ tệp này. Vui lòng kiểm tra lại cấu trúc bảng.', 'error');
    } finally {
      event.target.value = '';
    }
  };
  reader.readAsArrayBuffer(file);
}

// 5. THÊM MỚI THIẾT BỊ VÀO PHÒNG MÁY
function showAddComputerModal() {
  if (typeof window.checkPermission === 'function' && !window.checkPermission('edit_device', 'Thêm máy tính mới vào phòng')) return;
  Swal.fire({
    title: `
      <div class="flex items-center space-x-2 text-left">
        <div class="w-8 h-8 rounded-lg bg-blue-100 text-blue-600 flex items-center justify-center text-base">
          <i class="fa-solid fa-plus"></i>
        </div>
        <div>
          <div class="text-base font-bold text-slate-900">Thêm Máy Tính Mới</div>
          <div class="text-xs text-slate-500 font-normal">Đăng ký thiết bị mới vào hệ thống quản lý phòng máy TNUS</div>
        </div>
      </div>
    `,
    html: `
      <div class="text-left space-y-3 text-xs max-h-[70vh] overflow-y-auto pr-1 pt-1">
        <div class="grid grid-cols-2 gap-3">
          <div>
            <label class="block font-semibold mb-1 text-slate-700">Phòng máy *</label>
            <select id="new-comp-lab" class="w-full p-2 bg-white border border-slate-300 rounded font-semibold text-blue-700">
              <option value="PM1">PM 1 (A1-503)</option>
              <option value="PM2">PM2 (A1-504)</option>
              <option value="PM3">PM3 (A1-505)</option>
              <option value="PM4">PM4 (A1-506)</option>
            </select>
          </div>
          <div>
            <label class="block font-semibold mb-1 text-slate-700">Mã máy *</label>
            <input type="text" id="new-comp-id" placeholder="VD: PM1-31" class="w-full p-2 bg-white border border-slate-300 rounded font-mono uppercase font-bold text-blue-700">
          </div>
        </div>
        <div class="grid grid-cols-2 gap-3">
          <div>
            <label class="block font-semibold mb-1 text-slate-700">Hãng / Dòng máy</label>
            <input type="text" id="new-comp-brand" value="FPT Elead" class="w-full p-2 bg-white border border-slate-300 rounded">
          </div>
          <div>
            <label class="block font-semibold mb-1 text-slate-700">Địa chỉ IP tĩnh</label>
            <input type="text" id="new-comp-ip" value="192.168.1.199" class="w-full p-2 bg-white border border-slate-300 rounded font-mono font-bold text-blue-700">
          </div>
        </div>
        <div>
          <label class="block font-semibold mb-1 text-slate-700">Cấu hình CPU</label>
          <input type="text" id="new-comp-cpu" value="Intel Core i5-14400 2.50GHz" class="w-full p-2 bg-white border border-slate-300 rounded font-mono">
        </div>
        <div class="grid grid-cols-2 gap-3">
          <div>
            <label class="block font-semibold mb-1 text-slate-700">Bộ nhớ RAM</label>
            <input type="text" id="new-comp-ram" value="16 GB" class="w-full p-2 bg-white border border-slate-300 rounded">
          </div>
          <div>
            <label class="block font-semibold mb-1 text-slate-700">Ổ cứng</label>
            <input type="text" id="new-comp-storage" value="SSD 256GB NVMe" class="w-full p-2 bg-white border border-slate-300 rounded">
          </div>
        </div>
        <div class="grid grid-cols-2 gap-3">
          <div>
            <label class="block font-semibold mb-1 text-slate-700">Vị trí Hàng (Row)</label>
            <input type="number" min="1" max="10" id="new-comp-row" value="1" class="w-full p-2 bg-white border border-slate-300 rounded">
          </div>
          <div>
            <label class="block font-semibold mb-1 text-slate-700">Vị trí Cột (Col)</label>
            <input type="number" min="1" max="10" id="new-comp-col" value="1" class="w-full p-2 bg-white border border-slate-300 rounded">
          </div>
        </div>
      </div>
    `,
    showCancelButton: true,
    confirmButtonText: 'Thêm máy ngay',
    cancelButtonText: 'Đóng',
    confirmButtonColor: '#2563eb',
    preConfirm: () => {
      const id = document.getElementById('new-comp-id').value.trim().toUpperCase();
      const labId = document.getElementById('new-comp-lab').value;
      const brand = document.getElementById('new-comp-brand').value.trim();
      const ip = document.getElementById('new-comp-ip').value.trim();
      const cpu = document.getElementById('new-comp-cpu').value.trim();
      const ram = document.getElementById('new-comp-ram').value.trim();
      const storage = document.getElementById('new-comp-storage').value.trim();
      const row = parseInt(document.getElementById('new-comp-row').value, 10) || 1;
      const col = parseInt(document.getElementById('new-comp-col').value, 10) || 1;

      if (!id) {
        Swal.showValidationMessage('Vui lòng nhập mã máy!');
        return false;
      }
      if (window.appState.computers.some(c => c.id === id)) {
        Swal.showValidationMessage('Mã máy này đã tồn tại trong hệ thống!');
        return false;
      }

      return {
        id,
        labId,
        name: `Máy tính ${id}`,
        brand,
        model: 'Standard Edition',
        serialNumber: `SN-${Date.now()}`,
        ipAddress: ip,
        macAddress: '00:1B:44:11:3A:B7',
        status: 'good',
        powerState: 'on',
        cpu,
        ram,
        storage,
        monitor: 'FPT 21.5" LED FHD',
        gpu: 'Intel UHD Graphics',
        os: 'Windows 11 Pro 64-bit',
        license: 'OEM TNUS Kỹ thuật số',
        keyboardMouse: 'Logitech Combo',
        position: { row, col },
        installDate: new Date().toISOString().split('T')[0],
        lastInspected: new Date().toISOString().split('T')[0],
        notes: 'Máy mới thêm',
        history: [{
          date: new Date().toISOString().split('T')[0],
          action: 'Nhập máy mới vào phòng',
          technician: window.appState.currentUser.name,
          note: 'Thiết bị hoạt động tốt'
        }]
      };
    }
  }).then(res => {
    if (res.isConfirmed && res.value) {
      window.appState.computers.push(res.value);
      window.saveStateToLocalStorage();
      renderComputerTable();
      window.updateDashboardKPIs();
      if (window.labSimulation) window.labSimulation.render();
      Swal.fire('Thành công', `Đã thêm máy ${res.value.id} vào hệ thống.`, 'success');
    }
  });
}

// 6. XÓA MÁY TÍNH
window.deleteComputer = function(compId) {
  const curUser = window.appState?.currentUser;
  const curRole = curUser ? (window.normalizeRole ? window.normalizeRole(curUser.role) : curUser.role) : 'student';
  if (curRole !== 'admin' && curRole !== 'lab_manager') {
    Swal.fire({
      icon: 'error',
      title: 'Truy cập bị từ chối',
      html: 'Chỉ <strong>Quản trị viên (Admin)</strong> và <strong>Quản lý phòng máy</strong> mới có thẩm quyền xóa bỏ tài sản thiết bị máy tính khỏi danh mục.'
    });
    return;
  }
  if (typeof window.checkPermission === 'function' && !window.checkPermission('delete_device', 'Xóa máy tính khỏi danh mục hệ thống')) return;
  Swal.fire({
    title: 'Xác nhận xóa?',
    text: `Bạn có chắc muốn xóa thiết bị ${compId} khỏi hệ thống?`,
    icon: 'warning',
    showCancelButton: true,
    confirmButtonText: 'Đồng ý xóa',
    cancelButtonText: 'Hủy',
    confirmButtonColor: '#e11d48'
  }).then(res => {
    if (res.isConfirmed) {
      window.appState.computers = window.appState.computers.filter(c => c.id !== compId);
      compFilter.selectedIds.delete(compId);
      window.saveStateToLocalStorage();
      renderComputerTable();
      window.updateDashboardKPIs();
      if (window.labSimulation) window.labSimulation.render();
      Swal.fire('Đã xóa', `Đã xóa thiết bị ${compId}.`, 'success');
    }
  });
};

// 7. BÁO CÁO SỰ CỐ TỪ DANH MỤC THIẾT BỊ
window.reportIncidentForComputer = function(computerId) {
  if (window.maintenanceManager && typeof window.maintenanceManager.showCreateIncidentModal === 'function') {
    window.maintenanceManager.showCreateIncidentModal(computerId);
  } else if (typeof window.reportIncidentFromModal === 'function') {
    window.reportIncidentFromModal(computerId);
  } else {
    Swal.fire('Thông báo', `Báo cáo sự cố cho máy ${computerId}`, 'info');
  }
};

// 8. XUẤT EXCEL DANH MỤC MÁY TÍNH (PRESERVING FULL DETAILS & SPECS)
function exportComputersToExcel() {
  const curUser = window.appState?.currentUser;
  const curRole = curUser ? (window.normalizeRole ? window.normalizeRole(curUser.role) : curUser.role) : 'student';
  if (curRole !== 'admin' && curRole !== 'lab_manager') {
    if (typeof Swal !== 'undefined') {
      Swal.fire({
        icon: 'error',
        title: 'Truy cập bị từ chối',
        html: 'Chỉ <strong>Quản trị viên</strong> và <strong>Quản lý phòng máy</strong> mới có thẩm quyền xuất dữ liệu kiểm kê thiết bị máy tính.'
      });
    }
    return;
  }
  if (typeof XLSX === 'undefined') {
    Swal.fire('Lỗi', 'Thư viện xuất Excel chưa tải xong. Vui lòng thử lại sau giây lát.', 'error');
    return;
  }

  const exportList = getFilteredComputers();
  const exportData = exportList.map((c, idx) => ({
    'STT': idx + 1,
    'Mã thiết bị': c.id,
    'Phòng máy': c.labId,
    'Tên máy': c.name || `Máy tính ${c.id}`,
    'Hãng máy': c.brand,
    'Loại máy': c.model,
    'Số Serial': c.serialNumber || ('SN-' + c.id),
    'Vị trí': `Hàng ${c.position?.row || 1}, Cột ${c.position?.col || 1}`,
    'CPU': c.cpu,
    'RAM': c.ram,
    'Ổ cứng': c.storage,
    'Màn hình': c.monitor,
    'Card đồ họa': c.gpu || 'Intel Integrated',
    'Hệ điều hành': c.os,
    'Bản quyền': c.license || 'OEM TNUS',
    'Địa chỉ IP': c.ipAddress,
    'Địa chỉ MAC': c.macAddress,
    'Nguồn điện': c.powerState === 'on' ? 'Đang bật' : 'Đang tắt',
    'Tình trạng': STATUS_CONFIG[c.status]?.label || c.status,
    'Ngày đưa vào SD': c.installDate || '2026-10-30',
    'Ngày kiểm tra gần nhất': c.lastInspected,
    'Cán bộ phụ trách': 'ThS. Trịnh Minh Phú (0975.090.666)',
    'Ghi chú': c.notes || ''
  }));

  const worksheet = XLSX.utils.json_to_sheet(exportData);
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, "DanhMuc_ThietBi_TNUS");

  const fileName = `TNUS_QuanLyThietBi_PhongMay_${new Date().toISOString().split('T')[0]}.xlsx`;
  XLSX.writeFile(workbook, fileName);

  Swal.fire({
    icon: 'success',
    title: 'Xuất file Excel thành công!',
    text: `Đã lưu tệp ${fileName} (${exportList.length} thiết bị)`,
    timer: 2000,
    showConfirmButton: false
  });
}

// Khởi tạo các Modal sao lưu / Phục hồi / Hướng dẫn
function initQuickModals() {
  // Nút khôi phục dữ liệu gốc
  const resetBtn = document.getElementById('btn-reset-data');
  if (resetBtn) {
    resetBtn.addEventListener('click', () => {
      if (typeof window.checkPermission === 'function' && !window.checkPermission('system_backup', 'Khôi phục dữ liệu gốc toàn bộ hệ thống')) return;
      Swal.fire({
        title: 'Khôi phục dữ liệu mặc định?',
        text: 'Toàn bộ dữ liệu 104 máy tính, lịch học và phiếu bảo trì sẽ được đặt lại trạng thái ban đầu.',
        icon: 'warning',
        showCancelButton: true,
        confirmButtonText: 'Khôi phục ngay',
        cancelButtonText: 'Hủy'
      }).then(res => {
        if (res.isConfirmed) {
          localStorage.removeItem(STORAGE_KEY);
          loadState();
          window.location.reload();
        }
      });
    });
  }

  // Nút Xuất JSON sao lưu
  const exportJsonBtn = document.getElementById('btn-export-json');
  if (exportJsonBtn) {
    exportJsonBtn.addEventListener('click', () => {
      if (typeof window.checkPermission === 'function' && !window.checkPermission('system_backup', 'Sao lưu cơ sở dữ liệu hệ thống (JSON)')) return;
      const dataStr = "data:text/json;charset=utf-8," + encodeURIComponent(JSON.stringify(window.appState, null, 2));
      const downloadAnchor = document.createElement('a');
      downloadAnchor.setAttribute("href", dataStr);
      downloadAnchor.setAttribute("download", `TNUS_Lab_Backup_${new Date().toISOString().split('T')[0]}.json`);
      document.body.appendChild(downloadAnchor);
      downloadAnchor.click();
      downloadAnchor.remove();
    });
  }
}

// Khai báo các hàm toàn cục phục vụ tương tác trực tiếp từ HTML
if (typeof exportComputersToExcel === 'function') window.exportComputersToExcel = exportComputersToExcel;
if (typeof showAddComputerModal === 'function') window.showAddComputerModal = showAddComputerModal;


// ============================================================================
// BỘ ĐỊNH TUYẾN URL THÔNG MINH CHO GOOGLE APPS SCRIPT & WEB (ROLE & TAB ROUTING)
// ============================================================================

// Lưu URL Web App người dùng nhập
window.saveCustomWebAppUrl = function(url, showToast = false) {
  if (!url) return;
  const cleanUrl = url.trim().split('?')[0].split('#')[0];
  localStorage.setItem('tnus_gas_web_app_url', cleanUrl);

  const inp = document.getElementById('input-custom-web-app-url');
  if (inp) inp.value = cleanUrl;

  if (showToast && typeof Swal !== 'undefined') {
    Swal.fire({
      icon: 'success',
      title: 'Đã lưu URL Web App!',
      text: 'Các nút sao chép link bên dưới sẽ tự động tạo liên kết dựa trên URL này.',
      timer: 1800,
      showConfirmButton: false
    });
  }
};

// Thực thi sao chép liên kết vào clipboard
window.executeCopyLink = function(baseUrl, role, defaultTab, targetUser = null) {
  let userParamStr = '';
  let tokenStr = '';
  let effectiveUser = targetUser;

  if (!effectiveUser && role === 'teacher') {
    const teachers = (window.appState.users || []).filter(u => {
      const r = window.normalizeRole ? window.normalizeRole(u.role) : u.role;
      return r === 'teacher' && (u.status || 'active') === 'active';
    });
    if (teachers.length > 0) {
      effectiveUser = teachers[teachers.length - 1]; // Ưu tiên tài khoản giảng viên mới nhất
    }
  } else if (!effectiveUser && role === 'lab_manager') {
    const managers = (window.appState.users || []).filter(u => {
      const r = window.normalizeRole ? window.normalizeRole(u.role) : u.role;
      return r === 'lab_manager' && (u.status || 'active') === 'active';
    });
    if (managers.length > 0) {
      effectiveUser = managers[0];
    }
  }

  if (effectiveUser && role !== 'student' && role !== 'admin') {
    const cleanU = (effectiveUser.username || '').replace(/^@+/, '');
    userParamStr = `&user=${cleanU}`;
    if (typeof window.encodeUserPayload === 'function') {
      const tok = window.encodeUserPayload(effectiveUser);
      if (tok) tokenStr = `&u_data=${tok}`;
    }
  }

  const fullUrl = `${baseUrl}?role=${role}${defaultTab ? '&tab=' + defaultTab : ''}${userParamStr}${tokenStr}`;

  const showSuccessDialog = () => {
    if (typeof Swal !== 'undefined') {
      const userDesc = effectiveUser ? ` cho <strong>${effectiveUser.name}</strong> (@${(effectiveUser.username || '').replace(/^@+/, '')})` : '';
      Swal.fire({
        icon: 'success',
        title: `Đã sao chép link [${role.toUpperCase()}]!`,
        html: `
          <div class="text-left text-xs space-y-2">
            <p>Liên kết đăng nhập trực tiếp${userDesc}:</p>
            <div class="p-2.5 bg-slate-100 rounded-lg font-mono text-blue-700 break-all select-all text-[11px] border border-slate-200">${fullUrl}</div>
            <p class="text-slate-500 text-[10px]">Người nhận nhấp vào liên kết này hệ thống sẽ tự động đồng bộ tài khoản, hiển thị Giao diện Đăng Nhập và mở đúng phân hệ làm việc.</p>
          </div>
        `,
        timer: 6000,
        showConfirmButton: true,
        confirmButtonText: '<i class="fa-solid fa-right-to-bracket mr-1"></i>Thử Giao Diện Đăng Nhập',
        showCancelButton: true,
        cancelButtonText: 'Đóng',
        confirmButtonColor: '#2563eb'
      }).then(res => {
        if (res.isConfirmed) {
          if (typeof window.openRoleLoginModal === 'function') {
            window.openRoleLoginModal(role, defaultTab, effectiveUser ? effectiveUser.username : '');
          }
        }
      });
    }
  };

  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(fullUrl).then(showSuccessDialog).catch(() => {
      prompt('Sao chép liên kết dưới đây:', fullUrl);
    });
  } else {
    prompt('Sao chép liên kết dưới đây:', fullUrl);
  }
};

// Sao chép liên kết truy cập nhanh cho từng vai trò
window.copyRoleAccessLink = function(role, defaultTab = 'dashboard') {
  // 1. Kiểm tra URL đã lưu hoặc nhập trong ô input
  const inputUrl = document.getElementById('input-custom-web-app-url')?.value?.trim();
  const savedUrl = localStorage.getItem('tnus_gas_web_app_url');
  
  let baseUrl = inputUrl || savedUrl;

  // 2. Nếu chưa có, kiểm tra window.location
  if (!baseUrl) {
    const origin = window.location.origin;
    const pathname = window.location.pathname;
    if (origin && origin !== 'null' && !origin.includes('googleusercontent.com') && window.location.protocol !== 'file:') {
      baseUrl = `${origin}${pathname}`;
    }
  }

  // 3. Nếu vẫn không có (đang chạy trong iframe googleusercontent lần đầu tiên)
  if (!baseUrl || baseUrl.includes('googleusercontent.com')) {
    Swal.fire({
      icon: 'info',
      title: 'Dán URL Web App của bạn',
      html: `
        <div class="text-left text-xs space-y-2.5">
          <p class="text-slate-700">Vì ứng dụng đang chạy trong khung bảo mật của Google, bạn vui lòng dán đường link Web App chính thức của bạn (dạng <code>https://script.google.com/macros/s/.../exec</code>) để hệ thống tự động tạo link chia sẻ chuẩn xác:</p>
          <input type="text" id="swal-input-gas-url" placeholder="https://script.google.com/macros/s/AKfycb.../exec" class="w-full p-2 border border-slate-300 rounded font-mono text-xs focus:ring-1 focus:ring-blue-500 focus:outline-none bg-slate-50">
          <p class="text-slate-400 text-[10px]">Hệ thống sẽ lưu lại đường link này cho các lần sao chép tiếp theo.</p>
        </div>
      `,
      showCancelButton: true,
      confirmButtonText: 'Lưu & Sao chép',
      cancelButtonText: 'Hủy',
      confirmButtonColor: '#2563eb',
      preConfirm: () => {
        const val = document.getElementById('swal-input-gas-url').value.trim();
        if (!val || !val.startsWith('http')) {
          Swal.showValidationMessage('Vui lòng dán đường link URL hợp lệ (bắt đầu bằng https://)');
          return false;
        }
        return val;
      }
    }).then(res => {
      if (res.isConfirmed && res.value) {
        baseUrl = res.value.split('?')[0].split('#')[0];
        window.saveCustomWebAppUrl(baseUrl, false);
        window.executeCopyLink(baseUrl, role, defaultTab);
      }
    });
    return;
  }

  baseUrl = baseUrl.split('?')[0].split('#')[0];

  // Nếu là Giảng viên và có nhiều hơn 1 tài khoản giảng viên, cho Admin chọn tài khoản cần sao chép
  if (role === 'teacher') {
    const teachers = (window.appState.users || []).filter(u => {
      const r = window.normalizeRole ? window.normalizeRole(u.role) : u.role;
      return r === 'teacher' && (u.status || 'active') === 'active';
    });

    if (teachers.length > 1) {
      const optionsHtml = teachers.map((t, idx) => `
        <label class="flex items-center gap-2.5 p-2.5 rounded-lg border border-slate-200 hover:bg-emerald-50/60 cursor-pointer text-left transition ${idx === teachers.length - 1 ? 'bg-emerald-50/40 border-emerald-300' : ''}">
          <input type="radio" name="swal-select-teacher" value="${t.id}" ${idx === teachers.length - 1 ? 'checked' : ''} class="text-emerald-600 focus:ring-emerald-500">
          <div class="flex-1 min-w-0">
            <div class="text-xs font-bold text-slate-800 flex items-center gap-1.5">
              <span>${t.name}</span>
              <span class="font-mono text-emerald-700 text-[11px]">(@${(t.username || '').replace(/^@+/, '')})</span>
              ${idx === teachers.length - 1 ? '<span class="text-[9px] bg-emerald-100 text-emerald-800 px-1 rounded font-bold">Mới tạo</span>' : ''}
            </div>
            <div class="text-[10px] text-slate-500 truncate">${t.department || 'Khoa Toán - Tin, TNUS'}</div>
          </div>
        </label>
      `).join('');

      Swal.fire({
        title: 'Sao Chép Link Đăng Nhập Giảng Viên',
        html: `
          <div class="text-left text-xs space-y-2 mt-1">
            <p class="text-slate-600">Hệ thống có ${teachers.length} tài khoản Giảng viên. Chọn tài khoản cần bàn giao liên kết đăng nhập:</p>
            <div class="space-y-1.5 max-h-56 overflow-y-auto pt-1 font-sans">
              ${optionsHtml}
            </div>
          </div>
        `,
        showCancelButton: true,
        confirmButtonText: '<i class="fa-regular fa-copy mr-1.5"></i>Sao chép Link',
        cancelButtonText: 'Đóng',
        confirmButtonColor: '#059669',
        cancelButtonColor: '#64748b',
        preConfirm: () => {
          const selected = document.querySelector('input[name="swal-select-teacher"]:checked')?.value;
          return selected || teachers[teachers.length - 1].id;
        }
      }).then(res => {
        if (res.isConfirmed && res.value) {
          const chosen = teachers.find(t => t.id === res.value) || teachers[teachers.length - 1];
          window.executeCopyLink(baseUrl, role, defaultTab, chosen);
        }
      });
      return;
    }
  }

  window.executeCopyLink(baseUrl, role, defaultTab);
};

// Áp dụng các tham số URL vào hệ thống (Chuyển vai trò, mở tab, chọn phòng)
function applyUrlParameters(params) {
  if (!params) return;

  // 0. ĐỒNG BỘ TÀI KHOẢN TỪ TOKEN / U_DATA TRUYỀN QUA LIÊN KẾT (NẾU CÓ)
  let syncedUser = null;
  const rawToken = params.u_data || params.token;
  if (rawToken && typeof window.decodeUserPayload === 'function') {
    syncedUser = window.decodeUserPayload(rawToken);
    if (syncedUser && syncedUser.username) {
      if (!Array.isArray(window.appState.users)) window.appState.users = [];
      const cleanSyncU = syncedUser.username.toLowerCase().replace(/^@+/, '');
      const existingIdx = window.appState.users.findIndex(u => 
        (u.username && u.username.toLowerCase().replace(/^@+/, '') === cleanSyncU) ||
        (u.id && u.id === syncedUser.id)
      );
      if (existingIdx >= 0) {
        window.appState.users[existingIdx] = { ...window.appState.users[existingIdx], ...syncedUser };
      } else {
        window.appState.users.push(syncedUser);
      }
      if (typeof window.saveStateToLocalStorage === 'function') {
        window.saveStateToLocalStorage();
      }
      if (typeof window.renderUserAccountsTable === 'function') {
        window.renderUserAccountsTable();
      }
      if (typeof window.updateUserKPIs === 'function') {
        window.updateUserKPIs();
      }
      if (typeof window.updateRoleAccessCards === 'function') {
        window.updateRoleAccessCards();
      }
      console.log('[Auth Link Sync] Đã đồng bộ tài khoản từ liên kết:', syncedUser.name, syncedUser.username);
    }
  }

  const roleParam = params.role;
  const userParam = params.user || (syncedUser ? syncedUser.username : null);
  const tabParam = params.tab;
  const labParam = params.lab;

  console.log('[RBAC Router] Áp dụng tham số URL:', params);

  // 1. Khi có tham số ?role= hoặc ?user=:
  // TUYỆT ĐỐI KHÔNG mở tab phân hệ trước khi đăng nhập thành công.
  // Giao diện vai trò CHỈ HOẠT ĐỘNG KHI ĐĂNG NHẬP THÀNH CÔNG!
  if (roleParam || userParam) {
    const targetAccount = roleParam || userParam;
    const curUser = window.appState.currentUser;
    const curRole = window.normalizeRole ? window.normalizeRole(curUser?.role) : curUser?.role;
    const targetNormRole = window.normalizeRole ? window.normalizeRole(targetAccount) : targetAccount;
    const specificUser = (userParam && userParam !== targetNormRole) ? userParam : (params.username || (syncedUser ? syncedUser.username : ''));

    // Nếu tham số là Sinh viên / Khách tra cứu: Vào thẳng ngay lập tức, không bắt đăng nhập
    if (targetNormRole === 'student') {
      if (typeof window.returnToGuestView === 'function') {
        window.returnToGuestView(false);
      }
      if (tabParam) {
        const tabLink = document.querySelector(`.nav-tab-link[data-tab="${tabParam.toLowerCase()}"]`);
        if (tabLink) setTimeout(() => tabLink.click(), 80);
      }
      return;
    }

    // Nếu người dùng chưa ở phiên vai trò này hoặc chưa đúng tài khoản cụ thể, bật hộp thoại đăng nhập bắt buộc
    const isDifferentUser = specificUser && curUser && curUser.username && (curUser.username.toLowerCase().replace(/^@+/, '') !== specificUser.toLowerCase().replace(/^@+/, ''));
    if (curRole !== targetNormRole || isDifferentUser) {
      // Đảm bảo không hiển thị phân hệ quản lý thiết bị/tài khoản ở background trước khi xác thực
      if (window.appState.currentTab === 'computers' || window.appState.currentTab === 'users') {
        const safeLink = document.querySelector('.nav-tab-link[data-tab="dashboard"]');
        if (safeLink) safeLink.click();
      }
      setTimeout(() => {
        if (typeof window.openRoleLoginModal === 'function') {
          const defaultRoleTab = (targetNormRole === 'lab_manager' ? 'computers' : (targetNormRole === 'teacher' ? 'schedule' : 'simulation'));
          window.openRoleLoginModal(targetNormRole, tabParam || defaultRoleTab, specificUser);
        }
      }, 300);
    } else {
      // Nếu đã đăng nhập đúng vai trò này rồi thì cho phép chuyển tab
      if (tabParam) {
        const tabLink = document.querySelector(`.nav-tab-link[data-tab="${tabParam.toLowerCase()}"]`);
        if (tabLink) setTimeout(() => tabLink.click(), 80);
      }
    }
  } else {
    // 2. Chỉ chuyển tab theo ?tab= khi KHÔNG có yêu cầu đăng nhập vai trò
    if (tabParam) {
      const tabLink = document.querySelector(`.nav-tab-link[data-tab="${tabParam.toLowerCase()}"]`);
      if (tabLink) {
        setTimeout(() => tabLink.click(), 80);
      }
    }
  }

  // 3. Tự động mở phòng máy cụ thể theo tham số ?lab= (PM1, PM2, PM3, PM4)
  if (labParam && window.labSimulation && ['PM1', 'PM2', 'PM3', 'PM4'].includes(labParam.toUpperCase())) {
    setTimeout(() => {
      if (window.labSimulation && typeof window.labSimulation.switchLab === 'function') {
        window.labSimulation.switchLab(labParam.toUpperCase());
      }
    }, 180);
  }

  // 4. Tự động định vị máy tính cụ thể theo tham số ?comp= (VD: ?comp=PM1-08)
  const compParam = params.comp || params.computer;
  if (compParam) {
    setTimeout(() => {
      if (typeof window.locateComputerOn2D === 'function') {
        window.locateComputerOn2D(compParam);
      }
    }, 250);
  }
}

// Khởi tạo bộ đọc tham số URL (Hỗ trợ cả Google Apps Script, Localhost, GitHub Pages & Hash)
function initUrlParamsHandler() {
  // A. Thử đọc từ google.script.url.getLocation (Chuẩn chính thức của Google Apps Script trong iframe)
  if (typeof google !== 'undefined' && google.script && google.script.url) {
    try {
      google.script.url.getLocation(function(location) {
        if (location) {
          if (location.href) {
            const cleanUrl = location.href.split('?')[0].split('#')[0];
            if (cleanUrl.includes('script.google.com')) {
              localStorage.setItem('tnus_gas_web_app_url', cleanUrl);
              const inputUrl = document.getElementById('input-custom-web-app-url');
              if (inputUrl && !inputUrl.value) inputUrl.value = cleanUrl;
            }
          }
          if (location.parameter && Object.keys(location.parameter).length > 0) {
            applyUrlParameters(location.parameter);
          }
        }
      });
    } catch (e) {
      console.warn('Lỗi gọi google.script.url.getLocation:', e);
    }
  }

  // B. Thử đọc từ window.location.search (cho Localhost / GitHub Pages / Vercel / Netlify)
  try {
    const urlParams = new URLSearchParams(window.location.search);
    const paramsObj = {};
    for (const [k, v] of urlParams.entries()) {
      paramsObj[k] = v;
    }
    if (Object.keys(paramsObj).length > 0) {
      applyUrlParameters(paramsObj);
    }
  } catch (e) {}

  // C. Thử đọc từ window.GAS_QUERY_PARAMS (nếu template Google Apps Script inject sẵn)
  if (window.GAS_QUERY_PARAMS && Object.keys(window.GAS_QUERY_PARAMS).length > 0) {
    applyUrlParameters(window.GAS_QUERY_PARAMS);
  }

  // D. Thử đọc từ Hash (e.g. #role=teacher hoặc #tab=schedule)
  try {
    if (window.location.hash && window.location.hash.includes('=')) {
      const hashStr = window.location.hash.replace('#', '');
      const hashParams = new URLSearchParams(hashStr);
      const hashObj = {};
      for (const [k, v] of hashParams.entries()) {
        hashObj[k] = v;
      }
      applyUrlParameters(hashObj);
    }
  } catch (e) {}

  // Nạp lại URL đã lưu trước đó vào ô nhập, hoặc tự động phát hiện URL hiện hành (GitHub Pages / Web)
  const savedUrl = localStorage.getItem('tnus_gas_web_app_url');
  const inputUrl = document.getElementById('input-custom-web-app-url');
  if (inputUrl) {
    if (savedUrl) {
      inputUrl.value = savedUrl;
    } else if (typeof window !== 'undefined' && window.location && window.location.protocol && window.location.protocol.startsWith('http')) {
      const liveUrl = window.location.origin + window.location.pathname;
      inputUrl.value = liveUrl;
      localStorage.setItem('tnus_gas_web_app_url', liveUrl);
    } else {
      inputUrl.value = 'https://phutnvn.github.io/tnus-computer-lab/';
    }
  }
}


// ============================================================================
// HỆ THỐNG ĐỒNG BỘ THỜI GIAN THỰC & THI HÀNH PHÂN QUYỀN RBAC NÂNG CAO
// KHOA TOÁN - TIN • TRƯỜNG ĐẠI HỌC KHOA HỌC (TNUS)
// ============================================================================

// Tự động kiểm soát & cập nhật giao diện theo vai trò của người dùng hiện hành
window.applyRoleRestrictionsToUI = function() {
  const u = window.appState.currentUser || (window.appState.users && window.appState.users[0]);
  if (!u) return;

  const role = window.normalizeRole ? window.normalizeRole(u.role) : (u.role || 'student');
  const roleName = u.roleName || role;
  const isAdmin = (role === 'admin');
  const bannerContainer = document.getElementById('dynamic-role-alert-banner');

  // 0. BẢO MẬT & ĐIỀU KHIỂN HEADER THEO VAI TRÒ:
  const isTeacher = (role === 'teacher');
  const isStudent = (role === 'student');
  const isUsersTab = (window.appState && window.appState.currentTab === 'users');
  const roleContainer = document.getElementById('header-role-switcher-container');
  const headerSelect = document.getElementById('user-role-select');
  const staticBadge = document.getElementById('header-role-static-badge');
  const staticName = document.getElementById('header-role-static-name');
  const roleLabel = document.getElementById('header-role-label');

  if (roleContainer) {
    // BỎ HOÀN TOÀN hộp chọn / nhãn vai trò trên Header theo yêu cầu người dùng
    roleContainer.style.display = 'none';
    if (headerSelect) {
      headerSelect.style.display = 'none';
      headerSelect.setAttribute('disabled', 'true');
    }
    if (staticBadge) staticBadge.style.display = 'none';
    if (roleLabel) roleLabel.style.display = 'none';
  }

  // 0.1. ĐIỀU KHIỂN CÁC NÚT LỆNH TRÊN HEADER:
  // - BỎ HOÀN TOÀN nút "Chức năng 4 vai trò" trên Header: Đã tích hợp đầy đủ trong Phân hệ Quản trị & Ma trận phân quyền Tab 6
  // - Ẩn nút "Sao lưu" & "Reset mẫu" cho các tài khoản không phải Admin
  // - Ẩn nút "Đổi MK" trên Header cho Giảng viên, Quản lý phòng máy, Sinh viên (đã tích hợp trong Modal Hồ sơ cá nhân khi bấm vào avatar)
  // - Ẩn nút "Đăng xuất" trên Header cho Giảng viên, Quản lý phòng máy, Sinh viên theo yêu cầu tối giản
  const rolesComparisonBtn = document.getElementById('btn-header-roles-comparison');
  if (rolesComparisonBtn) {
    rolesComparisonBtn.style.display = 'none';
  }

  const backupControls = document.getElementById('header-backup-controls');
  const backupDivider = document.getElementById('header-backup-divider');
  if (backupControls) {
    backupControls.style.display = isAdmin ? '' : 'none';
  }
  if (backupDivider) {
    backupDivider.style.display = isAdmin ? '' : 'none';
  }

  const changePwdBtn = document.getElementById('btn-header-change-password');
  if (changePwdBtn) {
    changePwdBtn.style.display = isAdmin ? '' : 'none';
  }

  const headerLoginBtn = document.getElementById('btn-header-login');
  if (headerLoginBtn) {
    // BỎ hoàn toàn nút lệnh đăng nhập trên thanh header cho Sinh viên (và các vai trò đã đăng nhập)
    headerLoginBtn.style.display = 'none';
  }

  const userProfileBtn = document.getElementById('btn-user-profile-header');
  if (userProfileBtn) {
    // Ẩn badge profile cho sinh viên để giao diện tối giản; hiển thị cho Giảng viên / Cán bộ
    userProfileBtn.style.display = isStudent ? 'none' : '';
  }

  const headerLogoutBtn = document.getElementById('btn-header-logout');
  if (headerLogoutBtn) {
    if (!isAdmin) {
      // Giao diện tài khoản Giảng viên, Quản lý phòng máy và Sinh viên: ẨN nút Đăng xuất trên header theo yêu cầu tối giản
      headerLogoutBtn.style.display = 'none';
    } else {
      headerLogoutBtn.style.display = '';
      headerLogoutBtn.title = 'Đăng xuất khỏi phiên làm việc';
      headerLogoutBtn.innerHTML = '<i class="fa-solid fa-arrow-right-from-bracket text-xs"></i><span class="hidden sm:inline">Đăng xuất</span>';
      headerLogoutBtn.className = 'h-8 px-2.5 bg-rose-50/90 hover:bg-rose-600 hover:text-white text-rose-700 border border-rose-200/90 hover:border-rose-500 rounded-lg text-[11px] font-semibold transition shadow-2xs flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer';
    }
  }

  // 1. BANNER ĐÃ ĐƯỢC ẨN HOÀN TOÀN ĐỂ GIAO DIỆN TỐI GIẢN, THOÁNG ĐÃNG
  if (bannerContainer) {
    bannerContainer.innerHTML = '';
    bannerContainer.classList.add('hidden');
  }

  // 2. ĐIỀU HƯỚNG SIDEBAR THEO VAI TRÒ:
  // Với tài khoản Sinh viên: CHỈ HIỂN THỊ DUY NHẤT CHỨC NĂNG LỊCH THỰC HÀNH, TẤT CẢ CÁC CHỨC NĂNG KHÁC ẨN HOÀN TOÀN!
  const dashTabLink = document.querySelector('.nav-tab-link[data-tab="dashboard"]');
  const simTabLink = document.querySelector('.nav-tab-link[data-tab="simulation"]');
  const remoteTabLink = document.querySelector('.nav-tab-link[data-tab="remote"]');
  const computersTabLink = document.querySelector('.nav-tab-link[data-tab="computers"]');
  const scheduleTabLink = document.querySelector('.nav-tab-link[data-tab="schedule"]');
  const maintenanceTabLink = document.querySelector('.nav-tab-link[data-tab="maintenance"]');
  const reportsTabLink = document.querySelector('.nav-tab-link[data-tab="reports"]');
  const usersTabLink = document.querySelector('.nav-tab-link[data-tab="users"]');
  const sidebarSecMain = document.getElementById('sidebar-section-main');
  const sidebarSecOps = document.getElementById('sidebar-section-ops');
  const sidebarSecAdmin = document.getElementById('sidebar-section-admin');
  const adminSubLinks = document.querySelectorAll('.nav-admin-sublink');

  if (isStudent) {
    // Ẩn tất cả các tab khác đối với Sinh viên, CHỈ ĐỂ LẠI DUY NHẤT LỊCH THỰC HÀNH
    if (dashTabLink) dashTabLink.style.display = 'none';
    if (simTabLink) simTabLink.style.display = 'none';
    if (remoteTabLink) remoteTabLink.style.display = 'none';
    if (computersTabLink) computersTabLink.style.display = 'none';
    if (maintenanceTabLink) maintenanceTabLink.style.display = 'none';
    if (reportsTabLink) reportsTabLink.style.display = 'none';
    if (usersTabLink) usersTabLink.style.display = 'none';
    if (sidebarSecMain) sidebarSecMain.style.display = 'none';
    if (sidebarSecAdmin) sidebarSecAdmin.style.display = 'none';
    adminSubLinks.forEach(el => { el.style.display = 'none'; });
    if (sidebarSecOps) {
      sidebarSecOps.style.display = '';
      sidebarSecOps.textContent = 'CHỨC NĂNG SINH VIÊN';
    }
    if (scheduleTabLink) {
      scheduleTabLink.style.display = '';
      scheduleTabLink.classList.remove('opacity-40', 'pointer-events-none');
    }

    // Tự động chuyển thẳng sang phân hệ Lịch thực hành
    if (window.appState.currentTab !== 'schedule' && typeof window.switchTab === 'function') {
      window.switchTab('schedule');
    }
  } else {
    // Phục hồi lại đầy đủ sidebar cho Admin, Quản lý phòng máy, Giảng viên:
    if (dashTabLink) dashTabLink.style.display = '';
    if (simTabLink) simTabLink.style.display = '';
    if (scheduleTabLink) scheduleTabLink.style.display = '';
    if (sidebarSecMain) sidebarSecMain.style.display = '';
    if (sidebarSecOps) {
      sidebarSecOps.style.display = '';
      sidebarSecOps.textContent = 'VẬN HÀNH & BÁO CÁO';
    }

    if (computersTabLink) {
      if (isTeacher) {
        // Ẩn hoàn toàn Phân hệ Quản lý Thiết bị cho Giảng viên theo yêu cầu tối giản
        computersTabLink.style.display = 'none';
        computersTabLink.classList.add('opacity-40', 'pointer-events-none');
        computersTabLink.title = '[🔒 Bị khóa] Phân hệ Quản lý Thiết bị chỉ dành cho Cán bộ Quản lý và Quản trị viên';
      } else {
        computersTabLink.style.display = '';
        computersTabLink.classList.remove('opacity-40', 'pointer-events-none');
        computersTabLink.title = 'Quản lý Thiết bị (104 máy)';
      }
    }

    if (remoteTabLink) {
      if (isAdmin || isLabManager) {
        remoteTabLink.style.display = '';
        remoteTabLink.classList.remove('opacity-40', 'pointer-events-none');
        remoteTabLink.title = 'Điều khiển & Giám sát Máy tính Từ xa (LAN / Internet)';
      } else {
        remoteTabLink.style.display = 'none';
        remoteTabLink.classList.add('opacity-40', 'pointer-events-none');
      }
    }

    if (reportsTabLink) {
      reportsTabLink.style.display = isTeacher ? 'none' : '';
    }

    if (maintenanceTabLink) {
      maintenanceTabLink.style.display = '';
      maintenanceTabLink.classList.remove('opacity-40', 'pointer-events-none');
      maintenanceTabLink.title = 'Bảo trì & Sự cố';
    }

    if (usersTabLink) {
      if (isAdmin) {
        usersTabLink.style.display = '';
        usersTabLink.classList.remove('opacity-40', 'pointer-events-none');
        usersTabLink.title = 'Quản lý Tài khoản';
      } else {
        usersTabLink.style.display = 'none';
        usersTabLink.classList.add('opacity-40', 'pointer-events-none');
        usersTabLink.title = '[🔒 Bị khóa] Phân hệ Quản trị Người dùng & Phân quyền chỉ dành riêng cho Quản trị viên (Admin)';
      }
    }

    if (sidebarSecAdmin) sidebarSecAdmin.style.display = isAdmin ? '' : 'none';
    adminSubLinks.forEach(el => { el.style.display = isAdmin ? '' : 'none'; });
  }

  // 3. ĐÁNH DẤU CỘT VAI TRÒ HIỆN HÀNH TRÊN BẢNG 11 NGHIỆP VỤ & 4 THẺ CHI TIẾT
  const allRoles = ['admin', 'lab_manager', 'teacher', 'student'];
  allRoles.forEach(r => {
    const isCurrent = (r === role);
    const th = document.getElementById(`th-role-${r}`);
    if (th) {
      const tag = th.querySelector('.role-current-tag');
      if (tag) tag.classList.toggle('hidden', !isCurrent);
      if (isCurrent) {
        th.classList.add('ring-2', 'ring-blue-500', 'bg-blue-100', 'font-black');
      } else {
        th.classList.remove('ring-2', 'ring-blue-500', 'bg-blue-100', 'font-black');
      }
    }
    document.querySelectorAll(`td[data-col-role="${r}"]`).forEach(td => {
      if (isCurrent) {
        td.classList.add('bg-blue-50/80', 'font-black');
      } else {
        td.classList.remove('bg-blue-50/80', 'font-black');
      }
    });

    const card = document.getElementById(`role-detail-card-${r}`);
    if (card) {
      if (isCurrent) {
        card.classList.add('ring-2', 'ring-offset-2', 'ring-blue-500', 'shadow-md');
      } else {
        card.classList.remove('ring-2', 'ring-offset-2', 'ring-blue-500', 'shadow-md');
      }
    }
  });

  // 4. KHÓA / MỞ KHÓA VÀ GẮN CHỈ BÁO TRỰC QUAN TRÊN TẤT CẢ CÁC NÚT BẤM (RBAC ENFORCEMENT)
  const canControlPower = isAdmin || role === 'lab_manager';
  const canManageComputers = isAdmin || role === 'lab_manager';
  const canCreateSchedule = isAdmin || role === 'lab_manager' || role === 'teacher';
  const canBroadcast = isAdmin || role === 'lab_manager' || role === 'teacher';
  const canLockScreen = isAdmin || role === 'lab_manager' || role === 'teacher';
  const canFaultInject = isAdmin || role === 'lab_manager';
  const canCreateTicket = role !== 'student';
  const canResolveTicket = isAdmin || role === 'lab_manager';

  const applyBtnState = (btnEl, isAllowed, allowedMsg, deniedMsg) => {
    if (!btnEl) return;
    if (isAllowed) {
      btnEl.classList.remove('opacity-40', 'cursor-not-allowed', 'pointer-events-none');
      btnEl.title = allowedMsg;
    } else {
      btnEl.classList.add('opacity-40', 'cursor-not-allowed', 'pointer-events-none');
      btnEl.title = `[🔒 Bị khóa] ${deniedMsg}`;
    }
  };

  // Nút trong Tab 2 (Simulation):
  // Xử lý hiển thị rõ ràng các nút lệnh cho Sinh viên / Khách:
  const wolBtn = document.getElementById('btn-scenario-wol');
  const broadcastBtn = document.getElementById('btn-scenario-broadcast');
  const lockBtn = document.getElementById('btn-scenario-lock');
  const faultBtn = document.getElementById('btn-scenario-fault');
  const pingBtn = document.getElementById('btn-scenario-ping');
  const resetBtn = document.getElementById('btn-scenario-reset');
  const findAvailBtn = document.getElementById('btn-student-find-available');
  const reportFaultBtn = document.getElementById('btn-student-report-fault');
  const scenarioLabel = document.getElementById('sim-scenario-label');

  if (isStudent) {
    // Với tài khoản Sinh viên:
    // Ẩn hoàn toàn các nút thao tác nghiệp vụ của cán bộ (tránh nút mờ opacity-40 khó nhìn)
    if (wolBtn) wolBtn.classList.add('hidden');
    if (broadcastBtn) broadcastBtn.classList.add('hidden');
    if (lockBtn) lockBtn.classList.add('hidden');
    if (faultBtn) faultBtn.classList.add('hidden');

    // Hiển thị các nút lệnh tra cứu của sinh viên RÕ RÀNG & NỔI BẬT:
    if (scenarioLabel) {
      scenarioLabel.textContent = 'Tiện ích tra cứu:';
      scenarioLabel.classList.remove('hidden');
    }
    if (pingBtn) {
      pingBtn.classList.remove('hidden', 'opacity-40', 'cursor-not-allowed', 'pointer-events-none');
      pingBtn.className = 'px-2.5 py-1 bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-300 rounded-md font-bold text-[11px] transition flex items-center space-x-1 shadow-2xs';
      pingBtn.title = 'Kiểm tra độ trễ và kết nối mạng ICMP toàn phòng';
    }
    if (findAvailBtn) {
      findAvailBtn.classList.remove('hidden');
      findAvailBtn.className = 'px-2.5 py-1 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-300 rounded-md font-bold text-[11px] transition flex items-center space-x-1 shadow-2xs';
    }
    if (reportFaultBtn) {
      reportFaultBtn.classList.remove('hidden');
      reportFaultBtn.className = 'px-2.5 py-1 bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-300 rounded-md font-bold text-[11px] transition flex items-center space-x-1 shadow-2xs';
    }
    if (resetBtn) {
      resetBtn.classList.remove('hidden', 'opacity-40', 'cursor-not-allowed', 'pointer-events-none');
      resetBtn.className = 'px-2.5 py-1 bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-300 rounded-md font-bold text-[11px] transition flex items-center space-x-1 shadow-2xs';
      const resetText = document.getElementById('btn-scenario-reset-text');
      if (resetText) resetText.classList.remove('hidden');
    }
  } else if (isTeacher) {
    // Với Giảng viên: TỐI GIẢN TOÀN DIỆN, CHỈ HIỂN THỊ CÁC CÔNG CỤ GIẢNG DẠY
    if (scenarioLabel) scenarioLabel.textContent = 'Công cụ giảng dạy:';
    if (findAvailBtn) findAvailBtn.classList.add('hidden');
    if (reportFaultBtn) reportFaultBtn.classList.add('hidden');
    const resetText = document.getElementById('btn-scenario-reset-text');
    if (resetText) resetText.classList.add('hidden');

    // Ẩn hoàn toàn các nút không thuộc thẩm quyền của Giảng viên (Bật tắt nguồn WOL, Thử nghiệm sự cố, Khôi phục hệ thống)
    if (wolBtn) wolBtn.classList.add('hidden');
    if (faultBtn) faultBtn.classList.add('hidden');
    if (resetBtn) resetBtn.classList.add('hidden');

    // Hiển thị các công cụ giảng dạy trực tuyến & quản lý lớp học tập trung
    if (broadcastBtn) {
      broadcastBtn.classList.remove('hidden', 'opacity-40', 'cursor-not-allowed', 'pointer-events-none');
      broadcastBtn.title = 'Phát bài giảng & đề thi trực tuyến (UDP Multicast)';
    }
    if (lockBtn) {
      lockBtn.classList.remove('hidden', 'opacity-40', 'cursor-not-allowed', 'pointer-events-none');
      lockBtn.title = 'Khóa / Mở màn hình sinh viên tập trung nghe giảng';
    }
    if (pingBtn) {
      pingBtn.classList.remove('hidden', 'opacity-40', 'cursor-not-allowed', 'pointer-events-none');
      pingBtn.title = 'Kiểm tra độ trễ mạng ICMP phòng máy';
    }
  } else {
    // Với Admin / Quản lý phòng máy:
    if (scenarioLabel) scenarioLabel.textContent = 'Thực nghiệm:';
    if (findAvailBtn) findAvailBtn.classList.add('hidden');
    if (reportFaultBtn) reportFaultBtn.classList.add('hidden');
    const resetText = document.getElementById('btn-scenario-reset-text');
    if (resetText) resetText.classList.add('hidden');

    if (wolBtn) wolBtn.classList.remove('hidden');
    if (broadcastBtn) broadcastBtn.classList.remove('hidden');
    if (lockBtn) lockBtn.classList.remove('hidden');
    if (faultBtn) faultBtn.classList.remove('hidden');
    if (resetBtn) resetBtn.classList.remove('hidden');

    applyBtnState(wolBtn, canControlPower, 'Kích hoạt Wake-on-LAN tuần tự', 'Chỉ Quản trị viên và Quản lý phòng mới có quyền điều khiển nguồn Wake-on-LAN');
    applyBtnState(broadcastBtn, canBroadcast, 'Phát bài giảng & đề thi (UDP Multicast)', 'Chỉ Quản trị viên, Quản lý phòng và Giảng viên mới có quyền phát bài giảng');
    applyBtnState(lockBtn, canLockScreen, 'Khóa / Mở màn hình lớp học', 'Chỉ Quản trị viên, Quản lý phòng và Giảng viên mở ca mới có quyền khóa màn hình');
    applyBtnState(faultBtn, canFaultInject, 'Mô phỏng phát sinh sự cố', 'Chỉ Quản trị viên và Quản lý phòng mới có quyền thử nghiệm sự cố');
    applyBtnState(resetBtn, canControlPower, 'Khôi phục trạng thái chuẩn phòng máy', 'Chỉ Quản trị viên và Quản lý phòng mới có quyền khôi phục');
  }

  // Nút thao tác nhanh trên Banner Dashboard (Tab 1)
  const dashBtnReport = document.getElementById('dash-btn-report');
  const dashBtnExport = document.getElementById('dash-btn-export');
  const dashLinkMaint = document.getElementById('dash-link-maintenance');
  if (dashBtnReport) {
    if (role === 'student') {
      dashBtnReport.classList.add('hidden');
    } else {
      dashBtnReport.classList.remove('hidden');
    }
  }
  if (dashBtnExport) {
    if (role === 'student' || role === 'teacher') {
      dashBtnExport.classList.add('hidden');
    } else {
      dashBtnExport.classList.remove('hidden');
    }
  }
  if (dashLinkMaint) {
    if (role === 'student') {
      dashLinkMaint.classList.add('hidden');
    } else {
      dashLinkMaint.classList.remove('hidden');
    }
  }

  // Nút trong Tab 3 (Computers)
  applyBtnState(document.getElementById('btn-add-computer'), canManageComputers, 'Thêm máy trạm mới', 'Chỉ Quản trị viên và Quản lý phòng mới có quyền thêm máy tính');
  applyBtnState(document.getElementById('btn-batch-actions'), canManageComputers, 'Thao tác hàng loạt', 'Chức năng chỉ dành cho cán bộ quản lý thiết bị');

  // Nút trong Tab 4 (Schedule)
  applyBtnState(document.getElementById('btn-add-schedule'), canCreateSchedule, 'Đăng ký ca thực hành mới', 'Chỉ Giảng viên và Quản lý phòng máy mới có quyền xếp lịch dạy');

  // Ẩn các nút không thuộc thẩm quyền của Giảng viên trong Phân hệ Lịch Thực hành (Tab 4):
  const importSchBtn = document.getElementById('btn-import-schedule-excel') || document.getElementById('wrapper-import-schedule') || document.getElementById('input-import-schedule')?.closest('label');
  if (importSchBtn) {
    importSchBtn.style.display = (role === 'admin' || role === 'lab_manager') ? '' : 'none';
  }
  const syncSchBtn = document.getElementById('btn-sync-auto-schedule');
  if (syncSchBtn) {
    syncSchBtn.style.display = (role === 'admin' || role === 'lab_manager') ? '' : 'none';
  }

  const schSimControls = document.getElementById('sch-simulation-controls');
  if (schSimControls) {
    schSimControls.style.display = (role === 'admin' || role === 'lab_manager') ? '' : 'none';
  }

  // Nút trong Tab 5 (Maintenance)
  applyBtnState(document.getElementById('btn-create-ticket'), canCreateTicket, 'Gửi báo cáo sự cố', 'Chế độ sinh viên chỉ có quyền tra cứu thông tin');

  // Nút trong Tab 6 (Users)
  applyBtnState(document.getElementById('btn-add-user'), isAdmin, 'Tạo tài khoản người dùng mới', 'Chỉ Quản trị viên (Admin) mới có quyền thêm tài khoản');
  applyBtnState(document.getElementById('btn-export-users'), isAdmin, 'Xuất danh sách ra file Excel', 'Chỉ Quản trị viên mới có quyền xuất dữ liệu tài khoản');
  applyBtnState(document.querySelector('button[title*="Nhập danh sách tài khoản"]'), isAdmin, 'Nhập danh sách tài khoản từ Excel', 'Chỉ Quản trị viên mới có quyền nhập tài khoản');

  const btnResetUsers = document.querySelector('button[title*="Khôi phục danh sách tài khoản gốc"]');
  if (btnResetUsers) {
    if (isAdmin) {
      btnResetUsers.classList.remove('hidden');
    } else {
      btnResetUsers.classList.add('hidden');
    }
  }

  // Khóa các nút Sao lưu & Khôi phục JSON / Reset trên Header
  const btnResetData = document.getElementById('btn-reset-data');
  const btnExportJson = document.getElementById('btn-export-json');
  const btnImportJson = document.getElementById('btn-import-json');
  if (btnResetData) applyBtnState(btnResetData, isAdmin, 'Khôi phục 104 máy mặc định', 'Chỉ Quản trị viên (Admin) mới có quyền reset hệ thống');
  if (btnExportJson) applyBtnState(btnExportJson, isAdmin || role === 'lab_manager', 'Xuất file JSON sao lưu', 'Chỉ Quản trị viên và Quản lý phòng mới có quyền sao lưu hệ thống');
  if (btnImportJson) applyBtnState(btnImportJson, isAdmin, 'Khôi phục từ file JSON', 'Chỉ Quản trị viên mới có quyền khôi phục hệ thống');

  // Tự động chuyển tab an toàn nếu người dùng đang ở Tab bị khóa
  const curTab = window.appState?.currentTab || 'dashboard';
  if (role === 'student' && ['computers', 'maintenance', 'users'].includes(curTab)) {
    setTimeout(() => {
      window.switchTab('simulation');
    }, 50);
  } else if (role === 'teacher' && (curTab === 'computers' || curTab === 'users')) {
    setTimeout(() => {
      window.switchTab('schedule');
    }, 50);
  } else if (curTab === 'users' && !isAdmin) {
    const homeTabs = { lab_manager: 'computers', teacher: 'schedule', student: 'simulation' };
    setTimeout(() => {
      window.switchTab(homeTabs[role] || 'dashboard');
    }, 50);
  }
};

// Vào thẳng vai trò để thử nghiệm nhanh (Mở Giao diện Đăng Nhập cho vai trò)
window.directTestRole = function(role, defaultTab = 'dashboard') {
  if (role === 'teacher') {
    const hasTeacher = (window.appState.users || []).some(u => {
      const r = window.normalizeRole ? window.normalizeRole(u.role) : u.role;
      return r === 'teacher';
    });
    if (!hasTeacher) {
      Swal.fire({
        icon: 'info',
        title: 'Chưa có tài khoản Giảng viên',
        html: `
          <div class="text-xs text-slate-600 text-left space-y-2">
            <p>Hệ thống hiện tại chưa có tài khoản Giảng viên nào.</p>
            <p>Toàn bộ tài khoản Giảng viên mặc định đã được loại bỏ. Quản trị viên vui lòng vào mục <strong>Phân quyền & Tài khoản</strong> &gt; bấm <strong>"Thêm tài khoản"</strong> để tạo tài khoản Giảng viên mới.</p>
          </div>
        `,
        confirmButtonText: '<i class="fa-solid fa-user-plus mr-1"></i>Tạo tài khoản Giảng viên ngay',
        showCancelButton: true,
        cancelButtonText: 'Đóng',
        confirmButtonColor: '#059669'
      }).then(res => {
        if (res.isConfirmed) {
          if (typeof window.switchTab === 'function') window.switchTab('users');
          setTimeout(() => {
            if (typeof window.showAddUserModal === 'function') window.showAddUserModal();
          }, 200);
        }
      });
      return;
    }
  }

  if (typeof window.openRoleLoginModal === 'function') {
    window.openRoleLoginModal(role, defaultTab);
  } else {
    const curUser = window.appState.currentUser;
    const curRole = window.normalizeRole ? window.normalizeRole(curUser?.role) : (curUser?.role || 'student');
    if (curRole !== 'admin') {
      Swal.fire({
        icon: 'warning',
        title: 'Không có quyền chuyển đổi vai trò',
        text: 'Chức năng dùng thử vai trò chỉ dành riêng cho Quản trị viên (Admin). Các tài khoản Quản lý phòng máy, Giảng viên và Sinh viên không được phép tự ý chuyển đổi vai trò.',
        confirmButtonColor: '#2563eb'
      });
      return;
    }

    const targetUser = window.getRoleUser(role);
    if (targetUser) {
      window.appState.currentUser = targetUser;
      window.saveStateToLocalStorage();
      window.updateUserUI();
      if (window.applyRoleRestrictionsToUI) window.applyRoleRestrictionsToUI();
      if (window.renderUserAccountsTable) window.renderUserAccountsTable();
      if (window.updateUserKPIs) window.updateUserKPIs();
      if (defaultTab && typeof window.switchTab === 'function') {
        window.switchTab(defaultTab);
      }
    }
  }
};

// Sao lưu toàn bộ cơ sở dữ liệu hệ thống ra tệp JSON
window.exportSystemBackup = function() {
  if (typeof window.checkPermission === 'function' && !window.checkPermission('system_backup', 'Sao lưu cơ sở dữ liệu hệ thống')) return;

  const backupData = {
    metadata: {
      university: 'KHOA TOÁN - TIN • TRƯỜNG ĐẠI HỌC KHOA HỌC (TNUS)',
      system: 'Hệ Thống Mô Phỏng & Quản Lý 4 Phòng Máy Tính (104 Máy)',
      exportedAt: new Date().toISOString(),
      exportedBy: window.appState.currentUser ? `${window.appState.currentUser.name} (${window.appState.currentUser.username})` : 'admin',
      version: '2.5.0'
    },
    labs: window.appState.labs,
    computers: window.appState.computers,
    schedules: window.appState.schedules,
    maintenance: window.appState.maintenance,
    users: window.appState.users,
    activityLogs: window.appState.activityLogs
  };

  const jsonStr = JSON.stringify(backupData, null, 2);
  const blob = new Blob([jsonStr], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const now = new Date();
  const pad = n => n.toString().padStart(2, '0');
  const dateStr = `${now.getFullYear()}${pad(now.getMonth()+1)}${pad(now.getDate())}_${pad(now.getHours())}${pad(now.getMinutes())}`;

  const link = document.createElement('a');
  link.href = url;
  link.download = `TNUS_PhongMay_SaoLuu_${dateStr}.json`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);

  window.logUserActivity('Sao lưu hệ thống', 'Xuất file sao lưu cơ sở dữ liệu JSON toàn diện');

  Swal.fire({
    icon: 'success',
    title: 'Sao lưu thành công!',
    html: `
      <div class="text-xs text-slate-600 space-y-1">
        <p>Đã tải xuống tệp: <strong class="font-mono text-blue-700">TNUS_PhongMay_SaoLuu_${dateStr}.json</strong></p>
        <p class="text-[11px] text-slate-500">Bao gồm 4 phòng máy, 104 máy trạm, thời khóa biểu, lịch sử sự cố, tài khoản & nhật ký kiểm toán.</p>
      </div>
    `,
    confirmButtonColor: '#2563eb'
  });
};

// Khôi phục cơ sở dữ liệu từ tệp sao lưu JSON
window.restoreSystemBackup = function(event) {
  if (typeof window.checkPermission === 'function' && !window.checkPermission('system_backup', 'Khôi phục cơ sở dữ liệu hệ thống')) {
    event.target.value = '';
    return;
  }

  const file = event.target.files && event.target.files[0];
  if (!file) return;

  const reader = new FileReader();
  reader.onload = function(e) {
    try {
      const data = JSON.parse(e.target.result);
      if (!data.computers || !Array.isArray(data.computers)) {
        throw new Error('Tệp không đúng cấu trúc sao lưu phòng máy tính TNUS!');
      }

      Swal.fire({
        title: 'Xác nhận khôi phục hệ thống?',
        html: `
          <div class="text-xs text-slate-600 text-left space-y-2">
            <p>Tệp sao lưu: <strong>${file.name}</strong></p>
            <div class="p-2.5 bg-amber-50 border border-amber-200 rounded text-amber-900">
              <i class="fa-solid fa-triangle-exclamation mr-1 text-amber-600"></i>
              Toàn bộ dữ liệu hiện hành trên trình duyệt sẽ được thay thế bằng dữ liệu từ tệp sao lưu này.
            </div>
            <div>Số máy trạm nạp vào: <strong>${data.computers.length} máy</strong></div>
            <div>Số tài khoản: <strong>${(data.users || []).length} tài khoản</strong></div>
            <div>Số ca thực hành: <strong>${(data.schedules || []).length} ca</strong></div>
          </div>
        `,
        icon: 'warning',
        showCancelButton: true,
        confirmButtonColor: '#d97706',
        cancelButtonColor: '#64748b',
        confirmButtonText: 'Đồng ý khôi phục',
        cancelButtonText: 'Hủy'
      }).then(res => {
        if (res.isConfirmed) {
          window.appState.computers = data.computers;
          if (data.labs && data.labs.length) window.appState.labs = data.labs;
          if (data.schedules) window.appState.schedules = data.schedules;
          if (data.maintenance) window.appState.maintenance = data.maintenance;
          if (data.users && data.users.length) window.appState.users = data.users;
          if (data.activityLogs) window.appState.activityLogs = data.activityLogs;

          window.saveStateToLocalStorage();
          window.updateDashboardKPIs();
          window.updateUserUI();
          if (window.renderUserAccountsTable) window.renderUserAccountsTable();
          if (window.updateUserKPIs) window.updateUserKPIs();
          if (window.renderActivityLogs) window.renderActivityLogs();
          if (window.labSimulation) window.labSimulation.loadLab(window.labSimulation.currentLabId);

          window.logUserActivity('Khôi phục hệ thống', `Nạp dữ liệu từ tệp sao lưu ${file.name}`);

          Swal.fire({
            icon: 'success',
            title: 'Khôi phục hoàn tất!',
            text: 'Hệ thống đã được đồng bộ chuẩn xác từ tệp sao lưu.',
            confirmButtonColor: '#2563eb'
          });
        }
        event.target.value = '';
      });
    } catch (err) {
      Swal.fire('Lỗi nạp tệp', err.message || 'Tệp JSON không hợp lệ!', 'error');
      event.target.value = '';
    }
  };
  reader.readAsText(file, 'utf8');
};

// Đồng bộ cưỡng bức dữ liệu hệ thống (Force Sync)
window.forceSyncSystem = function() {
  window.saveStateToLocalStorage();
  window.updateDashboardKPIs();
  window.updateUserUI();
  if (window.renderUserAccountsTable) window.renderUserAccountsTable();
  if (window.updateUserKPIs) window.updateUserKPIs();
  if (window.renderActivityLogs) window.renderActivityLogs();
  if (window.labSimulation) window.labSimulation.loadLab(window.labSimulation.currentLabId);

  window.logUserActivity('Đồng bộ dữ liệu', 'Cưỡng bức đồng bộ cơ sở dữ liệu thời gian thực');

  Swal.fire({
    icon: 'success',
    title: 'Đã đồng bộ thời gian thực!',
    html: `
      <div class="text-xs text-slate-600 text-left space-y-1">
        <div>Trạng thái: <strong class="text-emerald-600">Đã đồng bộ 100%</strong></div>
        <div>Tổng số máy quản lý: <strong>104 máy (4 phòng A1-503 đến A1-506)</strong></div>
        <div>Tài khoản phân quyền: <strong>${(window.appState.users || []).length} tài khoản</strong></div>
        <div class="text-[11px] text-slate-400 mt-1">Dữ liệu đã được lưu trữ an toàn trong LocalStorage & Google Apps Script runtime.</div>
      </div>
    `,
    timer: 1600,
    showConfirmButton: false
  });
};

// Lắng nghe sự kiện đồng bộ đa tab (Multi-tab real-time sync)
window.addEventListener('storage', (e) => {
  if (e.key === STORAGE_KEY && e.newValue) {
    try {
      const parsed = JSON.parse(e.newValue);
      if (parsed.computers) window.appState.computers = parsed.computers;
      if (parsed.schedules) window.appState.schedules = parsed.schedules;
      if (parsed.maintenance) window.appState.maintenance = parsed.maintenance;
      if (parsed.users) window.appState.users = parsed.users;
      if (parsed.activityLogs) window.appState.activityLogs = parsed.activityLogs;

      window.updateDashboardKPIs();
      window.updateUserUI();
      if (window.renderUserAccountsTable) window.renderUserAccountsTable();
      if (window.updateUserKPIs) window.updateUserKPIs();
      if (window.renderActivityLogs) window.renderActivityLogs();
      if (window.labSimulation && window.appState.currentTab === 'simulation') {
        window.labSimulation.loadLab(window.labSimulation.currentLabId);
      }
    } catch (err) {
      console.warn('Lỗi phân tích dữ liệu đồng bộ đa tab:', err);
    }
  }
});


// ============================================================================
// ĐIỀU HƯỚNG SUB-TABS TRONG QUẢN TRỊ TÀI KHOẢN & PHÂN QUYỀN
// ============================================================================
window.rbacCurrentSubTab = 'users';
window.userPagination = {
  page: 1,
  pageSize: 8
};

window.syncAdminSidebarHighlight = function(subTabId) {
  const usersNavLink = document.querySelector('.nav-tab-link[data-tab="users"]');
  const subLinks = document.querySelectorAll('.nav-admin-sublink');
  const mapSub = { users: 'users', matrix: 'matrix', roles: 'matrix', audit: 'audit', backup: 'backup', direct_links: 'users' };
  const targetSub = mapSub[subTabId] || 'users';

  if (usersNavLink) {
    if (targetSub === 'users') usersNavLink.classList.add('nav-tab-active');
    else usersNavLink.classList.remove('nav-tab-active');
  }
  subLinks.forEach(el => {
    if (el.getAttribute('data-admin-sub') === targetSub) el.classList.add('nav-tab-active');
    else el.classList.remove('nav-tab-active');
  });

  const bcEl = document.getElementById('breadcrumb-current-section');
  if (bcEl && window.appState && window.appState.currentTab === 'users') {
    const subBreadcrumbs = {
      users: 'Quản trị Hệ thống / Quản lý Tài khoản',
      matrix: 'Quản trị Hệ thống / Phân quyền Hệ thống',
      roles: 'Quản trị Hệ thống / Cấu trúc 4 Vai trò',
      audit: 'Quản trị Hệ thống / Nhật ký Hoạt động',
      direct_links: 'Quản trị Hệ thống / Liên kết Đăng nhập Nhanh',
      backup: 'Quản trị Hệ thống / Sao lưu & Khôi phục'
    };
    bcEl.textContent = subBreadcrumbs[subTabId] || 'Quản trị Hệ thống & Phân quyền';
  }
};

window.switchRbacSubTab = function(subTabId) {
  window.rbacCurrentSubTab = subTabId;

  // Cập nhật giao diện nút tab theo chuẩn segmented control hiện đại
  const btnIds = ['users', 'matrix', 'roles', 'audit', 'direct_links', 'backup'];
  btnIds.forEach(id => {
    const btn = document.getElementById(`btn-subtab-${id}`);
    if (btn) {
      if (id === subTabId) {
        btn.className = 'px-3.5 py-2 rounded-xl text-xs font-black transition flex items-center space-x-1.5 whitespace-nowrap shrink-0 bg-white text-blue-700 shadow-xs border border-slate-200/80 cursor-pointer';
      } else {
        btn.className = 'px-3.5 py-2 rounded-xl text-xs font-semibold transition flex items-center space-x-1.5 whitespace-nowrap shrink-0 text-slate-600 hover:text-slate-900 hover:bg-white/60 cursor-pointer';
      }
    }
  });

  // Ẩn hiện subpanel
  const panelIds = ['users', 'matrix', 'roles', 'audit', 'direct_links', 'backup'];
  panelIds.forEach(id => {
    const panel = document.getElementById(`subpanel-rbac-${id}`);
    if (panel) {
      if (id === subTabId) {
        panel.classList.remove('hidden');
      } else {
        panel.classList.add('hidden');
      }
    }
  });

  // Đồng bộ highlight Sidebar & Breadcrumb
  window.syncAdminSidebarHighlight(subTabId);

  // Tải dữ liệu tương ứng khi mở tab
  if (subTabId === 'matrix') {
    window.renderRbacMatrixTable();
  } else if (subTabId === 'users') {
    window.renderUserAccountsTable();
  } else if (subTabId === 'audit') {
    window.renderActivityLogs();
  }
};

// ============================================================================
// KẾT XUẤT MA TRẬN PHÂN QUYỀN DẠNG CHECKBOX (INTERACTIVE RBAC MATRIX)
// ============================================================================
window.renderRbacMatrixTable = function() {
  const tbody = document.getElementById('matrix-table-body');
  const roleSelect = document.getElementById('matrix-role-selector');
  if (!tbody || !roleSelect) return;

  const currentRole = roleSelect.value;
  const isAdminRole = currentRole === 'admin';

  // Lấy ma trận quyền hiện hành của vai trò này
  if (!window.appState.rolePermissions) {
    window.appState.rolePermissions = JSON.parse(JSON.stringify(DEFAULT_ROLE_PERMISSIONS));
  }
  // Admin luôn giữ trọn vẹn 42/42 quyền
  if (isAdminRole) {
    window.appState.rolePermissions.admin = [...DEFAULT_ROLE_PERMISSIONS.admin];
  }

  const rolePerms = window.appState.rolePermissions[currentRole] || (DEFAULT_ROLE_PERMISSIONS[currentRole] || []);
  const activeCount = isAdminRole ? 42 : rolePerms.length;
  const totalPerms = 42;
  const percent = Math.round((activeCount / totalPerms) * 100);

  // Cập nhật thanh tóm tắt trạng thái vai trò
  const summaryTitle = document.getElementById('matrix-role-title');
  const summaryBadge = document.getElementById('matrix-role-badge');
  const summaryDesc = document.getElementById('matrix-role-desc');
  const selectAllBtn = document.getElementById('btn-matrix-select-all');
  const clearAllBtn = document.getElementById('btn-matrix-clear-all');

  const roleDescriptions = {
    admin: 'Quản trị viên luôn sở hữu toàn quyền 42/42 chức năng trên hệ thống (không thể vô hiệu hóa).',
    lab_manager: 'Toàn quyền cấu hình máy tính, thiết bị, duyệt ca học, bảo trì và xuất báo cáo.',
    teacher: 'Xem sơ đồ, theo dõi và đăng ký lịch thực hành, gửi phiếu báo hỏng máy tính.',
    student: 'Chế độ tra cứu thông tin (Read-only): Xem sơ đồ phòng máy và lịch thực hành.'
  };

  const roleLabels = {
    admin: 'Admin (Quản trị hệ thống)',
    lab_manager: 'Quản lý phòng máy',
    teacher: 'Giảng viên (Teacher)',
    student: 'Sinh viên / Khách'
  };

  if (summaryTitle) summaryTitle.textContent = roleLabels[currentRole] || currentRole;
  if (summaryDesc) summaryDesc.textContent = roleDescriptions[currentRole] || '';
  if (summaryBadge) {
    summaryBadge.textContent = `${activeCount} / ${totalPerms} quyền (${percent}%)`;
    summaryBadge.className = `text-[10px] font-bold px-2 py-0.5 rounded-full ${isAdminRole ? 'bg-emerald-100 text-emerald-800' : (activeCount > 20 ? 'bg-blue-100 text-blue-800' : 'bg-slate-100 text-slate-700')}`;
  }

  if (selectAllBtn) {
    selectAllBtn.disabled = isAdminRole;
    selectAllBtn.classList.toggle('opacity-50', isAdminRole);
    selectAllBtn.classList.toggle('cursor-not-allowed', isAdminRole);
  }
  if (clearAllBtn) {
    clearAllBtn.disabled = isAdminRole;
    clearAllBtn.classList.toggle('opacity-50', isAdminRole);
    clearAllBtn.classList.toggle('cursor-not-allowed', isAdminRole);
  }

  // Kết xuất từng dòng module nghiệp vụ
  tbody.innerHTML = RBAC_MODULES.map(mod => {
    let modPermCount = 0;

    // 7 ô checkbox cho 7 hành động
    const actionTds = RBAC_ACTIONS.map(act => {
      const permKey = `${mod.id}.${act.id}`;
      const isChecked = isAdminRole ? true : rolePerms.includes(permKey);
      if (isChecked) modPermCount++;

      return `
        <td class="py-2.5 px-3 text-center whitespace-nowrap">
          <label class="inline-flex items-center justify-center ${isAdminRole ? 'cursor-not-allowed' : 'cursor-pointer'}">
            <input type="checkbox" 
              class="w-4 h-4 rounded text-blue-600 focus:ring-blue-500 border-slate-300 transition ${isAdminRole ? 'accent-emerald-600 cursor-not-allowed' : 'accent-blue-600 cursor-pointer'}" 
              data-role="${currentRole}" 
              data-perm="${permKey}"
              ${isChecked ? 'checked' : ''} 
              ${isAdminRole ? 'disabled title="Admin luôn có toàn quyền tuyệt đối 42/42"' : `title="${act.name} cho module ${mod.name}"`}
              onchange="window.onMatrixCheckboxChange(this)">
          </label>
        </td>
      `;
    }).join('');

    return `
      <tr class="hover:bg-slate-50/80 transition border-b border-slate-100">
        <td class="py-3 px-4 font-semibold text-slate-800 flex items-center space-x-2.5">
          <div class="w-7 h-7 rounded-lg bg-slate-100 text-slate-600 flex items-center justify-center text-xs shadow-2xs shrink-0">
            <i class="fa-solid ${mod.icon}"></i>
          </div>
          <div class="min-w-0">
            <div class="font-bold text-xs text-slate-900 flex items-center gap-1.5">
              <span>${mod.name}</span>
              <span class="text-[10px] font-semibold text-slate-400">(${modPermCount}/7)</span>
            </div>
            <div class="text-[10px] text-slate-400 font-normal truncate max-w-xs">${mod.description}</div>
          </div>
        </td>
        ${actionTds}
        <td class="py-2.5 px-3 text-center whitespace-nowrap">
          ${isAdminRole ? `
            <span class="text-[10px] text-emerald-700 font-bold bg-emerald-50 px-2 py-0.5 rounded border border-emerald-200">
              <i class="fa-solid fa-check mr-0.5"></i> 7/7 Toàn quyền
            </span>
          ` : `
            <div class="flex items-center justify-center space-x-1">
              <button onclick="window.toggleModuleAllPerms('${currentRole}', '${mod.id}', true)" class="px-2 py-0.5 bg-blue-50 hover:bg-blue-600 hover:text-white text-blue-700 rounded text-[10px] font-bold transition shadow-2xs" title="Cấp tất cả 7 quyền cho module này">Bật 7 quyền</button>
              <button onclick="window.toggleModuleAllPerms('${currentRole}', '${mod.id}', false)" class="px-1.5 py-0.5 bg-slate-100 hover:bg-rose-50 text-slate-600 hover:text-rose-600 rounded text-[10px] font-bold transition shadow-2xs" title="Tắt toàn bộ quyền của module này">Tắt hết</button>
            </div>
          `}
        </td>
      </tr>
    `;
  }).join('');
}

// Xử lý khi người dùng tick hoặc bỏ tick một ô checkbox trong ma trận
window.onMatrixCheckboxChange = function(inputEl) {
  const role = inputEl.getAttribute('data-role');
  const perm = inputEl.getAttribute('data-perm');
  const isChecked = inputEl.checked;

  if (role === 'admin') return; // Admin luôn có toàn quyền tuyệt đối

  if (!window.appState.rolePermissions) {
    window.appState.rolePermissions = JSON.parse(JSON.stringify(DEFAULT_ROLE_PERMISSIONS));
  }
  if (!window.appState.rolePermissions[role]) {
    window.appState.rolePermissions[role] = [];
  }

  let list = window.appState.rolePermissions[role];
  if (isChecked) {
    if (!list.includes(perm)) list.push(perm);
  } else {
    window.appState.rolePermissions[role] = list.filter(p => p !== perm);
  }

  window.saveStateToLocalStorage();
  window.renderRbacMatrixTable();
};

// Bật / Tắt nhanh toàn bộ quyền của một module cho vai trò đang chọn
window.toggleModuleAllPerms = function(role, moduleId, enable) {
  if (role === 'admin') return;

  if (!window.appState.rolePermissions) {
    window.appState.rolePermissions = JSON.parse(JSON.stringify(DEFAULT_ROLE_PERMISSIONS));
  }
  if (!window.appState.rolePermissions[role]) {
    window.appState.rolePermissions[role] = [];
  }

  const modulePerms = RBAC_ACTIONS.map(act => `${moduleId}.${act.id}`);
  let list = window.appState.rolePermissions[role];

  if (enable) {
    modulePerms.forEach(p => {
      if (!list.includes(p)) list.push(p);
    });
  } else {
    window.appState.rolePermissions[role] = list.filter(p => !modulePerms.includes(p));
  }

  window.saveStateToLocalStorage();
  window.renderRbacMatrixTable();
};

// Bật / Tắt toàn bộ 42 quyền cho vai trò đang chọn
window.toggleAllMatrixPermissions = function(enable) {
  const roleSelect = document.getElementById('matrix-role-selector');
  const currentRole = roleSelect ? roleSelect.value : 'admin';
  if (currentRole === 'admin') return;

  if (!window.appState.rolePermissions) {
    window.appState.rolePermissions = JSON.parse(JSON.stringify(DEFAULT_ROLE_PERMISSIONS));
  }

  if (enable) {
    const allPerms = [];
    RBAC_MODULES.forEach(mod => {
      RBAC_ACTIONS.forEach(act => {
        allPerms.push(`${mod.id}.${act.id}`);
      });
    });
    window.appState.rolePermissions[currentRole] = allPerms;
  } else {
    window.appState.rolePermissions[currentRole] = [];
  }

  window.saveStateToLocalStorage();
  window.renderRbacMatrixTable();
};

// Đổi trạng thái toàn bộ 1 cột hành động (Ví dụ: bật/tắt toàn bộ View cho 6 module)
window.toggleColumnActionPerms = function(actionId) {
  const roleSelect = document.getElementById('matrix-role-selector');
  const currentRole = roleSelect ? roleSelect.value : 'admin';
  if (currentRole === 'admin') return;

  if (!window.appState.rolePermissions) {
    window.appState.rolePermissions = JSON.parse(JSON.stringify(DEFAULT_ROLE_PERMISSIONS));
  }
  if (!window.appState.rolePermissions[currentRole]) {
    window.appState.rolePermissions[currentRole] = [];
  }

  const colPerms = RBAC_MODULES.map(mod => `${mod.id}.${actionId}`);
  let list = window.appState.rolePermissions[currentRole];

  // Nếu tất cả đã bật thì tắt, ngược lại thì bật hết
  const allAlreadyEnabled = colPerms.every(p => list.includes(p));
  if (allAlreadyEnabled) {
    window.appState.rolePermissions[currentRole] = list.filter(p => !colPerms.includes(p));
  } else {
    colPerms.forEach(p => {
      if (!list.includes(p)) list.push(p);
    });
  }

  window.saveStateToLocalStorage();
  window.renderRbacMatrixTable();
};

// Lưu ma trận phân quyền
window.saveCurrentRolePermissions = function() {
  const roleSelect = document.getElementById('matrix-role-selector');
  const currentRole = roleSelect ? roleSelect.value : 'admin';
  const rObj = (window.appState.roles || SYSTEM_ROLES).find(r => r.id === currentRole);
  const roleName = rObj ? rObj.name : currentRole;

  window.saveStateToLocalStorage();
  if (typeof window.applyRoleRestrictionsToUI === 'function') {
    window.applyRoleRestrictionsToUI();
  }
  window.logUserActivity('Cập nhật quyền', `Lưu thay đổi ma trận phân quyền cho vai trò: ${roleName}`);

  const activeCount = (currentRole === 'admin') ? 42 : ((window.appState.rolePermissions && window.appState.rolePermissions[currentRole]) ? window.appState.rolePermissions[currentRole].length : 0);

  Swal.fire({
    icon: 'success',
    title: 'Đã lưu ma trận phân quyền!',
    html: `
      <div class="text-xs text-slate-600 text-left space-y-1.5">
        <div>Vai trò: <strong>${roleName}</strong></div>
        <div>Tổng quyền kích hoạt: <strong class="text-blue-600">${activeCount} / 42 quyền</strong></div>
        <p class="text-[11px] text-slate-500">Mọi tài khoản thuộc vai trò này sẽ ngay lập tức được áp dụng các thẩm quyền vừa cấu hình.</p>
      </div>
    `,
    timer: 1600,
    showConfirmButton: false
  });
};

// Khôi phục ma trận gốc chuẩn của vai trò
window.resetRolePermissionsToDefault = function() {
  const roleSelect = document.getElementById('matrix-role-selector');
  const currentRole = roleSelect ? roleSelect.value : 'admin';
  const rObj = (window.appState.roles || SYSTEM_ROLES).find(r => r.id === currentRole);
  const roleName = rObj ? rObj.name : currentRole;

  Swal.fire({
    title: 'Khôi phục ma trận quyền chuẩn?',
    html: `Bạn có chắc chắn muốn đặt lại quyền hạn của vai trò <strong>${roleName}</strong> về thiết lập mặc định của Khoa Toán - Tin TNUS?`,
    icon: 'warning',
    showCancelButton: true,
    confirmButtonText: 'Đặt lại mặc định',
    cancelButtonText: 'Hủy',
    confirmButtonColor: '#2563eb'
  }).then(res => {
    if (res.isConfirmed) {
      if (!window.appState.rolePermissions) window.appState.rolePermissions = {};
      window.appState.rolePermissions[currentRole] = [...(DEFAULT_ROLE_PERMISSIONS[currentRole] || [])];
      window.saveStateToLocalStorage();
      if (typeof window.applyRoleRestrictionsToUI === 'function') {
        window.applyRoleRestrictionsToUI();
      }
      window.renderRbacMatrixTable();
      window.logUserActivity('Khôi phục quyền', `Đặt lại ma trận quyền mặc định cho vai trò: ${roleName}`);

      Swal.fire('Thành công', `Đã khôi phục quyền chuẩn cho vai trò ${roleName}`, 'success');
    }
  });
};

// Lọc người dùng theo vai trò từ trang Kiến trúc vai trò hoặc KPI card
window.filterUsersByRole = function(roleId) {
  window.switchRbacSubTab('users');
  const roleFilter = document.getElementById('user-role-filter');
  if (roleFilter) {
    roleFilter.value = roleId;
  }
  if (window.userPagination) window.userPagination.page = 1;

  // Cập nhật chỉ báo viền active trên thẻ KPI
  const roleKeys = ['all', 'admin', 'lab_manager', 'teacher', 'student'];
  roleKeys.forEach(r => {
    const card = document.getElementById(`kpi-card-${r}`);
    if (card) {
      if (r === roleId) {
        card.classList.add('ring-2', 'ring-blue-500', 'ring-offset-1', 'shadow-md');
      } else {
        card.classList.remove('ring-2', 'ring-blue-500', 'ring-offset-1', 'shadow-md');
      }
    }
  });

  window.renderUserAccountsTable();
};

// Phân trang danh sách người dùng
window.changeUserPage = function(delta) {
  window.userPagination.page += delta;
  if (window.userPagination.page < 1) window.userPagination.page = 1;
  window.renderUserAccountsTable();
};

// Tóm tắt trách nhiệm & chức năng của từng vai trò
window.getRoleDutySummary = function(role) {
  const summaries = {
    admin: '🛡️ Toàn quyền quản trị hệ thống, thiết bị & phân quyền',
    lab_manager: '🏢 Điều phối 4 phòng PM • Duyệt lịch • Bảo trì',
    teacher: '👨‍🏫 Dạy thực hành • Đăng ký lịch • Báo hỏng máy',
    student: '👨‍🎓 Tra cứu sơ đồ 2D • Xem lịch học (Chỉ đọc)'
  };
  return summaries[role] || 'Thành viên hệ thống';
};

// Cấu trúc định nghĩa chi tiết chức năng, quyền hạn & giới hạn an toàn của 4 vai trò
window.ROLE_CAPABILITY_PROFILES = {
  admin: {
    title: 'Admin (Quản trị viên Hệ thống)',
    subtitle: 'ThS. Trịnh Minh Phú (0975.090.666)',
    badge: 'bg-blue-100 text-blue-800 border-blue-300',
    color: 'blue',
    icon: 'fa-shield-halved',
    desc: 'Quản trị viên toàn quyền tối cao của toàn hệ thống, chịu trách nhiệm kiến trúc bảo mật, ma trận phân quyền, quản lý 104 máy trạm và an toàn dữ liệu.',
    allowed: [
      'Toàn quyền 42/42 quyền hạn trên toàn bộ 6 module nghiệp vụ',
      'Độc quyền chỉnh sửa, nạp và lưu Ma trận phân quyền RBAC Enterprise',
      'Tạo mới, sửa đổi, khóa và reset mật khẩu mọi tài khoản trong hệ thống',
      'Sao lưu toàn bộ cơ sở dữ liệu hệ thống (JSON Backup / Restore)',
      'Điều khiển toàn diện 104 máy trạm và 4 phòng máy A1-503 đến A1-506'
    ],
    restricted: [
      'Không có giới hạn nào áp dụng cho Admin'
    ],
    sampleAccount: 'ThS. Trịnh Minh Phú (username: <code>admin</code> • SĐT: <strong>0975.090.666</strong>)'
  },
  lab_manager: {
    title: 'Quản Lý Phòng Máy',
    subtitle: 'Cán bộ Quản lý phòng máy',
    badge: 'bg-indigo-100 text-indigo-800 border-indigo-300',
    color: 'indigo',
    icon: 'fa-desktop',
    desc: 'Trực tiếp phụ trách cơ sở vật chất, quản lý tài sản, điều phối sử dụng 4 phòng máy A1-503 đến A1-506 và giám sát hoạt động thực hành.',
    allowed: [
      'Duyệt hoặc từ chối đơn đăng ký sử dụng phòng máy của giảng viên',
      'Theo dõi tiến độ và mở ca thực hành trực tiếp tại phòng máy',
      'Kiểm kê tài sản 104 máy trạm, in tem mã QR và xuất báo cáo hiện trạng',
      'Lập kế hoạch bảo trì định kỳ, nghiệm thu chất lượng sửa chữa máy tính',
      'Xem nhật ký an ninh và thống kê công suất sử dụng phòng máy'
    ],
    restricted: [
      'Không có quyền tạo, sửa hoặc xóa tài khoản cán bộ trong hệ thống',
      'Không có quyền thay đổi cấu hình bảo mật hoặc Ma trận phân quyền RBAC'
    ],
    sampleAccount: 'Tài khoản Quản lý phòng máy (Lab Manager)'
  },
  teacher: {
    title: 'Giảng Viên',
    subtitle: 'Giảng viên giảng dạy / thực hành',
    badge: 'bg-emerald-100 text-emerald-800 border-emerald-300',
    color: 'emerald',
    icon: 'fa-chalkboard-user',
    desc: 'Phục vụ cán bộ giảng viên giảng dạy thực hành tin học, lập trình, tính toán khoa học cho sinh viên tại các phòng máy của khoa.',
    allowed: [
      'Tra cứu thời khóa biểu, lịch giảng dạy và tình trạng máy trống của 4 phòng',
      'Đăng ký lịch thực hành mới cho các lớp học phần',
      'Mở ca dạy và kết thúc ca thực hành do chính mình phụ trách',
      'Gửi phiếu báo hỏng thiết bị trực tiếp khi phát hiện máy hỏng trong giờ học',
      'Xem sơ đồ 2D và cấu hình chi tiết từng máy để phân bổ vị trí sinh viên'
    ],
    restricted: [
      'Không thể can thiệp bật/tắt nguồn máy trạm từ xa (chống gián đoạn giờ học)',
      'Không thể sửa cấu hình phần cứng hoặc xóa máy trạm khỏi hệ thống',
      'Không thể duyệt hoặc hủy ca thực hành của giảng viên khác',
      'Không thể can thiệp phân quyền hoặc quản trị tài khoản'
    ],
    sampleAccount: 'Tài khoản Giảng viên'
  },
  student: {
    title: 'Sinh Viên / Khách Tra Cứu',
    subtitle: 'Sinh viên TNUS • Khách tra cứu',
    badge: 'bg-purple-100 text-purple-800 border-purple-300',
    color: 'purple',
    icon: 'fa-graduation-cap',
    desc: 'Chế độ an toàn công khai dành cho sinh viên đến học thực hành hoặc khách tham quan tra cứu thông tin phòng máy TNUS.',
    allowed: [
      'Tra cứu trực quan sơ đồ 2D phòng máy và kiểm tra máy tính còn trống',
      'Xem thông số cấu hình phần cứng máy trạm (CPU, RAM, VGA, Màn hình)',
      'Xem thời khóa biểu các ca thực hành diễn ra trong tuần',
      'Xem danh bạ liên hệ hỗ trợ kỹ thuật và giáo viên phụ trách'
    ],
    restricted: [
      'TOÀN BỘ CHỨC NĂNG SỬA ĐỔI ĐƯỢC KHÓA AN TOÀN (CHỈ XEM - READ ONLY)',
      'Không thể bật/tắt nguồn máy trạm',
      'Không thể sửa cấu hình, thêm hoặc xóa máy trạm',
      'Không thể xếp lịch, báo sự cố hay can thiệp hệ thống'
    ],
    sampleAccount: 'Sinh viên TNUS (Chế độ chỉ xem)'
  }
};

// Hiển thị hộp thoại Modal chi tiết quyền hạn & chức năng của từng vai trò
window.viewRoleDetailModal = function(roleId) {
  const profile = window.ROLE_CAPABILITY_PROFILES[roleId] || {
    title: `Vai trò [${roleId}]`,
    subtitle: 'Tài khoản người dùng',
    badge: 'bg-slate-100 text-slate-800 border-slate-300',
    desc: 'Chức năng cơ bản của hệ thống',
    allowed: ['Xem các thông tin được cấp quyền'],
    restricted: ['Các hành động hạn chế theo phân quyền'],
    sampleAccount: 'Tài khoản thành viên'
  };

  const allowedHtml = profile.allowed.map(item => `
    <li class="flex items-start gap-2 text-slate-700">
      <i class="fa-solid fa-circle-check text-emerald-600 mt-0.5 shrink-0 text-xs"></i>
      <span class="text-xs leading-relaxed font-medium">${item}</span>
    </li>
  `).join('');

  const restrictedHtml = profile.restricted.map(item => `
    <li class="flex items-start gap-2 text-slate-600">
      <i class="fa-solid fa-ban text-rose-500 mt-0.5 shrink-0 text-xs"></i>
      <span class="text-xs leading-relaxed">${item}</span>
    </li>
  `).join('');

  Swal.fire({
    title: `
      <div class="text-left flex items-center gap-2.5 pb-2 border-b border-slate-200">
        <div class="w-10 h-10 rounded-xl bg-blue-100 text-blue-700 flex items-center justify-center text-lg shrink-0">
          <i class="fa-solid ${profile.icon || 'fa-id-badge'}"></i>
        </div>
        <div>
          <h3 class="text-base font-black text-slate-900 leading-tight">${profile.title}</h3>
          <p class="text-[11px] text-slate-500 font-normal mt-0.5">${profile.subtitle}</p>
        </div>
      </div>
    `,
    html: `
      <div class="text-left text-xs space-y-3.5 pt-2">
        <div class="p-3 bg-slate-50 rounded-xl border border-slate-200 text-slate-700 leading-relaxed font-normal">
          ${profile.desc}
        </div>

        <div>
          <div class="text-[11px] font-bold text-emerald-800 uppercase tracking-wider mb-2 flex items-center gap-1.5">
            <i class="fa-solid fa-square-check text-emerald-600"></i>
            <span>Chức năng & Thao tác được phép (${profile.allowed.length})</span>
          </div>
          <ul class="space-y-1.5 bg-emerald-50/50 p-3 rounded-xl border border-emerald-100">
            ${allowedHtml}
          </ul>
        </div>

        <div>
          <div class="text-[11px] font-bold text-rose-800 uppercase tracking-wider mb-2 flex items-center gap-1.5">
            <i class="fa-solid fa-shield-halved text-rose-600"></i>
            <span>Giới hạn an toàn & Rào cản bảo vệ</span>
          </div>
          <ul class="space-y-1.5 bg-rose-50/50 p-3 rounded-xl border border-rose-100">
            ${restrictedHtml}
          </ul>
        </div>

        <div class="pt-2 border-t border-slate-200 text-[11px] text-slate-500 flex items-center justify-between">
          <div><i class="fa-solid fa-user-tag text-blue-600 mr-1"></i>Tài khoản đại diện: ${profile.sampleAccount}</div>
        </div>
      </div>
    `,
    width: '620px',
    showCancelButton: true,
    confirmButtonText: '<i class="fa-solid fa-right-to-bracket mr-1.5"></i>Vào thử vai trò này ngay',
    cancelButtonText: 'Đóng',
    confirmButtonColor: '#2563eb',
    cancelButtonColor: '#64748b'
  }).then(result => {
    if (result.isConfirmed) {
      if (typeof window.directTestRole === 'function') {
        window.directTestRole(roleId, 'dashboard');
      }
    }
  });
};

// Hiển thị Modal So sánh & Đối chiếu Năng lực 5 Loại Tài Khoản Toàn Hệ Thống
window.showAllRolesCapabilityModal = function() {
  const curUser = window.appState.currentUser || (window.appState.users && window.appState.users[0]);
  const curRole = window.normalizeRole ? window.normalizeRole(curUser?.role) : (curUser?.role || 'student');
  const isAdmin = (curRole === 'admin');

  Swal.fire({
    title: `
      <div class="text-left flex items-center justify-between pb-2 border-b border-slate-200">
        <div class="flex items-center gap-2.5">
          <div class="w-10 h-10 rounded-xl bg-blue-100 text-blue-700 flex items-center justify-center text-lg shadow-2xs">
            <i class="fa-solid fa-scale-balanced"></i>
          </div>
          <div>
            <h3 class="text-base font-black text-slate-900 leading-tight">Đối Chiếu Năng Lực & Chức Năng 5 Loại Tài Khoản</h3>
            <p class="text-[11px] text-slate-500 font-normal">Khoa Toán - Tin • Trường Đại học Khoa học (TNUS) • Chuẩn RBAC Enterprise</p>
          </div>
        </div>
      </div>
    `,
    html: `
      <div class="text-left text-xs space-y-4 pt-2 max-h-[75vh] overflow-y-auto pr-1">
        <div class="p-3 ${isAdmin ? 'bg-blue-50/80 border-blue-200 text-slate-700' : 'bg-slate-50 border-slate-200 text-slate-600'} rounded-xl border leading-relaxed text-[11px]">
          ${isAdmin 
            ? 'Mỗi vai trò được thiết kế chuyên biệt theo quy trình vận hành giảng dạy thực tế tại 4 phòng máy A1-503, A1-504, A1-505, A1-506. Là Quản trị viên (Admin), bạn có thể bấm "Vào thử" để chuyển thử nghiệm tức thì.' 
            : `Bảng đối chiếu thông tin phân quyền & năng lực của 4 loại tài khoản trên hệ thống phòng máy TNUS. Bạn đang đăng nhập với tài khoản <strong>${curUser ? curUser.name : ''}</strong> (${curUser ? curUser.roleName : ''}) - <span class="text-slate-500 font-semibold">Tài khoản này không được phép chuyển đổi sang vai trò khác.</span>`}
        </div>

        <!-- BẢNG SO SÁNH NHANH 4 VAI TRÒ -->
        <div class="overflow-x-auto border border-slate-200 rounded-xl shadow-xs">
          <table class="w-full text-left text-[11px] border-collapse bg-white">
            <thead>
              <tr class="bg-slate-100 text-slate-700 font-bold border-b border-slate-200 uppercase text-[10px]">
                <th class="py-2.5 px-3">Nghiệp vụ / Chức năng chính</th>
                <th class="py-2.5 px-2 text-center text-blue-700 bg-blue-50/60">Admin</th>
                <th class="py-2.5 px-2 text-center text-indigo-700 bg-indigo-50/60">QL Phòng</th>
                <th class="py-2.5 px-2 text-center text-emerald-700 bg-emerald-50/60">Giảng Viên</th>
                <th class="py-2.5 px-2 text-center text-purple-700 bg-purple-50/60">Sinh Viên</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-slate-100 text-slate-700">
              <tr>
                <td class="py-2 px-3 font-semibold">1. Xem Dashboard KPI & Sơ đồ 2D 104 máy</td>
                <td class="py-2 px-2 text-center text-emerald-600 font-bold">✓</td>
                <td class="py-2 px-2 text-center text-emerald-600 font-bold">✓</td>
                <td class="py-2 px-2 text-center text-emerald-600 font-bold">✓</td>
                <td class="py-2 px-2 text-center text-emerald-600 font-bold">✓</td>
              </tr>
              <tr class="bg-slate-50/50">
                <td class="py-2 px-3 font-semibold">2. Bật / Tắt nguồn Wake-on-LAN máy trạm</td>
                <td class="py-2 px-2 text-center text-emerald-600 font-bold">✓</td>
                <td class="py-2 px-2 text-center text-emerald-600 font-bold">✓</td>
                <td class="py-2 px-2 text-center text-slate-300 font-bold">—</td>
                <td class="py-2 px-2 text-center text-slate-300 font-bold">—</td>
              </tr>
              <tr>
                <td class="py-2 px-3 font-semibold">3. Thêm / Sửa / Khóa máy tính & Cập nhật IP/MAC</td>
                <td class="py-2 px-2 text-center text-emerald-600 font-bold">✓</td>
                <td class="py-2 px-2 text-center text-emerald-600 font-bold">✓</td>
                <td class="py-2 px-2 text-center text-slate-300 font-bold">—</td>
                <td class="py-2 px-2 text-center text-slate-300 font-bold">—</td>
              </tr>
              <tr class="bg-slate-50/50">
                <td class="py-2 px-3 font-semibold">4. Đăng ký ca thực hành mới & Mở ca dạy</td>
                <td class="py-2 px-2 text-center text-emerald-600 font-bold">✓</td>
                <td class="py-2 px-2 text-center text-emerald-600 font-bold">✓</td>
                <td class="py-2 px-2 text-center text-emerald-600 font-bold">✓</td>
                <td class="py-2 px-2 text-center text-slate-300 font-bold">—</td>
              </tr>
              <tr>
                <td class="py-2 px-3 font-semibold">5. Duyệt đơn & Phê duyệt lịch phòng máy</td>
                <td class="py-2 px-2 text-center text-emerald-600 font-bold">✓</td>
                <td class="py-2 px-2 text-center text-emerald-600 font-bold">✓</td>
                <td class="py-2 px-2 text-center text-slate-300 font-bold">—</td>
                <td class="py-2 px-2 text-center text-slate-300 font-bold">—</td>
              </tr>
              <tr class="bg-slate-50/50">
                <td class="py-2 px-3 font-semibold">6. Gửi phiếu báo hỏng thiết bị trực tiếp</td>
                <td class="py-2 px-2 text-center text-emerald-600 font-bold">✓</td>
                <td class="py-2 px-2 text-center text-emerald-600 font-bold">✓</td>
                <td class="py-2 px-2 text-center text-emerald-600 font-bold">✓</td>
                <td class="py-2 px-2 text-center text-slate-300 font-bold">—</td>
              </tr>
              <tr>
                <td class="py-2 px-3 font-semibold">7. Tiếp nhận xử lý sự cố & thay linh kiện</td>
                <td class="py-2 px-2 text-center text-emerald-600 font-bold">✓</td>
                <td class="py-2 px-2 text-center text-emerald-600 font-bold">✓</td>
                <td class="py-2 px-2 text-center text-slate-300 font-bold">—</td>
                <td class="py-2 px-2 text-center text-slate-300 font-bold">—</td>
              </tr>
              <tr class="bg-slate-50/50">
                <td class="py-2 px-3 font-semibold">8. Quản lý tài khoản cán bộ (Thêm/Sửa/Khóa/Reset)</td>
                <td class="py-2 px-2 text-center text-emerald-600 font-bold">✓</td>
                <td class="py-2 px-2 text-center text-slate-300 font-bold">—</td>
                <td class="py-2 px-2 text-center text-slate-300 font-bold">—</td>
                <td class="py-2 px-2 text-center text-slate-300 font-bold">—</td>
              </tr>
              <tr class="bg-blue-50/50">
                <td class="py-2 px-3 font-bold text-blue-900">9. Chỉnh sửa Ma trận phân quyền RBAC</td>
                <td class="py-2 px-2 text-center text-emerald-600 font-black">✓ (Toàn quyền)</td>
                <td class="py-2 px-2 text-center text-slate-300 font-bold">—</td>
                <td class="py-2 px-2 text-center text-slate-300 font-bold">—</td>
                <td class="py-2 px-2 text-center text-slate-300 font-bold">—</td>
              </tr>
            </tbody>
          </table>
        </div>

        <!-- 4 THẺ VAI TRÒ NHANH KÈM NÚT DÙNG THỬ HOẶC TRẠNG THÁI -->
        <div class="grid grid-cols-1 md:grid-cols-2 gap-2.5 pt-1">
          <div class="p-3 rounded-xl border border-blue-200 bg-blue-50/40 flex items-center justify-between">
            <div>
              <div class="font-bold text-blue-900 text-xs">⚙️ Admin (ThS. Trịnh Minh Phú)</div>
              <div class="text-[10px] text-slate-600">Toàn quyền 42/42 thẩm quyền, quản trị 104 máy trạm & RBAC</div>
            </div>
            ${isAdmin ? `
              <button onclick="Swal.close(); window.directTestRole('admin');" class="px-2.5 py-1 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-[11px] font-bold transition shadow-2xs">Vào thử</button>
            ` : (curRole === 'admin' ? `
              <span class="px-2.5 py-1 bg-blue-100 text-blue-800 rounded-lg text-[11px] font-bold border border-blue-300 flex items-center gap-1 shadow-2xs"><i class="fa-solid fa-circle-check"></i> Đang dùng</span>
            ` : `
              <span class="px-2 py-1 bg-slate-100 text-slate-400 rounded-lg text-[10px] font-medium border border-slate-200 cursor-not-allowed flex items-center gap-1"><i class="fa-solid fa-lock text-[9px]"></i> Khóa chuyển</span>
            `)}
          </div>

          <div class="p-3 rounded-xl border border-indigo-200 bg-indigo-50/40 flex items-center justify-between">
            <div>
              <div class="font-bold text-indigo-900 text-xs">🏢 Quản lý phòng máy</div>
              <div class="text-[10px] text-slate-600">Điều phối 4 phòng, duyệt lịch thực hành, kiểm kê tài sản</div>
            </div>
            ${isAdmin ? `
              <button onclick="Swal.close(); window.directTestRole('lab_manager');" class="px-2.5 py-1 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-[11px] font-bold transition shadow-2xs">Vào thử</button>
            ` : (curRole === 'lab_manager' ? `
              <span class="px-2.5 py-1 bg-indigo-100 text-indigo-800 rounded-lg text-[11px] font-bold border border-indigo-300 flex items-center gap-1 shadow-2xs"><i class="fa-solid fa-circle-check"></i> Đang dùng</span>
            ` : `
              <span class="px-2 py-1 bg-slate-100 text-slate-400 rounded-lg text-[10px] font-medium border border-slate-200 cursor-not-allowed flex items-center gap-1"><i class="fa-solid fa-lock text-[9px]"></i> Khóa chuyển</span>
            `)}
          </div>

          <div class="p-3 rounded-xl border border-emerald-200 bg-emerald-50/40 flex items-center justify-between">
            <div>
              <div class="font-bold text-emerald-900 text-xs">👨‍🏫 Giảng viên</div>
              <div class="text-[10px] text-slate-600">Đăng ký ca dạy, mở ca thực hành & báo hỏng thiết bị</div>
            </div>
            ${isAdmin ? `
              <button onclick="Swal.close(); window.directTestRole('teacher');" class="px-2.5 py-1 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-[11px] font-bold transition shadow-2xs">Vào thử</button>
            ` : (curRole === 'teacher' ? `
              <span class="px-2.5 py-1 bg-emerald-100 text-emerald-800 rounded-lg text-[11px] font-bold border border-emerald-300 flex items-center gap-1 shadow-2xs"><i class="fa-solid fa-circle-check"></i> Đang dùng</span>
            ` : `
              <span class="px-2 py-1 bg-slate-100 text-slate-400 rounded-lg text-[10px] font-medium border border-slate-200 cursor-not-allowed flex items-center gap-1"><i class="fa-solid fa-lock text-[9px]"></i> Khóa chuyển</span>
            `)}
          </div>

          <div class="p-3 rounded-xl border border-purple-200 bg-purple-50/40 flex items-center justify-between">
            <div>
              <div class="font-bold text-purple-900 text-xs">👨‍🎓 Sinh Viên / Khách (Read-only)</div>
              <div class="text-[10px] text-slate-600">Tra cứu sơ đồ 2D trực quan, cấu hình máy & thời khóa biểu tuần các phòng máy</div>
            </div>
            ${isAdmin ? `
              <button onclick="Swal.close(); window.directTestRole('student');" class="px-2.5 py-1 bg-purple-600 hover:bg-purple-700 text-white rounded-lg text-[11px] font-bold transition shadow-2xs">Vào thử</button>
            ` : (curRole === 'student' ? `
              <span class="px-2.5 py-1 bg-purple-100 text-purple-800 rounded-lg text-[11px] font-bold border border-purple-300 flex items-center gap-1 shadow-2xs"><i class="fa-solid fa-circle-check"></i> Đang dùng</span>
            ` : `
              <span class="px-2 py-1 bg-slate-100 text-slate-400 rounded-lg text-[10px] font-medium border border-slate-200 cursor-not-allowed flex items-center gap-1"><i class="fa-solid fa-lock text-[9px]"></i> Khóa chuyển</span>
            `)}
          </div>
        </div>
      </div>
    `,
    width: '760px',
    showConfirmButton: false,
    showCloseButton: true
  });
};


// ============================================================================
// HỆ THỐNG ĐĂNG NHẬP, ĐĂNG XUẤT & BẢO MẬT PHÂN QUYỀN (RBAC AUTHENTICATION 3.0)
// KHOA TOÁN - TIN • TRƯỜNG ĐẠI HỌC KHOA HỌC (TNUS)
// ============================================================================

/**
 * Ẩn / hiện mật khẩu trong modal đăng nhập vai trò
 */
window.toggleRoleLoginPasswordVisibility = function() {
  const pwdInput = document.getElementById('role-login-password');
  const eyeIcon = document.getElementById('role-login-pwd-eye');
  if (!pwdInput || !eyeIcon) return;
  if (pwdInput.type === 'password') {
    pwdInput.type = 'text';
    eyeIcon.classList.remove('fa-eye');
    eyeIcon.classList.add('fa-eye-slash');
  } else {
    pwdInput.type = 'password';
    eyeIcon.classList.remove('fa-eye-slash');
    eyeIcon.classList.add('fa-eye');
  }
};

/**
 * Chuyển phiên làm việc về tài khoản khách (Sinh viên / Tra cứu)
 * Kích hoạt khi người dùng bấm "Đóng" trên modal đăng nhập hoặc hủy xác thực
 */
window.returnToGuestView = function(showToast = true) {
  const guestUser = (typeof window.getRoleUser === 'function')
    ? window.getRoleUser('student')
    : (window.STANDARD_ROLE_ACCOUNTS?.student || {
        id: 'USR-05',
        username: 'student',
        name: 'Sinh viên / Khách tra cứu',
        role: 'student',
        roleName: 'Sinh viên',
        avatar: '👨‍🎓',
        department: 'Khoa Toán - Tin, TNUS',
        status: 'active'
      });

  window.appState.currentUser = guestUser;
  window.saveStateToLocalStorage();
  window.updateUserUI();
  if (typeof window.applyRoleRestrictionsToUI === 'function') {
    window.applyRoleRestrictionsToUI();
  }
  if (typeof window.renderUserAccountsTable === 'function') {
    window.renderUserAccountsTable();
  }
  if (typeof window.updateUserKPIs === 'function') {
    window.updateUserKPIs();
  }
  if (typeof window.switchTab === 'function') {
    window.switchTab('schedule');
  }

  if (showToast && typeof Swal !== 'undefined') {
    const Toast = Swal.mixin({
      toast: true,
      position: 'top-end',
      showConfirmButton: false,
      timer: 2000,
      timerProgressBar: true
    });
    Toast.fire({
      icon: 'info',
      title: 'Đang ở giao diện Khách tra cứu (Sinh viên)'
    });
  }
};

/**
 * Mở hộp thoại Đăng nhập chuyên biệt cho từng vai trò tài khoản
 * (Quản lý phòng máy, Giảng viên, Quản trị viên, Sinh viên)
 * Giao diện tối giản, chuyên nghiệp, dễ nhìn, không rườm rà.
 * Khi đóng sẽ tự động chuyển về giao diện tài khoản khách (Sinh viên).
 */
window.openRoleLoginModal = function(roleParam, targetTab, prefillUsername = '') {
  const rawRole = (roleParam || 'lab_manager').toString().toLowerCase().trim();
  const aliasRoleMap = {
    'manager': 'lab_manager',
    'lab_manager': 'lab_manager',
    'qlpm': 'lab_manager',
    'qlphongmay': 'lab_manager',
    'quanly': 'lab_manager',
    'quanlyphongmay': 'lab_manager',
    'teacher': 'teacher',
    'giangvien': 'teacher',
    'gv': 'teacher',
    'staff': 'lab_manager',
    'lab_staff': 'lab_manager',
    'technician': 'lab_manager',
    'ktv': 'lab_manager',
    'ktvlab': 'lab_manager',
    'kythuat': 'lab_manager',
    'kythuatvien': 'lab_manager',
    'admin': 'admin',
    'quantri': 'admin',
    'quantrivien': 'admin',
    'phutm': 'admin',
    'student': 'student',
    'sinhvien': 'student',
    'sv': 'student',
    'khach': 'student'
  };

  const normRole = aliasRoleMap[rawRole] || (window.normalizeRole ? window.normalizeRole(rawRole) : rawRole);

  // BỎ HOÀN TOÀN CHỨC NĂNG ĐĂNG NHẬP Ở TÀI KHOẢN SINH VIÊN / KHÁCH TRA CỨU:
  // Sinh viên tra cứu tự do (Sơ đồ 2D, Lịch thực hành) không cần tài khoản hay mật khẩu
  if (normRole === 'student') {
    if (typeof window.returnToGuestView === 'function') {
      window.returnToGuestView(true);
    }
    if (targetTab && typeof window.switchTab === 'function') {
      window.switchTab(targetTab);
    }
    return;
  }

  const roleUiConfig = {
    lab_manager: {
      roleTitle: 'QUẢN LÝ PHÒNG MÁY',
      roleBadge: 'Quản lý phòng máy',
      themeColor: '#4f46e5',
      badgeClass: 'bg-indigo-50 text-indigo-700 border-indigo-200',
      iconClass: 'fa-desktop',
      destTab: targetTab || 'computers',
      destTabLabel: 'Quản lý Thiết bị (104 máy)'
    },
    teacher: {
      roleTitle: 'GIẢNG VIÊN',
      roleBadge: 'Giảng viên',
      themeColor: '#059669',
      badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200',
      iconClass: 'fa-chalkboard-user',
      destTab: targetTab || 'schedule',
      destTabLabel: 'Lịch Thi - Thực hành Phòng Máy'
    },
    admin: {
      roleTitle: 'QUẢN TRỊ VIÊN HỆ THỐNG',
      roleBadge: 'Toàn quyền',
      themeColor: '#2563eb',
      badgeClass: 'bg-blue-50 text-blue-700 border-blue-200',
      iconClass: 'fa-shield-halved',
      destTab: targetTab || 'dashboard',
      destTabLabel: 'Dashboard Tổng Quan'
    },
    student: {
      roleTitle: 'SINH VIÊN / TRA CỨU',
      roleBadge: 'Khách',
      themeColor: '#7c3aed',
      badgeClass: 'bg-purple-50 text-purple-700 border-purple-200',
      iconClass: 'fa-graduation-cap',
      destTab: targetTab || 'simulation',
      destTabLabel: 'Sơ Đồ 2D Trực Quan'
    }
  };

  const ui = roleUiConfig[normRole] || roleUiConfig['lab_manager'];
  let roleLoginSubmitted = false;

  // Lấy danh sách tài khoản thuộc vai trò này hiện có trong hệ thống (bao gồm tài khoản do Admin tạo mới)
  let roleUsers = (window.appState.users || []).filter(u => {
    const r = window.normalizeRole ? window.normalizeRole(u.role) : u.role;
    return r === normRole;
  });

  // Tự động đảm bảo luôn có tài khoản chuẩn của vai trò nếu danh sách tạm thời rỗng
  if (roleUsers.length === 0 && typeof STANDARD_ROLE_ACCOUNTS !== 'undefined' && STANDARD_ROLE_ACCOUNTS[normRole]) {
    const stdAcc = { ...STANDARD_ROLE_ACCOUNTS[normRole] };
    if (!window.appState.users.some(u => u.username === stdAcc.username || u.id === stdAcc.id)) {
      window.appState.users.push(stdAcc);
      if (typeof window.saveStateToLocalStorage === 'function') window.saveStateToLocalStorage();
    }
    roleUsers = [stdAcc];
  }

  // Tên đăng nhập lấy từ prefillUsername nếu được truyền vào từ link chia sẻ, hoặc ưu tiên tài khoản mới nhất
  let defaultUsername = (prefillUsername || '').replace(/^@+/, '');
  if (!defaultUsername && roleUsers.length > 0) {
    if (normRole === 'teacher') {
      defaultUsername = (roleUsers[roleUsers.length - 1].username || '').replace(/^@+/, '');
    } else if (normRole === 'lab_manager') {
      defaultUsername = (roleUsers[0].username || '').replace(/^@+/, '');
    }
  }
  const defaultPass = '';

  let userChipsHtml = '';
  // Bỏ phần hiển thị gợi ý tài khoản tại giao diện đăng nhập giảng viên và quản lý phòng máy theo yêu cầu
  if (normRole !== 'teacher' && normRole !== 'lab_manager' && roleUsers.length > 0) {
    const chips = roleUsers.map(u => {
      const uname = (u.username || '').replace(/^@+/, '');
      const uPass = u.initialPassword || 'Tnus@2026';
      return `<button type="button" class="btn-role-quick-user px-2 py-1 bg-white hover:bg-slate-100 text-slate-800 font-mono text-[11px] font-bold rounded-lg border border-slate-300 transition shadow-2xs inline-flex items-center gap-1.5 cursor-pointer" data-uname="${uname}" data-pass="${uPass}" title="Bấm để chọn tài khoản ${u.name}">
        <span>${u.avatar || '👤'}</span>
        <span style="color: ${ui.themeColor};" class="font-bold">@${uname}</span>
        <span class="text-[10px] text-slate-500 font-sans font-normal truncate max-w-[120px]">(${u.name})</span>
      </button>`;
    }).join('');

    userChipsHtml = `
      <div class="mt-2.5 p-2 bg-slate-50 border border-slate-200 rounded-lg text-left">
        <div class="text-[10px] font-bold text-slate-700 mb-1.5 flex items-center justify-between">
          <span><i class="fa-solid fa-users mr-1" style="color: ${ui.themeColor};"></i>Tài khoản ${ui.roleTitle} khả dụng (${roleUsers.length}):</span>
          <span class="text-[10px] font-normal" style="color: ${ui.themeColor};">Nhấp để điền nhanh</span>
        </div>
        <div class="flex flex-wrap gap-1.5">
          ${chips}
        </div>
      </div>
    `;
  }

  Swal.fire({
    width: '420px',
    padding: '1.25rem',
    backdrop: 'rgba(15, 23, 42, 0.85)',
    allowOutsideClick: false,
    allowEscapeKey: false,
    showConfirmButton: false,
    showCloseButton: false,
    html: `
      <div class="text-left select-none">
        <!-- Header gọn gàng, tinh tế -->
        <div class="flex items-center space-x-3 pb-3 border-b border-slate-100">
          <div class="w-11 h-11 rounded-2xl text-white flex items-center justify-center text-xl shadow-md shrink-0 border ${normRole === 'teacher' ? 'bg-gradient-to-br from-emerald-500 to-teal-700 border-emerald-400/30 shadow-emerald-950/30' : (normRole === 'lab_manager' ? 'bg-gradient-to-br from-indigo-500 to-blue-700 border-indigo-400/30 shadow-indigo-950/30' : 'border-blue-400/30 shadow-blue-950/30')}" style="${normRole !== 'teacher' && normRole !== 'lab_manager' ? `background: ${ui.themeColor};` : ''}">
            <i class="fa-solid ${ui.iconClass}"></i>
          </div>
          <div class="flex-1 min-w-0 pr-2">
            <div class="flex items-center justify-between gap-1">
              <h3 class="text-sm font-extrabold text-slate-900 tracking-tight uppercase">${normRole === 'teacher' ? 'GIẢNG VIÊN THỰC HÀNH' : (normRole === 'lab_manager' ? 'QUẢN LÝ PHÒNG MÁY' : ui.roleTitle)}</h3>
            </div>
            <p class="text-[11px] ${normRole === 'teacher' ? 'text-emerald-700' : (normRole === 'lab_manager' ? 'text-indigo-700' : 'text-blue-700')} font-semibold truncate">Khoa Toán - Tin • Trường ĐH Khoa học (TNUS)</p>
          </div>
        </div>

        <!-- Phân hệ đích -->
        <div class="mt-3 px-3 py-2 rounded-lg bg-slate-50 border border-slate-200 flex items-center justify-between text-xs">
          <span class="text-[11px] text-slate-600 font-medium flex items-center gap-1.5">
            <i class="fa-solid fa-arrow-right-to-bracket ${normRole === 'teacher' ? 'text-emerald-600' : (normRole === 'lab_manager' ? 'text-indigo-600' : 'text-blue-600')}"></i>
            Phân hệ đích:
          </span>
          <span class="text-[11px] font-bold ${normRole === 'teacher' ? 'text-emerald-800' : (normRole === 'lab_manager' ? 'text-indigo-800' : 'text-slate-800')} bg-white px-2 py-0.5 rounded border border-slate-200 shadow-2xs">
            ${normRole === 'teacher' ? 'Lịch Thực Hành & Giảng Dạy' : (normRole === 'lab_manager' ? 'Quản Lý Thiết Bị (104 máy)' : ui.destTabLabel)}
          </span>
        </div>

        ${userChipsHtml}

        <!-- Form nhập liệu chuyên nghiệp, gọn gàng -->
        <div class="space-y-3 mt-3">
          <div>
            <label class="block text-xs font-bold text-slate-700 mb-1 flex items-center justify-between">
              <span><i class="fa-solid fa-user text-slate-400 mr-1.5"></i>Tên đăng nhập</span>
              <span class="text-[10px] text-amber-700 font-semibold bg-amber-50 px-1.5 py-0.2 rounded border border-amber-200">
                Do Admin cấp
              </span>
            </label>
            <input type="text" id="role-login-username" value="${defaultUsername}" placeholder="Nhập tên đăng nhập do Quản trị viên cấp..." autocomplete="off" list="role-login-usernames-list"
              class="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg text-xs font-semibold text-slate-800 focus:bg-white focus:ring-2 ${normRole === 'teacher' ? 'focus:ring-emerald-500 focus:border-emerald-500' : 'focus:ring-indigo-500 focus:border-indigo-500'} focus:outline-none transition">
            <datalist id="role-login-usernames-list">
              ${roleUsers.map(u => `<option value="${(u.username || '').replace(/^@+/, '')}">${u.name}${u.department ? ' - ' + u.department : ''}</option>`).join('')}
            </datalist>
          </div>

          <div>
            <label class="block text-xs font-bold text-slate-700 mb-1 flex items-center justify-between">
              <span><i class="fa-solid fa-lock text-slate-400 mr-1.5"></i>Mật khẩu</span>
              <span class="text-[10px] text-amber-700 font-semibold bg-amber-50 px-1.5 py-0.2 rounded border border-amber-200">
                Do Admin cấp
              </span>
            </label>
            <div class="relative">
              <input type="password" id="role-login-password" value="${defaultPass}" placeholder="Nhập mật khẩu do Quản trị viên cấp..." autocomplete="off"
              class="w-full pl-3 pr-10 py-2 bg-slate-50 border border-slate-300 rounded-lg text-xs font-semibold text-slate-800 focus:bg-white focus:ring-2 ${normRole === 'teacher' ? 'focus:ring-emerald-500 focus:border-emerald-500' : 'focus:ring-indigo-500 focus:border-indigo-500'} focus:outline-none transition">
              <button type="button" onclick="window.toggleRoleLoginPasswordVisibility()" class="absolute inset-y-0 right-0 pr-3 flex items-center text-slate-400 hover:text-slate-600">
                <i id="role-login-pwd-eye" class="fa-solid fa-eye"></i>
              </button>
            </div>
          </div>

          <!-- Ghi chú bảo mật & hỗ trợ 1 dòng -->
          <div class="py-1.5 px-2.5 rounded-lg bg-amber-50/90 border border-amber-200/80 text-[11px] text-amber-900 flex items-center gap-1.5">
            <i class="fa-solid fa-shield-halved text-amber-600 shrink-0 text-xs"></i>
            <span>Liên hệ Admin ThS. Trịnh Minh Phú (<strong>0975.090.666</strong>) để cấp tài khoản.</span>
          </div>
        </div>

        <!-- Nút hành động chính: Đăng nhập toàn chiều rộng -->
        <div class="mt-4 pt-2 border-t border-slate-100">
          <button type="button" id="btn-role-login-submit" class="w-full py-2.5 px-4 text-white rounded-xl text-xs font-bold transition shadow-md flex items-center justify-center gap-2 cursor-pointer ${normRole === 'teacher' ? 'bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 shadow-emerald-950/20' : (normRole === 'lab_manager' ? 'bg-gradient-to-r from-indigo-600 to-blue-600 hover:from-indigo-500 hover:to-blue-500 shadow-indigo-950/20' : 'hover:opacity-95')}" style="${normRole !== 'teacher' && normRole !== 'lab_manager' ? `background: ${ui.themeColor};` : ''}">
            <i class="fa-solid fa-right-to-bracket"></i>
            <span>${normRole === 'teacher' ? 'Đăng Nhập Giảng Viên' : (normRole === 'lab_manager' ? 'Đăng Nhập Quản Lý Phòng Máy' : 'Đăng Nhập')}</span>
          </button>
        </div>

        <!-- Nút phụ quay về giao diện khách tra cứu -->
        <div class="mt-2.5 text-center">
          <button type="button" id="btn-role-login-guest" class="text-[11px] text-slate-500 hover:text-indigo-600 hover:underline font-semibold inline-flex items-center gap-1 transition">
            <i class="fa-solid fa-arrow-left"></i>
            <span>Quay về giao diện tài khoản khách (Sinh viên)</span>
          </button>
        </div>
      </div>
    `,
    didOpen: () => {
      const container = Swal.getContainer();
      const popup = Swal.getPopup();

      if (container) {
        container.style.backdropFilter = 'blur(16px)';
        container.style.webkitBackdropFilter = 'blur(16px)';

        if (normRole === 'teacher') {
          // BACKGROUND ĐỘC QUYỀN DÀNH CHO GIẢNG VIÊN: Không gian sư phạm công nghệ hiện đại TNUS
          container.style.background = 'radial-gradient(circle at 12% 15%, rgba(16, 185, 129, 0.28) 0%, transparent 45%), radial-gradient(circle at 88% 85%, rgba(13, 148, 136, 0.22) 0%, transparent 50%), radial-gradient(circle at 50% 50%, rgba(30, 58, 138, 0.25) 0%, transparent 65%), linear-gradient(145deg, #05141e 0%, #08222e 45%, #051821 100%)';

          let bgLayer = container.querySelector('#teacher-login-bg-layer');
          if (!bgLayer) {
            bgLayer = document.createElement('div');
            bgLayer.id = 'teacher-login-bg-layer';
            bgLayer.className = 'absolute inset-0 pointer-events-none flex flex-col justify-between p-4 sm:p-8 z-0 overflow-hidden select-none';
            bgLayer.innerHTML = `
              <!-- Tech Grid subtle background overlay -->
              <div class="absolute inset-0 opacity-[0.04]" style="background-image: linear-gradient(#10b981 1px, transparent 1px), linear-gradient(90deg, #10b981 1px, transparent 1px); background-size: 36px 36px;"></div>

              <!-- Ambient glowing light orbs -->
              <div class="absolute -top-20 -left-20 w-96 h-96 bg-emerald-500/20 rounded-full blur-3xl pointer-events-none"></div>
              <div class="absolute -bottom-20 -right-20 w-96 h-96 bg-teal-500/20 rounded-full blur-3xl pointer-events-none"></div>
              <div class="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[650px] h-[650px] bg-emerald-600/10 rounded-full blur-3xl pointer-events-none"></div>

              <!-- TOP BRANDING BAR -->
              <div class="relative z-10 w-full max-w-6xl mx-auto flex items-center justify-between border-b border-emerald-500/20 pb-4">
                <div class="flex items-center space-x-3.5">
                  <div class="w-11 h-11 rounded-2xl bg-gradient-to-br from-emerald-500 to-teal-700 text-white flex items-center justify-center text-xl shadow-lg shadow-emerald-950/50 border border-emerald-400/30">
                    <i class="fa-solid fa-graduation-cap"></i>
                  </div>
                  <div>
                    <div class="text-[11px] sm:text-xs uppercase tracking-widest font-black text-emerald-400">Khoa Toán - Tin • Trường Đại học Khoa học (TNUS)</div>
                    <div class="text-sm sm:text-base font-extrabold text-white tracking-tight">CỔNG ĐĂNG NHẬP GIẢNG VIÊN • VẬN HÀNH PHÒNG MÁY</div>
                  </div>
                </div>
                <div class="hidden md:flex items-center space-x-2 text-xs text-emerald-300 bg-emerald-950/70 px-3.5 py-1.5 rounded-full border border-emerald-500/30 backdrop-blur-md">
                  <span class="w-2 h-2 rounded-full bg-emerald-400 animate-pulse"></span>
                  <span class="font-semibold">Hệ thống Giảng dạy Thực hành Online</span>
                </div>
              </div>

              <!-- MIDDLE FLANKING BADGES (Desktop) -->
              <div class="relative z-10 w-full max-w-6xl mx-auto hidden lg:grid grid-cols-2 gap-8 items-center px-2">
                <!-- Cột bên trái modal -->
                <div class="space-y-3.5 max-w-xs text-left">
                  <div class="p-3.5 rounded-2xl bg-slate-900/70 border border-emerald-500/25 backdrop-blur-md shadow-xl space-y-1">
                    <div class="text-[11px] font-bold text-emerald-400 uppercase tracking-wider flex items-center gap-1.5">
                      <i class="fa-solid fa-calendar-check"></i>
                      <span>Lịch Giảng Dạy Chính Khóa</span>
                    </div>
                    <p class="text-xs text-slate-300 leading-relaxed">Đăng ký ca học, mở ca thực hành và xác nhận trả phòng trực tiếp tại 4 phòng máy Nhà A1.</p>
                  </div>
                  <div class="p-3.5 rounded-2xl bg-slate-900/70 border border-teal-500/25 backdrop-blur-md shadow-xl space-y-1">
                    <div class="text-[11px] font-bold text-teal-400 uppercase tracking-wider flex items-center gap-1.5">
                      <i class="fa-solid fa-tower-broadcast"></i>
                      <span>Phát Bài Giảng UDP Multicast</span>
                    </div>
                    <p class="text-xs text-slate-300 leading-relaxed">Truyền màn hình bài giảng & đề thi trực tuyến đồng thời đến toàn bộ máy trạm sinh viên.</p>
                  </div>
                </div>

                <!-- Cột bên phải modal -->
                <div class="space-y-3.5 max-w-xs ml-auto text-right">
                  <div class="p-3.5 rounded-2xl bg-slate-900/70 border border-emerald-500/25 backdrop-blur-md shadow-xl space-y-1">
                    <div class="text-[11px] font-bold text-emerald-400 uppercase tracking-wider flex items-center justify-end gap-1.5">
                      <span>Quản Lý Màn Hình Sinh Viên</span>
                      <i class="fa-solid fa-lock"></i>
                    </div>
                    <p class="text-xs text-slate-300 leading-relaxed">Khóa / Mở màn hình tập trung cho sinh viên khi giảng viên truyền đạt kiến thức trọng tâm.</p>
                  </div>
                  <div class="p-3.5 rounded-2xl bg-slate-900/70 border border-amber-500/25 backdrop-blur-md shadow-xl space-y-1">
                    <div class="text-[11px] font-bold text-amber-400 uppercase tracking-wider flex items-center justify-end gap-1.5">
                      <span>Gửi Phiếu Báo Hỏng Trực Tiếp</span>
                      <i class="fa-solid fa-triangle-exclamation"></i>
                    </div>
                    <p class="text-xs text-slate-300 leading-relaxed">Gửi phiếu báo hỏng máy ngay trong giờ giảng dạy để Cán bộ Kỹ thuật tiếp nhận xử lý.</p>
                  </div>
                </div>
              </div>

              <!-- BOTTOM FOOTER BAR -->
              <div class="relative z-10 w-full max-w-6xl mx-auto flex flex-col sm:flex-row items-center justify-between border-t border-emerald-500/20 pt-3 text-[11px] text-slate-400 gap-2">
                <div class="flex items-center space-x-2">
                  <i class="fa-solid fa-shield-halved text-emerald-400"></i>
                  <span>Phòng Máy Tính Thực Hành TNUS • <strong>Khoa Toán - Tin, Trường Đại học Khoa học</strong></span>
                </div>
                <div class="flex items-center space-x-1.5 text-emerald-300/90 font-medium">
                  <i class="fa-solid fa-headset text-emerald-400"></i>
                  <span>Quản trị viên hỗ trợ: <strong>ThS. Trịnh Minh Phú (0975.090.666)</strong></span>
                </div>
              </div>
            `;
            container.insertBefore(bgLayer, container.firstChild);
          }
        } else if (normRole === 'lab_manager') {
          container.style.background = 'radial-gradient(circle at 12% 15%, rgba(99, 102, 241, 0.32) 0%, transparent 45%), radial-gradient(circle at 88% 85%, rgba(59, 130, 246, 0.26) 0%, transparent 50%), radial-gradient(circle at 50% 50%, rgba(67, 56, 202, 0.22) 0%, transparent 65%), linear-gradient(145deg, #070d24 0%, #0d1538 45%, #080f2b 100%)';

          let bgLayer = container.querySelector('#lab-manager-login-bg-layer');
          if (!bgLayer) {
            bgLayer = document.createElement('div');
            bgLayer.id = 'lab-manager-login-bg-layer';
            bgLayer.className = 'absolute inset-0 pointer-events-none flex flex-col justify-between p-4 sm:p-8 z-0 overflow-hidden select-none';
            bgLayer.innerHTML = `
              <!-- Tech Grid subtle background overlay -->
              <div class="absolute inset-0 opacity-[0.04]" style="background-image: linear-gradient(#6366f1 1px, transparent 1px), linear-gradient(90deg, #6366f1 1px, transparent 1px); background-size: 36px 36px;"></div>

              <!-- Ambient glowing light orbs -->
              <div class="absolute -top-20 -left-20 w-96 h-96 bg-indigo-500/20 rounded-full blur-3xl pointer-events-none"></div>
              <div class="absolute -bottom-20 -right-20 w-96 h-96 bg-blue-500/20 rounded-full blur-3xl pointer-events-none"></div>
              <div class="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[650px] h-[650px] bg-indigo-600/10 rounded-full blur-3xl pointer-events-none"></div>

              <!-- TOP BRANDING BAR -->
              <div class="relative z-10 w-full max-w-6xl mx-auto flex items-center justify-between border-b border-indigo-500/20 pb-4">
                <div class="flex items-center space-x-3.5">
                  <div class="w-11 h-11 rounded-2xl bg-gradient-to-br from-indigo-500 to-blue-700 text-white flex items-center justify-center text-xl shadow-lg shadow-indigo-950/50 border border-indigo-400/30">
                    <i class="fa-solid fa-network-wired"></i>
                  </div>
                  <div>
                    <div class="text-[11px] sm:text-xs uppercase tracking-widest font-black text-indigo-400">Khoa Toán - Tin • Trường Đại học Khoa học (TNUS)</div>
                    <div class="text-sm sm:text-base font-extrabold text-white tracking-tight">CỔNG ĐĂNG NHẬP CÁN BỘ QUẢN LÝ PHÒNG MÁY</div>
                  </div>
                </div>
                <div class="hidden md:flex items-center space-x-2 text-xs text-indigo-300 bg-indigo-950/70 px-3.5 py-1.5 rounded-full border border-indigo-500/30 backdrop-blur-md">
                  <span class="w-2 h-2 rounded-full bg-indigo-400 animate-pulse"></span>
                  <span class="font-semibold">Trung Tâm Điều Hành 104 Máy Trạm (PM1 - PM4)</span>
                </div>
              </div>

              <!-- MIDDLE FLANKING BADGES (Desktop) -->
              <div class="relative z-10 w-full max-w-6xl mx-auto hidden lg:grid grid-cols-2 gap-8 items-center px-2">
                <!-- Cột bên trái modal -->
                <div class="space-y-3.5 max-w-xs text-left">
                  <div class="p-3.5 rounded-2xl bg-slate-900/70 border border-indigo-500/25 backdrop-blur-md shadow-xl space-y-1">
                    <div class="text-[11px] font-bold text-indigo-400 uppercase tracking-wider flex items-center gap-1.5">
                      <i class="fa-solid fa-desktop"></i>
                      <span>Vận Hành 104 Máy Trạm</span>
                    </div>
                    <p class="text-xs text-slate-300 leading-relaxed">Giám sát trực quan trạng thái phần cứng, kết nối mạng LAN và hiện trạng 4 phòng thực hành tại Nhà A1.</p>
                  </div>
                  <div class="p-3.5 rounded-2xl bg-slate-900/70 border border-blue-500/25 backdrop-blur-md shadow-xl space-y-1">
                    <div class="text-[11px] font-bold text-blue-400 uppercase tracking-wider flex items-center gap-1.5">
                      <i class="fa-solid fa-bolt-lightning"></i>
                      <span>Bật Nguồn WOL Tuần Tự</span>
                    </div>
                    <p class="text-xs text-slate-300 leading-relaxed">Kích hoạt nguồn đồng loạt từ xa thông minh với thuật toán giãn cách chống quá tải và sụt áp lưới điện.</p>
                  </div>
                </div>

                <!-- Cột bên phải modal -->
                <div class="space-y-3.5 max-w-xs ml-auto text-right">
                  <div class="p-3.5 rounded-2xl bg-slate-900/70 border border-indigo-500/25 backdrop-blur-md shadow-xl space-y-1">
                    <div class="text-[11px] font-bold text-indigo-400 uppercase tracking-wider flex items-center justify-end gap-1.5">
                      <span>Điều Phối & Duyệt Lịch Học</span>
                      <i class="fa-solid fa-calendar-check"></i>
                    </div>
                    <p class="text-xs text-slate-300 leading-relaxed">Kiểm duyệt, xếp lịch và điều phối ca thực hành phòng máy theo tiến độ đào tạo các bộ môn.</p>
                  </div>
                  <div class="p-3.5 rounded-2xl bg-slate-900/70 border border-amber-500/25 backdrop-blur-md shadow-xl space-y-1">
                    <div class="text-[11px] font-bold text-amber-400 uppercase tracking-wider flex items-center justify-end gap-1.5">
                      <span>Bảo Trì & Quản Lý Sự Cố</span>
                      <i class="fa-solid fa-wrench"></i>
                    </div>
                    <p class="text-xs text-slate-300 leading-relaxed">Tiếp nhận phiếu báo hỏng, theo dõi tiến độ sửa chữa thiết bị và nghiệm thu vật tư máy tính.</p>
                  </div>
                </div>
              </div>

              <!-- BOTTOM FOOTER BAR -->
              <div class="relative z-10 w-full max-w-6xl mx-auto flex flex-col sm:flex-row items-center justify-between border-t border-indigo-500/20 pt-3 text-[11px] text-slate-400 gap-2">
                <div class="flex items-center space-x-2">
                  <i class="fa-solid fa-shield-halved text-indigo-400"></i>
                  <span>Phòng Máy Tính Thực Hành TNUS • <strong>Tổ Quản Trị Phòng Máy, Khoa Toán - Tin</strong></span>
                </div>
                <div class="flex items-center space-x-1.5 text-indigo-300/90 font-medium">
                  <i class="fa-solid fa-headset text-indigo-400"></i>
                  <span>Quản trị viên hỗ trợ: <strong>ThS. Trịnh Minh Phú (0975.090.666)</strong></span>
                </div>
              </div>
            `;
            container.insertBefore(bgLayer, container.firstChild);
          }
        } else {
          container.style.background = 'radial-gradient(circle at 15% 15%, rgba(37, 99, 235, 0.28) 0%, transparent 45%), radial-gradient(circle at 85% 85%, rgba(79, 70, 229, 0.22) 0%, transparent 50%), linear-gradient(145deg, #091224 0%, #0e1e3b 45%, #0a1326 100%)';
        }
      }

      if (popup) {
        popup.style.position = 'relative';
        popup.style.zIndex = '10';
        popup.style.borderRadius = '1.25rem';
        if (normRole === 'teacher') {
          popup.style.boxShadow = '0 25px 60px -15px rgba(0, 0, 0, 0.7), 0 0 0 1px rgba(16, 185, 129, 0.35)';
          popup.style.border = '1px solid rgba(16, 185, 129, 0.3)';
        } else if (normRole === 'lab_manager') {
          popup.style.boxShadow = '0 25px 60px -15px rgba(0, 0, 0, 0.75), 0 0 0 1px rgba(99, 102, 241, 0.45), 0 0 45px -10px rgba(79, 70, 229, 0.35)';
          popup.style.border = '1px solid rgba(129, 140, 248, 0.4)';
        } else {
          popup.style.boxShadow = '0 25px 60px -15px rgba(0, 0, 0, 0.7), 0 0 0 1px rgba(99, 102, 241, 0.35)';
          popup.style.border = '1px solid rgba(99, 102, 241, 0.3)';
        }
      }
      const uInput = document.getElementById('role-login-username');
      const pInput = document.getElementById('role-login-password');
      if (uInput) {
        uInput.value = defaultUsername || '';
        if (defaultUsername) {
          if (pInput) {
            pInput.value = '';
            pInput.focus();
          }
        } else {
          uInput.focus();
        }
        uInput.addEventListener('input', () => {
          if (typeof Swal.resetValidationMessage === 'function') Swal.resetValidationMessage();
        });
      }
      if (pInput) {
        if (!defaultUsername) pInput.value = '';
        pInput.addEventListener('input', () => {
          if (typeof Swal.resetValidationMessage === 'function') Swal.resetValidationMessage();
        });
      }

      // Kết nối các nút điền nhanh tài khoản khả dụng
      document.querySelectorAll('.btn-role-quick-user').forEach(btn => {
        btn.addEventListener('click', () => {
          if (uInput) uInput.value = btn.dataset.uname;
          if (pInput) pInput.value = btn.dataset.pass;
          if (uInput) uInput.focus();
          if (typeof Swal.resetValidationMessage === 'function') Swal.resetValidationMessage();
        });
      });

      const doSubmit = () => {
        if (roleLoginSubmitted) return;
        const u = uInput ? uInput.value.trim() : '';
        const p = pInput ? pInput.value : '';
        if (!u) {
          Swal.showValidationMessage('Vui lòng nhập tên đăng nhập!');
          if (uInput) uInput.focus();
          return;
        }
        if (!p) {
          Swal.showValidationMessage('Vui lòng nhập mật khẩu!');
          if (pInput) pInput.focus();
          return;
        }

        // Cơ chế kiểm tra trực tiếp ngay trên modal: cho phép thử lại ngay mà không bị đóng modal (áp dụng đồng bộ mọi vai trò)
        const cleanU = u.toLowerCase().replace(/^@+/, '').trim();

        // Bản đồ bí danh các vai trò tài khoản để nhận dạng linh hoạt mọi từ khóa đăng nhập
        const aliasMap = {
          // Quản lý phòng máy
          'linhtt': 'linhtt',
          'linh': 'linhtt',
          'qlphongmay': 'linhtt',
          'qlpm': 'linhtt',
          'manager': 'linhtt',
          'lab_manager': 'linhtt',
          'quanly': 'linhtt',
          'quanlyphongmay': 'linhtt',

          // Giảng viên
          'giangvien': 'giangvien',
          'teacher': 'giangvien',
          'gv': 'giangvien',

          // Sinh viên / Khách
          'student': 'student',
          'sinhvien': 'student',
          'sv': 'student',
          'khach': 'student',

          // Quản trị viên
          'admin': 'admin',
          'quantri': 'admin',
          'quantrivien': 'admin',
          'phutm': 'admin'
        };

        const targetAlias = aliasMap[cleanU] || cleanU;
        const unaccent = (s) => (s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').toLowerCase().trim();
        const cleanTermUnaccent = unaccent(cleanU);

        // 1. Tìm chính xác theo Username, ID, Email trong appState.users
        let matchUser = (window.appState.users || []).find(user => {
          const uName = (user.username || '').toLowerCase().replace(/^@+/, '');
          const uId = (user.id || '').toLowerCase();
          const uEmail = (user.email || '').toLowerCase();
          return (uName === cleanU || uName === targetAlias || uId === cleanU || uEmail === cleanU);
        });

        // 1.1 Tìm linh hoạt theo Họ và Tên (bỏ chức danh ThS, TS, PGS, GS, CN, KS và so sánh cả có dấu lẫn không dấu)
        if (!matchUser) {
          matchUser = (window.appState.users || []).find(user => {
            if (!user.name) return false;
            const nLower = user.name.toLowerCase().trim();
            const nNoTitle = nLower.replace(/^(ths|ts|pgs|gs|cn|ks)\.?\s+/i, '').trim();
            const nUnaccent = unaccent(user.name);
            const nNoTitleUnaccent = unaccent(nNoTitle);
            return (
              nLower === cleanU || 
              nNoTitle === cleanU || 
              nUnaccent === cleanTermUnaccent || 
              nNoTitleUnaccent === cleanTermUnaccent
            );
          });
        }

        // 1.2 Nếu người dùng nhập từ khóa vai trò ("teacher", "giangvien", "gv") tại phân hệ Giảng viên
        if (!matchUser && (normRole === 'teacher') && (cleanU === 'teacher' || cleanU === 'giangvien' || cleanU === 'gv')) {
          const teachers = (window.appState.users || []).filter(user => {
            const r = window.normalizeRole ? window.normalizeRole(user.role) : user.role;
            return r === 'teacher' && (user.status || 'active') === 'active';
          });
          if (teachers.length > 0) {
            matchUser = teachers.find(t => (t.username || '').toLowerCase().replace(/^@+/, '') === cleanU) || teachers[teachers.length - 1];
          }
        }

        // 1.3 Nếu người dùng nhập từ khóa vai trò ("manager", "qlpm", "lab_manager", "quanly") tại phân hệ Quản lý phòng máy
        if (!matchUser && (normRole === 'lab_manager') && (cleanU === 'manager' || cleanU === 'qlpm' || cleanU === 'lab_manager' || cleanU === 'quanly' || cleanU === 'linhtt' || cleanU === 'linh')) {
          const managers = (window.appState.users || []).filter(user => {
            const r = window.normalizeRole ? window.normalizeRole(user.role) : user.role;
            return r === 'lab_manager' && (user.status || 'active') === 'active';
          });
          if (managers.length > 0) {
            matchUser = managers[0];
          }
        }

        // 1.4 Nếu chưa có trong danh sách lưu cục bộ nhưng khớp với tài khoản chuẩn hệ thống
        if (!matchUser) {
          const standards = (typeof STANDARD_ROLE_ACCOUNTS !== 'undefined') ? STANDARD_ROLE_ACCOUNTS : (window.STANDARD_ROLE_ACCOUNTS || {});
          if (standards && standards[normRole]) {
            const stdAcc = standards[normRole];
            const stdUsername = (stdAcc.username || '').toLowerCase();
            const stdId = (stdAcc.id || '').toLowerCase();
            const stdEmail = (stdAcc.email || '').toLowerCase();
            if (cleanU === stdUsername || targetAlias === stdUsername || cleanU === stdId || cleanU === stdEmail || 
                (normRole === 'lab_manager' && (cleanU === 'manager' || cleanU === 'qlpm' || cleanU === 'quanly' || cleanU === 'linhtt' || cleanU === 'linh')) ||
                (normRole === 'teacher' && (cleanU === 'teacher' || cleanU === 'giangvien' || cleanU === 'gv'))) {
              matchUser = { ...stdAcc };
              if (!window.appState.users.some(usr => usr.username === matchUser.username || usr.id === matchUser.id)) {
                window.appState.users.push(matchUser);
                if (typeof window.saveStateToLocalStorage === 'function') window.saveStateToLocalStorage();
              }
            }
          }
        }

        if (!matchUser) {
          Swal.showValidationMessage(`Tên đăng nhập "${u}" không đúng hoặc chưa được Admin cấp! Vui lòng thử lại.`);
          if (uInput) {
            uInput.focus();
            uInput.select();
          }
          return;
        }

        const userNormRole = window.normalizeRole ? window.normalizeRole(matchUser.role) : matchUser.role;
        if (userNormRole !== normRole) {
          const roleLabels = {
            admin: 'Quản trị viên',
            lab_manager: 'Quản lý phòng máy',
            teacher: 'Giảng viên',
            student: 'Sinh viên'
          };
          Swal.showValidationMessage(`Tài khoản @${matchUser.username} thuộc vai trò ${roleLabels[userNormRole] || matchUser.roleName || userNormRole}, vui lòng đăng nhập tại phân hệ tương ứng!`);
          if (uInput) {
            uInput.focus();
            uInput.select();
          }
          return;
        }

        if (matchUser.status === 'locked') {
          Swal.showValidationMessage(`Tài khoản @${matchUser.username} đang bị khóa an toàn! Vui lòng liên hệ Admin.`);
          return;
        }

        // Kiểm tra mật khẩu
        const verifyFn = (typeof window.verifyPassword === 'function') ? window.verifyPassword : null;
        const cleanP = (p || '').trim();
        const isMatch = verifyFn 
          ? verifyFn(cleanP, matchUser) 
          : (cleanP.toLowerCase() === 'tnus@2026' || 
             cleanP === 'Tnus@Admin2026' ||
             (matchUser.initialPassword && (cleanP === matchUser.initialPassword.trim()))
            );

        if (!isMatch) {
          matchUser.failedLogins = (matchUser.failedLogins || 0) + 1;
          const remaining = 5 - matchUser.failedLogins;
          window.saveStateToLocalStorage();

          if (matchUser.failedLogins >= 5) {
            matchUser.status = 'locked';
            window.saveStateToLocalStorage();
            window.logUserActivity('Khóa tài khoản tự động', `Tài khoản ${matchUser.name} (@${matchUser.username}) bị khóa do nhập sai mật khẩu 5 lần.`, 'users', 'BLOCKED');
            Swal.fire({
              icon: 'error',
              title: 'TÀI KHOẢN ĐÃ BỊ TỰ ĐỘNG KHÓA',
              html: `
                <div class="text-left text-xs space-y-2">
                  <p class="text-rose-600 font-bold">Cảnh báo an ninh: Nhập sai mật khẩu quá 5 lần liên tiếp!</p>
                  <p>Hệ thống đã tự động khóa tài khoản <strong>${matchUser.name}</strong> để bảo vệ dữ liệu.</p>
                  <p class="text-slate-500">Liên hệ Quản trị viên ThS. Trịnh Minh Phú (0975.090.666) để mở khóa.</p>
                </div>
              `,
              confirmButtonColor: '#2563eb'
            });
            return;
          }

          Swal.showValidationMessage(`Mật khẩu không chính xác! Bạn còn ${remaining} lần thử trước khi tài khoản bị khóa.`);
          if (pInput) {
            pInput.value = '';
            pInput.focus();
          }
          return;
        }

        roleLoginSubmitted = true;
        window.handleLoginSubmit(u, p, targetTab || ui.destTab, normRole);
      };

      const btnSubmit = document.getElementById('btn-role-login-submit');
      if (btnSubmit) btnSubmit.addEventListener('click', doSubmit);

      if (pInput) {
        pInput.addEventListener('keypress', (e) => {
          if (e.key === 'Enter') doSubmit();
        });
      }
      if (uInput) {
        uInput.addEventListener('keypress', (e) => {
          if (e.key === 'Enter') {
            if (pInput) pInput.focus();
          }
        });
      }

      // Xử lý nút Quay về khách:
      const handleCloseToGuest = () => {
        roleLoginSubmitted = false;
        Swal.close();
        window.returnToGuestView(true);
      };

      const btnGuest = document.getElementById('btn-role-login-guest');
      if (btnGuest) btnGuest.addEventListener('click', handleCloseToGuest);
    }
  }).then(result => {
    // Nếu người dùng đã submit đăng nhập, không can thiệp hoàn tác
    if (roleLoginSubmitted) return;

    // Chỉ khi người dùng chủ động đóng modal quay về giao diện khách
    const curUser = window.appState.currentUser;
    const curRole = window.normalizeRole ? window.normalizeRole(curUser?.role) : (curUser?.role || 'student');
    if (!curUser || curRole === 'student') {
      window.returnToGuestView(false);
    }
  });
};

/**
 * Mở hộp thoại Đăng nhập hệ thống chung (Login Modal)
 * Giao diện gọn gàng, tinh tế, đóng thì quay về giao diện tài khoản khách
 */
window.openLoginModal = function() {
  let generalLoginSubmitted = false;

  Swal.fire({
    width: '420px',
    padding: '1.25rem',
    backdrop: 'rgba(15, 23, 42, 0.85)',
    allowOutsideClick: false,
    allowEscapeKey: false,
    showConfirmButton: false,
    showCloseButton: false,
    html: `
      <div class="text-left select-none text-xs">
        <div class="flex items-center space-x-3 pb-3 border-b border-slate-100">
          <div class="w-10 h-10 rounded-xl bg-blue-600 text-white flex items-center justify-center text-lg shadow-sm shrink-0">
            <i class="fa-solid fa-shield-halved"></i>
          </div>
          <div class="flex-1 min-w-0 pr-4">
            <h3 class="text-sm font-extrabold text-slate-900 uppercase tracking-tight">Đăng Nhập Hệ Thống</h3>
            <p class="text-[11px] text-blue-700 font-semibold truncate">Khoa Toán - Tin • Trường ĐH Khoa học (TNUS)</p>
          </div>
        </div>

        <div class="space-y-3 mt-3">
          <div>
            <label class="block text-xs font-bold text-slate-700 mb-1 flex items-center justify-between">
              <span><i class="fa-solid fa-user text-slate-400 mr-1.5"></i>Tên đăng nhập</span>
              <span class="text-[10px] text-amber-700 font-semibold bg-amber-50 px-1.5 py-0.2 rounded border border-amber-200">
                Do Admin cấp
              </span>
            </label>
            <input type="text" id="login-username" value="" placeholder="Nhập tên đăng nhập do Quản trị viên cấp..." autocomplete="off"
              class="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg text-xs font-semibold text-slate-800 focus:bg-white focus:ring-2 focus:ring-blue-500 focus:border-blue-500 focus:outline-none transition">
          </div>

          <div>
            <label class="block text-xs font-bold text-slate-700 mb-1 flex items-center justify-between">
              <span><i class="fa-solid fa-lock text-slate-400 mr-1.5"></i>Mật khẩu</span>
              <span class="text-[10px] text-amber-700 font-semibold bg-amber-50 px-1.5 py-0.2 rounded border border-amber-200">
                Do Admin cấp
              </span>
            </label>
            <div class="relative">
              <input type="password" id="login-password" value="" placeholder="Nhập mật khẩu do Quản trị viên cấp..." autocomplete="off"
                class="w-full pl-3 pr-10 py-2 bg-slate-50 border border-slate-300 rounded-lg text-xs font-semibold text-slate-800 focus:bg-white focus:ring-2 focus:ring-blue-500 focus:border-blue-500 focus:outline-none transition">
              <button type="button" onclick="window.toggleLoginPasswordVisibility()" class="absolute inset-y-0 right-0 pr-3 flex items-center text-slate-400 hover:text-slate-600">
                <i id="login-pwd-eye" class="fa-solid fa-eye"></i>
              </button>
            </div>
          </div>

          <div class="py-1.5 px-2.5 rounded-lg bg-amber-50/90 border border-amber-200/80 text-[11px] text-amber-900 flex items-center gap-1.5">
            <i class="fa-solid fa-shield-halved text-amber-600 shrink-0 text-xs"></i>
            <span>Liên hệ Admin ThS. Trịnh Minh Phú (<strong>0975.090.666</strong>) để cấp tài khoản.</span>
          </div>
        </div>

        <!-- Nút hành động chính: Đăng nhập toàn chiều rộng -->
        <div class="mt-4 pt-2 border-t border-slate-100">
          <button type="button" id="btn-login-submit" class="w-full py-2.5 px-4 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-bold transition shadow-xs flex items-center justify-center gap-1.5">
            <i class="fa-solid fa-right-to-bracket"></i>
            <span>Đăng Nhập</span>
          </button>
        </div>

        <div class="mt-2.5 text-center">
          <button type="button" id="btn-login-guest" class="text-[11px] text-slate-500 hover:text-blue-600 hover:underline font-semibold inline-flex items-center gap-1 transition">
            <i class="fa-solid fa-arrow-left"></i>
            <span>Quay về giao diện tài khoản khách (Sinh viên)</span>
          </button>
        </div>
      </div>
    `,
    didOpen: () => {
      const uInput = document.getElementById('login-username');
      const pInput = document.getElementById('login-password');
      if (uInput) uInput.focus();

      const doSubmit = () => {
        if (generalLoginSubmitted) return;
        const u = uInput ? uInput.value.trim() : '';
        const p = pInput ? pInput.value : '';
        if (!u) {
          Swal.showValidationMessage('Vui lòng nhập tên đăng nhập!');
          return;
        }
        if (!p) {
          Swal.showValidationMessage('Vui lòng nhập mật khẩu!');
          return;
        }
        generalLoginSubmitted = true;
        window.handleLoginSubmit(u, p);
      };

      const btnSubmit = document.getElementById('btn-login-submit');
      if (btnSubmit) btnSubmit.addEventListener('click', doSubmit);

      if (pInput) {
        pInput.addEventListener('keypress', (e) => {
          if (e.key === 'Enter') doSubmit();
        });
      }
      if (uInput) {
        uInput.addEventListener('keypress', (e) => {
          if (e.key === 'Enter') {
            if (pInput) pInput.focus();
          }
        });
      }

      const handleCloseToGuest = () => {
        generalLoginSubmitted = false;
        Swal.close();
        window.returnToGuestView(true);
      };

      const btnGuest = document.getElementById('btn-login-guest');
      if (btnGuest) btnGuest.addEventListener('click', handleCloseToGuest);
    }
  }).then(result => {
    if (generalLoginSubmitted) return;
    const curUser = window.appState.currentUser;
    const curRole = window.normalizeRole ? window.normalizeRole(curUser?.role) : curUser?.role;
    if (!curUser || curRole === 'student') {
      window.returnToGuestView(false);
    }
  });
};

/**
 * Ẩn / hiện mật khẩu trong modal đăng nhập
 */
window.toggleLoginPasswordVisibility = function() {
  const pwdInput = document.getElementById('login-password');
  const eyeIcon = document.getElementById('login-pwd-eye');
  if (!pwdInput || !eyeIcon) return;
  if (pwdInput.type === 'password') {
    pwdInput.type = 'text';
    eyeIcon.classList.remove('fa-eye');
    eyeIcon.classList.add('fa-eye-slash');
  } else {
    pwdInput.type = 'password';
    eyeIcon.classList.remove('fa-eye-slash');
    eyeIcon.classList.add('fa-eye');
  }
};

/**
 * Điền nhanh thông tin tài khoản demo
 */
window.quickFillLogin = function(username, password) {
  const uInput = document.getElementById('login-username');
  const pInput = document.getElementById('login-password');
  if (uInput) uInput.value = username;
  if (pInput) pInput.value = password;
};

/**
 * Xử lý xác thực đăng nhập tài khoản (Quản lý phòng máy, Giảng viên, Admin, Sinh viên)
 * Cơ chế bảo mật: Chỉ cho phép đăng nhập tài khoản do Admin tạo thuộc đúng vai trò
 */
window.handleLoginSubmit = function(username, password, explicitTargetTab = null, requiredRole = null) {
  if (!username) {
    Swal.fire({
      icon: 'warning',
      title: 'Thiếu tên đăng nhập',
      text: 'Vui lòng nhập tên đăng nhập để tiếp tục.',
      confirmButtonColor: '#2563eb'
    });
    return;
  }

  const rawTerm = (username || '').trim();
  const cleanTerm = rawTerm.toLowerCase().replace(/^@+/, '');

  // Sinh viên / Khách tra cứu tự do không cần đăng nhập
  if (cleanTerm === 'student' || cleanTerm === 'sinhvien' || cleanTerm === 'khach' || cleanTerm === 'sv') {
    if (typeof window.returnToGuestView === 'function') {
      window.returnToGuestView(true);
    }
    if (explicitTargetTab && typeof window.switchTab === 'function') {
      window.switchTab(explicitTargetTab);
    }
    return;
  }

  // Bản đồ bí danh các vai trò tài khoản để nhận dạng linh hoạt mọi từ khóa
  const aliasMap = {
    // Quản lý phòng máy
    'linhtt': 'linhtt',
    'linh': 'linhtt',
    'qlphongmay': 'linhtt',
    'qlpm': 'linhtt',
    'manager': 'linhtt',
    'lab_manager': 'linhtt',
    'quanly': 'linhtt',
    'quanlyphongmay': 'linhtt',

    // Giảng viên
    'giangvien': 'giangvien',
    'teacher': 'giangvien',
    'gv': 'giangvien',
    
    // Sinh viên / Khách
    'student': 'student',
    'sinhvien': 'student',
    'sv': 'student',
    'khach': 'student',
    'guest': 'student',
    
    // Quản trị viên
    'admin': 'admin',
    'quantri': 'admin',
    'quantrivien': 'admin',
    'phutm': 'admin'
  };

  const lookupKey = aliasMap[cleanTerm];

  // 1. Tìm chính xác trong appState.users (ưu tiên hàng đầu tài khoản do Admin tạo mới!)
  let user = (window.appState.users || []).find(u => 
    (u.username && u.username.toLowerCase().replace(/^@+/, '') === cleanTerm) ||
    (u.id && u.id.toLowerCase() === cleanTerm) ||
    (u.email && u.email.toLowerCase() === cleanTerm) ||
    (u.name && u.name.toLowerCase().trim() === cleanTerm)
  );

  // 1.1 Tìm kiếm linh hoạt theo họ tên bỏ học hàm/học vị (ThS, TS, PGS, GS,...) hoặc không dấu
  if (!user) {
    const unaccent = (s) => (s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').toLowerCase().trim();
    const cleanTermUnaccent = unaccent(cleanTerm);
    user = (window.appState.users || []).find(u => {
      if (!u.name) return false;
      const nLower = u.name.toLowerCase().trim();
      const nNoTitle = nLower.replace(/^(ths|ts|pgs|gs|cn|ks)\.?\s+/i, '').trim();
      const nUnaccent = unaccent(u.name);
      const nNoTitleUnaccent = unaccent(nNoTitle);
      return nNoTitle === cleanTerm || nLower === cleanTerm || nUnaccent === cleanTermUnaccent || nNoTitleUnaccent === cleanTermUnaccent;
    });
  }

  // 1.2 Nếu người dùng nhập từ khóa chung "teacher" / "giangvien" / "gv", tìm tài khoản Giảng viên do Admin tạo trong appState.users
  if (!user && (cleanTerm === 'teacher' || cleanTerm === 'giangvien' || cleanTerm === 'gv')) {
    const teachers = (window.appState.users || []).filter(u => {
      const r = window.normalizeRole ? window.normalizeRole(u.role) : u.role;
      return r === 'teacher' && (u.status || 'active') === 'active';
    });
    if (teachers.length > 0) {
      user = teachers[teachers.length - 1]; // Ưu tiên tài khoản Giảng viên mới nhất do Admin tạo
    }
  }

  // 2. Nếu chưa thấy, thử tìm theo bí danh trong appState.users
  if (!user && lookupKey) {
    user = (window.appState.users || []).find(u => {
      const uClean = (u.username || '').toLowerCase().replace(/^@+/, '');
      if (uClean === lookupKey) return true;
      if (lookupKey === 'linhtt' && (uClean === 'linhtt' || uClean === 'qlphongmay')) return true;
      if (lookupKey === 'admin' && (uClean === 'admin' || u.role === 'admin')) return true;
      if (lookupKey === 'student' && (uClean === 'student' || u.role === 'student')) return true;
      return false;
    });
  }

  // 3. Nếu chưa có trong appState.users, kiểm tra tài khoản đại diện chuẩn của hệ thống
  if (!user && (typeof STANDARD_ROLE_ACCOUNTS !== 'undefined' || window.STANDARD_ROLE_ACCOUNTS)) {
    const standards = typeof STANDARD_ROLE_ACCOUNTS !== 'undefined' ? STANDARD_ROLE_ACCOUNTS : window.STANDARD_ROLE_ACCOUNTS;
    user = Object.values(standards).filter(Boolean).find(u => 
      u && (
        (u.username && u.username.toLowerCase().replace(/^@+/, '') === cleanTerm) ||
        (u.id && u.id.toLowerCase() === cleanTerm) ||
        (u.email && u.email.toLowerCase() === cleanTerm) ||
        (lookupKey && u.username && u.username.toLowerCase().replace(/^@+/, '') === lookupKey)
      )
    );
    if (!user && (cleanTerm === 'teacher' || cleanTerm === 'giangvien' || cleanTerm === 'gv')) {
      user = standards.teacher;
    }
    if (!user && (cleanTerm === 'linhtt' || cleanTerm === 'linh' || cleanTerm === 'qlphongmay' || cleanTerm === 'manager' || cleanTerm === 'qlpm' || cleanTerm === 'quanly')) {
      user = standards.lab_manager;
    }
    if (user) {
      user = { ...user };
      if (!window.appState.users.some(u => u.id === user.id || u.username === user.username)) {
        window.appState.users.push(user);
        window.saveStateToLocalStorage();
      }
    }
  }

  // 4. KIỂM TRA ĐIỀU KIỆN TÀI KHOẢN TỒN TẠI (Chỉ cho phép tài khoản do Admin tạo có trong hệ thống):
  if (!user) {
    const isTeacherLogin = (requiredRole === 'teacher');
    Swal.fire({
      icon: 'error',
      title: isTeacherLogin ? 'Tên đăng nhập không đúng' : 'Tài khoản không tồn tại',
      html: `
        <div class="text-xs text-slate-600 text-left space-y-2">
          <p>Không tìm thấy tài khoản <strong>"${username}"</strong> trong hệ thống phòng máy TNUS.</p>
          <div class="p-2.5 bg-amber-50 border border-amber-200 rounded-lg text-amber-900 text-2xs space-y-1">
            <p><strong>Cơ chế bảo mật:</strong> ${isTeacherLogin ? 'Chỉ những tài khoản Giảng viên do Quản trị viên (Admin) tạo mới được phép đăng nhập.' : 'Vui lòng sử dụng tài khoản do Quản trị viên cấp.'}</p>
            <p>Liên hệ Admin <strong>ThS. Trịnh Minh Phú (0975.090.666)</strong> để được cấp tài khoản.</p>
          </div>
        </div>
      `,
      confirmButtonText: '<i class="fa-solid fa-rotate-left mr-1.5"></i>Thử đăng nhập lại',
      showCancelButton: true,
      cancelButtonText: 'Đóng',
      confirmButtonColor: '#059669',
      cancelButtonColor: '#64748b'
    }).then(res => {
      if (res.isConfirmed) {
        if (typeof window.openRoleLoginModal === 'function') {
          window.openRoleLoginModal(requiredRole || 'teacher', explicitTargetTab, username);
        }
      }
    });
    return;
  }

  // 5. CƠ CHẾ BẢO MẬT VAI TRÒ: CHỈ CHO PHÉP ĐĂNG NHẬP ĐÚNG PHÂN HỆ
  const userNormRole = window.normalizeRole ? window.normalizeRole(user.role) : user.role;
  if (requiredRole === 'teacher' && userNormRole !== 'teacher') {
    Swal.fire({
      icon: 'warning',
      title: 'Không đúng vai trò Giảng viên',
      html: `
        <div class="text-xs text-slate-600 text-left space-y-2">
          <p>Tài khoản <strong>${user.name}</strong> (@${user.username}) thuộc vai trò <strong>${user.roleName || user.role}</strong>.</p>
          <div class="p-2.5 bg-amber-50 border border-amber-200 rounded-lg text-amber-900 text-2xs space-y-1">
            <p><strong>Yêu cầu phân quyền:</strong> Phân hệ Giảng viên chỉ cho phép đăng nhập các tài khoản Giảng viên do Quản trị viên (Admin) tạo.</p>
          </div>
        </div>
      `,
      confirmButtonText: '<i class="fa-solid fa-rotate-left mr-1.5"></i>Đăng nhập tài khoản khác',
      showCancelButton: true,
      cancelButtonText: 'Đóng',
      confirmButtonColor: '#059669',
      cancelButtonColor: '#64748b'
    }).then(res => {
      if (res.isConfirmed) {
        if (typeof window.openRoleLoginModal === 'function') {
          window.openRoleLoginModal('teacher', explicitTargetTab, '');
        }
      }
    });
    return;
  }

  if (requiredRole === 'lab_manager' && userNormRole !== 'lab_manager') {
    Swal.fire({
      icon: 'warning',
      title: 'Không đúng vai trò Quản lý',
      html: `
        <div class="text-xs text-slate-600 text-left space-y-2">
          <p>Tài khoản <strong>${user.name}</strong> (@${user.username}) thuộc vai trò <strong>${user.roleName || user.role}</strong>.</p>
          <p class="text-slate-500">Phân hệ này chỉ dành riêng cho Cán bộ Quản lý phòng máy do Admin chỉ định.</p>
        </div>
      `,
      confirmButtonColor: '#2563eb'
    });
    return;
  }

  // Kiểm tra tài khoản bị khóa
  if (user.status === 'locked') {
    window.logUserActivity('Đăng nhập thất bại', `Cố gắng đăng nhập tài khoản đang bị khóa: ${user.name} (@${user.username})`, 'users', 'BLOCKED');
    Swal.fire({
      icon: 'error',
      title: 'TÀI KHOẢN ĐANG BỊ KHÓA',
      html: `
        <div class="text-left text-xs space-y-2">
          <p>Tài khoản <strong>${user.name}</strong> (@${user.username}) hiện đang ở trạng thái khóa an toàn.</p>
          <p class="text-slate-500">Vui lòng liên hệ Quản trị viên ThS. Trịnh Minh Phú (0975.090.666) để mở khóa tài khoản.</p>
        </div>
      `,
      confirmButtonColor: '#2563eb'
    });
    return;
  }

  // Xác thực mật khẩu (Hỗ trợ mật khẩu mặc định tnus@2026, mật khẩu cá nhân, initialPassword lẫn hash)
  const verifyFn = (typeof window.verifyPassword === 'function') 
    ? window.verifyPassword 
    : ((typeof verifyPassword === 'function') ? verifyPassword : null);

  const cleanPass = (password || '').trim();
  const isMatch = verifyFn 
    ? verifyFn(cleanPass, user) 
    : (cleanPass.toLowerCase() === 'tnus@2026' || 
       cleanPass === 'Tnus@Admin2026' ||
       (user.initialPassword && (cleanPass === user.initialPassword.trim()))
      );

  if (!isMatch) {
    user.failedLogins = (user.failedLogins || 0) + 1;
    const remaining = 5 - user.failedLogins;

    if (user.failedLogins >= 5) {
      user.status = 'locked';
      window.saveStateToLocalStorage();
      window.logUserActivity('Khóa tài khoản tự động', `Tài khoản ${user.name} (@${user.username}) bị khóa do nhập sai mật khẩu 5 lần liên tiếp.`, 'users', 'BLOCKED');
      
      Swal.fire({
        icon: 'error',
        title: 'TÀI KHOẢN ĐÃ BỊ TỰ ĐỘNG KHÓA',
        html: `
          <div class="text-left text-xs space-y-2">
            <p class="text-rose-600 font-bold">Cảnh báo an ninh: Nhập sai mật khẩu quá 5 lần liên tiếp!</p>
            <p>Hệ thống đã tự động khóa tài khoản <strong>${user.name}</strong> để bảo vệ dữ liệu.</p>
            <p class="text-slate-500">Liên hệ Quản trị viên ThS. Trịnh Minh Phú (0975.090.666) để khôi phục.</p>
          </div>
        `,
        confirmButtonColor: '#2563eb'
      });
      return;
    }

    window.saveStateToLocalStorage();
    window.logUserActivity('Sai mật khẩu', `Nhập sai mật khẩu cho tài khoản @${user.username} (Lần ${user.failedLogins}/5)`, 'users', 'WARNING');

    Swal.fire({
      icon: 'warning',
      title: 'Mật khẩu không chính xác',
      html: `
        <div class="text-xs text-slate-600 text-left space-y-2">
          <p>Mật khẩu đăng nhập của tài khoản <strong>@${user.username}</strong> (${user.name}) không chính xác.</p>
          <div class="p-2.5 bg-rose-50 border border-rose-200 rounded-lg text-rose-700 text-xs">
            Bạn còn <strong class="text-rose-800 font-bold">${remaining}</strong> lần thử trước khi tài khoản bị khóa an toàn!
          </div>
        </div>
      `,
      confirmButtonText: '<i class="fa-solid fa-rotate-left mr-1.5"></i>Thử đăng nhập lại',
      showCancelButton: true,
      cancelButtonText: 'Đóng',
      confirmButtonColor: '#059669',
      cancelButtonColor: '#64748b'
    }).then(res => {
      if (res.isConfirmed) {
        if (typeof window.openRoleLoginModal === 'function') {
          window.openRoleLoginModal(requiredRole || user.role, explicitTargetTab, user.username);
        }
      }
    });
    return;
  }

  // Đăng nhập thành công: Cập nhật trạng thái
  user.failedLogins = 0;
  user.lastLogin = new Date().toISOString().replace('T', ' ').substring(0, 16);
  window.appState.currentUser = user;
  window.saveStateToLocalStorage();

  window.logUserActivity('Đăng nhập thành công', `Đăng nhập thành công với vai trò: ${user.roleName || user.role} (${user.name})`, 'users', 'SUCCESS');

  // Cập nhật toàn bộ giao diện & phân quyền
  window.updateUserUI();
  if (window.renderUserAccountsTable) window.renderUserAccountsTable();
  if (window.updateUserKPIs) window.updateUserKPIs();
  if (window.applyRoleRestrictionsToUI) window.applyRoleRestrictionsToUI();

  // Tự động điều hướng đến đúng phân hệ làm việc chuyên biệt của từng vai trò
  const normRole = window.normalizeRole ? window.normalizeRole(user.role) : user.role;
  const homeTabMap = {
    lab_manager: 'computers',   // Quản lý phòng máy -> Quản lý Thiết bị (104 máy)
    teacher: 'schedule',        // Giảng viên -> Lịch thực hành phòng máy
    admin: 'dashboard',         // Quản trị viên -> Dashboard tổng quan
    student: 'schedule'       // Sinh viên -> Lịch thực hành phòng máy
  };

  const targetTab = explicitTargetTab || homeTabMap[normRole] || 'dashboard';
  if (typeof window.switchTab === 'function') {
    setTimeout(() => {
      window.switchTab(targetTab);
    }, 150);
  }

  // Nội dung chào mừng chuyên biệt theo từng vai trò
  const roleWelcomeInfo = {
    lab_manager: {
      badge: 'Quản lý phòng máy',
      badgeClass: 'bg-indigo-100 text-indigo-800 border-indigo-200',
      tabName: 'Quản lý Thiết bị (104 máy)',
      powers: [
        'Quản lý danh mục 104 máy trạm của cả 4 phòng (PM1 - PM4)',
        'Bật/Tắt nguồn Wake-on-LAN và kiểm soát trạng thái máy',
        'Phê duyệt lịch thực hành và điều phối phòng máy',
        'Kiểm kê tài sản thiết bị và theo dõi chỉ số khấu hao'
      ]
    },
    teacher: {
      badge: 'Giảng viên',
      badgeClass: 'bg-emerald-100 text-emerald-800 border-emerald-200',
      tabName: 'Lịch Thi - Thực hành',
      powers: [
        'Đăng ký ca thực hành mới và quản lý lịch giảng dạy',
        'Mở ca thực hành lớp học và xác nhận trả phòng',
        'Phát bài giảng & đề thi trực tuyến (UDP Multicast)',
        'Khóa / Mở màn hình lớp học tập trung khi giảng bài',
        'Gửi phiếu báo hỏng máy tính trực tiếp cho Quản lý'
      ]
    },
    admin: {
      badge: 'Quản trị viên (Admin)',
      badgeClass: 'bg-blue-100 text-blue-800 border-blue-200',
      tabName: 'Dashboard tổng quan',
      powers: [
        'Toàn quyền quản trị hệ thống, thiết bị và tài khoản',
        'Cấu hình Ma trận phân quyền RBAC 7 thẩm quyền trên 6 module',
        'Thêm mới, nhập/xuất Excel và quản lý tài khoản người dùng',
        'Sao lưu và khôi phục toàn vẹn dữ liệu hệ thống'
      ]
    },
    student: {
      badge: 'Sinh viên / Khách tra cứu',
      badgeClass: 'bg-purple-100 text-purple-800 border-purple-200',
      tabName: 'Sơ đồ mô phỏng 2D',
      powers: [
        'Tra cứu sơ đồ 2D trực quan vị trí 104 máy của 4 phòng',
        'Xem cấu hình chi tiết phần cứng từng máy trạm',
        'Xem thời khóa biểu thực hành và lịch trống phòng máy'
      ]
    }
  };

  const info = roleWelcomeInfo[normRole] || roleWelcomeInfo.student;
  const powersHtml = info.powers.map(p => `
    <div class="flex items-start gap-1.5 text-slate-700 text-[11px]">
      <i class="fa-solid fa-circle-check text-emerald-600 mt-0.5 shrink-0 text-[10px]"></i>
      <span>${p}</span>
    </div>
  `).join('');

  Swal.fire({
    icon: 'success',
    title: `Xin chào, ${user.name}!`,
    html: `
      <div class="text-left text-xs space-y-3 pt-1">
        <div class="p-3 bg-slate-50 border border-slate-200 rounded-xl space-y-1.5">
          <div class="flex items-center justify-between">
            <span class="font-bold text-slate-900">${user.name}</span>
            <span class="px-2 py-0.5 rounded-full text-[10px] font-bold border ${info.badgeClass}">${user.roleName || info.badge}</span>
          </div>
          <div class="text-[11px] text-slate-500 font-mono">Username: <strong class="text-blue-700">@${(user.username || '').replace(/^@+/, '')}</strong> • Đơn vị: ${user.department || 'Khoa Toán - Tin, TNUS'}</div>
        </div>

        <div>
          <div class="text-[11px] font-bold text-slate-700 uppercase tracking-wide mb-1.5 flex items-center gap-1">
            <i class="fa-solid fa-key text-blue-600"></i>
            <span>Quyền hạn kích hoạt cho vai trò này:</span>
          </div>
          <div class="space-y-1 p-2.5 bg-blue-50/50 border border-blue-100 rounded-lg">
            ${powersHtml}
          </div>
        </div>

        <div class="text-[11px] text-blue-700 font-semibold bg-blue-50 px-2.5 py-1.5 rounded-lg border border-blue-200 flex items-center gap-1.5">
          <i class="fa-solid fa-arrow-right"></i>
          <span>Đã tự động chuyển đến không gian làm việc: <strong>${info.tabName}</strong></span>
        </div>
      </div>
    `,
    width: '520px',
    confirmButtonText: 'Bắt đầu làm việc',
    confirmButtonColor: '#2563eb'
  });
};

/**
 * Đăng xuất khỏi hệ thống
 * Tại giao diện Khách / Sinh viên khi ấn nút đăng xuất sẽ trở về giao diện đăng nhập tài khoản
 */
window.logoutUser = function() {
  const current = window.appState.currentUser;
  const role = window.normalizeRole ? window.normalizeRole(current?.role) : current?.role;
  const isGuestOrStudent = !current || role === 'student';

  // 1. Nếu đang ở giao diện Khách / Sinh viên:
  // Ấn nút Đăng xuất sẽ ngay lập tức trở về giao diện Đăng nhập tài khoản
  if (isGuestOrStudent) {
    window.logUserActivity('Chuyển sang Đăng nhập', 'Khách / Sinh viên ấn nút Đăng xuất để mở giao diện đăng nhập tài khoản', 'users', 'INFO');
    if (typeof window.openLoginModal === 'function') {
      window.openLoginModal();
    }
    return;
  }

  // 2. Nếu đang đăng nhập tài khoản cán bộ (Admin, Quản lý phòng máy, Giảng viên):
  // Xác nhận đăng xuất và tự động chuyển về giao diện đăng nhập tài khoản
  Swal.fire({
    title: 'Xác nhận đăng xuất?',
    html: `Bạn có chắc chắn muốn kết thúc phiên làm việc của <strong>${current.name}</strong> (${current.roleName || role})?`,
    icon: 'question',
    showCancelButton: true,
    confirmButtonText: '<i class="fa-solid fa-power-off mr-1"></i>Đăng xuất',
    cancelButtonText: 'Ở lại',
    confirmButtonColor: '#e11d48',
    width: '420px',
    padding: '1.25rem'
  }).then(res => {
    if (res.isConfirmed) {
      window.logUserActivity('Đăng xuất', `Kết thúc phiên làm việc của ${current.name}`, 'users', 'SUCCESS');
      
      // Chuyển về tài khoản Sinh viên / Khách mặc định
      const guest = (typeof window.getRoleUser === 'function')
        ? window.getRoleUser('student')
        : (window.STANDARD_ROLE_ACCOUNTS?.student || { id: 'USR-05', username: 'student', name: 'Sinh viên / Khách tra cứu', role: 'student', roleName: 'Sinh viên', avatar: '👨‍🎓', status: 'active' });
      window.appState.currentUser = guest;
      window.saveStateToLocalStorage();

      window.updateUserUI();
      if (window.renderUserAccountsTable) window.renderUserAccountsTable();
      if (window.updateUserKPIs) window.updateUserKPIs();
      if (window.applyRoleRestrictionsToUI) window.applyRoleRestrictionsToUI();
      if (typeof window.switchTab === 'function') window.switchTab('simulation');

      // Tự động mở ngay giao diện đăng nhập tài khoản
      setTimeout(() => {
        if (typeof window.openLoginModal === 'function') {
          window.openLoginModal();
        }
      }, 300);
    }
  });
};

/**
 * Mở modal Đổi mật khẩu cá nhân
 */
window.openChangePasswordModal = function() {
  const user = window.appState.currentUser;
  if (!user) return;

  Swal.fire({
    title: `
      <div class="text-left flex items-center space-x-2">
        <div class="w-8 h-8 rounded-lg bg-blue-100 text-blue-600 flex items-center justify-center text-sm">
          <i class="fa-solid fa-key"></i>
        </div>
        <div>
          <div class="text-base font-bold text-slate-800">Đổi Mật Khẩu Cá Nhân</div>
          <div class="text-xs text-slate-500 font-normal">@${user.username} • ${user.name}</div>
        </div>
      </div>
    `,
    html: `
      <div class="text-left space-y-3 text-xs mt-2">
        <div>
          <label class="block font-bold text-slate-700 mb-1">Mật khẩu hiện tại</label>
          <input type="password" id="cp-current" placeholder="Nhập mật khẩu đang dùng" 
            class="w-full p-2 bg-white border border-slate-300 rounded text-xs focus:ring-1 focus:ring-blue-500 focus:outline-none">
        </div>
        <div>
          <label class="block font-bold text-slate-700 mb-1">Mật khẩu mới (Tối thiểu 6 ký tự)</label>
          <input type="password" id="cp-new" placeholder="Nhập mật khẩu mới" 
            class="w-full p-2 bg-white border border-slate-300 rounded text-xs focus:ring-1 focus:ring-blue-500 focus:outline-none">
        </div>
        <div>
          <label class="block font-bold text-slate-700 mb-1">Xác nhận mật khẩu mới</label>
          <input type="password" id="cp-confirm" placeholder="Nhập lại mật khẩu mới" 
            class="w-full p-2 bg-white border border-slate-300 rounded text-xs focus:ring-1 focus:ring-blue-500 focus:outline-none">
        </div>
      </div>
    `,
    showCancelButton: true,
    confirmButtonText: 'Cập nhật mật khẩu',
    cancelButtonText: 'Hủy',
    confirmButtonColor: '#2563eb',
    preConfirm: () => {
      const cur = document.getElementById('cp-current').value;
      const n1 = document.getElementById('cp-new').value;
      const n2 = document.getElementById('cp-confirm').value;

      if (!cur) {
        Swal.showValidationMessage('Vui lòng nhập mật khẩu hiện tại!');
        return false;
      }
      if (!n1 || n1.length < 6) {
        Swal.showValidationMessage('Mật khẩu mới phải có ít nhất 6 ký tự!');
        return false;
      }
      if (n1 !== n2) {
        Swal.showValidationMessage('Xác nhận mật khẩu mới không trùng khớp!');
        return false;
      }
      return { cur, n1 };
    }
  }).then(res => {
    if (res.isConfirmed) {
      const { cur, n1 } = res.value;
      const isMatch = (typeof verifyPassword === 'function')
        ? verifyPassword(cur, user)
        : (cur.toLowerCase() === 'tnus@2026');

      if (!isMatch) {
        Swal.fire('Lỗi', 'Mật khẩu hiện tại không chính xác!', 'error');
        return;
      }

      user.passwordHash = (typeof hashPassword === 'function') 
        ? hashPassword(n1, user.salt || 'TNUS_KHOA_TOAN_TIN_2026') 
        : n1;
      
      window.saveStateToLocalStorage();
      window.logUserActivity('Đổi mật khẩu', `Người dùng ${user.name} (@${user.username}) đã đổi mật khẩu thành công`, 'users', 'SUCCESS');

      Swal.fire({
        icon: 'success',
        title: 'Đổi mật khẩu thành công!',
        text: 'Mật khẩu mới đã được băm an toàn SHA-256 và lưu vào hệ thống.',
        timer: 1800,
        showConfirmButton: false
      });
    }
  });
};

/**
 * Đặt lại mật khẩu về mặc định (Chỉ dành cho Quản trị viên Admin)
 */
window.resetUserPassword = function(userId) {
  const current = window.appState.currentUser;
  const curRole = window.normalizeRole ? window.normalizeRole(current?.role) : (current?.role || 'student');
  if (curRole !== 'admin') {
    Swal.fire('Từ chối truy cập', 'Chỉ Quản trị viên (Admin) mới có quyền đặt lại mật khẩu của người dùng khác!', 'error');
    return;
  }

  const target = (window.appState.users || []).find(u => u.id === userId);
  if (!target) return;

  const defaultPass = (target.role === 'admin') ? 'Tnus@Admin2026' : 'Tnus@2026';
  const cleanUname = (target.username || '').replace(/^@+/, '');

  Swal.fire({
    title: 'Đặt lại mật khẩu?',
    html: `
      <div class="text-xs text-slate-600 text-left space-y-2">
        <p>Bạn đang yêu cầu đặt lại mật khẩu cho tài khoản: <strong>${target.name}</strong> (@${cleanUname}).</p>
        <p>Mật khẩu sẽ được khôi phục về mặc định an toàn: <strong class="text-blue-600 font-mono font-bold">${defaultPass}</strong></p>
        <p class="text-slate-500">Tài khoản nếu đang bị khóa sẽ tự động được mở khóa và xóa số lần nhập sai.</p>
      </div>
    `,
    icon: 'warning',
    showCancelButton: true,
    confirmButtonText: '<i class="fa-solid fa-key mr-1"></i>Đặt lại mật khẩu',
    cancelButtonText: 'Hủy',
    confirmButtonColor: '#7c3aed'
  }).then(res => {
    if (res.isConfirmed) {
      target.salt = target.salt || 'TNUS_KHOA_TOAN_TIN_2026';
      target.initialPassword = defaultPass;
      target.passwordHash = (typeof hashPassword === 'function')
        ? hashPassword(defaultPass, target.salt)
        : defaultPass;
      target.failedLogins = 0;
      target.status = 'active';

      window.saveStateToLocalStorage();
      window.logUserActivity('Reset mật khẩu', `Quản trị viên ${current.name} đã đặt lại mật khẩu cho ${target.name} (@${cleanUname})`, 'users', 'SUCCESS');

      if (window.renderUserAccountsTable) window.renderUserAccountsTable();
      if (window.updateUserKPIs) window.updateUserKPIs();

      Swal.fire({
        icon: 'success',
        title: 'Đã đặt lại mật khẩu!',
        html: `
          <div class="text-xs text-slate-600 text-left space-y-2 mt-1">
            <p>Tài khoản: <strong>${target.name}</strong> (@${cleanUname})</p>
            <p>Mật khẩu mới: <strong class="text-blue-600 font-mono font-bold text-sm">${defaultPass}</strong></p>
            <p class="text-emerald-600 font-semibold">Trạng thái: Đã mở khóa & sẵn sàng sử dụng.</p>
          </div>
        `,
        showCancelButton: true,
        confirmButtonText: '<i class="fa-regular fa-copy mr-1"></i>Sao chép thông tin tài khoản',
        cancelButtonText: 'Đóng',
        confirmButtonColor: '#2563eb'
      }).then(cRes => {
        if (cRes.isConfirmed) {
          window.copyUserCredentials(target.id);
        }
      });
    }
  });
};

/**
 * Tiện ích cho Sinh viên tra cứu: Lọc nhanh và làm nổi bật các máy tính trống / hoạt động tốt
 */
window.findAvailableComputersForStudent = function() {
  if (window.labSimulation) {
    const statusSelect = document.getElementById('sim-status-filter');
    if (statusSelect) {
      statusSelect.value = 'good';
      window.labSimulation.statusFilter = 'good';
      window.labSimulation.applyFilters();
    }
    const goodCount = (window.appState.computers || []).filter(c => c.labId === window.labSimulation.currentLabId && c.status === 'good').length;
    Swal.fire({
      toast: true,
      position: 'top-end',
      icon: 'success',
      title: `Đang làm nổi bật ${goodCount} máy tính sẵn sàng sử dụng tại ${window.labSimulation.currentLabId}`,
      timer: 2200,
      showConfirmButton: false
    });
  }
};

/**
 * Tiện ích cho Sinh viên tra cứu: Mở biểu mẫu báo hỏng máy tính trực quan
 */
window.openStudentReportFaultModal = function() {
  const currentLab = window.labSimulation ? window.labSimulation.currentLabId : 'PM1';
  const labComputers = (window.appState?.computers || []).filter(c => c.labId === currentLab);

  Swal.fire({
    width: '420px',
    padding: '1.25rem',
    title: `
      <div class="text-left flex items-center gap-2.5">
        <div class="w-9 h-9 rounded-xl bg-amber-500 text-white flex items-center justify-center text-base shadow-xs shrink-0">
          <i class="fa-solid fa-triangle-exclamation"></i>
        </div>
        <div>
          <div class="text-sm font-extrabold text-slate-900 uppercase">Báo Hỏng Máy Tính</div>
          <div class="text-[11px] text-slate-500 font-medium">Gửi phiếu báo sự cố đến Cán bộ Quản lý phòng máy</div>
        </div>
      </div>
    `,
    html: `
      <div class="text-left text-xs space-y-3 mt-3">
        <div>
          <label class="block font-bold text-slate-700 mb-1">Chọn máy tính gặp sự cố (${currentLab}):</label>
          <select id="swal-student-comp-id" class="w-full p-2 bg-slate-50 border border-slate-300 rounded-lg text-xs font-semibold focus:bg-white focus:outline-none focus:ring-2 focus:ring-amber-500">
            ${labComputers.map(c => `<option value="${c.id}">${c.name} (${c.id}) - [${c.brand || 'PC'}]</option>`).join('')}
          </select>
        </div>
        <div>
          <label class="block font-bold text-slate-700 mb-1">Mô tả hiện tượng sự cố:</label>
          <textarea id="swal-student-issue-desc" rows="3" placeholder="Ví dụ: Máy không lên nguồn, màn hình bị nhấp nháy, chuột không nhận, mất mạng..." 
            class="w-full p-2 bg-slate-50 border border-slate-300 rounded-lg text-xs font-medium focus:bg-white focus:outline-none focus:ring-2 focus:ring-amber-500"></textarea>
        </div>
        <div class="p-2 rounded-lg bg-blue-50 border border-blue-200 text-blue-900 text-[11px] flex items-center gap-1.5">
          <i class="fa-solid fa-circle-info text-blue-600 shrink-0"></i>
          <span>Cán bộ Quản lý phòng máy sẽ tiếp nhận và tiến hành xử lý kỹ thuật.</span>
        </div>
      </div>
    `,
    showCancelButton: true,
    confirmButtonText: '<i class="fa-solid fa-paper-plane mr-1"></i>Gửi Báo Hỏng',
    cancelButtonText: 'Hủy',
    confirmButtonColor: '#d97706',
    preConfirm: () => {
      const compId = document.getElementById('swal-student-comp-id')?.value;
      const desc = document.getElementById('swal-student-issue-desc')?.value.trim();
      if (!desc) {
        Swal.showValidationMessage('Vui lòng mô tả ngắn gọn sự cố gặp phải!');
        return false;
      }
      return { compId, desc };
    }
  }).then(res => {
    if (res.isConfirmed && res.value) {
      const { compId, desc } = res.value;
      const comp = (window.appState.computers || []).find(c => c.id === compId);
      if (comp) {
        comp.status = 'warning';
        comp.issue = desc;
      }
      const ticketId = 'INC-' + String((window.appState.maintenance || []).length + 1).padStart(3, '0');
      const newTicket = {
        id: ticketId,
        computerId: compId,
        labId: currentLab,
        computerName: comp ? comp.name : compId,
        issue: desc,
        reportedBy: 'Sinh viên TNUS',
        reporterRole: 'student',
        reportedAt: new Date().toISOString().replace('T', ' ').substring(0, 16),
        status: 'pending',
        priority: 'medium',
        type: 'hardware'
      };
      if (!window.appState.maintenance) window.appState.maintenance = [];
      window.appState.maintenance.unshift(newTicket);
      window.saveStateToLocalStorage();
      if (window.labSimulation && typeof window.labSimulation.renderRoom === 'function') {
        window.labSimulation.renderRoom();
      }
      Swal.fire({
        icon: 'success',
        title: 'Đã gửi báo hỏng thành công',
        text: `Mã phiếu ${ticketId} đã được chuyển đến Cán bộ Quản lý phòng máy.`,
        confirmButtonColor: '#2563eb'
      });
    }
  });
};

// ============================================================================
// MODULE BÁO CÁO – THỐNG KÊ TỔNG HỢP & QUẢN TRỊ ĐIỀU HƯỚNG MỞ RỘNG
// ============================================================================
window.renderReportsModule = function(periodFilter = 'all') {
  const container = document.getElementById('reports-module-container');
  if (!container || !window.appState) return;

  const comps = window.appState.computers || [];
  const allMaint = window.appState.maintenance || [];
  const allSchedules = window.appState.schedules || [];

  const now = new Date();
  const curMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  const curYear = String(now.getFullYear());

  const inPeriod = (dateStr) => {
    if (!dateStr || periodFilter === 'all') return true;
    if (periodFilter === 'month') return dateStr.startsWith(curMonth);
    if (periodFilter === 'semester') {
      const m = parseInt(dateStr.slice(5, 7), 10);
      const curM = now.getMonth() + 1;
      const sameSem = (curM >= 8 && m >= 8) || (curM <= 5 && m <= 5) || (curM >= 6 && curM <= 7 && m >= 6 && m <= 7);
      return dateStr.startsWith(curYear) && sameSem;
    }
    if (periodFilter === 'year') return dateStr.startsWith(curYear);
    return true;
  };

  const schedules = allSchedules.filter(s => inPeriod(s.date));
  const maint = allMaint.filter(m => inPeriod(m.reportDate));

  // Tổng hợp thiết bị 4 phòng
  const labsMeta = [
    { id: 'PM1', name: 'Phòng máy 1 (A1-503)', desc: '30 FPT Elead' },
    { id: 'PM2', name: 'Phòng máy 2 (A1-504)', desc: '20 Asus + 6 FPT' },
    { id: 'PM3', name: 'Phòng máy 3 (A1-505)', desc: '24 Dell OptiPlex' },
    { id: 'PM4', name: 'Phòng máy 4 (A1-506)', desc: '24 Dell OptiPlex' }
  ];

  const labRows = labsMeta.map(l => {
    const lc = comps.filter(c => c.labId === l.id);
    const total = lc.length;
    const good = lc.filter(c => c.status === 'good').length;
    const inUse = lc.filter(c => c.status === 'in_use').length;
    const warn = lc.filter(c => c.status === 'warning').length;
    const broken = lc.filter(c => c.status === 'broken').length;
    const readyRate = total > 0 ? (((good + inUse) / total) * 100).toFixed(1) : '0.0';
    const schCount = schedules.filter(s => s.labId === l.id && s.status !== 'cancelled').length;
    const mntCount = maint.filter(m => m.labId === l.id).length;
    return { ...l, total, good, inUse, warn, broken, readyRate, schCount, mntCount };
  });

  // Thống kê thiết bị thường xuyên gặp sự cố
  const freqMap = {};
  allMaint.forEach(m => {
    if (!m.computerId) return;
    freqMap[m.computerId] = (freqMap[m.computerId] || 0) + 1;
  });
  const frequentIssues = Object.entries(freqMap).sort((a, b) => b[1] - a[1]).slice(0, 6);
  const totalCost = maint.reduce((acc, m) => acc + (Number(m.cost) || 0), 0);

  container.innerHTML = `
    <div class="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs">
      <div class="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-4 border-b border-slate-100">
        <div>
          <h2 class="text-lg font-extrabold text-[#12345A] flex items-center gap-2">
            <i class="fa-solid fa-chart-column text-[#1976D2]"></i>
            Báo Cáo – Thống Kê Tổng Hợp Hệ Thống Phòng Máy
          </h2>
          <p class="text-xs text-slate-500 mt-0.5">Số liệu trích xuất trực tiếp từ cơ sở dữ liệu 104 máy tính, Lịch thực hành và Phiếu bảo trì TNUS</p>
        </div>
        <div class="flex flex-wrap items-center gap-2">
          <select id="report-period-select" onchange="window.renderReportsModule(this.value)" class="h-9 px-3 rounded-xl border border-slate-200 bg-slate-50 text-xs font-bold text-slate-700 focus:outline-none">
            <option value="all" ${periodFilter === 'all' ? 'selected' : ''}>Tất cả thời gian</option>
            <option value="month" ${periodFilter === 'month' ? 'selected' : ''}>Tháng ${now.getMonth() + 1}/${now.getFullYear()}</option>
            <option value="semester" ${periodFilter === 'semester' ? 'selected' : ''}>Học kỳ hiện tại</option>
            <option value="year" ${periodFilter === 'year' ? 'selected' : ''}>Năm học ${now.getFullYear()}</option>
          </select>
          <button onclick="window.exportComprehensiveReportExcel('${periodFilter}')" class="h-9 px-3.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold transition flex items-center gap-1.5 shadow-2xs">
            <i class="fa-solid fa-file-excel"></i><span>Xuất Excel Tổng Hợp</span>
          </button>
          <button onclick="window.print()" class="h-9 px-3.5 bg-[#12345A] hover:bg-[#1976D2] text-white rounded-xl text-xs font-bold transition flex items-center gap-1.5 shadow-2xs">
            <i class="fa-solid fa-print"></i><span>In Báo Cáo</span>
          </button>
        </div>
      </div>

      <!-- Bảng 1: Tổng hợp 4 phòng máy & Tần suất sử dụng -->
      <div class="mt-5">
        <h3 class="text-xs font-extrabold text-slate-700 uppercase tracking-wider mb-2.5">1. Tổng Hợp Hiện Trạng Thiết Bị & Tần Suất Sử Dụng 4 Phòng</h3>
        <div class="overflow-x-auto border border-slate-200 rounded-xl">
          <table class="w-full text-left border-collapse text-xs">
            <thead>
              <tr class="bg-slate-50 text-slate-600 uppercase text-[11px] border-b border-slate-200">
                <th class="p-3 font-bold">Phòng máy</th>
                <th class="p-3 font-bold">Cấu hình</th>
                <th class="p-3 font-bold text-center">Tổng máy</th>
                <th class="p-3 font-bold text-center text-emerald-700">Tốt</th>
                <th class="p-3 font-bold text-center text-[#1976D2]">Đang dùng</th>
                <th class="p-3 font-bold text-center text-amber-600">Cần KT</th>
                <th class="p-3 font-bold text-center text-rose-600">Đang hỏng</th>
                <th class="p-3 font-bold text-center">Sẵn sàng</th>
                <th class="p-3 font-bold text-center">Số ca TH</th>
                <th class="p-3 font-bold text-center">Số sự cố</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-slate-100">
              ${labRows.map(r => `
                <tr class="hover:bg-slate-50/70">
                  <td class="p-3 font-bold text-[#12345A]">${r.name}</td>
                  <td class="p-3 text-slate-500">${r.desc}</td>
                  <td class="p-3 text-center font-extrabold">${r.total}</td>
                  <td class="p-3 text-center font-bold text-emerald-600">${r.good}</td>
                  <td class="p-3 text-center font-bold text-[#1976D2]">${r.inUse}</td>
                  <td class="p-3 text-center font-bold text-amber-600">${r.warn}</td>
                  <td class="p-3 text-center font-bold text-rose-600">${r.broken}</td>
                  <td class="p-3 text-center"><span class="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 font-bold border border-emerald-200">${r.readyRate}%</span></td>
                  <td class="p-3 text-center font-bold text-indigo-700">${r.schCount}</td>
                  <td class="p-3 text-center font-bold text-rose-700">${r.mntCount}</td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      </div>

      <!-- Bảng 2 & 3: Thống kê sự cố & Thiết bị hay gặp lỗi -->
      <div class="grid grid-cols-1 lg:grid-cols-2 gap-5 mt-5">
        <div class="border border-slate-200 rounded-xl p-4">
          <div class="flex items-center justify-between mb-3">
            <h3 class="text-xs font-extrabold text-slate-700 uppercase tracking-wider">2. Thống Kê Bảo Trì & Chi Phí</h3>
            <span class="text-xs font-bold text-rose-600">Tổng chi phí: ${totalCost.toLocaleString('vi-VN')} đ</span>
          </div>
          <div class="space-y-2 text-xs">
            <div class="flex justify-between p-2 rounded-lg bg-slate-50"><span>Tổng số phiếu bảo trì trong kỳ:</span><strong class="text-slate-900">${maint.length} phiếu</strong></div>
            <div class="flex justify-between p-2 rounded-lg bg-rose-50/60"><span>Chờ tiếp nhận / Đang xử lý:</span><strong class="text-rose-700">${maint.filter(m => m.status !== 'completed').length} phiếu</strong></div>
            <div class="flex justify-between p-2 rounded-lg bg-emerald-50/60"><span>Đã nghiệm thu hoàn thành:</span><strong class="text-emerald-700">${maint.filter(m => m.status === 'completed').length} phiếu</strong></div>
            <div class="flex justify-between p-2 rounded-lg bg-blue-50/60"><span>Tổng số ca thực hành trong kỳ:</span><strong class="text-[#1976D2]">${schedules.length} ca (${schedules.reduce((a, s) => a + (Number(s.studentCount) || 0), 0)} lượt SV)</strong></div>
          </div>
        </div>

        <div class="border border-slate-200 rounded-xl p-4">
          <h3 class="text-xs font-extrabold text-slate-700 uppercase tracking-wider mb-3">3. Thiết Bị Thường Xuyên Gặp Sự Cố</h3>
          ${frequentIssues.length === 0 ? '<div class="text-xs text-slate-400 py-6 text-center">Chưa ghi nhận thiết bị lặp lại sự cố.</div>' : `
            <div class="space-y-1.5 text-xs">
              ${frequentIssues.map(([cid, cnt]) => `
                <div onclick="window.locateComputerOn2D('${cid}')" class="flex items-center justify-between p-2 rounded-lg bg-slate-50 hover:bg-amber-50 cursor-pointer transition border border-slate-100">
                  <span class="font-mono font-bold text-[#12345A]">${cid}</span>
                  <span class="px-2 py-0.5 rounded-full bg-rose-100 text-rose-700 font-bold text-[11px]">${cnt} lần báo sự cố</span>
                </div>
              `).join('')}
            </div>
          `}
        </div>
      </div>
    </div>
  `;
};

window.exportComprehensiveReportExcel = function(periodFilter = 'all') {
  if (typeof XLSX === 'undefined') {
    Swal.fire('Thông báo', 'Thư viện xuất Excel (SheetJS) đang nạp, vui lòng thử lại sau giây lát.', 'info');
    return;
  }
  const comps = window.appState.computers || [];
  const maint = window.appState.maintenance || [];
  const schedules = window.appState.schedules || [];

  const wb = XLSX.utils.book_new();
  const labSummary = ['PM1', 'PM2', 'PM3', 'PM4'].map(id => {
    const lc = comps.filter(c => c.labId === id);
    return {
      'Phòng máy': id,
      'Tổng máy': lc.length,
      'Hoạt động tốt': lc.filter(c => c.status === 'good').length,
      'Đang sử dụng': lc.filter(c => c.status === 'in_use').length,
      'Cần kiểm tra': lc.filter(c => c.status === 'warning').length,
      'Đang hỏng': lc.filter(c => c.status === 'broken').length,
      'Số ca thực hành': schedules.filter(s => s.labId === id).length,
      'Số phiếu sự cố': maint.filter(m => m.labId === id).length
    };
  });
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(labSummary), 'TongHop_4Phong');
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(comps), 'DanhMuc_104May');
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(maint), 'LichSu_BaoTri');
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(schedules), 'ThongKe_LichTH');
  XLSX.writeFile(wb, `TNUS_BaoCao_TongHop_${periodFilter}_${new Date().toISOString().slice(0, 10)}.xlsx`);
  if (typeof window.recordActivityLog === 'function') {
    window.recordActivityLog('Xuất báo cáo Excel tổng hợp', `Kỳ báo cáo: ${periodFilter}`);
  }
};

// Điều hướng nhanh các phân hệ con trong Quản trị Hệ thống (Sidebar)
window.openAdminSubSection = function(sub) {
  if (typeof window.switchTab === 'function') {
    window.switchTab('users');
  }
  const subMap = {
    users: 'users',
    'users-list': 'users',
    matrix: 'matrix',
    logs: 'audit',
    audit: 'audit',
    backup: 'backup'
  };
  const targetSub = subMap[sub] || 'users';
  if (typeof window.switchRbacSubTab === 'function') {
    window.switchRbacSubTab(targetSub);
  }
};

// Modal Cấu hình Hệ thống
window.openSystemConfigModal = function() {
  if (typeof window.checkPermission === 'function' && !window.checkPermission('system_backup', 'Cấu hình hệ thống')) return;
  const gasUrl = localStorage.getItem('tnus_gas_api_url') || '';
  Swal.fire({
    title: '<span class="text-base font-extrabold text-[#12345A]">Cấu Hình Hệ Thống TNUS Computer Lab</span>',
    html: `
      <div class="text-left text-xs space-y-3 mt-2">
        <div>
          <label class="font-bold text-slate-700 block mb-1">Tên đơn vị hiển thị</label>
          <input type="text" value="Khoa Toán - Tin, Trường Đại học Khoa học (TNUS)" disabled class="w-full p-2 rounded-lg border border-slate-200 bg-slate-100 text-slate-600 font-semibold">
        </div>
        <div>
          <label class="font-bold text-slate-700 block mb-1">Cán bộ phụ trách kỹ thuật</label>
          <input type="text" value="ThS. Trịnh Minh Phú • 0975.090.666" disabled class="w-full p-2 rounded-lg border border-slate-200 bg-slate-100 text-slate-600 font-semibold">
        </div>
        <div>
          <label class="font-bold text-slate-700 block mb-1">Google Apps Script Web App URL (Đồng bộ Sheets)</label>
          <input id="cfg-gas-url" type="url" value="${gasUrl}" placeholder="https://script.google.com/macros/s/.../exec" class="w-full p-2 rounded-lg border border-slate-300 focus:border-[#1976D2] focus:outline-none">
        </div>
      </div>
    `,
    showCancelButton: true,
    confirmButtonText: 'Lưu cấu hình',
    cancelButtonText: 'Đóng',
    confirmButtonColor: '#1976D2',
    preConfirm: () => {
      const val = document.getElementById('cfg-gas-url')?.value.trim() || '';
      localStorage.setItem('tnus_gas_api_url', val);
      return true;
    }
  }).then(res => {
    if (res.isConfirmed) {
      Swal.fire({ icon: 'success', title: 'Đã lưu cấu hình hệ thống', timer: 1400, showConfirmButton: false });
    }
  });
};

// ============================================================================
// PHƯƠNG ÁN 1: ACADEMIC ENTERPRISE — SIDEBAR THU GỌN, DARK MODE & CTRL+K
// ============================================================================

window.toggleSidebarCollapse = function(forceState) {
  const sidebar = document.getElementById('app-sidebar');
  if (!sidebar) return;
  const shouldCollapse = typeof forceState === 'boolean'
    ? forceState
    : !sidebar.classList.contains('sidebar-collapsed');
  sidebar.classList.toggle('sidebar-collapsed', shouldCollapse);
  try {
    localStorage.setItem('tnus_sidebar_collapsed', shouldCollapse ? '1' : '0');
  } catch (e) {}
};

window.toggleAppTheme = function(forceMode) {
  const htmlEl = document.documentElement;
  const iconEl = document.getElementById('header-theme-icon');
  const isDark = forceMode ? (forceMode === 'dark') : !htmlEl.classList.contains('dark');
  htmlEl.classList.toggle('dark', isDark);
  if (iconEl) {
    iconEl.className = isDark ? 'fa-regular fa-sun text-xs text-amber-400' : 'fa-regular fa-moon text-xs';
  }
  try {
    localStorage.setItem('tnus_theme', isDark ? 'dark' : 'light');
  } catch (e) {}
  const iframe3d = document.getElementById('lab-3d-iframe');
  if (iframe3d && iframe3d.contentWindow) {
    try {
      iframe3d.contentWindow.postMessage({ type: 'TNUS_SYNC_THEME', dark: isDark }, '*');
    } catch (e) {}
  }
};

// Command Palette (Tìm kiếm nhanh toàn cục Ctrl + K)
window._cmdPaletteItems = [];
window._cmdPaletteActiveIdx = 0;

window.openCommandPalette = function() {
  const modal = document.getElementById('global-command-palette');
  const input = document.getElementById('cmd-palette-input');
  if (!modal || !input) return;
  modal.classList.remove('hidden');
  input.value = '';
  window._cmdPaletteActiveIdx = 0;
  window.renderCommandPaletteResults('');
  setTimeout(() => input.focus(), 20);
};

window.closeCommandPalette = function() {
  const modal = document.getElementById('global-command-palette');
  if (modal) modal.classList.add('hidden');
};

window.executeCommandPaletteItem = function(idx) {
  const item = window._cmdPaletteItems[idx];
  if (!item) return;
  window.closeCommandPalette();
  if (typeof item.action === 'function') item.action();
};

window.renderCommandPaletteResults = function(rawQuery) {
  const container = document.getElementById('cmd-palette-results');
  if (!container) return;
  const q = String(rawQuery || '').trim().toLowerCase();
  const items = [];

  // 1. Điều hướng nhanh
  const navActions = [
    { group: 'Điều hướng', title: 'Dashboard Tổng quan', sub: 'Chỉ số KPI, 4 phòng máy & biểu đồ', icon: 'fa-chart-pie text-sky-600', action: () => window.switchTab && window.switchTab('dashboard') },
    { group: 'Điều hướng', title: 'Phòng máy 3D', sub: 'Mô phỏng 3D Isometric 104 máy PM1–PM4, Dòng việc & Kanban', icon: 'fa-cubes text-amber-500', action: () => window.switchTab && window.switchTab('simulation') },
    { group: 'Điều hướng', title: 'Quản lý Thiết bị (104 máy)', sub: 'Danh sách cấu hình, IP & trạng thái', icon: 'fa-computer text-amber-600', action: () => window.switchTab && window.switchTab('computers') },
    { group: 'Điều hướng', title: 'Lịch Thi - Thực hành', sub: 'Lịch giảng dạy & 276 ca thi HK1 2026–2027', icon: 'fa-calendar-days text-indigo-600', action: () => window.switchTab && window.switchTab('schedule') },
    { group: 'Điều hướng', title: 'Bảo trì & Sự cố', sub: 'Theo dõi phiếu báo hỏng & sửa chữa', icon: 'fa-wrench text-rose-600', action: () => window.switchTab && window.switchTab('maintenance') },
    { group: 'Điều hướng', title: 'Báo cáo – Thống kê', sub: 'Tổng hợp báo cáo & xuất Excel', icon: 'fa-chart-column text-teal-600', action: () => window.switchTab && window.switchTab('reports') }
  ];

  // 2. Phòng máy (PM1 - PM4)
  (window.appState.labs || []).forEach(lab => {
    const hay = `${lab.id} ${lab.name} ${lab.roomCode} ${lab.description}`.toLowerCase();
    if (!q || hay.includes(q)) {
      items.push({
        group: 'Phòng thực hành',
        title: `${lab.name} (${lab.totalComputers} máy)`,
        sub: lab.hardwareSummary || lab.description,
        icon: 'fa-building text-[#1976D2]',
        action: () => window.navigateToLab && window.navigateToLab(lab.id)
      });
    }
  });

  // 3. Máy tính (104 máy)
  if (q.length >= 1) {
    const matchedComps = (window.appState.computers || []).filter(c => {
      const hay = `${c.id} ${c.name} ${c.labId} ${c.ipAddress || ''} ${c.status || ''}`.toLowerCase();
      return hay.includes(q);
    }).slice(0, 8);
    matchedComps.forEach(c => {
      items.push({
        group: 'Máy tính',
        title: `${c.id} • ${c.name}`,
        sub: `${c.labId} • IP: ${c.ipAddress || '--'} • Trạng thái: ${c.status}`,
        icon: 'fa-desktop text-emerald-600',
        action: () => {
          if (typeof window.locateComputerOn2D === 'function') {
            window.locateComputerOn2D(c.id);
          } else if (typeof window.navigateToLab === 'function') {
            window.navigateToLab(c.labId);
          }
        }
      });
    });

    // 4. Lịch thực hành & Lịch thi
    const matchedSch = (window.appState.schedules || []).filter(s => {
      const hay = `${s.subject || ''} ${s.lecturer || ''} ${s.labId || ''} ${s.date || ''} ${s.className || ''}`.toLowerCase();
      return hay.includes(q);
    }).slice(0, 6);
    matchedSch.forEach(s => {
      items.push({
        group: s.type === 'Thi kết thúc học phần' ? 'Lịch thi' : 'Lịch thực hành',
        title: `${s.subject || 'Ca học'} (${s.labId})`,
        sub: `${s.date} • ${s.shift || ''} • GV: ${s.lecturer || '--'}`,
        icon: 'fa-calendar-check text-indigo-600',
        action: () => window.switchTab && window.switchTab('schedule')
      });
    });
  }

  navActions.forEach(a => {
    if (!q || `${a.title} ${a.sub}`.toLowerCase().includes(q)) items.push(a);
  });

  window._cmdPaletteItems = items.slice(0, 14);
  if (window._cmdPaletteActiveIdx >= window._cmdPaletteItems.length) {
    window._cmdPaletteActiveIdx = 0;
  }

  if (window._cmdPaletteItems.length === 0) {
    container.innerHTML = `
      <div class="py-8 text-center text-slate-400">
        <i class="fa-regular fa-face-meh text-2xl mb-2 block"></i>
        Không tìm thấy kết quả phù hợp cho "<strong class="text-slate-600">${q}</strong>"
      </div>
    `;
    return;
  }

  container.innerHTML = window._cmdPaletteItems.map((it, idx) => `
    <button type="button" onclick="window.executeCommandPaletteItem(${idx})"
      class="w-full text-left px-3 py-2 rounded-xl border border-transparent hover:bg-blue-50 hover:border-blue-200 flex items-center justify-between gap-3 transition cursor-pointer ${idx === window._cmdPaletteActiveIdx ? 'cmd-item-active' : ''}">
      <div class="flex items-center gap-3 min-w-0">
        <div class="w-8 h-8 rounded-lg bg-slate-100 flex items-center justify-center shrink-0">
          <i class="fa-solid ${it.icon} text-xs"></i>
        </div>
        <div class="min-w-0">
          <div class="font-bold text-slate-800 truncate">${it.title}</div>
          <div class="text-[11px] text-slate-500 truncate">${it.sub || ''}</div>
        </div>
      </div>
      <span class="px-2 py-0.5 rounded-md bg-slate-100 text-slate-600 text-[10px] font-semibold shrink-0">${it.group}</span>
    </button>
  `).join('');
};

function initAcademicEnterpriseUX() {
  // Khôi phục trạng thái thu gọn Sidebar
  try {
    if (localStorage.getItem('tnus_sidebar_collapsed') === '1') {
      window.toggleSidebarCollapse(true);
    }
    if (localStorage.getItem('tnus_theme') === 'dark') {
      window.toggleAppTheme('dark');
    }
  } catch (e) {}

  // Gắn sự kiện ô tìm kiếm Command Palette
  const cmdInput = document.getElementById('cmd-palette-input');
  if (cmdInput && !cmdInput.dataset.bound) {
    cmdInput.dataset.bound = '1';
    cmdInput.addEventListener('input', e => {
      window._cmdPaletteActiveIdx = 0;
      window.renderCommandPaletteResults(e.target.value);
    });
    cmdInput.addEventListener('keydown', e => {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        if (window._cmdPaletteItems.length > 0) {
          window._cmdPaletteActiveIdx = (window._cmdPaletteActiveIdx + 1) % window._cmdPaletteItems.length;
          window.renderCommandPaletteResults(cmdInput.value);
        }
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        if (window._cmdPaletteItems.length > 0) {
          window._cmdPaletteActiveIdx = (window._cmdPaletteActiveIdx - 1 + window._cmdPaletteItems.length) % window._cmdPaletteItems.length;
          window.renderCommandPaletteResults(cmdInput.value);
        }
      } else if (e.key === 'Enter') {
        e.preventDefault();
        window.executeCommandPaletteItem(window._cmdPaletteActiveIdx);
      } else if (e.key === 'Escape') {
        window.closeCommandPalette();
      }
    });
  }

  // Phím tắt toàn cục Ctrl + K / Cmd + K và Esc
  if (!window._tnusCmdKeyBound) {
    window._tnusCmdKeyBound = true;
    document.addEventListener('keydown', e => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        const modal = document.getElementById('global-command-palette');
        if (modal && !modal.classList.contains('hidden')) {
          window.closeCommandPalette();
        } else {
          window.openCommandPalette();
        }
      } else if (e.key === 'Escape') {
        window.closeCommandPalette();
      }
    });
  }
}

// ============================================================================
// KHỞI CHẠY ỨNG DỤNG TOÀN DIỆN KHOA TOÁN - TIN • TNUS
// Đảm bảo chạy an toàn sau khi mọi module, hàm phân quyền và dữ liệu đã nạp 100%
// ============================================================================
if (typeof document !== 'undefined') {
  const bootAll = () => {
    initApplication();
    initAcademicEnterpriseUX();
  };
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', bootAll);
  } else {
    bootAll();
  }
}

import * as XLSX from 'xlsx';
import {
  AgentTaskStep,
  Computer,
  CoordinatorActionLink,
  IncidentCategory,
  RoomId,
  STATUS_META,
} from '../data/types';
import { useLabStore } from '../store/useLabStore';

export interface CoordinatorExecutionResult {
  replyText: string;
  steps: AgentTaskStep[];
  actions: CoordinatorActionLink[];
}

function extractRoomId(text: string): RoomId | 'ALL' {
  const m = text.toLowerCase().match(/pm\s*([1-4])/);
  return m ? (`PM${m[1]}` as RoomId) : 'ALL';
}

function extractComputerId(text: string): string | null {
  const upper = text.toUpperCase();
  const full = upper.match(/PM[1-4]-PC\d{3}/);
  if (full) return full[0];
  const short = upper.match(/(PM[1-4])[\s-]+(?:PC|MÁY|MAY)?[\s-]*(\d{1,3})/);
  if (short) return `${short[1]}-PC${short[2].padStart(3, '0')}`;
  return null;
}

function detectIncidentCategory(lower: string): IncidentCategory {
  if (/mạng|mang|lan|wifi|switch|internet/.test(lower)) return 'network';
  if (/treo|đơ|do|lag|chậm|cham/.test(lower)) return 'hang';
  if (/phần mềm|phan mem|win|windows|office|ide|java|python|cài/.test(lower)) return 'software';
  return 'hardware';
}

export function exportLabExcelReport(targetRoom: RoomId | 'ALL' = 'ALL'): string {
  const state = useLabStore.getState();
  const computers =
    targetRoom === 'ALL' ? state.computers : state.computers.filter((c) => c.roomId === targetRoom);
  const schedules =
    targetRoom === 'ALL' ? state.schedules : state.schedules.filter((s) => s.roomId === targetRoom);
  const incidents =
    targetRoom === 'ALL' ? state.incidents : state.incidents.filter((i) => i.roomId === targetRoom);

  const wb = XLSX.utils.book_new();
  const compRows = computers.map((c: Computer) => ({
    'Mã máy': c.id,
    Phòng: c.roomId,
    'Dòng máy (Thực tế)': c.brandModel,
    CPU: c.cpu || 'Chưa kiểm kê',
    RAM: c.ram || 'Chưa kiểm kê',
    'Ổ cứng': c.storage || 'Chưa kiểm kê',
    'Số Sê-ri': c.serialNumber || 'Chưa kiểm kê',
    'Ngày mua': c.purchaseDate || 'Chưa kiểm kê',
    'Trạng thái': STATUS_META[c.status].label,
    'Ghi chú tình trạng': c.conditionNote || 'Chưa kiểm kê',
  }));
  const schRows = schedules.map((s) => ({
    'Mã lịch': s.id,
    Phòng: s.roomId,
    Ngày: s.date,
    Tiết: `${s.startPeriod}-${s.endPeriod}`,
    'Môn học': s.subject,
    'Giảng viên': s.lecturer,
    Lớp: s.className,
    'Sĩ số': s.studentCount,
    Loại: s.kind === 'exam' ? 'Lịch thi' : 'Thực hành',
  }));
  const incRows = incidents.map((i) => ({
    'Mã phiếu': i.id,
    'Mã máy': i.computerId,
    Phòng: i.roomId,
    'Tiêu đề': i.title,
    'Trạng thái Kanban': i.kanbanStage,
    'Bước dòng việc': i.workflowStep,
    'Thời điểm': i.createdAt,
  }));

  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(compRows), 'Danh_Sach_May');
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(schRows), 'Lich_Thuc_Hanh');
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(incRows), 'Su_Co_Bao_Tri');

  const fileName =
    targetRoom === 'ALL'
      ? 'QUAN_LY_PHONG_MAY_KHOA_TOAN_TIN.xlsx'
      : `BAO_CAO_${targetRoom}_KHOA_TOAN_TIN.xlsx`;
  XLSX.writeFile(wb, fileName, { bookType: 'xlsx' });
  return fileName;
}

/**
 * Bộ điều phối vận hành thực tế:
 * Đọc trực tiếp dữ liệu live từ Zustand store và thực thi thật các nghiệp vụ:
 * 1. Báo lỗi / tạo phiếu sự cố thật lên Kanban + đổi màu máy trên 3D
 * 2. Lập lịch bảo trì thật cho máy/phòng
 * 3. Chuyển trạng thái sẵn sàng / tắt máy hàng loạt theo phòng
 * 4. Định vị mở trực tiếp phòng hoặc máy tính cụ thể trong 3D
 * 5. Xuất báo cáo Excel .xlsx trực tiếp
 * 6. Rà soát toàn diện 3 phân hệ (Kiểm kê – Bảo trì – An ninh mạng) theo dữ liệu thực tế
 */
export function executeCoordinatorCommand(prompt: string): CoordinatorExecutionResult {
  const store = useLabStore.getState();
  const lower = prompt.toLowerCase().trim();
  const targetRoom = extractRoomId(prompt);
  const compId = extractComputerId(prompt);
  const nowId = Date.now();

  // 1. Lệnh xuất Excel trực tiếp
  if (/xuất\s*(excel|báo cáo|bao cao|xlsx)|export/i.test(lower)) {
    const fileName = exportLabExcelReport(targetRoom);
    return {
      replyText: `Đã xuất báo cáo thực tế thành công: ${fileName}`,
      steps: [
        {
          id: `st-${nowId}`,
          agent: 'Kiểm kê',
          label: `Tổng hợp dữ liệu ${targetRoom === 'ALL' ? '104 máy (4 phòng)' : targetRoom}`,
          status: 'pending',
          detail: `Tệp ${fileName} (3 sheet, chuẩn Excel 2019 không macro) đã được tải về máy.`,
        },
      ],
      actions: [{ label: 'Xuất lại Excel (.xlsx)', kind: 'export_excel', roomId: targetRoom === 'ALL' ? undefined : targetRoom }],
    };
  }

  // 2. Lệnh xóa dữ liệu giả lập
  if (/xóa.*giả lập|xoa.*gia lap|dọn.*mẫu/i.test(lower)) {
    store.clearSimulatedSeedData();
    return {
      replyText: 'Đã dọn sạch toàn bộ dữ liệu gắn nhãn "Dữ liệu giả lập". Hệ thống hiện chỉ giữ dữ liệu vận hành thực tế.',
      steps: [
        {
          id: `st-${nowId}`,
          agent: 'Kiểm kê',
          label: 'Làm sạch phiếu sự cố & lịch sử mẫu giả lập',
          status: 'pending',
          detail: 'Đã giữ nguyên toàn bộ 104 máy và lịch thực hành / lịch thi thật.',
        },
      ],
      actions: [{ label: 'Xem Kanban thực tế', kind: 'open_kanban' }],
    };
  }

  // 3. Lệnh báo lỗi / tạo phiếu sự cố THẬT cho 1 máy
  if (/(báo lỗi|bao loi|báo hỏng|bao hong|sự cố|su co|hỏng|hong)/i.test(lower) && compId) {
    const comp = store.computers.find((c) => c.id === compId);
    if (comp) {
      const cat = detectIncidentCategory(lower);
      store.createIncident({
        computerId: comp.id,
        roomId: comp.roomId,
        category: cat,
        title: prompt.trim(),
        description: `Phiếu sự cố được tạo trực tiếp qua Trợ lý điều phối cho máy ${comp.id}.`,
        severity: cat === 'hardware' || cat === 'network' ? 'high' : 'medium',
        dataSource: 'real',
      });
      store.setActiveRoomId(comp.roomId);
      store.setActiveWorkspaceTab('scene3d');
      store.selectComputer(comp.id);

      return {
        replyText: `Đã tạo phiếu sự cố thực tế cho máy ${comp.id} (${comp.roomId}), chuyển trạng thái máy sang Lỗi (đỏ) trên sơ đồ 3D và đưa lên bảng Kanban:`,
        steps: [
          {
            id: `st-${nowId}-1`,
            agent: 'Bảo trì',
            label: `Ghi nhận sự cố & đổi trạng thái máy ${comp.id}`,
            status: 'pending',
            detail: `Đã đánh dấu ${comp.id} màu đỏ trên 3D và gắn phiếu mới vào cột "Mới" trên Kanban.`,
          },
          {
            id: `st-${nowId}-2`,
            agent: 'An ninh mạng',
            label: `Cô lập cảnh báo & mở hồ sơ chi tiết ${comp.id}`,
            status: 'pending',
            detail: 'Đã mở sẵn bảng chi tiết bên phải để cán bộ theo dõi & phân công xử lý.',
          },
        ],
        actions: [
          { label: `Định vị ${comp.id} trên 3D`, kind: 'open_computer', roomId: comp.roomId, computerId: comp.id },
          { label: 'Mở bảng Kanban', kind: 'open_kanban' },
          { label: 'Xem Dòng việc', kind: 'open_workflow' },
        ],
      };
    }
  }

  // 4. Lệnh lập kế hoạch bảo trì THẬT
  if (/(bảo trì|bao tri|vệ sinh|ve sinh|sửa chữa|sua chua)/i.test(lower) && (compId || targetRoom !== 'ALL')) {
    const targetComp = compId
      ? store.computers.find((c) => c.id === compId)
      : store.computers.find((c) => c.roomId === targetRoom);
    if (targetComp) {
      store.addMaintenanceTask({
        computerId: targetComp.id,
        roomId: targetComp.roomId,
        title: prompt.trim(),
        status: 'pending',
        scheduledDate: store.simConfig.simDate,
        assignee: 'ThS. Trịnh Minh Phú',
        notes: 'Lập trực tiếp qua Trợ lý điều phối',
        dataSource: 'real',
      });
      store.updateComputerInventory(targetComp.id, { status: 'maintenance' });
      store.setActiveRoomId(targetComp.roomId);
      store.selectComputer(targetComp.id);

      return {
        replyText: `Đã lập kế hoạch bảo trì thực tế cho ${targetComp.id} (${targetComp.roomId}) và chuyển trạng thái máy sang Bảo trì (vàng):`,
        steps: [
          {
            id: `st-${nowId}-1`,
            agent: 'Bảo trì',
            label: `Tạo đầu việc bảo trì ngày ${store.simConfig.simDate}`,
            status: 'pending',
            detail: `Đã lưu phiếu bảo trì vào mục Bảo trì và cập nhật màu vàng trên sơ đồ 3D.`,
          },
        ],
        actions: [
          { label: `Mở ${targetComp.id} trên 3D`, kind: 'open_computer', roomId: targetComp.roomId, computerId: targetComp.id },
        ],
      };
    }
  }

  // 5. Lệnh đặt trạng thái sẵn sàng / tắt máy hàng loạt theo phòng
  if (targetRoom !== 'ALL' && /(sẵn sàng|san sang|bật|bat|rảnh|ranh|tắt|tat)/i.test(lower)) {
    const isOff = /(tắt|tat)/i.test(lower);
    const changed = store.setRoomOperationalStatus(targetRoom, isOff ? 'off' : 'available');
    store.setActiveRoomId(targetRoom);
    store.setActiveWorkspaceTab('scene3d');
    return {
      replyText: `Đã cập nhật trạng thái thực tế phòng ${targetRoom}: ${changed} máy được chuyển sang "${
        isOff ? 'Tắt' : 'Rảnh (Sẵn sàng)'
      }" (giữ nguyên các máy đang lỗi/bảo trì):`,
      steps: [
        {
          id: `st-${nowId}-1`,
          agent: 'Bảo trì',
          label: `Đồng bộ trạng thái toàn phòng ${targetRoom}`,
          status: 'pending',
          detail: `Đã cập nhật ${changed} máy và ghi lịch sử vận hành tự động.`,
        },
      ],
      actions: [{ label: `Xem ${targetRoom} trên 3D`, kind: 'open_room', roomId: targetRoom }],
    };
  }

  // 6. Lệnh mở / định vị 1 máy cụ thể
  if (compId) {
    const comp = store.computers.find((c) => c.id === compId);
    if (comp) {
      store.setActiveRoomId(comp.roomId);
      store.setActiveWorkspaceTab('scene3d');
      store.selectComputer(comp.id);
      return {
        replyText: `Đã định vị máy ${comp.id} (${comp.roomId} • ${comp.brandModel}) trên cảnh 3D và mở bảng thông tin chi tiết bên phải.`,
        steps: [
          {
            id: `st-${nowId}`,
            agent: 'Kiểm kê',
            label: `Tra cứu hồ sơ máy ${comp.id}`,
            status: 'pending',
            detail: `Trạng thái: ${STATUS_META[comp.status].label} • Kiểm kê: ${
              comp.inventoried ? 'Đã nhập thông số' : 'Chưa kiểm kê'
            }.`,
          },
        ],
        actions: [
          { label: `Mở chi tiết ${comp.id}`, kind: 'open_computer', roomId: comp.roomId, computerId: comp.id },
        ],
      };
    }
  }

  // 7. Mặc định: Rà soát vận hành thực tế theo phòng hoặc toàn bộ 4 phòng
  if (targetRoom !== 'ALL') {
    store.setActiveRoomId(targetRoom);
  }
  const scoped = targetRoom === 'ALL' ? store.computers : store.computers.filter((c) => c.roomId === targetRoom);
  const uninventoried = scoped.filter((c) => !c.inventoried).length;
  const inUse = scoped.filter((c) => c.status === 'in_use').length;
  const available = scoped.filter((c) => c.status === 'available').length;
  const errorComps = scoped.filter((c) => c.status === 'error');
  const maintComps = scoped.filter((c) => c.status === 'maintenance');
  const openInc = store.incidents.filter(
    (i) => i.kanbanStage !== 'done' && (targetRoom === 'ALL' || i.roomId === targetRoom)
  );
  const todaySch = store.schedules.filter(
    (s) => s.date === store.simConfig.simDate && (targetRoom === 'ALL' || s.roomId === targetRoom)
  );
  const scopeLabel = targetRoom === 'ALL' ? 'toàn bộ 4 phòng (104 máy)' : `phòng ${targetRoom} (${scoped.length} máy)`;

  const actions: CoordinatorActionLink[] = [];
  if (targetRoom !== 'ALL') {
    actions.push({ label: `Xem ${targetRoom} trên 3D`, kind: 'open_room', roomId: targetRoom });
  }
  if (errorComps[0]) {
    actions.push({
      label: `Kiểm tra máy lỗi ${errorComps[0].id}`,
      kind: 'open_computer',
      roomId: errorComps[0].roomId,
      computerId: errorComps[0].id,
    });
  }
  if (openInc.length > 0) {
    actions.push({ label: `Mở Kanban (${openInc.length} phiếu)`, kind: 'open_kanban' });
  }
  actions.push({
    label: 'Xuất báo cáo Excel',
    kind: 'export_excel',
    roomId: targetRoom === 'ALL' ? undefined : targetRoom,
  });

  return {
    replyText: `Kết quả rà soát dữ liệu thực tế cho ${scopeLabel} (ngày ${store.simConfig.simDate}):`,
    steps: [
      {
        id: `step-inv-${nowId}`,
        agent: 'Kiểm kê',
        label: `Rà soát tài sản & trạng thái ${scopeLabel}`,
        status: 'pending',
        detail: `Đang dùng: ${inUse} • Rảnh: ${available} • Chưa kiểm kê: ${uninventoried}/${scoped.length} máy.`,
      },
      {
        id: `step-mnt-${nowId + 1}`,
        agent: 'Bảo trì',
        label: `Tổng hợp sự cố & bảo trì ${targetRoom === 'ALL' ? 'PM1–PM4' : targetRoom}`,
        status: 'pending',
        detail:
          errorComps.length > 0
            ? `${errorComps.length} máy lỗi (${errorComps.map((c) => c.id).join(', ')}), ${maintComps.length} máy bảo trì, ${openInc.length} phiếu Kanban đang mở.`
            : `0 máy lỗi, ${maintComps.length} máy đang bảo trì, ${openInc.length} phiếu Kanban đang mở.`,
      },
      {
        id: `step-sec-${nowId + 2}`,
        agent: 'An ninh mạng',
        label: `Đối chiếu lịch thực hành & lịch thi ngày ${store.simConfig.simDate}`,
        status: 'pending',
        detail:
          todaySch.length > 0
            ? `Có ${todaySch.length} ca học/thi trong ngày (${todaySch.map((s) => `${s.roomId} Tiết ${s.startPeriod}-${s.endPeriod}`).join(', ')}).`
            : 'Chưa có ca học/thi nào bị xung đột trong ngày hiện tại.',
      },
    ],
    actions,
  };
}

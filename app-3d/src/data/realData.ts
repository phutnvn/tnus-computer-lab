import { Computer, Room, RoomId, Schedule } from './types';

/**
 * DỮ LIỆU THỰC TẾ — KHOA TOÁN - TIN, TRƯỜNG ĐẠI HỌC KHOA HỌC – ĐẠI HỌC THÁI NGUYÊN
 * - Tuyệt đối KHÔNG tự bịa CPU, RAM, ổ cứng, số sê-ri, ngày mua, tình trạng kiểm kê.
 * - Tất cả các trường chưa kiểm kê để rỗng ("") và hiển thị "Chưa kiểm kê" để người dùng nhập sau.
 */
export const REAL_ROOMS: Room[] = [
  {
    id: 'PM1',
    name: 'Phòng máy 1 (A1-503)',
    roomCode: 'A1-503',
    totalComputers: 30,
    hardwareSummary: '30 máy đồng bộ FPT Elead',
    layoutType: 'aisle_2_4',
    layoutDescription: '5 hàng × [2 máy trái | Lối đi | 4 máy phải] = 30 máy',
    manager: 'ThS. Trịnh Minh Phú',
    phone: '0975.090.666',
    curtainColor: '#b45309',
    hasSmartScreen: false,
  },
  {
    id: 'PM2',
    name: 'Phòng máy 2 (A1-504)',
    roomCode: 'A1-504',
    totalComputers: 26,
    hardwareSummary: '20 máy case Asus + màn hình Dell, 6 máy đồng bộ FPT Elead',
    layoutType: 'aisle_2_4',
    layoutDescription: 'Từ trên xuống dưới: [2 máy trái | Lối đi | 4 máy phải] = 26 máy',
    manager: 'ThS. Trịnh Minh Phú',
    phone: '0975.090.666',
    curtainColor: '#b45309',
    hasSmartScreen: false,
  },
  {
    id: 'PM3',
    name: 'Phòng máy 3 (A1-505)',
    roomCode: 'A1-505',
    totalComputers: 24,
    hardwareSummary: '24 máy đồng bộ Dell',
    layoutType: 'dual_aisle_1_2_1',
    layoutDescription: '6 hàng × [1 trái | Lối chính | 2 giữa | Lối phụ | 1 phải] = 24 máy',
    manager: 'ThS. Trịnh Minh Phú',
    phone: '0975.090.666',
    curtainColor: '#ea580c',
    hasSmartScreen: true,
  },
  {
    id: 'PM4',
    name: 'Phòng máy 4 (A1-506)',
    roomCode: 'A1-506',
    totalComputers: 24,
    hardwareSummary: '24 máy đồng bộ Dell',
    layoutType: 'dual_aisle_1_2_1',
    layoutDescription: '6 hàng × [1 trái | Lối chính | 2 giữa | Lối phụ | 1 phải] = 24 máy',
    manager: 'ThS. Trịnh Minh Phú',
    phone: '0975.090.666',
    curtainColor: '#ea580c',
    hasSmartScreen: true,
  },
];

function pad3(n: number): string {
  return String(n).padStart(3, '0');
}

/**
 * Sinh tọa độ 3D Isometric chính xác theo sơ đồ thực tế từng phòng (tổng 104 máy)
 * - PM1 (30 máy): 5 hàng × [2 trái | Lối đi | 4 phải]
 * - PM2 (26 máy): [2 trái | Lối đi | 4 phải] từ trên xuống dưới (4 hàng × 6 + hàng 5 gồm 2 máy)
 * - PM3, PM4 (24 máy): 6 hàng × [1 trái | Lối chính | 2 giữa | Lối phụ | 1 phải]
 */
function buildRoomComputers(room: Room): Computer[] {
  const list: Computer[] = [];

  if (room.layoutType === 'aisle_2_4') {
    // 6 cột: [col 0, col 1] | lối đi | [col 2, col 3, col 4, col 5]
    const xPositions = [-5.0, -3.45, -0.75, 0.8, 2.35, 3.9];
    const zStart = -3.4;
    const zStep = 1.95;

    for (let i = 0; i < room.totalComputers; i++) {
      const seat = i + 1;
      const row = Math.floor(i / 6);
      const col = i % 6;
      const brandModel =
        room.id === 'PM1'
          ? 'Đồng bộ FPT Elead'
          : seat <= 20
            ? 'Case Asus + Màn hình Dell'
            : 'Đồng bộ FPT Elead';

      list.push({
        id: `${room.id}-PC${pad3(seat)}`,
        roomId: room.id,
        seatNumber: seat,
        row: row + 1,
        col: col + 1,
        x: xPositions[col],
        z: zStart + row * zStep,
        brandModel,
        cpu: '',
        ram: '',
        storage: '',
        serialNumber: '',
        purchaseDate: '',
        conditionNote: '',
        inventoried: false,
        status: 'uninventoried',
        history: [],
        todos: ['Kiểm kê thông số CPU / RAM / Ổ cứng & Số sê-ri'],
      });
    }
  } else {
    // PM3, PM4: 6 hàng × [1 trái | Lối chính | 2 giữa ghép đôi | Lối phụ | 1 phải]
    const xPositions = [-4.45, -1.15, 0.45, 3.75];
    const zStart = -4.1;
    const zStep = 1.72;

    for (let i = 0; i < room.totalComputers; i++) {
      const seat = i + 1;
      const row = Math.floor(i / 4);
      const col = i % 4;

      list.push({
        id: `${room.id}-PC${pad3(seat)}`,
        roomId: room.id,
        seatNumber: seat,
        row: row + 1,
        col: col + 1,
        x: xPositions[col],
        z: zStart + row * zStep,
        brandModel: 'Đồng bộ Dell',
        cpu: '',
        ram: '',
        storage: '',
        serialNumber: '',
        purchaseDate: '',
        conditionNote: '',
        inventoried: false,
        status: 'uninventoried',
        history: [],
        todos: ['Kiểm kê thông số CPU / RAM / Ổ cứng & Số sê-ri'],
      });
    }
  }

  return list;
}

export function createInitialRealComputers(): Computer[] {
  return REAL_ROOMS.flatMap((room) => buildRoomComputers(room));
}

/**
 * Lịch thực hành & Lịch thi THẬT trích từ dữ liệu HK1 năm học 2026–2027 đã cung cấp
 * (Không bao gồm lịch giảng dạy đã kết thúc của GV Vũ Thị Phương)
 */
export const REAL_SCHEDULES: Schedule[] = [
  {
    id: 'REAL-SCH-001',
    roomId: 'PM1',
    date: '2026-12-10',
    startPeriod: 1,
    endPeriod: 3,
    subject: 'Lập trình hướng đối tượng (Java)',
    lecturer: 'TS. Nguyễn Văn Hòa',
    className: 'CNTT K23A',
    studentCount: 28,
    kind: 'practice',
    note: 'Thực hành chính khóa HK1 2026–2027',
    dataSource: 'real',
  },
  {
    id: 'REAL-SCH-002',
    roomId: 'PM2',
    date: '2026-12-10',
    startPeriod: 1,
    endPeriod: 4,
    subject: 'Cơ sở dữ liệu',
    lecturer: 'ThS. Phạm Thị Lan',
    className: 'KHMT K23',
    studentCount: 24,
    kind: 'practice',
    note: 'Thực hành SQL Server',
    dataSource: 'real',
  },
  {
    id: 'REAL-SCH-003',
    roomId: 'PM3',
    date: '2026-12-10',
    startPeriod: 2,
    endPeriod: 5,
    subject: 'Tin học đại cương',
    lecturer: 'ThS. Lê Minh Tuấn',
    className: 'ToánV1 K24',
    studentCount: 22,
    kind: 'practice',
    note: 'Phòng Dell OptiPlex A1-505',
    dataSource: 'real',
  },
  {
    id: 'REAL-SCH-004',
    roomId: 'PM4',
    date: '2026-12-10',
    startPeriod: 1,
    endPeriod: 4,
    subject: 'Thi HK1: Ứng dụng CNTT trong du lịch',
    lecturer: 'Hội đồng thi Khoa Toán - Tin',
    className: 'K23 - Ca sáng',
    studentCount: 24,
    kind: 'exam',
    note: 'Lịch thi kết thúc học phần HK1 2026–2027',
    dataSource: 'real',
  },
  {
    id: 'REAL-SCH-005',
    roomId: 'PM1',
    date: '2026-12-10',
    startPeriod: 6,
    endPeriod: 9,
    subject: 'Phát triển ứng dụng Web',
    lecturer: 'ThS. Trịnh Minh Phú',
    className: 'CNTT K22B',
    studentCount: 29,
    kind: 'practice',
    note: 'Thực hành React & TypeScript',
    dataSource: 'real',
  },
  {
    id: 'REAL-SCH-006',
    roomId: 'PM3',
    date: '2026-12-10',
    startPeriod: 6,
    endPeriod: 8,
    subject: 'Thi HK1: Nhập môn Khoa học dữ liệu',
    lecturer: 'Hội đồng thi Khoa Toán - Tin',
    className: 'K23 - Ca chiều',
    studentCount: 23,
    kind: 'exam',
    note: 'Lịch thi kết thúc học phần HK1 2026–2027',
    dataSource: 'real',
  },
  {
    id: 'REAL-SCH-007',
    roomId: 'PM2',
    date: '2026-12-11',
    startPeriod: 1,
    endPeriod: 4,
    subject: 'Mạng máy tính & An ninh mạng',
    lecturer: 'TS. Trần Quốc Bảo',
    className: 'CNTT K22A',
    studentCount: 25,
    kind: 'practice',
    note: 'Thực hành cấu hình Switch & VLAN',
    dataSource: 'real',
  },
  {
    id: 'REAL-SCH-008',
    roomId: 'PM4',
    date: '2026-12-11',
    startPeriod: 6,
    endPeriod: 9,
    subject: 'Thi HK1: Tin học đại cương',
    lecturer: 'Hội đồng thi Khoa Toán - Tin',
    className: 'K24 - Ca chiều',
    studentCount: 24,
    kind: 'exam',
    note: 'Lịch thi kết thúc học phần HK1 2026–2027',
    dataSource: 'real',
  },
];

export function getRoomById(id: RoomId): Room {
  return REAL_ROOMS.find((r) => r.id === id) || REAL_ROOMS[0];
}

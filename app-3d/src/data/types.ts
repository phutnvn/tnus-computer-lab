export type RoomId = 'PM1' | 'PM2' | 'PM3' | 'PM4';

export type ComputerStatus =
  | 'in_use'         // Đang dùng (xanh dương)
  | 'available'      // Rảnh (xanh lá)
  | 'error'          // Lỗi (đỏ)
  | 'maintenance'    // Bảo trì (vàng)
  | 'off'            // Tắt (xám)
  | 'uninventoried'; // Chưa kiểm kê (trắng viền nét đứt)

export type IncidentCategory = 'hang' | 'network' | 'software' | 'hardware';

export type KanbanStage = 'new' | 'in_progress' | 'waiting_parts' | 'done';

export type WorkflowStep = 'received' | 'diagnosed' | 'fixing' | 'testing' | 'closed';

export type DataSourceTag = 'real' | 'simulated';

export type SidebarNavId =
  | 'overview'
  | 'rooms'
  | 'schedule'
  | 'incidents'
  | 'maintenance'
  | 'reports'
  | 'settings';

export type WorkspaceTabId = 'scene3d' | 'workflow' | 'kanban';

export interface Room {
  id: RoomId;
  name: string;
  roomCode: string;
  totalComputers: number;
  hardwareSummary: string;
  layoutType: 'aisle_2_4' | 'dual_aisle_1_2_1';
  layoutDescription: string;
  manager: string;
  phone: string;
  curtainColor: string;
  hasSmartScreen: boolean;
}

export interface ComputerHistoryEntry {
  id: string;
  timestamp: string;
  event: string;
  actor: string;
  dataSource: DataSourceTag;
}

export interface Computer {
  id: string; // e.g. PM1-PC001
  roomId: RoomId;
  seatNumber: number;
  row: number;
  col: number;
  x: number; // 3D world X coordinate
  z: number; // 3D world Z coordinate
  brandModel: string;
  // Các trường kiểm kê thực tế — KHÔNG tự bịa, mặc định rỗng ("Chưa kiểm kê")
  cpu: string;
  ram: string;
  storage: string;
  serialNumber: string;
  purchaseDate: string;
  conditionNote: string;
  inventoried: boolean;
  status: ComputerStatus;
  currentStudent?: string;
  history: ComputerHistoryEntry[];
  todos: string[];
}

export interface Schedule {
  id: string;
  roomId: RoomId;
  date: string; // YYYY-MM-DD
  startPeriod: number; // 1..10
  endPeriod: number;   // 1..10
  subject: string;
  lecturer: string;
  className: string;
  studentCount: number;
  kind: 'practice' | 'exam';
  note?: string;
  dataSource: DataSourceTag;
}

export interface Session {
  id: string;
  scheduleId: string;
  roomId: RoomId;
  subject: string;
  lecturer: string;
  activeComputerIds: string[];
  startedAt: string;
  active: boolean;
}

export interface Incident {
  id: string;
  computerId: string;
  roomId: RoomId;
  category: IncidentCategory;
  title: string;
  description: string;
  severity: 'low' | 'medium' | 'high';
  kanbanStage: KanbanStage;
  workflowStep: WorkflowStep;
  createdAt: string;
  resolvedAt?: string;
  resolutionMinutes?: number;
  assignee: string;
  dataSource: DataSourceTag;
}

export interface MaintenanceTask {
  id: string;
  computerId: string;
  roomId: RoomId;
  title: string;
  status: 'pending' | 'in_progress' | 'done';
  scheduledDate: string;
  assignee: string;
  notes: string;
  dataSource: DataSourceTag;
}

export interface SimulationConfig {
  playing: boolean;
  speed: 1 | 5 | 20;
  simDate: string;     // YYYY-MM-DD
  simMinutes: number;  // minutes since 00:00 (e.g. 420 = 07:00)
  incidentProbability: number; // 0..0.35 per simulated hour per active room
  autoCreateTicket: boolean;
}

export interface AgentTaskStep {
  id: string;
  agent: 'Kiểm kê' | 'Bảo trì' | 'An ninh mạng';
  label: string;
  status: 'pending' | 'running' | 'done';
  detail?: string;
}

export interface CoordinatorActionLink {
  label: string;
  kind: 'open_room' | 'open_computer' | 'open_kanban' | 'open_workflow' | 'export_excel';
  roomId?: RoomId;
  computerId?: string;
}

export interface CoordinatorMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  timestamp: string;
  steps?: AgentTaskStep[];
  actions?: CoordinatorActionLink[];
}

export const STATUS_META: Record<
  ComputerStatus,
  { label: string; color: string; bgClass: string; textClass: string; borderClass: string }
> = {
  in_use: {
    label: 'Đang dùng',
    color: '#2563EB',
    bgClass: 'bg-blue-50 dark:bg-blue-950/60',
    textClass: 'text-blue-700 dark:text-blue-300',
    borderClass: 'border-blue-300 dark:border-blue-700',
  },
  available: {
    label: 'Rảnh',
    color: '#10B981',
    bgClass: 'bg-emerald-50 dark:bg-emerald-950/60',
    textClass: 'text-emerald-700 dark:text-emerald-300',
    borderClass: 'border-emerald-300 dark:border-emerald-700',
  },
  error: {
    label: 'Lỗi',
    color: '#EF4444',
    bgClass: 'bg-rose-50 dark:bg-rose-950/60',
    textClass: 'text-rose-700 dark:text-rose-300',
    borderClass: 'border-rose-300 dark:border-rose-700',
  },
  maintenance: {
    label: 'Bảo trì',
    color: '#F59E0B',
    bgClass: 'bg-amber-50 dark:bg-amber-950/60',
    textClass: 'text-amber-700 dark:text-amber-300',
    borderClass: 'border-amber-300 dark:border-amber-700',
  },
  off: {
    label: 'Tắt',
    color: '#64748B',
    bgClass: 'bg-slate-100 dark:bg-slate-800',
    textClass: 'text-slate-600 dark:text-slate-300',
    borderClass: 'border-slate-300 dark:border-slate-600',
  },
  uninventoried: {
    label: 'Chưa kiểm kê',
    color: '#F8FAFC',
    bgClass: 'bg-white dark:bg-slate-900',
    textClass: 'text-slate-600 dark:text-slate-300',
    borderClass: 'border-dashed border-slate-400 dark:border-slate-500',
  },
};

export const INCIDENT_CATEGORY_LABELS: Record<IncidentCategory, string> = {
  hang: 'Treo máy',
  network: 'Mất mạng LAN',
  software: 'Lỗi phần mềm',
  hardware: 'Hỏng phần cứng',
};

export const KANBAN_STAGE_LABELS: Record<KanbanStage, string> = {
  new: 'Mới',
  in_progress: 'Đang xử lý',
  waiting_parts: 'Chờ linh kiện',
  done: 'Hoàn thành',
};

export const WORKFLOW_STEPS: { id: WorkflowStep; label: string }[] = [
  { id: 'received', label: 'Tiếp nhận' },
  { id: 'diagnosed', label: 'Chẩn đoán' },
  { id: 'fixing', label: 'Xử lý' },
  { id: 'testing', label: 'Kiểm tra' },
  { id: 'closed', label: 'Đóng' },
];

export const PERIOD_TIME_MAP: Record<number, { start: number; end: number; label: string }> = {
  1: { start: 7 * 60, end: 7 * 60 + 50, label: '07:00 – 07:50' },
  2: { start: 7 * 60 + 55, end: 8 * 60 + 45, label: '07:55 – 08:45' },
  3: { start: 8 * 60 + 55, end: 9 * 60 + 45, label: '08:55 – 09:45' },
  4: { start: 9 * 60 + 55, end: 10 * 60 + 45, label: '09:55 – 10:45' },
  5: { start: 10 * 60 + 55, end: 11 * 60 + 45, label: '10:55 – 11:45' },
  6: { start: 13 * 60, end: 13 * 60 + 50, label: '13:00 – 13:50' },
  7: { start: 13 * 60 + 55, end: 14 * 60 + 45, label: '13:55 – 14:45' },
  8: { start: 14 * 60 + 55, end: 15 * 60 + 45, label: '14:55 – 15:45' },
  9: { start: 15 * 60 + 55, end: 16 * 60 + 45, label: '15:55 – 16:45' },
  10: { start: 16 * 60 + 55, end: 17 * 60 + 45, label: '16:55 – 17:45' },
};

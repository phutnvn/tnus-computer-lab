import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import {
  Computer,
  ComputerStatus,
  CoordinatorMessage,
  Incident,
  IncidentCategory,
  KanbanStage,
  MaintenanceTask,
  PERIOD_TIME_MAP,
  Room,
  RoomId,
  Schedule,
  Session,
  SidebarNavId,
  SimulationConfig,
  WorkflowStep,
  WorkspaceTabId,
} from '../data/types';
import { createInitialRealComputers, REAL_ROOMS, REAL_SCHEDULES } from '../data/realData';
import { SEED_SIMULATED_INCIDENTS, SEED_SIMULATED_MAINTENANCE } from '../data/seedSimulation';
import {
  deleteIncidentFromCloud,
  pullCloudSnapshot,
  pushComputerToCloud,
  pushIncidentToCloud,
  pushMaintenanceToCloud,
} from '../lib/supabaseClient';

export interface UsageLogPoint {
  hour: number;
  dayOfWeek: number; // 2..7
  roomId: RoomId;
  activeCount: number;
  totalCount: number;
}

interface LabStoreState {
  // Navigation & UI
  activeNav: SidebarNavId;
  activeRoomId: RoomId;
  activeWorkspaceTab: WorkspaceTabId;
  selectedComputerId: string | null;
  darkMode: boolean;

  // Core Data Models
  rooms: Room[];
  computers: Computer[];
  schedules: Schedule[];
  sessions: Session[];
  incidents: Incident[];
  maintenanceTasks: MaintenanceTask[];
  usageLogs: UsageLogPoint[];
  coordinatorMessages: CoordinatorMessage[];

  // Simulation Config
  simConfig: SimulationConfig;

  // Navigation Actions
  setActiveNav: (nav: SidebarNavId) => void;
  setActiveRoomId: (roomId: RoomId) => void;
  setActiveWorkspaceTab: (tab: WorkspaceTabId) => void;
  selectComputer: (computerId: string | null) => void;
  toggleDarkMode: () => void;

  // Computer Inventory & Status Actions
  updateComputerInventory: (
    computerId: string,
    patch: Partial<
      Pick<
        Computer,
        'cpu' | 'ram' | 'storage' | 'serialNumber' | 'purchaseDate' | 'conditionNote' | 'status' | 'inventoried'
      >
    >
  ) => void;
  addComputerTodo: (computerId: string, todo: string) => void;
  removeComputerTodo: (computerId: string, index: number) => void;
  bulkImportComputers: (rows: Partial<Computer>[]) => number;

  // Schedule Actions
  addSchedule: (schedule: Omit<Schedule, 'id'>) => void;
  updateSchedule: (id: string, patch: Partial<Schedule>) => void;
  deleteSchedule: (id: string) => void;

  // Incident & Kanban & Workflow Actions
  createIncident: (payload: {
    computerId: string;
    roomId: RoomId;
    category: IncidentCategory;
    title: string;
    description: string;
    severity?: 'low' | 'medium' | 'high';
    dataSource?: 'real' | 'simulated';
  }) => void;
  moveIncidentKanban: (incidentId: string, stage: KanbanStage) => void;
  advanceIncidentWorkflow: (incidentId: string, step: WorkflowStep) => void;
  deleteIncident: (incidentId: string) => void;

  // Maintenance Actions
  addMaintenanceTask: (task: Omit<MaintenanceTask, 'id'>) => void;
  updateMaintenanceStatus: (id: string, status: MaintenanceTask['status']) => void;

  // Simulation Engine Actions
  setSimConfig: (patch: Partial<SimulationConfig>) => void;
  advanceSimulationTick: () => void;
  applyDemoStatuses: () => void;
  loadSimulatedSeedData: () => void;
  clearSimulatedSeedData: () => void;

  // Coordinator Chat
  addCoordinatorMessage: (msg: CoordinatorMessage) => void;
  updateCoordinatorMessage: (id: string, patch: Partial<CoordinatorMessage>) => void;
  clearCoordinatorMessages: () => void;
  setRoomOperationalStatus: (roomId: RoomId, targetStatus: 'available' | 'off') => number;

  // Persistence Export / Import / Reset / Supabase Cloud Sync
  syncFromSupabaseCloud: () => Promise<{ ok: boolean; message: string }>;
  exportStateJson: () => string;
  importStateJson: (jsonText: string) => { ok: boolean; message: string };
  resetToRealBaseline: () => void;
}

const KANBAN_TO_WORKFLOW: Record<KanbanStage, WorkflowStep> = {
  new: 'received',
  in_progress: 'fixing',
  waiting_parts: 'diagnosed',
  done: 'closed',
};

const WORKFLOW_TO_KANBAN: Record<WorkflowStep, KanbanStage> = {
  received: 'new',
  diagnosed: 'waiting_parts',
  fixing: 'in_progress',
  testing: 'in_progress',
  closed: 'done',
};

function formatSimTime(date: string, minutes: number): string {
  const hh = String(Math.floor(minutes / 60) % 24).padStart(2, '0');
  const mm = String(minutes % 60).padStart(2, '0');
  return `${date} ${hh}:${mm}`;
}

function getScheduleMinuteRange(s: Schedule): { start: number; end: number } {
  const startInfo = PERIOD_TIME_MAP[s.startPeriod] || PERIOD_TIME_MAP[1];
  const endInfo = PERIOD_TIME_MAP[s.endPeriod] || PERIOD_TIME_MAP[5];
  return { start: startInfo.start, end: endInfo.end };
}

function makeDefaultUsageLogs(): UsageLogPoint[] {
  const logs: UsageLogPoint[] = [];
  const rooms: { id: RoomId; total: number }[] = [
    { id: 'PM1', total: 30 },
    { id: 'PM2', total: 26 },
    { id: 'PM3', total: 24 },
    { id: 'PM4', total: 24 },
  ];
  const hours = [7, 8, 9, 10, 11, 13, 14, 15, 16];
  for (let day = 2; day <= 7; day++) {
    for (const h of hours) {
      for (const r of rooms) {
        const factor =
          day === 7 ? 0.35 : h >= 8 && h <= 10 ? 0.82 : h >= 13 && h <= 15 ? 0.75 : 0.48;
        const jitter = ((day * 7 + h * 3 + r.total) % 5) * 0.04;
        const activeCount = Math.min(r.total, Math.round(r.total * Math.min(0.96, factor + jitter)));
        logs.push({ hour: h, dayOfWeek: day, roomId: r.id, activeCount, totalCount: r.total });
      }
    }
  }
  return logs;
}

const RANDOM_INCIDENT_TEMPLATES: {
  category: IncidentCategory;
  title: string;
  description: string;
  severity: 'low' | 'medium' | 'high';
}[] = [
  {
    category: 'hang',
    title: 'Treo máy trong giờ thực hành',
    description: 'Hệ điều hành không phản hồi khi biên dịch bài tập (tự sinh bởi động cơ mô phỏng).',
    severity: 'medium',
  },
  {
    category: 'network',
    title: 'Mất kết nối mạng LAN',
    description: 'Mất gói tin tới Switch trung tâm phòng máy (tự sinh bởi động cơ mô phỏng).',
    severity: 'high',
  },
  {
    category: 'software',
    title: 'Lỗi phần mềm thực hành',
    description: 'IDE hoặc trình biên dịch báo lỗi cấu hình môi trường (tự sinh bởi động cơ mô phỏng).',
    severity: 'low',
  },
  {
    category: 'hardware',
    title: 'Cảnh báo lỗi phần cứng',
    description: 'Thiết bị ngoại vi / nguồn không ổn định cần kiểm tra vật lý (tự sinh bởi động cơ mô phỏng).',
    severity: 'high',
  },
];

export const useLabStore = create<LabStoreState>()(
  persist(
    (set, get) => ({
      activeNav: 'rooms',
      activeRoomId: 'PM1',
      activeWorkspaceTab: 'scene3d',
      selectedComputerId: null,
      darkMode: false,

      rooms: REAL_ROOMS,
      computers: createInitialRealComputers(),
      schedules: REAL_SCHEDULES,
      sessions: [],
      incidents: [],
      maintenanceTasks: [],
      usageLogs: makeDefaultUsageLogs(),
      coordinatorMessages: [
        {
          id: 'coord-welcome',
          role: 'assistant',
          text: 'Trợ lý điều phối phòng máy đã sẵn sàng vận hành thực tế. Bạn có thể giao lệnh trực tiếp như: "Kiểm tra toàn bộ PM3", "Báo lỗi PM3-PC005 mất mạng", "Lập bảo trì PM2-PC010", "Đặt PM1 sẵn sàng" hoặc "Xuất báo cáo Excel".',
          timestamp: 'Sẵn sàng',
        },
      ],

      simConfig: {
        playing: false,
        speed: 1,
        simDate: '2026-12-18',
        simMinutes: 13 * 60 + 30, // 13:30 chiều
        incidentProbability: 0.05,
        autoCreateTicket: true,
      },

      setActiveNav: (nav) => set({ activeNav: nav }),
      setActiveRoomId: (roomId) => set({ activeRoomId: roomId, selectedComputerId: null }),
      setActiveWorkspaceTab: (tab) => set({ activeWorkspaceTab: tab }),
      selectComputer: (computerId) => set({ selectedComputerId: computerId }),
      toggleDarkMode: () => set((s) => ({ darkMode: !s.darkMode })),

      updateComputerInventory: (computerId, patch) => {
        let updatedComp: Computer | null = null;
        set((state) => {
          const nowStr = formatSimTime(state.simConfig.simDate, state.simConfig.simMinutes);
          return {
            computers: state.computers.map((c) => {
              if (c.id !== computerId) return c;
              const nextCpu = patch.cpu !== undefined ? patch.cpu : c.cpu;
              const nextRam = patch.ram !== undefined ? patch.ram : c.ram;
              const nextStorage = patch.storage !== undefined ? patch.storage : c.storage;
              const nextSerial = patch.serialNumber !== undefined ? patch.serialNumber : c.serialNumber;
              const hasAnySpec = Boolean(nextCpu.trim() || nextRam.trim() || nextStorage.trim() || nextSerial.trim());
              const nextInventoried = patch.inventoried !== undefined ? patch.inventoried : hasAnySpec;
              let nextStatus: ComputerStatus = patch.status ?? c.status;
              if (nextInventoried && nextStatus === 'uninventoried' && !patch.status) {
                nextStatus = 'available';
              }
              updatedComp = {
                ...c,
                ...patch,
                inventoried: nextInventoried,
                status: nextStatus,
                history: [
                  {
                    id: `hist-${Date.now()}`,
                    timestamp: nowStr,
                    event: `Cập nhật thông tin / trạng thái (${nextStatus})`,
                    actor: 'Cán bộ quản lý PM',
                    dataSource: 'real',
                  },
                  ...c.history.slice(0, 19),
                ],
              };
              return updatedComp;
            }),
          };
        });
        if (updatedComp) void pushComputerToCloud(updatedComp);
      },

      addComputerTodo: (computerId, todo) =>
        set((state) => ({
          computers: state.computers.map((c) =>
            c.id === computerId ? { ...c, todos: [...c.todos, todo] } : c
          ),
        })),

      removeComputerTodo: (computerId, index) =>
        set((state) => ({
          computers: state.computers.map((c) =>
            c.id === computerId
              ? { ...c, todos: c.todos.filter((_, idx) => idx !== index) }
              : c
          ),
        })),

      bulkImportComputers: (rows) => {
        let updatedCount = 0;
        set((state) => {
          const byId = new Map<string, Partial<Computer>>();
          rows.forEach((r) => {
            if (r.id) byId.set(String(r.id).trim().toUpperCase(), r);
          });
          const nextComputers = state.computers.map((c) => {
            const match = byId.get(c.id.toUpperCase());
            if (!match) return c;
            updatedCount++;
            const cpu = match.cpu ?? c.cpu;
            const ram = match.ram ?? c.ram;
            const storage = match.storage ?? c.storage;
            const serialNumber = match.serialNumber ?? c.serialNumber;
            const purchaseDate = match.purchaseDate ?? c.purchaseDate;
            const conditionNote = match.conditionNote ?? c.conditionNote;
            const inventoried = Boolean(cpu || ram || storage || serialNumber);
            const status =
              match.status || (inventoried && c.status === 'uninventoried' ? 'available' : c.status);
            return {
              ...c,
              cpu,
              ram,
              storage,
              serialNumber,
              purchaseDate,
              conditionNote,
              inventoried,
              status,
            };
          });
          return { computers: nextComputers };
        });
        return updatedCount;
      },

      addSchedule: (schedule) =>
        set((state) => ({
          schedules: [
            ...state.schedules,
            { ...schedule, id: `SCH-${Date.now().toString(36).toUpperCase()}` },
          ],
        })),

      updateSchedule: (id, patch) =>
        set((state) => ({
          schedules: state.schedules.map((s) => (s.id === id ? { ...s, ...patch } : s)),
        })),

      deleteSchedule: (id) =>
        set((state) => ({
          schedules: state.schedules.filter((s) => s.id !== id),
        })),

      createIncident: ({
        computerId,
        roomId,
        category,
        title,
        description,
        severity = 'medium',
        dataSource = 'real',
      }) => {
        let createdInc: Incident | null = null;
        set((state) => {
          const nowStr = formatSimTime(state.simConfig.simDate, state.simConfig.simMinutes);
          const id = `INC-${Date.now().toString(36).toUpperCase().slice(-5)}`;
          const newInc: Incident = {
            id,
            computerId,
            roomId,
            category,
            title,
            description,
            severity,
            kanbanStage: 'new',
            workflowStep: 'received',
            createdAt: nowStr,
            assignee: 'ThS. Trịnh Minh Phú',
            dataSource,
          };
          createdInc = newInc;
          return {
            incidents: [newInc, ...state.incidents],
            computers: state.computers.map((c) =>
              c.id === computerId
                ? {
                    ...c,
                    status: 'error',
                    history: [
                      {
                        id: `hist-${Date.now()}`,
                        timestamp: nowStr,
                        event: `Phát sinh sự cố: ${title}`,
                        actor: dataSource === 'simulated' ? 'Động cơ mô phỏng' : 'Cán bộ quản lý',
                        dataSource,
                      },
                      ...c.history.slice(0, 19),
                    ],
                  }
                : c
            ),
          };
        });
        if (createdInc) void pushIncidentToCloud(createdInc);
      },

      moveIncidentKanban: (incidentId, stage) =>
        set((state) => {
          const nowStr = formatSimTime(state.simConfig.simDate, state.simConfig.simMinutes);
          const target = state.incidents.find((i) => i.id === incidentId);
          const nextIncidents = state.incidents.map((inc) => {
            if (inc.id !== incidentId) return inc;
            const resolved = stage === 'done';
            return {
              ...inc,
              kanbanStage: stage,
              workflowStep: KANBAN_TO_WORKFLOW[stage],
              resolvedAt: resolved ? nowStr : undefined,
              resolutionMinutes: resolved ? inc.resolutionMinutes ?? 28 : undefined,
            };
          });
          const nextComputers: Computer[] = target
            ? state.computers.map((c) => {
                if (c.id !== target.computerId) return c;
                const nextStatus: ComputerStatus =
                  stage === 'done'
                    ? c.inventoried
                      ? 'available'
                      : 'uninventoried'
                    : stage === 'in_progress' || stage === 'waiting_parts'
                      ? 'maintenance'
                      : 'error';
                return { ...c, status: nextStatus };
              })
            : state.computers;
          return { incidents: nextIncidents, computers: nextComputers };
        }),

      advanceIncidentWorkflow: (incidentId, step) =>
        set((state) => {
          const stage = WORKFLOW_TO_KANBAN[step];
          const nowStr = formatSimTime(state.simConfig.simDate, state.simConfig.simMinutes);
          const target = state.incidents.find((i) => i.id === incidentId);
          return {
            incidents: state.incidents.map((inc) =>
              inc.id === incidentId
                ? {
                    ...inc,
                    workflowStep: step,
                    kanbanStage: stage,
                    resolvedAt: step === 'closed' ? nowStr : undefined,
                    resolutionMinutes: step === 'closed' ? inc.resolutionMinutes ?? 32 : undefined,
                  }
                : inc
            ),
            computers: target
              ? state.computers.map((c) => {
                  if (c.id !== target.computerId) return c;
                  const nextStatus: ComputerStatus =
                    step === 'closed'
                      ? c.inventoried
                        ? 'available'
                        : 'uninventoried'
                      : step === 'fixing' || step === 'testing' || step === 'diagnosed'
                        ? 'maintenance'
                        : 'error';
                  return { ...c, status: nextStatus };
                })
              : state.computers,
          };
        }),

      deleteIncident: (incidentId) => {
        set((state) => ({
          incidents: state.incidents.filter((i) => i.id !== incidentId),
        }));
        void deleteIncidentFromCloud(incidentId);
      },

      addMaintenanceTask: (task) => {
        const created: MaintenanceTask = {
          ...task,
          id: `MNT-${Date.now().toString(36).toUpperCase().slice(-5)}`,
        };
        set((state) => ({
          maintenanceTasks: [created, ...state.maintenanceTasks],
        }));
        void pushMaintenanceToCloud(created);
      },

      updateMaintenanceStatus: (id, status) =>
        set((state) => ({
          maintenanceTasks: state.maintenanceTasks.map((t) =>
            t.id === id ? { ...t, status } : t
          ),
        })),

      setSimConfig: (patch) =>
        set((state) => ({
          simConfig: { ...state.simConfig, ...patch },
        })),

      advanceSimulationTick: () =>
        set((state) => {
          const stepMinutes = state.simConfig.speed === 20 ? 15 : state.simConfig.speed === 5 ? 5 : 1;
          let nextMinutes = state.simConfig.simMinutes + stepMinutes;
          let nextDate = state.simConfig.simDate;
          if (nextMinutes >= 18 * 60) {
            nextMinutes = 7 * 60;
            const d = new Date(`${nextDate}T00:00:00`);
            d.setDate(d.getDate() + 1);
            nextDate = d.toISOString().slice(0, 10);
          }

          // Xác định các buổi học đang diễn ra theo ngày-giờ mô phỏng
          const activeSchedules = state.schedules.filter((s) => {
            if (s.date !== nextDate) return false;
            const range = getScheduleMinuteRange(s);
            return nextMinutes >= range.start && nextMinutes <= range.end;
          });

          const activeByRoom = new Map<RoomId, Schedule>();
          activeSchedules.forEach((s) => activeByRoom.set(s.roomId, s));

          const newIncidents: Incident[] = [];
          const newSessions: Session[] = [];
          const nowStr = formatSimTime(nextDate, nextMinutes);

          const nextComputers = state.computers.map((comp) => {
            // Không ghi đè máy đang lỗi hoặc bảo trì
            if (comp.status === 'error' || comp.status === 'maintenance') {
              return comp;
            }
            const activeSch = activeByRoom.get(comp.roomId);
            if (activeSch && comp.seatNumber <= activeSch.studentCount) {
              // Xác suất phát sinh sự cố ngẫu nhiên theo cấu hình
              const perTickProb = (state.simConfig.incidentProbability / 60) * stepMinutes * 0.08;
              if (Math.random() < perTickProb && newIncidents.length < 1) {
                const tpl =
                  RANDOM_INCIDENT_TEMPLATES[
                    Math.floor(Math.random() * RANDOM_INCIDENT_TEMPLATES.length)
                  ];
                if (state.simConfig.autoCreateTicket) {
                  newIncidents.push({
                    id: `INC-SIM-${Date.now().toString(36).toUpperCase().slice(-4)}`,
                    computerId: comp.id,
                    roomId: comp.roomId,
                    category: tpl.category,
                    title: `[Dữ liệu giả lập] ${tpl.title}`,
                    description: tpl.description,
                    severity: tpl.severity,
                    kanbanStage: 'new',
                    workflowStep: 'received',
                    createdAt: nowStr,
                    assignee: 'ThS. Trịnh Minh Phú',
                    dataSource: 'simulated',
                  });
                }
                return {
                  ...comp,
                  status: 'error' as ComputerStatus,
                  currentStudent: undefined,
                  history: [
                    {
                      id: `hist-${Date.now()}-${comp.seatNumber}`,
                      timestamp: nowStr,
                      event: `[Mô phỏng] ${tpl.title}`,
                      actor: 'Động cơ mô phỏng',
                      dataSource: 'simulated' as const,
                    },
                    ...comp.history.slice(0, 19),
                  ],
                };
              }
              return {
                ...comp,
                status: 'in_use' as ComputerStatus,
                currentStudent: `SV ${activeSch.className} #${comp.seatNumber}`,
              };
            }

            // Hết giờ học → tắt máy hoặc trả về trạng thái gốc (chưa kiểm kê / rảnh)
            if (comp.status === 'in_use') {
              return {
                ...comp,
                status: comp.inventoried ? ('off' as ComputerStatus) : ('uninventoried' as ComputerStatus),
                currentStudent: undefined,
              };
            }
            return comp;
          });

          activeByRoom.forEach((sch, roomId) => {
            const activeIds = nextComputers
              .filter((c) => c.roomId === roomId && c.status === 'in_use')
              .map((c) => c.id);
            newSessions.push({
              id: `SES-${sch.id}`,
              scheduleId: sch.id,
              roomId,
              subject: sch.subject,
              lecturer: sch.lecturer,
              activeComputerIds: activeIds,
              startedAt: nowStr,
              active: true,
            });
          });

          return {
            simConfig: { ...state.simConfig, simDate: nextDate, simMinutes: nextMinutes },
            computers: nextComputers,
            sessions: newSessions,
            incidents: newIncidents.length > 0 ? [...newIncidents, ...state.incidents] : state.incidents,
          };
        }),

      applyDemoStatuses: () =>
        set((state) => ({
          computers: state.computers.map((c) => {
            if (c.id === 'PM1-PC008' || c.id === 'PM2-PC014') return { ...c, status: 'error' };
            if (c.id === 'PM3-PC011') return { ...c, status: 'maintenance' };
            if (c.seatNumber <= 16) return { ...c, status: 'in_use', currentStudent: `SV Thực hành #${c.seatNumber}` };
            if (c.seatNumber <= 22) return { ...c, status: 'available' };
            if (c.seatNumber <= 25) return { ...c, status: 'off' };
            return { ...c, status: 'uninventoried' };
          }),
        })),

      loadSimulatedSeedData: () =>
        set((state) => ({
          incidents: [
            ...SEED_SIMULATED_INCIDENTS.filter((s) => !state.incidents.some((i) => i.id === s.id)),
            ...state.incidents,
          ],
          maintenanceTasks: [
            ...SEED_SIMULATED_MAINTENANCE.filter((s) => !state.maintenanceTasks.some((m) => m.id === s.id)),
            ...state.maintenanceTasks,
          ],
        })),

      clearSimulatedSeedData: () =>
        set((state) => ({
          incidents: state.incidents.filter((i) => i.dataSource !== 'simulated'),
          maintenanceTasks: state.maintenanceTasks.filter((m) => m.dataSource !== 'simulated'),
          schedules: state.schedules.filter((s) => s.dataSource !== 'simulated'),
          computers: state.computers.map((c) => ({
            ...c,
            status: c.inventoried ? 'available' : 'uninventoried',
            currentStudent: undefined,
            history: c.history.filter((h) => h.dataSource !== 'simulated'),
          })),
        })),

      addCoordinatorMessage: (msg) =>
        set((state) => ({ coordinatorMessages: [...state.coordinatorMessages, msg] })),

      updateCoordinatorMessage: (id, patch) =>
        set((state) => ({
          coordinatorMessages: state.coordinatorMessages.map((m) =>
            m.id === id ? { ...m, ...patch } : m
          ),
        })),

      clearCoordinatorMessages: () =>
        set({
          coordinatorMessages: [
            {
              id: `coord-welcome-${Date.now()}`,
              role: 'assistant',
              text: 'Đã làm mới phiên điều phối. Nhập lệnh thực tế như "Kiểm tra toàn bộ PM3", "Báo lỗi PM1-PC008 mất mạng", "Đặt PM2 sẵn sàng" hoặc "Xuất Excel".',
              timestamp: new Date().toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' }),
            },
          ],
        }),

      setRoomOperationalStatus: (roomId, targetStatus) => {
        let changed = 0;
        set((state) => {
          const nowStr = formatSimTime(state.simConfig.simDate, state.simConfig.simMinutes);
          const nextComputers = state.computers.map((c) => {
            if (c.roomId !== roomId) return c;
            if (c.status === 'error' || c.status === 'maintenance') return c;
            changed++;
            return {
              ...c,
              status: targetStatus as ComputerStatus,
              currentStudent: undefined,
              history: [
                {
                  id: `hist-${Date.now()}-${c.seatNumber}`,
                  timestamp: nowStr,
                  event:
                    targetStatus === 'available'
                      ? 'Điều phối chuyển trạng thái Rảnh (sẵn sàng ca học/thi)'
                      : 'Điều phối tắt máy cuối ca',
                  actor: 'Trợ lý điều phối',
                  dataSource: 'real' as const,
                },
                ...c.history.slice(0, 19),
              ],
            };
          });
          return { computers: nextComputers };
        });
        return changed;
      },

      syncFromSupabaseCloud: async () => {
        const res = await pullCloudSnapshot();
        if (!res.ok) {
          return { ok: false, message: `Không thể đồng bộ Supabase: ${res.error || 'Lỗi kết nối'}` };
        }
        set((state) => {
          const byId = new Map((res.computers || []).map((c) => [c.id, c]));
          const mergedComputers = state.computers.map((c) => {
            const cloud = byId.get(c.id);
            if (!cloud) return c;
            return {
              ...c,
              cpu: cloud.cpu ?? c.cpu,
              ram: cloud.ram ?? c.ram,
              storage: cloud.storage ?? c.storage,
              serialNumber: cloud.serialNumber ?? c.serialNumber,
              purchaseDate: cloud.purchaseDate ?? c.purchaseDate,
              conditionNote: cloud.conditionNote ?? c.conditionNote,
              inventoried: cloud.inventoried ?? c.inventoried,
              status: cloud.status ?? c.status,
              todos: cloud.todos && cloud.todos.length > 0 ? cloud.todos : c.todos,
            };
          });
          return {
            computers: mergedComputers,
            incidents: res.incidents && res.incidents.length > 0 ? res.incidents : state.incidents,
            maintenanceTasks:
              res.maintenanceTasks && res.maintenanceTasks.length > 0
                ? res.maintenanceTasks
                : state.maintenanceTasks,
          };
        });
        return {
          ok: true,
          message: `Đã đồng bộ thành công ${res.computers?.length || 0} máy tính từ Supabase Cloud.`,
        };
      },

      exportStateJson: () => {
        const s = get();
        return JSON.stringify(
          {
            exportedAt: new Date().toISOString(),
            app: 'TNUS-Computer-Lab-3D',
            rooms: s.rooms,
            computers: s.computers,
            schedules: s.schedules,
            incidents: s.incidents,
            maintenanceTasks: s.maintenanceTasks,
            simConfig: s.simConfig,
          },
          null,
          2
        );
      },

      importStateJson: (jsonText) => {
        try {
          const parsed = JSON.parse(jsonText);
          if (!Array.isArray(parsed.computers) || parsed.computers.length === 0) {
            return { ok: false, message: 'Tệp JSON không chứa danh sách máy tính hợp lệ.' };
          }
          set((state) => ({
            computers: parsed.computers,
            schedules: Array.isArray(parsed.schedules) ? parsed.schedules : state.schedules,
            incidents: Array.isArray(parsed.incidents) ? parsed.incidents : state.incidents,
            maintenanceTasks: Array.isArray(parsed.maintenanceTasks)
              ? parsed.maintenanceTasks
              : state.maintenanceTasks,
            simConfig: parsed.simConfig ? { ...state.simConfig, ...parsed.simConfig } : state.simConfig,
          }));
          return { ok: true, message: `Đã khôi phục ${parsed.computers.length} máy tính thành công.` };
        } catch {
          return { ok: false, message: 'Định dạng JSON không hợp lệ.' };
        }
      },

      resetToRealBaseline: () =>
        set({
          rooms: REAL_ROOMS,
          computers: createInitialRealComputers(),
          schedules: REAL_SCHEDULES,
          sessions: [],
          incidents: [],
          maintenanceTasks: [],
          selectedComputerId: null,
        }),
    }),
    {
      name: 'tnus-lab-3d-prod-v3',
      partialize: (state) => ({
        darkMode: state.darkMode,
        activeRoomId: state.activeRoomId,
        computers: state.computers,
        schedules: state.schedules,
        incidents: state.incidents,
        maintenanceTasks: state.maintenanceTasks,
        simConfig: state.simConfig,
      }),
    }
  )
);

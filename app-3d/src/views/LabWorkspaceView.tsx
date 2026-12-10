import React from 'react';
import {
  Play,
  Pause,
  Box,
  GitBranch,
  Columns3,
  Clock,
  Sparkles,
  Monitor,
  AlertCircle,
  Ticket,
} from 'lucide-react';
import { RoomId, WorkspaceTabId } from '../data/types';
import { useLabStore } from '../store/useLabStore';
import { LabScene3D } from '../scene3d/LabScene3D';
import { WorkflowTimeline } from './WorkflowTimeline';
import { KanbanBoardView } from './KanbanBoardView';
import { formatMinutesToHHMM } from '../simulation/tickEngine';

export const LabWorkspaceView: React.FC = () => {
  const rooms = useLabStore((s) => s.rooms);
  const activeRoomId = useLabStore((s) => s.activeRoomId);
  const setActiveRoomId = useLabStore((s) => s.setActiveRoomId);
  const activeWorkspaceTab = useLabStore((s) => s.activeWorkspaceTab);
  const setActiveWorkspaceTab = useLabStore((s) => s.setActiveWorkspaceTab);
  const computers = useLabStore((s) => s.computers);
  const incidents = useLabStore((s) => s.incidents);
  const sessions = useLabStore((s) => s.sessions);
  const selectedComputerId = useLabStore((s) => s.selectedComputerId);
  const selectComputer = useLabStore((s) => s.selectComputer);
  const simConfig = useLabStore((s) => s.simConfig);
  const setSimConfig = useLabStore((s) => s.setSimConfig);
  const advanceSimulationTick = useLabStore((s) => s.advanceSimulationTick);
  const applyDemoStatuses = useLabStore((s) => s.applyDemoStatuses);
  const darkMode = useLabStore((s) => s.darkMode);

  const currentRoom = rooms.find((r) => r.id === activeRoomId) || rooms[0];
  const roomComputers = computers.filter((c) => c.roomId === activeRoomId);
  const roomIncidents = incidents.filter((i) => i.roomId === activeRoomId);
  const hasActiveSession =
    sessions.some((s) => s.roomId === activeRoomId && s.active) ||
    roomComputers.some((c) => c.status === 'in_use');

  const inUseTotal = computers.filter((c) => c.status === 'in_use').length;
  const errorTotal = computers.filter((c) => c.status === 'error').length;
  const openIncidentsTotal = incidents.filter((i) => i.kanbanStage !== 'done').length;

  const tabs: { id: WorkspaceTabId; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
    { id: 'scene3d', label: 'Phòng máy 3D', icon: Box },
    { id: 'workflow', label: 'Dòng việc', icon: GitBranch },
    { id: 'kanban', label: 'Kanban', icon: Columns3 },
  ];

  return (
    <div className="h-full flex flex-col gap-3 min-h-0">
      {/* Thanh trên: Tab [Phòng máy 3D | Dòng việc | Kanban] + Thống kê nhanh */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 px-4 py-2.5 flex flex-wrap items-center justify-between gap-3 shadow-2xs">
        <div className="flex flex-wrap items-center gap-2">
          {/* Tab chế độ làm việc */}
          <div className="inline-flex rounded-xl bg-slate-100 dark:bg-slate-800 p-1">
            {tabs.map((t) => {
              const Icon = t.icon;
              const active = activeWorkspaceTab === t.id;
              return (
                <button
                  key={t.id}
                  onClick={() => setActiveWorkspaceTab(t.id)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition ${
                    active
                      ? 'bg-white dark:bg-slate-900 text-brand-700 dark:text-sky-300 shadow-sm'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{t.label}</span>
                </button>
              );
            })}
          </div>

          {/* Chọn phòng PM1–PM4 */}
          <div className="inline-flex rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60 p-0.5">
            {rooms.map((r) => (
              <button
                key={r.id}
                onClick={() => setActiveRoomId(r.id as RoomId)}
                className={`px-2.5 py-1 rounded-lg text-xs font-bold transition ${
                  activeRoomId === r.id
                    ? 'bg-brand-600 text-white shadow-2xs'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-white dark:hover:bg-slate-800'
                }`}
              >
                {r.id}
                <span className="ml-1 text-[10px] opacity-80">({r.totalComputers})</span>
              </button>
            ))}
          </div>
        </div>

        {/* Thống kê nhanh */}
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 border border-blue-200/80 dark:border-blue-800 font-semibold tabular-nums">
            <Monitor className="w-3.5 h-3.5" />
            Đang dùng: <strong>{inUseTotal}/104</strong>
          </span>
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 border border-rose-200/80 dark:border-rose-800 font-semibold tabular-nums">
            <AlertCircle className="w-3.5 h-3.5" />
            Máy lỗi: <strong>{errorTotal}</strong>
          </span>
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-amber-50 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 border border-amber-200/80 dark:border-amber-800 font-semibold tabular-nums">
            <Ticket className="w-3.5 h-3.5" />
            Sự cố mở: <strong>{openIncidentsTotal}</strong>
          </span>
        </div>
      </div>

      {/* Thanh điều khiển Động cơ Mô phỏng (Tick Engine) */}
      <div className="bg-amber-50/70 dark:bg-slate-900 rounded-2xl border border-amber-200/80 dark:border-slate-800 px-4 py-2 flex flex-wrap items-center justify-between gap-3 text-xs">
        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={() => setSimConfig({ playing: !simConfig.playing })}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl font-bold transition shadow-2xs ${
              simConfig.playing
                ? 'bg-amber-500 hover:bg-amber-600 text-white'
                : 'bg-brand-600 hover:bg-brand-700 text-white'
            }`}
          >
            {simConfig.playing ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
            <span>{simConfig.playing ? 'Tạm dừng' : 'Chạy mô phỏng'}</span>
          </button>

          {/* Tốc độ x1 / x5 / x20 */}
          <div className="inline-flex rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 p-0.5">
            {([1, 5, 20] as const).map((sp) => (
              <button
                key={sp}
                onClick={() => setSimConfig({ speed: sp })}
                className={`px-2 py-1 rounded-lg font-mono font-bold text-[11px] transition ${
                  simConfig.speed === sp
                    ? 'bg-brand-600 text-white'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700'
                }`}
              >
                x{sp}
              </button>
            ))}
          </div>

          {/* Chọn ngày – giờ mô phỏng + thanh trượt giờ nhanh */}
          <div className="inline-flex items-center gap-2 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl px-2.5 py-1">
            <Clock className="w-3.5 h-3.5 text-brand-600 shrink-0" />
            <input
              type="date"
              value={simConfig.simDate}
              onChange={(e) => setSimConfig({ simDate: e.target.value })}
              className="bg-transparent text-xs font-mono font-semibold focus:outline-none"
            />
            <span className="font-mono font-extrabold text-brand-700 dark:text-sky-300 tabular-nums">
              {formatMinutesToHHMM(simConfig.simMinutes)}
            </span>
            <input
              type="range"
              min={7 * 60}
              max={17 * 60 + 45}
              step={15}
              value={simConfig.simMinutes}
              onChange={(e) => {
                setSimConfig({ simMinutes: Number(e.target.value) - 1 });
                advanceSimulationTick();
              }}
              className="w-20 sm:w-28 accent-brand-600 hidden md:block"
              title="Kéo thanh trượt để nhảy nhanh khung giờ mô phỏng (07:00 – 17:45)"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Chọn nhanh máy trong phòng để định vị trên 3D & mở Drawer */}
          <select
            value={selectedComputerId || ''}
            onChange={(e) => {
              if (e.target.value) {
                selectComputer(e.target.value);
                setActiveWorkspaceTab('scene3d');
              }
            }}
            className="rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 px-2.5 py-1.5 text-xs font-mono font-semibold text-slate-700 dark:text-slate-200"
            title="Chọn nhanh máy trong phòng để mở chi tiết & kiểm kê"
          >
            <option value="">Định vị máy ({activeRoomId})...</option>
            {roomComputers.map((c) => (
              <option key={c.id} value={c.id}>
                {c.id} (Hàng {c.row})
              </option>
            ))}
          </select>

          <button
            onClick={applyDemoStatuses}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-white dark:bg-slate-800 hover:bg-blue-50 dark:hover:bg-slate-700 text-brand-700 dark:text-sky-300 border border-blue-200 dark:border-slate-700 font-semibold transition"
            title="Áp dụng trạng thái mẫu để quan sát màu sắc 3D ngay lập tức"
          >
            <Sparkles className="w-3.5 h-3.5 text-amber-500" />
            <span>Mô phỏng nhanh (Giả lập)</span>
          </button>
        </div>
      </div>

      {/* Khu vực nội dung chính của Workspace */}
      <div className="flex-1 min-h-0">
        {activeWorkspaceTab === 'scene3d' && (
          <LabScene3D
            room={currentRoom}
            computers={roomComputers}
            selectedComputerId={selectedComputerId}
            onSelectComputer={selectComputer}
            hasActiveSession={hasActiveSession}
            darkMode={darkMode}
          />
        )}
        {activeWorkspaceTab === 'workflow' && <WorkflowTimeline incidents={roomIncidents} />}
        {activeWorkspaceTab === 'kanban' && <KanbanBoardView incidents={incidents} />}
      </div>
    </div>
  );
};

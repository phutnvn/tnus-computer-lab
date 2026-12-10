import React, { useState } from 'react';
import { AlertTriangle, Plus, Wrench, CheckCircle2 } from 'lucide-react';
import { IncidentCategory, INCIDENT_CATEGORY_LABELS, RoomId } from '../data/types';
import { useLabStore } from '../store/useLabStore';
import { KanbanBoardView } from './KanbanBoardView';

export const IncidentsView: React.FC = () => {
  const computers = useLabStore((s) => s.computers);
  const incidents = useLabStore((s) => s.incidents);
  const createIncident = useLabStore((s) => s.createIncident);

  const [computerId, setComputerId] = useState('PM1-PC001');
  const [category, setCategory] = useState<IncidentCategory>('hardware');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    const comp = computers.find((c) => c.id === computerId);
    if (!comp) return;
    createIncident({
      computerId: comp.id,
      roomId: comp.roomId,
      category,
      title: title.trim(),
      description: description.trim() || 'Phiếu báo sự cố tạo thủ công.',
      severity: 'medium',
      dataSource: 'real',
    });
    setTitle('');
    setDescription('');
  };

  return (
    <div className="h-full flex flex-col gap-4 min-h-0">
      <form
        onSubmit={handleSubmit}
        className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 shadow-2xs grid grid-cols-1 md:grid-cols-5 gap-2.5 text-xs items-end"
      >
        <label className="block">
          <span className="text-[11px] font-semibold text-slate-500">Mã máy</span>
          <select
            value={computerId}
            onChange={(e) => setComputerId(e.target.value)}
            className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5 font-mono"
          >
            {computers.map((c) => (
              <option key={c.id} value={c.id}>
                {c.id} ({c.roomId})
              </option>
            ))}
          </select>
        </label>

        <label className="block">
          <span className="text-[11px] font-semibold text-slate-500">Loại sự cố</span>
          <select
            value={category}
            onChange={(e) => setCategory(e.target.value as IncidentCategory)}
            className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5"
          >
            {(Object.keys(INCIDENT_CATEGORY_LABELS) as IncidentCategory[]).map((cat) => (
              <option key={cat} value={cat}>
                {INCIDENT_CATEGORY_LABELS[cat]}
              </option>
            ))}
          </select>
        </label>

        <label className="block md:col-span-2">
          <span className="text-[11px] font-semibold text-slate-500">Mô tả ngắn sự cố</span>
          <input
            required
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="VD: Không lên màn hình / Mất kết nối mạng..."
            className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5"
          />
        </label>

        <button
          type="submit"
          className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-bold transition"
        >
          <AlertTriangle className="w-3.5 h-3.5" />
          <span>Tạo phiếu sự cố</span>
        </button>
      </form>

      <div className="flex-1 min-h-0">
        <KanbanBoardView incidents={incidents} />
      </div>
    </div>
  );
};

export const MaintenanceView: React.FC = () => {
  const computers = useLabStore((s) => s.computers);
  const tasks = useLabStore((s) => s.maintenanceTasks);
  const addMaintenanceTask = useLabStore((s) => s.addMaintenanceTask);
  const updateMaintenanceStatus = useLabStore((s) => s.updateMaintenanceStatus);

  const [computerId, setComputerId] = useState('PM3-PC001');
  const [title, setTitle] = useState('');
  const [scheduledDate, setScheduledDate] = useState('2026-12-12');

  const handleAdd = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    const comp = computers.find((c) => c.id === computerId);
    addMaintenanceTask({
      computerId,
      roomId: (comp?.roomId || 'PM3') as RoomId,
      title: title.trim(),
      status: 'pending',
      scheduledDate,
      assignee: 'ThS. Trịnh Minh Phú',
      notes: '',
      dataSource: 'real',
    });
    setTitle('');
  };

  return (
    <div className="h-full overflow-y-auto space-y-4 pr-1">
      <form
        onSubmit={handleAdd}
        className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 shadow-2xs grid grid-cols-1 md:grid-cols-4 gap-2.5 text-xs items-end"
      >
        <label className="block">
          <span className="text-[11px] font-semibold text-slate-500">Máy cần bảo trì</span>
          <select
            value={computerId}
            onChange={(e) => setComputerId(e.target.value)}
            className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5 font-mono"
          >
            {computers.map((c) => (
              <option key={c.id} value={c.id}>
                {c.id}
              </option>
            ))}
          </select>
        </label>
        <label className="block">
          <span className="text-[11px] font-semibold text-slate-500">Ngày dự kiến</span>
          <input
            type="date"
            value={scheduledDate}
            onChange={(e) => setScheduledDate(e.target.value)}
            className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5"
          />
        </label>
        <label className="block">
          <span className="text-[11px] font-semibold text-slate-500">Nội dung bảo trì</span>
          <input
            required
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="VD: Vệ sinh case, cài lại Windows..."
            className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5"
          />
        </label>
        <button
          type="submit"
          className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-brand-600 hover:bg-brand-700 text-white font-bold transition"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>Lập kế hoạch bảo trì</span>
        </button>
      </form>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        {tasks.map((t) => (
          <div
            key={t.id}
            className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 shadow-2xs flex items-start justify-between gap-3 text-xs"
          >
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <Wrench className="w-3.5 h-3.5 text-amber-500" />
                <span className="font-mono font-bold text-brand-700 dark:text-sky-300">{t.computerId}</span>
                <span className="text-slate-400">• {t.scheduledDate}</span>
                {t.dataSource === 'simulated' && (
                  <span className="px-1.5 py-0.5 rounded bg-amber-50 text-amber-700 text-[10px] font-semibold">
                    Dữ liệu giả lập
                  </span>
                )}
              </div>
              <div className="font-bold text-slate-800 dark:text-slate-100">{t.title}</div>
              <div className="text-[11px] text-slate-500">Phụ trách: {t.assignee}</div>
            </div>
            <button
              onClick={() =>
                updateMaintenanceStatus(
                  t.id,
                  t.status === 'pending' ? 'in_progress' : t.status === 'in_progress' ? 'done' : 'pending'
                )
              }
              className={`shrink-0 inline-flex items-center gap-1 px-2.5 py-1 rounded-xl text-[11px] font-bold border transition ${
                t.status === 'done'
                  ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                  : t.status === 'in_progress'
                    ? 'bg-blue-50 text-blue-700 border-blue-200'
                    : 'bg-amber-50 text-amber-700 border-amber-200'
              }`}
            >
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>
                {t.status === 'done' ? 'Hoàn thành' : t.status === 'in_progress' ? 'Đang làm' : 'Chờ thực hiện'}
              </span>
            </button>
          </div>
        ))}
      </div>
    </div>
  );
};

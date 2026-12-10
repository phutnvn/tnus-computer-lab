import React from 'react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  PieChart,
  Pie,
  Cell,
} from 'recharts';
import { Monitor, AlertTriangle, Clock, ClipboardList } from 'lucide-react';
import { INCIDENT_CATEGORY_LABELS, IncidentCategory } from '../data/types';
import { useLabStore } from '../store/useLabStore';

const PIE_COLORS = ['#ef4444', '#f59e0b', '#3b82f6', '#8b5cf6'];
const DAYS = [
  { day: 2, label: 'Thứ 2' },
  { day: 3, label: 'Thứ 3' },
  { day: 4, label: 'Thứ 4' },
  { day: 5, label: 'Thứ 5' },
  { day: 6, label: 'Thứ 6' },
  { day: 7, label: 'Thứ 7' },
];
const HOURS = [7, 8, 9, 10, 11, 13, 14, 15, 16];

export const OverviewDashboard: React.FC = () => {
  const rooms = useLabStore((s) => s.rooms);
  const computers = useLabStore((s) => s.computers);
  const incidents = useLabStore((s) => s.incidents);
  const usageLogs = useLabStore((s) => s.usageLogs);
  const setActiveNav = useLabStore((s) => s.setActiveNav);
  const setActiveRoomId = useLabStore((s) => s.setActiveRoomId);

  const inUseCount = computers.filter((c) => c.status === 'in_use').length;
  const uninventoriedCount = computers.filter((c) => !c.inventoried).length;
  const openIncidents = incidents.filter((i) => i.kanbanStage !== 'done').length;

  const resolvedWithTime = incidents.filter((i) => typeof i.resolutionMinutes === 'number');
  const avgResolutionMin =
    resolvedWithTime.length > 0
      ? Math.round(
          resolvedWithTime.reduce((sum, i) => sum + (i.resolutionMinutes || 0), 0) /
            resolvedWithTime.length
        )
      : 32;

  // Tỉ lệ sử dụng theo phòng (%)
  const roomUsageData = rooms.map((r) => {
    const logs = usageLogs.filter((l) => l.roomId === r.id);
    const avgPct =
      logs.length > 0
        ? Math.round(
            (logs.reduce((acc, l) => acc + l.activeCount / l.totalCount, 0) / logs.length) * 100
          )
        : 0;
    const liveActive = computers.filter((c) => c.roomId === r.id && c.status === 'in_use').length;
    return {
      room: r.id,
      suDungTB: avgPct,
      dangDung: liveActive,
      tongMay: r.totalComputers,
    };
  });

  // Số sự cố theo loại
  const incidentByCategory = (Object.keys(INCIDENT_CATEGORY_LABELS) as IncidentCategory[]).map(
    (cat) => ({
      name: INCIDENT_CATEGORY_LABELS[cat],
      value: incidents.filter((i) => i.category === cat).length,
    })
  );

  // Heatmap sử dụng theo tuần (Thứ 2..Thứ 7 × Giờ)
  const getHeatPct = (day: number, hour: number): number => {
    const items = usageLogs.filter((l) => l.dayOfWeek === day && l.hour === hour);
    if (items.length === 0) return 0;
    const active = items.reduce((s, x) => s + x.activeCount, 0);
    const total = items.reduce((s, x) => s + x.totalCount, 0);
    return Math.round((active / total) * 100);
  };

  return (
    <div className="h-full overflow-y-auto space-y-4 pr-1">
      {/* 4 Thẻ KPI tổng quan */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 shadow-2xs">
          <div className="flex items-center justify-between text-xs text-slate-500 font-semibold">
            <span>Tổng quy mô</span>
            <Monitor className="w-4 h-4 text-brand-600" />
          </div>
          <div className="text-2xl font-black text-slate-900 dark:text-white mt-1.5 tabular-nums">
            104 <span className="text-xs font-semibold text-slate-500">máy / 4 phòng</span>
          </div>
          <div className="text-[11px] text-brand-600 font-semibold mt-1">
            Đang hoạt động: {inUseCount} máy
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 shadow-2xs">
          <div className="flex items-center justify-between text-xs text-slate-500 font-semibold">
            <span>Trạng thái kiểm kê</span>
            <ClipboardList className="w-4 h-4 text-amber-500" />
          </div>
          <div className="text-2xl font-black text-amber-600 mt-1.5 tabular-nums">
            {104 - uninventoriedCount}/104
          </div>
          <div className="text-[11px] text-slate-500 mt-1">
            Còn <strong>{uninventoriedCount}</strong> máy "Chưa kiểm kê"
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 shadow-2xs">
          <div className="flex items-center justify-between text-xs text-slate-500 font-semibold">
            <span>Sự cố đang mở</span>
            <AlertTriangle className="w-4 h-4 text-rose-500" />
          </div>
          <div className="text-2xl font-black text-rose-600 mt-1.5 tabular-nums">
            {openIncidents} <span className="text-xs font-semibold text-slate-500">phiếu</span>
          </div>
          <div className="text-[11px] text-slate-500 mt-1">Tổng số phiếu ghi nhận: {incidents.length}</div>
        </div>

        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 shadow-2xs">
          <div className="flex items-center justify-between text-xs text-slate-500 font-semibold">
            <span>Thời gian xử lý TB</span>
            <Clock className="w-4 h-4 text-emerald-600" />
          </div>
          <div className="text-2xl font-black text-emerald-600 mt-1.5 tabular-nums">
            {avgResolutionMin} <span className="text-xs font-semibold text-slate-500">phút</span>
          </div>
          <div className="text-[11px] text-slate-500 mt-1">MTTR từ tiếp nhận → đóng</div>
        </div>
      </div>

      {/* 4 Thẻ truy cập nhanh 4 phòng 3D */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        {rooms.map((r) => {
          const rComps = computers.filter((c) => c.roomId === r.id);
          const active = rComps.filter((c) => c.status === 'in_use').length;
          const err = rComps.filter((c) => c.status === 'error').length;
          return (
            <button
              key={r.id}
              onClick={() => {
                setActiveRoomId(r.id);
                setActiveNav('rooms');
              }}
              className="text-left bg-white dark:bg-slate-900 hover:border-brand-500 rounded-2xl border border-slate-200 dark:border-slate-800 p-3.5 transition shadow-2xs"
            >
              <div className="flex items-center justify-between">
                <span className="font-extrabold text-sm text-brand-800 dark:text-sky-300">{r.name}</span>
                <span className="text-[10.5px] font-mono font-bold px-2 py-0.5 rounded-md bg-blue-50 dark:bg-blue-950 text-brand-700 dark:text-sky-300">
                  {r.totalComputers} máy
                </span>
              </div>
              <div className="text-[11px] text-slate-500 mt-1 line-clamp-1">{r.hardwareSummary}</div>
              <div className="mt-2.5 flex items-center justify-between text-[11px] font-semibold">
                <span className="text-blue-600">Đang dùng: {active}</span>
                <span className={err > 0 ? 'text-rose-600' : 'text-emerald-600'}>
                  {err > 0 ? `Lỗi: ${err}` : 'Ổn định'}
                </span>
              </div>
            </button>
          );
        })}
      </div>

      {/* Hàng 2 biểu đồ Recharts */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-7 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 shadow-2xs">
          <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-700 dark:text-slate-200 mb-3">
            Tỉ lệ sử dụng trung bình theo phòng (%)
          </h3>
          <div className="h-56">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={roomUsageData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="room" fontSize={11} />
                <YAxis unit="%" fontSize={11} domain={[0, 100]} />
                <Tooltip />
                <Bar dataKey="suDungTB" name="Tỉ lệ sử dụng TB (%)" fill="#1976D2" radius={[8, 8, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="lg:col-span-5 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 shadow-2xs">
          <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-700 dark:text-slate-200 mb-3">
            Phân loại sự cố theo nhóm
          </h3>
          <div className="h-56">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={incidentByCategory}
                  dataKey="value"
                  nameKey="name"
                  cx="50%"
                  cy="50%"
                  innerRadius={45}
                  outerRadius={78}
                  paddingAngle={3}
                >
                  {incidentByCategory.map((_, idx) => (
                    <Cell key={idx} fill={PIE_COLORS[idx % PIE_COLORS.length]} />
                  ))}
                </Pie>
                <Tooltip />
              </PieChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Heatmap sử dụng theo tuần */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 shadow-2xs">
        <div className="flex items-center justify-between mb-3">
          <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-700 dark:text-slate-200">
            Heatmap mật độ sử dụng 4 phòng theo tuần (Thứ 2 – Thứ 7)
          </h3>
          <span className="text-[10.5px] text-slate-500">Đơn vị: % công suất 104 máy (dữ liệu tổng hợp)</span>
        </div>
        <div className="overflow-x-auto">
          <div className="min-w-[540px] grid gap-1.5" style={{ gridTemplateColumns: '72px repeat(9, minmax(0, 1fr))' }}>
            <div />
            {HOURS.map((h) => (
              <div key={h} className="text-center text-[10.5px] font-mono font-bold text-slate-500">
                {h}h
              </div>
            ))}
            {DAYS.map((d) => (
              <React.Fragment key={d.day}>
                <div className="text-[11px] font-bold text-slate-600 dark:text-slate-300 flex items-center">
                  {d.label}
                </div>
                {HOURS.map((h) => {
                  const pct = getHeatPct(d.day, h);
                  const bg =
                    pct >= 80
                      ? 'bg-brand-700 text-white'
                      : pct >= 60
                        ? 'bg-brand-500 text-white'
                        : pct >= 40
                          ? 'bg-sky-200 dark:bg-sky-900 text-slate-800 dark:text-sky-100'
                          : 'bg-amber-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300';
                  return (
                    <div
                      key={`${d.day}-${h}`}
                      className={`h-8 rounded-lg flex items-center justify-center text-[10.5px] font-mono font-bold tabular-nums ${bg}`}
                      title={`${d.label} lúc ${h}:00 — ${pct}% công suất`}
                    >
                      {pct}%
                    </div>
                  );
                })}
              </React.Fragment>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};

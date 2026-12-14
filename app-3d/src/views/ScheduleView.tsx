import React, { useMemo, useState } from 'react';
import { CalendarDays, Plus, AlertTriangle, Trash2, Users } from 'lucide-react';
import { PERIOD_TIME_MAP, RoomId, Schedule } from '../data/types';
import { useLabStore } from '../store/useLabStore';

export const ScheduleView: React.FC = () => {
  const rooms = useLabStore((s) => s.rooms);
  const schedules = useLabStore((s) => s.schedules);
  const addSchedule = useLabStore((s) => s.addSchedule);
  const deleteSchedule = useLabStore((s) => s.deleteSchedule);

  const [roomId, setRoomId] = useState<RoomId>('PM1');
  const [date, setDate] = useState('2026-12-10');
  const [startPeriod, setStartPeriod] = useState(1);
  const [endPeriod, setEndPeriod] = useState(3);
  const [subject, setSubject] = useState('');
  const [lecturer, setLecturer] = useState('');
  const [className, setClassName] = useState('');
  const [studentCount, setStudentCount] = useState(24);
  const [kind, setKind] = useState<'practice' | 'exam'>('practice');
  const [showExpired, setShowExpired] = useState(false);

  const selectedRoom = rooms.find((r) => r.id === roomId) || rooms[0];

  // Kiểm tra tự động xem ca thực hành / ca thi đã hết thời gian hiệu lực chưa
  const isScheduleExpired = (s: Schedule): boolean => {
    const now = new Date();
    const todayStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(
      now.getDate()
    ).padStart(2, '0')}`;
    const nowMinutes = now.getHours() * 60 + now.getMinutes();

    if (s.kind !== 'exam' && s.note) {
      const m = String(s.note).match(/(\d{2})\/(\d{2})\/(\d{4})\s*[-–]\s*(\d{2})\/(\d{2})\/(\d{4})/);
      if (m) {
        const courseEnd = `${m[6]}-${m[5]}-${m[4]}`;
        if (todayStr > courseEnd || s.date > courseEnd) return true;
      }
    }
    if (s.date < todayStr) return true;
    if (s.date === todayStr) {
      const endInfo = PERIOD_TIME_MAP[s.endPeriod];
      if (endInfo && nowMinutes > endInfo.end) return true;
    }
    return false;
  };

  // Kiểm tra cảnh báo trùng phòng & sĩ số vượt số máy
  const warnings = useMemo(() => {
    const list: string[] = [];
    if (studentCount > selectedRoom.totalComputers) {
      list.push(
        `Sĩ số (${studentCount} SV) vượt quá số máy của ${selectedRoom.id} (${selectedRoom.totalComputers} máy).`
      );
    }
    if (endPeriod < startPeriod) {
      list.push('Tiết kết thúc phải lớn hơn hoặc bằng tiết bắt đầu.');
    }
    const conflict = schedules.find(
      (s) =>
        s.roomId === roomId &&
        s.date === date &&
        !(endPeriod < s.startPeriod || startPeriod > s.endPeriod)
    );
    if (conflict) {
      list.push(
        `Trùng phòng ${roomId} ngày ${date} với buổi "${conflict.subject}" (Tiết ${conflict.startPeriod}–${conflict.endPeriod}).`
      );
    }
    return list;
  }, [roomId, date, startPeriod, endPeriod, studentCount, selectedRoom, schedules]);

  const handleAdd = (e: React.FormEvent) => {
    e.preventDefault();
    if (!subject.trim() || !lecturer.trim()) return;
    addSchedule({
      roomId,
      date,
      startPeriod,
      endPeriod,
      subject: subject.trim(),
      lecturer: lecturer.trim(),
      className: className.trim() || 'Lớp thực hành',
      studentCount,
      kind,
      dataSource: 'real',
    });
    setSubject('');
    setClassName('');
  };

  const expiredCount = schedules.filter((s) => isScheduleExpired(s)).length;
  const visibleSchedules = showExpired ? schedules : schedules.filter((s) => !isScheduleExpired(s));
  const sortedSchedules = [...visibleSchedules].sort((a, b) =>
    `${a.date}-${a.startPeriod}`.localeCompare(`${b.date}-${b.startPeriod}`)
  );

  return (
    <div className="h-full overflow-y-auto space-y-4 pr-1">
      {/* Form thêm buổi học */}
      <form
        onSubmit={handleAdd}
        className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 shadow-2xs space-y-3"
      >
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
            <CalendarDays className="w-4 h-4 text-brand-600" />
            Thêm buổi Lịch Thi - Thực hành
          </h2>
          <span className="text-[11px] text-slate-500">Tự động cảnh báo trùng phòng & vượt sĩ số</span>
        </div>

        <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-6 gap-2.5 text-xs">
          <label className="block">
            <span className="text-[11px] font-semibold text-slate-500">Phòng</span>
            <select
              value={roomId}
              onChange={(e) => setRoomId(e.target.value as RoomId)}
              className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5 font-semibold"
            >
              {rooms.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.id} ({r.totalComputers} máy)
                </option>
              ))}
            </select>
          </label>

          <label className="block">
            <span className="text-[11px] font-semibold text-slate-500">Ngày</span>
            <input
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5"
            />
          </label>

          <label className="block">
            <span className="text-[11px] font-semibold text-slate-500">Từ tiết</span>
            <select
              value={startPeriod}
              onChange={(e) => setStartPeriod(Number(e.target.value))}
              className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5"
            >
              {Object.keys(PERIOD_TIME_MAP).map((p) => (
                <option key={p} value={p}>
                  Tiết {p}
                </option>
              ))}
            </select>
          </label>

          <label className="block">
            <span className="text-[11px] font-semibold text-slate-500">Đến tiết</span>
            <select
              value={endPeriod}
              onChange={(e) => setEndPeriod(Number(e.target.value))}
              className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5"
            >
              {Object.keys(PERIOD_TIME_MAP).map((p) => (
                <option key={p} value={p}>
                  Tiết {p}
                </option>
              ))}
            </select>
          </label>

          <label className="block">
            <span className="text-[11px] font-semibold text-slate-500">Sĩ số SV</span>
            <input
              type="number"
              min={1}
              max={60}
              value={studentCount}
              onChange={(e) => setStudentCount(Number(e.target.value))}
              className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5 font-mono"
            />
          </label>

          <label className="block">
            <span className="text-[11px] font-semibold text-slate-500">Loại lịch</span>
            <select
              value={kind}
              onChange={(e) => setKind(e.target.value as 'practice' | 'exam')}
              className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5"
            >
              <option value="practice">Thực hành</option>
              <option value="exam">Lịch thi</option>
            </select>
          </label>

          <label className="block col-span-2">
            <span className="text-[11px] font-semibold text-slate-500">Môn học</span>
            <input
              required
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              placeholder="VD: Lập trình Python..."
              className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5"
            />
          </label>

          <label className="block col-span-2">
            <span className="text-[11px] font-semibold text-slate-500">Giảng viên</span>
            <input
              required
              value={lecturer}
              onChange={(e) => setLecturer(e.target.value)}
              placeholder="VD: ThS. Trịnh Minh Phú"
              className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5"
            />
          </label>

          <label className="block">
            <span className="text-[11px] font-semibold text-slate-500">Lớp</span>
            <input
              value={className}
              onChange={(e) => setClassName(e.target.value)}
              placeholder="CNTT K23"
              className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5"
            />
          </label>

          <div className="flex items-end">
            <button
              type="submit"
              className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg bg-brand-600 hover:bg-brand-700 text-white font-bold transition shadow-2xs"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Thêm lịch</span>
            </button>
          </div>
        </div>

        {warnings.length > 0 && (
          <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/50 border border-amber-300 dark:border-amber-800 space-y-1 text-xs text-amber-900 dark:text-amber-200">
            {warnings.map((w, i) => (
              <div key={i} className="flex items-center gap-1.5 font-semibold">
                <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                <span>{w}</span>
              </div>
            ))}
          </div>
        )}
      </form>

      {/* Bảng danh sách lịch */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 overflow-hidden shadow-2xs">
        <div className="px-4 py-2.5 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs bg-slate-50/70 dark:bg-slate-950/50">
          <span className="font-bold text-slate-700 dark:text-slate-200">
            Đang hiển thị <strong className="text-brand-600">{sortedSchedules.length}</strong> ca còn hiệu lực
          </span>
          <label className="inline-flex items-center gap-1.5 text-slate-600 dark:text-slate-300 font-semibold cursor-pointer">
            <input
              type="checkbox"
              checked={showExpired}
              onChange={(e) => setShowExpired(e.target.checked)}
              className="rounded accent-brand-600"
            />
            <span>Hiện lịch đã hết hạn ({expiredCount} ca)</span>
          </label>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 dark:bg-slate-950/60 border-b border-slate-200 dark:border-slate-800 text-[11px] uppercase text-slate-500 font-bold">
              <tr>
                <th className="px-4 py-3">Ngày / Tiết</th>
                <th className="px-4 py-3">Phòng</th>
                <th className="px-4 py-3">Môn học & Lớp</th>
                <th className="px-4 py-3">Giảng viên</th>
                <th className="px-4 py-3">Sĩ số</th>
                <th className="px-4 py-3">Phân loại</th>
                <th className="px-4 py-3 text-right">Thao tác</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {sortedSchedules.map((s: Schedule) => {
                const cap = rooms.find((r) => r.id === s.roomId)?.totalComputers || 24;
                const over = s.studentCount > cap;
                return (
                  <tr key={s.id} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40">
                    <td className="px-4 py-3 font-mono whitespace-nowrap">
                      <div className="font-bold text-slate-800 dark:text-slate-100">{s.date}</div>
                      <div className="text-[10.5px] text-slate-500">
                        Tiết {s.startPeriod}–{s.endPeriod}
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <span className="px-2 py-0.5 rounded-md bg-blue-50 dark:bg-blue-950 text-brand-700 dark:text-sky-300 font-bold">
                        {s.roomId}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-bold text-slate-800 dark:text-slate-100">{s.subject}</div>
                      <div className="text-[11px] text-slate-500">{s.className}</div>
                    </td>
                    <td className="px-4 py-3 font-medium text-slate-700 dark:text-slate-200">
                      {s.lecturer}
                    </td>
                    <td className="px-4 py-3 font-mono">
                      <span
                        className={`inline-flex items-center gap-1 font-bold ${
                          over ? 'text-rose-600' : 'text-slate-700 dark:text-slate-200'
                        }`}
                      >
                        <Users className="w-3 h-3" />
                        {s.studentCount}/{cap}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                          s.kind === 'exam'
                            ? 'bg-rose-50 dark:bg-rose-950 text-rose-700 dark:text-rose-300'
                            : 'bg-emerald-50 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300'
                        }`}
                      >
                        {s.kind === 'exam' ? 'Lịch thi' : 'Thực hành'}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <button
                        onClick={() => deleteSchedule(s.id)}
                        className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/50 transition"
                        title="Xóa buổi học"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};

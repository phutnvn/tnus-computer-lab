import React, { useEffect, useState } from 'react';
import {
  X,
  Save,
  AlertTriangle,
  CheckCircle2,
  Plus,
  Trash2,
  Clock,
  Monitor,
  ClipboardCheck,
} from 'lucide-react';
import { Computer, ComputerStatus, STATUS_META } from '../data/types';
import { useLabStore } from '../store/useLabStore';

interface ComputerDrawerProps {
  computer: Computer | null;
  onClose: () => void;
}

export const ComputerDrawer: React.FC<ComputerDrawerProps> = ({ computer, onClose }) => {
  const updateComputerInventory = useLabStore((s) => s.updateComputerInventory);
  const addComputerTodo = useLabStore((s) => s.addComputerTodo);
  const removeComputerTodo = useLabStore((s) => s.removeComputerTodo);
  const createIncident = useLabStore((s) => s.createIncident);

  const [cpu, setCpu] = useState('');
  const [ram, setRam] = useState('');
  const [storage, setStorage] = useState('');
  const [serialNumber, setSerialNumber] = useState('');
  const [purchaseDate, setPurchaseDate] = useState('');
  const [conditionNote, setConditionNote] = useState('');
  const [status, setStatus] = useState<ComputerStatus>('uninventoried');
  const [newTodo, setNewTodo] = useState('');
  const [savedNotice, setSavedNotice] = useState(false);

  useEffect(() => {
    if (!computer) return;
    setCpu(computer.cpu);
    setRam(computer.ram);
    setStorage(computer.storage);
    setSerialNumber(computer.serialNumber);
    setPurchaseDate(computer.purchaseDate);
    setConditionNote(computer.conditionNote);
    setStatus(computer.status);
    setSavedNotice(false);
  }, [computer]);

  if (!computer) return null;

  const meta = STATUS_META[computer.status];

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    updateComputerInventory(computer.id, {
      cpu: cpu.trim(),
      ram: ram.trim(),
      storage: storage.trim(),
      serialNumber: serialNumber.trim(),
      purchaseDate: purchaseDate.trim(),
      conditionNote: conditionNote.trim(),
      status,
    });
    setSavedNotice(true);
    setTimeout(() => setSavedNotice(false), 1800);
  };

  const handleQuickIncident = () => {
    createIncident({
      computerId: computer.id,
      roomId: computer.roomId,
      category: 'hardware',
      title: `Báo lỗi kiểm tra máy ${computer.id}`,
      description: conditionNote.trim() || 'Phát hiện bất thường cần kỹ thuật viên kiểm tra trực tiếp.',
      severity: 'medium',
      dataSource: 'real',
    });
  };

  const handleAddTodo = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTodo.trim()) return;
    addComputerTodo(computer.id, newTodo.trim());
    setNewTodo('');
  };

  return (
    <aside className="w-full sm:w-96 shrink-0 h-full bg-white dark:bg-slate-900 border-l border-slate-200 dark:border-slate-800 flex flex-col shadow-xl z-20">
      {/* Header */}
      <div className="px-4 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between bg-slate-50/70 dark:bg-slate-950/60">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-blue-50 dark:bg-blue-950 text-brand-600 dark:text-sky-400 flex items-center justify-center shrink-0">
            <Monitor className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <div className="font-mono font-extrabold text-sm text-slate-900 dark:text-white flex items-center gap-2">
              <span>{computer.id}</span>
              <span
                className={`px-2 py-0.5 rounded-full text-[10px] font-sans font-bold border ${meta.bgClass} ${meta.textClass} ${meta.borderClass}`}
              >
                {meta.label}
              </span>
            </div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
              {computer.roomId} • Hàng {computer.row} – Ghế {computer.seatNumber} • {computer.brandModel}
            </div>
          </div>
        </div>
        <button
          onClick={onClose}
          className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-white hover:bg-slate-200/70 dark:hover:bg-slate-800 transition"
          title="Đóng bảng chi tiết"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Nội dung cuộn */}
      <div className="flex-1 overflow-y-auto p-4 space-y-5 text-xs">
        {computer.currentStudent && (
          <div className="px-3 py-2 rounded-xl bg-blue-50 dark:bg-blue-950/50 border border-blue-200 dark:border-blue-800 text-blue-800 dark:text-blue-200 font-medium">
            Đang có sinh viên sử dụng: <strong>{computer.currentStudent}</strong>
          </div>
        )}

        {/* Form kiểm kê thông số thật */}
        <form onSubmit={handleSave} className="space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="font-bold text-slate-800 dark:text-slate-100 flex items-center gap-1.5">
              <ClipboardCheck className="w-4 h-4 text-brand-600" />
              Thông số kiểm kê thực tế
            </h3>
            {!computer.inventoried && (
              <span className="px-2 py-0.5 rounded-md bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 border border-dashed border-amber-300 text-[10px] font-semibold">
                Chưa kiểm kê
              </span>
            )}
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <label className="block col-span-2">
              <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">Trạng thái máy</span>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as ComputerStatus)}
                className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5 text-xs font-semibold"
              >
                {(Object.keys(STATUS_META) as ComputerStatus[]).map((st) => (
                  <option key={st} value={st}>
                    {STATUS_META[st].label}
                  </option>
                ))}
              </select>
            </label>

            <label className="block">
              <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">CPU</span>
              <input
                value={cpu}
                onChange={(e) => setCpu(e.target.value)}
                placeholder="Chưa kiểm kê"
                className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5 text-xs"
              />
            </label>

            <label className="block">
              <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">RAM</span>
              <input
                value={ram}
                onChange={(e) => setRam(e.target.value)}
                placeholder="Chưa kiểm kê"
                className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5 text-xs"
              />
            </label>

            <label className="block">
              <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">Ổ cứng</span>
              <input
                value={storage}
                onChange={(e) => setStorage(e.target.value)}
                placeholder="Chưa kiểm kê"
                className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5 text-xs"
              />
            </label>

            <label className="block">
              <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">Số Sê-ri</span>
              <input
                value={serialNumber}
                onChange={(e) => setSerialNumber(e.target.value)}
                placeholder="Chưa kiểm kê"
                className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5 text-xs font-mono"
              />
            </label>

            <label className="block">
              <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">Ngày mua</span>
              <input
                type="date"
                value={purchaseDate}
                onChange={(e) => setPurchaseDate(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5 text-xs"
              />
            </label>

            <label className="block">
              <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">Tình trạng thực tế</span>
              <input
                value={conditionNote}
                onChange={(e) => setConditionNote(e.target.value)}
                placeholder="Chưa kiểm kê"
                className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5 text-xs"
              />
            </label>
          </div>

          <div className="flex items-center gap-2 pt-1">
            <button
              type="submit"
              className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-brand-600 hover:bg-brand-700 text-white font-bold transition shadow-sm"
            >
              <Save className="w-3.5 h-3.5" />
              <span>{savedNotice ? 'Đã lưu!' : 'Lưu kiểm kê'}</span>
            </button>
            <button
              type="button"
              onClick={handleQuickIncident}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-rose-50 dark:bg-rose-950/60 hover:bg-rose-600 text-rose-700 dark:text-rose-300 hover:text-white border border-rose-200 dark:border-rose-800 font-bold transition"
            >
              <AlertTriangle className="w-3.5 h-3.5" />
              <span>Báo sự cố</span>
            </button>
          </div>
        </form>

        {/* Việc cần làm */}
        <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-2.5">
          <h3 className="font-bold text-slate-800 dark:text-slate-100 flex items-center gap-1.5">
            <CheckCircle2 className="w-4 h-4 text-emerald-600" />
            Việc cần làm ({computer.todos.length})
          </h3>
          <div className="space-y-1.5">
            {computer.todos.length === 0 ? (
              <p className="text-slate-400 italic">Không có đầu việc tồn đọng.</p>
            ) : (
              computer.todos.map((t, idx) => (
                <div
                  key={`${computer.id}-todo-${idx}`}
                  className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-800/80 border border-slate-200/80 dark:border-slate-700"
                >
                  <span className="text-slate-700 dark:text-slate-200">{t}</span>
                  <button
                    onClick={() => removeComputerTodo(computer.id, idx)}
                    className="text-slate-400 hover:text-rose-600 transition shrink-0"
                    title="Hoàn thành / Xóa việc"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))
            )}
          </div>
          <form onSubmit={handleAddTodo} className="flex gap-1.5">
            <input
              value={newTodo}
              onChange={(e) => setNewTodo(e.target.value)}
              placeholder="Thêm việc cần làm cho máy này..."
              className="flex-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5 text-xs"
            />
            <button
              type="submit"
              className="px-2.5 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-blue-50 text-slate-700 dark:text-slate-200 border border-slate-300 dark:border-slate-700"
              title="Thêm việc"
            >
              <Plus className="w-3.5 h-3.5" />
            </button>
          </form>
        </div>

        {/* Lịch sử hoạt động */}
        <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-2">
          <h3 className="font-bold text-slate-800 dark:text-slate-100 flex items-center gap-1.5">
            <Clock className="w-4 h-4 text-slate-500" />
            Lịch sử gần đây
          </h3>
          {computer.history.length === 0 ? (
            <p className="text-slate-400 italic">Chưa ghi nhận lịch sử thay đổi.</p>
          ) : (
            <div className="space-y-2">
              {computer.history.map((h) => (
                <div
                  key={h.id}
                  className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-800/70 border border-slate-200/70 dark:border-slate-700"
                >
                  <div className="flex items-center justify-between text-[10px] text-slate-400 mb-0.5">
                    <span className="font-mono">{h.timestamp}</span>
                    <span>{h.dataSource === 'simulated' ? 'Dữ liệu giả lập' : h.actor}</span>
                  </div>
                  <div className="text-slate-700 dark:text-slate-200 font-medium">{h.event}</div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </aside>
  );
};

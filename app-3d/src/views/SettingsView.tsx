import React, { useState } from 'react';
import { Settings, Download, Upload, RotateCcw, Trash2, CheckCircle2, Cloud, RefreshCw } from 'lucide-react';
import { useLabStore } from '../store/useLabStore';
import { pushBatchComputersToCloud, testSupabaseConnection } from '../lib/supabaseClient';

export const SettingsView: React.FC = () => {
  const computers = useLabStore((s) => s.computers);
  const simConfig = useLabStore((s) => s.simConfig);
  const setSimConfig = useLabStore((s) => s.setSimConfig);
  const darkMode = useLabStore((s) => s.darkMode);
  const toggleDarkMode = useLabStore((s) => s.toggleDarkMode);
  const syncFromSupabaseCloud = useLabStore((s) => s.syncFromSupabaseCloud);
  const exportStateJson = useLabStore((s) => s.exportStateJson);
  const importStateJson = useLabStore((s) => s.importStateJson);
  const loadSimulatedSeedData = useLabStore((s) => s.loadSimulatedSeedData);
  const clearSimulatedSeedData = useLabStore((s) => s.clearSimulatedSeedData);
  const resetToRealBaseline = useLabStore((s) => s.resetToRealBaseline);

  const [notice, setNotice] = useState<string | null>(null);
  const [syncing, setSyncing] = useState(false);

  const handlePullSupabase = async () => {
    setSyncing(true);
    const res = await syncFromSupabaseCloud();
    setNotice(res.message);
    setSyncing(false);
  };

  const handlePushSupabase = async () => {
    setSyncing(true);
    const res = await pushBatchComputersToCloud(computers);
    setNotice(
      res.ok
        ? `Đã đẩy đồng bộ thành công ${res.count} máy tính lên Supabase Postgres.`
        : 'Không thể đẩy dữ liệu lên Supabase. Vui lòng kiểm tra kết nối mạng.'
    );
    setSyncing(false);
  };

  const handleCheckSupabase = async () => {
    setSyncing(true);
    const res = await testSupabaseConnection();
    setNotice(res.message);
    setSyncing(false);
  };

  const handleExportJson = () => {
    const blob = new Blob([exportStateJson()], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `TNUS_Lab3D_Backup_${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    setNotice('Đã xuất tệp sao lưu JSON toàn bộ hệ thống.');
  };

  const handleImportJson = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    const res = importStateJson(text);
    setNotice(res.message);
    e.target.value = '';
  };

  return (
    <div className="h-full overflow-y-auto space-y-4 max-w-3xl pr-1">
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 shadow-2xs space-y-4 text-xs">
        <h2 className="text-sm font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
          <Settings className="w-4 h-4 text-brand-600" />
          Cài đặt Động cơ Mô phỏng & Hệ thống
        </h2>

        <div className="space-y-3">
          <div>
            <div className="flex items-center justify-between font-semibold mb-1">
              <span>Xác suất phát sinh sự cố ngẫu nhiên trong mô phỏng</span>
              <span className="font-mono font-bold text-brand-600">
                {Math.round(simConfig.incidentProbability * 100)}%
              </span>
            </div>
            <input
              type="range"
              min={0}
              max={0.35}
              step={0.01}
              value={simConfig.incidentProbability}
              onChange={(e) => setSimConfig({ incidentProbability: Number(e.target.value) })}
              className="w-full accent-brand-600"
            />
          </div>

          <label className="flex items-center justify-between p-3 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 cursor-pointer">
            <span className="font-semibold">Tự động sinh phiếu Kanban khi mô phỏng phát hiện lỗi</span>
            <input
              type="checkbox"
              checked={simConfig.autoCreateTicket}
              onChange={(e) => setSimConfig({ autoCreateTicket: e.target.checked })}
              className="w-4 h-4 accent-brand-600"
            />
          </label>

          <label className="flex items-center justify-between p-3 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 cursor-pointer">
            <span className="font-semibold">Giao diện nền tối (Dark Mode)</span>
            <input
              type="checkbox"
              checked={darkMode}
              onChange={toggleDarkMode}
              className="w-4 h-4 accent-brand-600"
            />
          </label>
        </div>

        {/* Kết nối & Đồng bộ Supabase Cloud Postgres */}
        <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-2.5">
          <div className="flex items-center justify-between">
            <div className="font-bold text-slate-800 dark:text-slate-100 flex items-center gap-1.5">
              <Cloud className="w-4 h-4 text-emerald-600" />
              <span>Đồng bộ Cơ sở dữ liệu Supabase Cloud (Postgres 17 + RLS)</span>
            </div>
            <span className="px-2 py-0.5 rounded-full bg-emerald-50 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 text-[10px] font-bold">
              Trực tuyến
            </span>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              disabled={syncing}
              onClick={handleCheckSupabase}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white font-bold transition"
            >
              <Cloud className="w-3.5 h-3.5" />
              <span>Kiểm tra kết nối</span>
            </button>
            <button
              disabled={syncing}
              onClick={handlePullSupabase}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-blue-50 hover:bg-blue-100 text-brand-700 border border-blue-200 font-bold transition"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${syncing ? 'animate-spin' : ''}`} />
              <span>Tải từ Supabase</span>
            </button>
            <button
              disabled={syncing}
              onClick={handlePushSupabase}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-blue-50 text-slate-800 dark:text-slate-100 border border-slate-300 dark:border-slate-700 font-bold transition"
            >
              <Upload className="w-3.5 h-3.5 text-brand-600" />
              <span>Đẩy 104 máy lên Supabase</span>
            </button>
          </div>
        </div>

        {/* Sao lưu & Tách biệt dữ liệu thật / giả lập */}
        <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-2.5">
          <div className="font-bold text-slate-800 dark:text-slate-100">
            Sao lưu JSON (localStorage) & Quản lý Dữ liệu Giả lập
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              onClick={handleExportJson}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-brand-600 hover:bg-brand-700 text-white font-bold transition"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export JSON</span>
            </button>

            <label className="cursor-pointer inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-blue-50 text-slate-800 dark:text-slate-100 border border-slate-300 dark:border-slate-700 font-bold transition">
              <Upload className="w-3.5 h-3.5 text-brand-600" />
              <span>Import JSON</span>
              <input type="file" accept=".json" onChange={handleImportJson} className="hidden" />
            </label>

            <button
              onClick={() => {
                loadSimulatedSeedData();
                setNotice('Đã nạp bộ dữ liệu mẫu gắn nhãn "Dữ liệu giả lập" để thử nghiệm Kanban & Dòng việc.');
              }}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-blue-50 hover:bg-blue-100 text-brand-700 border border-blue-200 font-bold transition"
            >
              <span>Nạp dữ liệu giả lập mẫu</span>
            </button>

            <button
              onClick={() => {
                clearSimulatedSeedData();
                setNotice('Đã xóa sạch toàn bộ dữ liệu gắn nhãn "Dữ liệu giả lập", chỉ giữ dữ liệu thực tế.');
              }}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-300 font-bold transition"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Xóa dữ liệu giả lập</span>
            </button>

            <button
              onClick={() => {
                resetToRealBaseline();
                setNotice('Đã khôi phục 104 máy về trạng thái gốc (Chưa kiểm kê).');
              }}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 font-bold transition"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Khôi phục mặc định</span>
            </button>
          </div>
        </div>

        {notice && (
          <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 text-emerald-800 dark:text-emerald-300 font-semibold flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{notice}</span>
          </div>
        )}
      </div>
    </div>
  );
};

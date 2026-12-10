import React, { useState } from 'react';
import * as XLSX from 'xlsx';
import { FileSpreadsheet, Upload, Download, CheckCircle2, AlertCircle } from 'lucide-react';
import { Computer, STATUS_META } from '../data/types';
import { useLabStore } from '../store/useLabStore';

/**
 * Nhập/Xuất Excel chuẩn .xlsx tương thích Excel 2019 (không macro):
 * - Nhập từ file QUAN_LY_PHONG_MAY_KHOA_TOAN_TIN.xlsx (hoặc file .xlsx có cột Mã máy / CPU / RAM / Ổ cứng / Sê-ri / Ngày mua)
 * - Xuất báo cáo đầy đủ 3 sheet: Danh sách 104 máy, Lịch thực hành, Phiếu sự cố
 */
export const ReportsExcelView: React.FC = () => {
  const computers = useLabStore((s) => s.computers);
  const schedules = useLabStore((s) => s.schedules);
  const incidents = useLabStore((s) => s.incidents);
  const bulkImportComputers = useLabStore((s) => s.bulkImportComputers);

  const [statusMsg, setStatusMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const handleExportExcel = () => {
    const wb = XLSX.utils.book_new();

    const compRows = computers.map((c) => ({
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
      Nguồn: i.dataSource === 'simulated' ? 'Dữ liệu giả lập' : 'Thực tế',
    }));

    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(compRows), 'Danh_Sach_104_May');
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(schRows), 'Lich_Thuc_Hanh');
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(incRows), 'Su_Co_Bao_Tri');

    XLSX.writeFile(wb, 'QUAN_LY_PHONG_MAY_KHOA_TOAN_TIN.xlsx', { bookType: 'xlsx' });
    setStatusMsg({
      ok: true,
      text: 'Đã xuất tệp QUAN_LY_PHONG_MAY_KHOA_TOAN_TIN.xlsx (tương thích Excel 2019, không macro).',
    });
  };

  const handleImportExcel = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const buffer = await file.arrayBuffer();
      const wb = XLSX.read(buffer, { type: 'array' });
      const firstSheet = wb.Sheets[wb.SheetNames[0]];
      const rawRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(firstSheet);

      const parsed: Partial<Computer>[] = rawRows.map((row) => ({
        id: String(row['Mã máy'] || row['Ma may'] || row['id'] || '').trim(),
        cpu: String(row['CPU'] || '').replace('Chưa kiểm kê', '').trim(),
        ram: String(row['RAM'] || '').replace('Chưa kiểm kê', '').trim(),
        storage: String(row['Ổ cứng'] || row['O cung'] || '').replace('Chưa kiểm kê', '').trim(),
        serialNumber: String(row['Số Sê-ri'] || row['Serial'] || '').replace('Chưa kiểm kê', '').trim(),
        purchaseDate: String(row['Ngày mua'] || '').replace('Chưa kiểm kê', '').trim(),
        conditionNote: String(row['Ghi chú tình trạng'] || row['Tình trạng'] || '')
          .replace('Chưa kiểm kê', '')
          .trim(),
      }));

      const count = bulkImportComputers(parsed);
      setStatusMsg({
        ok: true,
        text: `Đã đọc tệp ${file.name} và cập nhật thông tin kiểm kê cho ${count} máy tính.`,
      });
    } catch {
      setStatusMsg({ ok: false, text: 'Không thể đọc tệp Excel. Vui lòng kiểm tra định dạng .xlsx.' });
    }
    e.target.value = '';
  };

  return (
    <div className="h-full overflow-y-auto space-y-4 pr-1">
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 shadow-2xs flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h2 className="text-sm font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
            <FileSpreadsheet className="w-4 h-4 text-emerald-600" />
            Báo cáo & Nhập / Xuất Excel (Excel 2019 • Không Macro)
          </h2>
          <p className="text-xs text-slate-500 mt-1">
            Hỗ trợ nhập trực tiếp từ tệp <code className="font-mono">QUAN_LY_PHONG_MAY_KHOA_TOAN_TIN.xlsx</code> và xuất báo cáo 3 sheet chuẩn hóa.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 text-xs">
          <label className="cursor-pointer inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-blue-50 text-slate-800 dark:text-slate-100 border border-slate-300 dark:border-slate-700 font-bold transition">
            <Upload className="w-3.5 h-3.5 text-brand-600" />
            <span>Nhập Excel (.xlsx)</span>
            <input type="file" accept=".xlsx,.xls" onChange={handleImportExcel} className="hidden" />
          </label>

          <button
            onClick={handleExportExcel}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold transition shadow-sm"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Xuất báo cáo .xlsx</span>
          </button>
        </div>
      </div>

      {statusMsg && (
        <div
          className={`p-3 rounded-xl border text-xs font-semibold flex items-center gap-2 ${
            statusMsg.ok
              ? 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-200 text-emerald-800 dark:text-emerald-300'
              : 'bg-rose-50 dark:bg-rose-950/50 border-rose-200 text-rose-800 dark:text-rose-300'
          }`}
        >
          {statusMsg.ok ? <CheckCircle2 className="w-4 h-4" /> : <AlertCircle className="w-4 h-4" />}
          <span>{statusMsg.text}</span>
        </div>
      )}

      {/* Bảng kiểm kê 104 máy */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 overflow-hidden shadow-2xs">
        <div className="overflow-x-auto max-h-[520px]">
          <table className="w-full text-left text-xs">
            <thead className="sticky top-0 bg-slate-50 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 text-[11px] uppercase text-slate-500 font-bold">
              <tr>
                <th className="px-4 py-2.5">Mã máy</th>
                <th className="px-4 py-2.5">Phòng</th>
                <th className="px-4 py-2.5">Dòng máy thực tế</th>
                <th className="px-4 py-2.5">CPU / RAM / Ổ cứng</th>
                <th className="px-4 py-2.5">Sê-ri</th>
                <th className="px-4 py-2.5">Trạng thái</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {computers.map((c) => (
                <tr key={c.id} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40">
                  <td className="px-4 py-2 font-mono font-bold text-brand-700 dark:text-sky-300">{c.id}</td>
                  <td className="px-4 py-2 font-semibold">{c.roomId}</td>
                  <td className="px-4 py-2">{c.brandModel}</td>
                  <td className="px-4 py-2 text-slate-500">
                    {c.cpu || c.ram || c.storage ? (
                      `${c.cpu || '—'} / ${c.ram || '—'} / ${c.storage || '—'}`
                    ) : (
                      <span className="italic text-amber-600 dark:text-amber-400">Chưa kiểm kê</span>
                    )}
                  </td>
                  <td className="px-4 py-2 font-mono text-slate-500">
                    {c.serialNumber || <span className="italic">Chưa kiểm kê</span>}
                  </td>
                  <td className="px-4 py-2">
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${STATUS_META[c.status].bgClass} ${STATUS_META[c.status].textClass} ${STATUS_META[c.status].borderClass}`}
                    >
                      {STATUS_META[c.status].label}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};

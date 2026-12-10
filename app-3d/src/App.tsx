import React, { useEffect } from 'react';
import { useLabStore } from './store/useLabStore';
import { useSimulationTickEngine } from './simulation/tickEngine';
import { Sidebar } from './components/Sidebar';
import { ComputerDrawer } from './components/ComputerDrawer';
import { CoordinatorChat } from './components/CoordinatorChat';
import { OverviewDashboard } from './views/OverviewDashboard';
import { LabWorkspaceView } from './views/LabWorkspaceView';
import { ScheduleView } from './views/ScheduleView';
import { IncidentsView, MaintenanceView } from './views/IncidentsView';
import { ReportsExcelView } from './views/ReportsExcelView';
import { SettingsView } from './views/SettingsView';

const NAV_TITLES: Record<string, string> = {
  overview: 'Tổng quan Hệ thống Phòng máy',
  rooms: 'Không gian Mô phỏng 3D Phòng máy',
  schedule: 'Lịch thực hành & Lịch thi',
  incidents: 'Quản lý Sự cố (Kanban)',
  maintenance: 'Kế hoạch Bảo trì Thiết bị',
  reports: 'Báo cáo & Nhập/Xuất Excel',
  settings: 'Cài đặt Hệ thống & Mô phỏng',
};

export const App: React.FC = () => {
  useSimulationTickEngine();

  const activeNav = useLabStore((s) => s.activeNav);
  const setActiveNav = useLabStore((s) => s.setActiveNav);
  const computers = useLabStore((s) => s.computers);
  const incidents = useLabStore((s) => s.incidents);
  const selectedComputerId = useLabStore((s) => s.selectedComputerId);
  const selectComputer = useLabStore((s) => s.selectComputer);
  const darkMode = useLabStore((s) => s.darkMode);
  const toggleDarkMode = useLabStore((s) => s.toggleDarkMode);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', darkMode);
  }, [darkMode]);

  const selectedComputer = computers.find((c) => c.id === selectedComputerId) || null;
  const openIncidentCount = incidents.filter((i) => i.kanbanStage !== 'done').length;

  return (
    <div className="h-screen w-screen overflow-hidden flex bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      {/* Thanh bên trái */}
      <Sidebar
        activeNav={activeNav}
        onSelectNav={setActiveNav}
        openIncidentCount={openIncidentCount}
        darkMode={darkMode}
        onToggleDarkMode={toggleDarkMode}
      />

      {/* Khu vực nội dung chính ở giữa */}
      <div className="flex-1 flex flex-col min-w-0 h-full overflow-hidden">
        <header className="h-14 shrink-0 px-5 bg-white/95 dark:bg-slate-900/95 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <h1 className="text-sm font-extrabold text-brand-800 dark:text-white truncate">
              {NAV_TITLES[activeNav]}
            </h1>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
              Khoa Toán – Tin • Trường Đại học Khoa học – Đại học Thái Nguyên
            </p>
          </div>
          <div className="hidden sm:flex items-center gap-2 text-[11px]">
            <span className="px-2.5 py-1 rounded-full bg-amber-50 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 border border-amber-200/80 dark:border-amber-800 font-semibold">
              104 Máy thực tế • Hỗ trợ nhập kiểm kê
            </span>
          </div>
        </header>

        <main className="flex-1 min-h-0 p-4 overflow-hidden">
          {activeNav === 'overview' && <OverviewDashboard />}
          {activeNav === 'rooms' && <LabWorkspaceView />}
          {activeNav === 'schedule' && <ScheduleView />}
          {activeNav === 'incidents' && <IncidentsView />}
          {activeNav === 'maintenance' && <MaintenanceView />}
          {activeNav === 'reports' && <ReportsExcelView />}
          {activeNav === 'settings' && <SettingsView />}
        </main>
      </div>

      {/* Bảng chi tiết máy bên phải (mở khi bấm vào 1 máy trong cảnh 3D) */}
      {selectedComputer && (
        <ComputerDrawer computer={selectedComputer} onClose={() => selectComputer(null)} />
      )}

      {/* Trợ lý điều phối mô phỏng (giả lập) */}
      <CoordinatorChat />
    </div>
  );
};

export default App;

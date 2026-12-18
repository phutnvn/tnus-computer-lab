import React, { useEffect, useMemo } from 'react';
import { RoomId } from './data/types';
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
  schedule: 'Lịch Thi - Thực hành',
  incidents: 'Quản lý Sự cố (Kanban)',
  maintenance: 'Kế hoạch Bảo trì Thiết bị',
  reports: 'Báo cáo & Nhập/Xuất Excel',
  settings: 'Cài đặt Hệ thống & Mô phỏng',
};

function normalizeComputerId(rawId?: string | null): string | null {
  if (!rawId) return null;
  const trimmed = rawId.trim().toUpperCase();
  if (/^PM[1-4]-PC\d{3}$/.test(trimmed)) return trimmed;
  // Chuyển đổi định dạng cũ PM1-001 hoặc PM1-01 -> PM1-PC001
  const m = trimmed.match(/^(PM[1-4])-(\d{1,3})$/);
  if (m) {
    return `${m[1]}-PC${m[2].padStart(3, '0')}`;
  }
  return null;
}

export const App: React.FC = () => {
  useSimulationTickEngine();

  const isEmbed = useMemo(() => {
    if (typeof window === 'undefined') return false;
    return new URLSearchParams(window.location.search).get('embed') === '1';
  }, []);

  const activeNav = useLabStore((s) => s.activeNav);
  const setActiveNav = useLabStore((s) => s.setActiveNav);
  const setActiveRoomId = useLabStore((s) => s.setActiveRoomId);
  const setActiveWorkspaceTab = useLabStore((s) => s.setActiveWorkspaceTab);
  const computers = useLabStore((s) => s.computers);
  const incidents = useLabStore((s) => s.incidents);
  const selectedComputerId = useLabStore((s) => s.selectedComputerId);
  const selectComputer = useLabStore((s) => s.selectComputer);
  const darkMode = useLabStore((s) => s.darkMode);
  const toggleDarkMode = useLabStore((s) => s.toggleDarkMode);
  const syncFromSupabaseCloud = useLabStore((s) => s.syncFromSupabaseCloud);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', darkMode);
  }, [darkMode]);

  // Tự động đồng bộ trạng thái thực tế từ Supabase Cloud khi mở ứng dụng (giữ fallback offline)
  useEffect(() => {
    void syncFromSupabaseCloud();
  }, [syncFromSupabaseCloud]);

  // Đọc tham số URL (?room=PM1..PM4, ?comp=PM1-PC001) & nhận lệnh postMessage từ ứng dụng chính
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const roomParam = params.get('room')?.toUpperCase();
    const compParam = normalizeComputerId(params.get('comp'));
    const themeParam = params.get('theme');

    if (themeParam === 'dark' && !useLabStore.getState().darkMode) {
      toggleDarkMode();
    } else if (themeParam === 'light' && useLabStore.getState().darkMode) {
      toggleDarkMode();
    }

    if (roomParam && ['PM1', 'PM2', 'PM3', 'PM4'].includes(roomParam)) {
      setActiveNav('rooms');
      setActiveRoomId(roomParam as RoomId);
      setActiveWorkspaceTab('scene3d');
    } else if (isEmbed) {
      setActiveNav('rooms');
    }

    if (compParam) {
      const targetRoom = compParam.split('-')[0] as RoomId;
      setActiveNav('rooms');
      setActiveRoomId(targetRoom);
      setActiveWorkspaceTab('scene3d');
      selectComputer(compParam);
    }

    const handleMessage = (event: MessageEvent) => {
      const data = event.data;
      if (!data || typeof data !== 'object') return;
      if (data.type === 'TNUS_SELECT_ROOM') {
        const nextRoom = String(data.roomId || '').toUpperCase();
        const nextComp = normalizeComputerId(data.computerId);
        setActiveNav('rooms');
        setActiveWorkspaceTab('scene3d');
        if (['PM1', 'PM2', 'PM3', 'PM4'].includes(nextRoom)) {
          setActiveRoomId(nextRoom as RoomId);
        }
        if (nextComp) {
          const rFromComp = nextComp.split('-')[0] as RoomId;
          setActiveRoomId(rFromComp);
          selectComputer(nextComp);
        }
      } else if (data.type === 'TNUS_SYNC_THEME') {
        const wantDark = Boolean(data.dark);
        if (useLabStore.getState().darkMode !== wantDark) {
          toggleDarkMode();
        }
      }
    };

    window.addEventListener('message', handleMessage);
    return () => window.removeEventListener('message', handleMessage);
  }, [isEmbed, setActiveNav, setActiveRoomId, setActiveWorkspaceTab, selectComputer, toggleDarkMode]);

  const selectedComputer = computers.find((c) => c.id === selectedComputerId) || null;
  const openIncidentCount = incidents.filter((i) => i.kanbanStage !== 'done').length;

  // Chế độ nhúng (?embed=1): Ẩn Sidebar & Header trùng lặp để hòa làm một với giao diện chính TNUS
  if (isEmbed) {
    return (
      <div className="h-screen w-screen overflow-hidden flex bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
        <div className="flex-1 min-w-0 h-full p-2 sm:p-3 overflow-hidden">
          <LabWorkspaceView />
        </div>
        {selectedComputer && (
          <ComputerDrawer computer={selectedComputer} onClose={() => selectComputer(null)} />
        )}
        <CoordinatorChat />
      </div>
    );
  }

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

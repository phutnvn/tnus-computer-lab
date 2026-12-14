import React from 'react';
import {
  LayoutDashboard,
  Box,
  CalendarDays,
  AlertTriangle,
  Wrench,
  BarChart3,
  Settings,
  Sun,
  Moon,
  GraduationCap,
} from 'lucide-react';
import { SidebarNavId } from '../data/types';

interface SidebarProps {
  activeNav: SidebarNavId;
  onSelectNav: (nav: SidebarNavId) => void;
  openIncidentCount: number;
  darkMode: boolean;
  onToggleDarkMode: () => void;
}

const NAV_ITEMS: { id: SidebarNavId; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { id: 'overview', label: 'Tổng quan', icon: LayoutDashboard },
  { id: 'rooms', label: 'Phòng máy', icon: Box },
  { id: 'schedule', label: 'Lịch Thi - Thực hành', icon: CalendarDays },
  { id: 'incidents', label: 'Sự cố', icon: AlertTriangle },
  { id: 'maintenance', label: 'Bảo trì', icon: Wrench },
  { id: 'reports', label: 'Báo cáo', icon: BarChart3 },
  { id: 'settings', label: 'Cài đặt', icon: Settings },
];

export const Sidebar: React.FC<SidebarProps> = ({
  activeNav,
  onSelectNav,
  openIncidentCount,
  darkMode,
  onToggleDarkMode,
}) => {
  return (
    <aside className="w-16 lg:w-60 shrink-0 h-full bg-white dark:bg-slate-900 border-r border-slate-200 dark:border-slate-800 flex flex-col justify-between transition-all">
      <div>
        {/* Thương hiệu Khoa Toán - Tin */}
        <div className="h-16 px-3 lg:px-4 border-b border-slate-200 dark:border-slate-800 flex items-center gap-3">
          <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-brand-600 to-brand-800 text-white flex items-center justify-center shadow-sm shrink-0">
            <GraduationCap className="w-5 h-5" />
          </div>
          <div className="hidden lg:block min-w-0">
            <div className="font-extrabold text-xs text-brand-800 dark:text-white tracking-tight truncate">
              MÔ PHỎNG PHÒNG MÁY
            </div>
            <div className="text-[10.5px] font-semibold text-brand-600 dark:text-sky-400 truncate">
              Khoa Toán – Tin • ĐHKH
            </div>
          </div>
        </div>

        {/* 7 Mục Điều hướng chính */}
        <nav className="p-2 lg:p-3 space-y-1">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = activeNav === item.id;
            return (
              <button
                key={item.id}
                onClick={() => onSelectNav(item.id)}
                title={item.label}
                className={`w-full flex items-center justify-center lg:justify-between px-2.5 lg:px-3 py-2.5 rounded-xl text-xs font-semibold transition ${
                  isActive
                    ? 'bg-blue-50 dark:bg-blue-950/70 text-brand-700 dark:text-sky-300 border border-blue-200/80 dark:border-blue-800/80 shadow-2xs'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800/80 border border-transparent'
                }`}
              >
                <span className="flex items-center gap-2.5">
                  <Icon
                    className={`w-4 h-4 shrink-0 ${
                      isActive ? 'text-brand-600 dark:text-sky-400' : 'text-slate-400 dark:text-slate-500'
                    }`}
                  />
                  <span className="hidden lg:inline">{item.label}</span>
                </span>
                {item.id === 'incidents' && openIncidentCount > 0 && (
                  <span className="hidden lg:inline-flex items-center justify-center min-w-[20px] h-5 px-1.5 rounded-full bg-rose-100 dark:bg-rose-950 text-rose-700 dark:text-rose-300 text-[10px] font-bold tabular-nums">
                    {openIncidentCount}
                  </span>
                )}
              </button>
            );
          })}
        </nav>
      </div>

      {/* Khu vực chân Sidebar: Dark mode + Thông tin đơn vị */}
      <div className="p-2 lg:p-3 border-t border-slate-200 dark:border-slate-800 space-y-2">
        <button
          onClick={onToggleDarkMode}
          className="w-full flex items-center justify-center lg:justify-between px-2.5 lg:px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 hover:bg-amber-50 dark:hover:bg-slate-700 border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 transition"
          title="Chuyển chế độ Sáng / Tối"
        >
          <span className="flex items-center gap-2">
            {darkMode ? <Sun className="w-4 h-4 text-amber-400" /> : <Moon className="w-4 h-4 text-brand-600" />}
            <span className="hidden lg:inline">{darkMode ? 'Chế độ Sáng' : 'Chế độ Tối'}</span>
          </span>
        </button>

        <a
          href="../"
          className="w-full flex items-center justify-center lg:justify-between px-2.5 lg:px-3 py-1.5 rounded-xl bg-blue-50/70 dark:bg-blue-950/40 hover:bg-blue-100 dark:hover:bg-blue-950 border border-blue-200/70 dark:border-blue-800/70 text-[11px] font-bold text-brand-700 dark:text-sky-300 transition"
          title="Chuyển sang phiên bản Quản trị 2D đầy đủ"
        >
          <span className="hidden lg:inline">← Bản Quản trị 2D</span>
          <span className="lg:hidden">2D</span>
        </a>

        <div className="hidden lg:block rounded-xl bg-amber-50/70 dark:bg-slate-800/70 border border-amber-200/70 dark:border-slate-700 p-2.5 text-[10.5px] leading-relaxed">
          <div className="font-bold text-slate-800 dark:text-slate-200">4 Phòng • 104 Máy</div>
          <div className="text-slate-500 dark:text-slate-400">ĐH Khoa học – ĐH Thái Nguyên</div>
          <div className="text-brand-700 dark:text-sky-400 font-medium mt-0.5">
            Phụ trách: ThS. Trịnh Minh Phú
          </div>
        </div>
      </div>
    </aside>
  );
};

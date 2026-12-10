import React from 'react';
import { CheckCircle2, CircleDot, ArrowRight, Cpu } from 'lucide-react';
import { INCIDENT_CATEGORY_LABELS, Incident, WORKFLOW_STEPS } from '../data/types';
import { useLabStore } from '../store/useLabStore';

interface WorkflowTimelineProps {
  incidents: Incident[];
}

/**
 * Dòng việc (Timeline node–edge):
 * Mỗi sự cố đi qua 5 nút liên kết: Tiếp nhận → Chẩn đoán → Xử lý → Kiểm tra → Đóng.
 * Người dùng có thể bấm trực tiếp vào bất kỳ bước nào để chuyển trạng thái đồng bộ với Kanban & 3D.
 */
export const WorkflowTimeline: React.FC<WorkflowTimelineProps> = ({ incidents }) => {
  const advanceIncidentWorkflow = useLabStore((s) => s.advanceIncidentWorkflow);
  const setActiveRoomId = useLabStore((s) => s.setActiveRoomId);
  const setActiveWorkspaceTab = useLabStore((s) => s.setActiveWorkspaceTab);
  const selectComputer = useLabStore((s) => s.selectComputer);

  const handleLocateIn3D = (inc: Incident) => {
    setActiveRoomId(inc.roomId);
    setActiveWorkspaceTab('scene3d');
    selectComputer(inc.computerId);
  };

  if (incidents.length === 0) {
    return (
      <div className="h-full flex flex-col items-center justify-center rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 p-10 text-center">
        <CheckCircle2 className="w-10 h-10 text-emerald-500 mb-2" />
        <h3 className="text-sm font-bold text-slate-800 dark:text-slate-100">Chưa có luồng sự cố nào</h3>
        <p className="text-xs text-slate-500 mt-1">
          Bấm Play mô phỏng hoặc chọn 1 máy trong cảnh 3D để tạo sự cố mới.
        </p>
      </div>
    );
  }

  return (
    <div className="h-full overflow-y-auto space-y-3 pr-1">
      {incidents.map((inc) => {
        const currentIndex = WORKFLOW_STEPS.findIndex((s) => s.id === inc.workflowStep);
        return (
          <div
            key={inc.id}
            className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 shadow-2xs"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => handleLocateIn3D(inc)}
                  className="px-2 py-0.5 rounded-lg bg-blue-50 dark:bg-blue-950 text-brand-700 dark:text-sky-300 hover:bg-brand-600 hover:text-white font-mono font-bold text-xs border border-blue-200 dark:border-blue-800 inline-flex items-center gap-1 transition"
                  title="Định vị máy này trong Phòng máy 3D"
                >
                  <Cpu className="w-3 h-3" />
                  {inc.computerId}
                </button>
                <span className="font-bold text-xs text-slate-900 dark:text-white">{inc.title}</span>
                {inc.dataSource === 'simulated' && (
                  <span className="px-2 py-0.5 rounded-full bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-800 text-[10px] font-semibold">
                    Dữ liệu giả lập
                  </span>
                )}
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 flex items-center gap-2">
                <span>{INCIDENT_CATEGORY_LABELS[inc.category]}</span>
                <span>•</span>
                <span className="font-mono">{inc.createdAt}</span>
              </div>
            </div>

            {/* Biểu đồ nút – đường nối (Node - Edge Workflow) */}
            <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
              {WORKFLOW_STEPS.map((step, idx) => {
                const isDone = idx < currentIndex || inc.workflowStep === 'closed';
                const isCurrent = idx === currentIndex && inc.workflowStep !== 'closed';
                return (
                  <React.Fragment key={step.id}>
                    <button
                      type="button"
                      onClick={() => advanceIncidentWorkflow(inc.id, step.id)}
                      className={`shrink-0 flex items-center gap-1.5 px-3 py-2 rounded-xl border text-xs font-semibold transition ${
                        isDone
                          ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border-emerald-300 dark:border-emerald-700'
                          : isCurrent
                            ? 'bg-brand-600 text-white border-brand-600 shadow-sm'
                            : 'bg-slate-50 dark:bg-slate-800 text-slate-500 dark:text-slate-400 border-slate-200 dark:border-slate-700 hover:border-blue-300 hover:text-brand-600'
                      }`}
                      title={`Chuyển sang bước: ${step.label}`}
                    >
                      {isDone ? (
                        <CheckCircle2 className="w-3.5 h-3.5" />
                      ) : (
                        <CircleDot className="w-3.5 h-3.5" />
                      )}
                      <span>{step.label}</span>
                    </button>
                    {idx < WORKFLOW_STEPS.length - 1 && (
                      <div className="flex items-center text-slate-300 dark:text-slate-600 shrink-0">
                        <div
                          className={`w-6 h-0.5 ${
                            idx < currentIndex ? 'bg-emerald-400' : 'bg-slate-200 dark:bg-slate-700'
                          }`}
                        />
                        <ArrowRight className="w-3.5 h-3.5 -ml-1" />
                      </div>
                    )}
                  </React.Fragment>
                );
              })}
            </div>
          </div>
        );
      })}
    </div>
  );
};

import React from 'react';
import {
  DndContext,
  DragEndEvent,
  PointerSensor,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
} from '@dnd-kit/core';
import { CSS } from '@dnd-kit/utilities';
import { GripVertical, ArrowRight, Trash2 } from 'lucide-react';
import {
  INCIDENT_CATEGORY_LABELS,
  Incident,
  KANBAN_STAGE_LABELS,
  KanbanStage,
} from '../data/types';
import { useLabStore } from '../store/useLabStore';

const STAGES: KanbanStage[] = ['new', 'in_progress', 'waiting_parts', 'done'];

const STAGE_STYLE: Record<KanbanStage, string> = {
  new: 'border-t-rose-500',
  in_progress: 'border-t-blue-500',
  waiting_parts: 'border-t-amber-500',
  done: 'border-t-emerald-500',
};

const KanbanCard: React.FC<{ incident: Incident }> = ({ incident }) => {
  const moveIncidentKanban = useLabStore((s) => s.moveIncidentKanban);
  const deleteIncident = useLabStore((s) => s.deleteIncident);
  const setActiveNav = useLabStore((s) => s.setActiveNav);
  const setActiveRoomId = useLabStore((s) => s.setActiveRoomId);
  const setActiveWorkspaceTab = useLabStore((s) => s.setActiveWorkspaceTab);
  const selectComputer = useLabStore((s) => s.selectComputer);
  const { attributes, listeners, setNodeRef, transform, isDragging } = useDraggable({
    id: incident.id,
  });

  const handleLocateIn3D = () => {
    setActiveNav('rooms');
    setActiveRoomId(incident.roomId);
    setActiveWorkspaceTab('scene3d');
    selectComputer(incident.computerId);
  };

  const style = {
    transform: CSS.Translate.toString(transform),
    opacity: isDragging ? 0.55 : 1,
  };

  const nextStageIdx = STAGES.indexOf(incident.kanbanStage) + 1;
  const nextStage = nextStageIdx < STAGES.length ? STAGES[nextStageIdx] : null;

  return (
    <div
      ref={setNodeRef}
      style={style}
      className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-700 p-3 shadow-2xs hover:border-blue-300 transition space-y-2"
    >
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-1.5 min-w-0">
          <button
            {...listeners}
            {...attributes}
            className="cursor-grab active:cursor-grabbing text-slate-400 hover:text-slate-600 p-0.5"
            title="Kéo thả sang cột khác"
          >
            <GripVertical className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={handleLocateIn3D}
            className="font-mono font-bold text-[11px] text-brand-700 dark:text-sky-300 hover:underline"
            title="Nhấn để định vị máy này trên cảnh 3D"
          >
            {incident.computerId}
          </button>
        </div>
        <button
          onClick={() => deleteIncident(incident.id)}
          className="text-slate-400 hover:text-rose-500 transition"
          title="Xóa phiếu"
        >
          <Trash2 className="w-3.5 h-3.5" />
        </button>
      </div>

      <div className="text-xs font-bold text-slate-800 dark:text-slate-100 leading-snug">
        {incident.title}
      </div>
      <p className="text-[11px] text-slate-500 dark:text-slate-400 line-clamp-2">{incident.description}</p>

      <div className="flex flex-wrap items-center justify-between gap-1.5 pt-1 border-t border-slate-100 dark:border-slate-800">
        <span className="px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 text-[10px] font-semibold">
          {INCIDENT_CATEGORY_LABELS[incident.category]}
        </span>
        {nextStage && (
          <button
            onClick={() => moveIncidentKanban(incident.id, nextStage)}
            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-blue-50 dark:bg-blue-950 text-brand-700 dark:text-sky-300 hover:bg-brand-600 hover:text-white text-[10px] font-bold transition"
          >
            <span>{KANBAN_STAGE_LABELS[nextStage]}</span>
            <ArrowRight className="w-2.5 h-2.5" />
          </button>
        )}
      </div>
    </div>
  );
};

const KanbanColumn: React.FC<{ stage: KanbanStage; items: Incident[] }> = ({ stage, items }) => {
  const { setNodeRef, isOver } = useDroppable({ id: stage });

  return (
    <div
      ref={setNodeRef}
      className={`flex flex-col rounded-2xl bg-slate-100/80 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800 border-t-4 ${
        STAGE_STYLE[stage]
      } p-3 min-h-[360px] transition ${isOver ? 'ring-2 ring-brand-500 bg-blue-50/50 dark:bg-blue-950/30' : ''}`}
    >
      <div className="flex items-center justify-between mb-3">
        <h3 className="text-xs font-extrabold text-slate-800 dark:text-slate-100 uppercase tracking-wide">
          {KANBAN_STAGE_LABELS[stage]}
        </h3>
        <span className="px-2 py-0.5 rounded-full bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-[11px] font-mono font-bold text-slate-700 dark:text-slate-200">
          {items.length}
        </span>
      </div>
      <div className="space-y-2.5 flex-1 overflow-y-auto">
        {items.length === 0 ? (
          <div className="h-24 rounded-xl border border-dashed border-slate-300 dark:border-slate-700 flex items-center justify-center text-[11px] text-slate-400">
            Kéo thả phiếu vào đây
          </div>
        ) : (
          items.map((inc) => <KanbanCard key={inc.id} incident={inc} />)
        )}
      </div>
    </div>
  );
};

export const KanbanBoardView: React.FC<{ incidents: Incident[] }> = ({ incidents }) => {
  const moveIncidentKanban = useLabStore((s) => s.moveIncidentKanban);
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 5 } }));

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    if (!over) return;
    const stage = over.id as KanbanStage;
    if (STAGES.includes(stage)) {
      moveIncidentKanban(String(active.id), stage);
    }
  };

  return (
    <DndContext sensors={sensors} onDragEnd={handleDragEnd}>
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-3.5 h-full overflow-y-auto pb-2">
        {STAGES.map((stage) => (
          <KanbanColumn
            key={stage}
            stage={stage}
            items={incidents.filter((i) => i.kanbanStage === stage)}
          />
        ))}
      </div>
    </DndContext>
  );
};

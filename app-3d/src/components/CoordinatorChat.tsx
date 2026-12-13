import React, { useEffect, useRef, useState } from 'react';
import {
  Bot,
  Send,
  ChevronDown,
  ChevronUp,
  CheckCircle2,
  Loader2,
  Circle,
  Sparkles,
  Trash2,
  ArrowUpRight,
} from 'lucide-react';
import { CoordinatorActionLink } from '../data/types';
import { useLabStore } from '../store/useLabStore';
import { executeCoordinatorCommand, exportLabExcelReport } from '../simulation/coordinatorAgent';

const QUICK_COMMANDS = [
  'Kiểm tra toàn bộ PM3',
  'Báo lỗi PM3-PC005 mất mạng',
  'Đặt PM1 sẵn sàng',
  'Lập bảo trì PM2-PC010 vệ sinh',
  'Xuất báo cáo Excel',
];

export const CoordinatorChat: React.FC = () => {
  const [open, setOpen] = useState(false);
  const [input, setInput] = useState('');
  const endRef = useRef<HTMLDivElement>(null);

  const messages = useLabStore((s) => s.coordinatorMessages);
  const addMessage = useLabStore((s) => s.addCoordinatorMessage);
  const updateMessage = useLabStore((s) => s.updateCoordinatorMessage);
  const clearMessages = useLabStore((s) => s.clearCoordinatorMessages);
  const setActiveNav = useLabStore((s) => s.setActiveNav);
  const setActiveRoomId = useLabStore((s) => s.setActiveRoomId);
  const setActiveWorkspaceTab = useLabStore((s) => s.setActiveWorkspaceTab);
  const selectComputer = useLabStore((s) => s.selectComputer);

  useEffect(() => {
    if (open) {
      endRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages, open]);

  const runPrompt = (rawPrompt: string) => {
    const prompt = rawPrompt.trim();
    if (!prompt) return;
    setInput('');

    const now = new Date().toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' });
    addMessage({
      id: `u-${Date.now()}`,
      role: 'user',
      text: prompt,
      timestamp: now,
    });

    const result = executeCoordinatorCommand(prompt);
    const assistantId = `a-${Date.now() + 1}`;
    addMessage({
      id: assistantId,
      role: 'assistant',
      text: result.replyText,
      timestamp: now,
      steps: result.steps,
      actions: result.actions,
    });

    result.steps.forEach((_, idx) => {
      window.setTimeout(() => {
        const current = useLabStore.getState().coordinatorMessages.find((m) => m.id === assistantId);
        if (!current?.steps) return;
        const nextSteps = current.steps.map((st, sIdx) => ({
          ...st,
          status: sIdx < idx ? 'done' : sIdx === idx ? 'running' : 'pending',
        })) as typeof current.steps;
        updateMessage(assistantId, { steps: nextSteps });
      }, idx * 420 + 100);

      window.setTimeout(() => {
        const current = useLabStore.getState().coordinatorMessages.find((m) => m.id === assistantId);
        if (!current?.steps) return;
        const nextSteps = current.steps.map((st, sIdx) => ({
          ...st,
          status: sIdx <= idx ? 'done' : st.status,
        })) as typeof current.steps;
        updateMessage(assistantId, { steps: nextSteps });
      }, idx * 420 + 380);
    });
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    runPrompt(input);
  };

  const handleActionClick = (action: CoordinatorActionLink) => {
    if (action.kind === 'open_room' && action.roomId) {
      setActiveNav('rooms');
      setActiveRoomId(action.roomId);
      setActiveWorkspaceTab('scene3d');
    } else if (action.kind === 'open_computer' && action.computerId) {
      setActiveNav('rooms');
      if (action.roomId) setActiveRoomId(action.roomId);
      setActiveWorkspaceTab('scene3d');
      selectComputer(action.computerId);
    } else if (action.kind === 'open_kanban') {
      setActiveNav('rooms');
      setActiveWorkspaceTab('kanban');
    } else if (action.kind === 'open_workflow') {
      setActiveNav('rooms');
      setActiveWorkspaceTab('workflow');
    } else if (action.kind === 'export_excel') {
      exportLabExcelReport(action.roomId || 'ALL');
    }
  };

  return (
    <div className="fixed bottom-4 right-4 z-30 w-80 sm:w-[400px]">
      <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-2xl overflow-hidden">
        <div className="px-3.5 py-2.5 bg-gradient-to-r from-brand-800 to-brand-600 text-white flex items-center justify-between text-xs font-bold">
          <button
            type="button"
            onClick={() => setOpen((o) => !o)}
            className="flex-1 flex items-center gap-2 text-left"
          >
            <Bot className="w-4 h-4 text-amber-300 shrink-0" />
            <span className="truncate">Trợ lý điều phối phòng máy</span>
            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full bg-emerald-400/20 text-emerald-200 border border-emerald-300/30 text-[9.5px] font-semibold shrink-0">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-300" />
              Thực tế
            </span>
          </button>

          <div className="flex items-center gap-1 ml-2">
            {open && (
              <button
                type="button"
                onClick={clearMessages}
                className="p-1 rounded-lg hover:bg-white/15 text-sky-100 transition"
                title="Làm mới lịch sử hội thoại"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            )}
            <button
              type="button"
              onClick={() => setOpen((o) => !o)}
              className="p-1 rounded-lg hover:bg-white/15 transition"
              title={open ? 'Thu gọn' : 'Mở rộng'}
            >
              {open ? <ChevronDown className="w-4 h-4" /> : <ChevronUp className="w-4 h-4" />}
            </button>
          </div>
        </div>

        {open && (
          <div className="flex flex-col h-[380px]">
            <div className="flex-1 overflow-y-auto p-3 space-y-2.5 text-xs bg-slate-50/70 dark:bg-slate-950/60">
              {messages.map((msg) => (
                <div
                  key={msg.id}
                  className={`rounded-xl p-2.5 ${
                    msg.role === 'user'
                      ? 'bg-brand-600 text-white ml-8'
                      : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 mr-2'
                  }`}
                >
                  <div className="leading-relaxed font-medium">{msg.text}</div>

                  {msg.steps && (
                    <div className="mt-2 space-y-1.5">
                      {msg.steps.map((st) => (
                        <div
                          key={st.id}
                          className="p-2 rounded-lg bg-slate-50 dark:bg-slate-800/80 border border-slate-200/80 dark:border-slate-700"
                        >
                          <div className="flex items-center justify-between gap-2 font-semibold">
                            <span className="flex items-center gap-1.5 text-slate-800 dark:text-slate-100">
                              {st.status === 'done' ? (
                                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                              ) : st.status === 'running' ? (
                                <Loader2 className="w-3.5 h-3.5 text-blue-500 animate-spin shrink-0" />
                              ) : (
                                <Circle className="w-3.5 h-3.5 text-slate-300 shrink-0" />
                              )}
                              <span>{st.agent}</span>
                            </span>
                            <span className="text-[10px] text-slate-400">
                              {st.status === 'done' ? 'Xong' : st.status === 'running' ? 'Đang chạy...' : 'Chờ'}
                            </span>
                          </div>
                          <div className="text-[11px] text-slate-600 dark:text-slate-300 mt-0.5">{st.label}</div>
                          {st.status === 'done' && st.detail && (
                            <div className="text-[10.5px] text-emerald-700 dark:text-emerald-400 mt-0.5 font-medium">
                              → {st.detail}
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  )}

                  {msg.actions && msg.actions.length > 0 && (
                    <div className="mt-2 pt-2 border-t border-slate-100 dark:border-slate-800 flex flex-wrap gap-1.5">
                      {msg.actions.map((act, idx) => (
                        <button
                          key={`${msg.id}-act-${idx}`}
                          type="button"
                          onClick={() => handleActionClick(act)}
                          className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-blue-50 dark:bg-blue-950/70 hover:bg-brand-600 text-brand-700 dark:text-sky-300 hover:text-white border border-blue-200 dark:border-blue-800 text-[10.5px] font-bold transition"
                        >
                          <span>{act.label}</span>
                          <ArrowUpRight className="w-3 h-3" />
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              ))}
              <div ref={endRef} />
            </div>

            {/* Gợi ý lệnh thực tế 1 chạm */}
            <div className="px-2.5 pt-2 pb-1 bg-white dark:bg-slate-900 border-t border-slate-200 dark:border-slate-800 flex gap-1.5 overflow-x-auto">
              {QUICK_COMMANDS.map((q) => (
                <button
                  key={q}
                  type="button"
                  onClick={() => runPrompt(q)}
                  className="shrink-0 inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-amber-50 dark:bg-slate-800 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-slate-700 text-[10.5px] font-semibold hover:bg-amber-100 transition"
                >
                  <Sparkles className="w-2.5 h-2.5" />
                  {q}
                </button>
              ))}
            </div>

            <form onSubmit={handleSubmit} className="p-2.5 bg-white dark:bg-slate-900 flex gap-1.5">
              <input
                value={input}
                onChange={(e) => setInput(e.target.value)}
                placeholder="VD: Báo lỗi PM3-PC005 mất mạng, Xuất Excel..."
                className="flex-1 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-1.5 text-xs focus:bg-white dark:focus:bg-slate-800"
              />
              <button
                type="submit"
                className="px-3 py-1.5 rounded-xl bg-brand-600 hover:bg-brand-700 text-white transition"
                title="Thực thi lệnh điều phối"
              >
                <Send className="w-3.5 h-3.5" />
              </button>
            </form>
          </div>
        )}
      </div>
    </div>
  );
};

import React, { useState } from 'react';
import { Bot, Send, ChevronDown, ChevronUp, CheckCircle2, Loader2, Circle, Sparkles } from 'lucide-react';
import { useLabStore } from '../store/useLabStore';
import { buildSimulatedAgentPlan } from '../simulation/coordinatorAgent';

export const CoordinatorChat: React.FC = () => {
  const [open, setOpen] = useState(false);
  const [input, setInput] = useState('');
  const computers = useLabStore((s) => s.computers);
  const messages = useLabStore((s) => s.coordinatorMessages);
  const addMessage = useLabStore((s) => s.addCoordinatorMessage);
  const updateMessage = useLabStore((s) => s.updateCoordinatorMessage);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const prompt = input.trim();
    if (!prompt) return;
    setInput('');

    const now = new Date().toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' });
    addMessage({
      id: `u-${Date.now()}`,
      role: 'user',
      text: prompt,
      timestamp: now,
    });

    const plan = buildSimulatedAgentPlan(prompt, computers);
    const assistantId = `a-${Date.now() + 1}`;
    addMessage({
      id: assistantId,
      role: 'assistant',
      text: plan.replyText,
      timestamp: now,
      steps: plan.steps,
    });

    // Chạy giả lập tiến độ từng agent lần lượt
    plan.steps.forEach((_, idx) => {
      window.setTimeout(() => {
        const current = useLabStore.getState().coordinatorMessages.find((m) => m.id === assistantId);
        if (!current?.steps) return;
        const nextSteps = current.steps.map((st, sIdx) => ({
          ...st,
          status: sIdx < idx ? 'done' : sIdx === idx ? 'running' : 'pending',
        })) as typeof current.steps;
        updateMessage(assistantId, { steps: nextSteps });
      }, idx * 900 + 250);

      window.setTimeout(() => {
        const current = useLabStore.getState().coordinatorMessages.find((m) => m.id === assistantId);
        if (!current?.steps) return;
        const nextSteps = current.steps.map((st, sIdx) => ({
          ...st,
          status: sIdx <= idx ? 'done' : st.status,
        })) as typeof current.steps;
        updateMessage(assistantId, { steps: nextSteps });
      }, idx * 900 + 850);
    });
  };

  return (
    <div className="fixed bottom-4 right-4 z-30 w-80 sm:w-96">
      <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-2xl overflow-hidden">
        <button
          onClick={() => setOpen((o) => !o)}
          className="w-full px-4 py-2.5 bg-gradient-to-r from-brand-800 to-brand-600 text-white flex items-center justify-between text-xs font-bold"
        >
          <span className="flex items-center gap-2">
            <Bot className="w-4 h-4 text-amber-300" />
            <span>Trợ lý điều phối phòng máy</span>
            <span className="px-1.5 py-0.5 rounded bg-white/15 text-[9.5px] font-semibold">Giả lập</span>
          </span>
          {open ? <ChevronDown className="w-4 h-4" /> : <ChevronUp className="w-4 h-4" />}
        </button>

        {open && (
          <div className="flex flex-col h-80">
            <div className="flex-1 overflow-y-auto p-3 space-y-2.5 text-xs bg-slate-50/70 dark:bg-slate-950/60">
              {messages.map((msg) => (
                <div
                  key={msg.id}
                  className={`rounded-xl p-2.5 ${
                    msg.role === 'user'
                      ? 'bg-brand-600 text-white ml-8'
                      : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 mr-4'
                  }`}
                >
                  <div className="leading-relaxed">{msg.text}</div>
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
                </div>
              ))}
            </div>

            <div className="px-2.5 pt-1.5 pb-1 bg-white dark:bg-slate-900 border-t border-slate-200 dark:border-slate-800 flex gap-1.5 overflow-x-auto">
              {['Kiểm tra toàn bộ PM3', 'Rà soát kiểm kê PM1', 'Kiểm tra mạng PM2'].map((q) => (
                <button
                  key={q}
                  type="button"
                  onClick={() => setInput(q)}
                  className="shrink-0 inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-50 dark:bg-slate-800 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-slate-700 text-[10px] font-semibold hover:bg-amber-100"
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
                placeholder="Giao việc cho phòng máy..."
                className="flex-1 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-1.5 text-xs focus:bg-white dark:focus:bg-slate-800"
              />
              <button
                type="submit"
                className="px-3 py-1.5 rounded-xl bg-brand-600 hover:bg-brand-700 text-white transition"
                title="Gửi yêu cầu"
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

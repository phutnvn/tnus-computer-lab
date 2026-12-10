import { useEffect } from 'react';
import { useLabStore } from '../store/useLabStore';

/**
 * Động cơ mô phỏng theo "tick":
 * - Khi Play: chạy định kỳ theo tốc độ x1 (1200ms/tick), x5 (500ms/tick), x20 (220ms/tick)
 * - Tự động đồng bộ lịch học -> bật/tắt máy, hiển thị sinh viên & phát sinh sự cố theo xác suất
 */
export function useSimulationTickEngine() {
  const playing = useLabStore((s) => s.simConfig.playing);
  const speed = useLabStore((s) => s.simConfig.speed);
  const advanceSimulationTick = useLabStore((s) => s.advanceSimulationTick);

  useEffect(() => {
    if (!playing) return;
    const intervalMs = speed === 20 ? 250 : speed === 5 ? 550 : 1200;
    const timer = window.setInterval(() => {
      advanceSimulationTick();
    }, intervalMs);
    return () => window.clearInterval(timer);
  }, [playing, speed, advanceSimulationTick]);
}

export function formatMinutesToHHMM(minutes: number): string {
  const h = Math.floor(minutes / 60) % 24;
  const m = minutes % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

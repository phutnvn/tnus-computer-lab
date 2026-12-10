import { AgentTaskStep, Computer, RoomId } from '../data/types';

export interface CoordinatorPlan {
  replyText: string;
  targetRoom: RoomId | 'ALL';
  steps: AgentTaskStep[];
}

/**
 * Trợ lý điều phối giả lập (chạy hoàn toàn trên trình duyệt, không gọi API ngoài):
 * Phân tích yêu cầu tiếng Việt và chia việc cho 3 agent: Kiểm kê, Bảo trì, An ninh mạng.
 */
export function buildSimulatedAgentPlan(prompt: string, computers: Computer[]): CoordinatorPlan {
  const lower = prompt.toLowerCase();
  const roomMatch = lower.match(/pm\s*([1-4])/);
  const targetRoom: RoomId | 'ALL' = roomMatch ? (`PM${roomMatch[1]}` as RoomId) : 'ALL';

  const scoped = targetRoom === 'ALL' ? computers : computers.filter((c) => c.roomId === targetRoom);
  const uninventoried = scoped.filter((c) => !c.inventoried).length;
  const errors = scoped.filter((c) => c.status === 'error').length;
  const maintenance = scoped.filter((c) => c.status === 'maintenance').length;
  const scopeLabel = targetRoom === 'ALL' ? 'toàn bộ 4 phòng (104 máy)' : `phòng ${targetRoom} (${scoped.length} máy)`;

  const steps: AgentTaskStep[] = [
    {
      id: `step-inv-${Date.now()}`,
      agent: 'Kiểm kê',
      label: `Rà soát danh mục tài sản ${scopeLabel}`,
      status: 'pending',
      detail: `Phát hiện ${uninventoried}/${scoped.length} máy đang ở trạng thái "Chưa kiểm kê".`,
    },
    {
      id: `step-mnt-${Date.now() + 1}`,
      agent: 'Bảo trì',
      label: `Kiểm tra sức khỏe phần cứng & phiếu lỗi ${targetRoom === 'ALL' ? 'PM1–PM4' : targetRoom}`,
      status: 'pending',
      detail: `Ghi nhận ${errors} máy lỗi, ${maintenance} máy đang bảo trì.`,
    },
    {
      id: `step-sec-${Date.now() + 2}`,
      agent: 'An ninh mạng',
      label: `Kiểm tra kết nối Switch LAN & chính sách truy cập ${targetRoom === 'ALL' ? 'toàn khoa' : targetRoom}`,
      status: 'pending',
      detail: 'Tín hiệu VLAN phòng thực hành ổn định, sẵn sàng phục vụ ca học/ca thi.',
    },
  ];

  return {
    targetRoom,
    replyText: `[Giả lập] Đã tiếp nhận lệnh "${prompt}" và điều phối 3 tác nhân (Kiểm kê, Bảo trì, An ninh mạng) cho ${scopeLabel}:`,
    steps,
  };
}

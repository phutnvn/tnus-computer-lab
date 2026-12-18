/// <reference types="vite/client" />
import { createClient } from '@supabase/supabase-js';
import { Computer, Incident, MaintenanceTask } from '../data/types';

// Sử dụng Publishable Key hiện đại (chỉ có quyền qua RLS, tuyệt đối KHÔNG dùng service_role ở frontend)
export const SUPABASE_URL =
  import.meta.env.VITE_SUPABASE_URL || 'https://pjsglgmrlokhtfjwnshi.supabase.co';
export const SUPABASE_PUBLISHABLE_KEY =
  import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY || 'sb_publishable_2SO1rQkw4zUt835-aqsVhA_ICFKbqe1';

export const supabase = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
  auth: { persistSession: false },
});

export async function testSupabaseConnection(): Promise<{ ok: boolean; computerCount: number; message: string }> {
  try {
    const { count, error } = await supabase
      .from('lab_computers')
      .select('id', { count: 'exact', head: true });
    if (error) {
      return { ok: false, computerCount: 0, message: error.message };
    }
    return {
      ok: true,
      computerCount: count ?? 0,
      message: `Đã kết nối Supabase Postgres (${count ?? 0} máy tính trực tuyến).`,
    };
  } catch (err) {
    return { ok: false, computerCount: 0, message: String(err) };
  }
}

export async function pullCloudSnapshot(): Promise<{
  ok: boolean;
  computers?: Partial<Computer>[];
  incidents?: Incident[];
  maintenanceTasks?: MaintenanceTask[];
  error?: string;
}> {
  try {
    const [compRes, incRes, mntRes] = await Promise.all([
      supabase.from('lab_computers').select('*'),
      supabase.from('lab_incidents').select('*').order('created_at', { ascending: false }),
      supabase.from('lab_maintenance_tasks').select('*').order('scheduled_date', { ascending: false }),
    ]);

    if (compRes.error) return { ok: false, error: compRes.error.message };

    const computers: Partial<Computer>[] = (compRes.data || []).map((row) => ({
      id: row.id,
      cpu: row.cpu || '',
      ram: row.ram || '',
      storage: row.storage || '',
      serialNumber: row.serial_number || '',
      purchaseDate: row.purchase_date || '',
      conditionNote: row.condition_note || '',
      inventoried: Boolean(row.inventoried),
      status: row.status,
      todos: Array.isArray(row.todos) ? row.todos : [],
    }));

    const incidents: Incident[] = (incRes.data || []).map((row) => ({
      id: row.id,
      computerId: row.computer_id,
      roomId: row.room_id,
      category: row.category,
      title: row.title,
      description: row.description || '',
      severity: row.severity || 'medium',
      kanbanStage: row.kanban_stage,
      workflowStep: row.workflow_step,
      createdAt: String(row.created_at || '').slice(0, 16).replace('T', ' '),
      resolvedAt: row.resolved_at ? String(row.resolved_at).slice(0, 16).replace('T', ' ') : undefined,
      resolutionMinutes: row.resolution_minutes ?? undefined,
      assignee: row.assignee || 'ThS. Trịnh Minh Phú',
      dataSource: row.data_source || 'real',
    }));

    const maintenanceTasks: MaintenanceTask[] = (mntRes.data || []).map((row) => ({
      id: row.id,
      computerId: row.computer_id,
      roomId: row.room_id,
      title: row.title,
      status: row.status,
      scheduledDate: row.scheduled_date,
      assignee: row.assignee || 'ThS. Trịnh Minh Phú',
      notes: row.notes || '',
      dataSource: row.data_source || 'real',
    }));

    return { ok: true, computers, incidents, maintenanceTasks };
  } catch (err) {
    return { ok: false, error: String(err) };
  }
}

export async function pushComputerToCloud(comp: Computer): Promise<void> {
  try {
    await supabase.from('lab_computers').upsert(
      {
        id: comp.id,
        room_id: comp.roomId,
        seat_number: comp.seatNumber,
        row_num: comp.row,
        col_num: comp.col,
        brand_model: comp.brandModel,
        cpu: comp.cpu,
        ram: comp.ram,
        storage: comp.storage,
        serial_number: comp.serialNumber,
        purchase_date: comp.purchaseDate,
        condition_note: comp.conditionNote,
        inventoried: comp.inventoried,
        status: comp.status,
        todos: comp.todos,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'id' }
    );
  } catch {
    // Offline fallback: localStorage đã lưu an toàn
  }
}

export async function pushBatchComputersToCloud(computers: Computer[]): Promise<{ ok: boolean; count: number }> {
  try {
    const payload = computers.map((comp) => ({
      id: comp.id,
      room_id: comp.roomId,
      seat_number: comp.seatNumber,
      row_num: comp.row,
      col_num: comp.col,
      brand_model: comp.brandModel,
      cpu: comp.cpu,
      ram: comp.ram,
      storage: comp.storage,
      serial_number: comp.serialNumber,
      purchase_date: comp.purchaseDate,
      condition_note: comp.conditionNote,
      inventoried: comp.inventoried,
      status: comp.status,
      todos: comp.todos,
      updated_at: new Date().toISOString(),
    }));
    const { error } = await supabase.from('lab_computers').upsert(payload, { onConflict: 'id' });
    return { ok: !error, count: error ? 0 : payload.length };
  } catch {
    return { ok: false, count: 0 };
  }
}

export async function pushIncidentToCloud(inc: Incident): Promise<void> {
  if (inc.dataSource === 'simulated') return;
  try {
    await supabase.from('lab_incidents').upsert(
      {
        id: inc.id,
        computer_id: inc.computerId,
        room_id: inc.roomId,
        category: inc.category,
        title: inc.title,
        description: inc.description,
        severity: inc.severity,
        kanban_stage: inc.kanbanStage,
        workflow_step: inc.workflowStep,
        assignee: inc.assignee,
        resolution_minutes: inc.resolutionMinutes ?? null,
        data_source: inc.dataSource,
      },
      { onConflict: 'id' }
    );
  } catch {}
}

export async function deleteIncidentFromCloud(id: string): Promise<void> {
  try {
    await supabase.from('lab_incidents').delete().eq('id', id);
  } catch {}
}

export async function pushMaintenanceToCloud(task: MaintenanceTask): Promise<void> {
  if (task.dataSource === 'simulated') return;
  try {
    await supabase.from('lab_maintenance_tasks').upsert(
      {
        id: task.id,
        computer_id: task.computerId,
        room_id: task.roomId,
        title: task.title,
        status: task.status,
        scheduled_date: task.scheduledDate,
        assignee: task.assignee,
        notes: task.notes,
        data_source: task.dataSource,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'id' }
    );
  } catch {}
}

import { ProjectTask } from '../../../shared/models/project.model';

export type AttendanceStatus = 'Present' | 'HalfDay' | 'Absent';

export interface SiteWorker {
  id: string;
  projectId: string;
  assignedProjectId?: string;
  fullName: string;
  trade: string;
  phone?: string;
  dailyRateLkr?: number;
  createdAt?: string;
}

export interface WorkerAttendanceRecord {
  id: string;
  workerId: string;
  workerName: string;
  trade: string;
  projectId: string;
  date: string;
  status: AttendanceStatus;
  hoursWorked: number;
  overtimeHours?: number;
  milestoneId?: string;
  milestoneTitle?: string;
  taskId?: string;
  taskTitle?: string;
  isPayrollSettled?: boolean;
  payrollExpenseId?: string;
  recordedByName: string;
  recordedAt: string;
  auditNote?: string;
}

export interface AttendanceTaskGroup {
  key: string;
  taskId?: string;
  taskTitle: string;
  milestoneId?: string;
  milestoneTitle?: string;
  supervisorName?: string;
  presentCount: number;
  halfDayCount: number;
  absentCount: number;
  totalHours: number;
  totalWageLkr: number;
  records: WorkerAttendanceRecord[];
}

/**
 * Compute daily shift wage in LKR including capped 1.5x overtime.
 */
export function computeWorkerShiftWageLkr(
  dailyRateLkr: number,
  status: AttendanceStatus,
  overtimeHours = 0,
): number {
  const base = status === 'Present' ? dailyRateLkr : status === 'HalfDay' ? Math.round(dailyRateLkr / 2) : 0;
  if (base <= 0) return 0;
  const clampedOt = Math.max(0, Math.min(8, overtimeHours || 0));
  const otPay = clampedOt > 0 ? Math.round((dailyRateLkr / 8) * 1.5 * clampedOt) : 0;
  return base + otPay;
}

/**
 * Group attendance entries for a date by their attributed WBS task (or milestone/general fallback).
 */
export function buildAttendanceTaskGroups(
  records: WorkerAttendanceRecord[],
  tasks: ProjectTask[],
  workers: SiteWorker[],
  isPm: boolean,
  generalGroupTitle: string,
): AttendanceTaskGroup[] {
  const taskById = new Map(tasks.map((t) => [t.id, t]));
  const rateByWorkerId = new Map(workers.map((w) => [w.id, w.dailyRateLkr || 4800]));
  const groupMap = new Map<string, AttendanceTaskGroup>();

  for (const rec of records) {
    const task = rec.taskId ? taskById.get(rec.taskId) : undefined;
    const key = rec.taskId
      ? `task:${rec.taskId}`
      : rec.milestoneId
        ? `ms:${rec.milestoneId}`
        : 'general';

    let group = groupMap.get(key);
    if (!group) {
      group = {
        key,
        taskId: rec.taskId || undefined,
        taskTitle: rec.taskTitle || task?.title || rec.milestoneTitle || generalGroupTitle,
        milestoneId: rec.milestoneId || task?.milestoneId,
        milestoneTitle: rec.milestoneTitle,
        supervisorName: task?.assigneeName || rec.recordedByName,
        presentCount: 0,
        halfDayCount: 0,
        absentCount: 0,
        totalHours: 0,
        totalWageLkr: 0,
        records: [],
      };
      groupMap.set(key, group);
    }

    group.records.push(rec);
    if (rec.status === 'Present') group.presentCount++;
    else if (rec.status === 'HalfDay') group.halfDayCount++;
    else group.absentCount++;

    const ot = rec.overtimeHours || 0;
    group.totalHours += (rec.hoursWorked || 0) + ot;
    if (isPm) {
      const rate = rateByWorkerId.get(rec.workerId) || 4800;
      group.totalWageLkr += computeWorkerShiftWageLkr(rate, rec.status, ot);
    }
  }

  return Array.from(groupMap.values()).sort((a, b) => {
    const rank = (g: AttendanceTaskGroup) => (g.taskId ? 0 : g.milestoneId ? 1 : 2);
    return rank(a) - rank(b);
  });
}

export type MorningMusterStatus =
  | 'NotSubmitted'
  | 'PendingVerification'
  | 'VerifiedLocked'
  | 'FlaggedDiscrepancy';

export interface MorningMusterRecord {
  id: string;
  projectId: string;
  date: string;
  photoUrl: string | null;
  photoFileName?: string;
  photoSize?: number;
  status: MorningMusterStatus;
  notes?: string;
  submittedAt?: string;
  verifiedByPmName?: string;
  verifiedAt?: string;
  pmNotes?: string;
  isPurged?: boolean;
}

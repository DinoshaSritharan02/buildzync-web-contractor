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

import { Injectable, signal } from '@angular/core';
import {
  MOCK_ATTENDANCE_RECORDS,
  MOCK_DAILY_REPORTS,
  MOCK_MUSTER_RECORDS,
  MOCK_SITE_WORKERS,
} from '../fixtures/supervisor-operations.fixture';
import {
  AttendanceStatus,
  MorningMusterRecord,
  SiteWorker,
  WorkerAttendanceRecord,
} from '../models/attendance.model';
import { DailySiteReportRecord } from '../models/daily-report.model';

export interface RegisterWorkerInput {
  fullName: string;
  trade: string;
  phone?: string;
}

@Injectable({
  providedIn: 'root',
})
export class SupervisorOperationsService {
  readonly workers = signal<SiteWorker[]>([...MOCK_SITE_WORKERS]);
  readonly attendance = signal<WorkerAttendanceRecord[]>([...MOCK_ATTENDANCE_RECORDS]);
  readonly musterRecords = signal<MorningMusterRecord[]>([...MOCK_MUSTER_RECORDS]);
  readonly dailyReports = signal<DailySiteReportRecord[]>([...MOCK_DAILY_REPORTS]);

  readonly isOnline = signal<boolean>(
    typeof window !== 'undefined' && typeof window.navigator !== 'undefined'
      ? window.navigator.onLine
      : true,
  );
  readonly lastError = signal<string | null>(null);

  private readonly drafts = signal<Record<string, Partial<DailySiteReportRecord>>>({});

  constructor() {
    if (typeof window !== 'undefined') {
      window.addEventListener('online', () => this.isOnline.set(true));
      window.addEventListener('offline', () => this.isOnline.set(false));
      this.loadDraftsFromStorage();
    }
  }

  // --- Worker Directory (Zero Login, Zero Wage) ---

  getWorkers(projectId: string): SiteWorker[] {
    return this.workers().filter((w) => w.projectId === projectId);
  }

  registerWorker(projectId: string, input: RegisterWorkerInput): SiteWorker {
    if (!input.fullName || !input.fullName.trim()) {
      throw new Error('Worker full name is required.');
    }
    if (!input.trade || !input.trade.trim()) {
      throw new Error('Worker trade/skill is required.');
    }

    const newWorker: SiteWorker = {
      id: `w-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      projectId,
      fullName: input.fullName.trim(),
      trade: input.trade.trim(),
      phone: input.phone?.trim() || undefined,
      createdAt: new Date().toISOString(),
    };

    this.workers.update((list) => [...list, newWorker]);
    return newWorker;
  }

  // --- Attendance Management ---

  getAttendance(projectId: string, date: string): WorkerAttendanceRecord[] {
    return this.attendance().filter((a) => a.projectId === projectId && a.date === date);
  }

  markAttendance(
    projectId: string,
    date: string,
    workerId: string,
    workerName: string,
    trade: string,
    status: AttendanceStatus,
    recordedByName: string,
    auditNote?: string,
  ): WorkerAttendanceRecord {
    const hoursWorked = status === 'Present' ? 8 : status === 'HalfDay' ? 4 : 0;
    const existingIndex = this.attendance().findIndex(
      (a) => a.projectId === projectId && a.date === date && a.workerId === workerId,
    );

    if (existingIndex >= 0) {
      const existing = this.attendance()[existingIndex];
      if (existing.status !== status && (!auditNote || !auditNote.trim())) {
        throw new Error('Audit note is required for attendance corrections.');
      }

      const updatedRecord: WorkerAttendanceRecord = {
        ...existing,
        status,
        hoursWorked,
        recordedByName,
        recordedAt: new Date().toISOString(),
        auditNote: auditNote?.trim() || existing.auditNote,
      };

      this.attendance.update((list) => {
        const copy = [...list];
        copy[existingIndex] = updatedRecord;
        return copy;
      });

      return updatedRecord;
    }

    const newRecord: WorkerAttendanceRecord = {
      id: `att-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      workerId,
      workerName,
      trade,
      projectId,
      date,
      status,
      hoursWorked,
      recordedByName,
      recordedAt: new Date().toISOString(),
      auditNote: auditNote?.trim() || undefined,
    };

    this.attendance.update((list) => [...list, newRecord]);
    return newRecord;
  }

  markAllPresent(projectId: string, date: string, recordedByName: string, auditNote?: string): void {
    const projectWorkers = this.getWorkers(projectId);
    for (const worker of projectWorkers) {
      this.markAttendance(
        projectId,
        date,
        worker.id,
        worker.fullName,
        worker.trade,
        'Present',
        recordedByName,
        auditNote,
      );
    }
  }

  // --- Morning Muster Photo ---

  getMuster(projectId: string, date: string): MorningMusterRecord | undefined {
    return this.musterRecords().find((m) => m.projectId === projectId && m.date === date);
  }

  submitMusterPhoto(
    projectId: string,
    date: string,
    photoDataUrl: string,
    fileName?: string,
    notes?: string,
  ): MorningMusterRecord {
    const existingIndex = this.musterRecords().findIndex(
      (m) => m.projectId === projectId && m.date === date,
    );

    if (existingIndex >= 0) {
      const existing = this.musterRecords()[existingIndex];
      if (existing.status === 'VerifiedLocked') {
        throw new Error('Morning muster is already verified and locked by Contractor PM.');
      }

      const updated: MorningMusterRecord = {
        ...existing,
        photoUrl: photoDataUrl,
        photoFileName: fileName || existing.photoFileName || 'muster.jpg',
        status: 'PendingVerification',
        submittedAt: new Date().toISOString(),
        notes: notes ?? existing.notes,
      };

      this.musterRecords.update((list) => {
        const copy = [...list];
        copy[existingIndex] = updated;
        return copy;
      });

      return updated;
    }

    const newMuster: MorningMusterRecord = {
      id: `muster-${Date.now()}`,
      projectId,
      date,
      photoUrl: photoDataUrl,
      photoFileName: fileName || 'muster.jpg',
      status: 'PendingVerification',
      submittedAt: new Date().toISOString(),
      notes,
    };

    this.musterRecords.update((list) => [...list, newMuster]);
    return newMuster;
  }

  // --- Daily Site Reports ---

  getDailyReports(projectId: string): DailySiteReportRecord[] {
    return this.dailyReports()
      .filter((r) => r.projectId === projectId)
      .sort((a, b) => b.reportDate.localeCompare(a.reportDate));
  }

  getDailyReport(projectId: string, date: string): DailySiteReportRecord | undefined {
    return this.dailyReports().find((r) => r.projectId === projectId && r.reportDate === date);
  }

  saveReportDraft(projectId: string, date: string, draft: Partial<DailySiteReportRecord>): void {
    const key = `${projectId}:${date}`;
    this.drafts.update((curr) => {
      const updated = { ...curr, [key]: draft };
      this.persistDraftsToStorage(updated);
      return updated;
    });
  }

  getReportDraft(projectId: string, date: string): Partial<DailySiteReportRecord> | null {
    const key = `${projectId}:${date}`;
    return this.drafts()[key] || null;
  }

  clearReportDraft(projectId: string, date: string): void {
    const key = `${projectId}:${date}`;
    this.drafts.update((curr) => {
      const copy = { ...curr };
      delete copy[key];
      this.persistDraftsToStorage(copy);
      return copy;
    });
  }

  submitDailyReport(
    projectId: string,
    reportData: Omit<DailySiteReportRecord, 'id' | 'version' | 'pmReviewStatus'>,
  ): DailySiteReportRecord {
    if (!reportData.workSummary || !reportData.workSummary.trim()) {
      throw new Error('Work summary is required before submitting daily report.');
    }

    const existingIndex = this.dailyReports().findIndex(
      (r) => r.projectId === projectId && r.reportDate === reportData.reportDate,
    );

    if (existingIndex >= 0) {
      const existing = this.dailyReports()[existingIndex];
      const updatedReport: DailySiteReportRecord = {
        ...existing,
        ...reportData,
        version: existing.version + 1,
        pmReviewStatus: 'Submitted',
        submittedAt: new Date().toISOString(),
      };

      this.dailyReports.update((list) => {
        const copy = [...list];
        copy[existingIndex] = updatedReport;
        return copy;
      });

      this.clearReportDraft(projectId, reportData.reportDate);
      return updatedReport;
    }

    const newReport: DailySiteReportRecord = {
      ...reportData,
      id: `rep-${Date.now()}`,
      version: 1,
      pmReviewStatus: 'Submitted',
      submittedAt: new Date().toISOString(),
    };

    this.dailyReports.update((list) => [newReport, ...list]);
    this.clearReportDraft(projectId, reportData.reportDate);
    return newReport;
  }

  private loadDraftsFromStorage(): void {
    try {
      const raw = localStorage.getItem('bz_supervisor_daily_report_drafts');
      if (raw) {
        this.drafts.set(JSON.parse(raw));
      }
    } catch {
      // Ignore storage errors in test or SSR environments
    }
  }

  private persistDraftsToStorage(drafts: Record<string, Partial<DailySiteReportRecord>>): void {
    try {
      localStorage.setItem('bz_supervisor_daily_report_drafts', JSON.stringify(drafts));
    } catch {
      // Ignore storage quota or access issues
    }
  }
}

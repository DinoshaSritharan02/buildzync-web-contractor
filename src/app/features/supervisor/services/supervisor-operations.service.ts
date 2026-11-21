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

  // --- PM Verification & Publication Actions (M5-07) ---

  verifyOrFlagMuster(
    projectId: string,
    date: string,
    approve: boolean,
    pmName: string,
    pmNotes?: string,
  ): MorningMusterRecord {
    const existingIndex = this.musterRecords().findIndex(
      (m) => m.projectId === projectId && m.date === date,
    );

    if (existingIndex < 0) {
      throw new Error(`No morning muster record found for ${date}.`);
    }

    const existing = this.musterRecords()[existingIndex];
    const updated: MorningMusterRecord = {
      ...existing,
      status: approve ? 'VerifiedLocked' : 'FlaggedDiscrepancy',
      verifiedByPmName: approve ? pmName : undefined,
      verifiedAt: approve ? new Date().toISOString() : undefined,
      pmNotes: approve ? undefined : pmNotes || 'Muster headcount discrepancy flagged by Contractor PM.',
      isPurged: approve ? true : false,
    };

    this.musterRecords.update((list) => {
      const copy = [...list];
      copy[existingIndex] = updated;
      return copy;
    });

    return updated;
  }

  reviewDailyReport(
    projectId: string,
    reportId: string,
    reviewerName: string,
    reviewNotes?: string,
  ): DailySiteReportRecord {
    const existingIndex = this.dailyReports().findIndex(
      (r) => r.projectId === projectId && r.id === reportId,
    );

    if (existingIndex < 0) {
      throw new Error(`Report ${reportId} not found in project ${projectId}.`);
    }

    const existing = this.dailyReports()[existingIndex];
    if (existing.pmReviewStatus === 'Published') {
      throw new Error('Report is already published to the Project Owner.');
    }
    if (existing.pmReviewStatus === 'Returned') {
      throw new Error('Cannot review a report returned for correction. Wait for supervisor resubmission.');
    }

    const now = new Date().toISOString();
    const historyEvent = {
      id: `hist-${Date.now()}`,
      reportId: existing.id,
      version: existing.version,
      action: 'InReview' as const,
      actorName: reviewerName,
      actorRole: 'Contractor PM',
      timestamp: now,
      notes: reviewNotes || 'Moved to In-Review by Contractor PM.',
      photoCount: existing.photos.length,
    };

    const updated: DailySiteReportRecord = {
      ...existing,
      pmReviewStatus: 'InReview',
      reviewedByName: reviewerName,
      reviewedAt: now,
      history: [...(existing.history || []), historyEvent],
    };

    this.dailyReports.update((list) => {
      const copy = [...list];
      copy[existingIndex] = updated;
      return copy;
    });

    return updated;
  }

  returnDailyReport(
    projectId: string,
    reportId: string,
    reviewerName: string,
    returnReason: string,
  ): DailySiteReportRecord {
    if (!returnReason || !returnReason.trim()) {
      throw new Error('Return reason is mandatory when returning report for correction.');
    }

    const existingIndex = this.dailyReports().findIndex(
      (r) => r.projectId === projectId && r.id === reportId,
    );

    if (existingIndex < 0) {
      throw new Error(`Report ${reportId} not found in project ${projectId}.`);
    }

    const existing = this.dailyReports()[existingIndex];
    if (existing.pmReviewStatus === 'Published') {
      throw new Error('Cannot return an already published report.');
    }

    const now = new Date().toISOString();
    const historyEvent = {
      id: `hist-${Date.now()}`,
      reportId: existing.id,
      version: existing.version,
      action: 'Returned' as const,
      actorName: reviewerName,
      actorRole: 'Contractor PM',
      timestamp: now,
      notes: returnReason.trim(),
      photoCount: existing.photos.length,
    };

    const updated: DailySiteReportRecord = {
      ...existing,
      pmReviewStatus: 'Returned',
      pmComment: returnReason.trim(),
      reviewedByName: reviewerName,
      reviewedAt: now,
      history: [...(existing.history || []), historyEvent],
    };

    this.dailyReports.update((list) => {
      const copy = [...list];
      copy[existingIndex] = updated;
      return copy;
    });

    return updated;
  }

  publishDailyReport(
    projectId: string,
    reportId: string,
    publisherName: string,
  ): DailySiteReportRecord {
    const existingIndex = this.dailyReports().findIndex(
      (r) => r.projectId === projectId && r.id === reportId,
    );

    if (existingIndex < 0) {
      throw new Error(`Report ${reportId} not found in project ${projectId}.`);
    }

    const existing = this.dailyReports()[existingIndex];
    if (existing.pmReviewStatus === 'Published') {
      throw new Error('Report has already been published to the Project Owner.');
    }
    if (existing.pmReviewStatus === 'Returned') {
      throw new Error('Cannot publish a returned report. A corrected revision must be submitted and reviewed first.');
    }
    if (existing.pmReviewStatus === 'Draft') {
      throw new Error('Cannot publish an unsubmitted draft.');
    }

    const now = new Date().toISOString();
    const historyEvent = {
      id: `hist-${Date.now()}`,
      reportId: existing.id,
      version: existing.version,
      action: 'Published' as const,
      actorName: publisherName,
      actorRole: 'Contractor PM',
      timestamp: now,
      notes: 'Explicitly verified and published to Project Owner by Contractor PM.',
      photoCount: existing.photos.length,
    };

    const updated: DailySiteReportRecord = {
      ...existing,
      pmReviewStatus: 'Published',
      publishedByName: publisherName,
      publishedAt: now,
      history: [...(existing.history || []), historyEvent],
    };

    this.dailyReports.update((list) => {
      const copy = [...list];
      copy[existingIndex] = updated;
      return copy;
    });

    return updated;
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

    const now = new Date().toISOString();

    if (existingIndex >= 0) {
      const existing = this.dailyReports()[existingIndex];
      const newVersion = existing.version + 1;
      const historyEvent = {
        id: `hist-${Date.now()}`,
        reportId: existing.id,
        version: newVersion,
        action: 'Resubmitted' as const,
        actorName: reportData.submittedByName,
        actorRole: 'Site Supervisor',
        timestamp: now,
        notes: 'Resubmitted with corrections.',
        photoCount: reportData.photos.length,
      };

      const updatedReport: DailySiteReportRecord = {
        ...existing,
        ...reportData,
        version: newVersion,
        pmReviewStatus: 'Submitted',
        submittedAt: now,
        history: [...(existing.history || []), historyEvent],
      };

      this.dailyReports.update((list) => {
        const copy = [...list];
        copy[existingIndex] = updatedReport;
        return copy;
      });

      this.clearReportDraft(projectId, reportData.reportDate);
      return updatedReport;
    }

    const newReportId = `rep-${Date.now()}`;
    const initialHistory = [
      {
        id: `hist-${Date.now()}`,
        reportId: newReportId,
        version: 1,
        action: 'Submitted' as const,
        actorName: reportData.submittedByName,
        actorRole: 'Site Supervisor',
        timestamp: now,
        notes: 'Initial daily report submission.',
        photoCount: reportData.photos.length,
      },
    ];

    const newReport: DailySiteReportRecord = {
      ...reportData,
      id: newReportId,
      version: 1,
      pmReviewStatus: 'Submitted',
      submittedAt: now,
      history: initialHistory,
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

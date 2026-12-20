import { HttpClient } from '@angular/common/http';
import { Injectable, inject, signal } from '@angular/core';
import { AuthContextService } from '../../../core/auth/auth-context.service';
import { UserRole } from '../../../core/auth/auth.models';
import {
  ProjectTask,
  TaskEvidenceDocument,
  TaskEvidenceHistoryEvent,
  TaskPmReviewStatus,
  TaskStatus,
} from '../../../shared/models/project.model';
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
  dailyRateLkr?: number;
  phone?: string;
}

export interface TaskCompletionInput {
  photos: string[];
  documents?: TaskEvidenceDocument[];
  notes?: string;
  supervisorName: string;
  userRole?: UserRole;
}

@Injectable({
  providedIn: 'root',
})
export class SupervisorOperationsService {
  private readonly http = inject(HttpClient, { optional: true });
  private readonly auth = inject(AuthContextService, { optional: true });
  private useFixturesOnly = false;

  readonly workers = signal<SiteWorker[]>([]);
  readonly attendance = signal<WorkerAttendanceRecord[]>([]);
  readonly musterRecords = signal<MorningMusterRecord[]>([]);
  readonly dailyReports = signal<DailySiteReportRecord[]>([]);
  readonly tasks = signal<ProjectTask[]>([]);
  readonly isLoading = signal<boolean>(false);
  readonly loadError = signal<string | null>(null);

  private canSyncWithServer(): boolean {
    return !this.useFixturesOnly && !!this.http && (this.auth?.isAuthenticated?.() ?? false);
  }

  loadProjectOperations(projectId: string): void {
    if (this.useFixturesOnly || !this.http || !projectId || !(this.auth?.isAuthenticated?.() ?? false)) return;
    this.isLoading.set(true);
    this.loadError.set(null);
    this.http
      .get<{
        workers: SiteWorker[];
        attendance: WorkerAttendanceRecord[];
        musterRecords?: MorningMusterRecord[];
        dailyReports: DailySiteReportRecord[];
        tasks: ProjectTask[];
      }>(`/v1/supervisor/projects/${encodeURIComponent(projectId)}/operations`, {
        withCredentials: true,
      })
      .subscribe({
        next: (res) => {
          const mergeByProject = <T extends { projectId: string }>(prev: T[], incoming: T[]): T[] => [
            ...prev.filter((item) => item.projectId !== projectId),
            ...incoming,
          ];
          if (res?.workers) this.workers.update((prev) => mergeByProject(prev, res.workers));
          if (res?.attendance) this.attendance.update((prev) => mergeByProject(prev, res.attendance));
          if (res?.musterRecords) this.musterRecords.update((prev) => mergeByProject(prev, res.musterRecords!));
          if (res?.dailyReports) this.dailyReports.update((prev) => mergeByProject(prev, res.dailyReports));
          if (res?.tasks) this.tasks.update((prev) => mergeByProject(prev, res.tasks));
          this.isLoading.set(false);
        },
        error: () => {
          this.isLoading.set(false);
          this.loadError.set('Unable to load site operations from server.');
        },
      });
  }

  hydrateForTesting(
    workers: SiteWorker[],
    attendance: WorkerAttendanceRecord[],
    musterRecords: MorningMusterRecord[],
    dailyReports: DailySiteReportRecord[],
    tasks: ProjectTask[],
  ): void {
    this.useFixturesOnly = true;
    this.workers.set([...workers]);
    this.attendance.set([...attendance]);
    this.musterRecords.set([...musterRecords]);
    this.dailyReports.set([...dailyReports]);
    this.tasks.set([...tasks]);
  }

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
      dailyRateLkr: input.dailyRateLkr,
      phone: input.phone?.trim() || undefined,
      createdAt: new Date().toISOString(),
    };

    this.workers.update((list) => [...list, newWorker]);
    if (this.canSyncWithServer()) {
      this.http!
        .post<SiteWorker>(
          `/v1/supervisor/projects/${encodeURIComponent(projectId)}/workers`,
          {
            fullName: newWorker.fullName,
            trade: newWorker.trade,
            dailyRateLkr: newWorker.dailyRateLkr,
            phone: newWorker.phone,
          },
          { withCredentials: true },
        )
        .subscribe({
          next: (saved) => {
            if (saved?.id) {
              this.workers.update((list) => list.map((w) => (w.id === newWorker.id ? saved : w)));
            }
          },
          error: () => {
            /* keep local worker record */
          },
        });
    }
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
    syncServer = true,
    options?: { milestoneId?: string; milestoneTitle?: string; taskId?: string; taskTitle?: string; overtimeHours?: number },
  ): WorkerAttendanceRecord {
    const hoursWorked = status === 'Present' ? 8 : status === 'HalfDay' ? 4 : 0;
    const overtimeHours = hoursWorked > 0 ? Math.max(0, Math.min(8, Number(options?.overtimeHours ?? 0) || 0)) : 0;
    const existingIndex = this.attendance().findIndex(
      (a) => a.projectId === projectId && a.date === date && a.workerId === workerId,
    );

    if (existingIndex >= 0) {
      const existing = this.attendance()[existingIndex];
      if (existing.isPayrollSettled) {
        throw new Error('This attendance shift has already been settled in payroll and cannot be modified.');
      }
      if (existing.status !== status && (!auditNote || !auditNote.trim())) {
        throw new Error('Audit note is required for attendance corrections.');
      }

      const updatedRecord: WorkerAttendanceRecord = {
        ...existing,
        status,
        hoursWorked,
        overtimeHours,
        milestoneId: options?.milestoneId ?? existing.milestoneId,
        milestoneTitle: options?.milestoneTitle ?? existing.milestoneTitle,
        taskId: options?.taskId !== undefined ? options.taskId : existing.taskId,
        taskTitle: options?.taskTitle !== undefined ? options.taskTitle : existing.taskTitle,
        recordedByName,
        recordedAt: new Date().toISOString(),
        auditNote: auditNote?.trim() || existing.auditNote,
      };

      const prevSnapshot = this.attendance();
      this.attendance.update((list) => {
        const copy = [...list];
        copy[existingIndex] = updatedRecord;
        return copy;
      });

      if (syncServer) {
        this.syncAttendanceRecord(
          projectId,
          updatedRecord.id,
          workerId,
          date,
          status,
          auditNote,
          options,
          prevSnapshot,
        );
      }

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
      overtimeHours,
      milestoneId: options?.milestoneId,
      milestoneTitle: options?.milestoneTitle,
      taskId: options?.taskId,
      taskTitle: options?.taskTitle,
      recordedByName,
      recordedAt: new Date().toISOString(),
      auditNote: auditNote?.trim() || undefined,
    };

    const prevSnapshot = this.attendance();
    this.attendance.update((list) => [...list, newRecord]);
    if (syncServer) {
      this.syncAttendanceRecord(
        projectId,
        newRecord.id,
        workerId,
        date,
        status,
        auditNote,
        options,
        prevSnapshot,
      );
    }
    return newRecord;
  }

  markAllPresent(
    projectId: string,
    date: string,
    recordedByName: string,
    auditNote?: string,
    options?: { milestoneId?: string; milestoneTitle?: string; taskId?: string; taskTitle?: string; overtimeHours?: number },
  ): void {
    const projectWorkers = this.getWorkers(projectId);
    const note = auditNote?.trim() || 'Mark all present by supervisor';
    const prevSnapshot = this.attendance();
    for (const worker of projectWorkers) {
      const existing = this.attendance().find(
        (a) => a.projectId === projectId && a.date === date && a.workerId === worker.id,
      );
      if (existing?.isPayrollSettled) continue;
      this.markAttendance(
        projectId,
        date,
        worker.id,
        worker.fullName,
        worker.trade,
        'Present',
        recordedByName,
        note,
        false,
        options,
      );
    }
    if (this.canSyncWithServer()) {
      this.lastError.set(null);
      this.http!
        .post<{ items?: WorkerAttendanceRecord[] }>(
          `/v1/supervisor/projects/${encodeURIComponent(projectId)}/attendance/mark-all`,
          {
            date,
            auditNote: note,
            milestoneId: options?.milestoneId,
            taskId: options?.taskId,
            overtimeHours: options?.overtimeHours ?? 0,
          },
          { withCredentials: true },
        )
        .subscribe({
          next: (res) => {
            if (Array.isArray(res?.items) && res.items.length > 0) {
              this.attendance.update((list) => [
                ...list.filter((a) => !(a.projectId === projectId && a.date === date)),
                ...res.items!,
              ]);
            } else {
              this.loadProjectOperations(projectId);
            }
          },
          error: (err) => {
            const msg = err?.error?.error || err?.message;
            if (msg) {
              this.lastError.set(msg);
              this.attendance.set(prevSnapshot);
            }
          },
        });
    }
  }

  private syncAttendanceRecord(
    projectId: string,
    localId: string,
    workerId: string,
    date: string,
    status: AttendanceStatus,
    auditNote?: string,
    options?: { milestoneId?: string; taskId?: string; overtimeHours?: number },
    prevSnapshot?: WorkerAttendanceRecord[],
  ): void {
    if (!this.canSyncWithServer()) return;
    this.lastError.set(null);
    this.http!
      .post<WorkerAttendanceRecord>(
        `/v1/supervisor/projects/${encodeURIComponent(projectId)}/attendance`,
        {
          workerId,
          date,
          status,
          auditNote: auditNote?.trim() || undefined,
          milestoneId: options?.milestoneId,
          taskId: options?.taskId,
          overtimeHours: options?.overtimeHours ?? 0,
        },
        { withCredentials: true },
      )
      .subscribe({
        next: (saved) => {
          if (saved?.id) {
            this.attendance.update((list) => list.map((a) => (a.id === localId ? saved : a)));
          }
        },
        error: (err) => {
          const msg = err?.error?.error || err?.message;
          if (msg && prevSnapshot) {
            this.lastError.set(msg);
            this.attendance.set(prevSnapshot);
          }
        },
      });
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

      this.syncMusterSubmit(projectId, updated.id, date, photoDataUrl, updated.photoFileName, notes ?? existing.notes);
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
    this.syncMusterSubmit(projectId, newMuster.id, date, photoDataUrl, newMuster.photoFileName, notes);
    return newMuster;
  }

  private syncMusterSubmit(
    projectId: string,
    localId: string,
    date: string,
    photoUrl: string,
    fileName?: string,
    notes?: string,
  ): void {
    if (!this.canSyncWithServer()) return;
    this.http!
      .post<MorningMusterRecord>(
        `/v1/supervisor/projects/${encodeURIComponent(projectId)}/attendance/muster-photo`,
        { date, photoUrl, fileName, notes },
        { withCredentials: true },
      )
      .subscribe({
        next: (saved) => {
          if (saved?.id) {
            this.musterRecords.update((list) => list.map((m) => (m.id === localId ? saved : m)));
          }
        },
        error: () => {
          /* keep local muster state */
        },
      });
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

    if (this.canSyncWithServer()) {
      this.http!
        .post<MorningMusterRecord>(
          `/v1/supervisor/projects/${encodeURIComponent(projectId)}/attendance/muster-photo/verify`,
          { date, approve, pmNotes },
          { withCredentials: true },
        )
        .subscribe({
          next: (saved) => {
            if (saved?.id) {
              this.musterRecords.update((list) => list.map((m) => (m.id === updated.id ? saved : m)));
            }
          },
          error: () => {
            /* keep local muster state */
          },
        });
    }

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

    const prevReports = this.dailyReports();
    this.dailyReports.update((list) => {
      const copy = [...list];
      copy[existingIndex] = updated;
      return copy;
    });

    this.syncDailyReportAction(projectId, reportId, 'pm-review', { notes: reviewNotes }, prevReports);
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

    const prevReports = this.dailyReports();
    this.dailyReports.update((list) => {
      const copy = [...list];
      copy[existingIndex] = updated;
      return copy;
    });

    this.syncDailyReportAction(projectId, reportId, 'pm-return', { reason: returnReason.trim() }, prevReports);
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

    const prevReports = this.dailyReports();
    this.dailyReports.update((list) => {
      const copy = [...list];
      copy[existingIndex] = updated;
      return copy;
    });

    this.syncDailyReportAction(projectId, reportId, 'pm-publish', {}, prevReports);
    return updated;
  }

  private extractHttpError(err: unknown, fallback: string): string {
    if (err && typeof err === 'object') {
      const e = err as { error?: { error?: string; detail?: string; message?: string }; message?: string };
      return e.error?.error || e.error?.detail || e.error?.message || e.message || fallback;
    }
    return fallback;
  }

  private syncDailyReportAction(
    projectId: string,
    reportId: string,
    action: 'pm-review' | 'pm-return' | 'pm-publish',
    body: Record<string, unknown>,
    rollbackReports?: DailySiteReportRecord[],
  ): void {
    if (!this.canSyncWithServer()) return;
    this.loadError.set(null);
    this.http!
      .post<DailySiteReportRecord>(
        `/v1/supervisor/projects/${encodeURIComponent(projectId)}/daily-reports/${encodeURIComponent(reportId)}/${action}`,
        body,
        { withCredentials: true },
      )
      .subscribe({
        next: (saved) => {
          if (saved?.id) {
            this.dailyReports.update((list) =>
              list.map((r) => (r.id === reportId ? { ...saved, history: saved.history?.length ? saved.history : r.history } : r)),
            );
          }
        },
        error: (err) => {
          if (rollbackReports) {
            this.dailyReports.set(rollbackReports);
          }
          this.loadError.set(this.extractHttpError(err, `Daily report action (${action}) failed on server.`));
        },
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

      const prevReports = this.dailyReports();
      this.dailyReports.update((list) => {
        const copy = [...list];
        copy[existingIndex] = updatedReport;
        return copy;
      });

      this.clearReportDraft(projectId, reportData.reportDate);
      this.syncDailyReportSubmission(projectId, updatedReport.id, reportData, prevReports);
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

    const prevReports = this.dailyReports();
    this.dailyReports.update((list) => [newReport, ...list]);
    this.clearReportDraft(projectId, reportData.reportDate);
    this.syncDailyReportSubmission(projectId, newReport.id, reportData, prevReports);
    return newReport;
  }

  private syncDailyReportSubmission(
    projectId: string,
    localId: string,
    reportData: Omit<DailySiteReportRecord, 'id' | 'version' | 'pmReviewStatus'>,
    rollbackReports?: DailySiteReportRecord[],
  ): void {
    if (!this.canSyncWithServer()) return;
    this.loadError.set(null);
    this.http!
      .post<DailySiteReportRecord>(
        `/v1/supervisor/projects/${encodeURIComponent(projectId)}/daily-reports/submit-log`,
        {
          reportDate: reportData.reportDate,
          weatherCondition: reportData.weather,
          summaryOfWork: reportData.workSummary,
          labourHeadcount: reportData.headcount,
          machineryOnSite: reportData.quantitiesCompleted || undefined,
          delaysOrStoppages: reportData.blockerNotes || undefined,
          safetyIncidents: reportData.safetyNotes || undefined,
          photos: reportData.photos,
          submittedByName: reportData.submittedByName,
        },
        { withCredentials: true },
      )
      .subscribe({
        next: (saved) => {
          if (saved?.id) {
            this.dailyReports.update((list) =>
              list.map((r) => (r.id === localId ? { ...saved, history: saved.history?.length ? saved.history : r.history } : r)),
            );
          }
        },
        error: (err) => {
          if (rollbackReports) {
            this.dailyReports.set(rollbackReports);
          }
          this.loadError.set(this.extractHttpError(err, 'Failed to submit daily report to server.'));
        },
      });
  }

  private loadDraftsFromStorage(): void {
    try {
      if (typeof localStorage === 'undefined' || typeof localStorage.getItem !== 'function') return;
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
      if (typeof localStorage === 'undefined' || typeof localStorage.setItem !== 'function') return;
      localStorage.setItem('bz_supervisor_daily_report_drafts', JSON.stringify(drafts));
    } catch {
      // Ignore storage quota or access issues
    }
  }

  // --- Task Management & Evidence Lifecycle (M5-08) ---

  getTasks(projectId?: string): ProjectTask[] {
    if (!projectId || projectId === 'ALL') {
      return this.tasks();
    }
    return this.tasks().filter((t) => t.projectId === projectId);
  }

  getTask(taskId: string): ProjectTask | undefined {
    return this.tasks().find((t) => t.id === taskId);
  }

  ensureTaskPresent(task: ProjectTask): void {
    if (!this.tasks().some((t) => t.id === task.id)) {
      this.tasks.update((list) => [...list, task]);
    }
  }

  acknowledgeTask(taskId: string, supervisorName: string): ProjectTask {
    const task = this.getTask(taskId);
    if (!task) {
      throw new Error(`Task with ID "${taskId}" not found.`);
    }

    const updated: ProjectTask = {
      ...task,
      status: 'InProgress',
      acknowledgedAt: new Date().toISOString(),
      assigneeName: supervisorName || task.assigneeName,
    };

    const prevTasks = this.tasks();
    this.tasks.update((list) => list.map((t) => (t.id === taskId ? updated : t)));
    this.syncTaskAction(task.projectId, taskId, 'acknowledge', {}, prevTasks);
    return updated;
  }

  flagBlocker(
    taskId: string,
    category: 'Material Delay' | 'Weather Interruption' | 'Drawing Clarification' | 'Labour Shortage' | 'Safety Concern',
    reason: string,
  ): ProjectTask {
    if (!reason || !reason.trim()) {
      throw new Error('Blocker description / impediment reason is mandatory.');
    }

    const task = this.getTask(taskId);
    if (!task) {
      throw new Error(`Task with ID "${taskId}" not found.`);
    }

    const updated: ProjectTask = {
      ...task,
      status: 'Blocked',
      blockerCategory: category,
      blockerReason: reason.trim(),
    };

    const prevTasks = this.tasks();
    this.tasks.update((list) => list.map((t) => (t.id === taskId ? updated : t)));
    this.syncTaskAction(task.projectId, taskId, 'blocker', { category, reason: reason.trim() }, prevTasks);
    return updated;
  }

  resolveBlocker(taskId: string): ProjectTask {
    const task = this.getTask(taskId);
    if (!task) {
      throw new Error(`Task with ID "${taskId}" not found.`);
    }

    const updated: ProjectTask = {
      ...task,
      status: 'InProgress',
      blockerCategory: undefined,
      blockerReason: undefined,
    };

    const prevTasks = this.tasks();
    this.tasks.update((list) => list.map((t) => (t.id === taskId ? updated : t)));
    this.syncTaskAction(task.projectId, taskId, 'resolve-blocker', {}, prevTasks);
    return updated;
  }

  submitTaskCompletion(taskId: string, input: TaskCompletionInput): ProjectTask {
    // 1. Role Authorization Check: Site Engineer write access is feature-gated
    if (input.userRole === UserRole.SiteEngineer) {
      throw new Error(
        'Task evidence submission is restricted to Site Supervisors. Site Engineer write access is feature-gated.',
      );
    }

    // 2. Validate task existence
    const task = this.getTask(taskId);
    if (!task) {
      throw new Error(`Task with ID "${taskId}" not found.`);
    }

    // 3. Validate task state (cannot complete already published or accepted tasks)
    if (
      task.status === 'Published' ||
      task.status === 'Accepted' ||
      task.pmReviewStatus === 'Published'
    ) {
      throw new Error('Cannot submit evidence for a task that has already been published or accepted.');
    }

    // 4. Validate evidence photos (1 to 4 photos required)
    if (!input.photos || input.photos.length === 0) {
      throw new Error('At least 1 verification photo is required to complete task.');
    }
    if (input.photos.length > 4) {
      throw new Error('Cannot upload more than 4 verification photos.');
    }
    if ((input.documents?.length ?? 0) > 4) {
      throw new Error('Cannot attach more than 4 supporting documents.');
    }

    const docs = [...(input.documents ?? [])];
    const now = new Date().toISOString();
    const isReworkResubmission = task.pmReviewStatus === 'Returned';
    const nextVersion = (task.version || 0) + 1;
    const action = isReworkResubmission ? 'Resubmitted' : 'Submitted';

    const historyEvent: TaskEvidenceHistoryEvent = {
      id: `ev-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      taskId,
      version: nextVersion,
      action,
      actorName: input.supervisorName,
      actorRole: 'Site Supervisor',
      timestamp: now,
      notes: input.notes?.trim() || undefined,
      photoUrls: [...input.photos],
      documents: docs.length > 0 ? docs : undefined,
    };

    const updated: ProjectTask = {
      ...task,
      status: 'ReportedComplete',
      reportedPercentage: 100,
      publishedToOwner: false, // PM PUBLISHED != REPORTED COMPLETE
      evidencePhotos: [...input.photos],
      photoUrls: [...input.photos],
      evidenceDocuments: docs,
      supervisorCompletionNotes: input.notes?.trim() || task.supervisorCompletionNotes,
      completedAt: now,
      completedByName: input.supervisorName,
      pmReviewStatus: 'AwaitingReview',
      pmReturnReason: undefined,
      version: nextVersion,
      evidenceHistory: [...(task.evidenceHistory || []), historyEvent],
    };

    const prevTasks = this.tasks();
    this.tasks.update((list) => list.map((t) => (t.id === taskId ? updated : t)));
    this.syncTaskAction(task.projectId, taskId, 'submit-completion', {
      photos: input.photos,
      documents: docs,
      notes: input.notes?.trim() || undefined,
    }, prevTasks);
    return updated;
  }

  returnTaskForCorrection(taskId: string, pmName: string, reason: string): ProjectTask {
    if (!reason || !reason.trim()) {
      throw new Error('Return for correction reason is mandatory.');
    }

    const task = this.getTask(taskId);
    if (!task) {
      throw new Error(`Task with ID "${taskId}" not found.`);
    }

    if (task.status === 'Published' || task.status === 'Accepted') {
      throw new Error('Cannot return a task that has already been published or accepted.');
    }

    const now = new Date().toISOString();
    const currentVersion = task.version || 1;

    const returnEvent: TaskEvidenceHistoryEvent = {
      id: `ev-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      taskId,
      version: currentVersion,
      action: 'Returned',
      actorName: pmName,
      actorRole: 'Contractor PM',
      timestamp: now,
      notes: reason.trim(),
      photoUrls: task.evidencePhotos || [],
    };

    const updated: ProjectTask = {
      ...task,
      status: 'InProgress',
      pmReviewStatus: 'Returned',
      pmReturnReason: reason.trim(),
      pmReturnedAt: now,
      evidenceHistory: [...(task.evidenceHistory || []), returnEvent],
    };

    const prevTasks = this.tasks();
    this.tasks.update((list) => list.map((t) => (t.id === taskId ? updated : t)));
    this.syncTaskAction(task.projectId, taskId, 'pm-return', { reason: reason.trim() }, prevTasks);
    return updated;
  }

  publishTaskToOwner(taskId: string, pmName: string): ProjectTask {
    const task = this.getTask(taskId);
    if (!task) {
      throw new Error(`Task with ID "${taskId}" not found.`);
    }

    if (task.pmReviewStatus === 'Returned') {
      throw new Error('Cannot publish a task returned for correction until revised evidence is submitted.');
    }

    if (task.status === 'Blocked') {
      throw new Error('Cannot publish a blocked task.');
    }

    const now = new Date().toISOString();
    const currentVersion = task.version || 1;

    const publishEvent: TaskEvidenceHistoryEvent = {
      id: `ev-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      taskId,
      version: currentVersion,
      action: 'Published',
      actorName: pmName,
      actorRole: 'Contractor PM',
      timestamp: now,
      notes: 'Approved and published to Client Owner mobile application.',
      photoUrls: task.evidencePhotos || [],
    };

    const updated: ProjectTask = {
      ...task,
      status: 'Published',
      publishedPercentage: task.reportedPercentage || 100,
      publishedToOwner: true,
      pmReviewStatus: 'Published',
      pmPublishedAt: now,
      evidenceHistory: [...(task.evidenceHistory || []), publishEvent],
    };

    const prevTasks = this.tasks();
    this.tasks.update((list) => list.map((t) => (t.id === taskId ? updated : t)));
    this.syncTaskAction(task.projectId, taskId, 'pm-publish', {}, prevTasks);
    return updated;
  }

  private syncTaskAction(
    projectId: string,
    taskId: string,
    action: 'acknowledge' | 'blocker' | 'resolve-blocker' | 'submit-completion' | 'pm-return' | 'pm-publish',
    body: Record<string, unknown>,
    rollbackTasks?: ProjectTask[],
  ): void {
    if (!this.canSyncWithServer() || !projectId) return;
    this.loadError.set(null);
    this.http!
      .post<ProjectTask>(
        `/v1/supervisor/projects/${encodeURIComponent(projectId)}/tasks/${encodeURIComponent(taskId)}/${action}`,
        body,
        { withCredentials: true },
      )
      .subscribe({
        next: (saved) => {
          if (saved?.id) {
            this.tasks.update((list) => list.map((t) => (t.id === taskId ? saved : t)));
          }
        },
        error: (err) => {
          if (rollbackTasks) {
            this.tasks.set(rollbackTasks);
          }
          this.loadError.set(this.extractHttpError(err, `Task action (${action}) failed on server.`));
        },
      });
  }
}

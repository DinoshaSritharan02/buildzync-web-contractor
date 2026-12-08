import { CommonModule } from '@angular/common';
import { Component, computed, inject, input, OnInit, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { AuthContextService } from '../../../../core/auth/auth-context.service';
import { UserRole } from '../../../../core/auth/auth.models';
import { formatDateShort, formatLkr } from '../../../../core/formatters';
import { I18nService } from '../../../../core/i18n/i18n.service';
import { TranslatePipe } from '../../../../core/i18n/translate.pipe';
import { BzIconComponent } from '../../../../shared/components/bz-icon/bz-icon';
import { StateFeedbackComponent } from '../../../../shared/components/state-feedback/state-feedback';
import { StatusBadgeComponent } from '../../../../shared/components/status-badge/status-badge';
import {
  AttendanceStatus,
  AttendanceTaskGroup,
  buildAttendanceTaskGroups,
  computeWorkerShiftWageLkr,
  MorningMusterRecord,
  SiteWorker,
  WorkerAttendanceRecord,
} from '../../../supervisor/models/attendance.model';
import {
  DailyReportHistoryEvent,
  DailySiteReportRecord,
  ReportReviewStatus,
} from '../../../supervisor/models/daily-report.model';
import { SupervisorOperationsService } from '../../../supervisor/services/supervisor-operations.service';
import { ProjectTask } from '../../../../shared/models/project.model';
import { ContractorProjectsService } from '../../../../shared/services/contractor-projects.service';

export type ReportFilterTab = 'ALL' | 'Submitted' | 'InReview' | 'Returned' | 'Published';

@Component({
  selector: 'app-site-ops-workforce-tab',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    BzIconComponent,
    StatusBadgeComponent,
    StateFeedbackComponent,
    TranslatePipe,
  ],
  templateUrl: './site-ops-workforce-tab.html',
  styleUrls: ['./site-ops-workforce-tab.scss'],
})
export class SiteOpsWorkforceTabComponent implements OnInit {
  public readonly projectId = input.required<string>();

  public readonly authService = inject(AuthContextService);
  public readonly opsService = inject(SupervisorOperationsService);
  private readonly projectsService = inject(ContractorProjectsService);
  readonly i18n = inject(I18nService);

  // Date and Filter State
  public readonly selectedDate = signal<string>(new Date().toISOString().split('T')[0]);
  public readonly statusFilter = signal<ReportFilterTab>('ALL');

  // Modal and Action State
  public readonly returnModalOpen = signal<boolean>(false);
  public readonly publishModalOpen = signal<boolean>(false);
  public readonly activeReportForAction = signal<DailySiteReportRecord | null>(null);
  public readonly returnReasonText = signal<string>('');
  public readonly returnReasonError = signal<string | null>(null);
  public readonly actionInProgress = signal<boolean>(false);

  public readonly actionMessage = signal<string | null>(null);
  public readonly actionError = signal<string | null>(null);

  // Lightbox State
  public readonly lightboxImg = signal<string | null>(null);
  public readonly lightboxCaption = signal<string>('');

  // Expandable History and Flagging State
  public readonly expandedHistoryReportIds = signal<Set<string>>(new Set<string>());
  public readonly showFlagInput = signal<boolean>(false);
  public readonly flagReasonText = signal<string>('');

  // Worker Registration Drawer & Roster Search
  public readonly showAddWorkerDrawer = signal<boolean>(false);
  public readonly rosterSearchQuery = signal<string>('');
  public readonly newWorkerName = signal<string>('');
  public readonly newWorkerTrade = signal<string>('Mason & Bricklayer');
  public readonly newWorkerRate = signal<number>(4800);
  public readonly newWorkerPhone = signal<string>('');

  // Task & Stage Allocation & Overtime for Attendance
  public readonly selectedStageId = signal<string>('auto');
  public readonly selectedTaskId = signal<string>('');
  public readonly overtimeHoursByWorker = signal<Record<string, number>>({});

  // Attendance Audit Note Controls (matching CON-SCR-019 prototype)
  public readonly expandedCorrections = signal<Record<string, boolean>>({});
  public readonly correctionReasons = signal<Record<string, string>>({});

  // Role Computeds
  public readonly isPm = computed(() => this.authService.isPM());
  public readonly isSupervisor = computed(() => this.authService.isSupervisor());
  public readonly currentUser = computed(() => this.authService.currentUser());
  public readonly hasAccess = computed(() => this.authService.hasProjectAccess(this.projectId()));

  // Data Computeds
  public readonly workers = computed<SiteWorker[]>(() => {
    return this.opsService.getWorkers(this.projectId());
  });

  public readonly filteredRosterWorkers = computed<SiteWorker[]>(() => {
    const q = this.rosterSearchQuery().trim().toLowerCase();
    const list = this.workers();
    if (!q) return list;
    return list.filter(
      (w) =>
        w.fullName.toLowerCase().includes(q) ||
        w.trade.toLowerCase().includes(q) ||
        (w.phone || '').toLowerCase().includes(q),
    );
  });

  public readonly projectMilestones = computed(() => {
    return this.projectsService.getMilestonesForProject(this.projectId());
  });

  public readonly projectTasks = computed<ProjectTask[]>(() => {
    const fromProjects = this.projectsService.getTasksForProject(this.projectId());
    if (fromProjects.length > 0) return fromProjects;
    return this.opsService.tasks().filter((t) => t.projectId === this.projectId());
  });

  public readonly selectedTask = computed<ProjectTask | null>(() => {
    const tid = this.selectedTaskId();
    if (!tid) return null;
    return this.projectTasks().find((t) => t.id === tid) ?? null;
  });

  public readonly attendanceRecords = computed<WorkerAttendanceRecord[]>(() => {
    return this.opsService.getAttendance(this.projectId(), this.selectedDate());
  });

  public readonly attendanceTaskGroups = computed<AttendanceTaskGroup[]>(() => {
    return buildAttendanceTaskGroups(
      this.attendanceRecords(),
      this.projectTasks(),
      this.workers(),
      this.isPm(),
      this.i18n.t('siteOps.generalTaskGroupTitle'),
    );
  });

  public readonly unmarkedWorkers = computed<SiteWorker[]>(() => {
    const markedWorkerIds = new Set(this.attendanceRecords().map((r) => r.workerId));
    return this.workers().filter((w) => !markedWorkerIds.has(w.id));
  });

  public readonly dayMuster = computed<MorningMusterRecord | undefined>(() => {
    return this.opsService.getMuster(this.projectId(), this.selectedDate());
  });

  public readonly isDayLocked = computed<boolean>(() => {
    return this.dayMuster()?.status === 'VerifiedLocked';
  });

  public readonly todayIso = new Date().toISOString().split('T')[0];

  public readonly isSelectedToday = computed<boolean>(() => {
    return this.selectedDate() === this.todayIso;
  });

  public readonly formattedSelectedDate = computed<string>(() => {
    const raw = this.selectedDate();
    if (!raw) return '';
    const parsed = new Date(`${raw}T12:00:00Z`);
    if (Number.isNaN(parsed.getTime())) return raw;
    return parsed.toLocaleDateString('en-LK', {
      timeZone: 'UTC',
      weekday: 'short',
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    });
  });

  public readonly completedTasksWithPhotos = computed<ProjectTask[]>(() => {
    const date = this.selectedDate();
    const tasks = this.projectsService.getTasksForProject(this.projectId());
    const completed = tasks.filter(
      (t) =>
        t.status === 'ReportedComplete' ||
        t.status === 'Completed' ||
        t.status === 'Published' ||
        t.status === 'Accepted' ||
        (t.evidencePhotos?.length ?? 0) > 0 ||
        (t.photoUrls?.length ?? 0) > 0,
    );
    const matchingDate = completed.filter(
      (t) => t.completedAt?.startsWith(date) || t.pmPublishedAt?.startsWith(date),
    );
    return matchingDate.length > 0 ? matchingDate : completed;
  });

  public readonly hasDateSpecificCompletedTasks = computed<boolean>(() => {
    const date = this.selectedDate();
    return this.projectsService
      .getTasksForProject(this.projectId())
      .some((t) => t.completedAt?.startsWith(date) || t.pmPublishedAt?.startsWith(date));
  });

  public readonly isOnline = computed<boolean>(() => {
    return this.opsService.isOnline();
  });

  public readonly allReports = computed<DailySiteReportRecord[]>(() => {
    return this.opsService.getDailyReports(this.projectId());
  });

  public readonly filteredReports = computed<DailySiteReportRecord[]>(() => {
    const filter = this.statusFilter();
    const reports = this.allReports();
    if (filter === 'ALL') return reports;
    return reports.filter((r) => r.pmReviewStatus === filter);
  });

  // KPI Metrics Computeds
  public readonly awaitingReviewCount = computed(() => {
    return this.allReports().filter((r) => r.pmReviewStatus === 'Submitted').length;
  });

  public readonly inReviewCount = computed(() => {
    return this.allReports().filter((r) => r.pmReviewStatus === 'InReview').length;
  });

  public readonly returnedCount = computed(() => {
    return this.allReports().filter((r) => r.pmReviewStatus === 'Returned').length;
  });

  public readonly publishedCount = computed(() => {
    return this.allReports().filter((r) => r.pmReviewStatus === 'Published').length;
  });

  public readonly presentWorkersCount = computed(() => {
    return this.attendanceRecords().filter((a) => a.status === 'Present').length;
  });

  public readonly halfDayCount = computed(() => {
    return this.attendanceRecords().filter((a) => a.status === 'HalfDay').length;
  });

  public readonly absentCount = computed(() => {
    return this.attendanceRecords().filter((a) => a.status === 'Absent').length;
  });

  public readonly totalManHours = computed(() => {
    return this.attendanceRecords().reduce((acc, a) => acc + (a.hoursWorked || 0), 0);
  });

  public readonly estDayWagesLkr = computed(() => {
    // Commercial wages strictly computed for PM only
    if (!this.isPm()) return 0;
    const workerMap = new Map(this.workers().map((w) => [w.id, w.dailyRateLkr || 4800]));
    let total = 0;
    for (const record of this.attendanceRecords()) {
      const rate = workerMap.get(record.workerId) || 4800;
      total += this.computeWorkerShiftWage(rate, record.status, record.overtimeHours || 0);
    }
    return total;
  });

  ngOnInit(): void {
    this.opsService.loadProjectOperations(this.projectId());
    if (
      this.projectsService.getMilestonesForProject(this.projectId()).length === 0 &&
      this.projectsService.getTasksForProject(this.projectId()).length === 0
    ) {
      this.projectsService.loadProjectWorkspace(this.projectId()).subscribe();
    }
    // If today has no reports, default selected date to the latest report's date if available
    const latest = this.allReports()[0];
    if (latest && !this.allReports().some((r) => r.reportDate === this.selectedDate())) {
      this.selectedDate.set(latest.reportDate);
    }
  }

  changeDate(deltaDays: number): void {
    const parts = this.selectedDate().split('-').map(Number);
    if (parts.length !== 3 || parts.some(Number.isNaN)) return;
    const [y, m, d] = parts;
    const shifted = new Date(Date.UTC(y, m - 1, d + deltaDays));
    if (Number.isNaN(shifted.getTime())) return;
    this.selectedDate.set(shifted.toISOString().split('T')[0]);
    this.actionMessage.set(null);
    this.actionError.set(null);
  }

  setToday(): void {
    this.selectedDate.set(this.todayIso);
    this.actionMessage.set(null);
    this.actionError.set(null);
  }

  // Attendance Helpers
  recordFor(workerId: string): WorkerAttendanceRecord | undefined {
    return this.attendanceRecords().find((a) => a.workerId === workerId);
  }

  workerEarnedWageLkr(worker: SiteWorker): number {
    if (!this.isPm()) return 0;
    const rec = this.recordFor(worker.id);
    if (!rec) return 0;
    return this.computeWorkerShiftWage(worker.dailyRateLkr || 4800, rec.status, rec.overtimeHours || 0);
  }

  private computeWorkerShiftWage(rate: number, status: AttendanceStatus, overtimeHours: number): number {
    return computeWorkerShiftWageLkr(rate, status, overtimeHours);
  }

  workerOvertimeHours(workerId: string): number {
    return this.overtimeHoursByWorker()[workerId] ?? this.recordFor(workerId)?.overtimeHours ?? 0;
  }

  setWorkerOvertime(workerId: string, hours: number): void {
    const clamped = Math.max(0, Math.min(8, Number(hours) || 0));
    this.overtimeHoursByWorker.update((curr) => ({ ...curr, [workerId]: clamped }));
  }

  private resolveAttendanceTarget(workerId?: string): {
    milestoneId?: string;
    milestoneTitle?: string;
    taskId?: string;
    taskTitle?: string;
    overtimeHours: number;
  } {
    const msList = this.projectMilestones();
    const task = this.selectedTask();
    const chosenId = this.selectedStageId();
    const fallback = msList.find((m) => m.status === 'InProgress') ?? msList[0];
    const resolved =
      (task ? msList.find((m) => m.id === task.milestoneId) : undefined) ??
      (chosenId && chosenId !== 'auto' ? msList.find((m) => m.id === chosenId) : undefined) ??
      fallback;
    return {
      milestoneId: resolved?.id ?? task?.milestoneId,
      milestoneTitle: resolved?.title,
      taskId: task?.id,
      taskTitle: task?.title,
      overtimeHours: workerId ? (this.overtimeHoursByWorker()[workerId] ?? 0) : 0,
    };
  }

  workerById(workerId: string): SiteWorker | undefined {
    return this.workers().find((w) => w.id === workerId);
  }

  workerEarnedWageById(workerId: string): number {
    const worker = this.workerById(workerId);
    return worker ? this.workerEarnedWageLkr(worker) : 0;
  }

  toggleCorrection(workerId: string): void {
    this.expandedCorrections.update((curr) => ({
      ...curr,
      [workerId]: !curr[workerId],
    }));
  }

  setCorrectionReason(workerId: string, reason: string): void {
    this.correctionReasons.update((curr) => ({
      ...curr,
      [workerId]: reason,
    }));
  }

  taskPhotos(task: ProjectTask): string[] {
    const primary = task.evidencePhotos?.filter(Boolean) ?? [];
    if (primary.length > 0) return primary;
    return task.photoUrls?.filter(Boolean) ?? [];
  }

  milestoneTitleFor(milestoneId: string): string {
    return (
      this.projectsService
        .getMilestonesForProject(this.projectId())
        .find((m) => m.id === milestoneId)?.title || ''
    );
  }

  markAttendance(workerId: string, status: AttendanceStatus): void {
    if (this.isDayLocked()) {
      this.actionError.set(this.i18n.t('siteOps.attendanceLockedErr'));
      return;
    }

    const worker = this.workers().find((w) => w.id === workerId);
    if (!worker) return;

    const note =
      this.correctionReasons()[workerId]?.trim() || 'Attendance marked by Contractor PM';
    const pmName = this.currentUser()?.fullName || 'Ruwan Jayasinghe (Contractor PM)';
    try {
      this.opsService.markAttendance(
        this.projectId(),
        this.selectedDate(),
        worker.id,
        worker.fullName,
        worker.trade,
        status,
        pmName,
        note,
        true,
        this.resolveAttendanceTarget(worker.id),
      );
      if (this.correctionReasons()[workerId]?.trim()) {
        const nextReasons = { ...this.correctionReasons() };
        delete nextReasons[workerId];
        this.correctionReasons.set(nextReasons);
        this.expandedCorrections.update((curr) => ({ ...curr, [workerId]: false }));
      }
    } catch (err: any) {
      this.actionError.set(err.message || this.i18n.t('siteOps.errUpdateAttendance'));
    }
  }

  markAllRemainingPresent(): void {
    if (this.isDayLocked()) {
      this.actionError.set(this.i18n.t('siteOps.attendanceLockedErr'));
      return;
    }

    const pmName = this.currentUser()?.fullName || 'Ruwan Jayasinghe (Contractor PM)';
    try {
      this.opsService.markAllPresent(
        this.projectId(),
        this.selectedDate(),
        pmName,
        'Full shift marked present by Contractor PM',
        this.resolveAttendanceTarget(),
      );
      this.actionMessage.set(
        this.i18n.t('siteOps.msgMarkedAllPresent', {
          count: this.workers().length,
          date: this.selectedDate(),
        }),
      );
    } catch (err: any) {
      this.actionError.set(err.message || this.i18n.t('siteOps.errMarkPresent'));
    }
  }

  // Muster Roll Verification
  verifyMuster(approve: boolean): void {
    this.actionError.set(null);
    this.actionMessage.set(null);

    const pmName = this.currentUser()?.fullName || 'Ruwan Jayasinghe (Contractor PM)';
    const reason = this.flagReasonText().trim();

    if (!approve && !reason) {
      this.actionError.set(this.i18n.t('siteOps.errFlagReasonRequired'));
      return;
    }

    try {
      this.opsService.verifyOrFlagMuster(
        this.projectId(),
        this.selectedDate(),
        approve,
        pmName,
        approve ? undefined : reason,
      );

      if (approve) {
        this.actionMessage.set(this.i18n.t('siteOps.msgMusterVerified'));
      } else {
        this.actionMessage.set(this.i18n.t('siteOps.msgMusterFlagged'));
        this.showFlagInput.set(false);
        this.flagReasonText.set('');
      }
    } catch (err: any) {
      this.actionError.set(err.message || this.i18n.t('siteOps.errMusterVerify'));
    }
  }

  // --- PM Daily Report Review Actions (M5-07) ---

  startReview(report: DailySiteReportRecord): void {
    this.actionError.set(null);
    this.actionMessage.set(null);

    if (!this.isPm()) {
      this.actionError.set(this.i18n.t('siteOps.errOnlyPmReview'));
      return;
    }

    const pmName = this.currentUser()?.fullName || 'Ruwan Jayasinghe (Contractor PM)';
    try {
      this.opsService.reviewDailyReport(
        this.projectId(),
        report.id,
        pmName,
        'PM commenced review of site physical progress and quantities.',
      );
      this.actionMessage.set(
        this.i18n.t('siteOps.msgReportInReview', { date: report.reportDate }),
      );
    } catch (err: any) {
      this.actionError.set(err.message || this.i18n.t('siteOps.errStartReview'));
    }
  }

  openReturnModal(report: DailySiteReportRecord): void {
    if (!this.isPm()) return;
    this.activeReportForAction.set(report);
    this.returnReasonText.set('');
    this.returnReasonError.set(null);
    this.returnModalOpen.set(true);
  }

  closeReturnModal(): void {
    this.returnModalOpen.set(false);
    this.activeReportForAction.set(null);
    this.returnReasonText.set('');
    this.returnReasonError.set(null);
  }

  submitReturnForCorrection(): void {
    const report = this.activeReportForAction();
    if (!report) return;

    const reason = this.returnReasonText().trim();
    if (!reason) {
      this.returnReasonError.set(this.i18n.t('siteOps.errReturnReasonMandatory'));
      return;
    }

    const pmName = this.currentUser()?.fullName || 'Ruwan Jayasinghe (Contractor PM)';
    this.actionInProgress.set(true);

    try {
      this.opsService.returnDailyReport(this.projectId(), report.id, pmName, reason);
      this.closeReturnModal();
      this.actionMessage.set(
        this.i18n.t('siteOps.msgReportReturned', { date: report.reportDate }),
      );
    } catch (err: any) {
      this.returnReasonError.set(err.message || this.i18n.t('siteOps.errReturnReport'));
    } finally {
      this.actionInProgress.set(false);
    }
  }

  openPublishModal(report: DailySiteReportRecord): void {
    if (!this.isPm()) return;
    this.activeReportForAction.set(report);
    this.publishModalOpen.set(true);
  }

  closePublishModal(): void {
    this.publishModalOpen.set(false);
    this.activeReportForAction.set(null);
  }

  confirmPublishToOwner(): void {
    const report = this.activeReportForAction();
    if (!report) return;

    if (!this.isPm()) {
      this.actionError.set(this.i18n.t('siteOps.errOnlyPmPublish'));
      return;
    }

    const pmName = this.currentUser()?.fullName || 'Ruwan Jayasinghe (Contractor PM)';
    this.actionInProgress.set(true);

    try {
      this.opsService.publishDailyReport(this.projectId(), report.id, pmName);
      this.closePublishModal();
      this.actionMessage.set(
        this.i18n.t('siteOps.msgReportPublished', {
          date: report.reportDate,
          ver: report.version,
        }),
      );
    } catch (err: any) {
      this.actionError.set(err.message || this.i18n.t('siteOps.errPublishReport'));
    } finally {
      this.actionInProgress.set(false);
    }
  }

  // Version History Accordion
  toggleHistory(reportId: string): void {
    this.expandedHistoryReportIds.update((set) => {
      const copy = new Set(set);
      if (copy.has(reportId)) {
        copy.delete(reportId);
      } else {
        copy.add(reportId);
      }
      return copy;
    });
  }

  isHistoryExpanded(reportId: string): boolean {
    return this.expandedHistoryReportIds().has(reportId);
  }

  // Photo Lightbox
  openLightbox(photoUrl: string, caption: string): void {
    this.lightboxImg.set(photoUrl);
    this.lightboxCaption.set(caption);
  }

  closeLightbox(): void {
    this.lightboxImg.set(null);
    this.lightboxCaption.set('');
  }

  // Labourer Registration
  addLabourer(): void {
    const name = this.newWorkerName().trim();
    if (!name) return;

    try {
      this.opsService.registerWorker(this.projectId(), {
        fullName: name,
        trade: this.newWorkerTrade(),
        dailyRateLkr: this.isPm() ? Math.max(0, Number(this.newWorkerRate()) || 4500) : undefined,
        phone: this.newWorkerPhone().trim() || undefined,
      });

      this.newWorkerName.set('');
      this.newWorkerPhone.set('');
      this.showAddWorkerDrawer.set(false);
      this.actionMessage.set(this.i18n.t('siteOps.msgLabourerRegistered', { name }));
    } catch (err: any) {
      this.actionError.set(err.message || this.i18n.t('siteOps.errRegisterLabourer'));
    }
  }

  formatMoney(centsOrRupees: number): string {
    return formatLkr(centsOrRupees);
  }
}

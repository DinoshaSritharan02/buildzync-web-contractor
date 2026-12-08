import { CommonModule } from '@angular/common';
import { Component, computed, inject, input, OnInit, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute } from '@angular/router';
import { AuthContextService } from '../../../../core/auth/auth-context.service';
import { I18nService } from '../../../../core/i18n/i18n.service';
import { TranslatePipe } from '../../../../core/i18n/translate.pipe';
import { BzIconComponent } from '../../../../shared/components/bz-icon/bz-icon';
import { ImageUploadDropzoneComponent } from '../../../../shared/components/image-upload-dropzone/image-upload-dropzone';
import { StateFeedbackComponent } from '../../../../shared/components/state-feedback/state-feedback';
import { StatusBadgeComponent } from '../../../../shared/components/status-badge/status-badge';
import { ContractorProjectsService } from '../../../../shared/services/contractor-projects.service';
import { Project, ProjectTask } from '../../../../shared/models/project.model';
import {
  AttendanceStatus,
  AttendanceTaskGroup,
  buildAttendanceTaskGroups,
  WorkerAttendanceRecord,
} from '../../models/attendance.model';
import { SupervisorOperationsService } from '../../services/supervisor-operations.service';

export const COMMON_CONSTRUCTION_TRADES = [
  'Mason & Bricklayer',
  'Bar Bender & Steel Fixer',
  'Carpenter & Formwork',
  'Electrician & Conduit',
  'Plumber & Pipe Fitter',
  'Painter & Finisher',
  'Tile Layer',
  'Plant / Machine Operator',
  'General Helper',
];

@Component({
  selector: 'app-supervisor-attendance',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    BzIconComponent,
    StatusBadgeComponent,
    StateFeedbackComponent,
    ImageUploadDropzoneComponent,
    TranslatePipe,
  ],
  templateUrl: './supervisor-attendance.html',
  styleUrls: ['./supervisor-attendance.scss'],
})
export class SupervisorAttendanceComponent implements OnInit {
  public readonly authService = inject(AuthContextService);
  public readonly opsService = inject(SupervisorOperationsService);
  private readonly projectsService = inject(ContractorProjectsService);
  private readonly route = inject(ActivatedRoute);
  private readonly i18n = inject(I18nService);

  public readonly lockedProjectId = input<string | null>(null);
  public readonly lockedTaskId = input<string | null>(null);
  public readonly hideMilestoneDetails = input<boolean>(false);

  public readonly selectedProjId = signal<string>('');
  public readonly selectedDate = signal<string>(new Date().toISOString().split('T')[0]);
  public readonly selectedStage = signal<string>('auto');
  public readonly selectedTaskId = signal<string>('');
  public readonly effectiveTaskId = computed<string>(() => this.lockedTaskId() || this.selectedTaskId() || '');
  public readonly hideMilestones = computed<boolean>(() => this.hideMilestoneDetails() || !!this.lockedTaskId());
  public readonly overtimeHoursByWorker = signal<Record<string, number>>({});

  public readonly musterPhotoUrl = signal<string>('');
  public readonly musterNotes = signal<string>('');
  public readonly correctionReasons = signal<Record<string, string>>({});

  // Worker Registration Drawer State (Zero Login, Zero Wage)
  public readonly isDrawerOpen = signal<boolean>(false);
  public readonly newWorkerName = signal<string>('');
  public readonly newWorkerTrade = signal<string>(COMMON_CONSTRUCTION_TRADES[0]);
  public readonly newWorkerPhone = signal<string>('');
  public readonly registrationError = signal<string | null>(null);
  public readonly registrationSuccess = signal<string | null>(null);

  // Status / Error Banners
  public readonly actionMessage = signal<string | null>(null);
  public readonly actionError = signal<string | null>(null);

  public readonly availableTrades = COMMON_CONSTRUCTION_TRADES;

  public readonly assignedProjects = computed<Project[]>(() => {
    return this.projectsService.projects().filter((p) => this.authService.hasProjectAccess(p.id));
  });

  public readonly effectiveProjId = computed<string>(() => {
    const locked = this.lockedProjectId();
    if (locked) return locked;
    const selected = this.selectedProjId();
    if (selected) return selected;
    return this.assignedProjects()[0]?.id || 'proj-active-001';
  });

  public readonly currentProject = computed<Project | null>(() => {
    return (
      this.assignedProjects().find((p) => p.id === this.effectiveProjId()) ||
      this.projectsService.projects().find((p) => p.id === this.effectiveProjId()) ||
      null
    );
  });

  public readonly workers = computed(() => {
    return this.opsService.getWorkers(this.effectiveProjId());
  });

  public readonly attendanceRecords = computed(() => {
    return this.opsService.getAttendance(this.effectiveProjId(), this.selectedDate());
  });

  public readonly dayMuster = computed(() => {
    return this.opsService.getMuster(this.effectiveProjId(), this.selectedDate());
  });

  public readonly isDayLocked = computed(() => {
    return this.dayMuster()?.status === 'VerifiedLocked';
  });

  public readonly projectMilestones = computed(() => {
    return this.projectsService.getMilestonesForProject(this.effectiveProjId());
  });

  public readonly allProjectTasks = computed<ProjectTask[]>(() => {
    const fromProjects = this.projectsService.getTasksForProject(this.effectiveProjId());
    if (fromProjects.length > 0) return fromProjects;
    return this.opsService.tasks().filter((t) => t.projectId === this.effectiveProjId());
  });

  public readonly stageTasks = computed(() => {
    const allTasks = this.allProjectTasks();
    const stageId = this.selectedStage();
    if (!stageId || stageId === 'auto') return allTasks;
    return allTasks.filter((t) => t.milestoneId === stageId);
  });

  public readonly selectedTask = computed<ProjectTask | null>(() => {
    const tid = this.effectiveTaskId();
    if (!tid) return null;
    return this.allProjectTasks().find((t) => t.id === tid) ?? null;
  });

  public readonly attendanceTaskGroups = computed<AttendanceTaskGroup[]>(() => {
    const lockedTid = this.lockedTaskId();
    const scopedRecords = lockedTid
      ? this.attendanceRecords().filter((r) => r.taskId === lockedTid)
      : this.attendanceRecords();
    return buildAttendanceTaskGroups(
      scopedRecords,
      this.allProjectTasks(),
      this.workers(),
      false,
      this.i18n.t('supAtt.taskOptionalAll'),
    );
  });

  public readonly isOnline = computed(() => {
    return this.opsService.isOnline();
  });

  public readonly totalPresentCount = computed(() => {
    return this.attendanceRecords().filter((r) => r.status === 'Present').length;
  });

  public readonly totalHalfDayCount = computed(() => {
    return this.attendanceRecords().filter((r) => r.status === 'HalfDay').length;
  });

  public readonly totalAbsentCount = computed(() => {
    return this.attendanceRecords().filter((r) => r.status === 'Absent').length;
  });

  ngOnInit(): void {
    const siteParam = this.route.snapshot.queryParamMap.get('site');
    if (siteParam) {
      this.selectedProjId.set(siteParam);
    } else if (this.assignedProjects().length > 0) {
      this.selectedProjId.set(this.assignedProjects()[0].id);
    }

    const initialProj = this.lockedProjectId() || this.selectedProjId();
    if (initialProj) {
      this.opsService.loadProjectOperations(initialProj);
      if (this.projectsService.getMilestonesForProject(initialProj).length === 0) {
        this.projectsService.loadProjectWorkspace(initialProj).subscribe();
      }
    }

    this.projectsService.loadProjects().subscribe((list) => {
      const accessible = list.filter((p) => this.authService.hasProjectAccess(p.id));
      const pid = this.lockedProjectId() || this.selectedProjId() || accessible[0]?.id;
      if (pid && !this.selectedProjId()) {
        this.selectedProjId.set(pid);
      }
      if (pid) {
        this.opsService.loadProjectOperations(pid);
        if (this.projectsService.getMilestonesForProject(pid).length === 0) {
          this.projectsService.loadProjectWorkspace(pid).subscribe();
        }
      }
    });

    const muster = this.dayMuster();
    if (muster?.photoUrl) {
      this.musterPhotoUrl.set(muster.photoUrl);
    }
  }

  onProjectChange(projectId: string): void {
    this.selectedProjId.set(projectId);
    if (projectId) {
      this.opsService.loadProjectOperations(projectId);
      if (this.projectsService.getMilestonesForProject(projectId).length === 0) {
        this.projectsService.loadProjectWorkspace(projectId).subscribe();
      }
    }
    this.actionMessage.set(null);
    this.actionError.set(null);
    this.syncMusterState();
  }

  onDateChange(date: string): void {
    this.selectedDate.set(date);
    this.actionMessage.set(null);
    this.actionError.set(null);
    this.syncMusterState();
  }

  private syncMusterState(): void {
    const muster = this.dayMuster();
    this.musterPhotoUrl.set(muster?.photoUrl || '');
    this.musterNotes.set(muster?.notes || '');
  }

  recordFor(workerId: string): WorkerAttendanceRecord | undefined {
    return this.attendanceRecords().find((r) => r.workerId === workerId);
  }

  mark(workerId: string, status: AttendanceStatus): void {
    this.actionError.set(null);
    this.actionMessage.set(null);

    if (this.isDayLocked()) {
      this.actionError.set(this.i18n.t('supAtt.errLocked'));
      return;
    }

    const worker = this.workers().find((w) => w.id === workerId);
    if (!worker) return;

    const existing = this.recordFor(workerId);
    const reason = this.correctionReasons()[workerId]?.trim();

    if (existing && existing.status !== status && !reason) {
      this.actionError.set(
        this.i18n.t('supAtt.errCorrectionReason', {
          name: worker.fullName,
          from: existing.status,
          to: status,
        }),
      );
      return;
    }

    try {
      const supervisorName =
        this.authService.currentUser()?.fullName || 'Sunil Perera (Site Supervisor)';
      const target = this.resolveAttendanceTarget(workerId);
      this.opsService.markAttendance(
        this.effectiveProjId(),
        this.selectedDate(),
        workerId,
        worker.fullName,
        worker.trade,
        status,
        supervisorName,
        reason,
        true,
        target,
      );

      // Clear the reason after applying
      if (reason) {
        const copy = { ...this.correctionReasons() };
        delete copy[workerId];
        this.correctionReasons.set(copy);
      }

      this.actionMessage.set(
        this.i18n.t('supAtt.msgUpdated', { name: worker.fullName, status }),
      );
    } catch (err: any) {
      this.actionError.set(err.message || this.i18n.t('supAtt.errUpdateFailed'));
    }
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
    const taskId = this.effectiveTaskId() || undefined;
    const task = taskId ? this.allProjectTasks().find((t) => t.id === taskId) : undefined;
    const selectedMsId = this.selectedStage();
    const fallbackMs =
      msList.find((m) => m.status === 'InProgress') ?? msList[0];
    const resolvedMs =
      (task ? msList.find((m) => m.id === task.milestoneId) : undefined) ??
      (selectedMsId && selectedMsId !== 'auto' ? msList.find((m) => m.id === selectedMsId) : undefined) ??
      fallbackMs;
    const ot = workerId ? (this.overtimeHoursByWorker()[workerId] ?? 0) : 0;
    return {
      milestoneId: resolvedMs?.id ?? task?.milestoneId,
      milestoneTitle: resolvedMs?.title,
      taskId: task?.id,
      taskTitle: task?.title,
      overtimeHours: ot,
    };
  }

  markAllPresent(): void {
    this.actionError.set(null);
    this.actionMessage.set(null);

    if (this.isDayLocked()) {
      this.actionError.set(this.i18n.t('supAtt.errLockedAll'));
      return;
    }

    try {
      const supervisorName =
        this.authService.currentUser()?.fullName || 'Sunil Perera (Site Supervisor)';
      this.opsService.markAllPresent(
        this.effectiveProjId(),
        this.selectedDate(),
        supervisorName,
        this.i18n.t('supAtt.defaultAllPresentNote'),
        this.resolveAttendanceTarget(),
      );
      this.actionMessage.set(
        this.i18n.t('supAtt.msgAllPresent', {
          count: this.workers().length,
          date: this.selectedDate(),
        }),
      );
    } catch (err: any) {
      this.actionError.set(err.message || this.i18n.t('supAtt.errAllPresentFailed'));
    }
  }

  onMusterPhotoChange(urls: string[]): void {
    this.musterPhotoUrl.set(urls[0] || '');
  }

  submitMuster(): void {
    this.actionError.set(null);
    this.actionMessage.set(null);

    if (!this.musterPhotoUrl()) {
      this.actionError.set(this.i18n.t('supAtt.errNoMusterPhoto'));
      return;
    }

    if (this.isDayLocked()) {
      this.actionError.set(this.i18n.t('supAtt.errMusterLocked'));
      return;
    }

    try {
      this.opsService.submitMusterPhoto(
        this.effectiveProjId(),
        this.selectedDate(),
        this.musterPhotoUrl(),
        'morning-muster.jpg',
        this.musterNotes() || this.i18n.t('supAtt.defaultMusterNote'),
      );
      this.actionMessage.set(this.i18n.t('supAtt.msgMusterSuccess'));
    } catch (err: any) {
      this.actionError.set(err.message || this.i18n.t('supAtt.errMusterFailed'));
    }
  }

  setCorrectionReason(workerId: string, reason: string): void {
    this.correctionReasons.update((curr) => ({
      ...curr,
      [workerId]: reason,
    }));
  }

  // --- Worker Registration Drawer (Zero Login, Zero Wage) ---

  openWorkerDrawer(): void {
    this.registrationError.set(null);
    this.registrationSuccess.set(null);
    this.newWorkerName.set('');
    this.newWorkerTrade.set(COMMON_CONSTRUCTION_TRADES[0]);
    this.newWorkerPhone.set('');
    this.isDrawerOpen.set(true);
  }

  closeWorkerDrawer(): void {
    this.isDrawerOpen.set(false);
  }

  saveWorker(): void {
    this.registrationError.set(null);
    this.registrationSuccess.set(null);

    const name = this.newWorkerName().trim();
    const trade = this.newWorkerTrade().trim();
    const phone = this.newWorkerPhone().trim();

    if (!name) {
      this.registrationError.set(this.i18n.t('supAtt.errWorkerNameRequired'));
      return;
    }

    try {
      const created = this.opsService.registerWorker(this.effectiveProjId(), {
        fullName: name,
        trade,
        phone: phone || undefined,
      });

      this.registrationSuccess.set(
        this.i18n.t('supAtt.msgWorkerCreated', { name: created.fullName }),
      );
      this.newWorkerName.set('');
      this.newWorkerPhone.set('');

      setTimeout(() => {
        this.closeWorkerDrawer();
      }, 1000);
    } catch (err: any) {
      this.registrationError.set(err.message || this.i18n.t('supAtt.errWorkerFailed'));
    }
  }
}

import { CommonModule } from '@angular/common';
import { Component, computed, inject, OnDestroy, OnInit, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { AuthContextService } from '../../../../core/auth/auth-context.service';
import { LiveSyncService } from '../../../../core/services/live-sync.service';
import { formatDateShort } from '../../../../core/formatters';
import { I18nService } from '../../../../core/i18n/i18n.service';
import { TranslatePipe } from '../../../../core/i18n/translate.pipe';
import { BzIconComponent } from '../../../../shared/components/bz-icon/bz-icon';
import { StateFeedbackComponent } from '../../../../shared/components/state-feedback/state-feedback';
import { StatusBadgeComponent } from '../../../../shared/components/status-badge/status-badge';
import { ContractorProjectsService } from '../../../../shared/services/contractor-projects.service';
import { Project, ProjectTask, TaskEvidenceDocument } from '../../../../shared/models/project.model';
import { FileStorageService } from '../../../../shared/services/file-storage.service';
import { TaskEvidenceModalComponent } from '../../components/task-evidence-modal/task-evidence-modal';
import { SupervisorAttendanceComponent } from '../supervisor-attendance/supervisor-attendance';
import { SupervisorGateReceiptsComponent } from '../supervisor-gate-receipts/supervisor-gate-receipts';
import { SupervisorDrawingsComponent } from '../supervisor-drawings/supervisor-drawings';
import { SupervisorOperationsService } from '../../services/supervisor-operations.service';
import { CommunicationService } from '../../../../shared/services/communication.service';
import { DocumentService } from '../../../../shared/services/document.service';
import { ProcurementService } from '../../../../shared/services/procurement.service';

export type SupervisorWorkspaceTab =
  | 'tasks'
  | 'attendance'
  | 'reports'
  | 'receipts'
  | 'drawings'
  | 'chat';

export interface SiteAttendanceRecord {
  id: string;
  trade: string;
  headcount: number;
  shift: string;
  supervisorInCharge: string;
  status: 'Checked-In' | 'Late' | 'Standby';
}

export interface GateMaterialReceipt {
  id: string;
  docketNumber: string;
  supplier: string;
  material: string;
  quantity: string;
  vehicleNumber: string;
  timeReceived: string;
  inspectedBy: string;
}

export interface ApprovedDrawing {
  id: string;
  drawingNumber: string;
  title: string;
  discipline: 'Structural' | 'Architectural' | 'MEP';
  revision: string;
  status: 'APPROVED FOR CONSTRUCTION';
  dateIssued: string;
}

export interface SiteDirectiveMessage {
  id: string;
  sender: string;
  role: string;
  time: string;
  message: string;
}

@Component({
  selector: 'app-supervisor-project-workspace',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    RouterLink,
    BzIconComponent,
    StatusBadgeComponent,
    SupervisorAttendanceComponent,
    SupervisorGateReceiptsComponent,
    SupervisorDrawingsComponent,
    TaskEvidenceModalComponent,
    StateFeedbackComponent,
    TranslatePipe,
  ],
  templateUrl: './supervisor-project-workspace.html',
  styleUrls: ['./supervisor-project-workspace.scss'],
})
export class SupervisorProjectWorkspaceComponent implements OnInit, OnDestroy {
  public readonly auth = inject(AuthContextService);
  public readonly opsService = inject(SupervisorOperationsService);
  public readonly commsService = inject(CommunicationService);
  private readonly docService = inject(DocumentService);
  private readonly procurementService = inject(ProcurementService);
  public readonly i18n = inject(I18nService);
  private readonly projectsService = inject(ContractorProjectsService);
  public readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly fileStorage = inject(FileStorageService, { optional: true });
  private liveSyncTimer: ReturnType<typeof setInterval> | null = null;
  private stopLiveSync: (() => void) | null = null;
  private readonly liveSync = inject(LiveSyncService);

  public readonly projectId = signal<string>('proj-active-001');
  public readonly selectedTaskId = signal<string | null>(null);
  public readonly activeTab = signal<SupervisorWorkspaceTab>('tasks');
  public readonly activeTaskSubTab = signal<'attendance' | 'receipts'>('attendance');
  public readonly showDirectivesDrawer = signal<boolean>(false);
  public readonly project = signal<Project | null>(null);
  public readonly tasks = computed(() => this.opsService.tasks());
  public readonly selectedTask = computed<ProjectTask | null>(() => {
    const tid = this.selectedTaskId();
    if (!tid) return null;
    return this.projectTasks().find((t) => t.id === tid) ?? null;
  });
  public readonly activeExecutionTask = computed<ProjectTask | null>(() => {
    return this.selectedTask() ?? this.projectTasks()[0] ?? null;
  });
  public readonly isExecutionSplitView = computed(() => {
    const tab = this.activeTab();
    return tab === 'tasks' || tab === 'attendance' || tab === 'receipts';
  });

  // Field Blocker Dialog State
  public readonly blockerModalOpen = signal<boolean>(false);
  public readonly activeBlockerTaskId = signal<string | null>(null);
  public readonly selectedBlockerCategory = signal<
    'Material Delay' | 'Weather Interruption' | 'Drawing Clarification' | 'Labour Shortage' | 'Safety Concern'
  >('Material Delay');
  public readonly blockerReasonText = signal<string>('');

  // Evidence & Completion Modal State (M5-08)
  public readonly evidenceModalOpen = signal<boolean>(false);
  public readonly activeEvidenceTask = signal<ProjectTask | null>(null);
  public readonly feedbackMessage = signal<string | null>(null);

  // Photo Lightbox State
  public readonly lightboxUrl = signal<string | null>(null);
  public readonly lightboxCaption = signal<string>('');

  // Site operational state (live signals from /v1/supervisor/projects/{id}/operations and shared stores)
  public readonly attendanceRecords = computed<SiteAttendanceRecord[]>(() => {
    const pid = this.projectId();
    const grouped = new Map<string, { headcount: number; supervisor: string; statuses: Set<string> }>();
    for (const rec of this.opsService.attendance()) {
      if (rec.projectId !== pid || rec.status === 'Absent') continue;
      const cur = grouped.get(rec.trade) ?? {
        headcount: 0,
        supervisor: rec.recordedByName || 'Site Supervisor',
        statuses: new Set<string>(),
      };
      cur.headcount += 1;
      cur.statuses.add(rec.status);
      grouped.set(rec.trade, cur);
    }
    return Array.from(grouped.entries()).map(([trade, info], idx) => ({
      id: `att-${idx}`,
      trade,
      headcount: info.headcount,
      shift: 'Day Shift',
      supervisorInCharge: info.supervisor,
      status: info.statuses.has('HalfDay') && !info.statuses.has('Present') ? 'Late' : 'Checked-In',
    }));
  });

  public readonly materialReceipts = computed<GateMaterialReceipt[]>(() => {
    const pid = this.projectId();
    return this.procurementService
      .materialReceipts()
      .filter((r) => r.projectId === pid)
      .map((r) => ({
        id: r.id,
        docketNumber: r.deliveryNoteNo || r.poNumber,
        supplier: r.poNumber,
        material: r.materialName,
        quantity: `${r.acceptedQty} accepted${r.rejectedQty > 0 ? ` / ${r.rejectedQty} rejected` : ''}`,
        vehicleNumber: r.poNumber,
        timeReceived: r.receivedDate,
        inspectedBy: r.attestedByName,
      }));
  });

  public readonly approvedDrawings = computed<ApprovedDrawing[]>(() => {
    const pid = this.projectId();
    const out: ApprovedDrawing[] = [];
    for (const doc of this.docService.documents()) {
      if (doc.projectId !== pid) continue;
      if (doc.category !== 'Structural' && doc.category !== 'Architectural' && doc.category !== 'MEP') continue;
      const verified = [...doc.revisions].reverse().find((rv) => rv.isTechnicallyVerified && !rv.isWithdrawn);
      if (!verified) continue;
      out.push({
        id: doc.id,
        drawingNumber: verified.fileName,
        title: doc.title,
        discipline: doc.category,
        revision: verified.revision,
        status: 'APPROVED FOR CONSTRUCTION',
        dateIssued: verified.publishedAt || verified.uploadedAt,
      });
    }
    return out;
  });

  public readonly directives = computed<SiteDirectiveMessage[]>(() => {
    const pid = this.projectId();
    return this.commsService
      .getProjectMessages(pid, 'InternalTeam')
      .map((m) => ({
        id: m.id,
        sender: m.senderName,
        role: m.senderRole,
        time: formatDateShort(m.timestamp),
        message: m.text,
      }));
  });

  public readonly newDirectiveText = signal<string>('');
  private chatPollTimer: ReturnType<typeof setInterval> | null = null;

  // Authorization and Project Scope Check
  public readonly isSupervisor = computed(() => this.auth.isSupervisor());
  public readonly hasAccess = computed(() => {
    const pid = this.projectId();
    return this.auth.hasProjectAccess(pid);
  });
  public readonly isLoading = computed(
    () => this.projectsService.isLoading() || this.opsService.isLoading(),
  );
  public readonly loadError = computed(
    () => this.projectsService.error() || this.opsService.loadError(),
  );

  public readonly projectTasks = computed<ProjectTask[]>(() => {
    const pid = this.projectId();
    return this.tasks().filter((t) => t.projectId === pid);
  });

  public readonly openTasksCount = computed(() => {
    return this.projectTasks().filter((t) => t.status !== 'Completed' && t.status !== 'Accepted').length;
  });

  public readonly blockedTasksCount = computed(() => {
    return this.projectTasks().filter((t) => t.status === 'Blocked').length;
  });

  public readonly totalAttendanceHeadcount = computed(() => {
    return this.attendanceRecords().reduce((sum, r) => sum + r.headcount, 0);
  });

  ngOnInit(): void {
    const idParam = this.route.snapshot.paramMap.get('projectId');
    if (idParam) {
      this.projectId.set(idParam);
      this.retryLoad();
    }

    const taskParam = this.route.snapshot.queryParamMap.get('taskId');
    if (taskParam) {
      this.selectedTaskId.set(taskParam);
    }

    const tabParam = this.route.snapshot.queryParamMap.get('tab') as SupervisorWorkspaceTab;
    if (tabParam && this.isValidTab(tabParam)) {
      const normalizedTab: SupervisorWorkspaceTab = tabParam === 'reports' ? 'chat' : tabParam;
      if (normalizedTab === 'chat') {
        this.activeTab.set('tasks');
        this.showDirectivesDrawer.set(true);
      } else {
        this.activeTab.set(normalizedTab);
        if (normalizedTab === 'attendance' || normalizedTab === 'receipts') {
          this.activeTaskSubTab.set(normalizedTab);
        }
      }
    } else if (taskParam) {
      this.activeTab.set('tasks');
      this.activeTaskSubTab.set('attendance');
    }

    // State-managed SSE live sync so Supervisor sees PM task updates, POs, drawings & directives immediately
    this.stopLiveSync = this.liveSync.watch(
      () => {
        if (!(this.auth.isAuthenticated?.() ?? false)) return;
        this.retryLoad();
      },
      20000,
      undefined,
      ['workspace', 'notifications'],
    );
  }

  ngOnDestroy(): void {
    if (this.stopLiveSync) {
      this.stopLiveSync();
      this.stopLiveSync = null;
    }
    if (this.liveSyncTimer !== null) {
      clearInterval(this.liveSyncTimer);
      this.liveSyncTimer = null;
    }
    this.stopChatPollTimer();
  }

  private startChatPollTimer(): void {
    this.stopChatPollTimer();
    const pid = this.projectId();
    if (!pid) return;
    this.commsService.loadProjectChat(pid);
    this.chatPollTimer = setInterval(() => {
      if (typeof document !== 'undefined' && document.hidden) return;
      if (!(this.auth.isAuthenticated?.() ?? false)) return;
      this.commsService.loadProjectChat(pid);
    }, 5000);
  }

  private stopChatPollTimer(): void {
    if (this.chatPollTimer !== null) {
      clearInterval(this.chatPollTimer);
      this.chatPollTimer = null;
    }
  }

  public retryLoad(): void {
    const idParam = this.projectId();
    if (!idParam) return;
    const found = this.projectsService.getProjectById(idParam);
    if (found) this.project.set(found);
    this.projectsService.loadProjectWorkspace(idParam).subscribe((res) => {
      if (res?.project) this.project.set(res.project);
    });
    this.opsService.loadProjectOperations(idParam);
    this.commsService.loadProjectChat(idParam);
    this.docService.loadProjectDocuments(idParam);
    this.procurementService.loadProjectProcurement(idParam);
  }

  public selectTask(taskId: string): void {
    this.selectedTaskId.set(taskId);
    if (!this.isExecutionSplitView()) {
      this.activeTab.set(this.activeTaskSubTab());
    }
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { taskId, tab: this.activeTaskSubTab() },
      queryParamsHandling: 'merge',
    });
  }

  public setTaskSubTab(subTab: 'attendance' | 'receipts'): void {
    this.activeTaskSubTab.set(subTab);
    this.activeTab.set(subTab);
    const activeId = this.activeExecutionTask()?.id || this.selectedTaskId();
    if (activeId && !this.selectedTaskId()) {
      this.selectedTaskId.set(activeId);
    }
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { taskId: activeId || null, tab: subTab },
      queryParamsHandling: 'merge',
    });
  }

  public openTaskWorkspace(taskId: string, tab: SupervisorWorkspaceTab = 'attendance'): void {
    this.selectedTaskId.set(taskId);
    const resolvedSubTab = tab === 'receipts' ? 'receipts' : 'attendance';
    this.activeTaskSubTab.set(resolvedSubTab);
    this.activeTab.set(tab === 'reports' ? 'chat' : tab);
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { taskId, tab: tab === 'reports' ? 'chat' : resolvedSubTab },
      queryParamsHandling: 'merge',
    });
  }

  public exitTaskWorkspace(): void {
    this.selectedTaskId.set(null);
    this.activeTab.set('tasks');
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { taskId: null, tab: 'tasks' },
      queryParamsHandling: 'merge',
    });
  }

  public openDirectivesDrawer(): void {
    this.showDirectivesDrawer.set(true);
    this.startChatPollTimer();
  }

  public closeDirectivesDrawer(): void {
    this.showDirectivesDrawer.set(false);
    this.stopChatPollTimer();
  }

  public setTab(tab: SupervisorWorkspaceTab): void {
    const resolvedTab: SupervisorWorkspaceTab = tab === 'reports' ? 'chat' : tab;
    if (resolvedTab === 'chat') {
      this.openDirectivesDrawer();
      return;
    }
    if (resolvedTab === 'attendance' || resolvedTab === 'receipts') {
      this.activeTaskSubTab.set(resolvedTab);
      const targetTaskId = this.activeExecutionTask()?.id ?? null;
      if (targetTaskId && !this.selectedTaskId()) {
        this.selectedTaskId.set(targetTaskId);
      }
    }
    this.activeTab.set(resolvedTab);
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { taskId: this.selectedTaskId() || null, tab: resolvedTab },
      queryParamsHandling: 'merge',
    });
  }

  public isValidTab(tab: string): tab is SupervisorWorkspaceTab {
    return ['tasks', 'attendance', 'reports', 'receipts', 'drawings', 'chat'].includes(tab);
  }

  private showFeedback(message: string): void {
    this.feedbackMessage.set(message);
    setTimeout(() => {
      if (this.feedbackMessage() === message) {
        this.feedbackMessage.set(null);
      }
    }, 5000);
  }

  public taskPhotos(task: ProjectTask): string[] {
    return task.evidencePhotos?.length ? task.evidencePhotos : (task.photoUrls ?? []);
  }

  public taskDocuments(task: ProjectTask): TaskEvidenceDocument[] {
    return task.evidenceDocuments ?? [];
  }

  public async openEvidenceDocument(doc: TaskEvidenceDocument): Promise<void> {
    if (doc.fileAssetId && this.fileStorage?.canUploadOverHttp()) {
      try {
        const res = await this.fileStorage.getDownloadUrl(doc.fileAssetId, true);
        if (res.downloadUrl) {
          window.open(res.downloadUrl, '_blank', 'noopener');
          return;
        }
      } catch (err: any) {
        this.showFeedback(err?.message || 'Unable to open supporting document.');
        return;
      }
    }
    if (doc.url) {
      window.open(doc.url, '_blank', 'noopener');
    }
  }

  public isReworkState(task: ProjectTask): boolean {
    return (
      task.pmReviewStatus === 'Returned' ||
      task.status === 'FlaggedIssue' ||
      task.status === 'Flagged' ||
      task.status === 'ReinspectionRequired'
    );
  }

  public needsAcknowledgement(task: ProjectTask): boolean {
    return task.status === 'NotStarted' || task.status === 'Pending';
  }

  public canSubmitOrResubmitEvidence(task: ProjectTask): boolean {
    return task.status === 'InProgress' || this.isReworkState(task);
  }

  public canViewSubmittedEvidence(task: ProjectTask): boolean {
    return (
      task.pmReviewStatus === 'AwaitingReview' ||
      task.pmReviewStatus === 'Published' ||
      task.status === 'Completed' ||
      task.status === 'ReportedComplete' ||
      task.status === 'Published' ||
      task.status === 'Accepted'
    );
  }

  public acknowledgeTask(taskId: string): void {
    const user = this.auth.currentUser();
    try {
      const updated = this.opsService.acknowledgeTask(
        taskId,
        user?.fullName || this.i18n.t('supWs.defaultSupervisorName'),
      );
      this.showFeedback(`Instruction acknowledged for "${updated.title}". Task is now In Progress.`);
    } catch (err: any) {
      this.showFeedback(err?.message || 'Unable to acknowledge task.');
    }
  }

  public openBlockerModal(taskId: string): void {
    this.activeBlockerTaskId.set(taskId);
    this.blockerReasonText.set('');
    this.selectedBlockerCategory.set('Material Delay');
    this.blockerModalOpen.set(true);
  }

  public closeBlockerModal(): void {
    this.blockerModalOpen.set(false);
    this.activeBlockerTaskId.set(null);
  }

  public submitBlocker(): void {
    const taskId = this.activeBlockerTaskId();
    const reason = this.blockerReasonText().trim();
    if (!taskId || !reason) {
      return;
    }

    try {
      const updated = this.opsService.flagBlocker(taskId, this.selectedBlockerCategory(), reason);
      this.closeBlockerModal();
      this.showFeedback(`Field blocker escalated for "${updated.title}".`);
    } catch (err: any) {
      this.closeBlockerModal();
      this.showFeedback(err?.message || 'Unable to escalate blocker.');
    }
  }

  public resolveBlocker(taskId: string): void {
    try {
      const updated = this.opsService.resolveBlocker(taskId);
      this.showFeedback(`Blocker resolved. "${updated.title}" resumed to In Progress.`);
    } catch (err: any) {
      this.showFeedback(err?.message || 'Unable to resolve blocker.');
    }
  }

  public completeTask(taskId: string): void {
    const t = this.projectTasks().find((item) => item.id === taskId);
    if (t) {
      this.openEvidenceModal(t);
    }
  }

  public openEvidenceModal(task: ProjectTask): void {
    this.activeEvidenceTask.set(task);
    this.evidenceModalOpen.set(true);
  }

  public closeEvidenceModal(): void {
    this.evidenceModalOpen.set(false);
    this.activeEvidenceTask.set(null);
  }

  public onEvidenceSubmitted(updatedTask: ProjectTask): void {
    this.closeEvidenceModal();
    this.showFeedback(
      this.i18n.t('supWs.evidenceSubmittedFeedback', { title: updatedTask.title }),
    );
  }

  public openLightbox(url: string, caption?: string): void {
    this.lightboxUrl.set(url);
    this.lightboxCaption.set(caption || this.i18n.t('supWs.defaultLightboxCaption'));
  }

  public closeLightbox(): void {
    this.lightboxUrl.set(null);
    this.lightboxCaption.set('');
  }

  public postDirectiveMessage(): void {
    const msg = this.newDirectiveText().trim();
    if (!msg) return;

    this.commsService.sendMessage({
      projectId: this.projectId(),
      channel: 'InternalTeam',
      text: msg,
    });
    this.newDirectiveText.set('');
  }

  public formatDate(iso: string): string {
    return formatDateShort(iso);
  }
}

import { CommonModule } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { Component, computed, inject, OnDestroy, OnInit, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { AuthContextService } from '../../../../core/auth/auth-context.service';
import { formatDateShort } from '../../../../core/formatters';
import { I18nService } from '../../../../core/i18n/i18n.service';
import { TranslatePipe } from '../../../../core/i18n/translate.pipe';
import { BzIconComponent } from '../../../../shared/components/bz-icon/bz-icon';
import { StateFeedbackComponent } from '../../../../shared/components/state-feedback/state-feedback';
import { StatusBadgeComponent } from '../../../../shared/components/status-badge/status-badge';
import { ContractorProjectsService } from '../../../../shared/services/contractor-projects.service';
import { Project, ProjectTask } from '../../../../shared/models/project.model';
import { TrilingualVoiceLang } from '../../models/daily-report.model';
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
  private readonly http = inject(HttpClient, { optional: true });
  private liveSyncTimer: ReturnType<typeof setInterval> | null = null;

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
  public readonly voiceLanguages: TrilingualVoiceLang[] = ['தமிழ்', 'සිංහල', 'EN'];
  public readonly voiceLang = signal<TrilingualVoiceLang>('தமிழ்');
  public readonly voiceSpokenText = signal<string>('');
  public readonly isRecordingVoice = signal<boolean>(false);
  public readonly isTranscribingVoice = signal<boolean>(false);
  public readonly lastParsedVoice = signal<{
    workSummary: string;
    crewSummary: string;
    materialsMentioned: string;
  } | null>(null);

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

    // Live-sync field workspace so Supervisor sees PM task updates, POs, drawings & directives in real time
    this.liveSyncTimer = setInterval(() => {
      if (typeof document !== 'undefined' && document.hidden) return;
      if (!(this.auth.isAuthenticated?.() ?? false)) return;
      this.retryLoad();
    }, 15000);
  }

  ngOnDestroy(): void {
    if (this.liveSyncTimer !== null) {
      clearInterval(this.liveSyncTimer);
      this.liveSyncTimer = null;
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
  }

  public closeDirectivesDrawer(): void {
    this.showDirectivesDrawer.set(false);
  }

  public setTab(tab: SupervisorWorkspaceTab): void {
    const resolvedTab: SupervisorWorkspaceTab = tab === 'reports' ? 'chat' : tab;
    if (resolvedTab === 'chat') {
      this.showDirectivesDrawer.set(true);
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

  public voicePlaceholder(): string {
    const lang = this.voiceLang();
    if (lang === 'தமிழ்') {
      return 'தமிழ் voice note: இன்றைய வேலை நிலவரம் (8 தச்சர், 6 மேசன், தூண் கான்கிரீட் நிறைவு)...';
    }
    if (lang === 'සිංහල') {
      return 'සිංහල voice note: අද දවසේ වැඩ (වඩු කාර්මිකයන් 8ක්, මේසන්වරු 6ක්, කොලම් කොන්ක්‍රීට්)...';
    }
    return 'EN voice note: Speak or type site update for Contractor PM...';
  }

  public toggleVoiceRecording(): void {
    const next = !this.isRecordingVoice();
    this.isRecordingVoice.set(next);

    if (!next) {
      if (!this.voiceSpokenText().trim()) {
        const lang = this.voiceLang();
        if (lang === 'தமிழ்') {
          this.voiceSpokenText.set(
            'இன்று காலை 8:00 மணிக்கு கிரவுண்ட் ஃப்ளோர் தூண்கள் C1 முதல் C8 வரை கான்கிரீட் போடப்பட்டது. 14 பேர் வேலை செய்தனர். மழை இல்லை.',
          );
        } else if (lang === 'සිංහල') {
          this.voiceSpokenText.set(
            'අද උදෑසන 8:00 ට බිම් මහලේ කොලම් C1 සිට C8 දක්වා කොන්ක්‍රීට් දැමීම අවසන් විය. කම්කරුවන් 14ක් වැඩ කළා. වර්ෂාව නැත.',
          );
        } else {
          this.voiceSpokenText.set(
            'Poured ground floor columns C1 to C8 with ready-mix concrete batch 4. 14 workers on site. Clear weather, no delays.',
          );
        }
      }
      this.applyTrilingualVoiceToChat();
    }
  }

  public applyTrilingualVoiceToChat(): void {
    const text = this.voiceSpokenText().trim();
    if (!text) return;

    const crewCount = this.totalAttendanceHeadcount() || this.opsService.getWorkers(this.projectId()).length;
    const crewSummary = `${crewCount} Workers on site`;
    const materialsMentioned = 'Ready-Mix Concrete Grade 30, T16 Rebar, Formwork Plywood';
    this.lastParsedVoice.set({ workSummary: text, crewSummary, materialsMentioned });
    this.newDirectiveText.set(text);

    const pid = this.projectId();
    if (this.http && pid && (this.auth.isAuthenticated?.() ?? false)) {
      this.isTranscribingVoice.set(true);
      this.http
        .post<{
          draft?: {
            workCompletedSummary?: string;
            quantitiesCompleted?: string;
            weatherCondition?: string;
            labourHeadcount?: number;
            materialsUsed?: string;
          };
        }>(
          `/v1/supervisor/projects/${encodeURIComponent(pid)}/ai/daily-log-transcribe`,
          {
            voiceTranscript: text,
            inputLocale: this.voiceLang(),
            consentRecorded: true,
          },
          { withCredentials: true },
        )
        .subscribe({
          next: (res) => {
            this.isTranscribingVoice.set(false);
            const draft = res?.draft;
            if (!draft) return;
            const summary = draft.workCompletedSummary || text;
            const details: string[] = [summary];
            if (draft.quantitiesCompleted) details.push(`Quantities: ${draft.quantitiesCompleted}`);
            if (draft.weatherCondition) details.push(`Weather: ${draft.weatherCondition}`);
            this.newDirectiveText.set(details.join(' | '));
            this.lastParsedVoice.set({
              workSummary: summary,
              crewSummary: `${draft.labourHeadcount ?? crewCount} Workers on site`,
              materialsMentioned: draft.materialsUsed || materialsMentioned,
            });
          },
          error: () => {
            this.isTranscribingVoice.set(false);
          },
        });
    }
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
    this.voiceSpokenText.set('');
    this.lastParsedVoice.set(null);
  }

  public formatDate(iso: string): string {
    return formatDateShort(iso);
  }
}

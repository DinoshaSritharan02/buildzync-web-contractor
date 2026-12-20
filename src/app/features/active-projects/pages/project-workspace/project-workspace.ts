import { CommonModule } from '@angular/common';
import { Component, computed, inject, OnDestroy, OnInit, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { AuthContextService } from '../../../../core/auth/auth-context.service';
import { LiveSyncService } from '../../../../core/services/live-sync.service';
import { formatDateShort, formatLkr } from '../../../../core/formatters';
import { TranslatePipe } from '../../../../core/i18n/translate.pipe';
import { BzIconComponent } from '../../../../shared/components/bz-icon/bz-icon';
import { StateFeedbackComponent } from '../../../../shared/components/state-feedback/state-feedback';
import { StatusBadgeComponent } from '../../../../shared/components/status-badge/status-badge';
import { DualProgressBarComponent } from '../../../../shared/components/svg-charts/dual-progress-bar';
import { ContractorProjectsService } from '../../../../shared/services/contractor-projects.service';
import { DocumentService } from '../../../../shared/services/document.service';
import { FinanceService } from '../../../../shared/services/finance.service';
import { HandoverService } from '../../../../shared/services/handover.service';
import { ProcurementService } from '../../../../shared/services/procurement.service';
import { VariationService } from '../../../../shared/services/variation.service';
import { Milestone, Project, ProjectTask } from '../../../../shared/models/project.model';
import { SiteOpsWorkforceTabComponent } from '../../components/site-ops-workforce-tab/site-ops-workforce-tab';
import { MaterialsPurchasingTabComponent } from '../../components/materials-purchasing-tab/materials-purchasing-tab';
import { WbsPlanningTabComponent } from '../../components/wbs-planning-tab/wbs-planning-tab';
import { DocumentsDrawingsTabComponent } from '../../components/documents-drawings-tab/documents-drawings-tab';
import { FinanceClaimsTabComponent } from '../../components/finance-claims-tab/finance-claims-tab';
import { VariationsDecisionsTabComponent } from '../../components/variations-decisions-tab/variations-decisions-tab';
import { DigitalHandoverTabComponent } from '../../components/digital-handover-tab/digital-handover-tab';
import { ProjectChatDrawerComponent } from '../../components/project-chat-drawer/project-chat-drawer';
import { CommunicationService } from '../../../../shared/services/communication.service';

export type WorkspaceTab =
  | 'planning'
  | 'siteops'
  | 'materials'
  | 'finance'
  | 'documents'
  | 'variations'
  | 'quality';

@Component({
  selector: 'app-project-workspace',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    RouterLink,
    BzIconComponent,
    StatusBadgeComponent,
    DualProgressBarComponent,
    WbsPlanningTabComponent,
    SiteOpsWorkforceTabComponent,
    MaterialsPurchasingTabComponent,
    FinanceClaimsTabComponent,
    DocumentsDrawingsTabComponent,
    VariationsDecisionsTabComponent,
    DigitalHandoverTabComponent,
    ProjectChatDrawerComponent,
    StateFeedbackComponent,
    TranslatePipe,
  ],
  templateUrl: './project-workspace.html',
  styleUrls: ['./project-workspace.scss'],
})
export class ProjectWorkspaceComponent implements OnInit, OnDestroy {
  public readonly auth = inject(AuthContextService);
  public readonly comms = inject(CommunicationService);
  private readonly projectsService = inject(ContractorProjectsService);
  private readonly financeService = inject(FinanceService);
  private readonly variationService = inject(VariationService);
  private readonly documentService = inject(DocumentService);
  private readonly procurementService = inject(ProcurementService);
  private readonly handoverService = inject(HandoverService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private stopLiveSync: (() => void) | null = null;
  private readonly liveSync = inject(LiveSyncService);

  public readonly projectId = signal<string>('');
  public readonly activeTab = signal<WorkspaceTab>('planning');
  public readonly isLoading = this.projectsService.isLoading;
  public readonly loadError = this.projectsService.error;
  public readonly hasLoadedProject = computed<boolean>(() => {
    const pid = this.projectId();
    const match = pid
      ? this.projectsService.getProjectById(pid)
      : this.projectsService.projects()[0];
    return Boolean(match);
  });
  public readonly project = computed<Project>(() => {
    const pid = this.projectId();
    const match = pid
      ? this.projectsService.getProjectById(pid)
      : this.projectsService.projects()[0];
    return (
      match ?? {
        id: pid,
        name: '',
        clientName: '',
        clientContactEmail: '',
        district: '',
        location: '',
        status: 'ACTIVE',
        contractValueMinorUnits: '0',
        currency: 'LKR',
        startDate: '',
        targetCompletionDate: '',
        progressPercentage: 0,
        organisationId: '',
      }
    );
  });
  public readonly milestones = computed<Milestone[]>(() =>
    this.projectsService.getMilestonesForProject(this.projectId()),
  );
  public readonly tasks = computed<ProjectTask[]>(() =>
    this.projectsService.getTasksForProject(this.projectId()),
  );

  public readonly showChatDrawer = signal<boolean>(false);
  public readonly copiedJoinCode = signal<boolean>(false);
  public readonly showInviteModal = signal<boolean>(false);
  public readonly inviteEmailDraft = signal<string>('');
  public readonly isUpdatingInvite = signal<boolean>(false);
  public readonly projectMessagesCount = computed<number>(() => {
    return this.comms.getProjectMessages(this.projectId()).length;
  });

  public readonly coverImageUrl = computed<string>(() => {
    const p = this.project();
    return p?.coverImageUrl || '';
  });

  public readonly isSupervisor = computed(() => this.auth.isSupervisor());
  public readonly hasAccess = computed(() =>
    this.auth.hasProjectAccess(this.projectId()),
  );

  ngOnInit(): void {
    const idParam = this.route.snapshot.paramMap.get('projectId');
    if (idParam) {
      this.projectId.set(idParam);
      this.retryLoad();
    }

    const tabParam = this.route.snapshot.queryParamMap.get('tab') as WorkspaceTab;
    if (tabParam && this.isValidTabForRole(tabParam)) {
      this.activeTab.set(tabParam);
    }

    // State-managed SSE live sync across Owner, PM, and Site Supervisor actions
    this.stopLiveSync = this.liveSync.watch(
      () => this.syncActiveWorkspace(),
      20000,
      undefined,
      ['workspace', 'agreements', 'notifications'],
    );
  }

  ngOnDestroy(): void {
    if (this.stopLiveSync) {
      this.stopLiveSync();
      this.stopLiveSync = null;
    }
  }

  private syncActiveWorkspace(): void {
    const pid = this.projectId();
    if (!pid || !this.auth.isAuthenticated()) return;
    this.projectsService.loadProjectWorkspace(pid, true).subscribe();
    this.comms.loadProjectChat(pid);
    this.comms.loadNotifications();
    const tab = this.activeTab();
    if (tab === 'finance' && !this.isSupervisor()) {
      this.financeService.loadProjectFinance(pid);
    } else if (tab === 'variations' && !this.isSupervisor()) {
      this.variationService.loadProjectVariations(pid);
    } else if (tab === 'documents') {
      this.documentService.loadProjectDocuments(pid);
    } else if (tab === 'materials') {
      this.procurementService.loadProjectProcurement(pid);
    } else if (tab === 'quality') {
      this.handoverService.loadProjectHandover(pid);
    }
  }

  public retryLoad(): void {
    const pid = this.projectId();
    if (!pid) return;
    this.projectsService.loadProjectWorkspace(pid).subscribe();
    this.comms.loadProjectChat(pid);
    this.comms.loadNotifications();
  }

  public setTab(tab: WorkspaceTab): void {
    if (!this.isValidTabForRole(tab)) {
      return;
    }
    this.activeTab.set(tab);
    this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { tab },
      queryParamsHandling: 'merge',
    });
  }

  public isValidTabForRole(tab: WorkspaceTab): boolean {
    // Finance and Variations are PM-only; restricted from Site Supervisor
    if (this.isSupervisor() && (tab === 'finance' || tab === 'variations')) {
      return false;
    }
    return true;
  }

  public formatProjectValue(centsStr: string): string {
    const amount = Number(centsStr) / 100;
    return formatLkr(amount);
  }

  public formatDate(iso: string): string {
    return formatDateShort(iso);
  }

  public copyWorkspaceJoinCode(code: string): void {
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      void navigator.clipboard.writeText(code);
    }
    this.copiedJoinCode.set(true);
    setTimeout(() => this.copiedJoinCode.set(false), 2000);
  }

  public openInviteUpdateModal(): void {
    this.inviteEmailDraft.set(this.project().invitedOwnerEmail || '');
    this.showInviteModal.set(true);
  }

  public submitInviteUpdate(regenerateCode = false): void {
    this.isUpdatingInvite.set(true);
    this.projectsService
      .updateOwnerInvite(this.projectId(), {
        ownerEmail: this.inviteEmailDraft().trim() || undefined,
        regenerateCode,
      })
      .subscribe(() => {
        this.isUpdatingInvite.set(false);
        this.showInviteModal.set(false);
      });
  }
}

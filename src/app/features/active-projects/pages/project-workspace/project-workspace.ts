import { CommonModule } from '@angular/common';
import { Component, computed, inject, OnInit, signal } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { AuthContextService } from '../../../../core/auth/auth-context.service';
import { formatDateShort, formatLkr } from '../../../../core/formatters';
import { BzIconComponent } from '../../../../shared/components/bz-icon/bz-icon';
import { StatusBadgeComponent } from '../../../../shared/components/status-badge/status-badge';
import { DualProgressBarComponent } from '../../../../shared/components/svg-charts/dual-progress-bar';
import {
  MOCK_ACTIVE_PROJECT,
  MOCK_MILESTONES,
  MOCK_PROJECTS_LIST,
  MOCK_TASKS,
} from '../../../../shared/fixtures/active-project.fixture';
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
  ],
  templateUrl: './project-workspace.html',
  styleUrls: ['./project-workspace.scss'],
})
export class ProjectWorkspaceComponent implements OnInit {
  public readonly auth = inject(AuthContextService);
  public readonly comms = inject(CommunicationService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);

  public readonly projectId = signal<string>('proj-active-001');
  public readonly activeTab = signal<WorkspaceTab>('planning');
  public readonly project = signal<Project>(MOCK_ACTIVE_PROJECT);
  public readonly milestones = signal<Milestone[]>(MOCK_MILESTONES);
  public readonly tasks = signal<ProjectTask[]>(MOCK_TASKS);

  public readonly showChatDrawer = signal<boolean>(false);
  public readonly projectMessagesCount = computed<number>(() => {
    return this.comms.getProjectMessages(this.projectId()).length;
  });

  public readonly isSupervisor = computed(() => this.auth.isSupervisor());
  public readonly hasAccess = computed(() =>
    this.auth.hasProjectAccess(this.projectId()),
  );

  ngOnInit(): void {
    const idParam = this.route.snapshot.paramMap.get('projectId');
    if (idParam) {
      this.projectId.set(idParam);
      const found = MOCK_PROJECTS_LIST.find((p) => p.id === idParam);
      if (found) {
        this.project.set(found);
      }
    }

    const tabParam = this.route.snapshot.queryParamMap.get('tab') as WorkspaceTab;
    if (tabParam && this.isValidTabForRole(tabParam)) {
      this.activeTab.set(tabParam);
    }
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
}

import { CommonModule } from '@angular/common';
import { Component, computed, inject, OnInit, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { AuthContextService } from '../../../../core/auth/auth-context.service';
import { formatDateShort } from '../../../../core/formatters';
import { TranslatePipe } from '../../../../core/i18n/translate.pipe';
import { BzIconComponent } from '../../../../shared/components/bz-icon/bz-icon';
import { StateFeedbackComponent } from '../../../../shared/components/state-feedback/state-feedback';
import { StatusBadgeComponent } from '../../../../shared/components/status-badge/status-badge';
import { DualProgressBarComponent } from '../../../../shared/components/svg-charts/dual-progress-bar';
import { Project, ProjectTask, SupervisorSiteSummary } from '../../../../shared/models/project.model';
import { ContractorProjectsService } from '../../../../shared/services/contractor-projects.service';
import { ProcurementService } from '../../../../shared/services/procurement.service';
import { SupervisorOperationsService } from '../../services/supervisor-operations.service';

@Component({
  selector: 'app-supervisor-dashboard',
  standalone: true,
  imports: [
    CommonModule,
    RouterLink,
    BzIconComponent,
    StatusBadgeComponent,
    DualProgressBarComponent,
    StateFeedbackComponent,
    TranslatePipe,
  ],
  templateUrl: './supervisor-dashboard.html',
  styleUrls: ['./supervisor-dashboard.scss'],
})
export class SupervisorDashboardComponent implements OnInit {
  public readonly auth = inject(AuthContextService);
  private readonly projectsService = inject(ContractorProjectsService);
  private readonly opsService = inject(SupervisorOperationsService);
  private readonly procurementService = inject(ProcurementService);
  private readonly router = inject(Router);

  public readonly tasks = this.opsService.tasks;
  public readonly isSupervisor = computed(() => this.auth.isSupervisor());
  public readonly currentUser = computed(() => this.auth.currentUser());
  public readonly isLoading = computed(
    () => this.projectsService.isLoading() || this.opsService.isLoading(),
  );
  public readonly loadError = computed(
    () => this.projectsService.error() || this.opsService.loadError(),
  );
  public readonly skeletonSlots = [1, 2] as const;

  public readonly assignedSites = computed<Project[]>(() => {
    return this.projectsService.projects().filter((p) => this.auth.hasProjectAccess(p.id));
  });

  public readonly summary = computed<SupervisorSiteSummary>(() => {
    const sites = this.assignedSites();
    const pids = new Set(sites.map((s) => s.id));
    const scopedTasks = this.tasks().filter((t) => pids.has(t.projectId));
    const attendance = this.opsService.attendance();
    const pendingDeliveries = this.procurementService
      .purchaseOrders()
      .filter((po) => pids.has(po.projectId) && (po.status === 'IssuedExternal' || po.status === 'PartiallyDelivered'))
      .length;
    return {
      assignedSitesCount: sites.length,
      openTasksCount: scopedTasks.filter((t) => t.status !== 'Completed').length,
      todayAttendanceCheckedIn: attendance.filter((a) => a.status === 'Present' || a.status === 'HalfDay').length,
      todayAttendanceTotal: Math.max(attendance.length, this.opsService.workers().length),
      gateDeliveriesPending: pendingDeliveries,
    };
  });

  ngOnInit(): void {
    this.retryLoad();
  }

  public retryLoad(): void {
    this.projectsService.loadProjects().subscribe((list) => {
      const assigned = list.filter((p) => this.auth.hasProjectAccess(p.id));
      for (const site of assigned) {
        this.opsService.loadProjectOperations(site.id);
        this.procurementService.loadProjectProcurement(site.id);
      }
    });
  }

  public readonly priorityTasks = computed<ProjectTask[]>(() => {
    const siteIds = new Set(this.assignedSites().map((s) => s.id));
    return this.tasks()
      .filter((t) => siteIds.has(t.projectId) && t.status !== 'ReportedComplete' && t.status !== 'Completed')
      .slice(0, 4);
  });

  public acknowledgeTask(taskId: string): void {
    const actorName = this.currentUser()?.fullName || 'Site Supervisor';
    this.opsService.acknowledgeTask(taskId, actorName);
  }

  public openSite(projectId: string): void {
    void this.router.navigate(['/supervisor/sites', projectId]);
  }

  public formatDate(iso: string): string {
    return formatDateShort(iso);
  }
}

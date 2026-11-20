import { CommonModule } from '@angular/common';
import { Component, computed, inject, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { AuthContextService } from '../../../../core/auth/auth-context.service';
import { formatDateShort } from '../../../../core/formatters';
import { BzIconComponent } from '../../../../shared/components/bz-icon/bz-icon';
import { StatusBadgeComponent } from '../../../../shared/components/status-badge/status-badge';
import { DualProgressBarComponent } from '../../../../shared/components/svg-charts/dual-progress-bar';
import {
  MOCK_PROJECTS_LIST,
  MOCK_SUPERVISOR_SUMMARY,
  MOCK_TASKS,
  SupervisorSiteSummary,
} from '../../../../shared/fixtures/active-project.fixture';
import { Project, ProjectTask } from '../../../../shared/models/project.model';

@Component({
  selector: 'app-supervisor-dashboard',
  standalone: true,
  imports: [
    CommonModule,
    RouterLink,
    BzIconComponent,
    StatusBadgeComponent,
    DualProgressBarComponent,
  ],
  templateUrl: './supervisor-dashboard.html',
  styleUrls: ['./supervisor-dashboard.scss'],
})
export class SupervisorDashboardComponent {
  public readonly auth = inject(AuthContextService);
  private readonly router = inject(Router);

  public readonly summary = signal<SupervisorSiteSummary>(MOCK_SUPERVISOR_SUMMARY);
  public readonly tasks = signal<ProjectTask[]>(MOCK_TASKS);

  public readonly isSupervisor = computed(() => this.auth.isSupervisor());
  public readonly currentUser = computed(() => this.auth.currentUser());

  public readonly assignedSites = computed<Project[]>(() => {
    return MOCK_PROJECTS_LIST.filter((p) => this.auth.hasProjectAccess(p.id));
  });

  public readonly priorityTasks = computed<ProjectTask[]>(() => {
    const siteIds = new Set(this.assignedSites().map((s) => s.id));
    return this.tasks()
      .filter((t) => siteIds.has(t.projectId) && t.status !== 'ReportedComplete' && t.status !== 'Completed')
      .slice(0, 4);
  });

  public acknowledgeTask(taskId: string): void {
    this.tasks.update((list) =>
      list.map((t) => {
        if (t.id === taskId) {
          return {
            ...t,
            status: 'InProgress' as const,
            acknowledgedAt: new Date().toISOString(),
          };
        }
        return t;
      }),
    );
  }

  public openSite(projectId: string): void {
    void this.router.navigate(['/supervisor/sites', projectId]);
  }

  public formatDate(iso: string): string {
    return formatDateShort(iso);
  }
}

import { CommonModule } from '@angular/common';
import { Component, computed, inject, OnInit, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { AuthContextService } from '../../../../core/auth/auth-context.service';
import { formatDateShort, formatLkr, formatLkrCompact } from '../../../../core/formatters';
import { TranslatePipe } from '../../../../core/i18n/translate.pipe';
import { BzIconComponent } from '../../../../shared/components/bz-icon/bz-icon';
import { StateFeedbackComponent } from '../../../../shared/components/state-feedback/state-feedback';
import { StatusBadgeComponent } from '../../../../shared/components/status-badge/status-badge';
import { DualProgressBarComponent } from '../../../../shared/components/svg-charts/dual-progress-bar';
import { ContractorProjectsService } from '../../../../shared/services/contractor-projects.service';
import { Project } from '../../../../shared/models/project.model';

export type PortfolioFilter = 'ALL' | 'ACTIVE' | 'PRIVATE' | 'HANDOVER';

@Component({
  selector: 'app-projects-portfolio',
  standalone: true,
  imports: [
    CommonModule,
    RouterLink,
    FormsModule,
    BzIconComponent,
    StatusBadgeComponent,
    DualProgressBarComponent,
    StateFeedbackComponent,
    TranslatePipe,
  ],
  templateUrl: './projects-portfolio.html',
  styleUrls: ['./projects-portfolio.scss'],
})
export class ProjectsPortfolioComponent implements OnInit {
  public readonly auth = inject(AuthContextService);
  private readonly projectsService = inject(ContractorProjectsService);

  public readonly searchQuery = signal<string>('');
  public readonly activeFilter = signal<PortfolioFilter>('ALL');
  public readonly allProjects = this.projectsService.projects;
  public readonly isLoading = this.projectsService.isLoading;
  public readonly loadError = this.projectsService.error;
  public readonly skeletonSlots = [1, 2, 3] as const;

  ngOnInit(): void {
    this.retryLoad();
  }

  public retryLoad(): void {
    this.projectsService.loadProjects().subscribe();
  }

  public onCoverError(event: Event): void {
    const img = event.target as HTMLImageElement | null;
    const fallback = '/assets/images/phase1/portfolio_1.png';
    if (img && !img.src.endsWith(fallback)) {
      img.src = fallback;
    }
  }

  public readonly filteredProjects = computed(() => {
    const q = this.searchQuery().trim().toLowerCase();
    const filter = this.activeFilter();
    const projects = this.allProjects();

    return projects.filter((p) => {
      // Role scope check: If Site Supervisor, only show assigned projects
      if (this.auth.isSupervisor() && !this.auth.hasProjectAccess(p.id)) {
        return false;
      }

      // Status filter (case-insensitive to handle both 'Active' and 'ACTIVE')
      const normStatus = (p.status || '').toUpperCase();
      if (filter === 'ACTIVE' && normStatus !== 'ACTIVE') return false;
      if (filter === 'HANDOVER' && normStatus !== 'HANDOVER') return false;
      if (filter === 'PRIVATE' && normStatus !== 'DRAFT') return false;

      // Search query
      if (q) {
        const matchesName = p.name.toLowerCase().includes(q);
        const matchesClient = p.clientName.toLowerCase().includes(q);
        const matchesDistrict = p.district.toLowerCase().includes(q);
        const matchesLocation = p.location.toLowerCase().includes(q);
        if (!matchesName && !matchesClient && !matchesDistrict && !matchesLocation) {
          return false;
        }
      }

      return true;
    });
  });

  public readonly portfolioStats = computed(() => {
    const list = this.allProjects();
    const active = list.filter((p) => (p.status || '').toUpperCase() === 'ACTIVE').length;
    const handover = list.filter((p) => (p.status || '').toUpperCase() === 'HANDOVER').length;
    const totalCents = list.reduce((acc, p) => acc + (Number(p.contractValueMinorUnits) || 0), 0);

    return {
      totalCount: list.length,
      activeCount: active,
      handoverCount: handover,
      totalValueFormatted: formatLkrCompact(totalCents / 100),
    };
  });

  public setFilter(filter: PortfolioFilter): void {
    this.activeFilter.set(filter);
  }

  public formatProjectValue(centsStr: string): string {
    const amount = Number(centsStr) / 100;
    return formatLkr(amount);
  }

  public formatDate(iso: string): string {
    return formatDateShort(iso);
  }
}

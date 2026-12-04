import { CommonModule } from '@angular/common';
import { Component, computed, inject, OnInit, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { AuthContextService } from '../../../../core/auth/auth-context.service';
import { formatDateShort } from '../../../../core/formatters';
import { TranslatePipe } from '../../../../core/i18n/translate.pipe';
import { BzIconComponent } from '../../../../shared/components/bz-icon/bz-icon';
import { StateFeedbackComponent } from '../../../../shared/components/state-feedback/state-feedback';
import { StatusBadgeComponent } from '../../../../shared/components/status-badge/status-badge';
import { DualProgressBarComponent } from '../../../../shared/components/svg-charts/dual-progress-bar';
import { ContractorProjectsService } from '../../../../shared/services/contractor-projects.service';
import { Project } from '../../../../shared/models/project.model';

@Component({
  selector: 'app-supervisor-sites',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    BzIconComponent,
    StatusBadgeComponent,
    DualProgressBarComponent,
    StateFeedbackComponent,
    TranslatePipe,
  ],
  templateUrl: './supervisor-sites.html',
  styleUrls: ['./supervisor-sites.scss'],
})
export class SupervisorSitesComponent implements OnInit {
  public readonly auth = inject(AuthContextService);
  private readonly projectsService = inject(ContractorProjectsService);
  private readonly router = inject(Router);

  public readonly searchQuery = signal<string>('');
  public readonly selectedDistrict = signal<string>('ALL');
  public readonly isLoading = this.projectsService.isLoading;
  public readonly errorMessage = this.projectsService.error;
  public readonly skeletonSlots = [1, 2] as const;

  public readonly isSupervisor = computed(() => this.auth.isSupervisor());

  public readonly assignedSites = computed<Project[]>(() => {
    return this.projectsService.projects().filter((p) => this.auth.hasProjectAccess(p.id));
  });

  ngOnInit(): void {
    this.retryLoad();
  }

  public retryLoad(): void {
    this.projectsService.loadProjects().subscribe();
  }

  public readonly availableDistricts = computed<string[]>(() => {
    return Array.from(new Set(this.assignedSites().map((s) => s.district))).sort();
  });

  public readonly filteredSites = computed<Project[]>(() => {
    const query = this.searchQuery().trim().toLowerCase();
    const district = this.selectedDistrict();

    return this.assignedSites().filter((site) => {
      const matchesSearch =
        !query ||
        site.name.toLowerCase().includes(query) ||
        site.location.toLowerCase().includes(query) ||
        site.district.toLowerCase().includes(query);

      const matchesDistrict = district === 'ALL' || site.district === district;

      return matchesSearch && matchesDistrict;
    });
  });

  public setDistrict(district: string): void {
    this.selectedDistrict.set(district);
  }

  public openSite(projectId: string): void {
    void this.router.navigate(['/supervisor/sites', projectId]);
  }

  public getCoverImage(site: Project): string {
    if (site.coverImageUrl) return site.coverImageUrl;
    const key = `${site.id} ${site.name}`.toLowerCase();
    if (key.includes('townhouse') || key.includes('colombo')) {
      return '/assets/images/phase1/portfolio_2.png';
    }
    if (key.includes('lakeside') || key.includes('villa')) {
      return '/assets/images/phase1/portfolio_1.png';
    }
    return '/assets/images/phase1/hero_villa.png';
  }

  public formatDate(iso: string): string {
    return formatDateShort(iso);
  }
}

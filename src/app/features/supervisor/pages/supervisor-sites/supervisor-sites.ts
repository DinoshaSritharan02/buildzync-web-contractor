import { CommonModule } from '@angular/common';
import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { AuthContextService } from '../../../../core/auth/auth-context.service';
import { formatDateShort } from '../../../../core/formatters';
import { BzIconComponent } from '../../../../shared/components/bz-icon/bz-icon';
import { StatusBadgeComponent } from '../../../../shared/components/status-badge/status-badge';
import { DualProgressBarComponent } from '../../../../shared/components/svg-charts/dual-progress-bar';
import { MOCK_PROJECTS_LIST } from '../../../../shared/fixtures/active-project.fixture';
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
  ],
  templateUrl: './supervisor-sites.html',
  styleUrls: ['./supervisor-sites.scss'],
})
export class SupervisorSitesComponent {
  public readonly auth = inject(AuthContextService);
  private readonly router = inject(Router);

  public readonly searchQuery = signal<string>('');
  public readonly selectedDistrict = signal<string>('ALL');
  public readonly isLoading = signal<boolean>(false);
  public readonly errorMessage = signal<string | null>(null);

  public readonly isSupervisor = computed(() => this.auth.isSupervisor());

  public readonly assignedSites = computed<Project[]>(() => {
    return MOCK_PROJECTS_LIST.filter((p) => this.auth.hasProjectAccess(p.id));
  });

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

  public formatDate(iso: string): string {
    return formatDateShort(iso);
  }
}

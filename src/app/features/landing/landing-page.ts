import { HttpClient } from '@angular/common/http';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { AuthContextService } from '../../core/auth/auth-context.service';
import { UserRole } from '../../core/auth/auth.models';
import { BzIconComponent } from '../../shared/components/bz-icon/bz-icon';
import { StatusBadgeComponent } from '../../shared/components/status-badge/status-badge';
import { DirectoryOrganisation } from './models/directory-contractor.model';

@Component({
  selector: 'app-landing-page',
  standalone: true,
  imports: [RouterLink, BzIconComponent, StatusBadgeComponent],
  templateUrl: './landing-page.html',
  styleUrl: './landing-page.scss',
})
export class LandingPage implements OnInit {
  readonly authContext = inject(AuthContextService);
  private readonly router = inject(Router);
  private readonly http = inject(HttpClient, { optional: true });

  readonly categoryFilters = [
    'All Profiles',
    'Residential',
    'Eco Villas',
    'Renovations',
    'Commercial',
  ];

  readonly selectedCat = signal<string>('All Profiles');
  readonly inspectOrg = signal<DirectoryOrganisation | null>(null);
  readonly mobileModalOpen = signal<boolean>(false);
  readonly selectedConnectOrg = signal<DirectoryOrganisation | null>(null);
  readonly downloadFeedback = signal<string | null>(null);

  readonly organisations = signal<DirectoryOrganisation[]>([]);

  ngOnInit(): void {
    if (!this.http) return;
    this.http.get<{ items?: DirectoryOrganisation[] }>('/v1/public/contractors').subscribe({
      next: (res) => this.organisations.set(res?.items ?? []),
      error: () => this.organisations.set([]),
    });
  }

  readonly filteredContractors = computed(() => {
    const cat = this.selectedCat();
    return this.organisations().filter(
      (org) => cat === 'All Profiles' || org.serviceCategories.includes(cat),
    );
  });

  readonly workspaceHome = computed(() => {
    const role = this.authContext.currentRole();
    if (role === UserRole.SiteSupervisor || role === UserRole.SiteEngineer) {
      return '/supervisor/dashboard';
    }
    return '/contractor/dashboard';
  });

  openConnectModal(org: DirectoryOrganisation | null): void {
    this.selectedConnectOrg.set(org);
    this.downloadFeedback.set(null);
    this.mobileModalOpen.set(true);
  }

  switchToConnectModal(org: DirectoryOrganisation): void {
    this.inspectOrg.set(null);
    this.openConnectModal(org);
  }

  closeConnectModal(): void {
    this.mobileModalOpen.set(false);
    this.selectedConnectOrg.set(null);
    this.downloadFeedback.set(null);
  }

  triggerMobileDownload(platform: string): void {
    const targetName = this.selectedConnectOrg()?.legalName;
    this.downloadFeedback.set(
      targetName
        ? `BuildZync ${platform} Link Ready: Install the Owner App to connect directly with ${targetName}.`
        : `BuildZync ${platform} Link Ready: Install the Owner App to invite contractors and track builds.`,
    );
  }

  signOut(): void {
    this.authContext.clearSession();
    void this.router.navigateByUrl('/');
  }
}

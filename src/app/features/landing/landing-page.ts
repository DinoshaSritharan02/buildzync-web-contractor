import { HttpClient } from '@angular/common/http';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { AuthContextService } from '../../core/auth/auth-context.service';
import { SessionService } from '../../core/auth/session.service';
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
  private readonly sessionService = inject(SessionService, { optional: true });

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
    this.http.get<{ items?: Array<Record<string, unknown>> }>('/v1/public/contractors').subscribe({
      next: (res) => {
        const mapped: DirectoryOrganisation[] = (res?.items ?? []).map((item, idx) => {
          const id = String(item['id'] ?? item['organisationId'] ?? `org-${idx + 1}`);
          const tradingName = String(item['tradingName'] ?? 'Verified Contractor');
          return {
            id,
            legalName: String(item['legalName'] ?? tradingName),
            tradingName,
            businessRegNo: String(item['businessRegNo'] ?? ''),
            cidaGrade: String(item['cidaGrade'] ?? 'CIDA Registered'),
            locationSummary: String(item['locationSummary'] ?? item['district'] ?? 'Sri Lanka'),
            serviceCategories: Array.isArray(item['serviceCategories'])
              ? (item['serviceCategories'] as string[])
              : [],
            serviceDistricts: Array.isArray(item['serviceDistricts'])
              ? (item['serviceDistricts'] as string[])
              : item['district']
                ? [String(item['district'])]
                : [],
            experienceYears: Number(item['experienceYears'] ?? 5),
            onTimeRatePct: Number(item['onTimeRatePct'] ?? 95),
            ratingAvg: Number(item['ratingAvg'] ?? item['rating'] ?? 4.8),
            reviewCount: Number(item['reviewCount'] ?? 0),
            bio: String(item['bio'] ?? ''),
            coverImageUrl: String(item['coverImageUrl'] ?? '/assets/images/phase1/contractor_cover.png'),
            verificationState:
              (item['verificationState'] as DirectoryOrganisation['verificationState']) ??
              (item['verified'] === true ? 'Verified' : 'Pending Review'),
            verifiedScopeLabel: String(
              item['verifiedScopeLabel'] ??
                (item['cidaGrade'] ? `Verified ${String(item['cidaGrade'])} Builder` : 'Verified Builder'),
            ),
            portfolio: Array.isArray(item['portfolio'])
              ? (item['portfolio'] as DirectoryOrganisation['portfolio'])
              : [],
          };
        });
        this.organisations.set(mapped);
      },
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
    if (this.authContext.isAuthenticated() && this.sessionService) {
      void this.sessionService.signOut().catch(() => {
        this.authContext.clearSession();
      });
    } else {
      this.authContext.clearSession();
    }
    void this.router.navigateByUrl('/');
  }
}

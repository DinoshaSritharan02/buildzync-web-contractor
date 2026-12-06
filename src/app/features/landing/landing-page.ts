import { HttpClient } from '@angular/common/http';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { AuthContextService } from '../../core/auth/auth-context.service';
import { SessionService } from '../../core/auth/session.service';
import { UserRole } from '../../core/auth/auth.models';
import { I18nService } from '../../core/i18n/i18n.service';
import { LocaleCode } from '../../core/i18n/i18n.types';
import { BzIconComponent } from '../../shared/components/bz-icon/bz-icon';
import { StateFeedbackComponent } from '../../shared/components/state-feedback/state-feedback';
import { StatusBadgeComponent } from '../../shared/components/status-badge/status-badge';
import { DirectoryOrganisation } from './models/directory-contractor.model';

const DEFAULT_COVER_IMAGE = '/assets/images/landing/hero_architecture.jpg';

@Component({
  selector: 'app-landing-page',
  standalone: true,
  imports: [RouterLink, BzIconComponent, StatusBadgeComponent, StateFeedbackComponent],
  templateUrl: './landing-page.html',
  styleUrl: './landing-page.scss',
})
export class LandingPage implements OnInit {
  readonly authContext = inject(AuthContextService);
  readonly i18n = inject(I18nService);
  readonly Number = Number;
  private readonly router = inject(Router);
  private readonly http = inject(HttpClient, { optional: true });
  private readonly sessionService = inject(SessionService, { optional: true });

  readonly languageOptions: ReadonlyArray<{ code: LocaleCode; label: string }> = [
    { code: 'en', label: 'EN · English' },
    { code: 'ta', label: 'தமிழ் · TA' },
    { code: 'si', label: 'සිංහල · SI' },
  ];

  onLocaleChange(nextCode: string): void {
    this.i18n.setLocale(nextCode as LocaleCode);
  }

  readonly categoryFilters = [
    'All Profiles',
    'Residential',
    'Eco Villas',
    'Renovations',
    'Commercial',
  ];

  categoryLabel(cat: string): string {
    switch (cat) {
      case 'All Profiles':
        return this.i18n.t('landing.catAllProfiles');
      case 'Residential':
        return this.i18n.t('landing.catResidential');
      case 'Eco Villas':
        return this.i18n.t('landing.catEcoVillas');
      case 'Renovations':
        return this.i18n.t('landing.catRenovations');
      case 'Commercial':
        return this.i18n.t('landing.catCommercial');
      default:
        return cat;
    }
  }

  readonly selectedCat = signal<string>('All Profiles');
  readonly inspectOrg = signal<DirectoryOrganisation | null>(null);
  readonly mobileModalOpen = signal<boolean>(false);
  readonly selectedConnectOrg = signal<DirectoryOrganisation | null>(null);
  readonly downloadFeedback = signal<string | null>(null);

  readonly organisations = signal<DirectoryOrganisation[]>([]);
  readonly isLoading = signal<boolean>(false);
  readonly loadError = signal<string | null>(null);
  readonly skeletonSlots = [1, 2, 3] as const;
  readonly heroPreviewImg = '/assets/images/landing/hero_architecture.jpg';
  readonly heroStudioImg = '/assets/images/landing/hero_studio.jpg';
  readonly promoShowcaseImg = '/assets/images/landing/promo_showcase_phones_left.jpg';
  readonly stageRotateX = signal('0deg');
  readonly stageRotateY = signal('0deg');
  readonly stageSpotX = signal('65%');
  readonly stageSpotY = signal('35%');

  onHeroPointerMove(event: PointerEvent): void {
    const el = event.currentTarget as HTMLElement | null;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const nx = (event.clientX - rect.left) / rect.width;
    const ny = (event.clientY - rect.top) / rect.height;
    this.stageRotateX.set(`${((0.5 - ny) * 5.2).toFixed(2)}deg`);
    this.stageRotateY.set(`${((nx - 0.5) * 6.4).toFixed(2)}deg`);
    this.stageSpotX.set(`${Math.round(nx * 100)}%`);
    this.stageSpotY.set(`${Math.round(ny * 100)}%`);
  }

  resetHeroPointer(): void {
    this.stageRotateX.set('0deg');
    this.stageRotateY.set('0deg');
    this.stageSpotX.set('65%');
    this.stageSpotY.set('35%');
  }

  ngOnInit(): void {
    this.loadContractors();
  }

  loadContractors(): void {
    if (!this.http) return;
    this.isLoading.set(true);
    this.loadError.set(null);
    this.http
      .get<{ items?: Array<Record<string, unknown>> }>('/v1/public/contractors', {
        params: { featuredOnly: 'true' },
      })
      .subscribe({
      next: (res) => {
        const mapped: DirectoryOrganisation[] = (res?.items ?? [])
          .map((item, idx) => {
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
              coverImageUrl: String(item['coverImageUrl'] ?? '/assets/images/landing/hero_architecture.jpg'),
              verificationState:
                (item['verificationState'] as DirectoryOrganisation['verificationState']) ??
                (item['verified'] === false ? 'Pending Review' : 'Verified'),
              verifiedScopeLabel: String(
                item['verifiedScopeLabel'] ??
                  (item['cidaGrade'] ? `Verified ${String(item['cidaGrade'])} Builder` : 'Verified Builder'),
              ),
              portfolio: Array.isArray(item['portfolio'])
                ? (item['portfolio'] as DirectoryOrganisation['portfolio'])
                : [],
            };
          })
          .filter((o) => Boolean(o.id && (o.legalName || o.tradingName)));
        this.organisations.set(mapped);
        this.isLoading.set(false);
      },
      error: () => {
        this.organisations.set([]);
        this.loadError.set(this.i18n.t('shared.serverUnavailableMsg'));
        this.isLoading.set(false);
      },
    });
  }

  safeCoverUrl(url?: string | null): string {
    return url && url.trim() ? url : DEFAULT_COVER_IMAGE;
  }

  onCoverImgError(event: Event): void {
    const img = event.target as HTMLImageElement | null;
    if (img && !img.src.endsWith(DEFAULT_COVER_IMAGE)) {
      img.src = DEFAULT_COVER_IMAGE;
    }
  }

  readonly filteredContractors = computed(() => {
    const cat = this.selectedCat();
    return this.organisations().filter(
      (org) => cat === 'All Profiles' || (org.serviceCategories ?? []).includes(cat),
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
        ? this.i18n.t('landing.downloadReadyTarget', { platform, target: targetName })
        : this.i18n.t('landing.downloadReadyGeneral', { platform }),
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

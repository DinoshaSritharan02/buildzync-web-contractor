import { HttpClient } from '@angular/common/http';
import { Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { AuthContextService } from '../../core/auth/auth-context.service';
import { I18nService } from '../../core/i18n/i18n.service';
import { LiveSyncService } from '../../core/services/live-sync.service';
import { BzIconComponent } from '../../shared/components/bz-icon/bz-icon';
import { StateFeedbackComponent } from '../../shared/components/state-feedback/state-feedback';
import { StatusBadgeComponent } from '../../shared/components/status-badge/status-badge';
import { DualProgressBarComponent } from '../../shared/components/svg-charts/dual-progress-bar';

export interface DashboardProjectSummary {
  id: string;
  title: string;
  district: string;
  originType: 'OwnerProject' | 'ContractorOriginated';
  status: string;
  reportedProgress: number;
  acceptedProgress: number;
  contractAmount: string;
  targetDate: string;
  coverImage: string;
}

export interface DashboardActionQueueItem {
  id: string;
  title: string;
  subtitle: string;
  actionLabel: string;
  route: string;
  queryParams?: Record<string, string>;
  tone: 'sky' | 'orange' | 'emerald';
  icon: 'clipboard' | 'finance' | 'tender' | 'alert-triangle' | 'bell';
}

interface DashboardApiResponse {
  projects: DashboardProjectSummary[];
  ownerLinkedCount: number;
  awaitingCount: number;
  openTendersCount: number;
  pendingAgreementsCount: number;
  activeStaffCount: number;
  openIssuesCount: number;
  actionQueueCount: number;
  actionQueueItems?: DashboardActionQueueItem[];
}

@Component({
  selector: 'app-contractor-dashboard',
  standalone: true,
  imports: [
    RouterLink,
    BzIconComponent,
    StatusBadgeComponent,
    DualProgressBarComponent,
    StateFeedbackComponent,
  ],
  templateUrl: './contractor-dashboard.html',
  styleUrl: './contractor-dashboard.scss',
})
export class ContractorDashboard implements OnInit {
  readonly auth = inject(AuthContextService);
  readonly i18n = inject(I18nService);
  private readonly http = inject(HttpClient, { optional: true });
  private readonly liveSync = inject(LiveSyncService);
  private readonly destroyRef = inject(DestroyRef);

  readonly projects = signal<DashboardProjectSummary[]>([]);
  readonly isLoading = signal<boolean>(false);
  readonly loadError = signal<string | null>(null);
  readonly skeletonSlots = [1, 2] as const;
  readonly ownerLinkedCount = signal<number>(0);
  readonly awaitingCount = signal<number>(0);
  readonly openTendersCount = signal<number>(0);
  readonly pendingAgreementsCount = signal<number>(0);
  readonly activeStaffCount = signal<number>(0);
  readonly openIssuesCount = signal<number>(0);
  readonly actionQueueCount = signal<number>(0);
  readonly actionQueueItems = signal<DashboardActionQueueItem[]>([]);

  readonly resolvedActionQueueItems = computed<DashboardActionQueueItem[]>(() => {
    const activeTitles = new Set(
      this.projects()
        .filter((p) => {
          const st = (p.status || '').trim().toLowerCase();
          return st === 'active' || st === 'handover' || st === 'completed';
        })
        .map((p) => p.title.trim().toLowerCase())
        .filter((t) => t.length > 0),
    );

    const items = this.actionQueueItems()
      .filter((item) => {
        if (!item.id.startsWith('inv-')) return true;
        const normalizedTitle = item.title
          .replace(/^Tender Invite:\s*/i, '')
          .replace(/^Direct 1-on-1 Request:\s*/i, '')
          .trim()
          .toLowerCase();
        return !activeTitles.has(normalizedTitle);
      })
      .map((item) => {
        if (item.id.startsWith('inv-') && item.route === '/contractor/tenders') {
          const tenderId = item.id.slice(4).trim();
          if (tenderId) {
            return { ...item, route: `/contractor/tenders/${tenderId}` };
          }
        }
        return item;
      });

    if (items.length > 0) {
      return items;
    }
    const fallback: DashboardActionQueueItem[] = [];
    if (this.pendingAgreementsCount() > 0) {
      fallback.push({
        id: 'summary-agreements',
        title: this.i18n.t('dashboard.kpiPendingAgreements', { count: this.pendingAgreementsCount() }),
        subtitle: this.i18n.t('dashboard.portfolioSubtitle'),
        actionLabel: 'Review Agreement',
        route: '/contractor/agreements',
        tone: 'sky',
        icon: 'clipboard',
      });
    }
    if (this.openTendersCount() > 0) {
      fallback.push({
        id: 'summary-tenders',
        title: `${this.i18n.t('dashboard.kpiOpenTenders')} (${this.openTendersCount()})`,
        subtitle: this.i18n.t('dashboard.welcomeUserSuffix'),
        actionLabel: 'Respond Now',
        route: '/contractor/tenders',
        tone: 'emerald',
        icon: 'tender',
      });
    }
    if (this.openIssuesCount() > 0) {
      fallback.push({
        id: 'summary-issues',
        title: this.i18n.t('dashboard.kpiOpenIssuesFoot', { count: this.openIssuesCount() }),
        subtitle: this.i18n.t('dashboard.portfolioSubtitle'),
        actionLabel: 'Inspect Issues',
        route: '/contractor/projects',
        tone: 'orange',
        icon: 'alert-triangle',
      });
    }
    if (fallback.length === 0 && this.actionQueueCount() > 0) {
      fallback.push({
        id: 'summary-notifications',
        title: `${this.i18n.t('notifications.title')} (${this.actionQueueCount()})`,
        subtitle: this.i18n.t('dashboard.welcomeUserSuffix'),
        actionLabel: 'Open Inbox',
        route: '/contractor/notifications',
        tone: 'sky',
        icon: 'bell',
      });
    }
    return fallback;
  });

  ngOnInit(): void {
    this.loadDashboard();
    this.liveSync.watch(
      () => this.loadDashboard(true),
      20000,
      this.destroyRef,
      ['tenders', 'quotes', 'agreements', 'workspace', 'notifications'],
    );
  }

  loadDashboard(silent = false): void {
    if (!this.http || !this.auth.isAuthenticated()) {
      return;
    }

    if (!silent) {
      this.isLoading.set(true);
      this.loadError.set(null);
    }

    this.http
      .get<DashboardApiResponse>('/v1/contractor/dashboard', { withCredentials: true })
      .subscribe({
        next: (res) => {
          const nextProjects = res?.projects ?? [];
          if (!silent || JSON.stringify(this.projects()) !== JSON.stringify(nextProjects)) {
            this.projects.set(nextProjects);
          }
          this.ownerLinkedCount.set(res?.ownerLinkedCount ?? 0);
          this.awaitingCount.set(res?.awaitingCount ?? 0);
          this.openTendersCount.set(res?.openTendersCount ?? 0);
          this.pendingAgreementsCount.set(res?.pendingAgreementsCount ?? 0);
          this.activeStaffCount.set(res?.activeStaffCount ?? 0);
          this.openIssuesCount.set(res?.openIssuesCount ?? 0);
          this.actionQueueCount.set(res?.actionQueueCount ?? 0);
          const nextQueue = res?.actionQueueItems ?? [];
          if (!silent || JSON.stringify(this.actionQueueItems()) !== JSON.stringify(nextQueue)) {
            this.actionQueueItems.set(nextQueue);
          }
          if (!silent) {
            this.isLoading.set(false);
          }
        },
        error: () => {
          if (!silent) {
            this.projects.set([]);
            this.actionQueueItems.set([]);
            this.loadError.set(this.i18n.t('shared.serverUnavailableMsg'));
            this.isLoading.set(false);
          }
        },
      });
  }

  safeCoverUrl(url?: string | null): string {
    return url && url.trim() ? url : '/assets/images/blueprint_bg.jpg';
  }

  onCoverImgError(event: Event): void {
    const img = event.target as HTMLImageElement | null;
    const fallback = '/assets/images/blueprint_bg.jpg';
    if (img && !img.src.endsWith(fallback)) {
      img.src = fallback;
    }
  }
}

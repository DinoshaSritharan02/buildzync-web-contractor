import { Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { AuthContextService } from '../../core/auth/auth-context.service';
import { SessionService } from '../../core/auth/session.service';
import { UserRole } from '../../core/auth/auth.models';
import { I18nService } from '../../core/i18n/i18n.service';
import { LiveSyncService } from '../../core/services/live-sync.service';
import { BzIconComponent } from '../../shared/components/bz-icon/bz-icon';
import { AppNotification } from '../../shared/models/communication.model';
import { CommunicationService } from '../../shared/services/communication.service';

export interface NavLinkItem {
  label: string;
  route: string;
  icon: string;
  badgeCount?: number;
  dividerBefore?: boolean;
}

export type AppShellNotification = AppNotification;

@Component({
  selector: 'app-contractor-shell',
  standalone: true,
  imports: [RouterOutlet, RouterLink, RouterLinkActive, BzIconComponent],
  templateUrl: './contractor-shell.html',
  styleUrl: './contractor-shell.scss',
})
export class ContractorShell implements OnInit {
  readonly authContext = inject(AuthContextService);
  private readonly sessionService = inject(SessionService);
  readonly comms = inject(CommunicationService);
  readonly i18n = inject(I18nService);
  private readonly router = inject(Router);
  private readonly liveSync = inject(LiveSyncService);
  private readonly destroyRef = inject(DestroyRef);

  ngOnInit(): void {
    if (this.authContext.isAuthenticated()) {
      this.comms.loadNotifications();
      this.liveSync.watch(
        () => this.comms.loadNotifications(),
        25000,
        this.destroyRef,
        ['notifications', 'tenders', 'quotes', 'agreements', 'workspace', 'verification'],
      );
    }
  }

  readonly mobileMenuOpen = signal(false);
  readonly sidebarCollapsed = signal(false);
  readonly notifOpen = signal(false);

  toggleSidebar(): void {
    if (typeof window !== 'undefined' && window.innerWidth <= 960) {
      this.mobileMenuOpen.update((v) => !v);
      return;
    }
    this.sidebarCollapsed.update((v) => !v);
  }

  readonly notifications = computed<AppShellNotification[]>(() => {
    if (!this.authContext.isAuthenticated()) {
      return [];
    }
    return this.comms.roleScopedNotifications();
  });

  readonly unreadNotificationsCount = computed(
    () => (this.authContext.isAuthenticated() ? this.comms.unreadCount() : 0),
  );

  readonly organisationDisplayName = computed(
    () =>
      this.authContext.currentUser()?.organisationName ||
      this.i18n.t('shell.defaultOrganisationName'),
  );

  readonly roleBadgeLabel = computed(() => {
    const r = this.authContext.currentRole();
    if (r === UserRole.SiteSupervisor || r === UserRole.SiteEngineer) {
      return this.i18n.t('shell.roleSupervisor');
    }
    if (r === UserRole.ContractorPM) return this.i18n.t('shell.roleContractorPm');
    return this.i18n.t('shell.roleGuest');
  });

  readonly portalTitle = computed(() => {
    const r = this.authContext.currentRole();
    if (r === UserRole.SiteSupervisor || r === UserRole.SiteEngineer) {
      return this.i18n.t('shell.portalTitleSupervisor');
    }
    return this.i18n.t('shell.portalTitleContractor');
  });

  readonly portalSubtitle = computed(() => {
    const r = this.authContext.currentRole();
    if (r === UserRole.SiteSupervisor || r === UserRole.SiteEngineer) {
      return this.i18n.t('shell.portalSubtitleSupervisor');
    }
    return this.i18n.t('shell.portalSubtitleContractor');
  });

  /**
   * UX role-scoped navigation menu. Backend RBAC remains authoritative.
   */
  readonly navItems = computed<NavLinkItem[]>(() => {
    if (!this.authContext.isAuthenticated()) {
      return [];
    }

    if (this.authContext.isSupervisor()) {
      return [
        { label: this.i18n.t('shell.navSupervisorDashboard'), route: '/supervisor/dashboard', icon: 'dashboard' },
        { label: this.i18n.t('shell.navAssignedSites'), route: '/supervisor/sites', icon: 'building' },
        { label: this.i18n.t('shell.menuSettingsLanguage'), route: '/contractor/settings', icon: 'settings' },
      ];
    }

    return [
      { label: this.i18n.t('shell.navContractorDashboard'), route: '/contractor/dashboard', icon: 'dashboard' },
      { label: this.i18n.t('shell.navProjectsPortfolio'), route: '/contractor/projects', icon: 'building' },
      { label: this.i18n.t('shell.navTendersDirectReq'), route: '/contractor/tenders', icon: 'tender' },
      { label: this.i18n.t('shell.navCompanyAiVault'), route: '/contractor/ai-vault', icon: 'spark', dividerBefore: true },
      { label: this.i18n.t('shell.navStaffManagement'), route: '/contractor/staff', icon: 'users' },
      { label: this.i18n.t('shell.navClients'), route: '/contractor/clients', icon: 'briefcase' },
      { label: this.i18n.t('shell.menuCompanyProfile'), route: '/contractor/profile', icon: 'shield', dividerBefore: true },
      { label: this.i18n.t('shell.menuSettingsLanguage'), route: '/contractor/settings', icon: 'settings' },
    ];
  });

  toggleNotifDrawer(): void {
    const next = !this.notifOpen();
    this.notifOpen.set(next);
    if (next && this.authContext.isAuthenticated()) {
      this.comms.loadNotifications();
    }
  }

  markAllNotificationsRead(): void {
    this.comms.markAllNotificationsRead();
  }

  openNotification(n: AppShellNotification): void {
    this.comms.markNotificationRead(n.id);
    this.notifOpen.set(false);
    const dest = this.comms.resolveNotificationRoute(n);
    void this.router.navigateByUrl(dest);
  }

  async signOut(): Promise<void> {
    this.notifOpen.set(false);
    await this.sessionService.signOut();
    void this.router.navigateByUrl('/auth');
  }
}

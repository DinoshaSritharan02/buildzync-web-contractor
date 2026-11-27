import { Component, computed, inject, signal } from '@angular/core';
import { Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { AuthContextService } from '../../core/auth/auth-context.service';
import { SessionService } from '../../core/auth/session.service';
import { UserRole } from '../../core/auth/auth.models';
import { BzIconComponent } from '../../shared/components/bz-icon/bz-icon';
import { AppNotification } from '../../shared/models/communication.model';
import { CommunicationService } from '../../shared/services/communication.service';

export interface NavLinkItem {
  label: string;
  route: string;
  icon: string;
  badgeCount?: number;
}

export type AppShellNotification = AppNotification;

@Component({
  selector: 'app-contractor-shell',
  standalone: true,
  imports: [RouterOutlet, RouterLink, RouterLinkActive, BzIconComponent],
  host: {
    '(document:click)': 'closeMenus()',
  },
  templateUrl: './contractor-shell.html',
  styleUrl: './contractor-shell.scss',
})
export class ContractorShell {
  readonly authContext = inject(AuthContextService);
  private readonly sessionService = inject(SessionService);
  readonly comms = inject(CommunicationService);
  private readonly router = inject(Router);

  readonly mobileMenuOpen = signal(false);
  readonly notifOpen = signal(false);
  readonly profileMenuOpen = signal(false);

  readonly notifications = computed<AppShellNotification[]>(() => {
    if (!this.authContext.isAuthenticated() || !this.authContext.isDevEnvironment()) {
      return [];
    }
    return this.comms.roleScopedNotifications();
  });

  readonly unreadNotificationsCount = computed(
    () => (this.authContext.isAuthenticated() && this.authContext.isDevEnvironment()
      ? this.comms.unreadCount()
      : 0),
  );

  readonly organisationDisplayName = computed(
    () => this.authContext.currentUser()?.organisationName || 'BuildZync Workspace',
  );

  readonly userInitials = computed(() => {
    const fullName = this.authContext.currentUser()?.fullName;
    if (!fullName) return '--';
    const raw = fullName.replace(/^(Eng\.|S\.|Dr\.)\s+/i, '').trim();
    const parts = raw.split(/\s+/).filter(Boolean);
    if (parts.length >= 2) return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
    return raw.slice(0, 2).toUpperCase() || '--';
  });

  readonly roleBadgeLabel = computed(() => {
    const r = this.authContext.currentRole();
    if (r === UserRole.SiteSupervisor || r === UserRole.SiteEngineer) return 'Site Supervisor';
    if (r === UserRole.ContractorPM) return 'Contractor PM';
    return 'Guest';
  });

  readonly portalTitle = computed(() => {
    const r = this.authContext.currentRole();
    if (r === UserRole.SiteSupervisor || r === UserRole.SiteEngineer) {
      return 'Site Operations & Execution Portal';
    }
    return 'Contractor Commercial & Operations Portal';
  });

  readonly portalSubtitle = computed(() => {
    const r = this.authContext.currentRole();
    if (r === UserRole.SiteSupervisor || r === UserRole.SiteEngineer) {
      return 'Assigned site execution, work tasks, crew attendance, daily logs & gate material receipts';
    }
    return 'Sri Lankan LKR commercial tenders, project execution, staff management & claims';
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
        { label: 'Supervisor Dashboard', route: '/supervisor/dashboard', icon: 'dashboard' },
        { label: 'Assigned Sites', route: '/supervisor/sites', icon: 'building' },
        { label: 'Field Tasks', route: '/supervisor/tasks', icon: 'clipboard' },
      ];
    }

    return [
      { label: 'Contractor Dashboard', route: '/contractor/dashboard', icon: 'dashboard' },
      { label: 'Projects Portfolio', route: '/contractor/projects', icon: 'building' },
      { label: 'Tenders & Direct Req', route: '/contractor/tenders', icon: 'tender' },
      { label: 'Company AI Vault', route: '/contractor/ai-vault', icon: 'spark' },
      { label: 'Staff Management', route: '/contractor/staff', icon: 'users' },
      { label: 'Clients', route: '/contractor/clients', icon: 'briefcase' },
    ];
  });

  markAllNotificationsRead(): void {
    this.comms.markAllNotificationsRead();
  }

  openNotification(n: AppShellNotification): void {
    this.comms.markNotificationRead(n.id);
    this.notifOpen.set(false);
    const dest = this.comms.resolveNotificationRoute(n);
    void this.router.navigateByUrl(dest);
  }

  closeMenus(): void {
    if (this.profileMenuOpen()) {
      this.profileMenuOpen.set(false);
    }
  }

  async signOut(): Promise<void> {
    this.profileMenuOpen.set(false);
    this.notifOpen.set(false);
    await this.sessionService.signOut();
    void this.router.navigateByUrl('/auth');
  }

  switchToSupervisor(): void {
    this.profileMenuOpen.set(false);
    this.authContext.switchRole(UserRole.SiteSupervisor);
    void this.router.navigateByUrl('/supervisor/dashboard');
  }

  switchToPM(): void {
    this.profileMenuOpen.set(false);
    this.authContext.switchRole(UserRole.ContractorPM);
    void this.router.navigateByUrl('/contractor/dashboard');
  }
}

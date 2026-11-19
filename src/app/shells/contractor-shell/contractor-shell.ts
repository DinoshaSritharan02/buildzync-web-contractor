import { Component, computed, inject, signal } from '@angular/core';
import { Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { AuthContextService } from '../../core/auth/auth-context.service';
import { UserRole } from '../../core/auth/auth.models';
import { BzIconComponent } from '../../shared/components/bz-icon/bz-icon';

export interface NavLinkItem {
  label: string;
  route: string;
  icon: string;
  badgeCount?: number;
}

export interface AppShellNotification {
  id: string;
  title: string;
  message: string;
  time: string;
  category: string;
  isRead: boolean;
  route: string;
}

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
  private readonly router = inject(Router);

  readonly mobileMenuOpen = signal(false);
  readonly notifOpen = signal(false);
  readonly profileMenuOpen = signal(false);

  readonly notifications = signal<AppShellNotification[]>([
    {
      id: 'n1',
      title: 'Tender Addendum Scope Issued',
      message: 'Addendum v2 published for Colombo Horizon Luxury Residence.',
      time: '15 mins ago',
      category: 'Tenders',
      isRead: false,
      route: '/contractor/tenders',
    },
    {
      id: 'n2',
      title: 'Milestone Claim Payment Ready',
      message: 'Owner confirmed milestone claim payment of LKR 4,500,000.',
      time: '2 hours ago',
      category: 'Finance',
      isRead: false,
      route: '/contractor/projects',
    },
    {
      id: 'n3',
      title: 'Site Delivery Receipt (GRN)',
      message: 'Site Supervisor logged GRN for 500 bags of Tokyo Super Cement.',
      time: '1 day ago',
      category: 'Site Operations',
      isRead: true,
      route: '/contractor/projects',
    },
  ]);

  readonly unreadNotificationsCount = computed(
    () => this.notifications().filter((n) => !n.isRead).length,
  );

  readonly userInitials = computed(() => {
    const raw = (this.authContext.currentUser()?.fullName || 'KP').replace(/^(Eng\.|S\.|Dr\.)\s+/i, '').trim();
    const parts = raw.split(/\s+/).filter(Boolean);
    if (parts.length >= 2) return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
    return raw.slice(0, 2).toUpperCase() || 'KP';
  });

  readonly roleBadgeLabel = computed(() => {
    const r = this.authContext.currentRole();
    if (r === UserRole.SiteSupervisor || r === UserRole.SiteEngineer) return 'Site Supervisor';
    return 'Contractor PM';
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

  readonly navItems = computed<NavLinkItem[]>(() => {
    return [
      { label: 'Contractor Dashboard', route: '/contractor/dashboard', icon: 'dashboard' },
      { label: 'Projects Portfolio', route: '/contractor/projects', icon: 'building' },
      { label: 'Tenders & Direct Req', route: '/contractor/tenders', icon: 'tender', badgeCount: 1 },
      { label: 'Company AI Vault', route: '/contractor/ai-vault', icon: 'spark' },
      { label: 'Staff Management', route: '/contractor/staff', icon: 'users' },
      { label: 'Clients', route: '/contractor/clients', icon: 'briefcase' },
    ];
  });

  markAllNotificationsRead(): void {
    this.notifications.update((list) => list.map((n) => ({ ...n, isRead: true })));
  }

  openNotification(n: AppShellNotification): void {
    this.notifications.update((list) =>
      list.map((item) => (item.id === n.id ? { ...item, isRead: true } : item)),
    );
    this.notifOpen.set(false);
    void this.router.navigateByUrl(n.route);
  }

  closeMenus(): void {
    if (this.profileMenuOpen()) {
      this.profileMenuOpen.set(false);
    }
  }

  signOut(): void {
    this.profileMenuOpen.set(false);
    this.authContext.clearSession();
    void this.router.navigateByUrl('/auth');
  }
}

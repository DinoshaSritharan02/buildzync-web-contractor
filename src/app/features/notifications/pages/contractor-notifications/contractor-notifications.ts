/**
 * BuildZync Construction Collaboration Platform
 * Milestone M6-17 — Notifications Center Component (CON-SCR-015)
 */

import { CommonModule } from '@angular/common';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { AuthContextService } from '../../../../core/auth/auth-context.service';
import { formatDateTime } from '../../../../core/formatters';
import { I18nService } from '../../../../core/i18n/i18n.service';
import { BzIconComponent } from '../../../../shared/components/bz-icon/bz-icon';
import {
  AppNotification,
  NotificationCategory,
} from '../../../../shared/models/communication.model';
import { CommunicationService } from '../../../../shared/services/communication.service';

export type NotificationFilter = 'ALL' | NotificationCategory;

@Component({
  selector: 'app-contractor-notifications',
  standalone: true,
  imports: [CommonModule, BzIconComponent],
  templateUrl: './contractor-notifications.html',
  styleUrls: ['./contractor-notifications.scss'],
})
export class ContractorNotificationsComponent implements OnInit {
  public readonly comms = inject(CommunicationService);
  public readonly auth = inject(AuthContextService);
  public readonly i18n = inject(I18nService);
  private readonly router = inject(Router);

  ngOnInit(): void {
    if (this.auth?.isAuthenticated?.()) {
      (this.comms as { loadNotifications?: () => void }).loadNotifications?.();
    }
  }

  public readonly selectedCategory = signal<NotificationFilter>('ALL');

  public readonly isPm = computed(() => this.auth.isPM());
  public readonly isSupervisor = computed(() => this.auth.isSupervisor());

  // Category filter tabs based on role
  public readonly availableCategories = computed<NotificationFilter[]>(() => {
    if (this.isSupervisor()) {
      return ['ALL', 'SiteOperations', 'Drawings', 'Chat', 'System'];
    }
    return [
      'ALL',
      'Finance',
      'Variations',
      'Tenders',
      'SiteOperations',
      'Drawings',
      'Chat',
      'System',
    ];
  });

  // Role-filtered notifications from service
  public readonly roleNotifications = computed<AppNotification[]>(() => {
    return this.comms.roleScopedNotifications();
  });

  // Filtered by selected category pill
  public readonly filteredNotifications = computed<AppNotification[]>(() => {
    const cat = this.selectedCategory();
    const list = this.roleNotifications();
    if (cat === 'ALL') {
      return list;
    }
    return list.filter((n) => n.category === cat);
  });

  public readonly unreadCount = computed<number>(() => {
    return this.roleNotifications().filter((n) => !n.isRead).length;
  });

  public selectCategory(cat: NotificationFilter): void {
    this.selectedCategory.set(cat);
  }

  public markAllRead(): void {
    this.comms.markAllNotificationsRead();
  }

  public open(notification: AppNotification): void {
    this.comms.markNotificationRead(notification.id);
    const dest = this.comms.resolveNotificationRoute(notification);
    void this.router.navigateByUrl(dest);
  }

  public formatTimestamp(iso: string): string {
    return formatDateTime(iso);
  }

  public categoryLabel(cat: NotificationFilter): string {
    switch (cat) {
      case 'ALL':
        return this.i18n.t('notifications.catAll');
      case 'Finance':
        return this.i18n.t('notifications.catFinance');
      case 'Variations':
        return this.i18n.t('notifications.catVariations');
      case 'Tenders':
        return this.i18n.t('notifications.catTenders');
      case 'SiteOperations':
        return this.i18n.t('notifications.catSiteOperations');
      case 'Drawings':
        return this.i18n.t('notifications.catDrawings');
      case 'Chat':
        return this.i18n.t('notifications.catChat');
      case 'System':
        return this.i18n.t('notifications.catSystem');
      default:
        return cat;
    }
  }

  public trackById(_index: number, n: AppNotification): string {
    return n.id;
  }
}

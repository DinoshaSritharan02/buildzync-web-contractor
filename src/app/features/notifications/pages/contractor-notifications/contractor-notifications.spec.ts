/**
 * BuildZync Construction Collaboration Platform
 * Milestone M6-17 — ContractorNotificationsComponent Unit Tests (CON-SCR-015)
 */

import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { signal, WritableSignal } from '@angular/core';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthContextService } from '../../../../core/auth/auth-context.service';
import { UserRole } from '../../../../core/auth/auth.models';
import { AppNotification } from '../../../../shared/models/communication.model';
import { CommunicationService } from '../../../../shared/services/communication.service';
import { ContractorNotificationsComponent } from './contractor-notifications';

describe('ContractorNotificationsComponent', () => {
  let component: ContractorNotificationsComponent;
  let fixture: ComponentFixture<ContractorNotificationsComponent>;
  let routerMock: { navigateByUrl: ReturnType<typeof vi.fn> };
  let authMock: {
    isPM: WritableSignal<boolean>;
    isSupervisor: WritableSignal<boolean>;
    currentRole: WritableSignal<UserRole>;
  };
  let commsMock: {
    roleScopedNotifications: WritableSignal<AppNotification[]>;
    unreadCount: WritableSignal<number>;
    markNotificationRead: ReturnType<typeof vi.fn>;
    markAllNotificationsRead: ReturnType<typeof vi.fn>;
    resolveNotificationRoute: ReturnType<typeof vi.fn>;
  };

  const sampleNotifications: AppNotification[] = [
    {
      id: 'notif-1',
      targetRole: 'ContractorPM',
      projectId: 'proj-active-001',
      title: 'Payment Claim Remittance Received',
      message: 'Owner submitted external payment for CLM-002.',
      time: '10 mins ago',
      timestamp: '2026-11-22T10:00:00Z',
      category: 'Finance',
      isRead: false,
      route: '/contractor/projects/proj-active-001?tab=finance',
    },
    {
      id: 'notif-2',
      targetRole: 'ContractorPM',
      projectId: 'proj-active-001',
      title: 'Variation VO-001 Approved',
      message: 'Terrace waterproofing upgrade authorized.',
      time: '1 hour ago',
      timestamp: '2026-11-22T09:00:00Z',
      category: 'Variations',
      isRead: false,
      route: '/contractor/projects/proj-active-001?tab=variations',
    },
    {
      id: 'notif-3',
      targetRole: 'SiteSupervisor',
      projectId: 'proj-active-001',
      title: 'Drawing STR-002 Rev C Released',
      message: 'Perimeter retaining wall detail approved for construction.',
      time: '2 hours ago',
      timestamp: '2026-11-22T08:00:00Z',
      category: 'Drawings',
      isRead: true,
      route: '/supervisor/sites/proj-active-001?tab=drawings',
    },
  ];

  beforeEach(async () => {
    routerMock = {
      navigateByUrl: vi.fn().mockResolvedValue(true),
    };

    authMock = {
      isPM: signal(true),
      isSupervisor: signal(false),
      currentRole: signal(UserRole.ContractorPM),
    };

    commsMock = {
      roleScopedNotifications: signal(sampleNotifications),
      unreadCount: signal(2),
      markNotificationRead: vi.fn(),
      markAllNotificationsRead: vi.fn(),
      resolveNotificationRoute: vi.fn().mockImplementation((n: AppNotification) => n.route),
    };

    await TestBed.configureTestingModule({
      imports: [ContractorNotificationsComponent],
      providers: [
        { provide: Router, useValue: routerMock },
        { provide: AuthContextService, useValue: authMock },
        { provide: CommunicationService, useValue: commsMock },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(ContractorNotificationsComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create and render Notifications Center title', () => {
    expect(component).toBeTruthy();
    const compiled = fixture.nativeElement as HTMLElement;
    expect(compiled.querySelector('.bz-page-title')?.textContent).toContain('Notifications Center');
  });

  it('should display unread counter badge when unreadCount > 0', () => {
    const compiled = fixture.nativeElement as HTMLElement;
    const badge = compiled.querySelector('.unread-counter-badge');
    expect(badge).toBeTruthy();
    expect(badge?.textContent).toContain('2 Unread');
  });

  it('should show PM command role pill when user is Contractor PM', () => {
    const compiled = fixture.nativeElement as HTMLElement;
    const pill = compiled.querySelector('.pm-pill');
    expect(pill).toBeTruthy();
    expect(pill?.textContent).toContain('Contractor PM Commercial');
  });

  it('should show Supervisor role pill when user is Site Supervisor', () => {
    authMock.isPM.set(false);
    authMock.isSupervisor.set(true);
    authMock.currentRole.set(UserRole.SiteSupervisor);
    fixture.detectChanges();

    const compiled = fixture.nativeElement as HTMLElement;
    const pill = compiled.querySelector('.supervisor-pill');
    expect(pill).toBeTruthy();
    expect(pill?.textContent).toContain('Zero Commercial');
  });

  it('should exclude commercial categories for Site Supervisor', () => {
    authMock.isPM.set(false);
    authMock.isSupervisor.set(true);
    fixture.detectChanges();

    const categories = component.availableCategories();
    expect(categories).not.toContain('Finance');
    expect(categories).not.toContain('Variations');
    expect(categories).not.toContain('Tenders');
    expect(categories).toContain('SiteOperations');
    expect(categories).toContain('Drawings');
  });

  it('should filter notifications when clicking category pills', () => {
    expect(component.filteredNotifications().length).toBe(3);

    component.selectCategory('Finance');
    expect(component.filteredNotifications().length).toBe(1);
    expect(component.filteredNotifications()[0].title).toContain('Payment Claim');

    component.selectCategory('Drawings');
    expect(component.filteredNotifications().length).toBe(1);
    expect(component.filteredNotifications()[0].title).toContain('Drawing STR-002');
  });

  it('should call markAllNotificationsRead when clicking Mark All Read', () => {
    const compiled = fixture.nativeElement as HTMLElement;
    const markAllBtn = compiled.querySelector('.bz-btn-secondary') as HTMLButtonElement;
    markAllBtn.click();
    expect(commsMock.markAllNotificationsRead).toHaveBeenCalled();
  });

  it('should mark notification read and navigate when Open button is clicked', () => {
    const notif = sampleNotifications[0];
    component.open(notif);

    expect(commsMock.markNotificationRead).toHaveBeenCalledWith(notif.id);
    expect(commsMock.resolveNotificationRoute).toHaveBeenCalledWith(notif);
    expect(routerMock.navigateByUrl).toHaveBeenCalledWith(notif.route);
  });

  it('should display empty state when filter matches no notifications', () => {
    component.selectCategory('System');
    fixture.detectChanges();

    const compiled = fixture.nativeElement as HTMLElement;
    expect(compiled.querySelector('.notifications-empty-state')).toBeTruthy();
    expect(compiled.textContent).toContain('No notifications in this category');
  });
});

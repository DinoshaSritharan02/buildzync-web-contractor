import { SEEDED_CHAT_MESSAGES, SEEDED_NOTIFICATIONS } from '../../../testing/fixtures/communication.fixture';
/**
 * BuildZync Construction Collaboration Platform
 * Milestone M6-17 — CommunicationService Unit Tests
 */

import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthContextService } from '../../core/auth/auth-context.service';
import { UserRole } from '../../core/auth/auth.models';
import { CommunicationService } from './communication.service';
import { ChatMessage, SendMessageDto } from '../models/communication.model';

describe('CommunicationService', () => {
  let service: CommunicationService;
  let authContextMock: {
    isAuthenticated: ReturnType<typeof vi.fn>;
    hasProjectAccess: ReturnType<typeof vi.fn>;
    isPM: ReturnType<typeof vi.fn>;
    isSupervisor: ReturnType<typeof vi.fn>;
    currentRole: ReturnType<typeof vi.fn>;
    currentUser: ReturnType<typeof vi.fn>;
  };

  beforeEach(() => {
    authContextMock = {
      isAuthenticated: vi.fn().mockReturnValue(true),
      hasProjectAccess: vi.fn().mockReturnValue(true),
      isPM: vi.fn().mockReturnValue(true),
      isSupervisor: vi.fn().mockReturnValue(false),
      currentRole: vi.fn().mockReturnValue(UserRole.ContractorPM),
      currentUser: vi.fn().mockReturnValue({
        id: 'user-pm-001',
        fullName: 'Kasun Perera',
        email: 'kasun@apex.lk',
        role: UserRole.ContractorPM,
      }),
    };

    TestBed.configureTestingModule({
      providers: [
        CommunicationService,
        { provide: AuthContextService, useValue: authContextMock },
      ],
    });

    service = TestBed.inject(CommunicationService);
    service.hydrateForTesting(SEEDED_CHAT_MESSAGES, SEEDED_NOTIFICATIONS);
  });

  it('should be created and initialized with seed data', () => {
    expect(service).toBeTruthy();
    expect(service.messages().length).toBeGreaterThan(0);
    expect(service.notifications().length).toBeGreaterThan(0);
    expect(service.activeChannel()).toBe('OwnerContractor');
    expect(service.activeReadLang()).toBe('Original');
  });

  describe('Channel Access and Permissions', () => {
    it('should allow PM to access OwnerContractor channel', () => {
      authContextMock.isPM.mockReturnValue(true);
      expect(service.canAccessChannel('OwnerContractor')).toBe(true);
      expect(service.canAccessChannel('InternalTeam')).toBe(true);
    });

    it('should forbid Site Supervisor from accessing OwnerContractor channel', () => {
      authContextMock.isPM.mockReturnValue(false);
      authContextMock.isSupervisor.mockReturnValue(true);
      expect(service.canAccessChannel('OwnerContractor')).toBe(false);
      expect(service.canAccessChannel('InternalTeam')).toBe(true);
    });
  });

  describe('sendMessage', () => {
    it('should reject message if user is not authenticated', () => {
      authContextMock.isAuthenticated.mockReturnValue(false);
      const res = service.sendMessage({
        projectId: 'proj-active-001',
        channel: 'OwnerContractor',
        text: 'Test message',
      });
      expect(res.ok).toBe(false);
      expect(res.error).toContain('authenticated');
    });

    it('should reject message if project access is denied', () => {
      authContextMock.hasProjectAccess.mockReturnValue(false);
      const res = service.sendMessage({
        projectId: 'proj-unassigned-999',
        channel: 'OwnerContractor',
        text: 'Hello',
      });
      expect(res.ok).toBe(false);
      expect(res.error).toContain('Access denied');
      expect(res.error).toContain('proj-unassigned-999');
    });

    it('should reject message if channel access is denied for role', () => {
      authContextMock.isPM.mockReturnValue(false);
      authContextMock.isSupervisor.mockReturnValue(true);
      authContextMock.currentRole.mockReturnValue(UserRole.SiteSupervisor);

      const res = service.sendMessage({
        projectId: 'proj-active-001',
        channel: 'OwnerContractor',
        text: 'Supervisor attempting unauthorized direct chat with owner',
      });
      expect(res.ok).toBe(false);
      expect(res.error).toContain('forbidden');
    });

    it('should reject empty or whitespace message', () => {
      const resEmpty = service.sendMessage({
        projectId: 'proj-active-001',
        channel: 'OwnerContractor',
        text: '',
      });
      expect(resEmpty.ok).toBe(false);
      expect(resEmpty.error).toContain('empty');

      const resSpaces = service.sendMessage({
        projectId: 'proj-active-001',
        channel: 'OwnerContractor',
        text: '   ',
      });
      expect(resSpaces.ok).toBe(false);
      expect(resSpaces.error).toContain('empty');
    });

    it('should send valid message and append to state', () => {
      const initialCount = service.messages().length;
      const dto: SendMessageDto = {
        projectId: 'proj-active-001',
        channel: 'OwnerContractor',
        text: 'Inspections completed for 2nd floor columns.',
      };

      const res = service.sendMessage(dto);
      expect(res.ok).toBe(true);
      expect(res.data).toBeDefined();
      expect(res.data?.text).toBe(dto.text);
      expect(res.data?.senderName).toBe('Kasun Perera');
      expect(service.messages().length).toBe(initialCount + 1);

      const lastMsg = service.messages()[service.messages().length - 1];
      expect(lastMsg.text).toBe(dto.text);
      expect(lastMsg.translations?.EN).toBe(dto.text);
    });

    it('should detect Tamil script and populate translations', () => {
      const dto: SendMessageDto = {
        projectId: 'proj-active-001',
        channel: 'InternalTeam',
        text: 'தளத்தில் வேலை தொடங்கியது',
      };

      const res = service.sendMessage(dto);
      expect(res.ok).toBe(true);
      expect(res.data?.originalLanguage).toBe('ta');
      expect(res.data?.translations?.['தமிழ்']).toBe('தளத்தில் வேலை தொடங்கியது');
      expect(res.data?.translations?.EN).toContain('தளத்தில் வேலை தொடங்கியது');
    });

    it('should detect Sinhala script and populate translations', () => {
      const dto: SendMessageDto = {
        projectId: 'proj-active-001',
        channel: 'InternalTeam',
        text: 'වැඩ ආරම්භ කර ඇත',
      };

      const res = service.sendMessage(dto);
      expect(res.ok).toBe(true);
      expect(res.data?.originalLanguage).toBe('si');
      expect(res.data?.translations?.['සිංහල']).toBe('වැඩ ආරම්භ කර ඇත');
      expect(res.data?.translations?.EN).toContain('වැඩ ආරම්භ කර ඇත');
    });
  });

  describe('formalizeDraft (Human Review Invariant)', () => {
    it('should formalize message draft for OwnerContractor channel without sending', () => {
      const initialCount = service.messages().length;
      const rawDraft = 'tile samples are in the office';

      const formalized = service.formalizeDraft(rawDraft, 'OwnerContractor');

      expect(formalized).toContain('Site Update: tile samples are in the office');
      expect(formalized).toContain('drawing specifications');
      // Invariant: drafting DOES NOT send the message
      expect(service.messages().length).toBe(initialCount);
    });

    it('should format message draft for InternalTeam channel without sending', () => {
      const initialCount = service.messages().length;
      const rawDraft = 'deliveries arriving at 2pm';

      const formalized = service.formalizeDraft(rawDraft, 'InternalTeam');

      expect(formalized).toBe('[Site Coordination] deliveries arriving at 2pm');
      expect(service.messages().length).toBe(initialCount);
    });

    it('should handle empty draft string cleanly', () => {
      expect(service.formalizeDraft('', 'OwnerContractor')).toBe('');
      expect(service.formalizeDraft('   ', 'InternalTeam')).toBe('');
    });
  });

  describe('translateMessage (Translation Preview & Original Preservation)', () => {
    it('should return original text when reading in Original mode', () => {
      const msg: ChatMessage = {
        id: 'test-m1',
        projectId: 'proj-active-001',
        channel: 'InternalTeam',
        senderId: 'sup-1',
        senderName: 'Sunil',
        senderRole: 'SiteSupervisor',
        text: 'Original raw site text',
        originalLanguage: 'en',
        timestamp: '2026-11-22T08:00:00Z',
        translations: {
          Original: 'Original raw site text',
          EN: 'English version',
          'தமிழ்': 'தமிழ் பதிப்பு',
          'සිංහල': 'සිංහල සංස්කරණය',
        },
      };

      expect(service.translateMessage(msg, 'Original')).toBe('Original raw site text');
      expect(service.translateMessage(msg, 'EN')).toBe('English version');
      expect(service.translateMessage(msg, 'தமிழ்')).toBe('தமிழ் பதிப்பு');
      expect(service.translateMessage(msg, 'සිංහල')).toBe('සිංහල සංස්කරණය');
    });
  });

  describe('Role-Scoped Notifications & RBAC Deep Links', () => {
    it('should filter notifications strictly for Contractor PM', () => {
      authContextMock.currentRole.mockReturnValue(UserRole.ContractorPM);
      const pmNotifs = service.roleScopedNotifications();
      expect(pmNotifs.length).toBeGreaterThan(0);
      expect(pmNotifs.some((n) => n.category === 'Finance')).toBe(true);
      expect(pmNotifs.some((n) => n.category === 'Variations')).toBe(true);
      // Supervisor-only notifications should not be visible to PM
      expect(pmNotifs.some((n) => n.targetRole === 'SiteSupervisor')).toBe(false);
    });

    it('should filter notifications strictly for Site Supervisor (Zero Commercial Data)', () => {
      authContextMock.currentRole.mockReturnValue(UserRole.SiteSupervisor);
      authContextMock.isSupervisor.mockReturnValue(true);
      authContextMock.isPM.mockReturnValue(false);

      const supNotifs = service.roleScopedNotifications();
      expect(supNotifs.length).toBeGreaterThan(0);
      // Supervisor should NOT receive Finance or Variations notifications
      expect(supNotifs.some((n) => n.targetRole === 'ContractorPM')).toBe(false);
      expect(supNotifs.some((n) => n.category === 'Finance')).toBe(false);
    });

    it('should mark an individual notification as read', () => {
      const first = service.notifications()[0];
      const initialRead = first.isRead;

      service.markNotificationRead(first.id);

      const updated = service.notifications().find((n) => n.id === first.id);
      expect(updated?.isRead).toBe(true);
    });

    it('should mark all role-scoped notifications as read', () => {
      authContextMock.currentRole.mockReturnValue(UserRole.ContractorPM);

      service.markAllNotificationsRead();

      const unread = service.roleScopedNotifications().filter((n) => !n.isRead);
      expect(unread.length).toBe(0);
      expect(service.unreadCount()).toBe(0);
    });

    it('should protect Site Supervisor from commercial deep link redirection', () => {
      authContextMock.isSupervisor.mockReturnValue(true);
      authContextMock.isPM.mockReturnValue(false);

      const commercialNotif = {
        id: 'n-comm',
        targetRole: 'ContractorPM' as const,
        projectId: 'proj-active-001',
        title: 'Payment Claim',
        message: 'Claim paid',
        time: 'now',
        timestamp: '2026-11-22T00:00:00Z',
        category: 'Finance' as const,
        isRead: false,
        route: '/contractor/projects/proj-active-001?tab=finance',
      };

      const resolved = service.resolveNotificationRoute(commercialNotif);
      // Must not route supervisor into finance tab
      expect(resolved).not.toContain('tab=finance');
      expect(resolved).toBe('/supervisor/sites/proj-active-001?tab=tasks');
    });

    it('should allow Contractor PM to route directly to commercial screens', () => {
      authContextMock.isSupervisor.mockReturnValue(false);
      authContextMock.isPM.mockReturnValue(true);

      const commercialNotif = {
        id: 'n-comm',
        targetRole: 'ContractorPM' as const,
        projectId: 'proj-active-001',
        title: 'Payment Claim',
        message: 'Claim paid',
        time: 'now',
        timestamp: '2026-11-22T00:00:00Z',
        category: 'Finance' as const,
        isRead: false,
        route: '/contractor/projects/proj-active-001?tab=finance',
      };

      const resolved = service.resolveNotificationRoute(commercialNotif);
      expect(resolved).toBe('/contractor/projects/proj-active-001?tab=finance');
    });
  });
});

/**
 * BuildZync Construction Collaboration Platform
 * Milestone M6-17 — ProjectChatDrawerComponent Unit Tests
 */

import { ComponentFixture, TestBed } from '@angular/core/testing';
import { signal, WritableSignal } from '@angular/core';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthContextService } from '../../../../core/auth/auth-context.service';
import { UserRole } from '../../../../core/auth/auth.models';
import { CommunicationService } from '../../../../shared/services/communication.service';
import { ProjectChatDrawerComponent } from './project-chat-drawer';

describe('ProjectChatDrawerComponent', () => {
  let component: ProjectChatDrawerComponent;
  let fixture: ComponentFixture<ProjectChatDrawerComponent>;
  let authMock: {
    isPM: WritableSignal<boolean>;
    isSupervisor: WritableSignal<boolean>;
    isAuthenticated: WritableSignal<boolean>;
    hasProjectAccess: ReturnType<typeof vi.fn>;
    currentRole: WritableSignal<UserRole>;
    currentUser: WritableSignal<any>;
  };
  let commsMock: {
    messages: ReturnType<typeof vi.fn>;
    getProjectMessages: ReturnType<typeof vi.fn>;
    sendMessage: ReturnType<typeof vi.fn>;
    formalizeDraft: ReturnType<typeof vi.fn>;
    translateMessage: ReturnType<typeof vi.fn>;
    canAccessChannel: ReturnType<typeof vi.fn>;
  };

  const sampleMessages = [
    {
      id: 'm1',
      projectId: 'proj-active-001',
      channel: 'OwnerContractor' as const,
      senderId: 'user-owner',
      senderName: 'Dr. Priyantha Silva',
      senderRole: 'ProjectOwner' as const,
      text: 'Have the tiles arrived?',
      originalLanguage: 'en' as const,
      timestamp: '2026-11-20T09:30:00Z',
      translations: {
        Original: 'Have the tiles arrived?',
        EN: 'Have the tiles arrived?',
        'தமிழ்': 'ஓடுகள் வந்துவிட்டனவா?',
        'සිංහල': 'ටයිල් පැමිණ තිබේද?',
      },
    },
    {
      id: 'm2',
      projectId: 'proj-active-001',
      channel: 'OwnerContractor' as const,
      senderId: 'user-pm',
      senderName: 'Kasun Perera',
      senderRole: 'ContractorPM' as const,
      text: 'Yes, samples are at the office.',
      originalLanguage: 'en' as const,
      timestamp: '2026-11-20T09:40:00Z',
      translations: {
        Original: 'Yes, samples are at the office.',
        EN: 'Yes, samples are at the office.',
        'தமிழ்': 'ஆம், மாதிரிகள் அலுவலகத்தில் உள்ளன.',
        'සිංහල': 'ඔව්, සාම්පල කාර්යාලයේ ඇත.',
      },
    },
  ];

  beforeEach(async () => {
    authMock = {
      isPM: signal(true),
      isSupervisor: signal(false),
      isAuthenticated: signal(true),
      hasProjectAccess: vi.fn().mockReturnValue(true),
      currentRole: signal(UserRole.ContractorPM),
      currentUser: signal({
        id: 'user-pm-001',
        fullName: 'Kasun Perera',
        role: UserRole.ContractorPM,
      }),
    };

    commsMock = {
      messages: vi.fn().mockReturnValue(sampleMessages),
      getProjectMessages: vi.fn().mockReturnValue(sampleMessages),
      sendMessage: vi.fn().mockReturnValue({ ok: true, data: sampleMessages[0] }),
      formalizeDraft: vi
        .fn()
        .mockImplementation((text: string) => `Site Update: ${text}. Work is proceeding per approved milestone schedule.`),
      translateMessage: vi
        .fn()
        .mockImplementation((msg: any, lang: string) => msg.translations?.[lang] || `[${lang}] ${msg.text}`),
      canAccessChannel: vi.fn().mockReturnValue(true),
    };

    await TestBed.configureTestingModule({
      imports: [ProjectChatDrawerComponent],
      providers: [
        { provide: AuthContextService, useValue: authMock },
        { provide: CommunicationService, useValue: commsMock },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(ProjectChatDrawerComponent);
    component = fixture.componentInstance;
    fixture.componentRef.setInput('projectId', 'proj-active-001');
    fixture.componentRef.setInput('isOpen', true);
    fixture.detectChanges();
  });

  it('should create the drawer and render header when isOpen is true', () => {
    expect(component).toBeTruthy();
    const compiled = fixture.nativeElement as HTMLElement;
    expect(compiled.querySelector('.bz-chat-drawer')).toBeTruthy();
    expect(compiled.querySelector('.drawer-title')?.textContent).toContain('Project Communication');
    expect(compiled.querySelector('.drawer-subtitle')?.textContent).toContain('Active Site Channel');
  });

  it('should not render drawer in DOM when isOpen is false', () => {
    fixture.componentRef.setInput('isOpen', false);
    fixture.detectChanges();
    const compiled = fixture.nativeElement as HTMLElement;
    expect(compiled.querySelector('.bz-chat-drawer')).toBeNull();
  });

  it('should emit closeDrawer output when close button is clicked', () => {
    let closed = false;
    component.closeDrawer.subscribe(() => {
      closed = true;
    });

    const closeBtn = fixture.nativeElement.querySelector('.bz-drawer-close-btn') as HTMLButtonElement;
    closeBtn.click();
    expect(closed).toBe(true);
  });

  describe('Channel Switching & RBAC Isolation', () => {
    it('should show Owner–Contractor tab for Contractor PM', () => {
      authMock.isPM.set(true);
      fixture.detectChanges();
      const compiled = fixture.nativeElement as HTMLElement;
      const tabs = compiled.querySelectorAll('.channel-tab-btn');
      expect(tabs.length).toBe(2);
      expect(tabs[0].textContent).toContain('Owner');
    });

    it('should hide Owner–Contractor channel from Site Supervisor', () => {
      authMock.isPM.set(false);
      authMock.isSupervisor.set(true);
      fixture.detectChanges();

      expect(component.activeChannel()).toBe('InternalTeam');
      const compiled = fixture.nativeElement as HTMLElement;
      const tabs = compiled.querySelectorAll('.channel-tab-btn');
      expect(tabs.length).toBe(1);
      expect(tabs[0].textContent).toContain('Internal Site Team');
    });

    it('should allow PM to switch channels', () => {
      component.selectChannel('InternalTeam');
      expect(component.selectedChannel()).toBe('InternalTeam');

      component.selectChannel('OwnerContractor');
      expect(component.selectedChannel()).toBe('OwnerContractor');
    });

    it('should not allow Site Supervisor to switch to OwnerContractor', () => {
      authMock.isPM.set(false);
      component.selectChannel('OwnerContractor');
      expect(component.activeChannel()).toBe('InternalTeam');
    });
  });

  describe('Trilingual Reading & Translation Preview', () => {
    it('should switch reading language and show translation preview banner', () => {
      component.setReadLang('தமிழ்');
      fixture.detectChanges();

      expect(component.readLang()).toBe('தமிழ்');
      const compiled = fixture.nativeElement as HTMLElement;
      const previewBanner = compiled.querySelector('.translation-preview-banner');
      expect(previewBanner).toBeTruthy();
      expect(previewBanner?.textContent).toContain('Translated to தமிழ்');
    });

    it('should hide translation preview banner when reading in Original', () => {
      component.setReadLang('Original');
      fixture.detectChanges();

      const compiled = fixture.nativeElement as HTMLElement;
      const previewBanner = compiled.querySelector('.translation-preview-banner');
      expect(previewBanner).toBeNull();
    });
  });

  describe('AI Formalize Draft & Human Review Safeguard', () => {
    it('should formalize message draft without auto-sending', () => {
      component.draftText.set('tiles ready on site');
      component.formalizeDraft();

      expect(commsMock.formalizeDraft).toHaveBeenCalledWith('tiles ready on site', 'OwnerContractor');
      expect(component.draftText()).toContain('Site Update: tiles ready on site');
      // Critical Invariant: sendMessage was NOT called
      expect(commsMock.sendMessage).not.toHaveBeenCalled();
    });

    it('should show error if trying to formalize empty draft', () => {
      component.draftText.set('');
      component.formalizeDraft();
      expect(component.errorMessage()).toContain('Enter draft text');
    });
  });

  describe('Voice Recording Toggle', () => {
    it('should toggle voice recording state and provide draft simulation on stop', () => {
      expect(component.isRecordingVoice()).toBe(false);

      // Start recording
      component.toggleVoice();
      expect(component.isRecordingVoice()).toBe(true);

      // Stop recording
      component.toggleVoice();
      expect(component.isRecordingVoice()).toBe(false);
      expect(component.draftText().length).toBeGreaterThan(0);
    });
  });

  describe('Message Send Action', () => {
    it('should send message and clear draft input on success', () => {
      component.draftText.set('New column rebar completed.');
      component.sendMessage();

      expect(commsMock.sendMessage).toHaveBeenCalledWith({
        projectId: 'proj-active-001',
        channel: 'OwnerContractor',
        text: 'New column rebar completed.',
      });
      expect(component.draftText()).toBe('');
      expect(component.errorMessage()).toBe('');
    });

    it('should display error when sending empty message', () => {
      component.draftText.set('   ');
      component.sendMessage();

      expect(component.errorMessage()).toContain('cannot be empty');
      expect(commsMock.sendMessage).not.toHaveBeenCalled();
    });

    it('should display error if service returns failure', () => {
      commsMock.sendMessage.mockReturnValueOnce({
        ok: false,
        error: 'Network failure or access denied.',
      });

      component.draftText.set('Valid message');
      component.sendMessage();

      expect(component.errorMessage()).toBe('Network failure or access denied.');
      expect(component.draftText()).toBe('Valid message'); // draft preserved on error
    });

    it('should send message when Enter key is pressed without Shift', () => {
      component.draftText.set('Enter key message');
      const event = new KeyboardEvent('keydown', { key: 'Enter', shiftKey: false });
      const preventDefaultSpy = vi.spyOn(event, 'preventDefault');

      component.onKeydown(event);

      expect(preventDefaultSpy).toHaveBeenCalled();
      expect(commsMock.sendMessage).toHaveBeenCalledWith({
        projectId: 'proj-active-001',
        channel: 'OwnerContractor',
        text: 'Enter key message',
      });
    });

    it('should allow newline when Shift+Enter is pressed', () => {
      component.draftText.set('First line');
      const event = new KeyboardEvent('keydown', { key: 'Enter', shiftKey: true });
      const preventDefaultSpy = vi.spyOn(event, 'preventDefault');

      component.onKeydown(event);

      expect(preventDefaultSpy).not.toHaveBeenCalled();
      expect(commsMock.sendMessage).not.toHaveBeenCalled();
    });
  });
});

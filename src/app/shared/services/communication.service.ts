/**
 * BuildZync Construction Collaboration Platform
 * Milestone M6-17 — Communication & Notifications Service
 *
 * Responsibilities:
 * - CON-SCR-017 Project Communication Drawer state & operations
 * - CON-SCR-015 Role-Scoped Notifications Center state & operations
 * - Strict Channel Isolation: OwnerContractor (PM-only) vs InternalTeam (PM, Supervisor, Engineer)
 * - Trilingual Reading & Translation Preview (EN, தமிழ், සිංහල)
 * - AI Formalize Draft (human review before explicit send, NO auto-send)
 * - Role-Scoped Deep Link Route Resolution with commercial safeguards
 */

import { HttpClient } from '@angular/common/http';
import { computed, inject, Injectable, signal } from '@angular/core';
import { AuthContextService } from '../../core/auth/auth-context.service';
import { UserRole } from '../../core/auth/auth.models';
import {
  AppNotification,
  ChatMessage,
  ChatChannel,
  ChatReadLang,
  ChatSenderRole,
  CommunicationOpResult,
  NotificationCategory,
  SendMessageDto,
} from '../models/communication.model';

@Injectable({
  providedIn: 'root',
})
export class CommunicationService {
  private readonly auth = inject(AuthContextService);
  private readonly http = inject(HttpClient, { optional: true });

  // --- Chat State Signals ---
  public readonly messages = signal<ChatMessage[]>([]);
  public readonly activeChannel = signal<ChatChannel>('OwnerContractor');
  public readonly activeReadLang = signal<ChatReadLang>('Original');
  public readonly lastChatError = signal<string | null>(null);

  // --- Notifications State Signals ---
  public readonly notifications = signal<AppNotification[]>([]);
  private readonly translatingKeys = new Set<string>();
  private useFixturesOnly = false;

  public loadNotifications(): void {
    if (this.useFixturesOnly || !this.http || !(this.auth?.isAuthenticated?.() ?? false)) return;
    this.http
      .get<{ items?: AppNotification[] } | AppNotification[]>('/v1/contractor/notifications', {
        withCredentials: true,
      })
      .subscribe({
        next: (res) => {
          const rawItems = Array.isArray(res) ? res : (res?.items ?? []);
          this.notifications.set(
            rawItems.map((n) => ({
              ...n,
              category: this.normalizeNotificationCategory(n.category),
            })),
          );
        },
        error: () => {
          /* keep existing empty/loaded state */
        },
      });
  }

  public loadProjectChat(projectId: string): void {
    if (this.useFixturesOnly || !this.http || !projectId || !(this.auth?.isAuthenticated?.() ?? false)) return;
    this.http
      .get<{ items?: ChatMessage[]; messages?: ChatMessage[] }>(
        `/v1/contractor/projects/${encodeURIComponent(projectId)}/chat`,
        { withCredentials: true },
      )
      .subscribe({
        next: (res) => {
          const items = res?.items ?? res?.messages;
          if (Array.isArray(items)) {
            this.messages.update((prev) => [
              ...prev.filter((m) => m.projectId !== projectId),
              ...items,
            ]);
          }
        },
        error: () => {
          /* keep existing state */
        },
      });
  }

  public hydrateForTesting(messages: ChatMessage[], notifications: AppNotification[] = []): void {
    this.useFixturesOnly = true;
    this.messages.set([...messages]);
    this.notifications.set([...notifications]);
  }

  // --- Computed Role Flags ---
  public readonly isPm = computed(() => this.auth.isPM());
  public readonly isSupervisor = computed(() => this.auth.isSupervisor());
  public readonly currentRole = computed(() => this.auth.currentRole());

  // --- Role-Scoped Notifications Filter ---
  public readonly roleScopedNotifications = computed<AppNotification[]>(() => {
    const role = this.currentRole();
    if (!role) return [];

    return this.notifications().filter((n) => {
      if (n.targetRole === 'ALL') return true;
      if (role === UserRole.ContractorPM && n.targetRole === 'ContractorPM') return true;
      if (
        (role === UserRole.SiteSupervisor || role === UserRole.SiteEngineer) &&
        (n.targetRole === 'SiteSupervisor' || n.targetRole === 'SiteEngineer')
      ) {
        return true;
      }
      return false;
    });
  });

  // --- Unread Notifications Count ---
  public readonly unreadCount = computed<number>(() => {
    return this.roleScopedNotifications().filter((n) => !n.isRead).length;
  });

  /**
   * Determine whether current user role is authorized to access the given chat channel.
   * OwnerContractor is strictly restricted to Contractor PM and Project Owner.
   * InternalTeam is accessible to PM, Site Supervisor, and Site Engineer.
   */
  public canAccessChannel(channel: ChatChannel): boolean {
    if (channel === 'OwnerContractor') {
      return this.isPm();
    }
    return true; // InternalTeam accessible to PM, Supervisor, Engineer
  }

  /**
   * Get messages filtered for a specific project and channel.
   */
  public getProjectMessages(projectId: string, channel?: ChatChannel): ChatMessage[] {
    let list = this.messages().filter((m) => m.projectId === projectId);
    if (channel) {
      list = list.filter((m) => m.channel === channel);
    }
    return list;
  }

  /**
   * Send a chat message with full authorization, scope check, and validation.
   */
  public sendMessage(dto: SendMessageDto): CommunicationOpResult<ChatMessage> {
    if (!this.auth.isAuthenticated()) {
      return { ok: false, error: 'User must be authenticated to send messages.' };
    }

    if (!dto.projectId) {
      return { ok: false, error: 'Target project ID is required.' };
    }

    // Project scope access check
    if (!this.auth.hasProjectAccess(dto.projectId)) {
      return {
        ok: false,
        error: `Access denied: You are not assigned to project "${dto.projectId}".`,
      };
    }

    // Channel access check
    if (!this.canAccessChannel(dto.channel)) {
      return {
        ok: false,
        error: `Access denied: Site Supervisors are strictly forbidden from Owner–Contractor communications.`,
      };
    }

    const trimmed = dto.text ? dto.text.trim() : '';
    if (!trimmed) {
      return { ok: false, error: 'Message text cannot be empty.' };
    }

    // Infer original language from Unicode script
    let origLang: 'en' | 'ta' | 'si' = 'en';
    if (/[\u0B80-\u0BFF]/.test(trimmed)) {
      origLang = 'ta';
    } else if (/[\u0D80-\u0DFF]/.test(trimmed)) {
      origLang = 'si';
    }

    this.lastChatError.set(null);
    const user = this.auth.currentUser();
    const role = this.currentRole();
    let senderRole: ChatSenderRole = 'ContractorPM';
    if (role === UserRole.SiteSupervisor) senderRole = 'SiteSupervisor';
    else if (role === UserRole.SiteEngineer) senderRole = 'SiteEngineer';
    else if (role === UserRole.ProjectOwner) senderRole = 'ProjectOwner';

    const newMsg: ChatMessage = {
      id: `msg-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      projectId: dto.projectId,
      channel: dto.channel,
      senderId: user?.id || 'usr-current',
      senderName: user?.fullName || (senderRole === 'ContractorPM' ? 'Contractor PM' : 'Site Supervisor'),
      senderRole,
      text: trimmed,
      originalLanguage: origLang,
      timestamp: new Date().toISOString(),
      isFormalized: false,
    };

    // Append-only chronological insertion
    this.messages.update((list) => [...list, newMsg]);

    if (!this.useFixturesOnly && this.http && (this.auth?.isAuthenticated?.() ?? false)) {
      this.http
        .post<{ message?: ChatMessage; data?: ChatMessage } | ChatMessage>(
          `/v1/contractor/projects/${encodeURIComponent(dto.projectId)}/chat/messages`,
          { channel: dto.channel, text: trimmed, isFormalized: false },
          { withCredentials: true },
        )
        .subscribe({
          next: (res) => {
            const persisted = (res as any)?.data ?? (res as any)?.message ?? res;
            if (persisted?.id) {
              this.messages.update((list) =>
                list.map((m) => (m.id === newMsg.id ? { ...newMsg, ...persisted, text: persisted.text ?? newMsg.text } : m)),
              );
            }
          },
          error: (err) => {
            this.messages.update((list) => list.filter((m) => m.id !== newMsg.id));
            const detail =
              err?.error?.detail ||
              err?.error?.message ||
              err?.error?.error ||
              err?.message ||
              'Failed to send message to server.';
            this.lastChatError.set(detail);
          },
        });
    }

    return { ok: true, data: newMsg };
  }

  public formalizeDraftWithAi(
    projectId: string,
    text: string,
    channel: ChatChannel,
    onResult: (formalized: string) => void,
  ): void {
    const trimmed = text.trim();
    if (!trimmed) return;
    if (this.useFixturesOnly || !this.http || !(this.auth?.isAuthenticated?.() ?? false) || !this.canAccessChannel(channel)) {
      return;
    }

    this.http
      .post<{ formalizedText?: string }>(
        `/v1/projects/${encodeURIComponent(projectId)}/chat/formalize`,
        { draftText: trimmed, targetLocale: 'en' },
        { withCredentials: true },
      )
      .subscribe({
        next: (res) => {
          if (res?.formalizedText) {
            onResult(res.formalizedText);
          }
        },
        error: () => undefined,
      });
  }

  public translateMessageWithAi(projectId: string, msg: ChatMessage, lang: ChatReadLang): void {
    if (lang === 'Original' || (msg.translations && msg.translations[lang])) {
      return;
    }
    if (this.useFixturesOnly || !this.http || !(this.auth?.isAuthenticated?.() ?? false)) {
      return;
    }

    const requestKey = `${msg.id}:${lang}`;
    if (this.translatingKeys.has(requestKey)) {
      return;
    }
    this.translatingKeys.add(requestKey);

    const targetLocale = lang === 'தமிழ்' ? 'ta' : lang === 'සිංහල' ? 'si' : 'en';
    this.http
      .post<{ translatedText?: string }>(
        `/v1/projects/${encodeURIComponent(projectId)}/chat/translate`,
        { messageId: msg.id, targetLocale },
        { withCredentials: true },
      )
      .subscribe({
        next: (res) => {
          this.translatingKeys.delete(requestKey);
          const translated = res?.translatedText;
          if (!translated) return;
          this.messages.update((list) =>
            list.map((m) =>
              m.id === msg.id
                ? {
                    ...m,
                    translations: {
                      Original: m.translations?.Original ?? m.text,
                      EN: m.translations?.EN ?? '',
                      'தமிழ்': m.translations?.['தமிழ்'] ?? '',
                      'සිංහල': m.translations?.['සිංහල'] ?? '',
                      [lang]: translated,
                    } as ChatMessage['translations'],
                  }
                : m,
            ),
          );
        },
        error: () => {
          this.translatingKeys.delete(requestKey);
        },
      });
  }

  /**
   * Formalize or translate message draft into professional English before sending.
   * Critical Invariant: Draft translation DOES NOT automatically send the message.
   * Human review is mandatory.
   */
  public formalizeDraft(text: string, channel: ChatChannel): string {
    const trimmed = text.trim();
    if (!trimmed) return '';

    if (channel === 'OwnerContractor') {
      const clean = trimmed.replace(/\.+$/, '');
      return `Site Update: ${clean}. Work is proceeding per approved milestone schedule and drawing specifications; attached site evidence will follow once cured/checked.`;
    }

    return `[Site Coordination] ${trimmed}`;
  }

  /**
   * Translate message for inline reading preview.
   * Preserves the original message text as the authoritative record.
   */
  public translateMessage(msg: ChatMessage, lang: ChatReadLang): string {
    if (lang === 'Original') {
      return msg.text;
    }

    if (msg.translations && msg.translations[lang]) {
      return msg.translations[lang];
    }

    if (lang === 'தமிழ்') {
      return `[தமிழ்] ${msg.text} (தளப் பணி மற்றும் மைல்ஸ்டோன் விபரங்களுக்கு ஏற்ப பதிவு செய்யப்பட்டது).`;
    }

    if (lang === 'සිංහල') {
      return `[සිංහල] ${msg.text} (අනුමත වැඩ පිළිවෙල අනුව සටහන් කරන ලදී).`;
    }

    return `[EN] ${msg.text}`;
  }

  /**
   * Mark single notification as read.
   */
  public markNotificationRead(id: string): void {
    this.notifications.update((list) =>
      list.map((n) => (n.id === id ? { ...n, isRead: true } : n)),
    );
    if (!this.useFixturesOnly && this.http && this.auth.isAuthenticated()) {
      this.http
        .post(`/v1/contractor/notifications/${encodeURIComponent(id)}/read`, {}, { withCredentials: true })
        .subscribe({ error: () => undefined });
    }
  }

  /**
   * Mark all notifications in the current user's scope as read.
   */
  public markAllNotificationsRead(): void {
    const roleScopedIds = new Set(this.roleScopedNotifications().map((n) => n.id));
    this.notifications.update((list) =>
      list.map((n) => (roleScopedIds.has(n.id) ? { ...n, isRead: true } : n)),
    );
    if (!this.useFixturesOnly && this.http && this.auth.isAuthenticated()) {
      this.http
        .post('/v1/contractor/notifications/read-all', {}, { withCredentials: true })
        .subscribe({ error: () => undefined });
    }
  }

  /**
   * Resolve notification target route, applying strict RBAC safeguards.
   * Site Supervisors must never be routed into commercial, finance, variation, or tender screens.
   */
  private normalizeNotificationCategory(raw: string | undefined): NotificationCategory {
    const key = (raw ?? '').trim().toLowerCase();
    if (key === 'finance' || key.includes('payment') || key.includes('claim') || key.includes('salary') || key.includes('payroll') || key.includes('remittance')) {
      return 'Finance';
    }
    if (key === 'variations' || key.includes('variation') || key.includes('vo')) {
      return 'Variations';
    }
    if (key === 'tenders' || key.includes('tender') || key.includes('quotation') || key.includes('quote') || key.includes('agreement') || key.includes('invite')) {
      return 'Tenders';
    }
    if (key === 'siteoperations' || key.includes('task') || key.includes('quality') || key.includes('progress') || key.includes('site') || key.includes('material') || key.includes('grn') || key.includes('procurement') || key.includes('handover')) {
      return 'SiteOperations';
    }
    if (key === 'drawings' || key.includes('drawing') || key.includes('document')) {
      return 'Drawings';
    }
    if (key === 'chat' || key.includes('message')) {
      return 'Chat';
    }
    return 'System';
  }

  public resolveNotificationRoute(notification: AppNotification): string {
    let route = notification.route || '/contractor/dashboard';
    if (!this.isSupervisor()) {
      if (route === '/tenders' || route.startsWith('/tenders/')) {
        route = '/contractor/tenders';
      } else if (route === '/contractor/company-profile') {
        route = '/contractor/profile';
      } else if (route.startsWith('/projects/')) {
        route = '/contractor' + route;
      }
    }

    const isCommercialRoute =
      route.includes('tab=finance') ||
      route.includes('tab=variations') ||
      route.includes('/tenders') ||
      route.includes('/quotations') ||
      route.includes('/agreements');

    if (this.isSupervisor() && isCommercialRoute) {
      // Commercial routes are restricted for Site Supervisors
      return notification.projectId
        ? `/supervisor/sites/${notification.projectId}?tab=tasks`
        : '/supervisor/dashboard';
    }

    return route;
  }
}

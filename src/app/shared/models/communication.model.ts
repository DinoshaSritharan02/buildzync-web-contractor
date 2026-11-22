/**
 * BuildZync Construction Collaboration Platform
 * Milestone M6-17 — Contractor PM Project Chat & Role-Scoped Notifications
 *
 * Types, interfaces, and DTOs for:
 * - CON-SCR-017: Slide-over Project Communication Drawer
 * - CON-SCR-015: Notifications Center
 * - Channel isolation: OwnerContractor vs InternalTeam
 * - Trilingual reading and translation preview: Original, EN, தமிழ், සිංහල
 */

export type ChatChannel = 'OwnerContractor' | 'InternalTeam';

export type ChatReadLang = 'Original' | 'EN' | 'தமிழ்' | 'සිංහල';

export type ChatSenderRole =
  | 'ContractorPM'
  | 'ProjectOwner'
  | 'SiteSupervisor'
  | 'SiteEngineer';

export interface ChatMessage {
  id: string;
  projectId: string;
  channel: ChatChannel;
  senderId: string;
  senderName: string;
  senderRole: ChatSenderRole;
  text: string;
  originalLanguage: 'en' | 'ta' | 'si';
  timestamp: string;
  translations?: Record<ChatReadLang, string>;
  isFormalized?: boolean;
}

export interface SendMessageDto {
  projectId: string;
  channel: ChatChannel;
  text: string;
}

export type NotificationCategory =
  | 'Tenders'
  | 'Finance'
  | 'SiteOperations'
  | 'Drawings'
  | 'Variations'
  | 'QualityHandover'
  | 'Chat'
  | 'System';

export type NotificationRecipientRole =
  | 'ALL'
  | 'ContractorPM'
  | 'SiteSupervisor'
  | 'SiteEngineer';

export interface AppNotification {
  id: string;
  recipientUserId?: string;
  targetRole: NotificationRecipientRole;
  projectId?: string;
  title: string;
  message: string;
  time: string;
  timestamp: string;
  category: NotificationCategory;
  isRead: boolean;
  route: string;
  targetEntityId?: string;
}

export interface CommunicationOpResult<T = void> {
  ok: boolean;
  data?: T;
  error?: string;
}

export enum UserRole {
  ContractorPM = 'ContractorPM',
  SiteSupervisor = 'SiteSupervisor',
  SiteEngineer = 'SiteEngineer',
  ProjectOwner = 'ProjectOwner',
  PlatformAdmin = 'PlatformAdmin',
}

export interface AuthUser {
  id: string;
  email: string;
  fullName: string;
  role: UserRole;
  organisationId: string;
  organisationName?: string;
  assignedProjectIds: string[];
  avatarUrl?: string | null;
  authMethod?: 'password' | 'google';
}

export interface AuthSession {
  accessToken: string;
  refreshToken: string;
  expiresAt: string;
  user: AuthUser;
}

export type AuthMode = 'signin' | 'register' | 'otp' | 'reset' | 'forcePasswordChange' | 'googleOnboarding';

export interface GoogleClientConfig {
  enabled: boolean;
  contractorClientId?: string | null;
  ownerClientId?: string | null;
}

export interface GoogleAttemptRequest {
  clientPlatform: 'web' | 'mobile' | 'AngularContractor' | 'FlutterOwner';
  requestedCategory?: string;
  redirectUri?: string;
}

export interface GoogleAttemptResponse {
  attemptId: string;
  authUrl: string;
  state: string;
  nonce: string;
  expiresAt: string;
}

export interface GoogleExchangeRequest {
  attemptId: string;
  state?: string;
  clientPlatform?: 'AngularContractor' | 'FlutterOwner';
  proof?: {
    idToken?: string;
  };
  idToken?: string;
  code?: string;
  nonce?: string;
  replaceOldestSession?: boolean;
}

export interface GoogleExchangeResponse {
  outcome?: 'Authenticated' | 'OnboardingRequired' | 'AccountLinkRequired';
  isNewUser?: boolean;
  onboardingTicket?: string;
  session?: AuthSession;
  email?: string;
  fullName?: string;
  name?: string;
  expiresAt?: string;
}

export interface GoogleOnboardingRequest {
  onboardingTicket: string;
  fullName: string;
  legalCompanyName: string;
  district: string;
  phone?: string;
  email?: string;
  businessRegNo?: string;
  cidaGrade?: string;
  headOfficeAddress?: string;
  clientPlatform?: 'AngularContractor' | 'FlutterOwner';
  password?: string;
}

export interface ContractorRegisterRequest {
  fullName: string;
  email: string;
  phone: string;
  legalName: string;
  tradingName?: string;
  businessRegNo?: string;
  cidaGrade?: string;
  district: string;
  headOfficeAddress?: string;
  password?: string;
}

export interface ContractorRegisterResponse {
  ok: boolean;
  requiresOtp: boolean;
  email: string;
  userId?: string;
  organisationId?: string;
  verificationRequired?: boolean;
  error?: string;
}

export interface SignInResponse {
  ok: boolean;
  session?: AuthSession;
  requiresOtp?: boolean;
  requiresPasswordChange?: boolean;
  userId?: string;
  redirectTo?: string;
  error?: string;
  sessionLimitReached?: boolean;
  activated?: boolean;
  onboardingTicket?: string;
  onboardingEmail?: string;
  onboardingName?: string;
}

export interface StaffInvitation {
  id: string;
  orgId: string;
  orgName: string;
  inviteeName: string;
  inviteeEmail: string;
  inviteePhone: string;
  role: UserRole.SiteEngineer | UserRole.SiteSupervisor;
  assignedProjectIds: string[];
  packageScope: string;
  canAttestReceipt: boolean;
  status: 'PendingInvite' | 'Accepted' | 'Revoked' | 'Expired';
  invitedByPmName: string;
  invitedAt: string;
  expiresAt: string;
  token: string;
}

export interface StaffInviteAcceptRequest {
  token: string;
  fullName: string;
  phone: string;
  password?: string;
  activateNow: boolean;
}


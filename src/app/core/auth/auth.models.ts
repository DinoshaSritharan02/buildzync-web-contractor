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
}

export interface AuthSession {
  accessToken: string;
  refreshToken: string;
  expiresAt: string;
  user: AuthUser;
}

import { TestBed } from '@angular/core/testing';
import { AuthContextService, IS_DEV_MODE } from './auth-context.service';
import { AuthSession, UserRole } from './auth.models';

describe('AuthContextService', () => {
  let service: AuthContextService;

  beforeEach(() => {
    TestBed.configureTestingModule({});
    service = TestBed.inject(AuthContextService);
  });

  it('should initialize with Contractor PM role by default in dev mode', () => {
    expect(service.isAuthenticated()).toBe(true);
    expect(service.currentRole()).toBe(UserRole.ContractorPM);
    expect(service.isPM()).toBe(true);
    expect(service.isSupervisor()).toBe(false);
  });

  it('should allow switching to Site Supervisor role in dev mode', () => {
    service.switchRole(UserRole.SiteSupervisor);
    expect(service.currentRole()).toBe(UserRole.SiteSupervisor);
    expect(service.isPM()).toBe(false);
    expect(service.isSupervisor()).toBe(true);
  });

  it('should verify project access correctly for PM and Supervisor', () => {
    expect(service.hasProjectAccess('proj-active-001')).toBe(true);
    expect(service.hasProjectAccess('proj-other')).toBe(true);

    service.switchRole(UserRole.SiteSupervisor);
    expect(service.hasProjectAccess('proj-active-001')).toBe(true);
    expect(service.hasProjectAccess('proj-unassigned')).toBe(false);
  });

  it('should clear session and deny project access when signed out', () => {
    service.clearSession();
    expect(service.isAuthenticated()).toBe(false);
    expect(service.currentUser()).toBeNull();
    expect(service.accessToken()).toBeNull();
    expect(service.hasProjectAccess('proj-active-001')).toBe(false);
  });

  it('should store real session details via setSession boundary', () => {
    const session: AuthSession = {
      accessToken: 'jwt-oidc-token',
      refreshToken: 'refresh-token',
      expiresAt: '2026-12-01T00:00:00Z',
      user: {
        id: 'usr-real-01',
        email: 'real@company.lk',
        fullName: 'Real PM',
        role: UserRole.ContractorPM,
        organisationId: 'org-real-01',
        assignedProjectIds: [],
      },
    };

    service.setSession(session);
    expect(service.isAuthenticated()).toBe(true);
    expect(service.accessToken()).toBe('jwt-oidc-token');
    expect(service.currentUser()?.email).toBe('real@company.lk');
  });

  it('should initialize unauthenticated and disable switchRole when IS_DEV_MODE is false', () => {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [{ provide: IS_DEV_MODE, useValue: false }, AuthContextService],
    });
    const prodService = TestBed.inject(AuthContextService);

    expect(prodService.isAuthenticated()).toBe(false);
    expect(prodService.currentUser()).toBeNull();

    prodService.switchRole(UserRole.ContractorPM);
    expect(prodService.isAuthenticated()).toBe(false);
    expect(prodService.currentUser()).toBeNull();
  });
});

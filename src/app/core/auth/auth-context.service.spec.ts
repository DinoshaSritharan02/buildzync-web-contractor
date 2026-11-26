import { beforeEach, describe, expect, it } from 'vitest';
import { getTestBed, TestBed } from '@angular/core/testing';
import { BrowserTestingModule, platformBrowserTesting } from '@angular/platform-browser/testing';

const ANGULAR_TESTBED_SETUP = Symbol.for('@angular/cli/testbed-setup');
if (!(globalThis as any)[ANGULAR_TESTBED_SETUP]) {
  (globalThis as any)[ANGULAR_TESTBED_SETUP] = true;
  try {
    getTestBed().initTestEnvironment(BrowserTestingModule, platformBrowserTesting());
  } catch {
    // already initialized
  }
}

import { AuthContextService, IS_DEV_MODE } from './auth-context.service';
import { AuthSession, UserRole } from './auth.models';

describe('AuthContextService', () => {
  let service: AuthContextService;

  beforeEach(() => {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({});
    service = TestBed.inject(AuthContextService);
  });

  it('should initialize unauthenticated by default with switchRole disabled', () => {
    expect(service.isAuthenticated()).toBe(false);
    expect(service.currentUser()).toBeNull();
    expect(service.currentRole()).toBeNull();
    expect(service.accessToken()).toBeNull();

    service.switchRole(UserRole.ContractorPM);
    expect(service.isAuthenticated()).toBe(false);
    expect(service.currentUser()).toBeNull();
  });

  it('should store real session details via setSession boundary and clear on sign out', () => {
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
    expect(service.isPM()).toBe(true);
    expect(service.isSupervisor()).toBe(false);
    expect(service.accessToken()).toBe('jwt-oidc-token');
    expect(service.currentUser()?.email).toBe('real@company.lk');
    expect(service.hasProjectAccess('proj-other')).toBe(true);

    service.clearSession();
    expect(service.isAuthenticated()).toBe(false);
    expect(service.currentUser()).toBeNull();
    expect(service.accessToken()).toBeNull();
    expect(service.hasProjectAccess('proj-active-001')).toBe(false);
  });

  it('should verify project access correctly for Supervisor user', () => {
    service.setUser({
      id: 'usr-sup-real',
      email: 'sup@company.lk',
      fullName: 'Real Supervisor',
      role: UserRole.SiteSupervisor,
      organisationId: 'org-real-01',
      assignedProjectIds: ['proj-active-001'],
    });

    expect(service.isSupervisor()).toBe(true);
    expect(service.isPM()).toBe(false);
    expect(service.hasProjectAccess('proj-active-001')).toBe(true);
    expect(service.hasProjectAccess('proj-unassigned')).toBe(false);
  });

  it('should allow test-only switchRole when IS_DEV_MODE is explicitly true', () => {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [{ provide: IS_DEV_MODE, useValue: true }, AuthContextService],
    });
    const testService = TestBed.inject(AuthContextService);
    expect(testService.isAuthenticated()).toBe(false);

    testService.switchRole(UserRole.SiteSupervisor);
    expect(testService.currentRole()).toBe(UserRole.SiteSupervisor);
    expect(testService.isSupervisor()).toBe(true);
  });
});

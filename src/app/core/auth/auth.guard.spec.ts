import { beforeEach, describe, expect, it } from 'vitest';
import { getTestBed, TestBed } from '@angular/core/testing';
import { BrowserTestingModule, platformBrowserTesting } from '@angular/platform-browser/testing';
import { ActivatedRouteSnapshot, Router, RouterStateSnapshot, UrlTree, provideRouter } from '@angular/router';

const ANGULAR_TESTBED_SETUP = Symbol.for('@angular/cli/testbed-setup');
if (!(globalThis as any)[ANGULAR_TESTBED_SETUP]) {
  (globalThis as any)[ANGULAR_TESTBED_SETUP] = true;
  try {
    getTestBed().initTestEnvironment(BrowserTestingModule, platformBrowserTesting());
  } catch {
    // already initialized
  }
}

import { authGuard, roleGuard } from './auth.guard';
import { AuthContextService } from './auth-context.service';
import { AuthUser, UserRole } from './auth.models';

describe('Auth and Role Guards', () => {
  let authContext: AuthContextService;
  let router: Router;
  const dummyRoute = {} as ActivatedRouteSnapshot;
  const dummyState = {} as RouterStateSnapshot;

  const pmUser: AuthUser = {
    id: 'usr-pm-test',
    email: 'pm@company.lk',
    fullName: 'Test PM',
    role: UserRole.ContractorPM,
    organisationId: 'org-test',
    assignedProjectIds: ['proj-1'],
  };

  const supervisorUser: AuthUser = {
    id: 'usr-sup-test',
    email: 'sup@company.lk',
    fullName: 'Test Supervisor',
    role: UserRole.SiteSupervisor,
    organisationId: 'org-test',
    assignedProjectIds: ['proj-1'],
  };

  beforeEach(() => {
    sessionStorage.removeItem('buildzync_contractor_user');
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [provideRouter([]), AuthContextService],
    });

    authContext = TestBed.inject(AuthContextService);
    router = TestBed.inject(Router);
  });

  it('authGuard should block /contractor by default and redirect to /auth when unauthenticated', () => {
    expect(authContext.isAuthenticated()).toBe(false);
    const result = TestBed.runInInjectionContext(() => authGuard(dummyRoute, dummyState));
    expect(result instanceof UrlTree).toBe(true);
    expect(router.serializeUrl(result as UrlTree)).toBe('/auth');
  });

  it('authGuard should allow navigation when authenticated', () => {
    authContext.setUser(pmUser);
    expect(authContext.isAuthenticated()).toBe(true);
    const result = TestBed.runInInjectionContext(() => authGuard(dummyRoute, dummyState));
    expect(result).toBe(true);
  });

  it('roleGuard should allow ContractorPM on PM-only routes', () => {
    authContext.setUser(pmUser);
    const guard = roleGuard([UserRole.ContractorPM]);
    const result = TestBed.runInInjectionContext(() => guard(dummyRoute, dummyState));
    expect(result).toBe(true);
  });

  it('roleGuard should redirect SiteSupervisor away from PM-only routes to /supervisor/dashboard', () => {
    authContext.setUser(supervisorUser);
    const guard = roleGuard([UserRole.ContractorPM]);
    const result = TestBed.runInInjectionContext(() => guard(dummyRoute, dummyState));
    expect(result instanceof UrlTree).toBe(true);
    expect(router.serializeUrl(result as UrlTree)).toBe('/supervisor/dashboard');
  });

  it('roleGuard should allow SiteSupervisor on shared active-projects routes', () => {
    authContext.setUser(supervisorUser);
    const guard = roleGuard([UserRole.ContractorPM, UserRole.SiteSupervisor, UserRole.SiteEngineer]);
    const result = TestBed.runInInjectionContext(() => guard(dummyRoute, dummyState));
    expect(result).toBe(true);
  });
});

import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { getTestBed, TestBed } from '@angular/core/testing';
import { BrowserTestingModule, platformBrowserTesting } from '@angular/platform-browser/testing';
import { HttpClient, provideHttpClient } from '@angular/common/http';

const ANGULAR_TESTBED_SETUP = Symbol.for('@angular/cli/testbed-setup');
if (!(globalThis as any)[ANGULAR_TESTBED_SETUP]) {
  (globalThis as any)[ANGULAR_TESTBED_SETUP] = true;
  try {
    getTestBed().initTestEnvironment(BrowserTestingModule, platformBrowserTesting());
  } catch {
    // already initialized
  }
}
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { API_CONFIG } from '../http/api-config';
import { AuthContextService } from './auth-context.service';
import { TEST_CONTRACTOR_PM_USER } from '../../../testing/test-auth.fixtures';
import { SessionService, RefreshSessionResponse } from './session.service';

describe('SessionService', () => {
  let service: SessionService;
  let httpTestingController: HttpTestingController;
  let authContext: AuthContextService;

  beforeEach(() => {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        AuthContextService,
        SessionService,
        {
          provide: API_CONFIG,
          useValue: { baseUrl: '/v1', timeoutMs: 30000 },
        },
      ],
    });

    service = TestBed.inject(SessionService);
    httpTestingController = TestBed.inject(HttpTestingController);
    authContext = TestBed.inject(AuthContextService);
    authContext.setUser(TEST_CONTRACTOR_PM_USER);
  });

  afterEach(() => {
    httpTestingController.verify();
    sessionStorage.removeItem('buildzync_contractor_user');
  });

  it('bootstrapCsrf should issue GET /v1/auth/session/csrf with withCredentials: true and cache the token', async () => {
    const bootstrapPromise = service.bootstrapCsrf();

    const req = httpTestingController.expectOne('/v1/auth/session/csrf');
    expect(req.request.method).toBe('GET');
    expect(req.request.withCredentials).toBe(true);
    req.flush({ csrfToken: 'csrf_proof_test_123' });

    const token = await bootstrapPromise;
    expect(token).toBe('csrf_proof_test_123');
    expect(service.csrfToken()).toBe('csrf_proof_test_123');
  });

  it('refreshSession should bootstrap CSRF, submit refresh with credentials, and update in-memory session', () => {
    let result: RefreshSessionResponse | undefined;

    service.refreshSession().subscribe({
      next: (res) => {
        result = res;
      },
    });

    // 1. Expect CSRF bootstrap first
    const csrfReq = httpTestingController.expectOne('/v1/auth/session/csrf');
    expect(csrfReq.request.method).toBe('GET');
    expect(csrfReq.request.withCredentials).toBe(true);
    csrfReq.flush({ csrfToken: 'csrf_token_abc' });

    // 2. Expect session refresh request with CSRF header
    const refreshReq = httpTestingController.expectOne('/v1/auth/session/refresh');
    expect(refreshReq.request.method).toBe('POST');
    expect(refreshReq.request.withCredentials).toBe(true);
    expect(refreshReq.request.headers.get('X-CSRF-Token')).toBe('csrf_token_abc');
    expect(refreshReq.request.headers.get('X-BuildZync-Portal')).toBe('Standard');

    refreshReq.flush({
      accessToken: 'rotated_access_jwt_xyz',
      tokenType: 'Bearer',
      expiresIn: 900,
      expiresAt: '2026-11-26T12:00:00Z',
    });

    expect(result).toBeDefined();
    expect(result?.accessToken).toBe('rotated_access_jwt_xyz');
    expect(authContext.accessToken()).toBe('rotated_access_jwt_xyz');
    expect(authContext.currentUser()?.id).toBe(TEST_CONTRACTOR_PM_USER.id);
  });

  it('refreshSession should deduplicate concurrent refresh calls via single-flight observable', () => {
    let result1: RefreshSessionResponse | undefined;
    let result2: RefreshSessionResponse | undefined;

    // Trigger two concurrent refresh calls simultaneously
    service.refreshSession().subscribe((res) => (result1 = res));
    service.refreshSession().subscribe((res) => (result2 = res));

    // Only ONE CSRF request should be triggered
    const csrfReq = httpTestingController.expectOne('/v1/auth/session/csrf');
    csrfReq.flush({ csrfToken: 'single_flight_csrf' });

    // Only ONE refresh request should be in-flight
    const refreshReq = httpTestingController.expectOne('/v1/auth/session/refresh');
    refreshReq.flush({
      accessToken: 'single_flight_jwt',
      tokenType: 'Bearer',
      expiresIn: 900,
      expiresAt: '2026-11-26T12:00:00Z',
    });

    expect(result1?.accessToken).toBe('single_flight_jwt');
    expect(result2?.accessToken).toBe('single_flight_jwt');
    expect(authContext.accessToken()).toBe('single_flight_jwt');
  });

  it('signOut should issue POST /v1/auth/sign-out with withCredentials: true and clear auth context', async () => {
    // Prime CSRF token
    const csrfPromise = service.bootstrapCsrf();
    const csrfReq = httpTestingController.expectOne('/v1/auth/session/csrf');
    csrfReq.flush({ csrfToken: 'signout_csrf' });
    await csrfPromise;

    const signOutPromise = service.signOut();

    const signoutReq = httpTestingController.expectOne('/v1/auth/sign-out');
    expect(signoutReq.request.method).toBe('POST');
    expect(signoutReq.request.withCredentials).toBe(true);
    expect(signoutReq.request.headers.get('X-CSRF-Token')).toBe('signout_csrf');
    expect(signoutReq.request.headers.get('X-BuildZync-Portal')).toBe('Standard');
    signoutReq.flush({});

    await signOutPromise;
    expect(authContext.isAuthenticated()).toBe(false);
    expect(service.csrfToken()).toBeNull();
  });

  it('signOut should bootstrap CSRF when unprimed before calling POST /v1/auth/sign-out', async () => {
    const signOutPromise = service.signOut();

    const csrfReq = httpTestingController.expectOne('/v1/auth/session/csrf');
    expect(csrfReq.request.method).toBe('GET');
    expect(csrfReq.request.withCredentials).toBe(true);
    csrfReq.flush({ csrfToken: 'lazy_signout_csrf' });

    await Promise.resolve();

    const signoutReq = httpTestingController.expectOne('/v1/auth/sign-out');
    expect(signoutReq.request.method).toBe('POST');
    expect(signoutReq.request.withCredentials).toBe(true);
    expect(signoutReq.request.headers.get('X-CSRF-Token')).toBe('lazy_signout_csrf');
    signoutReq.flush({});

    await signOutPromise;
    expect(authContext.isAuthenticated()).toBe(false);
    expect(service.csrfToken()).toBeNull();
  });
});

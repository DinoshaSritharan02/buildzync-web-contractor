import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getTestBed, TestBed } from '@angular/core/testing';
import { BrowserTestingModule, platformBrowserTesting } from '@angular/platform-browser/testing';
import { HttpClient, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Router } from '@angular/router';
import { AuthContextService } from '../auth/auth-context.service';
import { TEST_CONTRACTOR_PM_USER } from '../../../testing/test-auth.fixtures';
import { SessionService } from '../auth/session.service';
import { API_CONFIG } from './api-config';
import { errorInterceptor } from './error.interceptor';
import { ApiError } from './api-error.model';

const ANGULAR_TESTBED_SETUP = Symbol.for('@angular/cli/testbed-setup');
if (!(globalThis as any)[ANGULAR_TESTBED_SETUP]) {
  (globalThis as any)[ANGULAR_TESTBED_SETUP] = true;
  try {
    getTestBed().initTestEnvironment(BrowserTestingModule, platformBrowserTesting());
  } catch {
    // already initialized
  }
}

describe('errorInterceptor', () => {
  let httpClient: HttpClient;
  let httpTestingController: HttpTestingController;
  let authContext: AuthContextService;
  let mockRouter: { navigate: ReturnType<typeof vi.fn>; url: string };

  beforeEach(() => {
    TestBed.resetTestingModule();
    mockRouter = { navigate: vi.fn(), url: '/contractor/dashboard' };

    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withInterceptors([errorInterceptor])),
        provideHttpClientTesting(),
        AuthContextService,
        SessionService,
        {
          provide: API_CONFIG,
          useValue: { baseUrl: '/v1', timeoutMs: 30000 },
        },
        {
          provide: Router,
          useValue: mockRouter,
        },
      ],
    });

    httpClient = TestBed.inject(HttpClient);
    httpTestingController = TestBed.inject(HttpTestingController);
    authContext = TestBed.inject(AuthContextService);
    authContext.setUser(TEST_CONTRACTOR_PM_USER);
  });

  afterEach(() => {
    httpTestingController.verify();
  });

  it('should transform HTTP 422 Problem Details error including traceId to structured ApiError', () => {
    let capturedError: ApiError | undefined;

    httpClient.get('/v1/test').subscribe({
      next: () => {
        throw new Error('should have failed');
      },
      error: (err: ApiError) => {
        capturedError = err;
      },
    });

    const req = httpTestingController.expectOne('/v1/test');
    req.flush(
      {
        title: 'Validation Failed',
        detail: 'The submitted model is invalid.',
        code: 'VALIDATION_ERROR',
        traceId: 'trace-abc-123',
        errors: [{ field: 'brn', message: 'BRN is required' }],
      },
      { status: 422, statusText: 'Unprocessable Entity' },
    );

    expect(capturedError).toBeDefined();
    expect(capturedError?.status).toBe(422);
    expect(capturedError?.title).toBe('Validation Failed');
    expect(capturedError?.code).toBe('VALIDATION_ERROR');
    expect(capturedError?.traceId).toBe('trace-abc-123');
    expect(capturedError?.errors?.length).toBe(1);
    expect(capturedError?.errors?.[0].field).toBe('brn');
  });

  it('should refresh session and retry request when receiving HTTP 401 on protected endpoint', () => {
    let capturedResponse: any;

    httpClient.get('/v1/projects/protected').subscribe({
      next: (res) => {
        capturedResponse = res;
      },
    });

    const req1 = httpTestingController.expectOne('/v1/projects/protected');
    req1.flush('Unauthorized', { status: 401, statusText: 'Unauthorized' });

    // Expect CSRF bootstrap and session refresh
    const csrfReq = httpTestingController.expectOne('/v1/auth/session/csrf');
    csrfReq.flush({ csrfToken: 'test_csrf' });

    const refreshReq = httpTestingController.expectOne('/v1/auth/session/refresh');
    refreshReq.flush({
      accessToken: 'new_rotated_jwt',
      tokenType: 'Bearer',
      expiresIn: 900,
      expiresAt: '2026-11-26T12:00:00Z',
    });

    // Expect retried request with new token
    const retryReq = httpTestingController.expectOne('/v1/projects/protected');
    expect(retryReq.request.headers.get('Authorization')).toBe('Bearer new_rotated_jwt');
    expect(retryReq.request.headers.get('X-BuildZync-Retried')).toBe('1');
    retryReq.flush({ id: 'proj-1', title: 'Protected Project' });

    expect(capturedResponse).toEqual({ id: 'proj-1', title: 'Protected Project' });
    expect(mockRouter.navigate).not.toHaveBeenCalled();
  });

  it('should clear session and redirect to /auth when receiving HTTP 401 on protected endpoint and refresh fails', () => {
    expect(authContext.isAuthenticated()).toBe(true);

    httpClient.get('/v1/projects/protected').subscribe({
      next: () => {
        throw new Error('should have failed');
      },
      error: (err: ApiError) => {
        expect(err.status).toBe(401);
      },
    });

    const req = httpTestingController.expectOne('/v1/projects/protected');
    req.flush('Unauthorized', { status: 401, statusText: 'Unauthorized' });

    // Expect CSRF bootstrap
    const csrfReq = httpTestingController.expectOne('/v1/auth/session/csrf');
    csrfReq.flush({ csrfToken: 'test_csrf' });

    // Expect refresh request to fail
    const refreshReq = httpTestingController.expectOne('/v1/auth/session/refresh');
    refreshReq.flush('Session Expired', { status: 401, statusText: 'Unauthorized' });

    expect(authContext.isAuthenticated()).toBe(false);
    expect(mockRouter.navigate).toHaveBeenCalledWith(['/auth']);
  });

  it('should NOT redirect to /auth when receiving HTTP 401 on an auth endpoint (e.g. login)', () => {
    let capturedError: ApiError | undefined;

    httpClient.post('/v1/auth/sign-in', {}).subscribe({
      next: () => {
        throw new Error('should have failed');
      },
      error: (err: ApiError) => {
        capturedError = err;
      },
    });

    const req = httpTestingController.expectOne('/v1/auth/sign-in');
    req.flush(
      { title: 'Invalid Credentials', detail: 'Invalid email or password' },
      { status: 401, statusText: 'Unauthorized' },
    );

    expect(capturedError?.status).toBe(401);
    expect(mockRouter.navigate).not.toHaveBeenCalled();
  });

  it('should NOT trigger redirect loop when already on /auth route and receiving 401', () => {
    mockRouter.url = '/auth?mode=signin';

    httpClient.get('/v1/me').subscribe({
      next: () => {
        throw new Error('should have failed');
      },
      error: (err: ApiError) => {
        expect(err.status).toBe(401);
      },
    });

    const req = httpTestingController.expectOne('/v1/me');
    req.flush('Unauthorized', { status: 401, statusText: 'Unauthorized' });

    expect(mockRouter.navigate).not.toHaveBeenCalled();
  });

  it('should transform HTTP 403 Forbidden to structured ApiError', () => {
    let capturedError: ApiError | undefined;

    httpClient.get('/v1/projects/123/sensitive').subscribe({
      next: () => {
        throw new Error('should have failed');
      },
      error: (err: ApiError) => {
        capturedError = err;
      },
    });

    const req = httpTestingController.expectOne('/v1/projects/123/sensitive');
    req.flush('Forbidden access', { status: 403, statusText: 'Forbidden' });

    expect(capturedError?.status).toBe(403);
    expect(capturedError?.title).toBe('Forbidden');
    expect(mockRouter.navigate).not.toHaveBeenCalled();
  });

  it('should transform HTTP 404 Not Found to structured ApiError', () => {
    let capturedError: ApiError | undefined;

    httpClient.get('/v1/projects/missing').subscribe({
      next: () => {
        throw new Error('should have failed');
      },
      error: (err: ApiError) => {
        capturedError = err;
      },
    });

    const req = httpTestingController.expectOne('/v1/projects/missing');
    req.flush('Project not found', { status: 404, statusText: 'Not Found' });

    expect(capturedError?.status).toBe(404);
    expect(capturedError?.title).toBe('Not Found');
  });

  it('should transform network failure (status 0) to Network Error ApiError', () => {
    let capturedError: ApiError | undefined;

    httpClient.get('/v1/projects').subscribe({
      next: () => {
        throw new Error('should have failed');
      },
      error: (err: ApiError) => {
        capturedError = err;
      },
    });

    const req = httpTestingController.expectOne('/v1/projects');
    req.error(new ProgressEvent('error'));

    expect(capturedError?.status).toBe(0);
    expect(capturedError?.title).toBe('Network Error');
    expect(capturedError?.code).toBe('NETWORK_UNREACHABLE');
  });

  it('should transform HTTP 500 Server Error to structured ApiError', () => {
    let capturedError: ApiError | undefined;

    httpClient.get('/v1/server-crash').subscribe({
      next: () => {
        throw new Error('should have failed');
      },
      error: (err: ApiError) => {
        capturedError = err;
      },
    });

    const req = httpTestingController.expectOne('/v1/server-crash');
    req.flush('Internal Crash', { status: 500, statusText: 'Internal Server Error' });

    expect(capturedError?.status).toBe(500);
    expect(capturedError?.title).toBe('Internal Server Error');
  });

  it('should prepend configured API baseUrl for relative endpoint paths', () => {
    let responded = false;
    httpClient.get('contractor/tenders').subscribe(() => {
      responded = true;
    });

    const req = httpTestingController.expectOne('/v1/contractor/tenders');
    req.flush([]);
    expect(responded).toBe(true);
  });
});

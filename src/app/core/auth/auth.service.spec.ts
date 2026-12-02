import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { getTestBed, TestBed } from '@angular/core/testing';
import { BrowserTestingModule, platformBrowserTesting } from '@angular/platform-browser/testing';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { provideRouter } from '@angular/router';

const ANGULAR_TESTBED_SETUP = Symbol.for('@angular/cli/testbed-setup');
if (!(globalThis as any)[ANGULAR_TESTBED_SETUP]) {
  (globalThis as any)[ANGULAR_TESTBED_SETUP] = true;
  try {
    getTestBed().initTestEnvironment(BrowserTestingModule, platformBrowserTesting());
  } catch {
    // already initialized
  }
}

import { AuthService } from './auth.service';
import { AuthContextService } from './auth-context.service';
import { API_CONFIG } from '../http/api-config';
import { errorInterceptor } from '../http/error.interceptor';
import { SessionService } from './session.service';
import {
  AuthSession,
  GoogleAttemptRequest,
  GoogleAttemptResponse,
  GoogleExchangeRequest,
  GoogleExchangeResponse,
  GoogleOnboardingRequest,
  UserRole,
} from './auth.models';

describe('AuthService — Production Google Boundary & Cookie Credentials', () => {
  let service: AuthService;
  let context: AuthContextService;
  let http: HttpTestingController;

  beforeEach(() => {
    sessionStorage.removeItem('buildzync_contractor_user');
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),        {
          provide: API_CONFIG,
          useValue: { baseUrl: '/v1', timeoutMs: 30000 },
        },
        AuthContextService,
        AuthService,
      ],
    });
    service = TestBed.inject(AuthService);
    context = TestBed.inject(AuthContextService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    http.verify();
    sessionStorage.removeItem('buildzync_contractor_user');
  });

  it('does not send an email-derived fake attempt or Google token outside dev mode', async () => {
    const result = await service.continueWithGoogle('person@example.com');

    expect(result.ok).toBe(false);
    expect(result.error).toContain('No authentication request was sent');
    expect(context.isAuthenticated()).toBe(false);
    http.expectNone(() => true);
  });

  it('initiateGoogleAttempt sends POST to /v1/auth/google/attempts with attempt payload', async () => {
    const attemptReq: GoogleAttemptRequest = {
      clientPlatform: 'web',
      redirectUri: 'http://localhost:4200/auth/callback',
    };

    const promise = service.initiateGoogleAttempt(attemptReq);

    const req = http.expectOne('/v1/auth/google/attempts');
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual(attemptReq);

    const mockReceipt: GoogleAttemptResponse = {
      attemptId: 'att_test_123',
      authUrl: 'https://accounts.google.com/o/oauth2/v2/auth',
      state: 'state_nonce_xyz',
      nonce: 'nonce_random_abc',
      expiresAt: '2026-11-26T14:00:00Z',
    };

    req.flush(mockReceipt);
    const result = await promise;
    expect(result).toEqual(mockReceipt);
  });

  it('exchangeGoogleProof sends POST to /v1/auth/google/exchange with withCredentials: true for cross-origin cookie storage', async () => {
    const exchangeReq: GoogleExchangeRequest = {
      attemptId: 'att_test_123',
      idToken: 'mock.google.idtoken.payload',
    };

    const promise = service.exchangeGoogleProof(exchangeReq);

    const req = http.expectOne('/v1/auth/google/exchange');
    expect(req.request.method).toBe('POST');
    // Security assertion: withCredentials MUST be true so browser accepts Set-Cookie: buildzync_refresh=...
    expect(req.request.withCredentials).toBe(true);
    expect(req.request.body).toEqual(exchangeReq);

    const mockResponse: GoogleExchangeResponse = {
      isNewUser: false,
      email: 'contractor.pm@example.lk',
      name: 'Nimal Perera',
      session: {
        accessToken: 'bz_access_jwt_valid',
        refreshToken: 'bz_refresh_token_valid',
        expiresAt: '2026-11-26T14:15:00Z',
        user: {
          id: 'usr_pm_001',
          email: 'contractor.pm@example.lk',
          fullName: 'Nimal Perera',
          role: UserRole.ContractorPM,
          organisationId: 'org-cont-001',
          organisationName: 'Apex Build Contractors Ltd',
          assignedProjectIds: ['proj-active-001'],
        },
      },
    };

    req.flush(mockResponse);
    const result = await promise;
    expect(result.isNewUser).toBe(false);
    expect(result.session).toBeDefined();
    expect(result.session?.user.role).toBe(UserRole.ContractorPM);
  });

  it('completeGoogleOnboarding sends POST to /v1/auth/google/onboarding/complete with withCredentials: true', async () => {
    const onboardingReq: GoogleOnboardingRequest = {
      onboardingTicket: 'tkt_onboard_123',
      fullName: 'New PM',
      legalCompanyName: 'New Contractor Co Ltd',
      district: 'Colombo',
      phone: '+94 77 123 4567',
    };

    const promise = service.completeGoogleOnboarding(onboardingReq);

    const req = http.expectOne('/v1/auth/google/onboarding/complete');
    expect(req.request.method).toBe('POST');
    expect(req.request.withCredentials).toBe(true);
    expect(req.request.body).toEqual(onboardingReq);

    const mockSession: AuthSession = {
      accessToken: 'bz_access_jwt_onboarded',
      refreshToken: 'bz_refresh_onboarded',
      expiresAt: '2026-11-26T14:15:00Z',
      user: {
        id: 'usr_pm_new',
        email: 'new.pm@example.lk',
        fullName: 'New PM',
        role: UserRole.ContractorPM,
        organisationId: 'org-cont-new',
        organisationName: 'New Contractor Co Ltd',
        assignedProjectIds: [],
      },
    };

    req.flush(mockSession);
    const result = await promise;
    expect(result.accessToken).toBe('bz_access_jwt_onboarded');
  });

  it('extracts backend ApiError detail instead of generic fallback when registration fails through errorInterceptor', async () => {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withInterceptors([errorInterceptor])),
        provideHttpClientTesting(),
        provideRouter([]),        {
          provide: API_CONFIG,
          useValue: { baseUrl: '/v1', timeoutMs: 30000 },
        },
        AuthContextService,
        { provide: SessionService, useValue: { refreshSession: () => { throw new Error('unused'); } } },
        AuthService,
      ],
    });
    const interceptedService = TestBed.inject(AuthService);
    const interceptedHttp = TestBed.inject(HttpTestingController);

    const promise = interceptedService.registerContractorCompany({
      fullName: 'Eng. Chamara Fernando',
      email: 'dup@lankabuild.lk',
      phone: '+94 77 111 2222',
      legalName: 'Lanka Precision Builders',
      businessRegNo: 'PV-99881',
      cidaGrade: 'C2',
      district: 'Colombo',
      password: 'Password123',
    });

    const req = interceptedHttp.expectOne('/v1/auth/contractor/register');
    req.flush(
      {
        title: 'Contractor registration rejected',
        status: 409,
        detail: 'An account with this work email address is already registered.',
      },
      { status: 409, statusText: 'Conflict' },
    );

    const res = await promise;
    expect(res.ok).toBe(false);
    expect(res.error).toBe('An account with this work email address is already registered.');
    interceptedHttp.verify();
  });

  it('continues with Google Identity Services when configured and returns onboarding ticket for new users', async () => {
    const win = globalThis as { google?: { accounts?: { id?: Record<string, unknown> } } };
    const originalGoogle = win.google;
    let initCallback: ((resp: { credential?: string }) => void) | undefined;

    win.google = {
      accounts: {
        id: {
          initialize: (cfg: { callback: (resp: { credential?: string }) => void }) => {
            initCallback = cfg.callback;
          },
          prompt: () => {
            initCallback?.({ credential: 'header.eyJlbWFpbCI6Im5ldy5jb250ckBleGFtcGxlLmxrIiwibmFtZSI6Ik5ldyBDb250cmFjdG9yIn0.sig' });
          },
          renderButton: () => undefined,
        },
      },
    };

    try {
      const promise = service.continueWithGoogle();

      const cfgReq = http.expectOne('/v1/auth/google/config');
      expect(cfgReq.request.method).toBe('GET');
      cfgReq.flush({
        enabled: true,
        contractorClientId: 'contractor-web.apps.googleusercontent.com',
        ownerClientId: 'owner-mobile.apps.googleusercontent.com',
      });

      const attemptReq = await new Promise<ReturnType<typeof http.expectOne>>((resolve) => {
        setTimeout(() => resolve(http.expectOne('/v1/auth/google/attempts')), 0);
      });
      attemptReq.flush({
        attemptId: 'att_live_1',
        state: 'state_live_1',
        nonce: 'nonce_live_1',
      });

      const exchangeReq = await new Promise<ReturnType<typeof http.expectOne>>((resolve) => {
        setTimeout(() => resolve(http.expectOne('/v1/auth/google/exchange')), 0);
      });
      expect(exchangeReq.request.body).toEqual({
        attemptId: 'att_live_1',
        state: 'state_live_1',
        clientPlatform: 'AngularContractor',
        proof: {
          idToken: 'header.eyJlbWFpbCI6Im5ldy5jb250ckBleGFtcGxlLmxrIiwibmFtZSI6Ik5ldyBDb250cmFjdG9yIn0.sig',
        },
      });
      exchangeReq.flush({
        outcome: 'OnboardingRequired',
        onboardingTicket: 'onb_contractor_1',
        email: 'new.contr@example.lk',
        fullName: 'New Contractor',
      });

      const res = await promise;
      expect(res.ok).toBe(false);
      expect(res.onboardingTicket).toBe('onb_contractor_1');
      expect(res.onboardingEmail).toBe('new.contr@example.lk');
      expect(res.onboardingName).toBe('New Contractor');
    } finally {
      win.google = originalGoogle;
    }
  });
});

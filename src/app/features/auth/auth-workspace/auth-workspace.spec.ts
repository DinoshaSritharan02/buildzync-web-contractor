import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getTestBed, TestBed, ComponentFixture } from '@angular/core/testing';
import { BrowserTestingModule, platformBrowserTesting } from '@angular/platform-browser/testing';
import { provideRouter, Router } from '@angular/router';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';

const ANGULAR_TESTBED_SETUP = Symbol.for('@angular/cli/testbed-setup');
if (!(globalThis as any)[ANGULAR_TESTBED_SETUP]) {
  (globalThis as any)[ANGULAR_TESTBED_SETUP] = true;
  try {
    getTestBed().initTestEnvironment(BrowserTestingModule, platformBrowserTesting());
  } catch {
    // already initialized
  }
}

import { AuthWorkspaceComponent } from './auth-workspace';
import { AuthService } from '../../../core/auth/auth.service';
import { AuthContextService } from '../../../core/auth/auth-context.service';
import { API_CONFIG } from '../../../core/http/api-config';
import { AuthUser, UserRole } from '../../../core/auth/auth.models';

describe('AuthWorkspaceComponent (Real HTTP Auth)', () => {
  let component: AuthWorkspaceComponent;
  let fixture: ComponentFixture<AuthWorkspaceComponent>;
  let authContext: AuthContextService;
  let http: HttpTestingController;
  let router: Router;

  const realPmUser: AuthUser = {
    id: 'usr_real_pm',
    email: 'pm@company.lk',
    fullName: 'Real PM',
    role: UserRole.ContractorPM,
    organisationId: 'org-real-01',
    assignedProjectIds: ['proj-1'],
  };

  const realSupUser: AuthUser = {
    id: 'usr_real_sup',
    email: 'sup@company.lk',
    fullName: 'Real Supervisor',
    role: UserRole.SiteSupervisor,
    organisationId: 'org-real-01',
    assignedProjectIds: ['proj-1'],
  };

  beforeEach(async () => {
    sessionStorage.removeItem('buildzync_contractor_user');
    TestBed.resetTestingModule();
    await TestBed.configureTestingModule({
      imports: [AuthWorkspaceComponent],
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: API_CONFIG, useValue: { baseUrl: '/v1', timeoutMs: 30000 } },
        AuthService,
        AuthContextService,
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(AuthWorkspaceComponent);
    component = fixture.componentInstance;
    authContext = TestBed.inject(AuthContextService);
    http = TestBed.inject(HttpTestingController);
    router = TestBed.inject(Router);
    fixture.detectChanges();
    await fixture.whenStable();
  });

  afterEach(() => {
    http.verify();
    sessionStorage.removeItem('buildzync_contractor_user');
  });

  it('should create empty signin form unauthenticated by default', () => {
    expect(component).toBeTruthy();
    expect(component.mode()).toBe('signin');
    expect(component.loginEmail).toBe('');
    expect(component.loginPassword).toBe('');
    expect(authContext.isAuthenticated()).toBe(false);
  });

  describe('Sign-In View (CON-SCR-002)', () => {
    it('should validate email and password before sending request', async () => {
      component.loginEmail = 'invalid-email';
      component.loginPassword = 'somepassword';
      await component.submitSignIn();
      expect(component.errorMsg()).toBe('Enter a valid work email address.');

      component.loginEmail = 'pm@company.lk';
      component.loginPassword = '';
      await component.submitSignIn();
      expect(component.errorMsg()).toBe('Enter your workspace password.');
      http.expectNone(() => true);
    });

    it('should call POST /v1/auth/sign-in with credentials and redirect on success', async () => {
      const navigateSpy = vi.spyOn(router, 'navigateByUrl');
      component.loginEmail = 'pm@company.lk';
      component.loginPassword = 'RealPassword123!';

      const submitPromise = component.submitSignIn();
      const req = http.expectOne('/v1/auth/sign-in');
      expect(req.request.method).toBe('POST');
      expect(req.request.withCredentials).toBe(true);
      expect(req.request.body).toEqual({ email: 'pm@company.lk', password: 'RealPassword123!' });

      req.flush({
        ok: true,
        session: {
          accessToken: 'real_jwt_token',
          refreshToken: '',
          expiresAt: '2026-12-01T00:00:00Z',
          user: realPmUser,
        },
      });

      await submitPromise;
      expect(component.errorMsg()).toBe('');
      expect(authContext.isAuthenticated()).toBe(true);
      expect(navigateSpy).toHaveBeenCalledWith('/contractor/dashboard');
    });

    it('should transition to OTP mode when server requires OTP', async () => {
      component.loginEmail = 'pending@company.lk';
      component.loginPassword = 'Password123!';

      const submitPromise = component.submitSignIn();
      const req = http.expectOne('/v1/auth/sign-in');
      req.flush({ ok: false, requiresOtp: true, userId: 'usr-pending-01' });

      await submitPromise;
      expect(component.mode()).toBe('otp');
      expect(component.infoMsg()).toContain('requires OTP');
    });

    it('should transition to forcePasswordChange mode when server requires password change', async () => {
      component.loginEmail = 'firstlogin@company.lk';
      component.loginPassword = 'TempPassword123!';

      const submitPromise = component.submitSignIn();
      const req = http.expectOne('/v1/auth/sign-in');
      req.flush({ ok: false, requiresPasswordChange: true, userId: 'usr-firstlogin-01' });

      await submitPromise;
      expect(component.mode()).toBe('forcePasswordChange');
      expect(component.infoMsg()).toContain('Temporary password');
    });
  });

  describe('Registration View (CON-SCR-003)', () => {
    beforeEach(() => {
      component.switchMode('register');
      fixture.detectChanges();
    });

    it('should validate required fields and passwords locally', async () => {
      component.regName = '';
      await component.submitRegister();
      expect(component.errorMsg()).toBe('Enter your full legal name.');

      component.regName = 'Eng. Chamara Fernando';
      component.regEmail = 'dgdfgd@gmil.com';
      component.regLegalName = 'Lanka Precision Builders';
      component.regPhone = '+94 77 111 2222';
      await component.submitRegister();
      expect(component.errorMsg()).toContain('@gmail.com');

      component.regEmail = 'chamara@lankabuild.lk';
      await component.submitRegister();
      expect(component.errorMsg()).toBe('Only @gmail.com email addresses are allowed for registration.');

      component.regEmail = 'chamara.lanka@gmail.com';
      component.regPhone = '';
      component.regBusinessRegNo = '';
      await component.submitRegister();
      expect(component.errorMsg()).toBe('Enter a valid work mobile phone number.');

      component.regBusinessRegNo = 'PV-99881';
      component.regPhone = '';
      await component.submitRegister();
      expect(component.errorMsg()).toBe('Enter a valid work mobile phone number.');

      component.regPhone = '+94 77 111 2222';
      component.regPassword = 'short';
      component.regConfirmPassword = 'short';
      await component.submitRegister();
      expect(component.errorMsg()).toBe('Create a password of at least 8 characters.');

      component.regPassword = 'password123';
      component.regConfirmPassword = 'mismatchPassword';
      await component.submitRegister();
      expect(component.errorMsg()).toBe('Password and Confirm Password do not match.');
      http.expectNone(() => true);
    });

    it('should call POST /v1/auth/contractor/register and move to OTP verification', async () => {
      component.regName = 'Eng. Chamara Fernando';
      component.regEmail = 'chamara.lanka@gmail.com';
      component.regLegalName = 'Lanka Precision Builders';
      component.regTradingName = 'Lanka Precision';
      component.regBusinessRegNo = 'PV-99881';
      component.regCidaGrade = 'C2';
      component.regDistrict = 'Colombo';
      component.regHeadOfficeAddress = '42 Galle Road, Colombo 03';
      component.regPhone = '+94 77 111 2222';
      component.regPassword = 'securepassword';
      component.regConfirmPassword = 'securepassword';

      const submitPromise = component.submitRegister();
      const req = http.expectOne('/v1/auth/contractor/register');
      expect(req.request.method).toBe('POST');
      expect(req.request.body).toEqual({
        fullName: 'Eng. Chamara Fernando',
        email: 'chamara.lanka@gmail.com',
        phone: '+94 77 111 2222',
        legalName: 'Lanka Precision Builders',
        tradingName: 'Lanka Precision',
        businessRegNo: 'PV-99881',
        cidaGrade: 'C2',
        district: 'Colombo',
        headOfficeAddress: '42 Galle Road, Colombo 03',
        password: 'securepassword',
      });
      req.flush({ ok: true, requiresOtp: true, email: 'chamara.lanka@gmail.com', verificationRequired: true });

      await submitPromise;
      expect(component.mode()).toBe('otp');
      expect(component.otpEmail).toBe('chamara.lanka@gmail.com');
      expect(component.infoMsg()).toContain('Verification code dispatched');
    });

    it('allows registration when optional BRN and Head Office Address are omitted', async () => {
      component.regName = 'Eng. Kavindu Silva';
      component.regEmail = 'kavindu.silva@gmail.com';
      component.regLegalName = 'Silva Civil Works';
      component.regPhone = '+94 77 333 4444';
      component.regDistrict = 'Galle';
      component.regBusinessRegNo = '';
      component.regHeadOfficeAddress = '';
      component.regPassword = 'StrongPassword#26';
      component.regConfirmPassword = 'StrongPassword#26';

      const submitPromise = component.submitRegister();
      const req = http.expectOne('/v1/auth/contractor/register');
      expect(req.request.body.businessRegNo).toBeUndefined();
      expect(req.request.body.headOfficeAddress).toBeUndefined();
      req.flush({ ok: true, requiresOtp: true, email: 'kavindu.silva@gmail.com', verificationRequired: true });

      await submitPromise;
      expect(component.mode()).toBe('otp');
    });
  });

  describe('Email OTP Verification View (CON-SCR-004)', () => {
    beforeEach(() => {
      component.switchMode('otp');
      component.otpEmail = 'chamara@lankabuild.lk';
      fixture.detectChanges();
    });

    it('should handle paste of 6-digit OTP and call POST /v1/auth/mfa/verify', async () => {
      const navigateSpy = vi.spyOn(router, 'navigateByUrl');
      const pasteEvent = {
        clipboardData: { getData: () => '654321' },
        preventDefault: vi.fn(),
        currentTarget: null,
      } as unknown as ClipboardEvent;

      component.onOtpPaste(pasteEvent);
      expect(component.otpDigits).toEqual(['6', '5', '4', '3', '2', '1']);

      const submitPromise = component.submitOtp();
      const req = http.expectOne('/v1/auth/mfa/verify');
      expect(req.request.withCredentials).toBe(true);
      expect(req.request.body).toEqual({ email: 'chamara@lankabuild.lk', code: '654321' });

      req.flush({
        ok: true,
        session: {
          accessToken: 'real_jwt_after_otp',
          refreshToken: '',
          expiresAt: '2026-12-01T00:00:00Z',
          user: realPmUser,
        },
      });

      await submitPromise;
      expect(navigateSpy).toHaveBeenCalledWith('/contractor/dashboard');
      expect(authContext.isAuthenticated()).toBe(true);
    });

    it('should redirect to sign-in when OTP activates account without immediate session', async () => {
      component.otpDigits = ['1', '2', '3', '4', '5', '6'];

      const submitPromise = component.submitOtp();
      const req = http.expectOne('/v1/auth/mfa/verify');
      req.flush({
        ok: true,
        activated: true,
        session: null,
        userId: 'usr_activated_1',
      });

      await submitPromise;
      expect(component.mode()).toBe('signin');
      expect(component.loginEmail).toBe('chamara@lankabuild.lk');
      expect(component.infoMsg()).toContain('verified');
    });

    it('should call POST /v1/auth/contractor/resend-otp when resending OTP', async () => {
      const resendPromise = component.resendOtp();
      const req = http.expectOne('/v1/auth/contractor/resend-otp');
      expect(req.request.method).toBe('POST');
      expect(req.request.body).toEqual({ email: 'chamara@lankabuild.lk' });
      req.flush({ accepted: true, email: 'chamara@lankabuild.lk' });

      await resendPromise;
      expect(component.infoMsg()).toContain('Fresh 6-digit verification code dispatched');
    });
  });

  describe('Password Recovery & Reset (CON-SCR-005)', () => {
    beforeEach(() => {
      component.switchMode('reset');
      fixture.detectChanges();
    });

    it('should call recovery start and complete endpoints', async () => {
      component.resetEmail = 'pm@company.lk';
      const startPromise = component.sendResetCode();
      const startReq = http.expectOne('/v1/auth/recovery/start');
      startReq.flush({ ok: true });
      await startPromise;
      expect(component.resetCodeSent()).toBe(true);

      component.resetOtp = '654321';
      component.resetNewPw = 'newpassword123';
      component.resetConfirmPw = 'newpassword123';
      const completePromise = component.completeReset();
      const completeReq = http.expectOne('/v1/auth/recovery/complete');
      expect(completeReq.request.body).toEqual({
        email: 'pm@company.lk',
        code: '654321',
        newPassword: 'newpassword123',
      });
      completeReq.flush({ ok: true });

      await completePromise;
      expect(component.mode()).toBe('signin');
    });
  });

  describe('Staff Invitation Token Onboarding (CON-SCR-007)', () => {
    it('should accept staff invitation via real backend HTTP and authenticate supervisor', async () => {
      const navigateSpy = vi.spyOn(router, 'navigateByUrl');
      component.inviteToken.set('inv_real_token');
      component.loadedInvite.set({
        id: 'inv-1',
        orgId: 'org-real-01',
        orgName: 'Real Builders',
        inviteeName: 'Real Supervisor',
        inviteeEmail: 'sup@company.lk',
        inviteePhone: '+94771234567',
        role: UserRole.SiteSupervisor,
        assignedProjectIds: ['proj-1'],
        packageScope: 'Civil',
        canAttestReceipt: true,
        status: 'PendingInvite',
        invitedByPmName: 'Real PM',
        invitedAt: '2026-11-26T00:00:00Z',
        expiresAt: '2026-12-26T00:00:00Z',
        token: 'inv_real_token',
      });
      component.inviteFullName = 'Real Supervisor';
      component.invitePhone = '+94771234567';
      component.invitePassword = 'secureStaffPassword';

      const acceptPromise = component.acceptInvite();
      const req = http.expectOne('/v1/auth/supervisor-invitations/accept');
      expect(req.request.method).toBe('POST');
      expect(req.request.withCredentials).toBe(true);

      req.flush({
        ok: true,
        session: {
          accessToken: 'real_sup_jwt',
          refreshToken: '',
          expiresAt: '2026-12-01T00:00:00Z',
          user: realSupUser,
        },
      });

      await acceptPromise;
      expect(navigateSpy).toHaveBeenCalledWith('/supervisor/dashboard');
      expect(authContext.currentUser()?.role).toBe(UserRole.SiteSupervisor);
    });
  });

  describe('Google Sign-In Fail-Closed Guard & Single Button Overlay', () => {
    it('should fail closed without fake requests when real Google SDK is not configured', async () => {
      await component.startGoogleSignIn();
      expect(component.errorMsg()).toContain('No authentication request was sent');
      expect(component.isSubmitting()).toBe(false);
      expect(component.isGoogleLoading()).toBe(false);
      expect(authContext.isAuthenticated()).toBe(false);
      http.expectNone(() => true);
    });

    it('should render only one Google button and mount GSI overlay directly onto it', async () => {
      const el = fixture.nativeElement as HTMLElement;
      expect(el.querySelectorAll('.bz-google-btn').length).toBe(1);
      expect(el.querySelectorAll('.bz-google-overlay').length).toBe(1);

      let capturedCallback: ((resp: { credential?: string }) => void) | null = null;
      let renderCallCount = 0;
      (globalThis as { google?: unknown }).google = {
        accounts: {
          id: {
            initialize: (cfg: { callback: (resp: { credential?: string }) => void }) => {
              capturedCallback = cfg.callback;
            },
            prompt: () => undefined,
            renderButton: (host: HTMLElement) => {
              renderCallCount++;
              host.innerHTML = '<div role="button">Google Overlay</div>';
            },
          },
        },
      };

      try {
        const overlayHost = el.querySelector('.bz-google-overlay') as HTMLElement;
        const mountPromise = component.authService.mountGoogleOverlay(
          overlayHost,
          (res) => {
            if (res.onboardingTicket) {
              component.mode.set('googleOnboarding');
              component.googleEmail = res.onboardingEmail || '';
            }
          },
          (loading) => component.isGoogleLoading.set(loading),
        );

        const cfgReq = http.expectOne('/v1/auth/google/config');
        cfgReq.flush({ enabled: true, contractorClientId: 'test-client.apps.googleusercontent.com' });
        await Promise.resolve();

        const attemptReq = http.expectOne('/v1/auth/google/attempts');
        attemptReq.flush({
          attemptId: 'att_1',
          authUrl: 'https://accounts.google.com/o/oauth2/v2/auth',
          state: 'st_1',
          nonce: 'nc_1',
          expiresAt: '2026-12-01T00:00:00Z',
        });

        const mounted = await mountPromise;
        expect(mounted).toBe(true);
        expect(renderCallCount).toBe(1);
        expect(el.querySelectorAll('.bz-google-btn').length).toBe(1);
        expect(capturedCallback).not.toBeNull();

        const callbackPromise = Promise.resolve(
          capturedCallback!({ credential: 'header.eyJlbWFpbCI6Im5ld0BidWlsZHp5bmMubGsiLCJuYW1lIjoiTmV3IFBNIn0.sig' }),
        );
        const exchReq = http.expectOne('/v1/auth/google/exchange');
        exchReq.flush({
          outcome: 'OnboardingRequired',
          onboardingTicket: 'tkt_new_123',
          email: 'new@buildzync.lk',
          fullName: 'New PM',
        });

        await callbackPromise;
        expect(component.mode()).toBe('googleOnboarding');
        expect(component.googleEmail).toBe('new@buildzync.lk');
        expect(component.isGoogleLoading()).toBe(false);
        expect(component.isSubmitting()).toBe(false);
      } finally {
        delete (globalThis as { google?: unknown }).google;
      }
    });
  });

  describe('Architectural Auth HUD & Interactive State Feedback', () => {
    it('updates HUD telemetry mode dynamically across signin, register, otp, and validation alert', async () => {
      const el = fixture.nativeElement as HTMLElement;
      const shell = el.querySelector('.con-auth-shell');
      expect(shell?.getAttribute('data-mode')).toBe('signin');
      expect(component.hudTelemetryLabel()).toBe('CONTRACTOR WORKSPACE GATE');

      component.switchMode('register');
      fixture.detectChanges();
      expect(shell?.getAttribute('data-mode')).toBe('register');
      expect(component.hudTelemetryLabel()).toBe('CIDA FIRM REGISTRATION');

      component.switchMode('otp');
      fixture.detectChanges();
      expect(shell?.getAttribute('data-mode')).toBe('otp');

      component.otpEmail = '';
      await component.submitOtp();
      fixture.detectChanges();
      expect(shell?.getAttribute('data-mode')).toBe('alert');
      expect(component.shakeTrigger()).toBeGreaterThan(0);
    });

    it('animates mode glider, gates 2-step registration, and evaluates weak vs strong passwords', () => {
      const el = fixture.nativeElement as HTMLElement;
      const glider = el.querySelector('.con-mode-glider');
      expect(glider?.classList.contains('is-register')).toBe(false);

      component.switchMode('register');
      fixture.detectChanges();
      expect(glider?.classList.contains('is-register')).toBe(true);
      expect(component.regStep()).toBe(1);

      component.regName = '';
      component.nextRegisterStep();
      expect(component.regStep()).toBe(1);
      expect(component.errorMsg()).toBe('Enter your full legal name.');

      component.regName = 'Eng. Chamara Fernando';
      component.regEmail = 'chamara@lankabuild.lk';
      component.regLegalName = 'Lanka Precision Builders';
      component.regPhone = '+94 77 111 2222';
      component.nextRegisterStep();
      expect(component.regStep()).toBe(1);
      expect(component.errorMsg()).toBe('Only @gmail.com email addresses are allowed for registration.');

      component.regEmail = 'chamara.lanka@gmail.com';
      component.nextRegisterStep();
      fixture.detectChanges();
      expect(component.regStep()).toBe(2);

      const weak = component.evaluatePasswordStrength('abc', 8);
      expect(weak.tone).toBe('weak');
      expect(weak.label).toBe('Weak Password');

      const strong = component.evaluatePasswordStrength('BuildZync#2026', 8);
      expect(strong.tone).toBe('strong');
      expect(strong.label).toBe('Strong Password');
    });
  });
});

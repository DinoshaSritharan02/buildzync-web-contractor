import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { firstValueFrom, of } from 'rxjs';
import { catchError } from 'rxjs/operators';
import { API_CONFIG } from '../http/api-config';
import { AuthContextService } from './auth-context.service';
import {
  AuthSession,
  ContractorRegisterRequest,
  ContractorRegisterResponse,
  GoogleAttemptRequest,
  GoogleAttemptResponse,
  GoogleClientConfig,
  GoogleExchangeRequest,
  GoogleExchangeResponse,
  GoogleOnboardingRequest,
  SignInResponse,
  StaffInvitation,
  StaffInviteAcceptRequest,
  UserRole,
} from './auth.models';

interface GooglePromptMoment {
  isNotDisplayed?: () => boolean;
  isSkippedMoment?: () => boolean;
}

interface GoogleIdSdk {
  initialize(config: {
    client_id: string;
    nonce?: string;
    use_fedcm_for_prompt?: boolean;
    ux_mode?: 'popup' | 'redirect';
    callback: (response: { credential?: string }) => void;
  }): void;
  prompt(listener?: (moment: GooglePromptMoment) => void): void;
  renderButton(
    parent: HTMLElement,
    options: { theme?: string; size?: string; width?: number; text?: string; logo_alignment?: string },
  ): void;
}

@Injectable({
  providedIn: 'root',
})
export class AuthService {
  private readonly http = inject(HttpClient);
  private readonly apiConfig = inject(API_CONFIG);
  private readonly authContext = inject(AuthContextService);

  private extractErrorMessage(err: unknown, fallback: string): string {
    const e = err as {
      detail?: string;
      title?: string;
      message?: string;
      error?: { detail?: string; title?: string; message?: string };
    } | null;
    return e?.detail || e?.error?.detail || e?.title || e?.error?.title || e?.message || fallback;
  }

  private isSessionLimitError(err: unknown, message: string): boolean {
    const e = err as {
      code?: string;
      errorCode?: string;
      error?: { code?: string; errorCode?: string };
    } | null;
    const code = e?.code || e?.errorCode || e?.error?.errorCode || e?.error?.code;
    if (code === 'SESSION_ACTIVE_FAMILY_LIMIT_REACHED') {
      return true;
    }
    return /active family limit reached|session limit exceeded/i.test(message);
  }

  /**
   * Contractor & Staff Sign-In (CON-SCR-002)
   */
  async signInContractor(
    email: string,
    password: string,
    replaceOldestSession = false,
  ): Promise<SignInResponse> {
    const normalized = email.trim().toLowerCase();
    if (!normalized || !password.trim()) {
      return { ok: false, error: 'Enter your registered email address and password.' };
    }

    try {
      const res = await firstValueFrom(
        this.http
          .post<SignInResponse>(
            `${this.apiConfig.baseUrl}/auth/sign-in`,
            {
              email: normalized,
              password,
              ...(replaceOldestSession ? { replaceOldestSession: true } : {}),
            },
            { withCredentials: true },
          )
          .pipe(
            catchError((err) => {
              const msg = this.extractErrorMessage(err, 'Sign in failed.');
              return of({
                ok: false,
                error: msg,
                sessionLimitReached: this.isSessionLimitError(err, msg),
              } as SignInResponse);
            }),
          ),
      );
      if (res.ok && res.session) {
        this.authContext.setSession(res.session);
        const redirect =
          res.session.user.role === UserRole.ContractorPM
            ? '/contractor/dashboard'
            : '/supervisor/dashboard';
        return { ...res, redirectTo: res.redirectTo || redirect };
      }
      return res;
    } catch {
      return { ok: false, error: 'Network error connecting to auth server.' };
    }
  }

  /**
   * Contracting Firm Registration (CON-SCR-003)
   */
  async registerContractorCompany(data: ContractorRegisterRequest): Promise<ContractorRegisterResponse> {
    const email = data.email.trim().toLowerCase();
    if (
      !data.fullName.trim() ||
      !email ||
      !data.phone.trim() ||
      !data.legalName.trim()
    ) {
      return {
        ok: false,
        requiresOtp: false,
        email,
        error: 'Please complete your name, work email, mobile phone, and legal firm name.',
      };
    }

    try {
      return await firstValueFrom(
        this.http
          .post<ContractorRegisterResponse>(`${this.apiConfig.baseUrl}/auth/contractor/register`, {
            ...data,
            email,
          })
          .pipe(
            catchError((err) => {
              const msg = this.extractErrorMessage(err, 'Registration error.');
              return of({ ok: false, requiresOtp: false, email, error: msg } as ContractorRegisterResponse);
            }),
          ),
      );
    } catch {
      return { ok: false, requiresOtp: false, email, error: 'Network error during registration.' };
    }
  }

  async resendContractorOtp(email: string): Promise<{ ok: boolean; error?: string }> {
    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail) {
      return { ok: false, error: 'Enter your verification email address first.' };
    }

    try {
      await firstValueFrom(
        this.http.post(`${this.apiConfig.baseUrl}/auth/contractor/resend-otp`, { email: cleanEmail }),
      );
      return { ok: true };
    } catch (err: unknown) {
      return { ok: false, error: this.extractErrorMessage(err, 'Could not resend verification code.') };
    }
  }

  /**
   * OTP Verification (CON-SCR-004)
   */
  async verifyContractorOtp(email: string, code: string): Promise<SignInResponse> {
    const cleanEmail = email.trim().toLowerCase();
    const cleanCode = code.trim();
    if (!cleanEmail || !cleanCode) {
      return { ok: false, error: 'Enter your email and 6-digit verification code.' };
    }

    try {
      const res = await firstValueFrom(
        this.http
          .post<SignInResponse>(
            `${this.apiConfig.baseUrl}/auth/mfa/verify`,
            {
              email: cleanEmail,
              code: cleanCode,
            },
            { withCredentials: true },
          )
          .pipe(
            catchError((err) => {
              const msg = this.extractErrorMessage(err, 'OTP verification failed.');
              return of({ ok: false, error: msg } as SignInResponse);
            }),
          ),
      );
      if (res.ok && res.session) {
        this.authContext.setSession(res.session);
        return { ...res, redirectTo: res.redirectTo || '/contractor/dashboard' };
      }
      return res;
    } catch {
      return { ok: false, error: 'Network error during OTP verification.' };
    }
  }

  /**
   * Google OIDC State Machine & Onboarding Flow
   */
  async initiateGoogleAttempt(req: GoogleAttemptRequest): Promise<GoogleAttemptResponse> {
    return firstValueFrom(
      this.http.post<GoogleAttemptResponse>(`${this.apiConfig.baseUrl}/auth/google/attempts`, req),
    );
  }

  async exchangeGoogleProof(req: GoogleExchangeRequest): Promise<GoogleExchangeResponse> {
    return firstValueFrom(
      this.http.post<GoogleExchangeResponse>(
        `${this.apiConfig.baseUrl}/auth/google/exchange`,
        req,
        { withCredentials: true },
      ),
    );
  }

  async completeGoogleOnboarding(req: GoogleOnboardingRequest): Promise<AuthSession> {
    return firstValueFrom(
      this.http.post<AuthSession>(
        `${this.apiConfig.baseUrl}/auth/google/onboarding/complete`,
        req,
        { withCredentials: true },
      ),
    );
  }

  private readGoogleSdk(): GoogleIdSdk | null {
    return (globalThis as { google?: { accounts?: { id?: GoogleIdSdk } } }).google?.accounts?.id ?? null;
  }

  hasGoogleSdk(): boolean {
    return !!this.readGoogleSdk();
  }

  async waitForGoogleSdk(timeoutMs = 3000): Promise<GoogleIdSdk | null> {
    const existing = this.readGoogleSdk();
    if (existing) {
      return existing;
    }

    if (typeof document === 'undefined' || !document.querySelector('script[src*="accounts.google.com/gsi/client"]')) {
      return null;
    }

    const started = Date.now();
    while (Date.now() - started < timeoutMs) {
      await new Promise((r) => setTimeout(r, 80));
      const loaded = this.readGoogleSdk();
      if (loaded) {
        return loaded;
      }
    }
    return null;
  }

  async mountGoogleOverlay(
    overlayHost: HTMLElement,
    onResult: (res: SignInResponse) => void,
    onLoadingChange: (loading: boolean) => void,
  ): Promise<boolean> {
    const gsi = this.readGoogleSdk() ?? (await this.waitForGoogleSdk());
    if (!gsi || !overlayHost.isConnected) {
      return false;
    }

    try {
      const config = await firstValueFrom(
        this.http.get<GoogleClientConfig>(`${this.apiConfig.baseUrl}/auth/google/config`),
      );
      if (!config.enabled || !config.contractorClientId || !overlayHost.isConnected) {
        return false;
      }

      const attempt = await this.initiateGoogleAttempt({
        clientPlatform: 'AngularContractor',
        requestedCategory: 'CONTRACTOR_PM',
      });
      if (!overlayHost.isConnected) {
        return false;
      }

      gsi.initialize({
        client_id: config.contractorClientId,
        nonce: attempt.nonce,
        use_fedcm_for_prompt: false,
        ux_mode: 'popup',
        callback: async (resp) => {
          onLoadingChange(true);
          let shouldRefreshOverlay = true;
          try {
            if (!resp?.credential) {
              onResult({ ok: false, error: 'Google sign-in did not return an ID token.' });
              return;
            }
            const exchange = await this.exchangeGoogleProof({
              attemptId: attempt.attemptId,
              state: attempt.state,
              clientPlatform: 'AngularContractor',
              proof: { idToken: resp.credential },
            });
            const mapped = this.mapGoogleExchangeResult(exchange, resp.credential);
            shouldRefreshOverlay = !mapped.ok && !mapped.onboardingTicket;
            onResult(mapped);
          } catch (err: unknown) {
            const msg = this.extractErrorMessage(err, 'Google authentication failed.');
            onResult({
              ok: false,
              error: msg,
              sessionLimitReached: this.isSessionLimitError(err, msg),
            });
          } finally {
            onLoadingChange(false);
            if (shouldRefreshOverlay && overlayHost.isConnected) {
              void this.mountGoogleOverlay(overlayHost, onResult, onLoadingChange);
            }
          }
        },
      });

      const targetWidth = Math.min(Math.max(Math.round(overlayHost.offsetWidth || 380), 240), 400);
      overlayHost.innerHTML = '';
      gsi.renderButton(overlayHost, {
        theme: 'outline',
        size: 'large',
        width: targetWidth,
        text: 'continue_with',
      });
      return true;
    } catch {
      return false;
    }
  }

  private mapGoogleExchangeResult(exchange: GoogleExchangeResponse, idToken: string): SignInResponse {
    if (exchange.outcome === 'OnboardingRequired' && exchange.onboardingTicket) {
      const claims = this.decodeJwtClaims(idToken);
      return {
        ok: false,
        onboardingTicket: exchange.onboardingTicket,
        onboardingEmail: exchange.email || claims['email'] || '',
        onboardingName: exchange.fullName || exchange.name || claims['name'] || '',
      };
    }

    if (exchange.outcome === 'AccountLinkRequired') {
      return {
        ok: false,
        error: 'An account with this Google email already exists via email/password sign-in. Sign in with your workspace password.',
      };
    }

    if (exchange.session?.accessToken) {
      const normalizedSession: AuthSession = {
        accessToken: exchange.session.accessToken,
        refreshToken: exchange.session.refreshToken ?? '',
        expiresAt: exchange.session.expiresAt,
        user: {
          id: exchange.session.user?.id ?? '',
          email: exchange.session.user?.email ?? exchange.email ?? '',
          fullName: exchange.session.user?.fullName ?? exchange.name ?? '',
          role: exchange.session.user?.role ?? UserRole.ContractorPM,
          organisationId: exchange.session.user?.organisationId ?? '',
          organisationName: exchange.session.user?.organisationName,
          assignedProjectIds: exchange.session.user?.assignedProjectIds ?? [],
          avatarUrl: exchange.session.user?.avatarUrl ?? null,
          authMethod: 'google' as const,
        },
      };
      this.authContext.setSession(normalizedSession);
      return {
        ok: true,
        session: normalizedSession,
        redirectTo: '/contractor/dashboard',
      };
    }

    return { ok: false, error: 'Google sign-in did not establish an active session.' };
  }

  async continueWithGoogle(
    _buttonHostOrHint?: string | HTMLElement | null,
    replaceOldestSession = false,
  ): Promise<SignInResponse> {
    const gsi = this.readGoogleSdk() ?? (await this.waitForGoogleSdk());
    if (!gsi) {
      return {
        ok: false,
        error: 'Google sign-in is not configured for this build. No authentication request was sent.',
      };
    }

    try {
      const config = await firstValueFrom(
        this.http.get<GoogleClientConfig>(`${this.apiConfig.baseUrl}/auth/google/config`),
      );
      if (!config.enabled || !config.contractorClientId) {
        return {
          ok: false,
          error: 'Google sign-in is not configured on the backend host. No authentication request was sent.',
        };
      }

      const attempt = await this.initiateGoogleAttempt({
        clientPlatform: 'AngularContractor',
        requestedCategory: 'CONTRACTOR_PM',
      });

      const idToken = await new Promise<string>((resolve, reject) => {
        let settled = false;
        gsi.initialize({
          client_id: config.contractorClientId!,
          nonce: attempt.nonce,
          use_fedcm_for_prompt: true,
          callback: (resp) => {
            if (settled) return;
            settled = true;
            if (resp?.credential) {
              resolve(resp.credential);
            } else {
              reject(new Error('Google sign-in did not return an ID token.'));
            }
          },
        });
        gsi.prompt((moment) => {
          if (settled) return;
          if (moment?.isNotDisplayed?.() || moment?.isSkippedMoment?.()) {
            settled = true;
            reject(new Error('Google prompt could not open automatically. Please click Continue with Google once more.'));
          }
        });
      });

      const exchange = await this.exchangeGoogleProof({
        attemptId: attempt.attemptId,
        state: attempt.state,
        clientPlatform: 'AngularContractor',
        proof: { idToken },
        ...(replaceOldestSession ? { replaceOldestSession: true } : {}),
      });

      return this.mapGoogleExchangeResult(exchange, idToken);
    } catch (err) {
      const msg = this.extractErrorMessage(err, 'Google authentication failed.');
      return {
        ok: false,
        error: msg,
        sessionLimitReached: this.isSessionLimitError(err, msg),
      };
    }
  }

  async completeContractorGoogleOnboarding(req: GoogleOnboardingRequest): Promise<SignInResponse> {
    try {
      const session = await this.completeGoogleOnboarding({
        ...req,
        clientPlatform: 'AngularContractor',
      });
      const googleSession: AuthSession = {
        ...session,
        user: { ...session.user, authMethod: 'google' },
      };
      this.authContext.setSession(googleSession);
      return {
        ok: true,
        session: googleSession,
        redirectTo: '/contractor/dashboard',
      };
    } catch (err) {
      return {
        ok: false,
        error: this.extractErrorMessage(err, 'Could not complete Google contractor onboarding.'),
      };
    }
  }

  private decodeJwtClaims(token: string): Record<string, string> {
    try {
      const parts = token.split('.');
      if (parts.length < 2) return {};
      const base64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
      const padded = base64.padEnd(base64.length + ((4 - (base64.length % 4)) % 4), '=');
      const json = atob(padded);
      return JSON.parse(json) as Record<string, string>;
    } catch {
      return {};
    }
  }

  /**
   * Password Recovery (CON-SCR-005)
   */
  async requestPasswordReset(email: string): Promise<{ ok: boolean; error?: string }> {
    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail) return { ok: false, error: 'Enter your registered work email.' };

    try {
      return await firstValueFrom(
        this.http
          .post<{ ok: boolean }>(`${this.apiConfig.baseUrl}/auth/recovery/start`, { email: cleanEmail })
          .pipe(
            catchError((err) => {
              const msg = this.extractErrorMessage(err, 'Could not locate account.');
              return of({ ok: false, error: msg });
            }),
          ),
      );
    } catch {
      return { ok: false, error: 'Network error requesting password reset.' };
    }
  }

  async verifyPasswordReset(
    email: string,
    otpCode: string,
  ): Promise<{ ok: boolean; error?: string }> {
    const cleanEmail = email.trim().toLowerCase();
    const code = otpCode.trim();
    if (!cleanEmail || code.length !== 6) {
      return { ok: false, error: 'Enter your email and 6-digit recovery code.' };
    }

    try {
      return await firstValueFrom(
        this.http
          .post<{ ok: boolean }>(`${this.apiConfig.baseUrl}/auth/recovery/verify`, {
            email: cleanEmail,
            code,
          })
          .pipe(
            catchError((err) => {
              const msg = this.extractErrorMessage(err, 'Recovery code verification failed.');
              return of({ ok: false, error: msg });
            }),
          ),
      );
    } catch {
      return { ok: false, error: 'Network error verifying recovery code.' };
    }
  }

  async completePasswordReset(
    email: string,
    otpCode: string,
    newPassword: string,
  ): Promise<{ ok: boolean; error?: string }> {
    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail || !otpCode.trim()) {
      return { ok: false, error: 'Enter your email and 6-digit recovery code.' };
    }
    if (newPassword.trim().length < 8) {
      return { ok: false, error: 'New password must be at least 8 characters.' };
    }

    try {
      return await firstValueFrom(
        this.http
          .post<{ ok: boolean }>(`${this.apiConfig.baseUrl}/auth/recovery/complete`, {
            email: cleanEmail,
            code: otpCode.trim(),
            newPassword,
          })
          .pipe(
            catchError((err) => {
              const msg = this.extractErrorMessage(err, 'Password reset failed.');
              return of({ ok: false, error: msg });
            }),
          ),
      );
    } catch {
      return { ok: false, error: 'Network error completing password reset.' };
    }
  }

  /**
   * Mandatory First-Time Password Change (CON-SCR-006)
   */
  async completeFirstLoginPasswordChange(
    userId: string,
    newPw: string,
    confirmPw: string,
  ): Promise<{ ok: boolean; redirectTo?: string; error?: string }> {
    if (newPw.trim().length < 8) {
      return { ok: false, error: 'New password must be at least 8 characters.' };
    }
    if (newPw !== confirmPw) {
      return { ok: false, error: 'New password and confirmation do not match.' };
    }

    try {
      const res = await firstValueFrom(
        this.http
          .post<SignInResponse>(
            `${this.apiConfig.baseUrl}/auth/first-login/change-password`,
            { userId, newPassword: newPw },
            { withCredentials: true },
          )
          .pipe(
            catchError((err) => {
              const msg = this.extractErrorMessage(err, 'Could not update password.');
              return of({ ok: false, error: msg } as SignInResponse);
            }),
          ),
      );
      if (res.ok && res.session) {
        this.authContext.setSession(res.session);
        const isSup =
          res.session.user?.role === UserRole.SiteSupervisor ||
          res.session.user?.role === UserRole.SiteEngineer;
        return { ok: true, redirectTo: res.redirectTo || (isSup ? '/supervisor/dashboard' : '/contractor/projects') };
      }
      return { ok: res.ok, redirectTo: res.redirectTo, error: res.error };
    } catch {
      return { ok: false, error: 'Network error updating password.' };
    }
  }

  /**
   * Staff Invitation Token Lookup & Activation (CON-SCR-007)
   */
  async fetchStaffInviteByToken(token: string): Promise<StaffInvitation | null> {
    const cleanToken = token.trim();
    if (!cleanToken) return null;

    try {
      return await firstValueFrom(
        this.http
          .get<StaffInvitation | null>(
            `${this.apiConfig.baseUrl}/auth/supervisor-invitations/${encodeURIComponent(cleanToken)}`,
          )
          .pipe(catchError(() => of(null))),
      );
    } catch {
      return null;
    }
  }

  async acceptStaffInvitation(req: StaffInviteAcceptRequest): Promise<SignInResponse> {
    if (!req.token?.trim()) {
      return { ok: false, error: 'Invitation token is required.' };
    }

    try {
      const res = await firstValueFrom(
        this.http
          .post<SignInResponse>(`${this.apiConfig.baseUrl}/auth/supervisor-invitations/accept`, req, {
            withCredentials: true,
          })
          .pipe(
            catchError((err) => {
              const msg = this.extractErrorMessage(err, 'Could not accept invitation.');
              return of({ ok: false, error: msg } as SignInResponse);
            }),
          ),
      );
      if (res.ok && res.session) {
        this.authContext.setSession(res.session);
        const isSup =
          res.session.user?.role === UserRole.SiteSupervisor ||
          res.session.user?.role === UserRole.SiteEngineer;
        return { ...res, redirectTo: res.redirectTo || (isSup ? '/supervisor/dashboard' : '/contractor/projects') };
      }
      return res;
    } catch {
      return { ok: false, error: 'Network error accepting staff invitation.' };
    }
  }

  async changePassword(
    currentPassword: string | undefined,
    newPassword: string,
  ): Promise<{ ok: boolean; error?: string }> {
    try {
      const res = await firstValueFrom(
        this.http
          .post<{ ok: boolean; error?: string }>(
            `${this.apiConfig.baseUrl}/me/change-password`,
            {
              currentPassword: currentPassword?.trim() ? currentPassword : null,
              newPassword,
            },
            { withCredentials: true },
          )
          .pipe(
            catchError((err) =>
              of({ ok: false, error: this.extractErrorMessage(err, 'Could not update password.') }),
            ),
          ),
      );
      return res;
    } catch {
      return { ok: false, error: 'Network error updating password.' };
    }
  }

  async deactivateAccount(
    currentPassword?: string,
    confirmationText?: string,
  ): Promise<{ ok: boolean; error?: string }> {
    try {
      const res = await firstValueFrom(
        this.http
          .post<{ ok: boolean; deactivated?: boolean; error?: string }>(
            `${this.apiConfig.baseUrl}/me/deactivate-account`,
            {
              currentPassword: currentPassword?.trim() ? currentPassword : null,
              confirmationText: confirmationText?.trim() || null,
            },
            { withCredentials: true },
          )
          .pipe(
            catchError((err) =>
              of({ ok: false, error: this.extractErrorMessage(err, 'Could not deactivate account.') }),
            ),
          ),
      );
      if (res.ok) {
        this.authContext.clearSession();
      }
      return res;
    } catch {
      return { ok: false, error: 'Network error deactivating account.' };
    }
  }
}

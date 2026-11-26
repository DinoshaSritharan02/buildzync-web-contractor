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
  GoogleExchangeRequest,
  GoogleExchangeResponse,
  GoogleOnboardingRequest,
  SignInResponse,
  StaffInvitation,
  StaffInviteAcceptRequest,
  UserRole,
} from './auth.models';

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

  /**
   * Contractor & Staff Sign-In (CON-SCR-002)
   */
  async signInContractor(email: string, password: string): Promise<SignInResponse> {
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
            },
            { withCredentials: true },
          )
          .pipe(
            catchError((err) => {
              const msg = this.extractErrorMessage(err, 'Sign in failed.');
              return of({ ok: false, error: msg } as SignInResponse);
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
      !data.legalName.trim() ||
      !data.businessRegNo.trim()
    ) {
      return {
        ok: false,
        requiresOtp: false,
        email,
        error: 'Please complete your name, work email, mobile phone, legal firm name, and BRN.',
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

  async continueWithGoogle(_email?: string): Promise<SignInResponse> {
    // Do not fabricate an attempt ID or ID token. Call initiateGoogleAttempt + exchangeGoogleProof
    // with real Google Identity Services proof once the client SDK adapter is wired.
    return {
      ok: false,
      error: 'Google sign-in is not configured for this build. No authentication request was sent.',
    };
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

  async completePasswordReset(
    email: string,
    otpCode: string,
    newPassword: string,
  ): Promise<{ ok: boolean; error?: string }> {
    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail || !otpCode.trim()) {
      return { ok: false, error: 'Enter your email and 6-digit recovery code.' };
    }
    if (newPassword.trim().length < 6) {
      return { ok: false, error: 'New password must be at least 6 characters.' };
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
        return { ok: true, redirectTo: res.redirectTo || '/contractor/projects' };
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
        return { ...res, redirectTo: res.redirectTo || '/contractor/projects' };
      }
      return res;
    } catch {
      return { ok: false, error: 'Network error accepting staff invitation.' };
    }
  }
}

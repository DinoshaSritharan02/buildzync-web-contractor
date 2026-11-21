import { Injectable, inject, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Router } from '@angular/router';
import { firstValueFrom, of } from 'rxjs';
import { catchError } from 'rxjs/operators';
import { API_CONFIG } from '../http/api-config';
import { AuthContextService, MOCK_CONTRACTOR_PM_USER, MOCK_SUPERVISOR_USER } from './auth-context.service';
import {
  AuthSession,
  AuthUser,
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

const MOCK_INVITATIONS: StaffInvitation[] = [
  {
    id: 'inv-001',
    orgId: 'org-cont-001',
    orgName: 'PrimeBuild Construction Ltd',
    inviteeName: 'Tharindu Silva',
    inviteeEmail: 'tharindu.silva@apexbuild.lk',
    inviteePhone: '+94 77 123 4567',
    role: UserRole.SiteSupervisor,
    assignedProjectIds: ['proj-active-001'],
    packageScope: 'Substructure & Structural Concrete Works',
    canAttestReceipt: true,
    status: 'PendingInvite',
    invitedByPmName: 'Kamal Perera',
    invitedAt: '2026-11-18T10:00:00Z',
    expiresAt: '2026-12-18T10:00:00Z',
    token: 'inv_tharindu_site_lead',
  },
  {
    id: 'inv-002',
    orgId: 'org-cont-001',
    orgName: 'PrimeBuild Construction Ltd',
    inviteeName: 'Chamara Fernando',
    inviteeEmail: 'chamara.fernando@apexbuild.lk',
    inviteePhone: '+94 77 987 6543',
    role: UserRole.SiteEngineer,
    assignedProjectIds: ['proj-active-001', 'proj-active-002'],
    packageScope: 'MEP & Quality Assurance Coordination',
    canAttestReceipt: false,
    status: 'PendingInvite',
    invitedByPmName: 'Kamal Perera',
    invitedAt: '2026-11-18T11:00:00Z',
    expiresAt: '2026-12-18T11:00:00Z',
    token: 'inv_chamara_site_eng',
  },
];

@Injectable({
  providedIn: 'root',
})
export class AuthService {
  private readonly http = inject(HttpClient);
  private readonly apiConfig = inject(API_CONFIG);
  private readonly authContext = inject(AuthContextService);
  private readonly router = inject(Router);

  private readonly invitations = signal<StaffInvitation[]>([...MOCK_INVITATIONS]);

  /**
   * Contractor & Staff Sign-In (CON-SCR-002)
   */
  async signInContractor(email: string, password: string): Promise<SignInResponse> {
    const normalized = email.trim().toLowerCase();
    if (!normalized || !password.trim()) {
      return { ok: false, error: 'Enter your registered email address and password.' };
    }

    if (this.authContext.isDevEnvironment()) {
      if (normalized === 'nimal.perera@apexbuild.lk' || normalized === 'pm@buildzync.lk') {
        if (password === 'wrongpass') {
          return { ok: false, error: 'Incorrect email or password.' };
        }
        const user: AuthUser = {
          id: 'usr_pm_nimal',
          email: normalized,
          fullName: 'Eng. Nimal Perera',
          role: UserRole.ContractorPM,
          organisationId: 'org-cont-001',
          organisationName: 'Apex Build Contractors Ltd',
          assignedProjectIds: ['proj-active-001', 'proj-active-002'],
        };
        const session: AuthSession = {
          accessToken: 'bz_test_token_pm',
          refreshToken: 'bz_test_refresh_pm',
          expiresAt: new Date(Date.now() + 3600000).toISOString(),
          user,
        };
        this.authContext.setSession(session);
        return { ok: true, session, redirectTo: '/contractor/dashboard', userId: user.id };
      }

      if (normalized === 'tharindu.silva@apexbuild.lk' || normalized === 'supervisor@buildzync.lk') {
        if (password === 'wrongpass') {
          return { ok: false, error: 'Incorrect email or password.' };
        }
        const user: AuthUser = {
          id: 'usr_sup_tharindu',
          email: normalized,
          fullName: 'S. Tharindu Silva',
          role: UserRole.SiteSupervisor,
          organisationId: 'org-cont-001',
          organisationName: 'Apex Build Contractors Ltd',
          assignedProjectIds: ['proj-active-001'],
        };
        const session: AuthSession = {
          accessToken: 'bz_test_token_sup',
          refreshToken: 'bz_test_refresh_sup',
          expiresAt: new Date(Date.now() + 3600000).toISOString(),
          user,
        };
        this.authContext.setSession(session);
        return { ok: true, session, redirectTo: '/supervisor/dashboard', userId: user.id };
      }

      if (normalized === 'pending@company.lk') {
        return { ok: false, requiresOtp: true, userId: 'usr-pending-01' };
      }

      if (normalized === 'firstlogin@company.lk') {
        return { ok: false, requiresPasswordChange: true, userId: 'usr-firstlogin-01' };
      }
    }

    // Live HTTP call (M1-09 typed integration path)
    try {
      const res = await firstValueFrom(
        this.http
          .post<SignInResponse>(`${this.apiConfig.baseUrl}/auth/sign-in`, {
            email: normalized,
            password,
          })
          .pipe(
            catchError((err) => {
              const msg = err.error?.detail || err.error?.title || 'Sign in failed.';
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
    if (!data.fullName.trim() || !email || !data.legalName.trim()) {
      return { ok: false, requiresOtp: false, email, error: 'Please complete your name, work email, and company name.' };
    }

    if (this.authContext.isDevEnvironment()) {
      return { ok: true, requiresOtp: true, email };
    }

    try {
      const res = await firstValueFrom(
        this.http
          .post<ContractorRegisterResponse>(`${this.apiConfig.baseUrl}/auth/contractor/register`, data)
          .pipe(
            catchError((err) => {
              const msg = err.error?.detail || err.error?.title || 'Registration error.';
              return of({ ok: false, requiresOtp: false, email, error: msg } as ContractorRegisterResponse);
            }),
          ),
      );
      return res;
    } catch {
      return { ok: false, requiresOtp: false, email, error: 'Network error during registration.' };
    }
  }

  /**
   * OTP Verification (CON-SCR-004)
   */
  async verifyContractorOtp(email: string, code: string): Promise<SignInResponse> {
    const cleanCode = code.trim();
    if (this.authContext.isDevEnvironment()) {
      if (cleanCode !== '123456' && cleanCode !== '000000') {
        return { ok: false, error: 'Invalid verification code. Use demo code 123456.' };
      }
      const user: AuthUser = {
        id: `usr_pm_${Date.now()}`,
        email: email.trim().toLowerCase(),
        fullName: 'Eng. Registered Contractor',
        role: UserRole.ContractorPM,
        organisationId: `org_${Date.now()}`,
        organisationName: 'Registered Contracting Firm',
        assignedProjectIds: [],
      };
      const session: AuthSession = {
        accessToken: 'bz_test_token_new_pm',
        refreshToken: 'bz_test_refresh_new_pm',
        expiresAt: new Date(Date.now() + 3600000).toISOString(),
        user,
      };
      this.authContext.setSession(session);
      return { ok: true, session, redirectTo: '/contractor/dashboard', userId: user.id };
    }

    try {
      const res = await firstValueFrom(
        this.http
          .post<SignInResponse>(`${this.apiConfig.baseUrl}/auth/mfa/verify`, {
            email: email.trim().toLowerCase(),
            code: cleanCode,
          })
          .pipe(
            catchError((err) => {
              const msg = err.error?.detail || err.error?.title || 'OTP verification failed.';
              return of({ ok: false, error: msg } as SignInResponse);
            }),
          ),
      );
      if (res.ok && res.session) {
        this.authContext.setSession(res.session);
        return { ...res, redirectTo: '/contractor/dashboard' };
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
      this.http.post<GoogleExchangeResponse>(`${this.apiConfig.baseUrl}/auth/google/exchange`, req),
    );
  }

  async completeGoogleOnboarding(req: GoogleOnboardingRequest): Promise<AuthSession> {
    return firstValueFrom(
      this.http.post<AuthSession>(`${this.apiConfig.baseUrl}/auth/google/onboarding/complete`, req),
    );
  }

  async continueWithGoogle(
    email: string,
    fullName?: string,
    legalName?: string,
  ): Promise<SignInResponse> {
    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail) {
      return { ok: false, error: 'Select or enter a Google account email.' };
    }

    if (this.authContext.isDevEnvironment()) {
      const isSupervisor = cleanEmail.includes('tharindu') || cleanEmail.includes('supervisor');
      const role = isSupervisor ? UserRole.SiteSupervisor : UserRole.ContractorPM;
      const user: AuthUser = {
        id: isSupervisor ? 'usr_sup_tharindu' : 'usr_pm_nimal',
        email: cleanEmail,
        fullName: fullName || (isSupervisor ? 'S. Tharindu Silva' : 'Eng. Nimal Perera'),
        role,
        organisationId: 'org-cont-001',
        organisationName: legalName || 'Apex Build Contractors Ltd',
        assignedProjectIds: ['proj-active-001'],
      };
      const session: AuthSession = {
        accessToken: `bz_google_token_${Date.now()}`,
        refreshToken: `bz_google_refresh_${Date.now()}`,
        expiresAt: new Date(Date.now() + 3600000).toISOString(),
        user,
      };
      this.authContext.setSession(session);
      return {
        ok: true,
        session,
        redirectTo: role === UserRole.ContractorPM ? '/contractor/dashboard' : '/contractor/projects',
        userId: user.id,
      };
    }

    try {
      const exchange = await this.exchangeGoogleProof({
        attemptId: `att_${Date.now()}`,
        idToken: `mock_id_token_${cleanEmail}`,
      });
      if (exchange.session) {
        this.authContext.setSession(exchange.session);
        return { ok: true, session: exchange.session, redirectTo: '/contractor/dashboard' };
      }
      return { ok: false, error: 'Google authentication completed but no active session returned.' };
    } catch {
      return { ok: false, error: 'Google sign in integration pending Dev1 backend deployment.' };
    }
  }

  /**
   * Password Recovery (CON-SCR-005)
   */
  async requestPasswordReset(email: string): Promise<{ ok: boolean; error?: string }> {
    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail) return { ok: false, error: 'Enter your registered work email.' };

    if (this.authContext.isDevEnvironment()) {
      return { ok: true };
    }

    try {
      return await firstValueFrom(
        this.http
          .post<{ ok: boolean }>(`${this.apiConfig.baseUrl}/auth/recovery/start`, { email: cleanEmail })
          .pipe(
            catchError((err) => {
              const msg = err.error?.detail || err.error?.title || 'Could not locate account.';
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
    if (this.authContext.isDevEnvironment()) {
      if (otpCode.trim() !== '123456' && otpCode.trim() !== '000000') {
        return { ok: false, error: 'Invalid verification code. Enter code 123456.' };
      }
      if (newPassword.trim().length < 6) {
        return { ok: false, error: 'New password must be at least 6 characters.' };
      }
      return { ok: true };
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
              const msg = err.error?.detail || err.error?.title || 'Password reset failed.';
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

    if (this.authContext.isDevEnvironment()) {
      const user: AuthUser = {
        ...MOCK_SUPERVISOR_USER,
        id: userId,
      };
      this.authContext.setUser(user);
      return { ok: true, redirectTo: '/contractor/projects' };
    }

    return { ok: true, redirectTo: '/contractor/projects' };
  }

  /**
   * Staff Invitation Token Lookup & Activation (CON-SCR-007)
   */
  getStaffInviteByToken(token: string): StaffInvitation | null {
    if (!token) return null;
    return this.invitations().find((inv) => inv.token === token.trim()) ?? null;
  }

  async acceptStaffInvitation(req: StaffInviteAcceptRequest): Promise<SignInResponse> {
    const inv = this.getStaffInviteByToken(req.token);
    if (!inv) {
      return { ok: false, error: 'Invitation token was not found or is invalid.' };
    }
    if (inv.status !== 'PendingInvite') {
      return {
        ok: false,
        error: `This invitation is currently ${inv.status} and cannot be activated again.`,
      };
    }

    if (this.authContext.isDevEnvironment()) {
      this.invitations.update((list) =>
        list.map((item) => (item.id === inv.id ? { ...item, status: 'Accepted' } : item)),
      );

      const user: AuthUser = {
        id: `usr_${inv.role.toLowerCase()}_${Date.now()}`,
        email: inv.inviteeEmail,
        fullName: req.fullName.trim() || inv.inviteeName,
        role: inv.role,
        organisationId: inv.orgId,
        organisationName: inv.orgName,
        assignedProjectIds: inv.assignedProjectIds,
      };

      const session: AuthSession = {
        accessToken: `bz_invite_token_${Date.now()}`,
        refreshToken: `bz_invite_refresh_${Date.now()}`,
        expiresAt: new Date(Date.now() + 3600000).toISOString(),
        user,
      };

      this.authContext.setSession(session);
      return { ok: true, session, redirectTo: '/contractor/projects', userId: user.id };
    }

    try {
      const res = await firstValueFrom(
        this.http
          .post<SignInResponse>(`${this.apiConfig.baseUrl}/auth/supervisor-invitations/accept`, req)
          .pipe(
            catchError((err) => {
              const msg = err.error?.detail || err.error?.title || 'Could not accept invitation.';
              return of({ ok: false, error: msg } as SignInResponse);
            }),
          ),
      );
      if (res.ok && res.session) {
        this.authContext.setSession(res.session);
        return { ...res, redirectTo: '/contractor/projects' };
      }
      return res;
    } catch {
      return { ok: false, error: 'Network error accepting staff invitation.' };
    }
  }

  /**
   * 1-Click Demo Persona Switcher (Dev Mode Only)
   */
  switchDemoPersona(userId: string): void {
    if (!this.authContext.isDevEnvironment()) return;
    if (userId.includes('sup') || userId.includes('tharindu')) {
      this.authContext.switchRole(UserRole.SiteSupervisor);
      void this.router.navigateByUrl('/supervisor/dashboard');
    } else {
      this.authContext.switchRole(UserRole.ContractorPM);
      void this.router.navigateByUrl('/contractor/dashboard');
    }
  }
}

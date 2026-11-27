import { Injectable, InjectionToken, computed, inject, isDevMode, signal } from '@angular/core';
import { AuthSession, AuthUser, UserRole } from './auth.models';

export const IS_DEV_MODE = new InjectionToken<boolean>('IS_DEV_MODE', {
  providedIn: 'root',
  factory: () => false,
});

/** @deprecated Test-only fixture constant for unrelated feature specs; never auto-loaded at runtime. */
export const MOCK_CONTRACTOR_PM_USER: AuthUser = {
  id: 'usr-pm-001',
  email: 'pm@buildzync.lk',
  fullName: 'Kamal Perera (PM)',
  role: UserRole.ContractorPM,
  organisationId: 'org-cont-001',
  organisationName: 'PrimeBuild Construction Ltd',
  assignedProjectIds: ['proj-active-001', 'proj-active-002'],
};

/** @deprecated Test-only fixture constant for unrelated feature specs; never auto-loaded at runtime. */
export const MOCK_SUPERVISOR_USER: AuthUser = {
  id: 'usr-sup-001',
  email: 'supervisor@buildzync.lk',
  fullName: 'Sunil Silva (Site Supervisor)',
  role: UserRole.SiteSupervisor,
  organisationId: 'org-cont-001',
  organisationName: 'PrimeBuild Construction Ltd',
  assignedProjectIds: ['proj-active-001'],
};

@Injectable({
  providedIn: 'root',
})
export class AuthContextService {
  private readonly devMode = inject(IS_DEV_MODE);

  /** Always initialize unauthenticated; sessions come exclusively from verified backend auth. */
  private readonly _currentUser = signal<AuthUser | null>(null);
  private readonly _accessToken = signal<string | null>(null);

  public readonly currentUser = this._currentUser.asReadonly();
  public readonly accessToken = this._accessToken.asReadonly();
  public readonly isDevEnvironment = computed(() => isDevMode() && this.devMode);
  public readonly isAuthenticated = computed(() => this._currentUser() !== null);
  public readonly currentRole = computed(() => this._currentUser()?.role ?? null);
  public readonly isPM = computed(() => this._currentUser()?.role === UserRole.ContractorPM);
  public readonly isSupervisor = computed(
    () =>
      this._currentUser()?.role === UserRole.SiteSupervisor ||
      this._currentUser()?.role === UserRole.SiteEngineer,
  );

  /**
   * Future M1 real Google OIDC -> BuildZync session integration boundary.
   * Accepts a verified backend session without inventing OIDC endpoints in M0.
   */
  public setSession(session: AuthSession | null): void {
    this._accessToken.set(session?.accessToken ?? null);
    this._currentUser.set(session?.user ?? null);
  }

  public setUser(user: AuthUser | null): void {
    this._currentUser.set(user);
    if (!user) {
      this._accessToken.set(null);
    }
  }

  public clearSession(): void {
    this._currentUser.set(null);
    this._accessToken.set(null);
  }

  /** Test-only role helper; disabled unless IS_DEV_MODE is explicitly provided as true. */
  public switchRole(role: UserRole): void {
    if (!this.devMode) {
      return;
    }
    if (role === UserRole.ContractorPM) {
      this._currentUser.set(MOCK_CONTRACTOR_PM_USER);
    } else if (role === UserRole.SiteSupervisor || role === UserRole.SiteEngineer) {
      this._currentUser.set(MOCK_SUPERVISOR_USER);
    }
  }

  /**
   * UX convenience check only; backend API remains authoritative for project access control.
   */
  public hasProjectAccess(projectId: string): boolean {
    const user = this._currentUser();
    if (!user) return false;
    if (user.role === UserRole.ContractorPM) return true;
    return user.assignedProjectIds.includes(projectId);
  }
}

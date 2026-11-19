import { Injectable, computed, isDevMode, signal } from '@angular/core';
import { AuthUser, UserRole } from './auth.models';

export const MOCK_CONTRACTOR_PM_USER: AuthUser = {
  id: 'usr-pm-001',
  email: 'pm@buildzync.lk',
  fullName: 'Kamal Perera (PM)',
  role: UserRole.ContractorPM,
  organisationId: 'org-cont-001',
  organisationName: 'PrimeBuild Construction Ltd',
  assignedProjectIds: ['proj-active-001', 'proj-active-002'],
};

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
  /**
   * In development/test mode, initialize with the mock PM user for fixture testing.
   * In production mode, initialize as unauthenticated (null).
   */
  private readonly _currentUser = signal<AuthUser | null>(
    isDevMode() ? MOCK_CONTRACTOR_PM_USER : null,
  );

  public readonly currentUser = this._currentUser.asReadonly();
  public readonly isAuthenticated = computed(() => this._currentUser() !== null);
  public readonly currentRole = computed(() => this._currentUser()?.role ?? null);
  public readonly isPM = computed(() => this._currentUser()?.role === UserRole.ContractorPM);
  public readonly isSupervisor = computed(
    () =>
      this._currentUser()?.role === UserRole.SiteSupervisor ||
      this._currentUser()?.role === UserRole.SiteEngineer,
  );

  public setUser(user: AuthUser | null): void {
    this._currentUser.set(user);
  }

  public clearSession(): void {
    this._currentUser.set(null);
  }

  /**
   * SECURITY SAFEGUARD:
   * switchRole is purely a development/testing fixture tool for Dev4/Dev3 to test UI states.
   * It is strictly disabled in production builds.
   */
  public switchRole(role: UserRole): void {
    if (!isDevMode()) {
      return;
    }
    if (role === UserRole.ContractorPM) {
      this._currentUser.set(MOCK_CONTRACTOR_PM_USER);
    } else if (role === UserRole.SiteSupervisor || role === UserRole.SiteEngineer) {
      this._currentUser.set(MOCK_SUPERVISOR_USER);
    }
  }

  public hasProjectAccess(projectId: string): boolean {
    const user = this._currentUser();
    if (!user) return false;
    if (user.role === UserRole.ContractorPM) return true;
    return user.assignedProjectIds.includes(projectId);
  }
}

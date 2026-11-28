import { Injectable, computed, signal } from '@angular/core';
import { AuthSession, AuthUser, UserRole } from './auth.models';

@Injectable({
  providedIn: 'root',
})
export class AuthContextService {
  /** Always initialize unauthenticated; sessions come exclusively from verified backend auth. */
  private readonly _currentUser = signal<AuthUser | null>(null);
  private readonly _accessToken = signal<string | null>(null);

  public readonly currentUser = this._currentUser.asReadonly();
  public readonly accessToken = this._accessToken.asReadonly();
  public readonly isAuthenticated = computed(() => this._currentUser() !== null);
  public readonly currentRole = computed(() => this._currentUser()?.role ?? null);
  public readonly isPM = computed(() => this._currentUser()?.role === UserRole.ContractorPM);
  public readonly isSupervisor = computed(
    () =>
      this._currentUser()?.role === UserRole.SiteSupervisor ||
      this._currentUser()?.role === UserRole.SiteEngineer,
  );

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

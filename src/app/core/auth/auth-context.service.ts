import { Injectable, computed, signal } from '@angular/core';
import { AuthSession, AuthUser, UserRole } from './auth.models';

@Injectable({
  providedIn: 'root',
})
export class AuthContextService {
  /** User metadata + active session token persisted in sessionStorage so F5/tab-sleep never logs out. */
  private readonly _currentUser = signal<AuthUser | null>(this.readStoredUser());
  private readonly _accessToken = signal<string | null>(this.readStoredToken());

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
    this.persistUser(session?.user ?? null);
    this.persistToken(session?.accessToken ?? null, session?.expiresAt ?? null);
  }

  public setUser(user: AuthUser | null): void {
    this._currentUser.set(user);
    this.persistUser(user);
    if (!user) {
      this._accessToken.set(null);
      this.persistToken(null, null);
    }
  }

  public clearSession(): void {
    this._currentUser.set(null);
    this._accessToken.set(null);
    this.persistUser(null);
    this.persistToken(null, null);
  }

  private readStoredUser(): AuthUser | null {
    try {
      const raw = globalThis.sessionStorage?.getItem('buildzync_contractor_user');
      if (!raw) return null;
      const user = JSON.parse(raw) as AuthUser;
      return user?.id && user?.role ? user : null;
    } catch {
      return null;
    }
  }

  private persistUser(user: AuthUser | null): void {
    try {
      if (user) globalThis.sessionStorage?.setItem('buildzync_contractor_user', JSON.stringify(user));
      else globalThis.sessionStorage?.removeItem('buildzync_contractor_user');
    } catch {
      // Storage can be unavailable in private browsing; the active in-memory session still works.
    }
  }

  private readStoredToken(): string | null {
    try {
      const raw = globalThis.sessionStorage?.getItem('buildzync_contractor_token');
      if (!raw) return null;
      const parsed = JSON.parse(raw) as { token?: string; expiresAt?: string };
      if (!parsed?.token) return null;
      if (parsed.expiresAt) {
        const expMs = Date.parse(parsed.expiresAt);
        if (Number.isFinite(expMs) && expMs <= Date.now()) {
          globalThis.sessionStorage?.removeItem('buildzync_contractor_token');
          return null;
        }
      }
      return parsed.token;
    } catch {
      return null;
    }
  }

  private persistToken(token: string | null, expiresAt: string | null): void {
    try {
      if (token) {
        globalThis.sessionStorage?.setItem(
          'buildzync_contractor_token',
          JSON.stringify({ token, expiresAt }),
        );
      } else {
        globalThis.sessionStorage?.removeItem('buildzync_contractor_token');
      }
    } catch {
      // Ignore storage failures in restricted browsing modes.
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

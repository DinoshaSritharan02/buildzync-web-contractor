import { Injectable, inject, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable, firstValueFrom, of } from 'rxjs';
import { catchError, map, shareReplay, switchMap, tap } from 'rxjs/operators';
import { API_CONFIG } from '../http/api-config';
import { AuthContextService } from './auth-context.service';

export interface CsrfResponse {
  csrfToken: string;
}

export interface RefreshSessionResponse {
  accessToken: string;
  tokenType: string;
  expiresIn: number;
  expiresAt: string;
}

@Injectable({
  providedIn: 'root',
})
export class SessionService {
  private readonly http = inject(HttpClient);
  private readonly apiConfig = inject(API_CONFIG);
  private readonly authContext = inject(AuthContextService);

  private readonly _csrfToken = signal<string | null>(null);
  public readonly csrfToken = this._csrfToken.asReadonly();

  // Single-flight in-memory refresh observable to prevent concurrent stampedes
  private inFlightRefresh$: Observable<RefreshSessionResponse> | null = null;

  /**
   * Bootstraps CSRF token from the server via GET /v1/auth/session/csrf
   * Uses { withCredentials: true } so session cookies are acknowledged.
   */
  async bootstrapCsrf(): Promise<string | null> {
    try {
      const token = await firstValueFrom(this.ensureCsrf());
      return token;
    } catch {
      return null;
    }
  }

  /** Restores the in-memory access token from the HttpOnly refresh cookie on a page reload. */
  async restoreSession(): Promise<void> {
    if (!this.authContext.currentUser()) return;
    try {
      await firstValueFrom(this.refreshSession());
    } catch (error: unknown) {
      const status = (error as { status?: number } | null)?.status;
      if (status === 401 || status === 403) {
        this.authContext.clearSession();
      }
      // Preserve session on transient timeout (408), offline (0), or Render cold-start (5xx).
    }
  }

  /**
   * Ensures a valid CSRF token is present in memory.
   * If missing, requests one from GET /v1/auth/session/csrf.
   */
  ensureCsrf(): Observable<string | null> {
    const existing = this._csrfToken();
    if (existing) {
      return of(existing);
    }
    return this.http
      .get<CsrfResponse>(`${this.apiConfig.baseUrl}/auth/session/csrf`, {
        withCredentials: true,
      })
      .pipe(
        map((res) => {
          if (res?.csrfToken) {
            this._csrfToken.set(res.csrfToken);
            return res.csrfToken;
          }
          return null;
        }),
        catchError(() => of(null))
      );
  }

  /**
   * Refreshes the session using the HttpOnly cookie `buildzync_refresh`
   * and the CSRF token header `X-CSRF-Token`.
   * Enforces single-flight concurrency to prevent concurrent rotation conflicts.
   */
  refreshSession(): Observable<RefreshSessionResponse> {
    if (this.inFlightRefresh$) {
      return this.inFlightRefresh$;
    }

    this.inFlightRefresh$ = this.ensureCsrf().pipe(
      switchMap((csrf) => {
        const headers: Record<string, string> = {
          'X-BuildZync-Portal': 'Standard',
        };
        if (csrf) {
          headers['X-CSRF-Token'] = csrf;
        }

        return this.http.post<RefreshSessionResponse>(
          `${this.apiConfig.baseUrl}/auth/session/refresh`,
          {},
          { withCredentials: true, headers }
        );
      }),
      tap((res) => {
        if (res?.accessToken) {
          const user = this.authContext.currentUser();
          if (user) {
            this.authContext.setSession({
              accessToken: res.accessToken,
              refreshToken: '', // Kept securely in HttpOnly cookie
              expiresAt: res.expiresAt,
              user,
            });
          }
        }
      }),
      shareReplay(1),
      tap({
        complete: () => {
          this.inFlightRefresh$ = null;
        },
        error: () => {
          this.inFlightRefresh$ = null;
          this._csrfToken.set(null);
        },
      })
    );

    return this.inFlightRefresh$;
  }

  /**
   * Revokes the active session family on the server via POST /v1/auth/sign-out
   */
  async signOut(): Promise<void> {
    try {
      const csrf = this._csrfToken() ?? (await firstValueFrom(this.ensureCsrf()));
      const headers: Record<string, string> = {
        'X-BuildZync-Portal': 'Standard',
      };
      if (csrf) {
        headers['X-CSRF-Token'] = csrf;
      }
      await firstValueFrom(
        this.http
          .post(`${this.apiConfig.baseUrl}/auth/sign-out`, {}, { withCredentials: true, headers })
          .pipe(catchError(() => of(null)))
      );
    } finally {
      this._csrfToken.set(null);
      this.authContext.clearSession();
    }
  }
}

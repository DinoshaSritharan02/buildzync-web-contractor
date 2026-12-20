import { HttpContextToken, HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { Router } from '@angular/router';
import { TimeoutError, catchError, switchMap, throwError, timeout } from 'rxjs';
import { AuthContextService } from '../auth/auth-context.service';
import { SessionService } from '../auth/session.service';
import { API_CONFIG } from './api-config';
import { parseHttpError } from './api-error.model';

export const IS_RETRIED = new HttpContextToken<boolean>(() => false);

export const errorInterceptor: HttpInterceptorFn = (req, next) => {
  const router = inject(Router);
  const authContext = inject(AuthContextService);
  const sessionService = inject(SessionService);
  const apiConfig = inject(API_CONFIG);

  const trimmedBaseUrl = apiConfig.baseUrl.replace(/\/+$/, '');
  const isAbsoluteBaseUrl =
    trimmedBaseUrl.startsWith('http://') || trimmedBaseUrl.startsWith('https://');
  const apiOrigin = isAbsoluteBaseUrl ? trimmedBaseUrl.replace(/\/v1$/, '') : '';

  const shouldPrependBaseUrl =
    !req.url.startsWith('http://') &&
    !req.url.startsWith('https://') &&
    !req.url.startsWith('/');
  const shouldPrependOriginToV1 =
    isAbsoluteBaseUrl && (req.url === '/v1' || req.url.startsWith('/v1/'));

  const token = authContext.accessToken();
  const isAuthPublicEndpoint =
    req.url.includes('/auth/sign-in') ||
    req.url.includes('/auth/contractor/register') ||
    req.url.includes('/auth/google/') ||
    req.url.includes('/auth/recovery/');

  let normalizedReq = shouldPrependOriginToV1
    ? req.clone({
        url: `${apiOrigin}${req.url}`,
      })
    : shouldPrependBaseUrl
      ? req.clone({
          url: `${trimmedBaseUrl}/${req.url.replace(/^\/+/, '')}`,
        })
      : req;

  if (token && !normalizedReq.headers.has('Authorization') && !isAuthPublicEndpoint) {
    normalizedReq = normalizedReq.clone({
      setHeaders: {
        Authorization: `Bearer ${token}`,
      },
    });
  }

  const stream$ =
    apiConfig.timeoutMs > 0
      ? next(normalizedReq).pipe(timeout(apiConfig.timeoutMs))
      : next(normalizedReq);

  return stream$.pipe(
    catchError((error: unknown) => {
      if (error instanceof TimeoutError) {
        return throwError(() => parseHttpError(408, 'Request timed out'));
      }

      if (error instanceof HttpErrorResponse) {
        const apiError = parseHttpError(error.status, error.error);

        // SECURITY & UX SAFEGUARD:
        // Do not attempt refresh on auth endpoints, login routes, or already-retried requests
        const isAuthEndpoint =
          normalizedReq.url.includes('/auth/') ||
          normalizedReq.url.includes('/session/refresh') ||
          normalizedReq.url.includes('/session/csrf');
        const isOnAuthRoute = router.url?.startsWith('/auth') ?? false;
        const isAlreadyRetried =
          normalizedReq.context.get(IS_RETRIED) ||
          normalizedReq.headers.has('X-BuildZync-Retried');

        if (error.status === 401) {
          if (!isAuthEndpoint && !isOnAuthRoute && !isAlreadyRetried && authContext.isAuthenticated()) {
            return sessionService.refreshSession().pipe(
              switchMap((refreshRes) => {
                const retryReq = normalizedReq.clone({
                  setHeaders: {
                    Authorization: `Bearer ${refreshRes.accessToken}`,
                    'X-BuildZync-Retried': '1',
                  },
                  context: normalizedReq.context.set(IS_RETRIED, true),
                });
                return next(retryReq);
              }),
              catchError((refreshError: unknown) => {
                const refreshStatus = (refreshError as { status?: number } | null)?.status;
                if (refreshStatus === 401 || refreshStatus === 403) {
                  authContext.clearSession();
                  void router.navigate(['/auth']);
                  return throwError(() => apiError);
                }
                // Keep session alive on transient timeout (408), network blip (0), or server wake-up (5xx).
                return throwError(() =>
                  refreshError && typeof refreshError === 'object' && 'status' in refreshError
                    ? refreshError
                    : parseHttpError(0, refreshError),
                );
              })
            );
          }

          if (!isAuthEndpoint && !isOnAuthRoute) {
            authContext.clearSession();
            void router.navigate(['/auth']);
          }
        }

        if (error.status === 403 && !isOnAuthRoute) {
          const code = (apiError.code || '').toLowerCase();
          const msg = (apiError.detail || apiError.title || '').toLowerCase();
          if (code.includes('suspend') || msg.includes('account suspended') || msg.includes('organisation suspended')) {
            void router.navigate(['/restricted/suspended']);
          }
        }

        return throwError(() => apiError);
      }

      return throwError(() => parseHttpError(0, error));
    }),
  );
};

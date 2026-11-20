import { HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { Router } from '@angular/router';
import { TimeoutError, catchError, throwError, timeout } from 'rxjs';
import { AuthContextService } from '../auth/auth-context.service';
import { API_CONFIG } from './api-config';
import { parseHttpError } from './api-error.model';

export const errorInterceptor: HttpInterceptorFn = (req, next) => {
  const router = inject(Router);
  const authContext = inject(AuthContextService);
  const apiConfig = inject(API_CONFIG);

  const shouldPrependBaseUrl =
    !req.url.startsWith('http://') &&
    !req.url.startsWith('https://') &&
    !req.url.startsWith('/');

  const normalizedReq = shouldPrependBaseUrl
    ? req.clone({
        url: `${apiConfig.baseUrl.replace(/\/+$/, '')}/${req.url.replace(/^\/+/, '')}`,
      })
    : req;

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
        // Only clear session & redirect to /auth if NOT already on /auth or calling an /auth/ endpoint.
        const isAuthEndpoint = normalizedReq.url.includes('/auth/');
        const isOnAuthRoute = router.url?.startsWith('/auth') ?? false;
        if (error.status === 401 && !isAuthEndpoint && !isOnAuthRoute) {
          authContext.clearSession();
          void router.navigate(['/auth']);
        }

        return throwError(() => apiError);
      }

      return throwError(() => parseHttpError(0, error));
    }),
  );
};

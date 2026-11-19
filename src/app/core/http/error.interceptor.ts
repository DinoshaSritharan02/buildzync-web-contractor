import { HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { Router } from '@angular/router';
import { catchError, throwError } from 'rxjs';
import { parseHttpError } from './api-error.model';

export const errorInterceptor: HttpInterceptorFn = (req, next) => {
  const router = inject(Router);

  return next(req).pipe(
    catchError((error: HttpErrorResponse) => {
      const apiError = parseHttpError(error.status, error.error);

      // SECURITY & UX SAFEGUARD:
      // Only redirect to /auth if the request is NOT already an auth attempt (e.g. login, OAuth exchange)
      const isAuthEndpoint = req.url.includes('/auth/');
      if (error.status === 401 && !isAuthEndpoint) {
        router.navigate(['/auth']);
      }

      return throwError(() => apiError);
    })
  );
};

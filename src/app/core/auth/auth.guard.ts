import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { AuthContextService } from './auth-context.service';
import { UserRole } from './auth.models';

/**
 * Navigation UX guard for authenticated Contractor/Supervisor routes.
 * Note: Client-side route guards are UX convenience only; backend APIs enforce authoritative access control.
 */
export const authGuard: CanActivateFn = () => {
  const authContext = inject(AuthContextService);
  const router = inject(Router);

  if (authContext.isAuthenticated()) {
    return true;
  }

  return router.createUrlTree(['/auth']);
};

/**
 * Role-based navigation UX guard restricting ContractorPM-only commercial routes from SiteSupervisors.
 * Note: Backend RBAC remains authoritative.
 */
export function roleGuard(allowedRoles: readonly UserRole[]): CanActivateFn {
  return () => {
    const authContext = inject(AuthContextService);
    const router = inject(Router);
    const role = authContext.currentRole();

    if (!authContext.isAuthenticated() || !role) {
      return router.createUrlTree(['/auth']);
    }

    if (allowedRoles.includes(role)) {
      return true;
    }

    if (authContext.isSupervisor()) {
      return router.createUrlTree(['/supervisor/dashboard']);
    }

    if (authContext.isPM()) {
      return router.createUrlTree(['/contractor/dashboard']);
    }

    return router.createUrlTree(['/auth']);
  };
}

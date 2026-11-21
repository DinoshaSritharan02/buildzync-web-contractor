import { Routes } from '@angular/router';

/**
 * Dev3 Feature Routes: Contractor Company Profile & Verification (CON-SCR-010)
 */
export const COMPANY_PROFILE_ROUTES: Routes = [
  {
    path: '',
    loadComponent: () =>
      import('./company-verification/company-verification').then(
        (m) => m.CompanyVerificationComponent,
      ),
  },
];

import { Routes } from '@angular/router';

/**
 * Dev3 Feature Routes: Contracts & Agreements (M3-04)
 * Provides direct route access to Agreement Review and Dual Confirmation
 */
export const AGREEMENTS_ROUTES: Routes = [
  {
    path: '',
    loadComponent: () =>
      import('../tenders/pages/tenders-quotations/tenders-quotations').then(
        (m) => m.TendersQuotationsComponent
      ),
  },
  {
    path: ':agreementId',
    loadComponent: () =>
      import('../tenders/pages/tenders-quotations/tenders-quotations').then(
        (m) => m.TendersQuotationsComponent
      ),
  },
];

import { Routes } from '@angular/router';

/**
 * Dev3 Feature Routes: BOQ & Quotations (CON-SCR-012 / M2-10)
 * Reuses the authoritative TendersQuotationsComponent so both /contractor/tenders
 * and /contractor/quotations share the single unified BOQ workspace.
 */
export const QUOTATIONS_ROUTES: Routes = [
  {
    path: '',
    loadComponent: () =>
      import('../tenders/pages/tenders-quotations/tenders-quotations').then(
        (m) => m.TendersQuotationsComponent,
      ),
  },
  {
    path: ':tenderId',
    loadComponent: () =>
      import('../tenders/pages/tenders-quotations/tenders-quotations').then(
        (m) => m.TendersQuotationsComponent,
      ),
  },
];

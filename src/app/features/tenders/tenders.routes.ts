import { Routes } from '@angular/router';

/**
 * Dev3 Feature Routes: Tenders, Direct Requests & Quotations (CON-SCR-012)
 *
 * M2-09: Contractor Tender Inbox, Scope Review, Accept/Decline Workflows,
 * Addendum Acknowledgment & Bid Eligibility.
 */
export const TENDERS_ROUTES: Routes = [
  {
    path: '',
    loadComponent: () =>
      import('./pages/tenders-quotations/tenders-quotations').then(
        (m) => m.TendersQuotationsComponent,
      ),
  },
  {
    path: ':tenderId',
    loadComponent: () =>
      import('./pages/tenders-quotations/tenders-quotations').then(
        (m) => m.TendersQuotationsComponent,
      ),
  },
];

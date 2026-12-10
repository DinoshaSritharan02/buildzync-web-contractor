import { Routes } from '@angular/router';

export const REPORTS_ROUTES: Routes = [
  {
    path: '',
    loadComponent: () =>
      import('./pages/contractor-reports/contractor-reports').then(
        (m) => m.ContractorReportsComponent
      ),
  },
];

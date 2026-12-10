import { Routes } from '@angular/router';

export const RESTRICTED_ROUTES: Routes = [
  {
    path: 'suspended',
    loadComponent: () =>
      import('./pages/restricted-states/restricted-states').then(
        (m) => m.RestrictedStatesComponent
      ),
  },
  {
    path: 'access-denied',
    loadComponent: () =>
      import('./pages/restricted-states/restricted-states').then(
        (m) => m.RestrictedStatesComponent
      ),
  },
  {
    path: 'project/:projectId',
    loadComponent: () =>
      import('./pages/restricted-states/restricted-states').then(
        (m) => m.RestrictedStatesComponent
      ),
  },
  {
    path: '**',
    redirectTo: 'access-denied',
  },
];

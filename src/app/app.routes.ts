import { Routes } from '@angular/router';

export const routes: Routes = [
  {
    path: '',
    pathMatch: 'full',
    redirectTo: 'contractor',
  },
  {
    path: 'contractor',
    loadComponent: () =>
      import('./shells/contractor-shell/contractor-shell').then(
        (m) => m.ContractorShell,
      ),
    children: [
      {
        path: '',
        loadComponent: () =>
          import(
            './features/contractor-dashboard/contractor-dashboard'
          ).then((m) => m.ContractorDashboard),
      },
      {
        path: 'dashboard',
        loadComponent: () =>
          import(
            './features/contractor-dashboard/contractor-dashboard'
          ).then((m) => m.ContractorDashboard),
      },
      // Dev4: Active project features (PM & Site Supervisor)
      {
        path: 'projects',
        loadChildren: () =>
          import('./features/active-projects/active-projects.routes').then(
            (m) => m.ACTIVE_PROJECTS_ROUTES,
          ),
      },
      // Dev3: Pre-active business features
      {
        path: 'tenders',
        loadChildren: () =>
          import('./features/tenders/tenders.routes').then(
            (m) => m.TENDERS_ROUTES,
          ),
      },
      {
        path: 'ai-vault',
        loadChildren: () =>
          import('./features/ai-vault/ai-vault.routes').then(
            (m) => m.AI_VAULT_ROUTES,
          ),
      },
      {
        path: 'staff',
        loadChildren: () =>
          import('./features/staff/staff.routes').then(
            (m) => m.STAFF_ROUTES,
          ),
      },
      {
        path: 'clients',
        loadChildren: () =>
          import('./features/clients/clients.routes').then(
            (m) => m.CLIENTS_ROUTES,
          ),
      },
      {
        path: 'profile',
        loadChildren: () =>
          import('./features/company-profile/company-profile.routes').then(
            (m) => m.COMPANY_PROFILE_ROUTES,
          ),
      },
      {
        path: 'quotations',
        loadChildren: () =>
          import('./features/quotations/quotations.routes').then(
            (m) => m.QUOTATIONS_ROUTES,
          ),
      },
      {
        path: 'agreements',
        loadChildren: () =>
          import('./features/agreements/agreements.routes').then(
            (m) => m.AGREEMENTS_ROUTES,
          ),
      },
    ],
  },
  {
    path: 'auth',
    loadComponent: () =>
      import('./shells/auth-shell/auth-shell').then((m) => m.AuthShell),
  },
  {
    path: '**',
    redirectTo: 'contractor',
  },
];

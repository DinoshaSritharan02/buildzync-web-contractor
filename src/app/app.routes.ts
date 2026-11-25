import { Routes } from '@angular/router';
import { authGuard, roleGuard } from './core/auth/auth.guard';
import { UserRole } from './core/auth/auth.models';

export const routes: Routes = [
  {
    path: '',
    pathMatch: 'full',
    loadComponent: () =>
      import('./features/landing/landing-page').then((m) => m.LandingPage),
  },
  {
    path: 'contractor',
    canActivate: [authGuard],
    loadComponent: () =>
      import('./shells/contractor-shell/contractor-shell').then(
        (m) => m.ContractorShell,
      ),
    children: [
      {
        path: '',
        canActivate: [roleGuard([UserRole.ContractorPM])],
        loadComponent: () =>
          import(
            './features/contractor-dashboard/contractor-dashboard'
          ).then((m) => m.ContractorDashboard),
      },
      {
        path: 'dashboard',
        canActivate: [roleGuard([UserRole.ContractorPM])],
        loadComponent: () =>
          import(
            './features/contractor-dashboard/contractor-dashboard'
          ).then((m) => m.ContractorDashboard),
      },
      // Dev4: Active project features (PM & Site Supervisor)
      {
        path: 'projects',
        canActivate: [
          roleGuard([UserRole.ContractorPM, UserRole.SiteSupervisor, UserRole.SiteEngineer]),
        ],
        loadChildren: () =>
          import('./features/active-projects/active-projects.routes').then(
            (m) => m.ACTIVE_PROJECTS_ROUTES,
          ),
      },
      // Dev4: M6-17 Notifications Center (CON-SCR-015)
      {
        path: 'notifications',
        canActivate: [
          roleGuard([UserRole.ContractorPM, UserRole.SiteSupervisor, UserRole.SiteEngineer]),
        ],
        loadComponent: () =>
          import(
            './features/notifications/pages/contractor-notifications/contractor-notifications'
          ).then((m) => m.ContractorNotificationsComponent),
      },
      // Dev4: Restricted Supervisor routes (CON-SCR-025 to CON-SCR-028)
      {
        path: 'supervisor',
        canActivate: [
          roleGuard([UserRole.SiteSupervisor, UserRole.SiteEngineer]),
        ],
        loadChildren: () =>
          import('./features/supervisor/supervisor.routes').then(
            (m) => m.SUPERVISOR_ROUTES,
          ),
      },
      // Dev3: Pre-active & PM-only business features
      {
        path: 'tenders',
        canActivate: [roleGuard([UserRole.ContractorPM])],
        loadChildren: () =>
          import('./features/tenders/tenders.routes').then(
            (m) => m.TENDERS_ROUTES,
          ),
      },
      {
        path: 'ai-vault',
        canActivate: [roleGuard([UserRole.ContractorPM])],
        loadChildren: () =>
          import('./features/ai-vault/ai-vault.routes').then(
            (m) => m.AI_VAULT_ROUTES,
          ),
      },
      {
        path: 'staff',
        canActivate: [roleGuard([UserRole.ContractorPM])],
        loadChildren: () =>
          import('./features/staff/staff.routes').then(
            (m) => m.STAFF_ROUTES,
          ),
      },
      {
        path: 'clients',
        canActivate: [roleGuard([UserRole.ContractorPM])],
        loadChildren: () =>
          import('./features/clients/clients.routes').then(
            (m) => m.CLIENTS_ROUTES,
          ),
      },
      {
        path: 'profile',
        canActivate: [roleGuard([UserRole.ContractorPM])],
        loadChildren: () =>
          import('./features/company-profile/company-profile.routes').then(
            (m) => m.COMPANY_PROFILE_ROUTES,
          ),
      },
      {
        path: 'verification',
        canActivate: [roleGuard([UserRole.ContractorPM])],
        loadChildren: () =>
          import('./features/company-profile/company-profile.routes').then(
            (m) => m.COMPANY_PROFILE_ROUTES,
          ),
      },
      {
        path: 'quotations',
        canActivate: [roleGuard([UserRole.ContractorPM])],
        loadChildren: () =>
          import('./features/quotations/quotations.routes').then(
            (m) => m.QUOTATIONS_ROUTES,
          ),
      },
      {
        path: 'agreements',
        canActivate: [roleGuard([UserRole.ContractorPM])],
        loadChildren: () =>
          import('./features/agreements/agreements.routes').then(
            (m) => m.AGREEMENTS_ROUTES,
          ),
      },
      {
        path: 'settings',
        canActivate: [
          roleGuard([UserRole.ContractorPM, UserRole.SiteSupervisor, UserRole.SiteEngineer]),
        ],
        loadChildren: () =>
          import('./features/settings/settings.routes').then(
            (m) => m.SETTINGS_ROUTES,
          ),
      },
      {
        path: 'reports',
        canActivate: [roleGuard([UserRole.ContractorPM])],
        loadChildren: () =>
          import('./features/reports/reports.routes').then(
            (m) => m.REPORTS_ROUTES,
          ),
      },
    ],
  },
  {
    path: 'supervisor',
    canActivate: [
      authGuard,
      roleGuard([UserRole.SiteSupervisor, UserRole.SiteEngineer]),
    ],
    loadComponent: () =>
      import('./shells/contractor-shell/contractor-shell').then(
        (m) => m.ContractorShell,
      ),
    children: [
      {
        path: '',
        loadChildren: () =>
          import('./features/supervisor/supervisor.routes').then(
            (m) => m.SUPERVISOR_ROUTES,
          ),
      },
    ],
  },
  {
    path: 'staff-invite/:token',
    loadComponent: () =>
      import('./shells/auth-shell/auth-shell').then((m) => m.AuthShell),
    children: [
      {
        path: '',
        loadComponent: () =>
          import('./features/auth/auth-workspace/auth-workspace').then(
            (m) => m.AuthWorkspaceComponent,
          ),
      },
    ],
  },
  {
    path: 'restricted',
    loadChildren: () =>
      import('./features/restricted/restricted.routes').then(
        (m) => m.RESTRICTED_ROUTES,
      ),
  },
  // Backward-compatible Route Aliases
  { path: 'engineer', redirectTo: 'supervisor/dashboard', pathMatch: 'full' },
  { path: 'engineer/dashboard', redirectTo: 'supervisor/dashboard', pathMatch: 'full' },
  { path: 'engineer/projects', redirectTo: 'supervisor/sites', pathMatch: 'full' },
  { path: 'engineer/tasks', redirectTo: 'supervisor/tasks', pathMatch: 'full' },
  { path: 'engineer/drawings', redirectTo: 'supervisor/drawings', pathMatch: 'full' },
  {
    path: 'auth',
    loadComponent: () =>
      import('./shells/auth-shell/auth-shell').then((m) => m.AuthShell),
    children: [
      {
        path: '',
        loadComponent: () =>
          import('./features/auth/auth-workspace/auth-workspace').then(
            (m) => m.AuthWorkspaceComponent,
          ),
      },
    ],
  },
  {
    path: '**',
    redirectTo: '',
  },
];

import { Routes } from '@angular/router';

/**
 * Dev4 Feature Routes: Restricted Site Supervisor Field Operations
 *
 * Owned exclusively by Dev4 under M4-06 / M5 / M6 milestones.
 * Covers:
 * - CON-SCR-025: Supervisor Dashboard (/supervisor/dashboard)
 * - CON-SCR-026: Assigned Sites / Project Selector (/supervisor/sites)
 * - CON-SCR-027: Scoped Project Execution Workspace (/supervisor/sites/:projectId)
 * - CON-SCR-028: Field Work Tasks & Directives (/supervisor/tasks)
 */
export const SUPERVISOR_ROUTES: Routes = [
  {
    path: '',
    pathMatch: 'full',
    redirectTo: 'dashboard',
  },
  {
    path: 'dashboard',
    loadComponent: () =>
      import('./pages/supervisor-dashboard/supervisor-dashboard').then(
        (m) => m.SupervisorDashboardComponent,
      ),
  },
  {
    path: 'sites',
    loadComponent: () =>
      import('./pages/supervisor-sites/supervisor-sites').then(
        (m) => m.SupervisorSitesComponent,
      ),
  },
  {
    path: 'sites/:projectId',
    loadComponent: () =>
      import(
        './pages/supervisor-project-workspace/supervisor-project-workspace'
      ).then((m) => m.SupervisorProjectWorkspaceComponent),
  },
  {
    path: 'tasks',
    loadComponent: () =>
      import('./pages/supervisor-tasks/supervisor-tasks').then(
        (m) => m.SupervisorTasksComponent,
      ),
  },
];

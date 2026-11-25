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
 * - CON-SCR-029: Workforce Roll Call & Morning Muster (/supervisor/attendance)
 * - CON-SCR-030: Supervisor Daily Site Reports & Diary (/supervisor/reports)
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
  {
    path: 'attendance',
    loadComponent: () =>
      import('./pages/supervisor-attendance/supervisor-attendance').then(
        (m) => m.SupervisorAttendanceComponent,
      ),
  },
  {
    path: 'reports',
    loadComponent: () =>
      import('./pages/supervisor-daily-reports/supervisor-daily-reports').then(
        (m) => m.SupervisorDailyReportsComponent,
      ),
  },
  {
    path: 'receipts',
    loadComponent: () =>
      import('./pages/supervisor-gate-receipts/supervisor-gate-receipts').then(
        (m) => m.SupervisorGateReceiptsComponent,
      ),
  },
  {
    path: 'drawings',
    loadComponent: () =>
      import('./pages/supervisor-drawings/supervisor-drawings').then(
        (m) => m.SupervisorDrawingsComponent,
      ),
  },
  {
    path: 'chat',
    redirectTo: 'sites',
    pathMatch: 'full',
  },
];

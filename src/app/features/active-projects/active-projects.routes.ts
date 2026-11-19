import { Routes } from '@angular/router';

/**
 * Dev4 Feature Routes: Active Project PM and Site Supervisor
 *
 * Owned exclusively by Dev4 under M0-12 / M4 / M5 / M6 milestones.
 */
export const ACTIVE_PROJECTS_ROUTES: Routes = [
  {
    path: '',
    loadComponent: () =>
      import('./pages/projects-portfolio/projects-portfolio').then(
        (m) => m.ProjectsPortfolioComponent,
      ),
  },
  {
    path: ':projectId',
    loadComponent: () =>
      import('./pages/project-workspace/project-workspace').then(
        (m) => m.ProjectWorkspaceComponent,
      ),
  },
];

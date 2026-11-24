import { Routes } from '@angular/router';

export const SETTINGS_ROUTES: Routes = [
  {
    path: '',
    loadComponent: () =>
      import('./pages/contractor-settings/contractor-settings').then(
        (m) => m.ContractorSettingsComponent
      ),
  },
];

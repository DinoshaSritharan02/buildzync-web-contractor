import { Routes } from '@angular/router';

export const AI_VAULT_ROUTES: Routes = [
  {
    path: '',
    loadComponent: () =>
      import('./pages/company-ai-vault/company-ai-vault').then(
        (m) => m.CompanyAiVaultComponent,
      ),
  },
];

import { AuthUser, UserRole } from '../app/core/auth/auth.models';

export const TEST_CONTRACTOR_PM_USER: AuthUser = {
  id: 'usr_pm_crest_01',
  email: 'kamal@lankacrest.lk',
  fullName: 'Kamal Perera (PM)',
  role: UserRole.ContractorPM,
  organisationId: 'org-cont-001',
  organisationName: 'Lanka Crest Builders (Pvt) Ltd',
  assignedProjectIds: ['proj-active-001', 'proj-active-002'],
};

export const TEST_SUPERVISOR_USER: AuthUser = {
  id: 'usr_sup_sunil_01',
  email: 'sunil.sup@lankacrest.lk',
  fullName: 'Sunil Silva (Site Supervisor)',
  role: UserRole.SiteSupervisor,
  organisationId: 'org-cont-001',
  organisationName: 'Lanka Crest Builders (Pvt) Ltd',
  assignedProjectIds: ['proj-active-001'],
};

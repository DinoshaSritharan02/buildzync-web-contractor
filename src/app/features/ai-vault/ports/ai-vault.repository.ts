import { InjectionToken } from '@angular/core';
import { Observable } from 'rxjs';
import {
  CompanyAiVaultDocument,
  CompanyAiVaultProfile,
  UploadKnowledgeDocRequest,
  VaultKpiSummary,
} from '../models/ai-vault.model';

export interface ICompanyAiVaultRepository {
  getProfile(orgId: string): Observable<CompanyAiVaultProfile>;
  saveProfile(profile: CompanyAiVaultProfile): Observable<{ success: boolean; message: string }>;
  uploadKnowledgeDocument(doc: UploadKnowledgeDocRequest): Observable<CompanyAiVaultDocument>;
  deleteKnowledgeDocument(orgId: string, docId: string): Observable<boolean>;
  getKpis(orgId: string): Observable<VaultKpiSummary>;
}

export const COMPANY_AI_VAULT_REPOSITORY = new InjectionToken<ICompanyAiVaultRepository>(
  'COMPANY_AI_VAULT_REPOSITORY',
);

import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable, throwError } from 'rxjs';
import {
  CompanyAiVaultDocument,
  CompanyAiVaultProfile,
  UploadKnowledgeDocRequest,
  VaultKpiSummary,
} from '../models/ai-vault.model';
import { ICompanyAiVaultRepository } from '../ports/ai-vault.repository';

/**
 * HttpCompanyAiVaultRepository:
 * Pre-configured HTTP adapter boundary for Dev1 authoritative Company AI Vault endpoints.
 * Fails safely and explicitly when backend contracts are pending.
 */
@Injectable({
  providedIn: 'root',
})
export class HttpCompanyAiVaultRepository implements ICompanyAiVaultRepository {
  private readonly http = inject(HttpClient);

  getProfile(orgId: string): Observable<CompanyAiVaultProfile> {
    return throwError(
      () =>
        new Error(
          `Dev1 backend rate card endpoint (/v1/contractor/company/ai-vault?orgId=${orgId}) is pending integration.`,
        ),
    );
  }

  saveProfile(profile: CompanyAiVaultProfile): Observable<{ success: boolean; message: string }> {
    return throwError(
      () =>
        new Error(
          'Dev1 backend rate card write endpoint (/v1/contractor/company/ai-vault) is pending contract finalisation.',
        ),
    );
  }

  uploadKnowledgeDocument(doc: UploadKnowledgeDocRequest): Observable<CompanyAiVaultDocument> {
    return throwError(
      () =>
        new Error(
          'Dev1 backend knowledge document ingestion endpoint (/v1/contractor/company/ai-vault/documents) is pending integration.',
        ),
    );
  }

  deleteKnowledgeDocument(orgId: string, docId: string): Observable<boolean> {
    return throwError(
      () =>
        new Error(
          `Dev1 backend knowledge document deletion endpoint (/v1/contractor/company/ai-vault/documents/${docId}) is pending integration.`,
        ),
    );
  }

  getKpis(orgId: string): Observable<VaultKpiSummary> {
    return throwError(
      () =>
        new Error(
          'Dev1 backend Company AI Vault KPI metrics endpoint is pending integration.',
        ),
    );
  }
}

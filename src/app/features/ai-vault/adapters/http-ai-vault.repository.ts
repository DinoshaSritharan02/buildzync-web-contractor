import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable, map } from 'rxjs';
import {
  CompanyAiVaultDocument,
  CompanyAiVaultProfile,
  UploadKnowledgeDocRequest,
  VaultKpiSummary,
} from '../models/ai-vault.model';
import { ICompanyAiVaultRepository } from '../ports/ai-vault.repository';

/**
 * HttpCompanyAiVaultRepository:
 * Production HTTP adapter wired to `/v1/contractor/company/ai-vault*`.
 */
@Injectable({
  providedIn: 'root',
})
export class HttpCompanyAiVaultRepository implements ICompanyAiVaultRepository {
  private readonly http = inject(HttpClient);

  getProfile(_orgId: string): Observable<CompanyAiVaultProfile> {
    return this.http.get<CompanyAiVaultProfile>('/v1/contractor/company/ai-vault', {
      withCredentials: true,
    });
  }

  saveProfile(profile: CompanyAiVaultProfile): Observable<{ success: boolean; message: string }> {
    return this.http.put<{ success: boolean; message: string }>(
      '/v1/contractor/company/ai-vault',
      {
        pricingStyle: profile.pricingStyle,
        baseRatePerSqFtLkr: profile.baseRatePerSqFtLkr,
        targetProfitMarginPct: profile.targetProfitMarginPct,
        overheadPct: profile.overheadPct,
        masonDailyRateLkr: profile.masonDailyRateLkr,
        helperDailyRateLkr: profile.helperDailyRateLkr,
        preferredFinishBrands: profile.preferredFinishBrands,
        warrantyMonths: profile.warrantyMonths,
        standardInclusions: profile.standardInclusions,
        standardExclusions: profile.standardExclusions,
        costNotes: profile.costNotes,
      },
      { withCredentials: true },
    );
  }

  uploadKnowledgeDocument(doc: UploadKnowledgeDocRequest): Observable<CompanyAiVaultDocument> {
    return this.http.post<CompanyAiVaultDocument>(
      '/v1/contractor/company/ai-vault/documents',
      {
        title: doc.title,
        docType: doc.docType,
        fileName: doc.fileName,
        sizeLabel: doc.sizeLabel,
        customNotes: doc.customNotes,
        fileAssetId: doc.fileAssetId ?? null,
      },
      { withCredentials: true },
    );
  }

  deleteKnowledgeDocument(_orgId: string, docId: string): Observable<boolean> {
    return this.http
      .delete(`/v1/contractor/company/ai-vault/documents/${encodeURIComponent(docId)}`, {
        withCredentials: true,
      })
      .pipe(map(() => true));
  }

  getKpis(orgId: string): Observable<VaultKpiSummary> {
    return this.getProfile(orgId).pipe(
      map((p) => {
        const docsCount = (p.documents ?? []).filter((d) => d.isIndexed).length;
        const base = p.baseRatePerSqFtLkr || 7200;
        const mult = 1 + ((p.overheadPct || 8) + (p.targetProfitMarginPct || 12)) / 100;
        return {
          baseRatePerSqFtLkr: base,
          pricingStyle: p.pricingStyle || 'Balanced',
          overheadPct: p.overheadPct || 8,
          targetProfitMarginPct: p.targetProfitMarginPct || 12,
          indexedDocsCount: docsCount,
          sampleEstimateLkr: Math.round(2500 * base * mult),
        };
      }),
    );
  }
}

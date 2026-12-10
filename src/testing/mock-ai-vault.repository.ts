import { Injectable, inject } from '@angular/core';
import { Observable, of } from 'rxjs';
import { AuthContextService } from '../app/core/auth/auth-context.service';
import { CompanyAiService } from '../app/features/tenders/services/company-ai.service';
import {
  CompanyAiVaultDocument,
  CompanyAiVaultProfile,
  UploadKnowledgeDocRequest,
  VaultKpiSummary,
} from '../app/features/ai-vault/models/ai-vault.model';
import { ICompanyAiVaultRepository } from '../app/features/ai-vault/ports/ai-vault.repository';

@Injectable({
  providedIn: 'root',
})
export class MockCompanyAiVaultRepository implements ICompanyAiVaultRepository {
  private readonly authContext = inject(AuthContextService);
  private readonly legacyAiService = inject(CompanyAiService);

  private readonly vaultsByOrg = new Map<string, CompanyAiVaultProfile>([
    [
      'org-cont-001',
      {
        orgId: 'org-cont-001',
        isConfigured: true,
        pricingStyle: 'Balanced',
        baseRatePerSqFtLkr: 7450,
        targetProfitMarginPct: 14,
        overheadPct: 8,
        masonDailyRateLkr: 4600,
        helperDailyRateLkr: 3100,
        preferredFinishBrands: 'Tokyo Super Cement, Lanwa Steel, Rocell Tiles, Alumex Extrusions',
        warrantyMonths: 12,
        standardInclusions: [
          'CIDA CS-1 Qualified Full-Time Site Supervision',
          'Structural Concrete Cube Testing & Steel Tensile Certifications',
          'All-Risk Contractor Insurance & Public Liability Cover',
        ],
        standardExclusions: [
          'Municipal Building Permit Application Fees & Local Authority Charges',
          'Loose Furniture, Curtains, Rooftop Solar PV & Net-Metering Inverters',
        ],
        costNotes:
          'Owned 500L mobile batching mixers; direct quarry supply agreement in Gampaha district.',
        documents: [
          {
            id: 'doc-ai-01',
            orgId: 'org-cont-001',
            title: 'Master Supplier Discount Agreements (Lanwa Steel & Tokyo Cement)',
            docType: 'SupplierRateCard',
            fileName: 'supplier_discounts_2026.pdf',
            sizeLabel: '1.4 MB',
            uploadedAt: '2026-10-15T09:30:00Z',
            parsedSummary:
              'Indexed negotiated 8% volume rebate on TMT steel bars and 50kg SLS cement bags.',
            isIndexed: true,
            status: 'Indexed',
          },
          {
            id: 'doc-ai-02',
            orgId: 'org-cont-001',
            title: 'Historical Commercial BOQ Unit Rates (Western & Central Provinces)',
            docType: 'PastBOQ',
            fileName: 'historical_boq_actuals.xlsx',
            sizeLabel: '2.8 MB',
            uploadedAt: '2026-10-20T14:15:00Z',
            parsedSummary:
              'Extracted benchmark rates for reinforced concrete frames, brick masonry, and roof waterproofing.',
            isIndexed: true,
            status: 'Indexed',
          },
        ],
        lastTrainedAt: '2026-11-01T10:00:00Z',
      },
    ],
  ]);

  getProfile(orgId: string): Observable<CompanyAiVaultProfile> {
    const existing = this.vaultsByOrg.get(orgId);
    if (existing) {
      return of({
        ...existing,
        documents: existing.documents.map((d) => ({ ...d })),
        standardInclusions: [...existing.standardInclusions],
        standardExclusions: [...existing.standardExclusions],
      });
    }

    const defaultProfile: CompanyAiVaultProfile = {
      orgId,
      isConfigured: false,
      pricingStyle: 'Balanced',
      baseRatePerSqFtLkr: 7200,
      targetProfitMarginPct: 12,
      overheadPct: 8,
      masonDailyRateLkr: 4400,
      helperDailyRateLkr: 2950,
      preferredFinishBrands: 'Standard SLS Approved Materials',
      warrantyMonths: 12,
      standardInclusions: ['CIDA Qualified Site Supervision', 'Structural Cube Testing'],
      standardExclusions: ['Statutory Municipal Fees'],
      costNotes: '',
      documents: [],
      lastTrainedAt: new Date().toISOString(),
    };

    this.vaultsByOrg.set(orgId, defaultProfile);
    return of(defaultProfile);
  }

  private allowMockWrites = true;

  saveProfile(profile: CompanyAiVaultProfile): Observable<{ success: boolean; message: string }> {
    if (!this.allowMockWrites) {
      return of({
        success: false,
        message: 'Authoritative server write disabled.',
      });
    }

    const updated: CompanyAiVaultProfile = {
      ...profile,
      isConfigured: true,
      lastTrainedAt: new Date().toISOString(),
    };
    this.vaultsByOrg.set(profile.orgId, updated);

    // Sync into legacy CompanyAiService so Tender BOQ composer reflects the new rates
    const legacyVault = this.legacyAiService.getProfileForOrg(profile.orgId);
    if (legacyVault) {
      legacyVault.baseRatePerSqFtLkr = updated.baseRatePerSqFtLkr;
      legacyVault.targetProfitMarginPct = updated.targetProfitMarginPct;
      legacyVault.overheadPct = updated.overheadPct;
      legacyVault.masonDailyRateLkr = updated.masonDailyRateLkr;
      legacyVault.helperDailyRateLkr = updated.helperDailyRateLkr;
      legacyVault.preferredFinishBrands = updated.preferredFinishBrands;
      legacyVault.warrantyMonths = updated.warrantyMonths;
      legacyVault.standardInclusions = [...updated.standardInclusions];
      legacyVault.standardExclusions = [...updated.standardExclusions];
      legacyVault.costNotes = updated.costNotes;
      legacyVault.isConfigured = true;
    }

    return of({
      success: true,
      message: 'Demo Rate Card & Commercial Rules saved to development Company AI Vault.',
    });
  }

  uploadKnowledgeDocument(doc: UploadKnowledgeDocRequest): Observable<CompanyAiVaultDocument> {
    const vault = this.vaultsByOrg.get(doc.orgId);
    const newDoc: CompanyAiVaultDocument = {
      id: `doc-ai-${Date.now()}`,
      orgId: doc.orgId,
      title: doc.title,
      docType: doc.docType,
      fileName: doc.fileName,
      sizeLabel: doc.sizeLabel,
      uploadedAt: new Date().toISOString(),
      parsedSummary:
        doc.customNotes ||
        `Indexed ${doc.docType} training document. Synthesized unit rates into company pricing memory.`,
      isIndexed: true,
      status: 'Indexed',
    };

    if (vault) {
      vault.documents = [newDoc, ...vault.documents];
      vault.isConfigured = true;
    }

    return of(newDoc);
  }

  deleteKnowledgeDocument(orgId: string, docId: string): Observable<boolean> {
    const vault = this.vaultsByOrg.get(orgId);
    if (!vault) {
      return of(false);
    }
    vault.documents = vault.documents.filter((d) => d.id !== docId);
    return of(true);
  }

  getKpis(orgId: string): Observable<VaultKpiSummary> {
    const vault = this.vaultsByOrg.get(orgId);
    const baseRate = vault?.baseRatePerSqFtLkr ?? 7450;
    const overhead = vault?.overheadPct ?? 8;
    const margin = vault?.targetProfitMarginPct ?? 14;
    const docsCount = vault?.documents.length ?? 0;
    const sampleEstimateLkr = Math.round((2500 * baseRate) / 25000) * 25000;

    return of({
      baseRatePerSqFtLkr: baseRate,
      pricingStyle: vault?.pricingStyle ?? 'Balanced',
      overheadPct: overhead,
      targetProfitMarginPct: margin,
      indexedDocsCount: docsCount,
      sampleEstimateLkr,
    });
  }
}

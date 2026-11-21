import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { AuthContextService } from '../../../core/auth/auth-context.service';
import {
  AiBoqEstimateRequest,
  AiBoqEstimateResponse,
import { AuthContextService } from '../../../core/auth/auth-context.service';
import {
  BidStrategyMode,
  BoqLineItem,
  CompanyAiProfile,
  GeneratedCompanyQuoteDraft,
} from '../models/quotations.model';
import { ContractorTenderPackage } from '../models/tenders.model';

export interface ICompanyAiEstimatorPort {
  generateBoqFromDrawings(
    projectId: string,
    req: AiBoqEstimateRequest,
  ): Observable<AiBoqEstimateResponse>;

  generatePersonalizedBoqDraft(input: {
    orgId: string;
    companyName: string;
    tender: ContractorTenderPackage;
    bidStrategy: BidStrategyMode;
    flagAmbiguousAsUnpriced: boolean;
  }): GeneratedCompanyQuoteDraft;
}

@Injectable({ providedIn: 'root' })
export class CompanyAiService implements ICompanyAiEstimatorPort {
  private readonly http = inject(HttpClient);
@Injectable({ providedIn: 'root' })
export class CompanyAiService {
  private readonly authContext = inject(AuthContextService);

  private readonly profilesByOrg = new Map<string, CompanyAiProfile>([
    [
      'org-cont-001',
      {
        orgId: 'org-cont-001',
        isConfigured: true,
        pricingStyle: 'Balanced',
        baseRatePerSqFtLkr: 7200,
        targetProfitMarginPct: 12,
        overheadPct: 8,
        masonDailyRateLkr: 4400,
        helperDailyRateLkr: 2950,
        preferredFinishBrands: 'Tokyo Super Cement, Lanwa Steel, Lanka Tiles, Alumex',
        warrantyMonths: 12,
        standardInclusions: [
          'CIDA CS-1 Qualified Site Supervision',
          'Structural Concrete Cube Testing & Steel Tensile Certifications',
          'Comprehensive On-Site Public Liability & All-Risk Contractor Insurance',
        ],
        standardExclusions: [
          'Municipal Building Permit Application Fees & Statutory Utility Connection Charges',
          'Loose Furniture, Curtains, Solar PV & Rooftop Net-Metering Inverters',
        ],
        costNotes: 'Standard Grade 25 concrete batching with on-site QA cube crushing logs.',
        documents: [
          {
            id: 'doc-ai-01',
            orgId: 'org-cont-001',
            title: 'Master Supplier Discount Agreements (Lanwa & Tokyo Cement)',
            docType: 'SupplierRateCard',
            fileName: 'supplier_discounts_2026.pdf',
            sizeLabel: '1.4 MB',
            uploadedAt: '2026-10-15T09:30:00Z',
            parsedSummary: 'Indexed negotiated 8% volume rebate on TMT steel bars & 50kg cement bags.',
            isIndexed: true,
          },
          {
            id: 'doc-ai-02',
            orgId: 'org-cont-001',
            title: 'Historical Commercial BOQ Unit Rates (Western & Central Provinces)',
            docType: 'PastBOQ',
            fileName: 'historical_boq_actuals.xlsx',
            sizeLabel: '2.8 MB',
            uploadedAt: '2026-10-20T14:15:00Z',
            parsedSummary: 'Extracted benchmark rates for reinforced concrete frames, masonry, and roof waterproofing.',
            isIndexed: true,
          },
        ],
        lastTrainedAt: '2026-11-01T10:00:00Z',
      },
    ],
  ]);

  getProfileForOrg(orgId: string): CompanyAiProfile {
    const existing = this.profilesByOrg.get(orgId);
    if (existing) {
      return { ...existing };
    }
    return {
      orgId,
      isConfigured: false,
      pricingStyle: 'Balanced',
      baseRatePerSqFtLkr: 7000,
      targetProfitMarginPct: 10,
      overheadPct: 8,
      masonDailyRateLkr: 4200,
      helperDailyRateLkr: 2800,
      preferredFinishBrands: 'Standard SLS Approved Materials',
      warrantyMonths: 12,
      standardInclusions: ['CIDA Qualified Site Supervision', 'Structural Cube Testing'],
      standardExclusions: ['Statutory Municipal Fees'],
      costNotes: '',
      documents: [],
      lastTrainedAt: new Date().toISOString(),
    };
  }

  /**
   * POST /v1/contractor/projects/{projectId}/ai-estimator/generate-boq
   * Approved v2.4 Operation (Row 250 in API Register).
   * Pre-Award AI Estimator: Synthesize architectural drawings to produce initial itemized BOQ.
   */
  generateBoqFromDrawings(
    projectId: string,
    req: AiBoqEstimateRequest,
  ): Observable<AiBoqEstimateResponse> {
    return this.http.post<AiBoqEstimateResponse>(
      `/v1/contractor/projects/${projectId}/ai-estimator/generate-boq`,
      req,
    );
  }

  generatePersonalizedBoqDraft(input: {
    orgId: string;
    companyName: string;
    tender: ContractorTenderPackage;
    bidStrategy: BidStrategyMode;
    flagAmbiguousAsUnpriced: boolean;
  }): GeneratedCompanyQuoteDraft {
    const currentUser = this.authContext.currentUser();
    if (!currentUser || currentUser.role !== 'ContractorPM') {
      throw new Error('Unauthorized: Only ContractorPM can generate personalized BOQ drafts from Company AI Vault.');
    }

    const vault = this.getProfileForOrg(input.orgId);
    const scope = input.tender.scope;

    // Parse project floor area (sq.ft) from scope description
    const sizeText = scope?.sizeDescription || '2,600 sq.ft';
    const match = sizeText.match(/([\d,]+)\s*(sq\.?\s*ft|sqft|sf)/i);
    let sqFt = 2600;
    if (match) {
      sqFt = Math.min(30000, Math.max(500, Number(match[1].replace(/,/g, '')) || 2600));
    } else if ((scope?.category || '').toLowerCase().includes('renovat')) {
      sqFt = 1500;
    }

    // Bid strategy modifies profit margin
    const marginDelta =
      input.bidStrategy === 'CompetitiveWin' ? -3 : input.bidStrategy === 'Conservative' ? 3 : 0;
    const effectiveMarginPct = Math.max(4, vault.targetProfitMarginPct + marginDelta);

    // Site / Category adjustments derived from firm's base rates
    let categoryFactor = 1.0;
    const cat = (scope?.category || input.tender.projectCategory || '').toLowerCase();
    if (cat.includes('renovat')) {
      categoryFactor = 0.72;
    } else if (cat.includes('commercial')) {
      categoryFactor = 1.15;
    } else if (cat.includes('eco') || cat.includes('villa')) {
      categoryFactor = 1.08;
    }

    const roundTo10k = (n: number) => Math.max(100000, Math.round(n / 10000) * 10000);

    const baseRate = vault.baseRatePerSqFtLkr * categoryFactor;
    const baseDirect = sqFt * baseRate;
    const overheadAmountLkr = Math.round(baseDirect * (vault.overheadPct / 100));
    const profitMarginAmountLkr = Math.round(baseDirect * (effectiveMarginPct / 100));
    const directCostLkr = Math.round(baseDirect);
    const recommendedTotalLkr = roundTo10k(directCostLkr + overheadAmountLkr + profitMarginAmountLkr);

    const isRenovation = cat.includes('renovat');
    const subPct = isRenovation ? 0.16 : 0.24;
    const superPct = isRenovation ? 0.28 : 0.36;
    const roofPct = isRenovation ? 0.18 : 0.16;
    const finishPct = isRenovation ? 0.26 : 0.16;

    const now = Date.now();
    const lineItems: BoqLineItem[] = [
      {
        id: `li_ai_${now}_1`,
        title: isRenovation
          ? 'Demolition, Preparation & Structural Reinforcements'
          : 'Substructure & Reinforced Concrete Foundation',
        description: `Site mobilization, excavation, anti-termite treatment & Grade 25 concrete footing per ${input.companyName} QA standards.`,
        amountLkr: roundTo10k(recommendedTotalLkr * subPct),
      },
      {
        id: `li_ai_${now}_2`,
        title: isRenovation
          ? 'Masonry Alterations, Lintels & Structural Framing'
          : 'Superstructure Concrete Frame & Brick Masonry',
        description: `Reinforced Grade 25 concrete columns, beams, slab & solid brick masonry. Includes ${vault.preferredFinishBrands.split(',')[0] || 'SLS'} cement.`,
        amountLkr: roundTo10k(recommendedTotalLkr * superPct),
      },
      {
        id: `li_ai_${now}_3`,
        title: 'Roofing Structure, Insulation & Rainwater Drainage',
        description: `Zinc-alum / clay tile roof assembly, heat reflective insulation foil, and UPVC drainage channels (${vault.warrantyMonths}m warranty).`,
        amountLkr: roundTo10k(recommendedTotalLkr * roofPct),
      },
      {
        id: `li_ai_${now}_4`,
        title: 'Architectural Wall & Floor Finishes',
        description: `Internal/external plastering, skimming, primer, emulsion coats & vitrified floor tile installation.`,
        amountLkr: roundTo10k(recommendedTotalLkr * finishPct),
      },
      {
        id: `li_ai_${now}_5`,
        title: 'Specialized MEP & Fixtures (Provisional)',
        description: input.flagAmbiguousAsUnpriced
          ? 'Owner fixture specifications unconfirmed; flagged as Unpriced until final sanitary & electrical schedule is agreed.'
          : 'Provisional electrical wiring, distribution board & standard sanitary fittings.',
        amountLkr: input.flagAmbiguousAsUnpriced
          ? null
          : roundTo10k(recommendedTotalLkr * 0.08),
      },
    ];

    const recommendedMonths = Math.max(3, Math.min(24, Math.round(sqFt / 350)));

    let budgetComparisonNote: string | null = null;
    if (scope?.ownerBudgetLkr && scope.isBudgetDisclosed) {
      const diff = recommendedTotalLkr - scope.ownerBudgetLkr;
      if (diff > 0) {
        budgetComparisonNote = `Estimate is ${((diff / scope.ownerBudgetLkr) * 100).toFixed(1)}% above owner budget due to specified premium brands.`;
      } else {
        budgetComparisonNote = `Estimate is comfortably within owner's disclosed LKR ${(scope.ownerBudgetLkr / 1000000).toFixed(1)}M budget.`;
      }
    }

    return {
      orgId: input.orgId,
      companyName: input.companyName,
      bidStrategy: input.bidStrategy,
      estimatedSqFt: sqFt,
      directCostLkr,
      overheadAmountLkr,
      profitMarginAmountLkr,
      recommendedTotalLkr,
      effectiveMarginPct,
      recommendedMonths,
      lineItems,
      inclusions: [...vault.standardInclusions],
      exclusions: [...vault.standardExclusions],
      companyDnaSummary: `${input.companyName} Private Vault · ${vault.documents.length} Indexed Reference Documents · Base Rate LKR ${vault.baseRatePerSqFtLkr.toLocaleString()}/sq.ft`,
      budgetComparisonNote,
      suggestedClarificationQuestion: `Please confirm whether sanitary fittings and light fixtures will be owner-supplied or contractor-procured under provisional sums.`,
    };
  }
}

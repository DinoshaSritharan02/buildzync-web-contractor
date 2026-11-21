import { Injectable, computed, inject, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable, catchError, map, of } from 'rxjs';
import { AuthContextService } from '../../../core/auth/auth-context.service';
import { CompanyProfileService } from '../../company-profile/services/company-profile.service';
import {
  BidEligibilityStatus,
  CommandReceipt,
  ContractorTenderPackage,
  ContractorTenderSummary,
  TenderAddendumAcknowledgeRequest,
  TenderDeclineRequest,
  TenderFilterMode,
} from '../models/tenders.model';

export const INITIAL_MOCK_TENDERS: ContractorTenderPackage[] = [
  {
    id: 'inv_apex_direct_kandy',
    projectId: 'proj_kandy_direct',
    projectTitle: 'Peradeniya Luxury Annex',
    projectDistrict: 'Kandy, Central Province',
    projectCategory: 'Residential',
    contractorOrgId: 'org-cont-001',
    contractorName: 'Apex Build Contractors (Pvt) Ltd',
    isDirectRequest: true,
    scopeVersion: 1,
    acknowledgedScopeVersion: 1,
    submissionWindowDays: 7,
    acceptanceValidityDays: 14,
    sentAt: '2026-11-16T08:00:00Z',
    expiresAt: '2026-11-28T23:59:59Z',
    awardClosesAt: '2026-12-10T23:59:59Z',
    status: 'PendingResponse',
    ownerBudgetDisclosedLkr: 11200000,
    addendumNotes: [],
    coverImageUrl: 'assets/images/phase1/contractor_cover.png',
    ownerName: 'Dr. Rohan Wickramasinghe',
    ownerUserId: 'usr_owner_rohan',
    scope: {
      category: 'Residential',
      district: 'Kandy, Central Province',
      sizeDescription: '1,850 sq.ft (Single Storey Annex)',
      requestedStartDate: '2027-01-10',
      targetCompletionDate: '2027-07-30',
      scopeSummary:
        'Architect-designed hillside residential annex with exposed brickwork, timber pergolas and insulated standing seam roof.',
      isBudgetDisclosed: true,
      ownerBudgetLkr: 11200000,
      privateSiteAddress: 'Confidential (Revealed Post-Award)',
      unlockedSiteAddress: 'No. 42 Peradeniya Circular Road, Kandy',
      attachments: [
        { id: 'att_k1', name: 'Kandy-Annex-Architectural-v1.pdf', sizeLabel: '3.4 MB', type: 'application/pdf' },
        { id: 'att_k2', name: 'Hillside-Soil-Investigation.pdf', sizeLabel: '1.8 MB', type: 'application/pdf' },
      ],
    },
  },
  {
    id: 'inv_apex_lakeside',
    projectId: 'proj_lakeside',
    projectTitle: 'Lakeside Villa',
    projectDistrict: 'Kurunegala, North Western Province',
    projectCategory: 'Eco Villas',
    contractorOrgId: 'org-cont-001',
    contractorName: 'Apex Build Contractors (Pvt) Ltd',
    isDirectRequest: false,
    scopeVersion: 1,
    acknowledgedScopeVersion: 1,
    submissionWindowDays: 5,
    acceptanceValidityDays: 10,
    sentAt: '2026-11-10T10:00:00Z',
    expiresAt: '2026-11-25T18:00:00Z',
    awardClosesAt: '2026-12-05T18:00:00Z',
    status: 'Accepted',
    ownerBudgetDisclosedLkr: null, // Blind tender
    addendumNotes: [],
    coverImageUrl: 'assets/images/phase1/contractor_cover.png',
    ownerName: 'Charan Perera',
    ownerUserId: 'usr_owner_charan',
    scope: {
      category: 'Eco Villas',
      district: 'Kurunegala, North Western Province',
      sizeDescription: '2,600 sq.ft (2 Floors)',
      requestedStartDate: '2026-12-15',
      targetCompletionDate: '2027-08-30',
      scopeSummary:
        'Turnkey residential villa construction with reinforced concrete framework, brick masonry and treated timber rafters.',
      isBudgetDisclosed: false,
      ownerBudgetLkr: 18500000,
      privateSiteAddress: 'Confidential (Revealed Post-Award)',
      unlockedSiteAddress: 'No. 18 Lakeview Crescent, Kurunegala',
      attachments: [
        { id: 'att_l1', name: 'Lakeside-Structural-Draft-v1.pdf', sizeLabel: '5.2 MB', type: 'application/pdf' },
        { id: 'att_l2', name: 'Survey-Plan-Kurunegala.pdf', sizeLabel: '1.1 MB', type: 'application/pdf' },
      ],
    },
    quotationDraftPreview: {
      totalAmountLkr: 18250000,
      lineItems: [
        { id: 'li_1', title: 'Substructure & Earthwork', description: 'Excavation & Grade 25 concrete footings', amountLkr: 4200000 },
        { id: 'li_2', title: 'Superstructure Framework', description: 'RCC columns, beams and slab casting', amountLkr: 7850000 },
        { id: 'li_3', title: 'Roof Framing & Clay Tiles', description: 'Treated timber rafters & Kelani valley tiles', amountLkr: 3900000 },
        { id: 'li_4', title: 'Plumbing & Concealed Conduits', description: 'PEX water supply and PVC conduits', amountLkr: 2300000 },
      ],
    },
  },
  {
    id: 'inv_apex_addendum_pending',
    projectId: 'proj_colombo_hub',
    projectTitle: 'Colombo 07 Commercial Hub',
    projectDistrict: 'Colombo, Western Province',
    projectCategory: 'Commercial',
    contractorOrgId: 'org-cont-001',
    contractorName: 'Apex Build Contractors (Pvt) Ltd',
    isDirectRequest: false,
    scopeVersion: 2,
    acknowledgedScopeVersion: 1, // Pending acknowledgment
    submissionWindowDays: 10,
    acceptanceValidityDays: 21,
    sentAt: '2026-11-12T09:00:00Z',
    expiresAt: '2026-11-30T17:00:00Z',
    awardClosesAt: '2026-12-15T17:00:00Z',
    status: 'PendingResponse',
    ownerBudgetDisclosedLkr: 45000000,
    addendumNotes: [
      {
        version: 2,
        note: 'HVAC chilled-water line rerouting added to baseline MEP drawing sheets.',
        issuedAt: '2026-11-18T14:30:00Z',
        addendumId: 'ad_col_02',
      },
    ],
    coverImageUrl: 'assets/images/phase1/contractor_cover.png',
    ownerName: 'Apex City Holdings (Pvt) Ltd',
    ownerUserId: 'usr_owner_colombo',
    scope: {
      category: 'Commercial',
      district: 'Colombo, Western Province',
      sizeDescription: '8,400 sq.ft (Ground + 3 Floors)',
      requestedStartDate: '2027-02-01',
      targetCompletionDate: '2027-12-15',
      scopeSummary:
        'Modern commercial office complex with curtain wall facade, basement retention pile wall and dedicated transformer bay.',
      isBudgetDisclosed: true,
      ownerBudgetLkr: 45000000,
      privateSiteAddress: 'Confidential (Revealed Post-Award)',
      unlockedSiteAddress: 'No. 88 Horton Place, Colombo 07',
      attachments: [
        { id: 'att_c1', name: 'Colombo-MEP-HVAC-v2.pdf', sizeLabel: '6.7 MB', type: 'application/pdf' },
        { id: 'att_c2', name: 'Facade-Structural-Calculations.pdf', sizeLabel: '4.2 MB', type: 'application/pdf' },
      ],
    },
  },
  {
    id: 'inv_apex_expired_sample',
    projectId: 'proj_galle_fort',
    projectTitle: 'Galle Fort Heritage Restructure',
    projectDistrict: 'Galle, Southern Province',
    projectCategory: 'Heritage / Tourism',
    contractorOrgId: 'org-cont-001',
    contractorName: 'Apex Build Contractors (Pvt) Ltd',
    isDirectRequest: false,
    scopeVersion: 1,
    acknowledgedScopeVersion: 1,
    submissionWindowDays: 5,
    acceptanceValidityDays: 10,
    sentAt: '2026-10-01T10:00:00Z',
    expiresAt: '2026-10-15T18:00:00Z',
    awardClosesAt: '2026-10-25T18:00:00Z',
    status: 'Expired',
    ownerBudgetDisclosedLkr: 28000000,
    addendumNotes: [],
    coverImageUrl: 'assets/images/phase1/contractor_cover.png',
    ownerName: 'Southern Heritage Trusts',
    ownerUserId: 'usr_owner_galle',
    scope: {
      category: 'Heritage / Tourism',
      district: 'Galle, Southern Province',
      sizeDescription: '4,100 sq.ft Conservation Area',
      requestedStartDate: '2026-11-01',
      targetCompletionDate: '2027-06-30',
      scopeSummary:
        'Archaeological Department compliant restoration of 18th-century Dutch colonial facade, coral stone consolidation and lime plastering.',
      isBudgetDisclosed: true,
      ownerBudgetLkr: 28000000,
      privateSiteAddress: 'Confidential (Revealed Post-Award)',
      attachments: [
        { id: 'att_g1', name: 'Archaeology-Clearance-Gazette.pdf', sizeLabel: '2.5 MB', type: 'application/pdf' },
      ],
    },
  },
  // Rival firm invitation for tenant isolation verification (NEVER returned for org-cont-001)
  {
    id: 'inv_rival_ceylon_lakeside',
    projectId: 'proj_lakeside',
    projectTitle: 'Lakeside Villa',
    projectDistrict: 'Kurunegala, North Western Province',
    projectCategory: 'Eco Villas',
    contractorOrgId: 'org-ceylon-999',
    contractorName: 'Ceylon Habitat Works (Pvt) Ltd',
    isDirectRequest: false,
    scopeVersion: 1,
    acknowledgedScopeVersion: 1,
    submissionWindowDays: 5,
    acceptanceValidityDays: 10,
    sentAt: '2026-11-10T10:00:00Z',
    expiresAt: '2026-11-25T18:00:00Z',
    awardClosesAt: '2026-12-05T18:00:00Z',
    status: 'Accepted',
    ownerBudgetDisclosedLkr: null,
    addendumNotes: [],
    coverImageUrl: 'assets/images/phase1/contractor_cover.png',
    ownerName: 'Charan Perera',
    ownerUserId: 'usr_owner_charan',
    scope: {
      category: 'Eco Villas',
      district: 'Kurunegala, North Western Province',
      sizeDescription: '2,600 sq.ft (2 Floors)',
      requestedStartDate: '2026-12-15',
      targetCompletionDate: '2027-08-30',
      scopeSummary: 'Rival private scope',
      isBudgetDisclosed: false,
      ownerBudgetLkr: 18500000,
      privateSiteAddress: 'Confidential',
      attachments: [],
    },
  },
];

@Injectable({
  providedIn: 'root',
})
export class TendersService {
  private readonly http = inject(HttpClient);
  private readonly authContext = inject(AuthContextService);
  private readonly companyService = inject(CompanyProfileService);

  // In-memory reactive state
  private readonly tenderStore = signal<ContractorTenderPackage[]>(INITIAL_MOCK_TENDERS);
  readonly selectedTenderId = signal<string | null>('inv_apex_direct_kandy');
  readonly filter = signal<TenderFilterMode>('ALL');
  readonly isLoading = signal<boolean>(false);
  readonly errorMsg = signal<string | null>(null);

  /**
   * Multi-tenant isolated invitations for current contractor organisation
   */
  readonly allInvitations = computed(() => {
    const orgId = this.authContext.currentUser()?.organisationId || 'org-cont-001';
    return this.tenderStore().filter((t) => t.contractorOrgId === orgId);
  });

  /**
   * Filtered invitations (ALL, TENDER, DIRECT)
   */
  readonly filteredInvitations = computed(() => {
    const mode = this.filter();
    const list = this.allInvitations();
    if (mode === 'TENDER') {
      return list.filter((t) => !t.isDirectRequest);
    }
    if (mode === 'DIRECT') {
      return list.filter((t) => t.isDirectRequest);
    }
    return list;
  });

  /**
   * Selected tender package
   */
  readonly selectedTender = computed(() => {
    const id = this.selectedTenderId();
    if (!id) return null;
    return this.allInvitations().find((t) => t.id === id) || null;
  });

  selectTender(id: string): void {
    this.selectedTenderId.set(id);
    this.errorMsg.set(null);
  }

  setFilter(mode: TenderFilterMode): void {
    this.filter.set(mode);
    // If selected tender is not in filtered list, select first available
    const filtered = this.filteredInvitations();
    const currentSelected = this.selectedTenderId();
    if (filtered.length > 0 && !filtered.some((t) => t.id === currentSelected)) {
      this.selectedTenderId.set(filtered[0].id);
    }
  }

  /**
   * Fetches incoming invitations list from API or dev fallback
   */
  fetchTenders(): Observable<ContractorTenderSummary[]> {
    this.isLoading.set(true);
    this.errorMsg.set(null);

    if (this.authContext.isDevEnvironment()) {
      this.isLoading.set(false);
      return of(this.allInvitations());
    }

    return this.http.get<{ items: ContractorTenderSummary[] }>('/v1/contractor/tenders').pipe(
      map((res) => {
        this.isLoading.set(false);
        const orgId = this.authContext.currentUser()?.organisationId || 'org-cont-001';
        return (res.items || []).filter((i) => i.contractorOrgId === orgId);
      }),
      catchError((err) => {
        this.isLoading.set(false);
        this.errorMsg.set(err?.message || 'Failed to load tender invitations from server.');
        return of([]);
      }),
    );
  }

  /**
   * Formally decline an invitation with mandatory reasonCode and explanation (POST /v1/contractor/tenders/{id}/decline)
   */
  declineInvitation(tenderId: string, req: TenderDeclineRequest): Observable<CommandReceipt> {
    if (!req.reasonCode) {
      return of({ ok: false, message: 'Select a mandatory reason code.' });
    }
    if (!req.explanation || req.explanation.trim().length < 5) {
      return of({ ok: false, message: 'Mandatory explanation must be at least 5 characters.' });
    }

    if (this.authContext.isDevEnvironment()) {
      this.applyLocalDecline(tenderId, req);
      return of({ ok: true, message: 'Invitation formally declined.' });
    }

    return this.http
      .post<CommandReceipt>(`/v1/contractor/tenders/${tenderId}/decline`, req)
      .pipe(
        map((res) => {
          this.applyLocalDecline(tenderId, req);
          return res;
        }),
        catchError(() => {
          return of({ ok: false, message: 'Failed to record decline decision on server.' });
        }),
      );
  }

  private applyLocalDecline(tenderId: string, req: TenderDeclineRequest): void {
    this.tenderStore.update((list) =>
      list.map((t) =>
        t.id === tenderId
          ? {
              ...t,
              status: 'Declined',
              declineReasonCode: req.reasonCode,
              declineExplanation: req.explanation,
            }
          : t,
      ),
    );
  }

  /**
   * Acknowledge scope addendum version (POST /v1/contractor/tenders/{id}/acknowledge-addendum)
   */
  acknowledgeAddendum(tenderId: string, req: TenderAddendumAcknowledgeRequest): Observable<CommandReceipt> {
    if (this.authContext.isDevEnvironment()) {
      this.applyLocalAddendumAcknowledgment(tenderId, req.version);
      return of({ ok: true, message: `Scope v${req.version} acknowledged.` });
    }

    return this.http
      .post<CommandReceipt>(`/v1/contractor/tenders/${tenderId}/acknowledge-addendum`, req)
      .pipe(
        map((res) => {
          this.applyLocalAddendumAcknowledgment(tenderId, req.version);
          return res;
        }),
        catchError(() => {
          return of({ ok: false, message: 'Failed to record addendum acknowledgment on server.' });
        }),
      );
  }

  private applyLocalAddendumAcknowledgment(tenderId: string, version: number): void {
    this.tenderStore.update((list) =>
      list.map((t) => (t.id === tenderId ? { ...t, acknowledgedScopeVersion: version } : t)),
    );
  }

  /**
   * Accept Invitation Port:
   * Note: As per architecture analysis, v2.4 contracts do not expose an independent POST /v1/contractor/tenders/{id}/accept endpoint.
   * In Dev Mode, it transitions local invitation state to Accepted.
   * In Production, it safely requires authoritative backend confirmation.
   */
  acceptInvitation(tenderId: string): Observable<CommandReceipt> {
    const target = this.tenderStore().find((t) => t.id === tenderId);
    if (!target) {
      return of({ ok: false, message: 'Invitation not found.' });
    }

    const eligibility = this.computeBidEligibility(target);
    if (!eligibility.eligible) {
      return of({ ok: false, message: eligibility.reason });
    }

    if (this.authContext.isDevEnvironment()) {
      this.tenderStore.update((list) =>
        list.map((t) => (t.id === tenderId ? { ...t, status: 'Accepted' } : t)),
      );
      return of({ ok: true, message: 'Invitation accepted. Scope locked for BOQ preparation.' });
    }

    // In production, until Dev1 defines explicit accept command endpoint:
    return of({
      ok: false,
      message: 'Accept endpoint pending Dev1 backend confirmation (M2-13 alignment required).',
    });
  }

  /**
   * Computes authoritative frontend UX eligibility state for a tender
   */
  computeBidEligibility(tender: ContractorTenderSummary | ContractorTenderPackage): BidEligibilityStatus {
    const currentUser = this.authContext.currentUser();
    const currentRole = this.authContext.currentRole();

    // 1. Role verification
    if (!this.authContext.isAuthenticated() || !this.authContext.isPM()) {
      return {
        eligible: false,
        code: 'UNAUTHORIZED_ROLE',
        title: 'Contractor PM Authority Required',
        reason: 'Only authenticated Contractor Project Managers may respond to commercial tenders.',
      };
    }

    // 2. Organization tenant boundary
    if (tender.contractorOrgId !== currentUser?.organisationId) {
      return {
        eligible: false,
        code: 'UNAUTHORIZED_ORG',
        title: 'Cross-Organisation Isolation Violation',
        reason: 'This invitation belongs to another contracting firm and is strictly isolated.',
      };
    }

    // 3. Status checks
    if (tender.status === 'Declined') {
      return {
        eligible: false,
        code: 'DECLINED',
        title: 'Invitation Declined',
        reason: 'This invitation was previously declined by your firm.',
      };
    }

    if (tender.status === 'Expired' || new Date(tender.expiresAt).getTime() < Date.now()) {
      return {
        eligible: false,
        code: 'EXPIRED',
        title: 'Tender Window Expired',
        reason: `The submission window for this tender closed on ${new Date(tender.expiresAt).toLocaleDateString()}.`,
      };
    }

    if (tender.status === 'Withdrawn' || tender.status === 'Cancelled') {
      return {
        eligible: false,
        code: 'WITHDRAWN',
        title: 'Invitation Inactive',
        reason: 'The Project Owner has withdrawn or cancelled this tender solicitation.',
      };
    }

    // 4. Company verification gate
    const org = this.companyService.currentOrganisation();
    if (!org || org.verificationState !== 'Verified') {
      const state = org?.verificationState || 'Unverified';
      return {
        eligible: false,
        code: 'VERIFICATION_REQUIRED',
        title: 'Business Verification Required',
        reason: `Your contracting firm is currently in '${state}' status. The BuildZync CIDA / Admin verification gate requires an approved business verification record before binding quotation submissions.`,
        actionLabel: 'View Company Verification',
        actionRoute: '/contractor/verification',
      };
    }

    // 5. Addendum acknowledgment gate
    if (tender.acknowledgedScopeVersion < tender.scopeVersion) {
      return {
        eligible: false,
        code: 'ADDENDUM_ACKNOWLEDGMENT_REQUIRED',
        title: 'Addendum Acknowledgment Required',
        reason: `Project Owner issued Scope Addendum v${tender.scopeVersion}. You must acknowledge the addendum before participating.`,
        actionLabel: `Acknowledge v${tender.scopeVersion}`,
      };
    }

    // 6. Missing scope check
    const pkg = tender as ContractorTenderPackage;
    if (pkg.scope === null) {
      return {
        eligible: false,
        code: 'SCOPE_INCOMPLETE',
        title: 'Tender Scope Incomplete',
        reason: 'The Project Owner has not yet published full trade specifications or architectural drawings for this package.',
      };
    }

    return {
      eligible: true,
      code: 'ELIGIBLE',
      title: 'Eligible to Respond & Quote',
      reason: 'Your firm meets all CIDA compliance, active window, and scope acknowledgment prerequisites.',
    };
  }
}

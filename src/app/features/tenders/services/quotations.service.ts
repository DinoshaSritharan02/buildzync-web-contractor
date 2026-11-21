import { Injectable, computed, inject, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable, catchError, map, of, tap } from 'rxjs';
import { AuthContextService } from '../../../core/auth/auth-context.service';
import {
  BoqLineItem,
  ClarificationMessageItem,
  ClarificationMessageReceipt,
  ClarificationMessageRequest,
  QuotationClarification,
  QuotationCreateRequest,
  QuotationDraft,
  QuotationDraftUpdate,
  QuotationReceipt,
  QuotationRevisionRecord,
  QuotationRevisionRequest,
  QuotationStatus,
  QuotationSubmitConfirmation,
} from '../models/quotations.model';
import {
  calculateQuoteTotal,
  countUnpricedLines,
  monthsToEstimatedDays,
  validateQuotationForSubmission,
} from '../utils/pricing.utils';
import { AuthContextService } from '../../../core/auth/auth-context.service';
import {
  BoqLineItem,
  QuotationClarification,
  QuotationDraft,
  QuotationReceipt,
  QuotationRevisionRecord,
  QuotationStatus,
} from '../models/quotations.model';
import { calculateQuoteTotal, countUnpricedLines, validateQuotationForSubmission } from '../utils/pricing.utils';

@Injectable({ providedIn: 'root' })
export class QuotationsService {
  private readonly http = inject(HttpClient);
  private readonly authContext = inject(AuthContextService);

  private readonly activeTenderIdSignal = signal<string | null>('inv_apex_lakeside');
  private readonly isSavingDraftSignal = signal<boolean>(false);
  private readonly isSubmittingSignal = signal<boolean>(false);
  private readonly isCreatingRevisionSignal = signal<boolean>(false);
  private readonly errorMsgSignal = signal<string | null>(null);
  private readonly successMsgSignal = signal<string | null>(null);

  // Tenant-scoped store for active quotations (keyed by tenderId)
  private readonly quotationsStore = signal<Record<string, QuotationDraft>>({
    inv_apex_lakeside: {
      id: 'quote-lake-v1',
      tenderId: 'inv_apex_lakeside',
      projectId: 'proj_lakeside',
      contractorOrgId: 'org-cont-001',
      version: 1,
      status: 'Submitted',
      scopeVersion: 1,
      durationMonths: 8,
      proposedStartDate: '2026-12-15',
      proposedEndDate: '2027-08-15',
      validityDate: '2026-12-30',
      totalAmountLkr: 10200000,
      unpricedLinesCount: 1,
      submittedAt: '2026-11-18T10:30:00Z',
      submittedBy: 'Kamal Perera (PM)',
      ownerFeedback: 'Preliminary budget fits nicely. Please clarify sanitary fixture provisions.',
      lineItems: [
        {
          id: 'li_lake_01',
          title: 'Substructure & Foundation Works',
          description: 'Earthworks, anti-termite treatment & Grade 25 reinforced concrete footings',
          amountLkr: 3800000,
        },
        {
          id: 'li_lake_02',
          title: 'Superstructure & Masonry Frame',
          description: 'Grade 25 concrete columns, beams, slab & brick masonry',
          amountLkr: 6400000,
        },
        {
          id: 'li_lake_03',
          title: 'Specialized MEP / Unconfirmed Fixture Spec',
          description: 'Marked Unpriced until final Owner sanitary & electrical fixture schedule is agreed',
          amountLkr: null,
        },
      ],
      inclusions: [
        'CIDA CS-1 Qualified Site Supervision',
        'All Structural Cube Testing & Steel Tensile Certificates',
      ],
      exclusions: [
        'Municipal Building Permit Fees & Statutory Utility Deposits',
        'Loose Furniture & Solar PV Panels',
      ],
      clarifications: [
        {
          id: 'clar_01',
          quotationId: 'quote-lake-v1',
          scopeVersion: 1,
          senderRole: 'Owner',
          senderName: 'Nimal Jayawardena',
          message: 'Can the foundation schedule accommodate a 2-week early start if municipal permits clear by Dec 1st?',
          timestamp: '2026-11-19T08:45:00Z',
        },
        {
          id: 'clar_02',
          quotationId: 'quote-lake-v1',
          scopeVersion: 1,
          senderRole: 'ContractorPM',
          senderName: 'Kamal Perera (PM)',
          message: 'Yes, PrimeBuild has plant & formwork staged in Kurunegala ready for immediate mobilization.',
          timestamp: '2026-11-19T11:20:00Z',
        },
      ],
    },
    inv_apex_direct_kandy: {
      id: 'quote-pera-v1',
      tenderId: 'inv_apex_direct_kandy',
      projectId: 'proj_kandy_direct',
      contractorOrgId: 'org-cont-001',
      version: 1,
      status: 'Draft',
      scopeVersion: 1,
      durationMonths: 6,
      proposedStartDate: '2026-12-01',
      proposedEndDate: '2027-06-01',
      validityDate: '2026-12-20',
      totalAmountLkr: 11200000,
      unpricedLinesCount: 0,
      lineItems: [
        {
          id: 'li_pera_01',
          title: 'Direct Request: Turnkey Annex Civil Structure',
          description: 'Ground floor slab, masonry, lintels & roof terrace',
          amountLkr: 7200000,
        },
        {
          id: 'li_pera_02',
          title: 'Finishes, Plumbing & Electrical Distribution',
          description: 'Vitrified tiles, bathroom fittings & single-phase conduit distribution',
          amountLkr: 4000000,
        },
      ],
      inclusions: [
        'Architectural Supervision & Quality Assurance',
        'CIDA CS-1 Concrete Batch Testing Reports',
      ],
      exclusions: ['Statutory Electricity Meter Connection Deposit'],
      clarifications: [],
    },
    inv_direct_peradeniya: {
      id: 'quote-pera-v1-alias',
      tenderId: 'inv_direct_peradeniya',
      projectId: 'proj_peradeniya',
      contractorOrgId: 'org-cont-001',
      version: 1,
      status: 'Draft',
      scopeVersion: 1,
      durationMonths: 6,
      proposedStartDate: '2026-12-01',
      proposedEndDate: '2027-06-01',
      validityDate: '2026-12-20',
      totalAmountLkr: 11200000,
      unpricedLinesCount: 0,
      lineItems: [
        {
          id: 'li_pera_01',
          title: 'Direct Request: Turnkey Annex Civil Structure',
          description: 'Ground floor slab, masonry, lintels & roof terrace',
          amountLkr: 7200000,
        },
        {
          id: 'li_pera_02',
          title: 'Finishes, Plumbing & Electrical Distribution',
          description: 'Vitrified tiles, bathroom fittings & single-phase conduit distribution',
          amountLkr: 4000000,
        },
      ],
      inclusions: [
        'Architectural Supervision & Quality Assurance',
        'CIDA CS-1 Concrete Batch Testing Reports',
      ],
      exclusions: ['Statutory Electricity Meter Connection Deposit'],
      clarifications: [],
    },
  });

  // Historical immutable revisions store (keyed by tenderId)
  private readonly revisionHistoryStore = signal<Record<string, QuotationRevisionRecord[]>>({
    inv_apex_lakeside: [
      {
        version: 1,
        quotationId: 'quote-lake-v1',
        submittedAt: '2026-11-18T10:30:00Z',
        submittedBy: 'Kamal Perera (PM)',
        totalAmountLkr: 10200000,
        lineItemsCount: 3,
        unpricedLinesCount: 1,
        durationMonths: 8,
        proposedStartDate: '2026-12-15',
        proposedEndDate: '2027-08-15',
        validityDate: '2026-12-30',
        status: 'Submitted',
        scopeVersion: 1,
        ownerFeedback: 'Preliminary budget fits nicely. Please clarify sanitary fixture provisions.',
        snapshot: {
          id: 'quote-lake-v1',
          tenderId: 'inv_apex_lakeside',
          projectId: 'proj_lakeside',
          contractorOrgId: 'org-cont-001',
          version: 1,
          status: 'Submitted',
          scopeVersion: 1,
          durationMonths: 8,
          proposedStartDate: '2026-12-15',
          proposedEndDate: '2027-08-15',
          validityDate: '2026-12-30',
          totalAmountLkr: 10200000,
          unpricedLinesCount: 1,
          submittedAt: '2026-11-18T10:30:00Z',
          submittedBy: 'Kamal Perera (PM)',
          ownerFeedback: 'Preliminary budget fits nicely. Please clarify sanitary fixture provisions.',
          lineItems: [
            {
              id: 'li_lake_01',
              title: 'Substructure & Foundation Works',
              description: 'Earthworks, anti-termite treatment & Grade 25 reinforced concrete footings',
              amountLkr: 3800000,
            },
            {
              id: 'li_lake_02',
              title: 'Superstructure & Masonry Frame',
              description: 'Grade 25 concrete columns, beams, slab & brick masonry',
              amountLkr: 6400000,
            },
            {
              id: 'li_lake_03',
              title: 'Specialized MEP / Unconfirmed Fixture Spec',
              description: 'Marked Unpriced until final Owner sanitary & electrical fixture schedule is agreed',
              amountLkr: null,
            },
          ],
          inclusions: [
            'CIDA CS-1 Qualified Site Supervision',
            'All Structural Cube Testing & Steel Tensile Certificates',
          ],
          exclusions: [
            'Municipal Building Permit Fees & Statutory Utility Deposits',
            'Loose Furniture & Solar PV Panels',
          ],
          clarifications: [],
        },
      },
    ],
  });

  // Selected revision for read-only historical inspection (null = active editable quote)
  readonly inspectedRevision = signal<QuotationRevisionRecord | null>(null);

  // Public Selectors
  readonly activeTenderId = computed(() => this.activeTenderIdSignal());
  readonly isSavingDraft = computed(() => this.isSavingDraftSignal());
  readonly isSubmitting = computed(() => this.isSubmittingSignal());
  readonly isCreatingRevision = computed(() => this.isCreatingRevisionSignal());
  readonly errorMsg = computed(() => this.errorMsgSignal());
  readonly successMsg = computed(() => this.successMsgSignal());

  readonly currentQuotation = computed<QuotationDraft | null>(() => {
    const tid = this.activeTenderIdSignal();
    if (!tid) return null;
    return this.quotationsStore()[tid] ?? null;
  });

  readonly revisionHistory = computed<QuotationRevisionRecord[]>(() => {
    const tid = this.activeTenderIdSignal();
    if (!tid) return [];
    return this.revisionHistoryStore()[tid] ?? [];
  });

  setActiveTenderId(tenderId: string): void {
    this.activeTenderIdSignal.set(tenderId);
    this.inspectedRevision.set(null);
    this.errorMsgSignal.set(null);
    this.successMsgSignal.set(null);
    this.loadQuotationForTender(tenderId);
  }

  inspectRevision(revision: QuotationRevisionRecord | null): void {
    this.inspectedRevision.set(revision);
    this.errorMsgSignal.set(null);
  }

  loadQuotationForTender(tenderId: string): QuotationDraft {
    const existing = this.quotationsStore()[tenderId];
    if (existing) {
      return { ...existing };
    }

    // Default initial structured quotation draft
    const initialDraft: QuotationDraft = {
      id: `quote_${Date.now()}`,
      tenderId,
      projectId: `proj_${tenderId}`,
      contractorOrgId: 'org-cont-001',
      version: 1,
      status: 'Draft',
      scopeVersion: 1,
      durationMonths: 8,
      proposedStartDate: '2026-12-15',
      proposedEndDate: '2027-08-15',
      validityDate: '2026-12-30',
      totalAmountLkr: 10200000,
      unpricedLinesCount: 1,
      lineItems: [
        {
          id: `li_${Date.now()}_1`,
          title: 'Substructure & Foundation Works',
          description: 'Earthworks, anti-termite treatment & reinforced concrete footings',
          amountLkr: 3800000,
        },
        {
          id: `li_${Date.now()}_2`,
          title: 'Superstructure & Masonry Frame',
          description: 'Grade 25 concrete columns, beams, slab & masonry',
          amountLkr: 6400000,
        },
        {
          id: `li_${Date.now()}_3`,
          title: 'Specialized MEP / Unconfirmed Fixture Spec',
          description: 'Marked Unpriced until final Owner fixture schedule',
          amountLkr: null,
        },
      ],
      inclusions: [
        'CIDA CS-1 Qualified Site Supervision',
        'All Structural Testing & Cube Strength Reports',
      ],
      exclusions: ['Municipal Approvals & Statutory Utility Meters'],
      clarifications: [],
    };

    this.quotationsStore.update((map) => ({ ...map, [tenderId]: initialDraft }));
    return initialDraft;
  }

  saveDraft(
    tenderId: string,
    update: Partial<QuotationDraft>,
  ): { ok: boolean; draft?: QuotationDraft; error?: string } {
    this.errorMsgSignal.set(null);
    this.successMsgSignal.set(null);
    this.isSavingDraftSignal.set(true);

    const current = this.quotationsStore()[tenderId];
    if (!current) {
      this.isSavingDraftSignal.set(false);
      const err = 'Quotation not found for tender.';
      this.errorMsgSignal.set(err);
      return { ok: false, error: err };
    }

    if (current.status !== 'Draft') {
      this.isSavingDraftSignal.set(false);
      const err = `Cannot edit quotation in '${current.status}' status. Submitted versions are immutable.`;
      this.errorMsgSignal.set(err);
      return { ok: false, error: err };
    }

    const updatedLines = update.lineItems ?? current.lineItems;
    const totalAmountLkr = calculateQuoteTotal(updatedLines);
    const unpricedLinesCount = countUnpricedLines(updatedLines);
    const durationMonths = update.durationMonths ?? current.durationMonths;
    const estimatedDurationDays = monthsToEstimatedDays(durationMonths);

    const updatedDraft: QuotationDraft = {
      ...current,
      ...update,
      durationMonths,
      estimatedDurationDays,
      totalAmountLkr,
      unpricedLinesCount,
    };

    this.quotationsStore.update((map) => ({ ...map, [tenderId]: updatedDraft }));
    this.isSavingDraftSignal.set(false);
    this.successMsgSignal.set(`Draft v${updatedDraft.version} saved successfully.`);
    return { ok: true, draft: updatedDraft };
  }

  submitQuotation(
    tenderId: string,
    expectedVersion: number,
    acknowledgedScopeVersion: number,
  ): { ok: boolean; receipt?: QuotationReceipt; error?: string } {
    this.errorMsgSignal.set(null);
    this.successMsgSignal.set(null);
    this.isSubmittingSignal.set(true);

    const current = this.quotationsStore()[tenderId];
    if (!current) {
      this.isSubmittingSignal.set(false);
      const err = 'Quotation not found for tender.';
      this.errorMsgSignal.set(err);
      return { ok: false, error: err };
    }

    if (current.status !== 'Draft') {
      this.isSubmittingSignal.set(false);
      const err = `Quotation v${current.version} is already '${current.status}'. Only mutable drafts may be submitted.`;
      this.errorMsgSignal.set(err);
      return { ok: false, error: err };
    }

    if (current.version !== expectedVersion) {
      this.isSubmittingSignal.set(false);
      const err = `Concurrency Conflict: Expected version v${expectedVersion} does not match current version v${current.version}.`;
      this.errorMsgSignal.set(err);
      return { ok: false, error: err };
    }

    // Strict commercial pricing & schedule validation
    const validation = validateQuotationForSubmission({
      lineItems: current.lineItems,
      durationMonths: current.durationMonths,
      proposedStartDate: current.proposedStartDate,
      proposedEndDate: current.proposedEndDate,
      validityDate: current.validityDate,
      currentScopeVersion: current.scopeVersion,
      acknowledgedScopeVersion,
    });

    if (!validation.valid) {
      this.isSubmittingSignal.set(false);
      const err = validation.errors[0] || 'Quotation validation failed.';
      this.errorMsgSignal.set(err);
      return { ok: false, error: err };
    }

    const user = this.authContext.currentUser();
    const submitterName = user?.fullName || 'Contractor PM';
    const nowIso = new Date().toISOString();

    const submittedQuote: QuotationDraft = {
      ...current,
      status: 'Submitted',
      submittedAt: nowIso,
      submittedBy: submitterName,
      totalAmountLkr: validation.totalLkr,
      unpricedLinesCount: validation.unpricedCount,
    };

    // Store immutable revision snapshot
    const revisionRecord: QuotationRevisionRecord = {
      version: submittedQuote.version,
      quotationId: submittedQuote.id,
      submittedAt: nowIso,
      submittedBy: submitterName,
      totalAmountLkr: submittedQuote.totalAmountLkr,
      lineItemsCount: submittedQuote.lineItems.length,
      unpricedLinesCount: validation.unpricedCount,
      durationMonths: submittedQuote.durationMonths,
      proposedStartDate: submittedQuote.proposedStartDate,
      proposedEndDate: submittedQuote.proposedEndDate,
      validityDate: submittedQuote.validityDate,
      status: 'Submitted',
      scopeVersion: submittedQuote.scopeVersion,
      ownerFeedback: submittedQuote.ownerFeedback,
      snapshot: { ...submittedQuote },
    };

    // Update active quote and history stores
    this.quotationsStore.update((map) => ({ ...map, [tenderId]: submittedQuote }));
    this.revisionHistoryStore.update((historyMap) => {
      const existing = historyMap[tenderId] || [];
      return { ...historyMap, [tenderId]: [revisionRecord, ...existing] };
    });

    this.isSubmittingSignal.set(false);
    this.successMsgSignal.set(`Quotation v${submittedQuote.version} formally submitted to Project Owner.`);

    const receipt: QuotationReceipt = {
      quotationId: submittedQuote.id,
      version: submittedQuote.version,
      status: 'Submitted',
      submittedAt: nowIso,
      totalAmountLkr: submittedQuote.totalAmountLkr,
      unpricedCount: validation.unpricedCount,
    };

    return { ok: true, receipt };
  }

  createRevision(
    tenderId: string,
    reason?: string,
  ): { ok: boolean; newDraft?: QuotationDraft; error?: string } {
    this.errorMsgSignal.set(null);
    this.successMsgSignal.set(null);
    this.isCreatingRevisionSignal.set(true);

    const current = this.quotationsStore()[tenderId];
    if (!current) {
      this.isCreatingRevisionSignal.set(false);
      const err = 'No quotation found to revise.';
      this.errorMsgSignal.set(err);
      return { ok: false, error: err };
    }

    if (current.status !== 'Submitted' && current.status !== 'RevisionRequested') {
      this.isCreatingRevisionSignal.set(false);
      const err = `Cannot create revision: current quotation is in '${current.status}' status (must be Submitted or RevisionRequested).`;
      this.errorMsgSignal.set(err);
      return { ok: false, error: err };
    }

    const nextVersion = current.version + 1;
    const newDraftId = `quote_${tenderId}_v${nextVersion}_${Date.now()}`;

    // Deep copy previous line items and quotation terms into new mutable draft
    const newDraft: QuotationDraft = {
      ...current,
      id: newDraftId,
      version: nextVersion,
      status: 'Draft',
      basedOnVersionId: current.id,
      submittedAt: undefined,
      submittedBy: undefined,
      ownerFeedback: undefined,
      lineItems: current.lineItems.map((li) => ({ ...li, id: `li_v${nextVersion}_${Date.now()}_${Math.random().toString(36).substring(2, 6)}` })),
      inclusions: [...current.inclusions],
      exclusions: [...current.exclusions],
      clarifications: [...current.clarifications],
    };

    this.quotationsStore.update((map) => ({ ...map, [tenderId]: newDraft }));
    this.inspectedRevision.set(null); // Switch view to new editable draft
    this.isCreatingRevisionSignal.set(false);
    this.successMsgSignal.set(`Editable Revision v${nextVersion} created based on v${current.version}.`);

    return { ok: true, newDraft };
  }

  sendClarification(
    tenderId: string,
    message: string,
  ): { ok: boolean; clarification?: QuotationClarification; error?: string } {
    if (!message || !message.trim()) {
      return { ok: false, error: 'Clarification query cannot be empty.' };
    }

    const current = this.quotationsStore()[tenderId];
    if (!current) {
      return { ok: false, error: 'No active quotation found.' };
    }

    const user = this.authContext.currentUser();
    const newClarification: QuotationClarification = {
      id: `clar_${Date.now()}`,
      quotationId: current.id,
      scopeVersion: current.scopeVersion,
      senderRole: 'ContractorPM',
      senderName: user?.fullName || 'Contractor PM',
      message: message.trim(),
      timestamp: new Date().toISOString(),
    };

    const updatedClarifications = [...current.clarifications, newClarification];
    const updated = { ...current, clarifications: updatedClarifications };

    this.quotationsStore.update((map) => ({ ...map, [tenderId]: updated }));
    return { ok: true, clarification: newClarification };
  }

  // =========================================================================
  // APPROVED V2.4 API CONTRACT OPERATIONS (BuildZync API v2.4 Register)
  // =========================================================================

  /**
   * POST /v1/contractor/tenders/{tenderId}/quotes
   * Create mutable draft quotation for accepted tender.
   */
  createQuotationDraftApi(
    tenderId: string,
    req: QuotationCreateRequest,
  ): Observable<QuotationDraft> {
    return this.http
      .post<QuotationDraft>(`/v1/contractor/tenders/${tenderId}/quotes`, req)
      .pipe(
        tap((draft) => {
          this.quotationsStore.update((map) => ({ ...map, [tenderId]: draft }));
        }),
        catchError(() => {
          const local = this.loadQuotationForTender(tenderId);
          return of(local);
        }),
      );
  }

  /**
   * PATCH /v1/contractor/quotations/{quotationId}
   * Modify unlocked quotation draft; completed revisions are immutable.
   */
  patchQuotationDraftApi(
    quotationId: string,
    update: QuotationDraftUpdate,
  ): Observable<QuotationDraft> {
    return this.http
      .patch<QuotationDraft>(`/v1/contractor/quotations/${quotationId}`, update)
      .pipe(
        tap((draft) => {
          const tid = this.activeTenderIdSignal();
          if (tid) {
            this.quotationsStore.update((map) => ({ ...map, [tid]: draft }));
          }
        }),
      );
  }

  /**
   * POST /v1/contractor/quotations/{quotationId}/submit
   * Submit immutable quotation revision; validate no unacknowledged addenda and unpriced BOQ lines remain null.
   */
  submitQuotationApi(
    quotationId: string,
    confirmation: QuotationSubmitConfirmation,
  ): Observable<QuotationReceipt> {
    return this.http
      .post<QuotationReceipt>(`/v1/contractor/quotations/${quotationId}/submit`, confirmation);
  }

  /**
   * POST /v1/contractor/quotations/{quotationId}/revisions
   * Create new version after clarification/addendum; previous submitted version remains immutable.
   */
  createRevisionApi(
    quotationId: string,
    req: QuotationRevisionRequest,
  ): Observable<QuotationDraft> {
    return this.http
      .post<QuotationDraft>(`/v1/contractor/quotations/${quotationId}/revisions`, req);
  }

  /**
   * POST /v1/tender-clarifications
   * Post pre-award technical query or response between Owner and bidder.
   */
  postClarificationApi(
    req: ClarificationMessageRequest,
  ): Observable<ClarificationMessageReceipt> {
    return this.http
      .post<ClarificationMessageReceipt>('/v1/tender-clarifications', req);
  }

  /**
   * GET /v1/tender-clarifications/{quotationId}
   * Fetch clarification conversation history for a specific quotation.
   */
  getClarificationsApi(
    quotationId: string,
  ): Observable<ClarificationMessageItem[]> {
    return this.http
      .get<ClarificationMessageItem[]>(`/v1/tender-clarifications/${quotationId}`)
      .pipe(
        catchError(() => {
          const tid = this.activeTenderIdSignal();
          const q = tid ? this.quotationsStore()[tid] : null;
          const items: ClarificationMessageItem[] = (q?.clarifications || []).map((c) => ({
            id: c.id,
            quotationId: c.quotationId,
            messageText: c.message,
            senderRole: c.senderRole,
            senderName: c.senderName,
            timestamp: c.timestamp,
            scopeVersion: c.scopeVersion,
          }));
          return of(items);
        }),
      );
  }
}

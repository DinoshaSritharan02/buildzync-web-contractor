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

@Injectable({ providedIn: 'root' })
export class QuotationsService {
  private readonly http = inject(HttpClient);
  private readonly authContext = inject(AuthContextService);

  private readonly activeTenderIdSignal = signal<string | null>(null);
  private readonly isSavingDraftSignal = signal<boolean>(false);
  private readonly isSubmittingSignal = signal<boolean>(false);
  private readonly isCreatingRevisionSignal = signal<boolean>(false);
  private readonly errorMsgSignal = signal<string | null>(null);
  private readonly successMsgSignal = signal<string | null>(null);

  // Tenant-scoped store for active quotations (keyed by tenderId)
  private readonly quotationsStore = signal<Record<string, QuotationDraft>>({});

  // Historical immutable revisions store (keyed by tenderId)
  private readonly revisionHistoryStore = signal<Record<string, QuotationRevisionRecord[]>>({});

  hydrateForTesting(
    quotations: Record<string, QuotationDraft>,
    revisions: Record<string, QuotationRevisionRecord[]> = {},
    activeTenderId: string | null = null,
  ): void {
    this.quotationsStore.set(JSON.parse(JSON.stringify(quotations)));
    this.revisionHistoryStore.set(JSON.parse(JSON.stringify(revisions)));
    this.activeTenderIdSignal.set(activeTenderId);
    this.inspectedRevision.set(null);
  }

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

    const emptyDraft: QuotationDraft = {
      id: `quote_${tenderId}_${Date.now()}`,
      tenderId,
      projectId: '',
      contractorOrgId: this.authContext.currentUser()?.organisationId ?? '',
      version: 1,
      status: 'Draft',
      scopeVersion: 1,
      durationMonths: 6,
      proposedStartDate: new Date().toISOString().slice(0, 10),
      proposedEndDate: new Date(Date.now() + 180 * 86400_000).toISOString().slice(0, 10),
      validityDate: new Date(Date.now() + 30 * 86400_000).toISOString().slice(0, 10),
      totalAmountLkr: 0,
      unpricedLinesCount: 0,
      lineItems: [],
      inclusions: [],
      exclusions: [],
      clarifications: [],
    };

    this.quotationsStore.update((map) => ({ ...map, [tenderId]: emptyDraft }));
    return emptyDraft;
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

import { Injectable, computed, inject, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable, catchError, map, of, switchMap, tap, throwError } from 'rxjs';
import { AuthContextService } from '../../../core/auth/auth-context.service';
import {
  BoqLineItem,
  ClarificationMessageItem,
  ClarificationMessageReceipt,
  ClarificationMessageRequest,
  QuotationAttachment,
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
  private useFixturesOnly = false;

  readonly isFixturesOnly = (): boolean => this.useFixturesOnly;

  hydrateForTesting(
    quotations: Record<string, QuotationDraft>,
    revisions: Record<string, QuotationRevisionRecord[]> = {},
    activeTenderId: string | null = null,
  ): void {
    this.useFixturesOnly = true;
    this.quotationsStore.set(JSON.parse(JSON.stringify(quotations)));
    this.revisionHistoryStore.set(JSON.parse(JSON.stringify(revisions)));
    this.activeTenderIdSignal.set(activeTenderId);
    this.inspectedRevision.set(null);
  }

  loadQuotationFromServer(tenderId: string): void {
    if (this.useFixturesOnly || !tenderId || !this.authContext.isAuthenticated()) return;
    this.http
      .get<{ items?: any[] }>(`/v1/contractor/tenders/${encodeURIComponent(tenderId)}/quotes`, {
        withCredentials: true,
      })
      .subscribe({
        next: (res) => {
          const list = res?.items ?? [];
          if (list.length === 0) return;
          const sorted = [...list].sort((a, b) => Number(b.versionNo ?? 0) - Number(a.versionNo ?? 0));
          const latest = sorted[0];
          const computeValidityDate = (q: any): string => {
            const baseMs = q?.submittedAt ? Date.parse(q.submittedAt) : Date.now();
            const days = Math.max(1, Number(q?.validityDays ?? 14));
            const target = new Date((Number.isFinite(baseMs) ? baseMs : Date.now()) + days * 86400_000);
            return target.toISOString().slice(0, 10);
          };
          const mapLines = (rawLines: any[], lineDescriptions?: Record<string, string>): BoqLineItem[] =>
            (rawLines ?? []).map((ln: any, idx: number) => {
              const code = ln.itemCode || `BOQ-${idx + 1}`;
              return {
                id: ln.lineId || `li_${idx + 1}`,
                title: ln.description || code || `BOQ Line ${idx + 1}`,
                description: lineDescriptions?.[code] ?? (ln.notes || ''),
                amountLkr: ln.amountMinorUnits != null ? Number(ln.amountMinorUnits) / 100 : null,
              };
            });
          const parseTerms = (
            rawTerms: any,
          ): {
            inclusions: string[];
            exclusions: string[];
            lineDescriptions: Record<string, string>;
            attachments: QuotationAttachment[];
          } => {
            let inclusions: string[] = [];
            let exclusions: string[] = [];
            let lineDescriptions: Record<string, string> = {};
            let attachments: QuotationAttachment[] = [];
            if (typeof rawTerms === 'string' && rawTerms.trim().startsWith('{')) {
              try {
                const parsed = JSON.parse(rawTerms);
                if (Array.isArray(parsed.inclusions)) inclusions = parsed.inclusions;
                if (Array.isArray(parsed.exclusions)) exclusions = parsed.exclusions;
                if (parsed.lineDescriptions && typeof parsed.lineDescriptions === 'object') {
                  lineDescriptions = parsed.lineDescriptions;
                }
                if (Array.isArray(parsed.attachments)) {
                  attachments = parsed.attachments
                    .filter((a: any) => a && (a.name || a.fileName))
                    .map((a: any, idx: number) => ({
                      id: String(a.id || a.fileAssetId || `att_${idx + 1}`),
                      fileAssetId: a.fileAssetId ? String(a.fileAssetId) : undefined,
                      name: String(a.name || a.fileName),
                      type: (a.type as QuotationAttachment['type']) || 'pdf',
                      mimeType: a.mimeType ? String(a.mimeType) : undefined,
                      sizeBytes: Number(a.sizeBytes ?? 0) || 0,
                      url: a.url ? String(a.url) : undefined,
                      uploadedAt: a.uploadedAt ? String(a.uploadedAt) : undefined,
                    }));
                }
              } catch {
                // plain payment terms text
              }
            }
            return { inclusions, exclusions, lineDescriptions, attachments };
          };
          const history: QuotationRevisionRecord[] = sorted
            .filter((q) => q.status === 'Submitted')
            .map((q) => {
              const durationMonths = Number(q.proposedDurationMonths ?? 6);
              const { inclusions, exclusions, lineDescriptions, attachments } = parseTerms(q.paymentTermsText);
              const qLines = mapLines(q.lines ?? [], lineDescriptions);
              const totalAmountLkr = Number(q.totalBidMinorUnits ?? 0) / 100;
              const startDate = q.proposedStartDate ?? new Date().toISOString().slice(0, 10);
              const endDate = q.estimatedCompletionDate ?? new Date(Date.now() + durationMonths * 30 * 86400_000).toISOString().slice(0, 10);
              const validityDate = computeValidityDate(q);
              const ver = Number(q.versionNo ?? 1);
              const submittedAt = q.submittedAt ?? new Date().toISOString();
              const submittedBy = q.submittedByUserId ?? 'Contractor PM';
              const unpriced = countUnpricedLines(qLines);
              const snap: QuotationDraft = {
                id: q.quotationId,
                tenderId,
                projectId: q.projectId ?? '',
                contractorOrgId: q.contractorOrgId ?? q.organisationId ?? '',
                version: ver,
                status: 'Submitted',
                scopeVersion: 1,
                durationMonths,
                estimatedDurationDays: monthsToEstimatedDays(durationMonths),
                proposedStartDate: startDate,
                proposedEndDate: endDate,
                validityDate,
                totalAmountLkr,
                unpricedLinesCount: unpriced,
                lineItems: qLines,
                inclusions,
                exclusions,
                attachments,
                clarifications: [],
                submittedAt,
                submittedBy,
              };
              return {
                quotationId: q.quotationId,
                version: ver,
                status: 'Submitted',
                submittedAt,
                submittedBy,
                totalAmountLkr,
                lineItemsCount: qLines.length,
                unpricedLinesCount: unpriced,
                durationMonths,
                estimatedDurationDays: monthsToEstimatedDays(durationMonths),
                proposedStartDate: startDate,
                proposedEndDate: endDate,
                validityDate,
                scopeVersion: 1,
                snapshot: snap,
              };
            });
          if (history.length > 0) {
            this.revisionHistoryStore.update((m) => ({ ...m, [tenderId]: history }));
          }
          const qId = latest.quotationId;
          const buildMappedDraft = (src: any, fallbackSrc?: any): QuotationDraft & { eTag?: string } => {
            const rawLines =
              Array.isArray(src?.lines) && src.lines.length > 0
                ? src.lines
                : (fallbackSrc?.lines ?? []);
            const { inclusions, exclusions, lineDescriptions, attachments } = parseTerms(
              src?.paymentTermsText ?? fallbackSrc?.paymentTermsText,
            );
            const lines = mapLines(rawLines, lineDescriptions);
            const rawStatus = String(src?.status || fallbackSrc?.status || 'Draft');
            const normalizedStatus = (rawStatus === 'Rejected' ? 'RevisionRequested' : rawStatus) as QuotationDraft['status'];
            const dur = Number(src?.proposedDurationMonths ?? fallbackSrc?.proposedDurationMonths ?? 6);
            return {
              id: src?.quotationId || qId,
              tenderId,
              projectId: src?.projectId || fallbackSrc?.projectId || '',
              contractorOrgId: src?.contractorOrgId || src?.organisationId || fallbackSrc?.organisationId || '',
              version: Number(src?.versionNo ?? fallbackSrc?.versionNo ?? 1),
              status: normalizedStatus,
              scopeVersion: 1,
              durationMonths: dur,
              estimatedDurationDays: monthsToEstimatedDays(dur),
              proposedStartDate: src?.proposedStartDate || fallbackSrc?.proposedStartDate || new Date().toISOString().slice(0, 10),
              proposedEndDate: src?.estimatedCompletionDate || fallbackSrc?.estimatedCompletionDate || new Date(Date.now() + 180 * 86400_000).toISOString().slice(0, 10),
              validityDate: computeValidityDate(src ?? fallbackSrc),
              totalAmountLkr: calculateQuoteTotal(lines),
              unpricedLinesCount: countUnpricedLines(lines),
              lineItems: lines,
              inclusions,
              exclusions,
              attachments,
              clarifications: [],
              submittedAt: src?.submittedAt ?? fallbackSrc?.submittedAt,
              submittedBy: src?.submittedByUserId ?? fallbackSrc?.submittedByUserId,
              eTag: this.extractETag(src, this.extractETag(fallbackSrc, '"1"')),
            };
          };

          // Hydrate immediately from the persisted PostgreSQL list payload so page refresh/reopen never loses state
          const initialMapped = buildMappedDraft(latest);
          this.quotationsStore.update((m) => ({ ...m, [tenderId]: initialMapped }));

          const loadClarifications = () => {
            this.getClarificationsApi(qId).subscribe((clrs: any) => {
              const items = Array.isArray(clrs) ? clrs : (clrs?.items ?? []);
              this.quotationsStore.update((m) => {
                const cur = m[tenderId];
                if (!cur) return m;
                return {
                  ...m,
                  [tenderId]: {
                    ...cur,
                    clarifications: items.map((c: any) => ({
                      id: c.id,
                      quotationId: c.quotationId,
                      scopeVersion: c.scopeVersion ?? 1,
                      senderRole: c.senderRole || 'ContractorPM',
                      senderName: c.senderName || 'Participant',
                      message: c.message || c.messageText || '',
                      timestamp: c.timestamp || c.sentAt || new Date().toISOString(),
                    })),
                  },
                };
              });
            });
          };

          this.http
            .get<any>(`/v1/quotations/${encodeURIComponent(qId)}/boq-lines`, { withCredentials: true })
            .subscribe({
              next: (detail) => {
                const mappedDraft = buildMappedDraft(detail, latest);
                this.quotationsStore.update((m) => ({ ...m, [tenderId]: mappedDraft }));
                loadClarifications();
              },
              error: () => {
                loadClarifications();
              },
            });
        },
        error: () => undefined,
      });
  }

  private extractETag(res: any, fallback = '"1"'): string {
    const raw = res?.eTag || res?.etag;
    if (typeof raw === 'string' && raw.trim().length > 0) {
      const trimmed = raw.trim();
      return trimmed.startsWith('"') ? trimmed : `"${trimmed}"`;
    }
    if (res?.rowVersion != null && String(res.rowVersion).trim().length > 0) {
      return `"${String(res.rowVersion).trim()}"`;
    }
    return fallback;
  }

  private toWriteRequest(draft: QuotationDraft): QuotationCreateRequest {
    const startDate = draft.proposedStartDate || new Date().toISOString().slice(0, 10);
    const endDate =
      draft.proposedEndDate && draft.proposedEndDate >= startDate
        ? draft.proposedEndDate
        : startDate;
    const lineDescriptions: Record<string, string> = {};
    draft.lineItems.forEach((li, idx) => {
      const code = `BOQ-${idx + 1}`;
      if (li.description && li.description.trim().length > 0) {
        lineDescriptions[code] = li.description.trim();
      }
    });
    let computedValidityDays = 14;
    if (draft.validityDate) {
      const parsedValidity = Date.parse(draft.validityDate);
      if (Number.isFinite(parsedValidity)) {
        computedValidityDays = Math.max(
          1,
          Math.min(365, Math.round((parsedValidity - Date.now()) / 86400_000)),
        );
      }
    }
    return {
      boqLines: draft.lineItems.map((li, idx) => ({
        itemCode: `BOQ-${idx + 1}`,
        description: (li.title || `BOQ Line ${idx + 1}`).trim().slice(0, 255),
        unit: 'LS',
        quantity: '1',
        rateMinorUnits: li.amountLkr != null ? String(Math.round(li.amountLkr * 100)) : undefined,
        amountMinorUnits: li.amountLkr != null ? String(Math.round(li.amountLkr * 100)) : undefined,
        isOptional: false,
        sortOrder: idx + 1,
      })) as any,
      proposedDurationMonths: Math.max(1, Math.round(Number(draft.durationMonths) || 6)),
      proposedStartDate: startDate,
      estimatedCompletionDate: endDate,
      validityDays: computedValidityDays,
      paymentTermsText: JSON.stringify({
        inclusions: draft.inclusions || [],
        exclusions: draft.exclusions || [],
        lineDescriptions,
        attachments: draft.attachments || [],
      }),
    } as any;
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
      attachments: [],
      clarifications: [],
    };

    this.quotationsStore.update((map) => ({ ...map, [tenderId]: emptyDraft }));
    return emptyDraft;
  }

  saveDraft(
    tenderId: string,
    update: Partial<QuotationDraft>,
    options?: { skipHttp?: boolean },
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

    if (!options?.skipHttp && !this.useFixturesOnly && this.authContext.isAuthenticated()) {
      const payload = this.toWriteRequest(updatedDraft);
      const etag = this.extractETag(updatedDraft, '"1"');

      const persistDraft$: Observable<{ quotationId: string; eTag: string; versionNo?: number }> = updatedDraft.id.startsWith('quote_')
        ? (updatedDraft.basedOnVersionId && !updatedDraft.basedOnVersionId.startsWith('quote_')
            ? this.http
                .post<any>(
                  `/v1/contractor/quotations/${encodeURIComponent(updatedDraft.basedOnVersionId)}/revisions`,
                  {},
                  { withCredentials: true },
                )
                .pipe(
                  switchMap((revCreated) => {
                    const revId = revCreated?.quotationId;
                    const revEtag = this.extractETag(revCreated, '"1"');
                    return this.http
                      .patch<any>(`/v1/contractor/quotations/${encodeURIComponent(revId)}`, payload, {
                        withCredentials: true,
                        headers: { 'If-Match': revEtag },
                      })
                      .pipe(
                        map((patched) => ({
                          quotationId: patched?.quotationId || revId,
                          eTag: this.extractETag(patched, revEtag),
                          versionNo: patched?.versionNo ?? revCreated?.versionNo,
                        })),
                      );
                  }),
                )
            : this.http
                .post<any>(`/v1/contractor/tenders/${encodeURIComponent(tenderId)}/quotes`, payload, {
                  withCredentials: true,
                })
                .pipe(
                  map((res) => ({
                    quotationId: res?.quotationId || updatedDraft.id,
                    eTag: this.extractETag(res, '"1"'),
                    versionNo: res?.versionNo,
                  })),
                ))
            .pipe(
              catchError((err) => {
                if (err?.status === 409) {
                  return this.http
                    .get<{ items?: any[] }>(`/v1/contractor/tenders/${encodeURIComponent(tenderId)}/quotes`, {
                      withCredentials: true,
                    })
                    .pipe(
                      switchMap((listRes) => {
                        const existingDraft = (listRes?.items ?? []).find((q) => q.status === 'Draft');
                        if (!existingDraft?.quotationId) {
                          return throwError(() => err);
                        }
                        const draftEtag = this.extractETag(existingDraft, '"1"');
                        return this.http
                          .patch<any>(
                            `/v1/contractor/quotations/${encodeURIComponent(existingDraft.quotationId)}`,
                            payload,
                            {
                              withCredentials: true,
                              headers: { 'If-Match': draftEtag },
                            },
                          )
                          .pipe(
                            map((patched) => ({
                              quotationId: patched?.quotationId || existingDraft.quotationId,
                              eTag: this.extractETag(patched, draftEtag),
                              versionNo: patched?.versionNo ?? existingDraft.versionNo,
                            })),
                          );
                      }),
                    );
                }
                return throwError(() => err);
              }),
            )
        : this.http
            .patch<any>(`/v1/contractor/quotations/${encodeURIComponent(updatedDraft.id)}`, payload, {
              withCredentials: true,
              headers: { 'If-Match': etag },
            })
            .pipe(
              map((res) => ({
                quotationId: res?.quotationId || updatedDraft.id,
                eTag: this.extractETag(res, etag),
                versionNo: res?.versionNo,
              })),
            );

      persistDraft$.subscribe({
        next: ({ quotationId, eTag, versionNo }) => {
          const finalVersion = Number(versionNo ?? updatedDraft.version);
          this.quotationsStore.update((m) => ({
            ...m,
            [tenderId]: {
              ...updatedDraft,
              id: quotationId,
              version: finalVersion,
              eTag,
            } as QuotationDraft,
          }));
          this.isSavingDraftSignal.set(false);
          this.successMsgSignal.set(`Draft v${finalVersion} saved permanently to database.`);
        },
        error: (err) => {
          const detail =
            err?.detail ||
            err?.error?.detail ||
            err?.title ||
            err?.error?.title ||
            err?.message ||
            'Failed to save draft to server.';
          this.isSavingDraftSignal.set(false);
          this.successMsgSignal.set(null);
          this.errorMsgSignal.set(detail);
        },
      });
    } else {
      this.isSavingDraftSignal.set(false);
      if (!options?.skipHttp) {
        this.successMsgSignal.set(`Draft v${updatedDraft.version} saved successfully.`);
      }
    }

    return { ok: true, draft: updatedDraft };
  }

  submitQuotation(
    tenderId: string,
    expectedVersion: number,
    acknowledgedScopeVersion: number,
    onSubmitted?: () => void,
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

    const receipt: QuotationReceipt = {
      quotationId: submittedQuote.id,
      version: submittedQuote.version,
      status: 'Submitted',
      submittedAt: nowIso,
      totalAmountLkr: submittedQuote.totalAmountLkr,
      unpricedCount: validation.unpricedCount,
    };

    const commitSubmittedLocally = (serverId: string, serverEtag?: string, serverSubmittedAt?: string) => {
      const finalQuote: QuotationDraft = {
        ...submittedQuote,
        id: serverId || submittedQuote.id,
        submittedAt: serverSubmittedAt || nowIso,
        ...(serverEtag ? { eTag: serverEtag } : {}),
      } as QuotationDraft;

      const revisionRecord: QuotationRevisionRecord = {
        version: finalQuote.version,
        quotationId: finalQuote.id,
        submittedAt: finalQuote.submittedAt || nowIso,
        submittedBy: submitterName,
        totalAmountLkr: finalQuote.totalAmountLkr,
        lineItemsCount: finalQuote.lineItems.length,
        unpricedLinesCount: validation.unpricedCount,
        durationMonths: finalQuote.durationMonths,
        proposedStartDate: finalQuote.proposedStartDate,
        proposedEndDate: finalQuote.proposedEndDate,
        validityDate: finalQuote.validityDate,
        status: 'Submitted',
        scopeVersion: finalQuote.scopeVersion,
        ownerFeedback: finalQuote.ownerFeedback,
        snapshot: { ...finalQuote },
      };

      this.quotationsStore.update((map) => ({ ...map, [tenderId]: finalQuote }));
      this.revisionHistoryStore.update((historyMap) => {
        const existing = (historyMap[tenderId] || []).filter((r) => r.quotationId !== finalQuote.id);
        return { ...historyMap, [tenderId]: [revisionRecord, ...existing] };
      });
      this.isSubmittingSignal.set(false);
      this.successMsgSignal.set(`Quotation v${finalQuote.version} formally submitted to Project Owner.`);
    };

    if (!this.useFixturesOnly && this.authContext.isAuthenticated()) {
      const payload = this.toWriteRequest(submittedQuote);
      const currentEtag = this.extractETag(current, '"1"');

      const ensurePersistedDraft$: Observable<{ quotationId: string; eTag: string }> = current.id.startsWith('quote_')
        ? (current.basedOnVersionId && !current.basedOnVersionId.startsWith('quote_')
            ? this.http
                .post<any>(
                  `/v1/contractor/quotations/${encodeURIComponent(current.basedOnVersionId)}/revisions`,
                  {},
                  { withCredentials: true },
                )
                .pipe(
                  switchMap((revCreated) => {
                    const revId = revCreated?.quotationId;
                    const revEtag = this.extractETag(revCreated, '"1"');
                    return this.http
                      .patch<any>(`/v1/contractor/quotations/${encodeURIComponent(revId)}`, payload, {
                        withCredentials: true,
                        headers: { 'If-Match': revEtag },
                      })
                      .pipe(
                        map((patched) => ({
                          quotationId: patched?.quotationId || revId,
                          eTag: this.extractETag(patched, revEtag),
                        })),
                      );
                  }),
                )
            : this.http
                .post<any>(`/v1/contractor/tenders/${encodeURIComponent(tenderId)}/quotes`, payload, {
                  withCredentials: true,
                })
                .pipe(
                  map((created) => ({
                    quotationId: created?.quotationId || current.id,
                    eTag: this.extractETag(created, '"1"'),
                  })),
                ))
            .pipe(
              catchError((err) => {
                // If a draft already exists on the server (409), fetch it, patch latest BOQ lines, and proceed to submit.
                if (err?.status === 409) {
                  return this.http
                    .get<{ items?: any[] }>(`/v1/contractor/tenders/${encodeURIComponent(tenderId)}/quotes`, {
                      withCredentials: true,
                    })
                    .pipe(
                      switchMap((listRes) => {
                        const existingDraft = (listRes?.items ?? []).find((q) => q.status === 'Draft');
                        if (!existingDraft?.quotationId) {
                          return throwError(() => err);
                        }
                        const draftEtag = this.extractETag(existingDraft, '"1"');
                        return this.http
                          .patch<any>(
                            `/v1/contractor/quotations/${encodeURIComponent(existingDraft.quotationId)}`,
                            payload,
                            {
                              withCredentials: true,
                              headers: { 'If-Match': draftEtag },
                            },
                          )
                          .pipe(
                            map((patched) => ({
                              quotationId: patched?.quotationId || existingDraft.quotationId,
                              eTag: this.extractETag(patched, draftEtag),
                            })),
                          );
                      }),
                    );
                }
                return throwError(() => err);
              }),
            )
        : this.http
            .patch<any>(`/v1/contractor/quotations/${encodeURIComponent(current.id)}`, payload, {
              withCredentials: true,
              headers: { 'If-Match': currentEtag },
            })
            .pipe(
              map((patched) => ({
                quotationId: patched?.quotationId || current.id,
                eTag: this.extractETag(patched, currentEtag),
              })),
            );

      ensurePersistedDraft$
        .pipe(
          switchMap(({ quotationId, eTag }) =>
            this.http.post<any>(
              `/v1/contractor/quotations/${encodeURIComponent(quotationId)}/submit`,
              {},
              {
                withCredentials: true,
                headers: { 'If-Match': eTag },
              },
            ),
          ),
        )
        .subscribe({
          next: (res) => {
            commitSubmittedLocally(
              res?.quotationId || current.id,
              this.extractETag(res, currentEtag),
              res?.submittedAt,
            );
            onSubmitted?.();
          },
          error: (err) => {
            const detail =
              err?.detail ||
              err?.error?.detail ||
              err?.title ||
              err?.error?.title ||
              err?.message ||
              'Could not submit quotation to server. Please try again.';
            this.isSubmittingSignal.set(false);
            this.successMsgSignal.set(null);
            this.errorMsgSignal.set(detail);
          },
        });
    } else {
      commitSubmittedLocally(submittedQuote.id);
      onSubmitted?.();
    }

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
      attachments: [...(current.attachments ?? [])],
      clarifications: [...current.clarifications],
    };

    this.quotationsStore.update((map) => ({ ...map, [tenderId]: newDraft }));
    this.inspectedRevision.set(null); // Switch view to new editable draft
    this.isCreatingRevisionSignal.set(false);
    this.successMsgSignal.set(`Editable Revision v${nextVersion} created based on v${current.version}.`);

    if (!this.useFixturesOnly && this.authContext.isAuthenticated()) {
      this.http
        .post<any>(`/v1/contractor/quotations/${encodeURIComponent(current.id)}/revisions`, {}, { withCredentials: true })
        .subscribe({
          next: (res) => {
            if (res?.quotationId) {
              const serverEtag = this.extractETag(res, '"1"');
              this.quotationsStore.update((m) => ({
                ...m,
                [tenderId]: {
                  ...(m[tenderId] ?? newDraft),
                  id: res.quotationId,
                  version: Number(res.versionNo ?? newDraft.version),
                  eTag: serverEtag,
                } as QuotationDraft,
              }));
            }
          },
          error: (err) => {
            // Roll back local revision draft if server rejected creation
            this.quotationsStore.update((m) => ({ ...m, [tenderId]: current }));
            this.successMsgSignal.set(null);
            this.errorMsgSignal.set(
              err?.detail || err?.error?.detail || err?.message || 'Could not create revision on server.',
            );
          },
        });
    }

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
    if (!this.useFixturesOnly && this.authContext.isAuthenticated() && !current.id.startsWith('quote_')) {
      this.http
        .post('/v1/tender-clarifications', { quotationId: current.id, messageText: message.trim() }, { withCredentials: true })
        .subscribe({
          error: (err) => {
            this.errorMsgSignal.set(
              err?.detail || err?.error?.detail || err?.message || 'Could not send clarification message to server.',
            );
          },
        });
    }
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
    return this.http.post<ClarificationMessageReceipt>('/v1/tender-clarifications', req, {
      withCredentials: true,
    });
  }

  /**
   * GET /v1/tender-clarifications/{quotationId}
   * Fetch clarification conversation history for a specific quotation.
   */
  getClarificationsApi(
    quotationId: string,
  ): Observable<ClarificationMessageItem[]> {
    return this.http
      .get<ClarificationMessageItem[]>(
        `/v1/tender-clarifications/${encodeURIComponent(quotationId)}`,
        { withCredentials: true },
      )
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

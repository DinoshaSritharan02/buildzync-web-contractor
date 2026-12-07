/**
 * BuildZync Construction Collaboration Platform
 * Milestone M6-13 — Variation State Management Service
 *
 * Implements centralized reactive state using Angular Signals for Contractor PM
 * Scope Variations, draft management, exact-version submissions, and accepted-baseline views.
 *
 * CRITICAL INVARIANTS ENFORCED:
 * 1. Draft ≠ Submitted.
 * 2. Submitted ≠ Owner Approved.
 * 3. NO AUTO-APPLY ON PM PROPOSAL: Submitting a variation requests Owner approval;
 *    it NEVER mutates contract value or schedule baseline.
 * 4. ONCE-ONLY BASELINE APPLICATION: Approved variations apply to the contract baseline
 *    once and only once when confirmed by authoritative state.
 * 5. PM-ONLY AUTHORITY: Non-PM roles (Site Supervisor, Site Engineer) are strictly forbidden.
 */

import { HttpClient } from '@angular/common/http';
import { Injectable, computed, inject, signal } from '@angular/core';
import { AuthContextService } from '../../core/auth/auth-context.service';
import {
  AssessOwnerVariationDto,
  CreateVariationDraftDto,
  ReviseVariationDto,
  UpdateVariationDraftDto,
  VariationBaselineSummary,
  VariationOpResult,
  VariationOrder,
  VariationStatus,
} from '../models/variation.model';

@Injectable({
  providedIn: 'root',
})
export class VariationService {
  private readonly auth = inject(AuthContextService);
  private readonly http = inject(HttpClient, { optional: true });

  // Reactive state
  readonly variations = signal<VariationOrder[]>([]);
  readonly serverBaselineContractLkr = signal<number | null>(null);
  readonly serverOriginalDurationDays = signal<number | null>(null);
  readonly serverOriginalTargetDate = signal<string | null>(null);
  readonly lastSyncError = signal<string | null>(null);
  private readonly hasLiveProjectContext = signal<boolean>(false);
  private loadedProjectId: string | null = null;
  private useFixturesOnly = false;

  private extractHttpError(err: unknown, fallback: string): string {
    if (err && typeof err === 'object') {
      const e = err as { error?: { error?: string; detail?: string; message?: string }; message?: string };
      return e.error?.error || e.error?.detail || e.error?.message || e.message || fallback;
    }
    return fallback;
  }

  loadProjectVariations(projectId: string): void {
    if (this.useFixturesOnly || !this.http || !projectId || !(this.auth?.isAuthenticated?.() ?? false)) return;
    this.hasLiveProjectContext.set(true);
    if (this.loadedProjectId !== projectId) {
      this.loadedProjectId = projectId;
      this.serverBaselineContractLkr.set(null);
      this.serverOriginalDurationDays.set(null);
      this.serverOriginalTargetDate.set(null);
    }
    this.http
      .get<{
        items?: VariationOrder[];
        originalContractValueLkr?: number;
        baselineContractLkr?: number;
        originalDurationDays?: number;
        originalTargetCompletionDate?: string;
      }>(`/v1/contractor/projects/${encodeURIComponent(projectId)}/variations`, {
        withCredentials: true,
      })
      .subscribe({
        next: (res) => {
          if (res?.items) this.variations.set(res.items);
          const contractVal =
            typeof res?.originalContractValueLkr === 'number'
              ? res.originalContractValueLkr
              : res?.baselineContractLkr;
          if (typeof contractVal === 'number' && contractVal >= 0) {
            this.serverBaselineContractLkr.set(contractVal);
          }
          if (typeof res?.originalDurationDays === 'number' && res.originalDurationDays > 0) {
            this.serverOriginalDurationDays.set(res.originalDurationDays);
          }
          if (typeof res?.originalTargetCompletionDate === 'string' && res.originalTargetCompletionDate.trim()) {
            this.serverOriginalTargetDate.set(res.originalTargetCompletionDate.trim());
          }
        },
        error: () => {
          /* keep state */
        },
      });
  }

  hydrateForTesting(items: VariationOrder[]): void {
    this.useFixturesOnly = true;
    this.variations.set([...items]);
  }
  readonly activeFilter = signal<
    'ALL' | 'Draft' | 'Submitted' | 'Approved' | 'Rejected' | 'Returned' | 'AppliedToBaseline'
  >('ALL');
  readonly selectedVariationId = signal<string | null>(null);
  readonly editingDraftId = signal<string | null>(null);

  // Authoritative Baseline Project Constants
  readonly originalContractValueLkr = 14100000;
  readonly originalDurationDays = 180;
  readonly originalTargetCompletionDate = '2026-12-15';

  /**
   * Computed Accepted-Baseline Summary
   * Calculates revised contract value and schedule extension ONLY from approved
   * variations that have been applied to baseline (once-only).
   */
  readonly baselineSummary = computed<VariationBaselineSummary>(() => {
    const list = this.variations();

    // Invariant: ONLY Approved AND appliedToBaseline === true contribute to baseline additions
    const appliedVariations = list.filter(
      (v) => v.status === 'Approved' && v.appliedToBaseline === true,
    );

    const approvedVariationsCostLkr = appliedVariations.reduce(
      (sum, v) => sum + (v.assessedCostImpactLkr || 0),
      0,
    );

    const approvedScheduleExtensionDays = appliedVariations.reduce(
      (sum, v) => sum + (v.assessedScheduleDays || 0),
      0,
    );

    const baselineLkr =
      this.serverBaselineContractLkr() ??
      (this.hasLiveProjectContext() ? 0 : this.originalContractValueLkr);
    const baseDurationDays =
      this.serverOriginalDurationDays() ?? this.originalDurationDays;
    const baseTargetDate =
      this.serverOriginalTargetDate() ?? this.originalTargetCompletionDate;

    const revisedContractValueLkr = baselineLkr + approvedVariationsCostLkr;
    const revisedDurationDays = baseDurationDays + approvedScheduleExtensionDays;

    // Calculate revised target date by adding days to original target date
    const origDate = new Date(baseTargetDate);
    origDate.setDate(origDate.getDate() + approvedScheduleExtensionDays);
    const revisedTargetCompletionDate = Number.isNaN(origDate.getTime())
      ? baseTargetDate
      : origDate.toISOString().slice(0, 10);

    const pendingOwnerDecisionsCount = list.filter((v) => v.status === 'Submitted').length;
    const draftCount = list.filter((v) => v.status === 'Draft').length;

    return {
      originalContractValueLkr: baselineLkr,
      approvedVariationsCostLkr,
      revisedContractValueLkr,
      originalDurationDays: baseDurationDays,
      approvedScheduleExtensionDays,
      revisedDurationDays,
      originalTargetCompletionDate: baseTargetDate,
      revisedTargetCompletionDate,
      appliedVariationsCount: appliedVariations.length,
      pendingOwnerDecisionsCount,
      draftCount,
    };
  });

  /**
   * Computed filtered variation list
   */
  readonly filteredVariations = computed(() => {
    const filter = this.activeFilter();
    const list = this.variations();

    if (filter === 'ALL') {
      return list;
    }
    if (filter === 'AppliedToBaseline') {
      return list.filter((v) => v.appliedToBaseline);
    }
    return list.filter((v) => v.status === filter);
  });

  /**
   * Helper to check if current user is Contractor PM
   */
  isContractorPm(): boolean {
    const user = this.auth.currentUser();
    return user?.role === 'ContractorPM';
  }

  /**
   * Create a new variation draft (PM only)
   */
  createDraft(dto: CreateVariationDraftDto): VariationOpResult<VariationOrder> {
    if (!this.isContractorPm()) {
      return { ok: false, error: 'Unauthorized: Only Contractor PM can prepare variation proposals.' };
    }

    if (!dto.title || !dto.title.trim()) {
      return { ok: false, error: 'Work item title is required and cannot be blank.' };
    }

    if (dto.costImpactLkr === undefined || dto.costImpactLkr === null || isNaN(dto.costImpactLkr)) {
      return { ok: false, error: 'Cost impact must be a valid number in LKR.' };
    }

    if (
      dto.scheduleDays === undefined ||
      dto.scheduleDays === null ||
      !Number.isInteger(Number(dto.scheduleDays))
    ) {
      return { ok: false, error: 'Schedule impact must be a valid integer number of days.' };
    }

    const now = new Date().toISOString();
    const nextVoNumber = `VO-2026-00${this.variations().length + 1}`;
    const user = this.auth.currentUser();

    const newVo: VariationOrder = {
      id: `vo-${Date.now()}`,
      projectId: dto.projectId,
      voNumber: nextVoNumber,
      title: dto.title.trim(),
      description: dto.justification?.trim() || dto.title.trim(),
      reason: dto.justification?.trim() || 'Contractor engineering scope adjustment.',
      category: dto.category,
      originRole: 'ContractorPM',
      status: 'Draft',
      currentVersion: 1,
      assessedCostImpactLkr: Number(dto.costImpactLkr),
      assessedScheduleDays: Number(dto.scheduleDays),
      breakdownItems: dto.breakdown || [],
      contractorNotes: dto.justification?.trim() || '',
      appliedToBaseline: false,
      relatedMilestoneId: dto.relatedMilestoneId,
      supportingDocumentRef: dto.supportingDocumentRef,
      createdAt: now,
      history: [
        {
          id: `rev-${Date.now()}-1`,
          version: 1,
          action: 'DraftCreated',
          actorName: user?.fullName || 'Contractor PM',
          actorRole: 'ContractorPM',
          timestamp: now,
          costImpactLkr: Number(dto.costImpactLkr),
          scheduleImpactDays: Number(dto.scheduleDays),
          notes: 'Draft proposal saved. Not submitted to Owner.',
        },
      ],
    };

    this.variations.update((list) => [newVo, ...list]);
    if (!this.useFixturesOnly && this.http && (this.auth?.isAuthenticated?.() ?? false)) {
      this.http
        .post<VariationOrder>(`/v1/contractor/projects/${encodeURIComponent(newVo.projectId)}/variations`, {
          title: newVo.title,
          category: newVo.category,
          costImpactLkr: newVo.assessedCostImpactLkr,
          scheduleDays: newVo.assessedScheduleDays,
          justification: newVo.contractorNotes || newVo.reason,
        }, { withCredentials: true })
        .subscribe({
          next: (persisted) => {
            if (persisted?.id) {
              this.variations.update((list) => list.map((v) => (v.id === newVo.id ? { ...newVo, ...persisted } : v)));
            }
          },
          error: () => undefined,
        });
    }
    return { ok: true, data: newVo };
  }

  /**
   * Update an existing draft variation (PM only)
   */
  updateDraft(variationId: string, dto: UpdateVariationDraftDto): VariationOpResult<VariationOrder> {
    if (!this.isContractorPm()) {
      return { ok: false, error: 'Unauthorized: Only Contractor PM can edit variation drafts.' };
    }

    const existing = this.variations().find((v) => v.id === variationId);
    if (!existing) {
      return { ok: false, error: 'Variation order not found.' };
    }

    if (existing.status !== 'Draft' && existing.status !== 'Returned') {
      return { ok: false, error: 'Only Draft or Returned variations can be edited.' };
    }

    if (dto.title !== undefined && (!dto.title || !dto.title.trim())) {
      return { ok: false, error: 'Work item title cannot be blank.' };
    }

    const now = new Date().toISOString();
    const user = this.auth.currentUser();

    const updatedCost =
      dto.costImpactLkr !== undefined ? Number(dto.costImpactLkr) : existing.assessedCostImpactLkr;
    const updatedDays =
      dto.scheduleDays !== undefined ? Number(dto.scheduleDays) : existing.assessedScheduleDays;

    const updatedVo: VariationOrder = {
      ...existing,
      title: dto.title !== undefined ? dto.title.trim() : existing.title,
      category: dto.category || existing.category,
      assessedCostImpactLkr: updatedCost,
      assessedScheduleDays: updatedDays,
      contractorNotes:
        dto.justification !== undefined ? dto.justification.trim() : existing.contractorNotes,
      description:
        dto.justification !== undefined ? dto.justification.trim() : existing.description,
      relatedMilestoneId: dto.relatedMilestoneId ?? existing.relatedMilestoneId,
      supportingDocumentRef: dto.supportingDocumentRef ?? existing.supportingDocumentRef,
      breakdownItems: dto.breakdown ?? existing.breakdownItems,
      history: [
        ...existing.history,
        {
          id: `rev-${Date.now()}`,
          version: existing.currentVersion,
          action: 'DraftUpdated',
          actorName: user?.fullName || 'Contractor PM',
          actorRole: 'ContractorPM',
          timestamp: now,
          costImpactLkr: updatedCost,
          scheduleImpactDays: updatedDays,
          notes: 'Draft details updated by Contractor PM.',
        },
      ],
    };

    const prev = this.variations();
    this.lastSyncError.set(null);
    this.variations.update((list) => list.map((v) => (v.id === variationId ? updatedVo : v)));
    if (!this.useFixturesOnly && this.http && (this.auth?.isAuthenticated?.() ?? false)) {
      this.http
        .patch<VariationOrder>(`/v1/contractor/projects/${encodeURIComponent(updatedVo.projectId)}/variations/${encodeURIComponent(variationId)}`, {
          title: updatedVo.title,
          category: updatedVo.category,
          costImpactLkr: updatedVo.assessedCostImpactLkr,
          scheduleDays: updatedVo.assessedScheduleDays,
          justification: updatedVo.contractorNotes || updatedVo.reason,
        }, { withCredentials: true })
        .subscribe({
          error: (err) => {
            this.variations.set(prev);
            this.lastSyncError.set(this.extractHttpError(err, 'Failed to update variation draft on server.'));
          },
        });
    }
    return { ok: true, data: updatedVo };
  }

  /**
   * Formally submit a variation for Project Owner mobile authorization.
   *
   * CRITICAL INVARIANT:
   * Submitting a variation updates its status to 'Submitted' and creates an immutable
   * submission history record. It MUST NOT mutate the contract baseline or apply
   * cost/schedule adjustments.
   */
  submitVariation(variationId: string): VariationOpResult<VariationOrder> {
    if (!this.isContractorPm()) {
      return { ok: false, error: 'Unauthorized: Only Contractor PM can submit variations for Owner approval.' };
    }

    const existing = this.variations().find((v) => v.id === variationId);
    if (!existing) {
      return { ok: false, error: 'Variation order not found.' };
    }

    if (existing.status !== 'Draft' && existing.status !== 'Returned') {
      return { ok: false, error: `Cannot submit a variation in '${existing.status}' status.` };
    }

    const now = new Date().toISOString();
    const user = this.auth.currentUser();

    // If it was returned, submitting bumps the version (e.g. v1 -> v2)
    const newVersion = existing.status === 'Returned' ? existing.currentVersion + 1 : existing.currentVersion;

    const submittedVo: VariationOrder = {
      ...existing,
      status: 'Submitted',
      currentVersion: newVersion,
      submittedAt: now,
      appliedToBaseline: false, // INVARIANT: Stays false upon submission
      history: [
        ...existing.history,
        {
          id: `rev-${Date.now()}`,
          version: newVersion,
          action: 'SubmittedForApproval',
          actorName: user?.fullName || 'Contractor PM',
          actorRole: 'ContractorPM',
          timestamp: now,
          costImpactLkr: existing.assessedCostImpactLkr,
          scheduleImpactDays: existing.assessedScheduleDays,
          notes: `Formal variation proposal (version ${newVersion}) submitted for Project Owner mobile approval.`,
        },
      ],
    };

    const prev = this.variations();
    this.lastSyncError.set(null);
    this.variations.update((list) => list.map((v) => (v.id === variationId ? submittedVo : v)));
    if (!this.useFixturesOnly && this.http && (this.auth?.isAuthenticated?.() ?? false)) {
      this.http
        .post<VariationOrder>(`/v1/contractor/projects/${encodeURIComponent(submittedVo.projectId)}/variations/${encodeURIComponent(variationId)}/pm-submit`, {}, { withCredentials: true })
        .subscribe({
          error: (err) => {
            this.variations.set(prev);
            this.lastSyncError.set(this.extractHttpError(err, 'Failed to submit variation order to Owner.'));
          },
        });
    }
    return { ok: true, data: submittedVo };
  }

  /**
   * Assess an Owner-initiated variation request and submit formal assessment (PM only)
   */
  assessOwnerVariation(dto: AssessOwnerVariationDto): VariationOpResult<VariationOrder> {
    if (!this.isContractorPm()) {
      return { ok: false, error: 'Unauthorized: Only Contractor PM can assess Owner-initiated variations.' };
    }

    const existing = this.variations().find((v) => v.id === dto.variationId);
    if (!existing) {
      return { ok: false, error: 'Variation order not found.' };
    }

    if (existing.originRole !== 'Owner') {
      return { ok: false, error: 'This variation was not initiated by the Project Owner.' };
    }

    if (dto.assessedCostImpactLkr === undefined || isNaN(dto.assessedCostImpactLkr)) {
      return { ok: false, error: 'Valid assessed cost impact in LKR is required.' };
    }

    if (dto.assessedScheduleDays === undefined || !Number.isInteger(Number(dto.assessedScheduleDays))) {
      return { ok: false, error: 'Valid assessed schedule days integer is required.' };
    }

    const now = new Date().toISOString();
    const user = this.auth.currentUser();

    const assessedVo: VariationOrder = {
      ...existing,
      status: 'Submitted',
      assessedCostImpactLkr: Number(dto.assessedCostImpactLkr),
      assessedScheduleDays: Number(dto.assessedScheduleDays),
      contractorNotes: dto.contractorNotes?.trim() || existing.contractorNotes,
      breakdownItems: dto.breakdown ?? existing.breakdownItems,
      submittedAt: now,
      appliedToBaseline: false, // Invariant: Proposal does not change baseline
      history: [
        ...existing.history,
        {
          id: `rev-${Date.now()}`,
          version: existing.currentVersion,
          action: 'SubmittedForApproval',
          actorName: user?.fullName || 'Contractor PM',
          actorRole: 'ContractorPM',
          timestamp: now,
          costImpactLkr: Number(dto.assessedCostImpactLkr),
          scheduleImpactDays: Number(dto.assessedScheduleDays),
          notes: 'Contractor PM completed impact assessment and submitted to Owner for sign-off.',
        },
      ],
    };

    const prev = this.variations();
    this.lastSyncError.set(null);
    this.variations.update((list) => list.map((v) => (v.id === dto.variationId ? assessedVo : v)));
    if (!this.useFixturesOnly && this.http && (this.auth?.isAuthenticated?.() ?? false)) {
      this.http
        .patch<VariationOrder>(`/v1/contractor/projects/${encodeURIComponent(assessedVo.projectId)}/variations/${encodeURIComponent(dto.variationId)}`, {
          costImpactLkr: assessedVo.assessedCostImpactLkr,
          scheduleDays: assessedVo.assessedScheduleDays,
          justification: assessedVo.contractorNotes || assessedVo.reason,
          breakdown: assessedVo.breakdownItems,
        }, { withCredentials: true })
        .subscribe({
          next: () => {
            this.http!
              .post(`/v1/contractor/projects/${encodeURIComponent(assessedVo.projectId)}/variations/${encodeURIComponent(dto.variationId)}/pm-submit`, {}, { withCredentials: true })
              .subscribe({
                error: (err) => {
                  this.variations.set(prev);
                  this.lastSyncError.set(this.extractHttpError(err, 'Failed to submit assessed variation to Owner.'));
                },
              });
          },
          error: (err) => {
            this.variations.set(prev);
            this.lastSyncError.set(this.extractHttpError(err, 'Failed to save variation assessment on server.'));
          },
        });
    }
    return { ok: true, data: assessedVo };
  }

  /**
   * Revise a Returned variation and resubmit as new version (PM only)
   */
  reviseReturnedVariation(dto: ReviseVariationDto): VariationOpResult<VariationOrder> {
    if (!this.isContractorPm()) {
      return { ok: false, error: 'Unauthorized: Only Contractor PM can revise variation proposals.' };
    }

    const existing = this.variations().find((v) => v.id === dto.variationId);
    if (!existing) {
      return { ok: false, error: 'Variation order not found.' };
    }

    if (existing.status !== 'Returned') {
      return { ok: false, error: 'Only variations returned for revision can be revised.' };
    }

    if (!dto.revisedJustification || !dto.revisedJustification.trim()) {
      return { ok: false, error: 'Revised engineering justification is required.' };
    }

    const now = new Date().toISOString();
    const user = this.auth.currentUser();
    const newVersion = existing.currentVersion + 1;

    const revisedVo: VariationOrder = {
      ...existing,
      status: 'Submitted',
      currentVersion: newVersion,
      assessedCostImpactLkr: Number(dto.newCostImpactLkr),
      assessedScheduleDays: Number(dto.newScheduleDays),
      contractorNotes: dto.revisedJustification.trim(),
      supportingDocumentRef: dto.supportingDocumentRef ?? existing.supportingDocumentRef,
      submittedAt: now,
      appliedToBaseline: false, // Invariant: Still not applied to baseline
      history: [
        ...existing.history,
        {
          id: `rev-${Date.now()}`,
          version: newVersion,
          action: 'SubmittedForApproval',
          actorName: user?.fullName || 'Contractor PM',
          actorRole: 'ContractorPM',
          timestamp: now,
          costImpactLkr: Number(dto.newCostImpactLkr),
          scheduleImpactDays: Number(dto.newScheduleDays),
          notes: `Revision version ${newVersion} submitted addressing Owner return comments.`,
        },
      ],
    };

    const prev = this.variations();
    this.lastSyncError.set(null);
    this.variations.update((list) => list.map((v) => (v.id === dto.variationId ? revisedVo : v)));
    if (!this.useFixturesOnly && this.http && (this.auth?.isAuthenticated?.() ?? false)) {
      this.http
        .patch(`/v1/contractor/projects/${encodeURIComponent(revisedVo.projectId)}/variations/${encodeURIComponent(dto.variationId)}`, {
          costImpactLkr: revisedVo.assessedCostImpactLkr,
          scheduleDays: revisedVo.assessedScheduleDays,
          justification: revisedVo.contractorNotes || revisedVo.reason,
        }, { withCredentials: true })
        .subscribe({
          next: () => {
            this.http!
              .post(`/v1/contractor/projects/${encodeURIComponent(revisedVo.projectId)}/variations/${encodeURIComponent(dto.variationId)}/pm-submit`, {}, { withCredentials: true })
              .subscribe({
                error: (err) => {
                  this.variations.set(prev);
                  this.lastSyncError.set(this.extractHttpError(err, 'Failed to resubmit variation revision.'));
                },
              });
          },
          error: (err) => {
            this.variations.set(prev);
            this.lastSyncError.set(this.extractHttpError(err, 'Failed to save variation revision on server.'));
          },
        });
    }
    return { ok: true, data: revisedVo };
  }

  /**
   * Withdraw a draft or submitted variation before Owner approval (PM only)
   */
  withdrawVariation(variationId: string, reason: string): VariationOpResult<VariationOrder> {
    if (!this.isContractorPm()) {
      return { ok: false, error: 'Unauthorized: Only Contractor PM can withdraw variations.' };
    }

    const existing = this.variations().find((v) => v.id === variationId);
    if (!existing) {
      return { ok: false, error: 'Variation order not found.' };
    }

    if (existing.status === 'Approved') {
      return { ok: false, error: 'Cannot withdraw an approved variation.' };
    }

    const now = new Date().toISOString();
    const user = this.auth.currentUser();

    const withdrawnVo: VariationOrder = {
      ...existing,
      status: 'Withdrawn',
      appliedToBaseline: false,
      history: [
        ...existing.history,
        {
          id: `rev-${Date.now()}`,
          version: existing.currentVersion,
          action: 'Withdrawn',
          actorName: user?.fullName || 'Contractor PM',
          actorRole: 'ContractorPM',
          timestamp: now,
          costImpactLkr: existing.assessedCostImpactLkr,
          scheduleImpactDays: existing.assessedScheduleDays,
          notes: `Withdrawn by Contractor PM. Reason: ${reason.trim() || 'Scope cancelled by mutual agreement.'}`,
        },
      ],
    };

    const prev = this.variations();
    this.lastSyncError.set(null);
    this.variations.update((list) => list.map((v) => (v.id === variationId ? withdrawnVo : v)));
    if (!this.useFixturesOnly && this.http && (this.auth?.isAuthenticated?.() ?? false)) {
      this.http
        .post(`/v1/contractor/projects/${encodeURIComponent(withdrawnVo.projectId)}/variations/${encodeURIComponent(variationId)}/pm-withdraw`, { reason }, { withCredentials: true })
        .subscribe({
          error: (err) => {
            this.variations.set(prev);
            this.lastSyncError.set(this.extractHttpError(err, 'Failed to withdraw variation order on server.'));
          },
        });
    }
    return { ok: true, data: withdrawnVo };
  }

  /**
   * Discard a draft variation (PM only)
   */
  discardDraft(variationId: string): VariationOpResult {
    if (!this.isContractorPm()) {
      return { ok: false, error: 'Unauthorized: Only Contractor PM can discard drafts.' };
    }

    const existing = this.variations().find((v) => v.id === variationId);
    if (!existing) {
      return { ok: false, error: 'Variation order not found.' };
    }

    if (existing.status !== 'Draft') {
      return { ok: false, error: 'Only Draft variations can be discarded.' };
    }

    const prev = this.variations();
    this.lastSyncError.set(null);
    const targetVo = this.variations().find((v) => v.id === variationId);
    this.variations.update((list) => list.filter((v) => v.id !== variationId));
    if (targetVo && !this.useFixturesOnly && this.http && (this.auth?.isAuthenticated?.() ?? false)) {
      this.http
        .delete(`/v1/contractor/projects/${encodeURIComponent(targetVo.projectId)}/variations/${encodeURIComponent(variationId)}`, { withCredentials: true })
        .subscribe({
          error: (err) => {
            this.variations.set(prev);
            this.lastSyncError.set(this.extractHttpError(err, 'Failed to delete variation draft on server.'));
          },
        });
    }
    return { ok: true };
  }

  /**
   * Simulate / apply approved variation to contract baseline (Once-Only).
   *
   * CRITICAL INVARIANT:
   * May only be applied if:
   * 1. Status is 'Approved'
   * 2. appliedToBaseline is currently false.
   * If already applied, it rejects to guarantee once-only application.
   */
  applyApprovedVariationToBaseline(variationId: string): VariationOpResult<VariationOrder> {
    const existing = this.variations().find((v) => v.id === variationId);
    if (!existing) {
      return { ok: false, error: 'Variation order not found.' };
    }

    if (existing.status !== 'Approved') {
      return { ok: false, error: 'Cannot apply unapproved variation to contract baseline.' };
    }

    if (existing.appliedToBaseline) {
      return { ok: false, error: 'Invariant violation: This variation has already been applied to the baseline.' };
    }

    const now = new Date().toISOString();
    const appliedVo: VariationOrder = {
      ...existing,
      appliedToBaseline: true,
      appliedAt: now,
      history: [
        ...existing.history,
        {
          id: `rev-${Date.now()}`,
          version: existing.currentVersion,
          action: 'BaselineApplied',
          actorName: 'BuildZync Contract Engine',
          actorRole: 'System',
          timestamp: now,
          costImpactLkr: existing.assessedCostImpactLkr,
          scheduleImpactDays: existing.assessedScheduleDays,
          notes: `Applied once to contract value (+LKR ${existing.assessedCostImpactLkr.toLocaleString()}) and schedule (+${existing.assessedScheduleDays} Days).`,
        },
      ],
    };

    this.variations.update((list) => list.map((v) => (v.id === variationId ? appliedVo : v)));
    if (!this.useFixturesOnly && this.http && (this.auth?.isAuthenticated?.() ?? false)) {
      this.http
        .post(`/v1/contractor/projects/${encodeURIComponent(appliedVo.projectId)}/variations/${encodeURIComponent(variationId)}/pm-apply-baseline`, {}, { withCredentials: true })
        .subscribe({ error: () => undefined });
    }
    return { ok: true, data: appliedVo };
  }
}

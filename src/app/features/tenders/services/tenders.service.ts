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

@Injectable({
  providedIn: 'root',
})
export class TendersService {
  private readonly http = inject(HttpClient);
  private readonly authContext = inject(AuthContextService);
  private readonly companyService = inject(CompanyProfileService);

  // In-memory reactive state loaded from /v1/contractor/tenders
  private readonly tenderStore = signal<ContractorTenderPackage[]>([]);
  readonly selectedTenderId = signal<string | null>(null);
  readonly filter = signal<TenderFilterMode>('ALL');
  readonly isLoading = signal<boolean>(false);
  readonly errorMsg = signal<string | null>(null);

  /** Test-only hydration hook used by unit specs importing from src/testing/. */
  hydrateForTesting(items: ContractorTenderPackage[], selectedId: string | null = items[0]?.id ?? null): void {
    this.tenderStore.set([...items]);
    this.selectedTenderId.set(selectedId);
  }

  /**
   * Returns true if a tender invitation's submission window or un-awarded quote award window has expired.
   */
  isExpiredPackage(pkg: ContractorTenderSummary, nowMs = Date.now()): boolean {
    if (pkg.status === 'Awarded') return false;
    if (pkg.status === 'Expired') return true;
    if (pkg.status === 'QuoteSubmitted') {
      if (!pkg.awardClosesAt) return false;
      const awardMs = new Date(pkg.awardClosesAt).getTime();
      return Number.isFinite(awardMs) && nowMs >= awardMs;
    }
    if (pkg.status === 'PendingResponse' || pkg.status === 'Accepted') {
      const expMs = new Date(pkg.expiresAt).getTime();
      return Number.isFinite(expMs) && nowMs >= expMs;
    }
    return false;
  }

  /**
   * Removes any expired tenders from reactive memory and clears stale selection.
   */
  purgeExpiredTenders(nowMs = Date.now()): string[] {
    const expiredIds = this.tenderStore()
      .filter((t) => this.isExpiredPackage(t, nowMs))
      .map((t) => t.id);
    if (expiredIds.length === 0) return [];
    const expiredSet = new Set(expiredIds);
    this.tenderStore.update((list) => list.filter((t) => !expiredSet.has(t.id)));
    const selected = this.selectedTenderId();
    if (selected && expiredSet.has(selected)) {
      this.selectedTenderId.set(this.allInvitations()[0]?.id ?? null);
    }
    return expiredIds;
  }

  /**
   * Multi-tenant isolated invitations for current contractor organisation (expired invitations automatically removed)
   */
  readonly allInvitations = computed(() => {
    const orgId = this.authContext.currentUser()?.organisationId || 'org-cont-001';
    return this.tenderStore().filter(
      (t) => t.contractorOrgId === orgId && !t.isProjectActivated && !this.isExpiredPackage(t),
    );
  });

  markProjectActivated(projectId: string): void {
    this.tenderStore.update((list) => list.filter((t) => t.projectId !== projectId));
    const sel = this.selectedTenderId();
    if (sel && !this.allInvitations().some((t) => t.id === sel)) {
      this.selectedTenderId.set(this.allInvitations()[0]?.id ?? null);
    }
  }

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

    // Eagerly hydrate company profile so verification eligibility gate has real organisation state
    this.companyService.loadCompanyProfile().catch(() => {});

    return this.http.get<{ items: any[] }>('/v1/contractor/tenders/inbox', { withCredentials: true }).pipe(
      map((res) => {
        this.isLoading.set(false);
        const orgId = this.authContext.currentUser()?.organisationId;
        const mapped: ContractorTenderPackage[] = (res.items || []).map((raw) => {
          const itemOrgId = raw.contractorOrgId || raw.organisationId || raw.orgId || orgId || '';
          return {
            id: raw.id || raw.invitationId,
            projectId: raw.projectId,
            projectTitle: raw.projectTitle || `Project ${raw.projectId}`,
            projectDistrict: raw.projectDistrict || raw.district || '',
            projectCategory: raw.projectCategory || raw.projectType || 'Residential',
            contractorOrgId: itemOrgId,
            contractorName: raw.contractorName || this.authContext.currentUser()?.organisationName || '',
            isDirectRequest: Boolean(raw.isDirectRequest),
            isProjectActivated: Boolean(raw.isProjectActivated),
            scopeVersion: raw.scopeVersion ?? 1,
            acknowledgedScopeVersion: raw.acknowledgedScopeVersion ?? 1,
            submissionWindowDays: raw.submissionWindowDays ?? 7,
            acceptanceValidityDays: raw.acceptanceValidityDays ?? raw.awardWindowDays ?? 14,
            awardWindowDays: raw.awardWindowDays ?? raw.acceptanceValidityDays ?? 14,
            sentAt: raw.sentAt || new Date().toISOString(),
            expiresAt: raw.expiresAt || raw.submissionDeadline || new Date().toISOString(),
            awardClosesAt: raw.awardClosesAt || raw.submissionDeadline || new Date().toISOString(),
            status: raw.status === 'Invited' ? 'PendingResponse' : (raw.status || 'PendingResponse'),
            ownerBudgetDisclosedLkr: raw.ownerBudgetDisclosedLkr ?? null,
            declineExplanation: raw.declineExplanation ?? undefined,
            addendumNotes: raw.addendumNotes || [],
            coverImageUrl: raw.coverImageUrl || '',
            ownerName: raw.ownerName || 'Project Owner',
            ownerUserId: raw.ownerUserId || '',
            scope: raw.scope
              ? {
                  ...raw.scope,
                  attachments: (raw.scope.attachments || []).filter(
                    (att: any) =>
                      att.name !== 'tender-description.txt' &&
                      att.category !== 'CoverPhoto' &&
                      att.category !== 'ScopeDescription',
                  ),
                }
              : null,
          };
        });
        const filtered = (orgId ? mapped.filter((i) => i.contractorOrgId === orgId) : mapped).filter(
          (i) => !i.isProjectActivated && !this.isExpiredPackage(i),
        );
        this.tenderStore.set(filtered);
        const sel = this.selectedTenderId();
        if (sel && !filtered.some((i) => i.id === sel)) {
          this.selectedTenderId.set(filtered[0]?.id ?? null);
        }
        return filtered;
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

    return this.http
      .post<CommandReceipt>(
        `/v1/contractor/tenders/${encodeURIComponent(tenderId)}/decline`,
        {
          reasonCode: req.reasonCode,
          explanation: req.explanation.trim(),
        },
        { withCredentials: true },
      )
      .pipe(
        map((res) => {
          this.applyLocalDecline(tenderId, req);
          return { ok: true, message: res?.message || 'Invitation declined.' };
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
    return this.http
      .post<CommandReceipt>(
        `/v1/contractor/tenders/${encodeURIComponent(tenderId)}/acknowledge-addendum`,
        req,
        { withCredentials: true },
      )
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

    // Approved C1-C10 contract requires empty body on POST /v1/contractor/tenders/{tenderId}/accept
    return this.http
      .post<CommandReceipt>(`/v1/contractor/tenders/${encodeURIComponent(tenderId)}/accept`, null, {
        withCredentials: true,
      })
      .pipe(
        map((res) => {
          this.tenderStore.update((list) =>
            list.map((t) => (t.id === tenderId ? { ...t, status: 'Accepted' } : t)),
          );
          return { ok: true, message: res?.message || 'Invitation accepted. Scope locked for BOQ preparation.' };
        }),
        catchError(() => {
          return of({ ok: false, message: 'Failed to accept tender invitation on server.' });
        }),
      );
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

    // 3. Terminal / Closed status checks
    if (tender.status === 'Declined') {
      return {
        eligible: false,
        code: 'DECLINED',
        title: 'Invitation Declined',
        reason: 'This invitation was previously declined by your firm.',
      };
    }

    if (tender.status === 'NotSelected') {
      return {
        eligible: false,
        code: 'NOT_SELECTED',
        title: 'Tender Closed — Not Selected',
        reason: 'The Project Owner selected another contractor and entered the Agreement stage. Your invitation and any quotation for this tender are automatically cancelled.',
      };
    }

    if (tender.status === 'Withdrawn' || tender.status === 'Cancelled') {
      return {
        eligible: false,
        code: 'WITHDRAWN',
        title: 'Invitation Cancelled',
        reason: 'This tender invitation or quotation has been cancelled and can no longer be modified.',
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

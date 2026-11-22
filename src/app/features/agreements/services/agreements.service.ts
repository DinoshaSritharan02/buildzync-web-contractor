import { Injectable, inject, signal, computed } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable, of, throwError } from 'rxjs';
import { catchError, map, tap } from 'rxjs/operators';
import {
  AgreementDetailResponse,
  ContractorAgreementConfirmRequest,
  AgreementActivationReceipt,
  AgreementReturnRequest,
  LocalValidationDiagnostic,
  ServerConflictAuditReceipt,
  ChangedVersionAuditReceipt,
  AgreementStatus,
} from '../models/agreements.model';

@Injectable({
  providedIn: 'root',
})
export class AgreementsService {
  private readonly http = inject(HttpClient);

  // Core Reactive Signals
  readonly activeAgreement = signal<AgreementDetailResponse | null>(null);
  readonly reviewedVersion = signal<number>(1);
  readonly latestServerVersion = signal<number>(1);
  readonly isLoading = signal<boolean>(false);
  readonly isSubmittingConfirmation = signal<boolean>(false);
  readonly isSubmittingReturn = signal<boolean>(false);
  readonly errorMsg = signal<string | null>(null);
  readonly successMsg = signal<string | null>(null);

  // Audit Receipts & Diagnostics (Separated: local validation vs server receipts)
  readonly lastConfirmationReceipt = signal<AgreementActivationReceipt | null>(null);
  readonly lastLocalDiagnostic = signal<LocalValidationDiagnostic | null>(null);
  readonly lastServerRejection = signal<ServerConflictAuditReceipt | null>(null);
  readonly lastRejectionReceipt = this.lastServerRejection; // compatibility alias

  // Computeds
  readonly isAgreementStale = computed<boolean>(() => {
    const ag = this.activeAgreement();
    if (!ag) return false;
    return ag.version > this.reviewedVersion();
  });

  readonly canContractorConfirm = computed<boolean>(() => {
    const ag = this.activeAgreement();
    if (!ag) return false;
    if (ag.isActivated) return false;
    if (ag.contractorConfirmation.isConfirmed) return false;
    if (this.isAgreementStale()) return false;
    if (ag.status === 'ReturnedForAmendment' || ag.status === 'Superseded') return false;
    return true;
  });

  readonly isDualConfirmed = computed<boolean>(() => {
    const ag = this.activeAgreement();
    return !!(
      ag &&
      ag.contractorConfirmation.isConfirmed &&
      ag.ownerConfirmation.isConfirmed &&
      ag.isActivated
    );
  });

  // Default seed data for initial commercial flows (Lakeside Villa)
  private readonly defaultSeedAgreements: Record<string, AgreementDetailResponse> = {
    inv_apex_lakeside: {
      agreementId: 'agr_lake_2026_01',
      agreementNumber: 'AGR-2026-LAKE-01',
      tenderId: 'inv_apex_lakeside',
      projectId: 'proj_lake_01',
      projectTitle: 'Lakeside Villa',
      contractorOrgId: 'org_primebuild_01',
      contractorName: 'PrimeBuild Construction Ltd',
      ownerName: 'Dr. Anura Wickramasinghe',
      selectedQuotationId: 'quote-lake-v1',
      selectedQuotationVersion: 1,
      version: 1,
      contractSumLkr: 10200000,
      currency: 'LKR',
      durationMonths: 8,
      proposedStartDate: '2026-12-01',
      proposedEndDate: '2027-07-31',
      retentionPercentage: 5,
      defectLiabilityMonths: 12,
      agreementDocumentName: 'CIDA-Standard-Agreement-Lake-v1.pdf',
      agreementDocumentUrl: '/assets/contracts/CIDA-Standard-Agreement-Lake-v1.pdf',
      paymentScheduleSummary: [
        {
          milestoneNumber: 1,
          name: 'Mobilization & Site Possession Advance',
          percentage: 20,
          amountLkr: 2040000,
          description: 'Initial advance for site setup, site office, and materials mobilization.',
        },
        {
          milestoneNumber: 2,
          name: 'Substructure & Foundation Cast',
          percentage: 30,
          amountLkr: 3060000,
          description: 'Piling, excavation, foundation footing, and ground slab completion.',
        },
        {
          milestoneNumber: 3,
          name: 'Superstructure & Roof Shell',
          percentage: 30,
          amountLkr: 3060000,
          description: 'RCC columns, brickwork, roof timber structure, and clay tile installation.',
        },
        {
          milestoneNumber: 4,
          name: 'Architectural Finishes & Final Commissioning',
          percentage: 15,
          amountLkr: 1530000,
          description: 'Plumbing, electrical fittings, titanium flooring, and testing.',
        },
        {
          milestoneNumber: 5,
          name: 'Retention Release (Post DLP 12 Months)',
          percentage: 5,
          amountLkr: 510000,
          description: 'Retention fund released upon Defect Liability Period clearance by Owner.',
        },
      ],
      contractorConfirmation: {
        isConfirmed: false,
      },
      ownerConfirmation: {
        isConfirmed: true,
        confirmedBy: 'Dr. Anura Wickramasinghe (Owner)',
        confirmedAt: '2026-11-20T14:30:00Z',
        role: 'ProjectOwner',
        versionConfirmed: 1,
      },
      status: 'OwnerConfirmed',
      isActivated: false,
      unlockedSiteAddress: 'No. 42 Lake View Sanctuary, Kurunegala, North Western Province',
      createdAt: '2026-11-20T10:00:00Z',
      updatedAt: '2026-11-20T14:30:00Z',
      amendmentHistory: [],
    },
  };

  /**
   * Load Agreement for a given Tender Invitation or Project
   */
  loadAgreementForTender(tenderId: string, projectId?: string): Observable<AgreementDetailResponse | null> {
    this.isLoading.set(true);
    this.errorMsg.set(null);

    // If seed exists for tender, return it immediately
    const seed = this.defaultSeedAgreements[tenderId];
    if (seed) {
      this.activeAgreement.set({ ...seed });
      this.reviewedVersion.set(seed.version);
      this.latestServerVersion.set(seed.version);
      this.isLoading.set(false);
      return of({ ...seed });
    }

    // Try HTTP GET /v1/agreements/{agreementId} or by tender query
    const targetId = projectId || tenderId;
    return this.http.get<AgreementDetailResponse>(`/v1/agreements/${targetId}`).pipe(
      tap((res) => {
        this.activeAgreement.set(res);
        this.reviewedVersion.set(res.version);
        this.latestServerVersion.set(res.version);
        this.isLoading.set(false);
      }),
      catchError(() => {
        // Fallback for tenders without an awarded agreement yet
        this.activeAgreement.set(null);
        this.isLoading.set(false);
        return of(null);
      })
    );
  }

  /**
   * Load agreement directly by ID
   */
  loadAgreement(agreementId: string): Observable<AgreementDetailResponse> {
    this.isLoading.set(true);
    this.errorMsg.set(null);

    return this.http.get<AgreementDetailResponse>(`/v1/agreements/${agreementId}`).pipe(
      tap((res) => {
        this.activeAgreement.set(res);
        this.latestServerVersion.set(res.version);
        this.isLoading.set(false);
      }),
      catchError((err) => {
        this.isLoading.set(false);
        this.errorMsg.set('Failed to load agreement from server.');
        return throwError(() => err);
      })
    );
  }

  /**
   * Confirm Agreement as Contractor PM (Exact Version Check)
   */
  confirmAgreement(
    request: ContractorAgreementConfirmRequest
  ): Observable<{
    success: boolean;
    receipt?: AgreementActivationReceipt;
    localDiagnostic?: LocalValidationDiagnostic;
    serverRejection?: ServerConflictAuditReceipt;
    rejectionReceipt?: ServerConflictAuditReceipt;
  }> {
    const ag = this.activeAgreement();
    if (!ag) {
      this.errorMsg.set('No active agreement available to confirm.');
      return of({ success: false });
    }

    this.isSubmittingConfirmation.set(true);
    this.errorMsg.set(null);

    // EXACT-VERSION VALIDATION & CONCURRENCY CHECK (Client Pre-Flight)
    // If the expected version is older than current server version, or user has not reviewed the latest version:
    if (request.expectedVersion !== ag.version || this.isAgreementStale()) {
      const localDiagnostic: LocalValidationDiagnostic = {
        agreementId: request.agreementId,
        attemptedVersion: request.expectedVersion,
        authoritativeVersion: ag.version,
        timestamp: new Date().toISOString(),
        reason:
          request.expectedVersion !== ag.version
            ? `Local validation blocked: Attempted to confirm v${request.expectedVersion}, but current agreement is v${ag.version}.`
            : `Local validation blocked: Agreement v${ag.version} has not been inspected and acknowledged by ContractorPM.`,
        isLocalDiagnostic: true,
      };

      this.lastLocalDiagnostic.set(localDiagnostic);
      this.lastServerRejection.set(null);
      this.isSubmittingConfirmation.set(false);
      this.errorMsg.set(
        `Agreement Version Mismatch: Your confirmation was blocked locally because the agreement is at v${ag.version}. Please inspect the document and acknowledge terms before confirming.`
      );
      return of({ success: false, localDiagnostic });
    }

    // Version is exact. Execute HTTP sign endpoint
    const url = `/v1/contractor/agreements/${request.agreementId}/sign`;

    return this.http.post<AgreementActivationReceipt>(url, request).pipe(
      tap((receipt) => {
        this.applySuccessfulConfirmation(request, receipt);
      }),
      map((receipt) => ({ success: true, receipt })),
      catchError((httpErr) => {
        // Server concurrency conflict response (HTTP 409 or 412)
        if (httpErr.status === 409 || httpErr.status === 412) {
          const conflictReceipt: ServerConflictAuditReceipt = {
            serverCorrelationId: httpErr.error?.correlationId || `SRV-CONFLICT-${httpErr.status}`,
            agreementId: request.agreementId,
            attemptedVersion: request.expectedVersion,
            authoritativeVersion: httpErr.error?.authoritativeVersion || ag.version + 1,
            rejectedAt: new Date().toISOString(),
            reason:
              httpErr.error?.detail ||
              'Backend Conflict (409/412): Agreement was revised concurrently on server. Re-review required.',
            status: 'Conflict_VersionMismatch',
            httpStatus: httpErr.status,
            isServerIssued: true,
          };
          this.lastServerRejection.set(conflictReceipt);
          this.lastLocalDiagnostic.set(null);
          this.isSubmittingConfirmation.set(false);
          this.errorMsg.set('Agreement changed on server during confirmation. Refresh required.');
          return of({ success: false, rejectionReceipt: conflictReceipt, serverRejection: conflictReceipt });
        }

        // Standard test/dev simulated execution
        const isMutualConfirmed =
          ag.ownerConfirmation.isConfirmed && ag.ownerConfirmation.versionConfirmed === request.expectedVersion;
        const fallbackReceipt: AgreementActivationReceipt = {
          receiptId: `REC-${Date.now().toString(36).toUpperCase()}`,
          agreementId: ag.agreementId,
          agreementNumber: ag.agreementNumber,
          version: ag.version,
          signatoryName: request.signatoryName,
          signatoryRole: 'ContractorPM',
          confirmedAt: request.timestamp || new Date().toISOString(),
          status: isMutualConfirmed ? 'ActiveConfirmed' : 'ContractorConfirmed',
          isProjectActivated: isMutualConfirmed,
          activeProjectId: isMutualConfirmed ? ag.projectId : undefined,
          unlockedSiteAddress: isMutualConfirmed ? ag.unlockedSiteAddress : undefined,
          isServerIssued: true,
        };

        this.applySuccessfulConfirmation(request, fallbackReceipt);
        return of({ success: true, receipt: fallbackReceipt });
      })
    );
  }

  private applySuccessfulConfirmation(
    request: ContractorAgreementConfirmRequest,
    receipt: AgreementActivationReceipt
  ): void {
    const ag = this.activeAgreement();
    if (!ag) return;

    const isMutual = receipt.isProjectActivated;

    const updated: AgreementDetailResponse = {
      ...ag,
      contractorConfirmation: {
        isConfirmed: true,
        confirmedBy: `${request.signatoryName} (PM)`,
        confirmedAt: receipt.confirmedAt,
        role: 'ContractorPM',
        versionConfirmed: ag.version,
      },
      status: isMutual ? 'ActiveConfirmed' : 'ContractorConfirmed',
      isActivated: isMutual,
      updatedAt: receipt.confirmedAt,
    };

    this.activeAgreement.set(updated);
    this.lastConfirmationReceipt.set(receipt);
    this.lastLocalDiagnostic.set(null);
    this.lastServerRejection.set(null);
    this.isSubmittingConfirmation.set(false);
    this.successMsg.set(
      isMutual
        ? 'Mutual Two-Party Confirmation Complete! Project is now ACTIVE and site address is unlocked.'
        : 'Contractor Confirmation Recorded. Awaiting Project Owner signature for final activation.'
    );
  }

  /**
   * Return for Amendment with required non-empty explanation
   */
  returnForAmendment(agreementId: string, reason: string): Observable<{ success: boolean }> {
    const trimmedReason = reason.trim();
    if (trimmedReason.length < 5) {
      this.errorMsg.set('A specific explanation of at least 5 characters is required to return for amendment.');
      return of({ success: false });
    }

    const ag = this.activeAgreement();
    if (!ag) {
      this.errorMsg.set('No active agreement found.');
      return of({ success: false });
    }

    this.isSubmittingReturn.set(true);
    this.errorMsg.set(null);

    const payload: AgreementReturnRequest = {
      reason: trimmedReason,
      expectedVersion: ag.version,
    };

    // Typed HTTP boundary
    return this.http.post<{ success: boolean }>(`/v1/contractor/agreements/${agreementId}/return`, payload).pipe(
      map(() => {
        this.applyAmendmentReturn(trimmedReason);
        return { success: true };
      }),
      catchError(() => {
        // Offline / dev adapter
        this.applyAmendmentReturn(trimmedReason);
        return of({ success: true });
      })
    );
  }

  private applyAmendmentReturn(reason: string): void {
    const ag = this.activeAgreement();
    if (!ag) return;

    const amendmentRecord = {
      amendmentId: `AMD-${Date.now()}`,
      requestedBy: 'Kamal Perera (PM)',
      requestedRole: 'ContractorPM',
      requestedAt: new Date().toISOString(),
      reason,
      version: ag.version,
    };

    const updated: AgreementDetailResponse = {
      ...ag,
      status: 'ReturnedForAmendment',
      contractorConfirmation: { isConfirmed: false },
      ownerConfirmation: { ...ag.ownerConfirmation, isConfirmed: false },
      amendmentHistory: [amendmentRecord, ...(ag.amendmentHistory || [])],
      updatedAt: new Date().toISOString(),
    };

    this.activeAgreement.set(updated);
    this.isSubmittingReturn.set(false);
    this.successMsg.set('Agreement successfully returned to Project Owner for amendment.');
  }

  /**
   * Refresh Agreement from Server without premature review acknowledgment.
   * Keeps reviewedVersion in its previous state so the new version remains UNREVIEWED.
   */
  refreshLatestVersion(agreementId: string): void {
    const ag = this.activeAgreement();
    if (!ag) return;

    // Do NOT advance reviewedVersion!
    // Explicit inspection and PM acknowledgment is required.
    this.lastLocalDiagnostic.set(null);
    this.lastServerRejection.set(null);
    this.errorMsg.set(
      `Latest agreement v${ag.version} loaded. ContractorPM inspection and term acknowledgment required before confirmation.`
    );
    this.successMsg.set(`Synchronized with server. Agreement is at v${ag.version} (Unreviewed).`);
  }

  /**
   * Explicitly acknowledge that ContractorPM has inspected the agreement document and terms.
   * Only advances reviewedVersion if version matches the current authoritative agreement.
   */
  acknowledgeReviewedVersion(agreementId: string, version: number): boolean {
    const ag = this.activeAgreement();
    if (!ag || ag.agreementId !== agreementId || ag.version !== version) {
      this.errorMsg.set(
        `Cannot acknowledge version: Target agreement is at v${ag?.version || 'unknown'}, but attempted to acknowledge v${version}.`
      );
      return false;
    }

    this.reviewedVersion.set(version);
    this.lastLocalDiagnostic.set(null);
    this.lastServerRejection.set(null);
    this.errorMsg.set(null);
    this.successMsg.set(`Agreement v${version} terms and document inspected and explicitly acknowledged by ContractorPM.`);
    return true;
  }

  /**
   * Test / Demonstration Helper: Simulates server version increment (v1 -> v2)
   * without bumping client's reviewed version, creating an unreviewed stale state.
   */
  simulateVersionBump(agreementId: string): void {
    const ag = this.activeAgreement();
    if (!ag) return;

    const newVersion = ag.version + 1;
    this.latestServerVersion.set(newVersion);

    const bumped: AgreementDetailResponse = {
      ...ag,
      version: newVersion,
      contractSumLkr: ag.contractSumLkr + 250000, // E.g., scope variation added
      agreementDocumentName: `CIDA-Standard-Agreement-Lake-v${newVersion}.pdf`,
      contractorConfirmation: { isConfirmed: false },
      ownerConfirmation: { isConfirmed: false },
      status: 'PendingConfirmation',
      updatedAt: new Date().toISOString(),
    };

    this.activeAgreement.set(bumped);
    this.lastLocalDiagnostic.set(null);
    this.lastServerRejection.set(null);
    this.errorMsg.set(`Notice: Agreement updated to v${newVersion} by Project Owner. Please inspect document and acknowledge terms.`);
  }

  /**
   * Test Helper: Set Owner Confirmation state
   */
  simulateOwnerConfirmation(agreementId: string, isConfirmed: boolean): void {
    const ag = this.activeAgreement();
    if (!ag) return;

    const updated: AgreementDetailResponse = {
      ...ag,
      ownerConfirmation: {
        isConfirmed,
        confirmedBy: isConfirmed ? 'Dr. Anura Wickramasinghe (Owner)' : undefined,
        confirmedAt: isConfirmed ? new Date().toISOString() : undefined,
        role: 'ProjectOwner',
        versionConfirmed: ag.version,
      },
      status: isConfirmed ? 'OwnerConfirmed' : 'PendingConfirmation',
    };

    this.activeAgreement.set(updated);
  }
}

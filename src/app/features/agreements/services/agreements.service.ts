import { Injectable, inject, signal, computed } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable, from, of, throwError } from 'rxjs';
import { catchError, map, switchMap, tap } from 'rxjs/operators';
import { AuthContextService } from '../../../core/auth/auth-context.service';
import { FileStorageService } from '../../../shared/services/file-storage.service';
import {
  AgreementDetailResponse,
  ContractorAgreementConfirmRequest,
  AgreementActivationReceipt,
  AgreementReturnRequest,
  LocalValidationDiagnostic,
  ServerConflictAuditReceipt,
  ChangedVersionAuditReceipt,
  AgreementStatus,
  PartyConfirmationRecord,
} from '../models/agreements.model';

@Injectable({
  providedIn: 'root',
})
export class AgreementsService {
  private readonly http = inject(HttpClient);
  private readonly authContext = inject(AuthContextService);
  private readonly fileStorage = inject(FileStorageService, { optional: true });

  // Core Reactive Signals
  readonly activeAgreement = signal<AgreementDetailResponse | null>(null);
  readonly reviewedVersion = signal<number>(1);
  readonly latestServerVersion = signal<number>(1);
  readonly isLoading = signal<boolean>(false);
  readonly isUploadingDocument = signal<boolean>(false);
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
    if (ag.status === 'ReturnedForAmendment' || ag.status === 'Superseded' || ag.status === 'Cancelled') return false;
    const hasDoc = Boolean(
      ag.hasUploadedDocument ??
        (ag.agreementDocumentUrl && !String(ag.agreementDocumentUrl).startsWith('buildzync://')),
    );
    if (!hasDoc) return false;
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

  private useFixturesOnly = false;

  hydrateForTesting(agreement: AgreementDetailResponse | null): void {
    this.useFixturesOnly = true;
    this.activeAgreement.set(agreement ? JSON.parse(JSON.stringify(agreement)) : null);
    if (agreement) {
      this.reviewedVersion.set(agreement.version);
      this.latestServerVersion.set(agreement.version);
    }
    this.isLoading.set(false);
  }

  /**
   * Load Agreement for a given Tender Invitation or Project
   */
  loadAgreementForTender(
    tenderId: string,
    projectId?: string,
    options?: { silent?: boolean }
  ): Observable<AgreementDetailResponse | null> {
    if (!options?.silent) {
      this.isLoading.set(true);
      this.errorMsg.set(null);
    }

    const current = this.activeAgreement();
    if (this.useFixturesOnly && current && current.tenderId === tenderId) {
      this.isLoading.set(false);
      return of({ ...current });
    }

    if (!options?.silent && current && current.tenderId !== tenderId) {
      this.activeAgreement.set(null);
    }

    // Always query live backend /v1/contractor/tenders/{tenderId}/agreement so Owner confirmations/revisions are fresh
    const endpoint = tenderId.startsWith('agr_')
      ? `/v1/agreements/${encodeURIComponent(tenderId)}`
      : `/v1/contractor/tenders/${encodeURIComponent(tenderId)}/agreement`;
    return this.http.get<Record<string, any>>(endpoint, { withCredentials: true }).pipe(
      map((raw) => this.mapRawAgreement(raw, tenderId, projectId)),
      tap((res) => {
        const prev = this.activeAgreement();
        this.activeAgreement.set(res);
        if (res) {
          this.latestServerVersion.set(res.version);
          if (!prev || prev.agreementId !== res.agreementId) {
            this.reviewedVersion.set(res.version);
          }
        }
        this.isLoading.set(false);
      }),
      catchError(() => {
        // No awarded agreement yet (404) or transient error
        if (!options?.silent) {
          this.activeAgreement.set(null);
        }
        this.isLoading.set(false);
        return of(null);
      })
    );
  }

  private mapRawAgreement(
    raw: Record<string, any> | null,
    fallbackTenderId: string,
    projectId?: string
  ): AgreementDetailResponse | null {
    if (!raw) return null;
    const ver = Number(raw['version'] ?? raw['currentVersion'] ?? 1);
    const ownerConf: PartyConfirmationRecord = raw['ownerConfirmation'] ?? {
      isConfirmed: Boolean(raw['ownerConfirmed']),
      role: 'ProjectOwner',
      versionConfirmed: ver,
      confirmedBy: raw['ownerConfirmedBy'] ?? raw['ownerName'] ?? 'Project Owner',
      confirmedAt: raw['ownerConfirmedAt'],
    };
    const contractorConf: PartyConfirmationRecord = raw['contractorConfirmation'] ?? {
      isConfirmed: Boolean(raw['contractorConfirmed']),
      role: 'ContractorPM',
      versionConfirmed: ver,
      confirmedBy: raw['contractorConfirmedBy'] ?? 'Contractor PM',
      confirmedAt: raw['contractorConfirmedAt'],
    };
    const nowIso = new Date().toISOString();
    const isActivated = Boolean(raw['isActivated'] ?? raw['isProjectActivated'] ?? raw['activatedAt']);
    return {
      agreementId: raw['agreementId'] ?? raw['id'] ?? (projectId || fallbackTenderId),
      agreementNumber: raw['agreementNumber'] ?? `AGR-${(raw['agreementId'] ?? fallbackTenderId).toString().slice(-6).toUpperCase()}`,
      tenderId: raw['tenderId'] || fallbackTenderId,
      projectId: raw['projectId'] || projectId || '',
      projectTitle: raw['projectTitle'] || 'Agreed Project Scope',
      contractorOrgId: raw['contractorOrgId'] || '',
      contractorName: raw['contractorName'] || 'Contractor Organisation',
      ownerName: raw['ownerName'] || 'Project Owner',
      selectedQuotationId: raw['selectedQuotationId'] || '',
      selectedQuotationVersion: Number(raw['selectedQuotationVersion'] ?? ver),
      version: ver,
      contractSumLkr: Number(raw['contractSumLkr'] ?? raw['agreedTotalLkr'] ?? 0),
      currency: raw['currency'] || 'LKR',
      durationMonths: Number(raw['durationMonths'] ?? 8),
      proposedStartDate: raw['proposedStartDate'] || '',
      proposedEndDate: raw['proposedEndDate'] || '',
      retentionPercentage: Number(raw['retentionPercentage'] ?? 10),
      defectLiabilityMonths: Number(raw['defectLiabilityMonths'] ?? 12),
      ...this.extractDocumentFields(raw),
      paymentScheduleSummary: Array.isArray(raw['paymentScheduleSummary']) ? raw['paymentScheduleSummary'] : [],
      contractorConfirmation: contractorConf,
      ownerConfirmation: ownerConf,
      status: (raw['status'] || 'PendingConfirmation') as AgreementStatus,
      fingerprint: raw['fingerprint'] ? String(raw['fingerprint']) : undefined,
      rowVersion: raw['rowVersion'] != null ? String(raw['rowVersion']) : undefined,
      isActivated,
      unlockedSiteAddress: raw['unlockedSiteAddress'] ?? undefined,
      createdAt: raw['createdAt'] || nowIso,
      updatedAt: raw['updatedAt'] || nowIso,
      amendmentHistory: Array.isArray(raw['amendmentHistory']) ? raw['amendmentHistory'] : [],
    };
  }

  private extractDocumentFields(raw: Record<string, any>): {
    hasUploadedDocument: boolean;
    agreementDocumentName: string | null;
    agreementDocumentUrl: string | null;
    agreementDocumentFileAssetId: string | null;
    agreementDocumentSizeBytes: number | null;
    agreementDocumentUploadedAt: string | null;
  } {
    const rawUrl = typeof raw['agreementDocumentUrl'] === 'string' ? raw['agreementDocumentUrl'].trim() : '';
    const rawName = typeof raw['agreementDocumentName'] === 'string' ? raw['agreementDocumentName'].trim() : '';
    const isRealUrl = !!rawUrl && !rawUrl.startsWith('buildzync://');
    const explicitFlag = raw['hasUploadedDocument'];
    const hasDoc = explicitFlag !== undefined ? Boolean(explicitFlag) : (isRealUrl && !!rawName);

    let assetId = typeof raw['agreementDocumentFileAssetId'] === 'string'
      ? raw['agreementDocumentFileAssetId'].trim()
      : null;
    if (!assetId && rawUrl) {
      const m = /\/v1\/files\/([^/?#]+)\/download-url/i.exec(rawUrl);
      if (m?.[1]) assetId = decodeURIComponent(m[1]);
    }

    return {
      hasUploadedDocument: hasDoc,
      agreementDocumentName: hasDoc ? (rawName || 'Agreement-Document.pdf') : null,
      agreementDocumentUrl: hasDoc && rawUrl ? rawUrl : null,
      agreementDocumentFileAssetId: hasDoc ? assetId : null,
      agreementDocumentSizeBytes:
        hasDoc && raw['agreementDocumentSizeBytes'] != null
          ? Number(raw['agreementDocumentSizeBytes'])
          : null,
      agreementDocumentUploadedAt:
        hasDoc && raw['agreementDocumentUploadedAt'] ? String(raw['agreementDocumentUploadedAt']) : null,
    };
  }

  /**
   * Upload formal Agreement PDF to Cloudflare R2 / Object Storage and attach it to Agreement.
   */
  uploadAgreementPdf(agreementId: string, file: File): Observable<{ success: boolean }> {
    const ag = this.activeAgreement();
    if (!ag) {
      this.errorMsg.set('No active agreement found.');
      return of({ success: false });
    }

    const isPdf = file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf');
    if (!isPdf) {
      this.errorMsg.set('Please select a valid PDF document (.pdf).');
      return of({ success: false });
    }

    if (!this.fileStorage?.canUploadOverHttp()) {
      this.errorMsg.set('Authenticated file upload service is unavailable.');
      return of({ success: false });
    }

    this.isUploadingDocument.set(true);
    this.errorMsg.set(null);
    this.successMsg.set(null);

    const parsedRowVer = ag.rowVersion ? Number(String(ag.rowVersion).replace(/"/g, '').trim()) : undefined;

    return from(
      this.fileStorage.uploadFile(file, {
        category: 'ProjectDocument',
        projectId: ag.projectId || null,
        accessClass: 'OwnerShared',
      }),
    ).pipe(
      switchMap((uploaded) =>
        this.http.post<Record<string, any>>(
          `/v1/contractor/agreements/${encodeURIComponent(agreementId)}/document`,
          {
            fileAssetId: uploaded.fileAssetId,
            fileName: uploaded.fileName || file.name,
            expectedRowVersion: Number.isFinite(parsedRowVer) ? parsedRowVer : undefined,
          },
          { withCredentials: true },
        ),
      ),
      map((raw) => {
        const mapped = this.mapRawAgreement(raw, ag.tenderId, ag.projectId);
        if (mapped) {
          this.activeAgreement.set(mapped);
          this.reviewedVersion.set(mapped.version);
          this.latestServerVersion.set(mapped.version);
        }
        this.isUploadingDocument.set(false);
        this.successMsg.set('Agreement PDF uploaded and sent to the Project Owner for review.');
        return { success: true };
      }),
      catchError((httpErr) => {
        this.isUploadingDocument.set(false);
        this.errorMsg.set(
          httpErr?.detail ||
            httpErr?.error?.detail ||
            httpErr?.message ||
            'Failed to upload agreement PDF. Please try again.',
        );
        return of({ success: false });
      }),
    );
  }

  /**
   * Load agreement directly by ID
   */
  loadAgreement(agreementId: string): Observable<AgreementDetailResponse> {
    this.isLoading.set(true);
    this.errorMsg.set(null);

    return this.http
      .get<Record<string, any>>(`/v1/agreements/${encodeURIComponent(agreementId)}`, {
        withCredentials: true,
      })
      .pipe(
        map((raw) => this.mapRawAgreement(raw, agreementId) as AgreementDetailResponse),
        tap((res) => {
          this.activeAgreement.set(res);
          this.reviewedVersion.set(res.version);
          this.latestServerVersion.set(res.version);
          this.isLoading.set(false);
        }),
        catchError((err) => {
          this.isLoading.set(false);
          this.errorMsg.set('Failed to load agreement from server.');
          return throwError(() => err);
        }),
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

    // Version is exact. Execute HTTP sign endpoint with fingerprint & concurrency precondition
    const url = `/v1/contractor/agreements/${encodeURIComponent(request.agreementId)}/sign`;
    const parsedRowVer = ag.rowVersion ? Number(String(ag.rowVersion).replace(/"/g, '').trim()) : undefined;
    const body: ContractorAgreementConfirmRequest = {
      ...request,
      expectedFingerprint: request.expectedFingerprint || ag.fingerprint,
      expectedRowVersion:
        request.expectedRowVersion ?? (Number.isFinite(parsedRowVer) ? parsedRowVer : undefined),
    };
    const headers: Record<string, string> = {};
    if (body.expectedRowVersion != null) {
      headers['If-Match'] = `"${body.expectedRowVersion}"`;
    }

    return this.http.post<any>(url, body, { withCredentials: true, headers }).pipe(
      tap((rawReceipt) => {
        const isActivated = Boolean(
          rawReceipt?.isProjectActivated ?? rawReceipt?.isActivated ?? rawReceipt?.activatedAt,
        );
        const receipt: AgreementActivationReceipt = {
          ...rawReceipt,
          isProjectActivated: isActivated,
          confirmedAt: rawReceipt?.confirmedAt || rawReceipt?.updatedAt || new Date().toISOString(),
          unlockedSiteAddress: rawReceipt?.unlockedSiteAddress,
          status: isActivated ? 'ActiveConfirmed' : 'ContractorConfirmed',
        };
        this.applySuccessfulConfirmation(request, receipt, rawReceipt);
      }),
      map((rawReceipt) => {
        const isActivated = Boolean(
          rawReceipt?.isProjectActivated ?? rawReceipt?.isActivated ?? rawReceipt?.activatedAt,
        );
        return {
          success: true,
          receipt: {
            ...rawReceipt,
            isProjectActivated: isActivated,
            status: isActivated ? ('ActiveConfirmed' as const) : ('ContractorConfirmed' as const),
          },
        };
      }),
      catchError((httpErr) => {
        // Server concurrency conflict response (HTTP 409 or 412)
        if (httpErr.status === 409 || httpErr.status === 412) {
          const conflictReceipt: ServerConflictAuditReceipt = {
            serverCorrelationId:
              httpErr.traceId || httpErr.error?.correlationId || `SRV-CONFLICT-${httpErr.status}`,
            agreementId: request.agreementId,
            attemptedVersion: request.expectedVersion,
            authoritativeVersion: httpErr.error?.authoritativeVersion || ag.version + 1,
            rejectedAt: new Date().toISOString(),
            reason:
              httpErr.detail ||
              httpErr.error?.detail ||
              'Backend Conflict (409/412): Agreement was revised concurrently on server. Re-review required.',
            status: 'Conflict_VersionMismatch',
            httpStatus: httpErr.status,
            isServerIssued: true,
          };
          this.lastServerRejection.set(conflictReceipt);
          this.lastLocalDiagnostic.set(null);
          this.isSubmittingConfirmation.set(false);
          this.errorMsg.set(conflictReceipt.reason);
          return of({ success: false, rejectionReceipt: conflictReceipt, serverRejection: conflictReceipt });
        }

        this.isSubmittingConfirmation.set(false);
        this.errorMsg.set(
          httpErr.status === 0
            ? 'Server connection failed. Please try again.'
            : httpErr.detail || httpErr.error?.detail || 'Agreement confirmation failed. Please refresh and try again.',
        );
        return of({ success: false });
      }),
    );
  }

  private applySuccessfulConfirmation(
    request: ContractorAgreementConfirmRequest,
    receipt: AgreementActivationReceipt,
    rawResponse?: Record<string, any>,
  ): void {
    const ag = this.activeAgreement();
    if (!ag) return;

    const isMutual = Boolean(receipt.isProjectActivated || rawResponse?.['isActivated']);
    const unlockedAddress =
      receipt.unlockedSiteAddress ?? rawResponse?.['unlockedSiteAddress'] ?? ag.unlockedSiteAddress;

    const updated: AgreementDetailResponse = {
      ...ag,
      contractorConfirmation: {
        isConfirmed: true,
        confirmedBy: `${request.signatoryName} (PM)`,
        confirmedAt: receipt.confirmedAt,
        role: 'ContractorPM',
        versionConfirmed: ag.version,
      },
      ownerConfirmation: rawResponse?.['ownerConfirmation'] ?? (isMutual
        ? { ...ag.ownerConfirmation, isConfirmed: true }
        : ag.ownerConfirmation),
      status: isMutual ? 'ActiveConfirmed' : 'ContractorConfirmed',
      isActivated: isMutual,
      unlockedSiteAddress: unlockedAddress,
      updatedAt: receipt.confirmedAt || new Date().toISOString(),
    };

    this.activeAgreement.set(updated);
    this.lastConfirmationReceipt.set(receipt);
    this.lastLocalDiagnostic.set(null);
    this.lastServerRejection.set(null);
    this.isSubmittingConfirmation.set(false);
    this.successMsg.set(
      isMutual
        ? 'Mutual Two-Party Confirmation Complete! Project is now ACTIVE and site address is unlocked.'
        : 'Contractor Confirmation Recorded. Awaiting Project Owner signature for final activation.',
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

    const parsedRowVer = ag.rowVersion ? Number(String(ag.rowVersion).replace(/"/g, '').trim()) : undefined;
    const payload: AgreementReturnRequest = {
      reason: trimmedReason,
      expectedVersion: ag.version,
      expectedRowVersion: Number.isFinite(parsedRowVer) ? parsedRowVer : undefined,
    };

    // Typed HTTP boundary
    return this.http
      .post<Record<string, any>>(
        `/v1/contractor/agreements/${encodeURIComponent(agreementId)}/return`,
        payload,
        { withCredentials: true },
      )
      .pipe(
        map((raw) => {
          if (raw && (raw['agreementId'] || raw['id'])) {
            const mapped = this.mapRawAgreement(raw, agreementId);
            if (mapped) {
              const currentUserName = this.authContext.currentUser()?.fullName || 'Contractor PM';
              const fallbackHistory = mapped.amendmentHistory.length > 0
                ? mapped.amendmentHistory
                : [
                    {
                      amendmentId: `AMD-${Date.now()}`,
                      requestedBy: `${currentUserName} (PM)`,
                      requestedRole: 'ContractorPM',
                      requestedAt: new Date().toISOString(),
                      reason: trimmedReason,
                      version: ag.version,
                    },
                  ];
              this.activeAgreement.set({ ...mapped, amendmentHistory: fallbackHistory });
              this.isSubmittingReturn.set(false);
              this.successMsg.set('Agreement successfully returned to Project Owner for amendment.');
              return { success: true };
            }
          }
          this.applyAmendmentReturn(trimmedReason);
          return { success: true };
        }),
        catchError((httpErr) => {
          this.isSubmittingReturn.set(false);
          this.errorMsg.set(
            httpErr?.detail || httpErr?.error?.detail || 'Agreement return failed. Please refresh and try again.',
          );
          return of({ success: false });
        }),
      );
  }

  /**
   * Decline a pending Contract Award before dual confirmation.
   */
  declineAward(agreementId: string, reason: string): Observable<{ success: boolean }> {
    const trimmedReason = reason.trim();
    if (trimmedReason.length < 5) {
      this.errorMsg.set('A specific explanation of at least 5 characters is required to decline this award.');
      return of({ success: false });
    }

    const ag = this.activeAgreement();
    if (!ag) {
      this.errorMsg.set('No active agreement found.');
      return of({ success: false });
    }

    this.isSubmittingReturn.set(true);
    this.errorMsg.set(null);

    return this.http
      .post<Record<string, any>>(
        `/v1/contractor/agreements/${encodeURIComponent(agreementId)}/decline`,
        { reason: trimmedReason },
        { withCredentials: true },
      )
      .pipe(
        map((raw) => {
          const mapped = raw && (raw['agreementId'] || raw['id']) ? this.mapRawAgreement(raw, agreementId) : null;
          this.activeAgreement.set(
            mapped ?? {
              ...ag,
              status: 'Cancelled',
              isActivated: false,
              contractorConfirmation: { isConfirmed: false },
              ownerConfirmation: { isConfirmed: false },
              updatedAt: new Date().toISOString(),
            },
          );
          this.isSubmittingReturn.set(false);
          this.successMsg.set('Pending award declined. Project Owner has been notified.');
          return { success: true };
        }),
        catchError((httpErr) => {
          this.isSubmittingReturn.set(false);
          this.errorMsg.set(
            httpErr?.detail || httpErr?.error?.detail || 'Failed to decline pending award. Please try again.',
          );
          return of({ success: false });
        }),
      );
  }

  private applyAmendmentReturn(reason: string): void {
    const ag = this.activeAgreement();
    if (!ag) return;

    const currentUserName = this.authContext.currentUser()?.fullName || 'Contractor PM';
    const amendmentRecord = {
      amendmentId: `AMD-${Date.now()}`,
      requestedBy: `${currentUserName} (PM)`,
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
   * Keeps reviewedVersion in its previous state so a new server version remains UNREVIEWED until inspected.
   */
  refreshLatestVersion(agreementId: string): void {
    if (this.useFixturesOnly) {
      const ag = this.activeAgreement();
      if (!ag) return;
      this.lastLocalDiagnostic.set(null);
      this.lastServerRejection.set(null);
      this.errorMsg.set(
        `Latest agreement v${ag.version} loaded. ContractorPM inspection and term acknowledgment required before confirmation.`,
      );
      this.successMsg.set(`Synchronized with server. Agreement is at v${ag.version} (Unreviewed).`);
      return;
    }

    this.isLoading.set(true);
    this.http
      .get<Record<string, any>>(`/v1/agreements/${encodeURIComponent(agreementId)}`, {
        withCredentials: true,
      })
      .pipe(map((raw) => this.mapRawAgreement(raw, agreementId) as AgreementDetailResponse))
      .subscribe({
        next: (res) => {
          this.activeAgreement.set(res);
          this.latestServerVersion.set(res.version);
          this.lastLocalDiagnostic.set(null);
          this.lastServerRejection.set(null);
          this.isLoading.set(false);
          if (this.reviewedVersion() < res.version) {
            this.errorMsg.set(
              `Latest agreement v${res.version} loaded. ContractorPM inspection and term acknowledgment required before confirmation.`,
            );
            this.successMsg.set(`Synchronized with server. Agreement is at v${res.version} (Unreviewed).`);
          } else {
            this.errorMsg.set(null);
            this.successMsg.set(`Synchronized with server. Agreement is at v${res.version}.`);
          }
        },
        error: () => {
          this.isLoading.set(false);
          this.errorMsg.set('Could not refresh agreement from server.');
        },
      });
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

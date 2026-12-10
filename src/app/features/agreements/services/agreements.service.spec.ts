import { TEST_AGREEMENTS_STORE } from '../../../../testing/fixtures/commercial.fixture';
import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { firstValueFrom } from 'rxjs';
import { AgreementsService } from './agreements.service';
import { ContractorAgreementConfirmRequest } from '../models/agreements.model';

describe('AgreementsService (M3-04)', () => {
  let service: AgreementsService;
  let httpTesting: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        AgreementsService,
        provideHttpClient(),
        provideHttpClientTesting(),
      ],
    });

    service = TestBed.inject(AgreementsService);
    httpTesting = TestBed.inject(HttpTestingController);
    service.hydrateForTesting(TEST_AGREEMENTS_STORE['inv_apex_lakeside']);
  });

  afterEach(() => {
    httpTesting.verify();
  });

  it('should load seed agreement for lakeside villa invitation', async () => {
    const ag = await firstValueFrom(service.loadAgreementForTender('inv_apex_lakeside'));
    expect(ag).toBeTruthy();
    expect(ag?.agreementNumber).toBe('AGR-2026-LAKE-01');
    expect(ag?.contractSumLkr).toBe(10200000);
    expect(ag?.version).toBe(1);
    expect(service.reviewedVersion()).toBe(1);
    expect(service.isAgreementStale()).toBe(false);
    expect(service.canContractorConfirm()).toBe(true);
  });

  it('should correctly flag isAgreementStale when version is bumped on server', async () => {
    await firstValueFrom(service.loadAgreementForTender('inv_apex_lakeside'));
    expect(service.isAgreementStale()).toBe(false);

    // Bump server version to v2 while reviewed version is still v1
    service.simulateVersionBump('agr_lake_2026_01');

    expect(service.activeAgreement()?.version).toBe(2);
    expect(service.reviewedVersion()).toBe(1);
    expect(service.isAgreementStale()).toBe(true);
    expect(service.canContractorConfirm()).toBe(false); // Confirm is strictly disabled
  });

  it('should reject confirmation with LocalValidationDiagnostic when confirming stale version pre-flight', async () => {
    await firstValueFrom(service.loadAgreementForTender('inv_apex_lakeside'));
    service.simulateVersionBump('agr_lake_2026_01'); // Server is now v2

    const request: ContractorAgreementConfirmRequest = {
      agreementId: 'agr_lake_2026_01',
      expectedVersion: 1, // Attempting to confirm old v1
      signatoryName: 'Kamal Perera',
      timestamp: new Date().toISOString(),
      legalAcknowledgment: true,
    };

    const res = await firstValueFrom(service.confirmAgreement(request));
    expect(res.success).toBe(false);
    expect(res.localDiagnostic).toBeTruthy();
    expect(res.localDiagnostic?.isLocalDiagnostic).toBe(true);
    expect(res.localDiagnostic?.attemptedVersion).toBe(1);
    expect(res.localDiagnostic?.authoritativeVersion).toBe(2);
    expect(service.lastLocalDiagnostic()).toEqual(res.localDiagnostic!);
    expect(service.errorMsg()).toContain('blocked locally');
  });

  it('Defect A: refreshLatestVersion does NOT mark as reviewed, requires explicit acknowledgeReviewedVersion', async () => {
    await firstValueFrom(service.loadAgreementForTender('inv_apex_lakeside'));
    service.simulateVersionBump('agr_lake_2026_01'); // Server is now v2
    expect(service.isAgreementStale()).toBe(true);

    // Refresh data from server
    service.refreshLatestVersion('agr_lake_2026_01');

    // DEFECT A FIX: Version must remain UNREVIEWED
    expect(service.reviewedVersion()).toBe(1);
    expect(service.activeAgreement()?.version).toBe(2);
    expect(service.isAgreementStale()).toBe(true);
    expect(service.canContractorConfirm()).toBe(false);

    // Explicit review acknowledgment by ContractorPM
    service.acknowledgeReviewedVersion('agr_lake_2026_01', 2);
    expect(service.reviewedVersion()).toBe(2);
    expect(service.isAgreementStale()).toBe(false);
    expect(service.canContractorConfirm()).toBe(true);

    // Subsequent server update must invalidate previous review
    service.simulateVersionBump('agr_lake_2026_01'); // Server is now v3
    expect(service.isAgreementStale()).toBe(true);
    expect(service.canContractorConfirm()).toBe(false);
  });

  it('Defect B: server HTTP 409 conflict emits genuine ServerConflictAuditReceipt with serverCorrelationId', async () => {
    await firstValueFrom(service.loadAgreementForTender('inv_apex_lakeside'));
    // Mark reviewed to pass local pre-flight
    service.acknowledgeReviewedVersion('agr_lake_2026_01', 1);

    const request: ContractorAgreementConfirmRequest = {
      agreementId: 'agr_lake_2026_01',
      expectedVersion: 1,
      signatoryName: 'Kamal Perera',
      timestamp: new Date().toISOString(),
      legalAcknowledgment: true,
    };

    const confirmPromise = firstValueFrom(service.confirmAgreement(request));

    const req = httpTesting.expectOne('/v1/contractor/agreements/agr_lake_2026_01/sign');
    expect(req.request.method).toBe('POST');
    req.flush(
      {
        message: 'Concurrency conflict: agreement modified by owner',
        authoritativeVersion: 2,
        correlationId: 'SRV-CONF-HTTP-409',
      },
      { status: 409, statusText: 'Conflict' }
    );

    const res = await confirmPromise;
    expect(res.success).toBe(false);
    expect(res.serverRejection).toBeTruthy();
    expect(res.serverRejection?.isServerIssued).toBe(true);
    expect(res.serverRejection?.serverCorrelationId).toBe('SRV-CONF-HTTP-409');
    expect(res.serverRejection?.attemptedVersion).toBe(1);
    expect(res.serverRejection?.authoritativeVersion).toBe(2);
    expect(service.lastServerRejection()).toEqual(res.serverRejection!);
  });

  it('should reject Return for Amendment if reason is shorter than 5 chars', async () => {
    await firstValueFrom(service.loadAgreementForTender('inv_apex_lakeside'));

    const res = await firstValueFrom(service.returnForAmendment('agr_lake_2026_01', 'bad'));
    expect(res.success).toBe(false);
    expect(service.errorMsg()).toContain('at least 5 characters');
    expect(service.activeAgreement()?.status).not.toBe('ReturnedForAmendment');
  });

  it('should successfully return agreement for amendment with valid reason', async () => {
    await firstValueFrom(service.loadAgreementForTender('inv_apex_lakeside'));

    const promise = firstValueFrom(
      service.returnForAmendment('agr_lake_2026_01', 'Please revise payment milestone 2 percentage to 25%.')
    );

    const req = httpTesting.expectOne('/v1/contractor/agreements/agr_lake_2026_01/return');
    expect(req.request.method).toBe('POST');
    req.flush({ success: true });

    const res = await promise;
    expect(res.success).toBe(true);
    expect(service.activeAgreement()?.status).toBe('ReturnedForAmendment');
    expect(service.activeAgreement()?.amendmentHistory.length).toBe(1);
    expect(service.activeAgreement()?.amendmentHistory[0].reason).toContain('revise payment milestone 2');
    expect(service.canContractorConfirm()).toBe(false);
  });

  it('should activate project when both Owner and Contractor confirm matching version', async () => {
    await firstValueFrom(service.loadAgreementForTender('inv_apex_lakeside'));
    // In seed data, Owner is already confirmed for v1
    expect(service.activeAgreement()?.ownerConfirmation.isConfirmed).toBe(true);

    const request: ContractorAgreementConfirmRequest = {
      agreementId: 'agr_lake_2026_01',
      expectedVersion: 1,
      signatoryName: 'Kamal Perera',
      timestamp: new Date().toISOString(),
      legalAcknowledgment: true,
    };

    const promise = firstValueFrom(service.confirmAgreement(request));

    const req = httpTesting.expectOne('/v1/contractor/agreements/agr_lake_2026_01/sign');
    expect(req.request.method).toBe('POST');
    req.flush({
      receiptId: 'REC-ACT-001',
      agreementId: 'agr_lake_2026_01',
      agreementNumber: 'AGR-2026-LAKE-01',
      version: 1,
      signatoryName: 'Kamal Perera',
      signatoryRole: 'ContractorPM',
      confirmedAt: new Date().toISOString(),
      status: 'ActiveConfirmed',
      isProjectActivated: true,
      activeProjectId: 'proj_lake_01',
      unlockedSiteAddress: 'No. 42 Lake View Sanctuary, Kurunegala',
    });

    const res = await promise;
    expect(res.success).toBe(true);
    expect(res.receipt?.status).toBe('ActiveConfirmed');
    expect(res.receipt?.isProjectActivated).toBe(true);
    expect(service.activeAgreement()?.isActivated).toBe(true);
    expect(service.activeAgreement()?.contractorConfirmation.isConfirmed).toBe(true);
    expect(service.isDualConfirmed()).toBe(true);
  });

  it('should NOT activate project when Owner has not yet confirmed (one-sided confirmation)', async () => {
    await firstValueFrom(service.loadAgreementForTender('inv_apex_lakeside'));
    // Simulate Owner pending
    service.simulateOwnerConfirmation('agr_lake_2026_01', false);
    expect(service.activeAgreement()?.ownerConfirmation.isConfirmed).toBe(false);

    const request: ContractorAgreementConfirmRequest = {
      agreementId: 'agr_lake_2026_01',
      expectedVersion: 1,
      signatoryName: 'Kamal Perera',
      timestamp: new Date().toISOString(),
      legalAcknowledgment: true,
    };

    const promise = firstValueFrom(service.confirmAgreement(request));

    const req = httpTesting.expectOne('/v1/contractor/agreements/agr_lake_2026_01/sign');
    expect(req.request.method).toBe('POST');
    req.flush({
      receiptId: 'REC-CON-001',
      agreementId: 'agr_lake_2026_01',
      agreementNumber: 'AGR-2026-LAKE-01',
      version: 1,
      signatoryName: 'Kamal Perera',
      signatoryRole: 'ContractorPM',
      confirmedAt: new Date().toISOString(),
      status: 'ContractorConfirmed',
      isProjectActivated: false,
    });

    const res = await promise;
    expect(res.success).toBe(true);
    expect(res.receipt?.status).toBe('ContractorConfirmed');
    expect(res.receipt?.isProjectActivated).toBe(false); // Not activated yet!
    expect(service.activeAgreement()?.isActivated).toBe(false); // Still false!
    expect(service.activeAgreement()?.contractorConfirmation.isConfirmed).toBe(true);
    expect(service.isDualConfirmed()).toBe(false);
    expect(service.successMsg()).toContain('Awaiting Project Owner signature');
  });

  it('should surface real HTTP 500 errors on confirmAgreement instead of fabricating fake activation', async () => {
    await firstValueFrom(service.loadAgreementForTender('inv_apex_lakeside'));

    const request: ContractorAgreementConfirmRequest = {
      agreementId: 'agr_lake_2026_01',
      expectedVersion: 1,
      signatoryName: 'Kamal Perera',
      timestamp: new Date().toISOString(),
      legalAcknowledgment: true,
    };

    const promise = firstValueFrom(service.confirmAgreement(request));

    const req = httpTesting.expectOne('/v1/contractor/agreements/agr_lake_2026_01/sign');
    expect(req.request.withCredentials).toBe(true);
    req.flush({ detail: 'Database transaction failed' }, { status: 500, statusText: 'Server Error' });

    const res = await promise;
    expect(res.success).toBe(false);
    expect(service.activeAgreement()?.isActivated).toBe(false);
    expect(service.errorMsg()).toContain('Database transaction failed');
  });
});

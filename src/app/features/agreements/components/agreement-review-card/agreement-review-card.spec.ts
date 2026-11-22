import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { beforeEach, describe, expect, it } from 'vitest';
import { AgreementReviewCardComponent } from './agreement-review-card';
import {
  AgreementDetailResponse,
  LocalValidationDiagnostic,
  ServerConflictAuditReceipt,
  AgreementActivationReceipt,
} from '../../models/agreements.model';

describe('AgreementReviewCardComponent (M3-04)', () => {
  let component: AgreementReviewCardComponent;
  let fixture: ComponentFixture<AgreementReviewCardComponent>;

  const mockAgreement: AgreementDetailResponse = {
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
        description: 'Initial advance for site setup.',
      },
    ],
    contractorConfirmation: { isConfirmed: false },
    ownerConfirmation: {
      isConfirmed: true,
      confirmedBy: 'Dr. Anura Wickramasinghe (Owner)',
      confirmedAt: '2026-11-20T14:30:00Z',
      role: 'ProjectOwner',
      versionConfirmed: 1,
    },
    status: 'OwnerConfirmed',
    isActivated: false,
    unlockedSiteAddress: 'No. 42 Lake View Sanctuary, Kurunegala',
    createdAt: '2026-11-20T10:00:00Z',
    updatedAt: '2026-11-20T14:30:00Z',
    amendmentHistory: [],
  };

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [AgreementReviewCardComponent],
      providers: [provideRouter([])],
    }).compileComponents();

    fixture = TestBed.createComponent(AgreementReviewCardComponent);
    component = fixture.componentInstance;
    fixture.componentRef.setInput('agreement', mockAgreement);
    fixture.detectChanges();
  });

  it('should render agreed contract sum, agreement number, and version', () => {
    const el: HTMLElement = fixture.nativeElement;
    expect(el.textContent).toContain('AGR-2026-LAKE-01');
    expect(el.textContent).toContain('LKR 10,200,000');
    expect(el.textContent).toContain('Linked to Quotation v1');
  });

  it('should render 4-stage dual confirmation checklist correctly', () => {
    const el: HTMLElement = fixture.nativeElement;
    expect(el.textContent).toContain('1. Quote Selected');
    expect(el.textContent).toContain('2. CIDA Verified');
    expect(el.textContent).toContain('3. Owner Signed');
    expect(el.textContent).toContain('4. Contractor Signed');
    expect(el.textContent).toContain('Yes'); // Owner signed
    expect(el.textContent).toContain('Pending'); // Contractor pending
  });

  it('should display stale version warning and disable confirm button when isStale is true', () => {
    fixture.componentRef.setInput('isStale', true);
    fixture.componentRef.setInput('reviewedVersion', 1);
    fixture.componentRef.setInput('canConfirm', false);
    fixture.detectChanges();

    const el: HTMLElement = fixture.nativeElement;
    expect(el.textContent).toContain('Agreement Version Mismatch (Review Required)');
    expect(el.textContent).toContain('Acknowledge Terms');

    const confirmBtn = el.querySelector('.confirm-agreement-btn') as HTMLButtonElement;
    expect(confirmBtn).toBeTruthy();
    expect(confirmBtn.disabled).toBe(true);
  });

  it('should emit openConfirmModal when confirm button is clicked', () => {
    let modalOpened = false;
    component.openConfirmModal.subscribe(() => {
      modalOpened = true;
    });

    const el: HTMLElement = fixture.nativeElement;
    const confirmBtn = el.querySelector('.confirm-agreement-btn') as HTMLButtonElement;
    expect(confirmBtn).toBeTruthy();
    expect(confirmBtn.disabled).toBe(false);

    confirmBtn.click();
    expect(modalOpened).toBe(true);
  });

  it('should display client-side local validation diagnostic notice when present', () => {
    const diag: LocalValidationDiagnostic = {
      isLocalDiagnostic: true,
      agreementId: 'agr_lake_2026_01',
      attemptedVersion: 1,
      authoritativeVersion: 2,
      timestamp: '2026-11-21T10:00:00Z',
      reason: 'Agreement version changed on server. Please inspect updated terms.',
    };

    fixture.componentRef.setInput('lastLocalDiagnostic', diag);
    fixture.detectChanges();

    const el: HTMLElement = fixture.nativeElement;
    expect(el.textContent).toContain('Client Pre-Flight Validation Notice');
    expect(el.textContent).toContain('Attempted version: v1');
    expect(el.textContent).toContain('Authoritative version: v2');
  });

  it('should display server-issued concurrency conflict receipt when present', () => {
    const srvRej: ServerConflictAuditReceipt = {
      isServerIssued: true,
      serverCorrelationId: 'SRV-CONF-999-ABC',
      agreementId: 'agr_lake_2026_01',
      attemptedVersion: 1,
      authoritativeVersion: 2,
      rejectedAt: '2026-11-21T10:00:00Z',
      reason: 'Authoritative version was bumped to v2 by owner.',
      status: 'Conflict_VersionMismatch',
      httpStatus: 409,
    };

    fixture.componentRef.setInput('lastServerRejection', srvRej);
    fixture.detectChanges();

    const el: HTMLElement = fixture.nativeElement;
    expect(el.textContent).toContain('Server Concurrency Rejection (HTTP 409)');
    expect(el.textContent).toContain('SRV-CONF-999-ABC');
    expect(el.textContent).toContain('authoritative version is v2');
  });

  it('should display confirmation audit receipt when present', () => {
    const confReceipt: AgreementActivationReceipt = {
      receiptId: 'REC-ACT-888',
      agreementId: 'agr_lake_2026_01',
      agreementNumber: 'AGR-2026-LAKE-01',
      version: 1,
      signatoryName: 'Kamal Perera',
      signatoryRole: 'ContractorPM',
      confirmedAt: '2026-11-21T11:00:00Z',
      status: 'ActiveConfirmed',
      isProjectActivated: true,
      activeProjectId: 'proj_lake_01',
    };

    fixture.componentRef.setInput('lastConfirmationReceipt', confReceipt);
    fixture.detectChanges();

    const el: HTMLElement = fixture.nativeElement;
    expect(el.textContent).toContain('Contractor Confirmation Audit Receipt');
    expect(el.textContent).toContain('REC-ACT-888');
    expect(el.textContent).toContain('ACTIVE (Unlocked)');
  });

  it('should validate and emit returnForAmendment only with >= 5 chars explanation', () => {
    let returnedReason = '';
    component.returnForAmendment.subscribe((r) => {
      returnedReason = r;
    });

    // Open panel
    component.toggleReturnPanel();
    fixture.detectChanges();

    component.amendmentReason = 'bad';
    component.submitReturn();
    expect(returnedReason).toBe(''); // Not emitted because length < 5

    component.amendmentReason = 'Need payment schedule milestone 2 shifted by 2 weeks.';
    component.submitReturn();
    expect(returnedReason).toBe('Need payment schedule milestone 2 shifted by 2 weeks.');
  });

  it('should display unlocked site address and Dev4 workspace button when agreement is activated', () => {
    const activatedAgreement: AgreementDetailResponse = {
      ...mockAgreement,
      contractorConfirmation: {
        isConfirmed: true,
        confirmedBy: 'Kamal Perera (PM)',
        confirmedAt: '2026-11-21T12:00:00Z',
        role: 'ContractorPM',
        versionConfirmed: 1,
      },
      isActivated: true,
      status: 'ActiveConfirmed',
    };

    fixture.componentRef.setInput('agreement', activatedAgreement);
    fixture.detectChanges();

    const el: HTMLElement = fixture.nativeElement;
    expect(el.textContent).toContain('Site Address Unlocked & Milestones Active:');
    expect(el.textContent).toContain('No. 42 Lake View Sanctuary, Kurunegala');
    const link = el.querySelector('.active-handoff-btn') as HTMLElement;
    expect(link).toBeTruthy();
    expect(link.textContent).toContain('Open Active Project Workspace');
  });
});

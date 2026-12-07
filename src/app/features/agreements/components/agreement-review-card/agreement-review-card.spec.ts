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

  it('should display stale version warning and acknowledge terms button when isStale is true', () => {
    fixture.componentRef.setInput('isStale', true);
    fixture.componentRef.setInput('reviewedVersion', 1);
    fixture.componentRef.setInput('canConfirm', false);
    fixture.detectChanges();

    const el: HTMLElement = fixture.nativeElement;
    expect(el.textContent).toContain('Agreement Version Mismatch (Review Required)');
    expect(el.textContent).toContain('Acknowledge Terms');
  });

  it('should emit inspectDocument when PDF preview button is clicked', () => {
    let inspectedName = '';
    component.inspectDocument.subscribe((name) => {
      inspectedName = name;
    });

    const el: HTMLElement = fixture.nativeElement;
    const inspectBtn = Array.from(el.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('CIDA-Standard-Agreement-Lake-v1.pdf'),
    ) as HTMLButtonElement;
    expect(inspectBtn).toBeTruthy();

    inspectBtn.click();
    expect(inspectedName).toBe('CIDA-Standard-Agreement-Lake-v1.pdf');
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

  it('should emit uploadDocument when PDF file is selected and Upload & Send is clicked', () => {
    const pendingUploadAgreement: AgreementDetailResponse = {
      ...mockAgreement,
      hasUploadedDocument: false,
      agreementDocumentName: null,
      agreementDocumentUrl: null,
      ownerConfirmation: { isConfirmed: false },
      status: 'PendingConfirmation',
    };

    fixture.componentRef.setInput('agreement', pendingUploadAgreement);
    fixture.detectChanges();

    const el: HTMLElement = fixture.nativeElement;
    expect(el.textContent).toContain('PDF Required');
    expect(el.textContent).toContain('Upload & Send Agreement PDF');
    expect(el.textContent).not.toContain('Return for Amendment');
    expect(el.textContent).not.toContain('Decline Award');

    let emittedFile: File | null = null;
    component.uploadDocument.subscribe((f) => {
      emittedFile = f;
    });
    const fakePdf = new File(['%PDF-1.4\n%%EOF'], 'contract.pdf', { type: 'application/pdf' });
    component.selectedPdfFile.set(fakePdf);
    component.submitSelectedPdf();
    expect(emittedFile).toBe(fakePdf);
  });
});

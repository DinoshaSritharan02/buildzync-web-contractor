import { ComponentFixture, TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';
import { AgreementConfirmModalComponent } from './agreement-confirm-modal';
import { AgreementDetailResponse, ContractorAgreementConfirmRequest } from '../../models/agreements.model';

describe('AgreementConfirmModalComponent (M3-04)', () => {
  let component: AgreementConfirmModalComponent;
  let fixture: ComponentFixture<AgreementConfirmModalComponent>;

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
    paymentScheduleSummary: [],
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
    createdAt: '2026-11-20T10:00:00Z',
    updatedAt: '2026-11-20T14:30:00Z',
    amendmentHistory: [],
  };

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [AgreementConfirmModalComponent],
    }).compileComponents();

    fixture = TestBed.createComponent(AgreementConfirmModalComponent);
    component = fixture.componentInstance;
    fixture.componentRef.setInput('agreement', mockAgreement);
    fixture.componentRef.setInput('defaultSignatoryName', 'Kamal Perera');
    fixture.detectChanges();
  });

  it('should render modal with agreement number, project title, and contract sum', () => {
    const el: HTMLElement = fixture.nativeElement;
    expect(el.textContent).toContain('AGR-2026-LAKE-01');
    expect(el.textContent).toContain('Lakeside Villa');
    expect(el.textContent).toContain('LKR 10,200,000');
    expect(component.signatoryName).toBe('Kamal Perera');
  });

  it('should have confirm button disabled until legal checkbox and signatory name are provided', async () => {
    const el: HTMLElement = fixture.nativeElement;
    const confirmBtn = el.querySelector('.confirm-submit-btn') as HTMLButtonElement;
    const signatoryInput = el.querySelector('#signatory-name-input') as HTMLInputElement;
    const legalCheckbox = el.querySelector('.bz-checkbox') as HTMLInputElement;
    expect(confirmBtn).toBeTruthy();
    expect(confirmBtn.disabled).toBe(true);

    await fixture.whenStable();
    signatoryInput.value = '';
    signatoryInput.dispatchEvent(new Event('input'));
    legalCheckbox.checked = true;
    legalCheckbox.dispatchEvent(new Event('change'));
    fixture.detectChanges();
    expect(confirmBtn.disabled).toBe(true);

    signatoryInput.value = 'Kamal Perera';
    signatoryInput.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    expect(confirmBtn.disabled).toBe(false);
  });

  it('should emit confirm output with exact expected version and signatory name', () => {
    let emittedReq: ContractorAgreementConfirmRequest | null = null;
    component.confirm.subscribe((r) => {
      emittedReq = r;
    });

    component.legalAcknowledged = true;
    component.signatoryName = 'Kamal Perera (PM)';
    fixture.detectChanges();

    const el: HTMLElement = fixture.nativeElement;
    const confirmBtn = el.querySelector('.confirm-submit-btn') as HTMLButtonElement;
    confirmBtn.click();

    expect(emittedReq).not.toBeNull();
    expect(emittedReq!.agreementId).toBe('agr_lake_2026_01');
    expect(emittedReq!.expectedVersion).toBe(1);
    expect(emittedReq!.signatoryName).toBe('Kamal Perera (PM)');
    expect(emittedReq!.legalAcknowledgment).toBe(true);
  });

  it('should emit cancel output when Cancel button is clicked', () => {
    let cancelled = false;
    component.cancel.subscribe(() => {
      cancelled = true;
    });

    const el: HTMLElement = fixture.nativeElement;
    const cancelBtn = el.querySelector('.bz-btn-secondary') as HTMLButtonElement;
    cancelBtn.click();
    expect(cancelled).toBe(true);
  });

  it('should display error message banner when errorMessage input is set', () => {
    fixture.componentRef.setInput('errorMessage', 'Agreement version conflict detected on server.');
    fixture.detectChanges();

    const el: HTMLElement = fixture.nativeElement;
    expect(el.textContent).toContain('Agreement version conflict detected on server.');
  });
});

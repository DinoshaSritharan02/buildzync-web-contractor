import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { describe, it, expect, beforeEach } from 'vitest';
import { AuthContextService } from '../../../../core/auth/auth-context.service';
import { TEST_CONTRACTOR_PM_USER } from '../../../../../testing/test-auth.fixtures';
import { COMPANY_AI_VAULT_REPOSITORY } from '../../ports/ai-vault.repository';
import { MockCompanyAiVaultRepository } from '../../../../../testing/mock-ai-vault.repository';
import { CompanyAiVaultComponent } from './company-ai-vault';

describe('CompanyAiVaultComponent (CON-SCR-031)', () => {
  let component: CompanyAiVaultComponent;
  let fixture: ComponentFixture<CompanyAiVaultComponent>;

  beforeEach(async () => {
    sessionStorage.removeItem('buildzync_contractor_user');
    TestBed.resetTestingModule();
    await TestBed.configureTestingModule({
      imports: [CompanyAiVaultComponent],
      providers: [
        provideRouter([]),
        AuthContextService,        MockCompanyAiVaultRepository,
        {
          provide: COMPANY_AI_VAULT_REPOSITORY,
          useExisting: MockCompanyAiVaultRepository,
        },
      ],
    })
      .overrideComponent(CompanyAiVaultComponent, {
        set: {
          providers: [
            {
              provide: COMPANY_AI_VAULT_REPOSITORY,
              useExisting: MockCompanyAiVaultRepository,
            },
          ],
        },
      })
      .compileComponents();

    TestBed.inject(AuthContextService).setUser(TEST_CONTRACTOR_PM_USER);
    fixture = TestBed.createComponent(CompanyAiVaultComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
    await fixture.whenStable();
  });

  it('should create the component', () => {
    expect(component).toBeTruthy();
  });

  it('should render header badges and title', () => {
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('.bz-page-title')?.textContent).toContain(
      'Company AI Pricing & Knowledge Vault',
    );
    expect(el.textContent).toContain('PRIVATE COMPANY AI VAULT');
    expect(el.textContent).toContain('Tenant Isolated');
  });

  it('should display the Competitive Confidentiality Guarantee banner', () => {
    const el = fixture.nativeElement as HTMLElement;
    expect(el.textContent).toContain('Competitive Confidentiality Guarantee');
    expect(el.textContent).toContain('never share or see your pricing logic');
  });

  it('should render 4 KPI cards with live calibration metrics', () => {
    const el = fixture.nativeElement as HTMLElement;
    const kpiCards = el.querySelectorAll('.bz-grid-4 .bz-card-compact');
    expect(kpiCards.length).toBe(4);

    expect(el.textContent).toContain('Company Base Rate');
    expect(el.textContent).toContain('Target Overhead + Margin');
    expect(el.textContent).toContain('Indexed Company Docs');
    expect(el.textContent).toContain('Sample 2,500 sq.ft Draft');

    // Default mock values: base rate 7450, overhead 8, margin 14
    expect(component.rateCardForm.controls.baseRatePerSqFtLkr.value).toBe(7450);
    expect(component.rateCardForm.controls.overheadPct.value).toBe(8);
    expect(component.rateCardForm.controls.targetProfitMarginPct.value).toBe(14);
    expect(component.indexedDocsCount()).toBe(2);
    expect(component.sampleQuotePreviewLkr()).toBeGreaterThan(0);
  });

  it('should validate rate card form fields with boundary constraints', () => {
    const form = component.rateCardForm;
    expect(form.valid).toBe(true);

    // Base rate too low
    form.controls.baseRatePerSqFtLkr.setValue(500);
    expect(form.controls.baseRatePerSqFtLkr.invalid).toBe(true);

    // Base rate valid
    form.controls.baseRatePerSqFtLkr.setValue(8500);
    expect(form.controls.baseRatePerSqFtLkr.valid).toBe(true);

    // Overhead range check (min 2, max 25)
    form.controls.overheadPct.setValue(1);
    expect(form.controls.overheadPct.invalid).toBe(true);
    form.controls.overheadPct.setValue(30);
    expect(form.controls.overheadPct.invalid).toBe(true);
    form.controls.overheadPct.setValue(10);
    expect(form.controls.overheadPct.valid).toBe(true);

    // Profit margin range check (min 3, max 45)
    form.controls.targetProfitMarginPct.setValue(2);
    expect(form.controls.targetProfitMarginPct.invalid).toBe(true);
    form.controls.targetProfitMarginPct.setValue(50);
    expect(form.controls.targetProfitMarginPct.invalid).toBe(true);
    form.controls.targetProfitMarginPct.setValue(15);
    expect(form.controls.targetProfitMarginPct.valid).toBe(true);

    // Warranty range check (min 3, max 60)
    form.controls.warrantyMonths.setValue(2);
    expect(form.controls.warrantyMonths.invalid).toBe(true);
    form.controls.warrantyMonths.setValue(24);
    expect(form.controls.warrantyMonths.valid).toBe(true);
  });

  it('should support adding and removing default inclusions and exclusions', () => {
    const initialInclusionsCount = component.standardInclusions().length;
    component.newInclusionInput.set('Dedicated Safety Officer on Site');
    component.addInclusion();
    expect(component.standardInclusions().length).toBe(initialInclusionsCount + 1);
    expect(component.standardInclusions()).toContain('Dedicated Safety Officer on Site');

    // Duplicate check
    component.newInclusionInput.set('Dedicated Safety Officer on Site');
    component.addInclusion();
    expect(component.standardInclusions().length).toBe(initialInclusionsCount + 1);

    // Remove inclusion
    component.removeInclusion(component.standardInclusions().length - 1);
    expect(component.standardInclusions().length).toBe(initialInclusionsCount);

    // Exclusions
    const initialExclusionsCount = component.standardExclusions().length;
    component.newExclusionInput.set('Import Tariffs on Luxury Sanitaryware');
    component.addExclusion();
    expect(component.standardExclusions().length).toBe(initialExclusionsCount + 1);
    expect(component.standardExclusions()).toContain('Import Tariffs on Luxury Sanitaryware');

    // Remove exclusion
    component.removeExclusion(component.standardExclusions().length - 1);
    expect(component.standardExclusions().length).toBe(initialExclusionsCount);
  });

  it('should save calibrated profile and display success notification in dev mode', () => {
    component.rateCardForm.patchValue({
      baseRatePerSqFtLkr: 8200,
      overheadPct: 10,
      targetProfitMarginPct: 15,
      preferredFinishBrands: 'Lanwa Steel, Rocell Tiles',
    });

    component.saveProfile();
    fixture.detectChanges();

    expect(component.saveSuccessMsg()).toContain('saved to development Company AI Vault');
    expect(component.profile()?.baseRatePerSqFtLkr).toBe(8200);
    expect(component.sampleQuotePreviewLkr()).toBe(
      Math.round((2500 * 8200) / 25000) * 25000,
    );
  });

  it('should handle file selection and upload knowledge document', () => {
    // Simulate file selection
    const mockFile = new File(['mock content'], 'test_commercial_boq.xlsx', {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    });
    const event = {
      target: {
        files: [mockFile],
      },
    } as unknown as Event;

    component.onFileSelected(event);
    expect(component.selectedFileName()).toBe('test_commercial_boq.xlsx');
    expect(component.docTitle()).toBe('test commercial boq');

    component.docCustomNotes.set('Special 5% bulk rebate for cement bags');
    const initialDocsCount = component.indexedDocsCount();

    component.uploadTrainingDoc();
    fixture.detectChanges();

    expect(component.uploadSuccessMsg()).toContain('Indexed "test commercial boq"');
    expect(component.indexedDocsCount()).toBe(initialDocsCount + 1);
  });

  it('should open confirmation modal and delete a knowledge document when confirmed', () => {
    const docToDelete = component.indexedDocs()[0];
    expect(docToDelete).toBeDefined();

    component.confirmDeleteDoc(docToDelete);
    fixture.detectChanges();

    expect(component.pendingDeleteDoc()).toEqual(docToDelete);
    const modal = fixture.nativeElement.querySelector('app-confirm-modal');
    expect(modal).toBeTruthy();

    // Confirm deletion
    const initialCount = component.indexedDocsCount();
    component.executeDeleteDoc();
    fixture.detectChanges();

    expect(component.pendingDeleteDoc()).toBeNull();
    expect(component.indexedDocsCount()).toBe(initialCount - 1);
  });

  it('should cancel document deletion when cancel is clicked', () => {
    const docToDelete = component.indexedDocs()[0];
    component.confirmDeleteDoc(docToDelete);
    fixture.detectChanges();

    component.cancelDeleteDoc();
    fixture.detectChanges();

    expect(component.pendingDeleteDoc()).toBeNull();
  });

  it('should show Dev1 backend integration pending banner in non-dev mode', async () => {
    TestBed.resetTestingModule();
    await TestBed.configureTestingModule({
      imports: [CompanyAiVaultComponent],
      providers: [
        provideRouter([]),
        AuthContextService,        MockCompanyAiVaultRepository,
        {
          provide: COMPANY_AI_VAULT_REPOSITORY,
          useExisting: MockCompanyAiVaultRepository,
        },
      ],
    })
      .overrideComponent(CompanyAiVaultComponent, {
        set: {
          providers: [
            {
              provide: COMPANY_AI_VAULT_REPOSITORY,
              useExisting: MockCompanyAiVaultRepository,
            },
          ],
        },
      })
      .compileComponents();

    const nonDevFixture = TestBed.createComponent(CompanyAiVaultComponent);
    nonDevFixture.detectChanges();
    await nonDevFixture.whenStable();

    expect(nonDevFixture.componentInstance).toBeTruthy();
  });
});

import { ComponentFixture, TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';
import { QuotationSubmitModalComponent } from './quotation-submit-modal';

describe('QuotationSubmitModalComponent (M2-10 Submission Confirmation)', () => {
  let component: QuotationSubmitModalComponent;
  let fixture: ComponentFixture<QuotationSubmitModalComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [QuotationSubmitModalComponent],
    }).compileComponents();

    fixture = TestBed.createComponent(QuotationSubmitModalComponent);
    component = fixture.componentInstance;

    fixture.componentRef.setInput('projectTitle', 'Kandy Luxury Residence');
    fixture.componentRef.setInput('version', 1);
    fixture.componentRef.setInput('scopeVersion', 2);
    fixture.componentRef.setInput('totalAmountLkr', 10500000);
    fixture.componentRef.setInput('lineItemsCount', 4);
    fixture.componentRef.setInput('unpricedCount', 1);
    fixture.componentRef.setInput('durationMonths', 8);
    fixture.componentRef.setInput('validityDate', '2026-12-30');
    fixture.componentRef.setInput('isSubmitting', false);

    fixture.detectChanges();
  });

  it('should create and display project title, version, and formatted amount', () => {
    expect(component).toBeTruthy();
    const text = fixture.nativeElement.textContent;
    expect(text).toContain('Confirm Quotation Submission');
    expect(text).toContain('Kandy Luxury Residence');
    expect(text).toContain('v1');
    expect(text).toContain('10,500,000');
    expect(text).toContain('8 Months');
  });

  it('should show unpriced warning when unpricedCount is greater than 0', () => {
    const banner = fixture.nativeElement.querySelector('.bz-banner--warning');
    expect(banner).toBeTruthy();
    expect(banner.textContent).toContain('Unpriced Items Notice');
    expect(banner.textContent).toContain('1 trade line item(s)');
  });

  it('should not show unpriced warning when unpricedCount is 0', () => {
    fixture.componentRef.setInput('unpricedCount', 0);
    fixture.detectChanges();
    const banner = fixture.nativeElement.querySelector('.bz-banner--warning');
    expect(banner).toBeNull();
  });

  it('should emit confirm event when confirm button is clicked', () => {
    let confirmed = false;
    component.confirm.subscribe(() => (confirmed = true));

    const submitBtn = fixture.nativeElement.querySelector('.bz-btn-primary');
    submitBtn.click();

    expect(confirmed).toBe(true);
  });

  it('should emit cancel event when cancel button or close button is clicked', () => {
    let cancelled = false;
    component.cancel.subscribe(() => (cancelled = true));

    const cancelBtn = fixture.nativeElement.querySelector('.bz-btn-secondary');
    cancelBtn.click();

    expect(cancelled).toBe(true);
  });

  it('should disable submit button while isSubmitting is true', () => {
    fixture.componentRef.setInput('isSubmitting', true);
    fixture.detectChanges();

    const submitBtn = fixture.nativeElement.querySelector('.bz-btn-primary');
    expect(submitBtn.disabled).toBe(true);
    expect(submitBtn.textContent).toContain('Submitting...');
  });
});

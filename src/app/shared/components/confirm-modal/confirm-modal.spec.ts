/**
 * BuildZync Reusable Confirmation Modal Unit Tests
 */

import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ConfirmModalComponent } from './confirm-modal';

describe('ConfirmModalComponent', () => {
  let component: ConfirmModalComponent;
  let fixture: ComponentFixture<ConfirmModalComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [ConfirmModalComponent],
    }).compileComponents();

    fixture = TestBed.createComponent(ConfirmModalComponent);
    component = fixture.componentInstance;
    fixture.componentRef.setInput('title', 'Revoke Site Access');
    fixture.componentRef.setInput('message', 'Are you sure you want to revoke access?');
    fixture.detectChanges();
  });

  it('renders modal with title and message', () => {
    expect(component).toBeTruthy();
    const el = fixture.nativeElement as HTMLElement;
    expect(el.textContent).toContain('Revoke Site Access');
    expect(el.textContent).toContain('Are you sure you want to revoke access?');
  });

  it('emits cancel on Cancel button click or close button', () => {
    let cancelled = false;
    component.cancel.subscribe(() => (cancelled = true));

    const cancelBtn = fixture.nativeElement.querySelector('.bz-btn-secondary') as HTMLButtonElement;
    cancelBtn.click();
    expect(cancelled).toBe(true);
  });

  it('requires minimum 5 characters when requireReason is true', () => {
    fixture.componentRef.setInput('requireReason', true);
    fixture.componentRef.setInput('minReasonLength', 5);
    fixture.detectChanges();

    let confirmedReason: string | null = null;
    component.confirm.subscribe((r) => (confirmedReason = r));

    // Try with empty reason
    component.reasonValue = '   ';
    component.handleConfirm();
    fixture.detectChanges();

    expect(confirmedReason).toBeNull();
    expect(component.errorMsg()).toContain('at least 5 characters');

    // Try with 3 characters
    component.reasonValue = 'abc';
    component.handleConfirm();
    fixture.detectChanges();
    expect(confirmedReason).toBeNull();

    // Try with valid reason >= 5 characters
    component.reasonValue = 'Site reassignment completed';
    component.handleConfirm();
    fixture.detectChanges();
    expect(confirmedReason).toBe('Site reassignment completed');
    expect(component.errorMsg()).toBe('');
  });
});

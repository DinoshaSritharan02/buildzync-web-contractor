import { ComponentFixture, TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';
import { QuotationRevisionHistoryComponent } from './quotation-revision-history';
import { QuotationDraft, QuotationRevisionRecord } from '../../models/quotations.model';

describe('QuotationRevisionHistoryComponent (M2-10 Immutable Revision View)', () => {
  let component: QuotationRevisionHistoryComponent;
  let fixture: ComponentFixture<QuotationRevisionHistoryComponent>;

  const mockSnapshot: QuotationDraft = {
    id: 'quote-v1',
    tenderId: 'tender-01',
    projectId: 'proj-01',
    contractorOrgId: 'org-cont-001',
    version: 1,
    status: 'Submitted',
    scopeVersion: 1,
    durationMonths: 6,
    proposedStartDate: '2026-12-01',
    proposedEndDate: '2027-06-01',
    validityDate: '2026-12-31',
    totalAmountLkr: 8500000,
    unpricedLinesCount: 1,
    submittedAt: '2026-11-15T10:00:00Z',
    submittedBy: 'Kamal Perera (PM)',
    lineItems: [
      { id: '1', title: 'Foundation Footings', description: 'RC footings', amountLkr: 4500000 },
      { id: '2', title: 'Solar Package', description: 'Unpriced fixture', amountLkr: null },
    ],
    inclusions: ['Site Supervision'],
    exclusions: ['Municipal Deposits'],
    clarifications: [],
  };

  const mockRevision: QuotationRevisionRecord = {
    version: 1,
    quotationId: 'quote-v1',
    submittedAt: '2026-11-15T10:00:00Z',
    submittedBy: 'Kamal Perera (PM)',
    totalAmountLkr: 8500000,
    lineItemsCount: 2,
    unpricedLinesCount: 1,
    durationMonths: 6,
    proposedStartDate: '2026-12-01',
    proposedEndDate: '2027-06-01',
    validityDate: '2026-12-31',
    status: 'Submitted',
    scopeVersion: 1,
    ownerFeedback: 'Please provide break-up of solar provision.',
    snapshot: mockSnapshot,
  };

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [QuotationRevisionHistoryComponent],
    }).compileComponents();

    fixture = TestBed.createComponent(QuotationRevisionHistoryComponent);
    component = fixture.componentInstance;

    fixture.componentRef.setInput('revisions', [mockRevision]);
    fixture.componentRef.setInput('selectedRevision', mockRevision);
    fixture.componentRef.setInput('currentQuote', {
      ...mockSnapshot,
      version: 2,
      status: 'Draft',
    });

    fixture.detectChanges();
  });

  it('should create and render version switcher pills for submitted v1 and draft v2', () => {
    expect(component).toBeTruthy();
    const pills = fixture.nativeElement.querySelectorAll('.version-pill');
    expect(pills.length).toBe(2);
    expect(pills[0].textContent).toContain('v1 · Submitted');
    expect(pills[1].textContent).toContain('v2 · Active Draft');
  });

  it('should display immutable freeze banner when viewing historical revision', () => {
    const banner = fixture.nativeElement.querySelector('.immutable-view-panel');
    expect(banner).toBeTruthy();
    expect(banner.textContent).toContain('Immutable Historical Revision v1');
    expect(banner.textContent).toContain('Kamal Perera (PM)');
    expect(banner.textContent).toContain('8,500,000');
  });

  it('should display read-only line items from historical snapshot', () => {
    const lines = fixture.nativeElement.querySelectorAll('.hist-line-row');
    expect(lines.length).toBe(2);
    expect(lines[0].textContent).toContain('Foundation Footings');
    expect(lines[0].textContent).toContain('4,500,000');
    expect(lines[1].textContent).toContain('Solar Package');
    expect(lines[1].textContent).toContain('Unpriced');
  });

  it('should emit selectRevision when a version pill is clicked', () => {
    let selected: any = 'initial';
    component.selectRevision.subscribe((rev) => (selected = rev));

    const draftPill = fixture.nativeElement.querySelectorAll('.version-pill')[1];
    draftPill.click();

    expect(selected).toBeNull(); // Clicked draft pill emits null to switch to editable draft
  });

  it('should emit createRevision with next version when button is clicked', () => {
    let revisionVersion: number | null = null;
    component.createRevision.subscribe((v) => (revisionVersion = v));

    const createBtn = fixture.nativeElement.querySelector('.bz-btn-primary');
    expect(createBtn).toBeTruthy();
    createBtn.click();

    expect(revisionVersion).toBe(1);
  });
});

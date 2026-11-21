import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { TendersQuotationsComponent } from './tenders-quotations';
import { TendersService, INITIAL_MOCK_TENDERS } from '../../services/tenders.service';
import { AuthContextService } from '../../../../core/auth/auth-context.service';
import { CompanyProfileService } from '../../../company-profile/services/company-profile.service';
import { UserRole } from '../../../../core/auth/auth.models';
import { ContractorTenderPackage } from '../../models/tenders.model';

describe('TendersQuotationsComponent (CON-SCR-012)', () => {
  let component: TendersQuotationsComponent;
  let fixture: ComponentFixture<TendersQuotationsComponent>;
  let tendersService: TendersService;
  let authContext: AuthContextService;
  let companyService: CompanyProfileService;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [TendersQuotationsComponent],
      providers: [
        TendersService,
        AuthContextService,
        CompanyProfileService,
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(TendersQuotationsComponent);
    component = fixture.componentInstance;
    tendersService = TestBed.inject(TendersService);
    authContext = TestBed.inject(AuthContextService);
    companyService = TestBed.inject(CompanyProfileService);

    fixture.detectChanges();
    await fixture.whenStable();
  });

  it('should create and render page title and subtitle', () => {
    expect(component).toBeTruthy();
    const compiled = fixture.nativeElement as HTMLElement;
    expect(compiled.querySelector('.bz-page-title')?.textContent).toContain(
      'Tenders, Direct Requests & Agreements',
    );
    expect(compiled.querySelector('.bz-page-sub')?.textContent).toContain(
      'Inspect project briefs, acknowledge scope addenda',
    );
  });

  describe('Tender Inbox & Filters', () => {
    it('should list incoming invitations and display correct count on tab', () => {
      const compiled = fixture.nativeElement as HTMLElement;
      const cards = compiled.querySelectorAll('.bz-inv-card');
      expect(cards.length).toBeGreaterThan(0);
      expect(compiled.querySelector('.bz-tab-count')?.textContent).toContain(
        cards.length.toString(),
      );
    });

    it('should filter between Competitive Tenders and Direct 1-on-1 Requests', () => {
      // Filter Competitive Tenders
      component.tendersService.setFilter('TENDER');
      fixture.detectChanges();

      let compiled = fixture.nativeElement as HTMLElement;
      let badges = compiled.querySelectorAll('.inbox-column .bz-badge');
      badges.forEach((b) => {
        if (b.textContent?.includes('Request') || b.textContent?.includes('Tender')) {
          expect(b.textContent).toContain('Competitive Tender');
        }
      });

      // Filter Direct Requests
      component.tendersService.setFilter('DIRECT');
      fixture.detectChanges();

      compiled = fixture.nativeElement as HTMLElement;
      badges = compiled.querySelectorAll('.inbox-column .bz-badge');
      badges.forEach((b) => {
        if (b.textContent?.includes('Request') || b.textContent?.includes('Tender')) {
          expect(b.textContent).toContain('Direct Request');
        }
      });
    });

    it('should select an invitation when clicked and apply is-selected styling', () => {
      component.selectInvitation('inv_apex_lakeside');
      fixture.detectChanges();

      expect(component.selectedTenderId()).toBe('inv_apex_lakeside');
      const compiled = fixture.nativeElement as HTMLElement;
      const selectedCard = compiled.querySelector('.bz-inv-card.is-selected');
      expect(selectedCard?.textContent).toContain('Lakeside Villa');
    });

    it('should show empty inbox message when filter returns zero results', () => {
      (tendersService as any).tenderStore.set([]);
      fixture.detectChanges();

      const compiled = fixture.nativeElement as HTMLElement;
      expect(compiled.querySelector('.empty-inbox-card')?.textContent).toContain(
        'No Invitations Found',
      );
    });
  });

  describe('Invitation Detail & Scope Presentation', () => {
    it('should render project brief, district, budget and confidential address strip', () => {
      component.selectInvitation('inv_apex_direct_kandy');
      fixture.detectChanges();

      const compiled = fixture.nativeElement as HTMLElement;
      expect(compiled.querySelector('.hero-content .bz-card-title')?.textContent).toContain(
        'Peradeniya Luxury Annex',
      );
      expect(compiled.querySelector('.bz-brief-grid')?.textContent).toContain('Kandy, Central Province');
      expect(compiled.querySelector('.bz-brief-grid')?.textContent).toContain('11,200,000');
      expect(compiled.querySelector('.bz-addr-strip')?.textContent).toContain(
        'Protected until Agreement Dual Confirmation',
      );
    });

    it('should render Blind Tender / Undisclosed budget label when owner budget is null', () => {
      component.selectInvitation('inv_apex_lakeside');
      fixture.detectChanges();

      const compiled = fixture.nativeElement as HTMLElement;
      expect(compiled.querySelector('.bz-brief-grid')?.textContent).toContain(
        'Undisclosed (Protected)',
      );
    });

    it('should render shared drawing attachments and trigger document preview modal', () => {
      component.selectInvitation('inv_apex_direct_kandy');
      fixture.detectChanges();

      const compiled = fixture.nativeElement as HTMLElement;
      expect(compiled.textContent).toContain('Kandy-Annex-Architectural-v1.pdf');

      // Click document button
      component.openDocPreview('Kandy-Annex-Architectural-v1.pdf');
      fixture.detectChanges();

      expect(component.previewDoc()).toBe('Kandy-Annex-Architectural-v1.pdf');
      expect(compiled.querySelector('app-document-preview-modal')).toBeTruthy();
    });

    it('should render missing scope alert when scope is null and disable actions', () => {
      const missingScopeTender: ContractorTenderPackage = {
        ...INITIAL_MOCK_TENDERS[0],
        id: 'inv_missing_scope_test',
        projectTitle: 'Missing Scope Test Project',
        scope: null,
      };

      (tendersService as any).tenderStore.update((list: any) => [...list, missingScopeTender]);
      component.selectInvitation(missingScopeTender.id);
      fixture.detectChanges();

      const compiled = fixture.nativeElement as HTMLElement;
      expect(compiled.querySelector('.missing-scope-panel')?.textContent).toContain(
        'Incomplete Tender Scope Information',
      );
      expect(component.eligibility().eligible).toBe(false);
      expect(component.eligibility().code).toBe('SCOPE_INCOMPLETE');
    });
  });

  describe('Addendum Acknowledgment Workflow', () => {
    it('should display amber addendum alert banner when acknowledgedScopeVersion < scopeVersion', () => {
      component.selectInvitation('inv_apex_addendum_pending');
      fixture.detectChanges();

      const compiled = fixture.nativeElement as HTMLElement;
      expect(compiled.querySelector('.addendum-alert-banner')?.textContent).toContain(
        'Owner updated project scope to v2',
      );
      expect(compiled.querySelector('.addendum-alert-banner button')?.textContent).toContain(
        'Acknowledge v2',
      );
    });

    it('should acknowledge addendum and update state when acknowledge button is clicked', () => {
      component.selectInvitation('inv_apex_addendum_pending');
      fixture.detectChanges();

      const ackSpy = vi.spyOn(tendersService, 'acknowledgeAddendum');
      const tender = component.selectedTender()!;

      component.acknowledgeAddendum(tender);
      expect(ackSpy).toHaveBeenCalledWith(
        'inv_apex_addendum_pending',
        expect.objectContaining({ version: 2 }),
      );
    });
  });

  describe('Decline Invitation Workflow', () => {
    it('should open decline sub-panel when Decline button is clicked', () => {
      component.selectInvitation('inv_apex_direct_kandy');
      fixture.detectChanges();

      expect(component.decliningInv()).toBe(false);
      component.toggleDeclinePanel();
      fixture.detectChanges();

      expect(component.decliningInv()).toBe(true);
      const compiled = fixture.nativeElement as HTMLElement;
      expect(compiled.querySelector('.decline-subpanel')?.textContent).toContain(
        'Formally Decline Invitation',
      );
    });

    it('should disable Confirm Decline button when explanation is less than 5 characters', () => {
      component.selectInvitation('inv_apex_direct_kandy');
      component.decliningInv.set(true);
      component.declineExplanation = 'No';
      fixture.detectChanges();

      expect(component.isDeclineDisabled()).toBe(true);
      const compiled = fixture.nativeElement as HTMLElement;
      const confirmBtn = compiled.querySelector('.decline-subpanel .bz-btn-danger') as HTMLButtonElement;
      expect(confirmBtn?.disabled).toBe(true);
    });

    it('should submit decline with selected reasonCode and valid explanation', () => {
      component.selectInvitation('inv_apex_direct_kandy');
      component.decliningInv.set(true);
      component.declineReasonCode = 'OUT_OF_GEOGRAPHIC_SCOPE';
      component.declineExplanation = 'Project site outside active delivery radius.';
      fixture.detectChanges();

      expect(component.isDeclineDisabled()).toBe(false);
      const declineSpy = vi.spyOn(tendersService, 'declineInvitation');

      component.submitDecline('inv_apex_direct_kandy');
      expect(declineSpy).toHaveBeenCalledWith('inv_apex_direct_kandy', {
        reasonCode: 'OUT_OF_GEOGRAPHIC_SCOPE',
        explanation: 'Project site outside active delivery radius.',
      });
    });
  });

  describe('Accept Invitation & Progression to BOQ (M2-10)', () => {
    it('should enable Accept & Open BOQ for eligible pending invitation', () => {
      component.selectInvitation('inv_apex_direct_kandy');
      fixture.detectChanges();

      expect(component.eligibility().eligible).toBe(true);
      const compiled = fixture.nativeElement as HTMLElement;
      const acceptBtn = compiled.querySelector('.bz-banner--info .bz-btn-primary') as HTMLButtonElement;
      expect(acceptBtn?.disabled).toBe(false);
    });

    it('should transition to Accepted state and advance lifecycle stepper to BOQ Quote', () => {
      component.selectInvitation('inv_apex_direct_kandy');
      fixture.detectChanges();

      component.acceptInvitation('inv_apex_direct_kandy');
      fixture.detectChanges();

      expect(component.selectedTender()?.status).toBe('Accepted');
      expect(component.lifecycleStage()).toBe(2);

      const compiled = fixture.nativeElement as HTMLElement;
      expect(compiled.querySelector('.accepted-handoff-card')?.textContent).toContain(
        'Ready for Itemized BOQ Composition (M2-10)',
      );
    });

    it('should restrict acceptance when company verification is not Verified', () => {
      (companyService as any).organisation.update((org: any) => ({
        ...org,
        verificationState: 'Unverified',
      }));

      component.selectInvitation('inv_apex_direct_kandy');
      fixture.detectChanges();

      expect(component.eligibility().eligible).toBe(false);
      expect(component.eligibility().code).toBe('VERIFICATION_REQUIRED');

      const compiled = fixture.nativeElement as HTMLElement;
      const acceptBtn = compiled.querySelector('.bz-banner--info .bz-btn-primary') as HTMLButtonElement;
      expect(acceptBtn?.disabled).toBe(true);
      expect(compiled.querySelector('.bz-banner--warning')?.textContent).toContain(
        'Business Verification Required',
      );
    });
  });

  describe('Declined and Expired States', () => {
    it('should render declined state banner when invitation status is Declined', () => {
      const declinedTender: ContractorTenderPackage = {
        ...INITIAL_MOCK_TENDERS[0],
        id: 'inv_declined_test_pkg',
        status: 'Declined',
        declineReasonCode: 'CAPACITY_CONSTRAINTS',
        declineExplanation: 'Max capacity reached.',
      };

      (tendersService as any).tenderStore.update((list: any) => [...list, declinedTender]);
      component.selectInvitation(declinedTender.id);
      fixture.detectChanges();

      const compiled = fixture.nativeElement as HTMLElement;
      expect(compiled.querySelector('.bz-banner--danger')?.textContent).toContain(
        'Invitation Formally Declined',
      );
    });

    it('should render expired state banner when invitation status is Expired', () => {
      component.selectInvitation('inv_apex_expired_sample');
      fixture.detectChanges();

      const compiled = fixture.nativeElement as HTMLElement;
      expect(compiled.querySelector('.bz-banner--neutral')?.textContent).toContain(
        'Tender Submission Window Closed',
      );
    });
  });
});

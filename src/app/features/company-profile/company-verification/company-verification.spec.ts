import {
  TEST_ORGANISATION,
  TEST_SERVICE_CATEGORIES,
  TEST_VERIFICATION_REQUEST,
} from '../../../../testing/fixtures/commercial.fixture';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { CompanyVerificationComponent } from './company-verification';
import { CompanyProfileService } from '../services/company-profile.service';
import { AuthContextService } from '../../../core/auth/auth-context.service';

describe('CompanyVerificationComponent (CON-SCR-010)', () => {
  let component: CompanyVerificationComponent;
  let fixture: ComponentFixture<CompanyVerificationComponent>;
  let profileService: CompanyProfileService;
  let httpTesting: HttpTestingController;

  beforeEach(async () => {
    sessionStorage.clear();
    localStorage.clear();
    await TestBed.configureTestingModule({
      imports: [CompanyVerificationComponent],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        CompanyProfileService,
        AuthContextService,
      ],
    }).compileComponents();

    httpTesting = TestBed.inject(HttpTestingController);
    profileService = TestBed.inject(CompanyProfileService);
    profileService.hydrateForTesting(
      TEST_ORGANISATION,
      TEST_VERIFICATION_REQUEST,
      TEST_SERVICE_CATEGORIES,
    );

    fixture = TestBed.createComponent(CompanyVerificationComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();

    const orgReq = httpTesting.expectOne('/v1/contractor/company');
    orgReq.flush(TEST_ORGANISATION);
    await new Promise((r) => setTimeout(r, 0));
    const verReq = httpTesting.expectOne('/v1/contractor/company/verification');
    verReq.flush(TEST_VERIFICATION_REQUEST);
    fixture.detectChanges();
    await fixture.whenStable();
  });

  afterEach(() => {
    httpTesting.verify();
    sessionStorage.clear();
    localStorage.clear();
  });

  it('should create the CompanyVerificationComponent', () => {
    expect(component).toBeTruthy();
    expect(component.org()).toBeTruthy();
    expect(component.tradingName).toBe('Apex Build Contractors');
  });

  describe('Section A: Live Mobile App Public Profile Hero Preview', () => {
    it('should display company name, CIDA grade and trust metrics', () => {
      const compiled = fixture.nativeElement as HTMLElement;
      expect(compiled.querySelector('.bz-page-title')?.textContent).toContain(
        'Company Profile & Business Verification',
      );
      expect(compiled.querySelector('.bz-visual-hero')?.textContent).toContain(
        'Apex Build Contractors',
      );
      expect(compiled.textContent).toContain('CIDA CS-1');
      expect(compiled.textContent).toContain('97%');
      expect(compiled.textContent).toContain('4.8');
    });
  });

  describe('Section B: Public Directory Profile Editing', () => {
    it('should toggle service categories', () => {
      expect(component.selectedCats()).toContain('Residential');
      component.toggleCategory('Residential');
      expect(component.selectedCats()).not.toContain('Residential');
      component.toggleCategory('Residential');
      expect(component.selectedCats()).toContain('Residential');
    });

    it('should validate required fields before saving profile', async () => {
      component.tradingName = '';
      await component.saveProfile();
      expect(component.feedbackMessage()?.title).toBe('Required Field');
      expect(component.feedbackMessage()?.text).toContain('Trading name is required');

      component.tradingName = 'Apex Build Contractors';
      component.headOfficeAddress = '';
      await component.saveProfile();
      expect(component.feedbackMessage()?.title).toBe('Required Field');
      expect(component.feedbackMessage()?.text).toContain('main office address is required');
    });

    it('should save public profile successfully', async () => {
      component.tradingName = 'Apex Build Contractors (Updated)';
      component.headOfficeAddress = 'No. 200 Colombo Road';
      component.experienceYears = 15;
      const savePromise = component.saveProfile();

      const req = httpTesting.expectOne('/v1/contractor/company');
      expect(req.request.method).toBe('PATCH');
      req.flush({
        ...TEST_ORGANISATION,
        tradingName: 'Apex Build Contractors (Updated)',
        headOfficeAddress: 'No. 200 Colombo Road',
        experienceYears: 15,
      });

      await savePromise;
      expect(component.feedbackMessage()?.type).toBe('success');
      expect(profileService.currentOrganisation().tradingName).toBe(
        'Apex Build Contractors (Updated)',
      );
    });
  });

  describe('Section C: Business Verification Submission', () => {
    it('should reject files over 10 MB limit', () => {
      const largeFile = new File([''], 'oversized-doc.pdf', { type: 'application/pdf' });
      Object.defineProperty(largeFile, 'size', { value: 11 * 1024 * 1024 });

      component.appendEvidenceFiles([largeFile]);
      expect(component.stagedFiles().length).toBe(0);
      expect(component.feedbackMessage()?.title).toBe('Invalid Document');
      expect(component.feedbackMessage()?.text).toContain('under 10 MB');
    });

    it('should stage valid documents up to a maximum of 3 files', () => {
      const file1 = new File(['data'], 'cert1.pdf', { type: 'application/pdf' });
      const file2 = new File(['data'], 'cert2.png', { type: 'image/png' });
      const file3 = new File(['data'], 'cert3.jpg', { type: 'image/jpeg' });
      const file4 = new File(['data'], 'cert4.pdf', { type: 'application/pdf' });

      component.appendEvidenceFiles([file1, file2, file3, file4]);
      expect(component.stagedFiles().length).toBe(3);
      expect(component.feedbackMessage()?.title).toBe('File Limit Exceeded');
    });

    it('should remove a staged document', () => {
      const file = new File(['data'], 'test.pdf', { type: 'application/pdf' });
      component.appendEvidenceFiles([file]);
      expect(component.stagedFiles().length).toBe(1);

      component.removeStagedFile(0);
      expect(component.stagedFiles().length).toBe(0);
    });

    it('should require at least 1 document to submit verification evidence', async () => {
      component.stagedFiles.set([]);
      await component.submitEvidence();
      expect(component.feedbackMessage()?.title).toBe('Documents Required');
    });

    it('should submit verification evidence and transition verification state to Pending Review', async () => {
      const file = new File(['evidence'], 'CIDA-2026.pdf', { type: 'application/pdf' });
      component.appendEvidenceFiles([file]);
      const submitPromise = component.submitEvidence();

      const req = httpTesting.expectOne('/v1/contractor/company/verification-submissions');
      expect(req.request.method).toBe('POST');
      req.flush({
        ...TEST_VERIFICATION_REQUEST,
        verificationState: 'Pending Review',
      });

      await submitPromise;
      expect(component.stagedFiles().length).toBe(0);
      expect(component.feedbackMessage()?.type).toBe('success');
      expect(component.org().verificationState).toBe('Pending Review');
    });
  });

  describe('Section D: Public Portfolio Showcase', () => {
    it('should validate title before adding portfolio item', async () => {
      component.pfTitle = '';
      await component.addPortfolio();
      expect(component.feedbackMessage()?.title).toBe('Title Required');
    });

    it('should add a portfolio showcase build cleanly', async () => {
      component.pfTitle = 'Nawala Luxury Residence';
      component.pfCategory = 'Residential';
      component.pfYear = '2026';
      component.pfSize = '4,000 sq.ft';
      component.pfDesc = 'Custom residential build.';
      const addPromise = component.addPortfolio();

      const req = httpTesting.expectOne('/v1/contractor/company/portfolio');
      expect(req.request.method).toBe('POST');
      req.flush({
        id: 'pf_new_01',
        title: 'Nawala Luxury Residence',
        category: 'Residential',
        year: '2026',
        size: '4,000 sq.ft',
        description: 'Custom residential build.',
        imageUrl: '/assets/images/phase1/portfolio_1.png',
      });

      await addPromise;
      expect(component.feedbackMessage()?.type).toBe('success');
      expect(component.org().portfolio[0].title).toBe('Nawala Luxury Residence');
    });

    it('should remove a portfolio build', async () => {
      const initialCount = component.org().portfolio.length;
      const targetId = component.org().portfolio[0].id;
      const removePromise = component.removePortfolio(targetId);

      const req = httpTesting.expectOne(`/v1/contractor/company/portfolio/${targetId}`);
      expect(req.request.method).toBe('DELETE');
      req.flush({ deleted: true });

      await removePromise;
      expect(component.org().portfolio.length).toBe(initialCount - 1);
    });
  });

  describe('Section E: Verified Client Reviews (Read-Only)', () => {
    it('should switch between Portfolio and Reviews tabs', () => {
      expect(component.showcaseTab()).toBe('PORTFOLIO');
      component.showcaseTab.set('REVIEWS');
      fixture.detectChanges();

      const compiled = fixture.nativeElement as HTMLElement;
      expect(compiled.textContent).toContain('Verified Client Reviews');
      expect(compiled.textContent).toContain('Dr. Asela Perera');
      expect(compiled.textContent).toContain('Read-Only Owner Feedback');
    });
  });
});

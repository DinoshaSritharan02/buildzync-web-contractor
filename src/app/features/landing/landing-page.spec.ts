import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { LandingPage } from './landing-page';
import { AuthContextService } from '../../core/auth/auth-context.service';
import { DirectoryOrganisation } from './models/directory-contractor.model';

const SAMPLE_PUBLIC_ORGS: DirectoryOrganisation[] = [
  {
    id: 'org-1',
    legalName: 'Lanka Crest Builders (Pvt) Ltd',
    tradingName: 'Lanka Crest Builders',
    businessRegNo: 'PV-00214590',
    cidaGrade: 'CIDA CS-1',
    locationSummary: 'Colombo & Western Province',
    serviceCategories: ['Residential', 'Eco Villas', 'Commercial'],
    serviceDistricts: ['Colombo', 'Gampaha'],
    experienceYears: 14,
    onTimeRatePct: 96,
    ratingAvg: 4.8,
    reviewCount: 28,
    bio: 'Architectural residential and boutique commercial builder.',
    coverImageUrl: '/assets/images/phase1/contractor_cover.png',
    verificationState: 'Verified',
    verifiedScopeLabel: 'Verified CIDA CS-1 Builder',
    portfolio: [],
  },
  {
    id: 'org-2',
    legalName: 'Kandy Eco Sanctuary Builders (Pvt) Ltd',
    tradingName: 'Kandy Eco Sanctuary',
    businessRegNo: 'PV-00388110',
    cidaGrade: 'CIDA C2',
    locationSummary: 'Kandy & Central Province',
    serviceCategories: ['Eco Villas', 'Commercial'],
    serviceDistricts: ['Kandy', 'Matale'],
    experienceYears: 10,
    onTimeRatePct: 94,
    ratingAvg: 4.7,
    reviewCount: 19,
    bio: 'Sustainable hillside eco villas and boutique retreats.',
    coverImageUrl: '/assets/images/phase1/contractor_cover.png',
    verificationState: 'Verified',
    verifiedScopeLabel: 'Verified CIDA C2 Builder',
    portfolio: [],
  },
  {
    id: 'org-3',
    legalName: 'Galle Southern Heritage Construction (Pvt) Ltd',
    tradingName: 'Galle Heritage Construction',
    businessRegNo: 'PV-00419022',
    cidaGrade: 'CIDA C3',
    locationSummary: 'Galle & Southern Coast',
    serviceCategories: ['Residential', 'Renovations'],
    serviceDistricts: ['Galle', 'Matara'],
    experienceYears: 9,
    onTimeRatePct: 92,
    ratingAvg: 4.6,
    reviewCount: 14,
    bio: 'Coastal villas and heritage restoration specialists.',
    coverImageUrl: '/assets/images/phase1/contractor_cover.png',
    verificationState: 'Verified',
    verifiedScopeLabel: 'Verified CIDA C3 Builder',
    portfolio: [],
  },
];

describe('LandingPage', () => {
  let component: LandingPage;
  let fixture: ComponentFixture<LandingPage>;
  let authContext: AuthContextService;
  let httpTesting: HttpTestingController;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [LandingPage],
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting(), AuthContextService],
    }).compileComponents();

    fixture = TestBed.createComponent(LandingPage);
    component = fixture.componentInstance;
    authContext = TestBed.inject(AuthContextService);
    httpTesting = TestBed.inject(HttpTestingController);
    fixture.detectChanges();

    const req = httpTesting.expectOne('/v1/public/contractors?featuredOnly=true');
    req.flush({ items: SAMPLE_PUBLIC_ORGS });
    fixture.detectChanges();
    await fixture.whenStable();
  });

  afterEach(() => {
    httpTesting.verify();
    localStorage.clear();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  it('should render hero headline and platform feature cards', () => {
    const compiled = fixture.nativeElement as HTMLElement;
    expect(compiled.querySelector('.lp-h1')?.textContent).toContain('Build With Total Clarity');
    const featureCards = compiled.querySelectorAll('#why-buildzync .bz-card');
    expect(featureCards.length).toBe(6);
  });

  it('should filter verified contractor directory by category pill', () => {
    const compiled = fixture.nativeElement as HTMLElement;
    expect(compiled.querySelectorAll('.lp-org-card').length).toBe(3);

    component.selectedCat.set('Eco Villas');
    fixture.detectChanges();
    expect(compiled.querySelectorAll('.lp-org-card').length).toBe(2);

    component.selectedCat.set('Commercial');
    fixture.detectChanges();
    expect(compiled.querySelectorAll('.lp-org-card').length).toBe(2);
  });

  it('should open portfolio modal and switch to mobile download modal', () => {
    const firstOrg = component.organisations()[0];
    component.inspectOrg.set(firstOrg);
    fixture.detectChanges();

    const compiled = fixture.nativeElement as HTMLElement;
    expect(compiled.querySelector('.bz-modal-head')?.textContent).toContain(firstOrg.legalName);

    component.switchToConnectModal(firstOrg);
    fixture.detectChanges();
    expect(component.inspectOrg()).toBeNull();
    expect(component.mobileModalOpen()).toBe(true);
    expect(compiled.querySelector('.bz-banner--info')?.textContent).toContain(firstOrg.legalName);
  });

  it('should display Sign In and Sign Up buttons when unauthenticated', () => {
    authContext.clearSession();
    fixture.detectChanges();
    const compiled = fixture.nativeElement as HTMLElement;
    const navButtons = compiled.querySelector('.lp-nav')?.textContent;
    expect(navButtons).toContain('Sign In');
    expect(navButtons).toContain('Sign Up Free');
  });

  it('should switch interface language live from navbar language selector across en, ta, and si', () => {
    const compiled = fixture.nativeElement as HTMLElement;
    const select = compiled.querySelector('.lp-lang-select') as HTMLSelectElement;
    expect(select).toBeTruthy();
    expect(select.value).toBe('en');

    select.value = 'ta';
    select.dispatchEvent(new Event('change'));
    fixture.detectChanges();
    expect(compiled.querySelector('.lp-nav')?.textContent).toContain('உள்நுழைக');
    expect(compiled.querySelector('.lp-h1')?.textContent).toContain('முழு தெளிவுடன்');

    select.value = 'si';
    select.dispatchEvent(new Event('change'));
    fixture.detectChanges();
    expect(compiled.querySelector('.lp-nav')?.textContent).toContain('පිවිසෙන්න');
    expect(compiled.querySelector('.lp-h1')?.textContent).toContain('පූර්ණ පැහැදිලි බවකින්');

    select.value = 'en';
    select.dispatchEvent(new Event('change'));
    fixture.detectChanges();
    expect(compiled.querySelector('.lp-h1')?.textContent).toContain('Build With Total Clarity');
  });

  it('should render architectural stage CAD frame and update 3D tilt CSS vars on pointer move', () => {
    const compiled = fixture.nativeElement as HTMLElement;
    expect(compiled.querySelector('.lp-stage-frame')).toBeTruthy();
    expect(compiled.querySelector('.lp-stage-cad')).toBeTruthy();

    const visual = compiled.querySelector('.lp-hero-visual') as HTMLElement;
    vi.spyOn(visual, 'getBoundingClientRect').mockReturnValue({
      left: 0,
      top: 0,
      width: 400,
      height: 300,
      right: 400,
      bottom: 300,
      x: 0,
      y: 0,
      toJSON: () => ({}),
    });

    component.onHeroPointerMove({
      currentTarget: visual,
      clientX: 400,
      clientY: 0,
    } as unknown as PointerEvent);
    expect(component.stageRotateX()).toBe('2.60deg');
    expect(component.stageRotateY()).toBe('3.20deg');
    expect(component.stageSpotX()).toBe('100%');
    expect(component.stageSpotY()).toBe('0%');

    component.resetHeroPointer();
    expect(component.stageRotateX()).toBe('0deg');
    expect(component.stageRotateY()).toBe('0deg');
  });
});

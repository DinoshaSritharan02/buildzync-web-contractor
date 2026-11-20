import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { LandingPage } from './landing-page';
import { AuthContextService } from '../../core/auth/auth-context.service';

describe('LandingPage', () => {
  let component: LandingPage;
  let fixture: ComponentFixture<LandingPage>;
  let authContext: AuthContextService;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [LandingPage],
      providers: [provideRouter([]), AuthContextService],
    }).compileComponents();

    fixture = TestBed.createComponent(LandingPage);
    component = fixture.componentInstance;
    authContext = TestBed.inject(AuthContextService);
    fixture.detectChanges();
    await fixture.whenStable();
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
});

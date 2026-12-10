import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { ContractorShell } from './contractor-shell';
import { AuthContextService } from '../../core/auth/auth-context.service';
import { TEST_CONTRACTOR_PM_USER, TEST_SUPERVISOR_USER } from '../../../testing/test-auth.fixtures';
import { UserRole } from '../../core/auth/auth.models';

describe('ContractorShell', () => {
  let component: ContractorShell;
  let fixture: ComponentFixture<ContractorShell>;
  let authContext: AuthContextService;

  beforeEach(async () => {
    sessionStorage.removeItem('buildzync_contractor_user');
    await TestBed.configureTestingModule({
      imports: [ContractorShell],
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        AuthContextService,
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(ContractorShell);
    component = fixture.componentInstance;
    authContext = TestBed.inject(AuthContextService);
    authContext.setUser(TEST_CONTRACTOR_PM_USER);
    fixture.detectChanges();
    await fixture.whenStable();
  });

  afterEach(() => {
    sessionStorage.removeItem('buildzync_contractor_user');
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  it('should render brand title', () => {
    const compiled = fixture.nativeElement as HTMLElement;
    expect(compiled.querySelector('.brand')?.textContent).toContain('BuildZync');
  });

  it('should render all 8 PM navigation links including Company Profile and Settings & Language', () => {
    const compiled = fixture.nativeElement as HTMLElement;
    const navLinks = compiled.querySelectorAll('.nav-item');
    expect(navLinks.length).toBe(8);
    const navText = compiled.querySelector('.bz-nav')?.textContent ?? '';
    expect(navText).toContain('Contractor Dashboard');
    expect(navText).toContain('Projects Portfolio');
    expect(navText).toContain('Tenders & Direct Req');
    expect(navText).toContain('Company AI Vault');
    expect(navText).toContain('Staff Management');
    expect(navText).toContain('Clients');
    expect(navText).toContain('Company Profile');
    expect(navText).toContain('Settings & Language');
  });

  it('should restrict sidebar navigation for SiteSupervisor and hide PM commercial links', () => {
    authContext.setUser(TEST_SUPERVISOR_USER);
    fixture.detectChanges();

    const compiled = fixture.nativeElement as HTMLElement;
    const navLinks = compiled.querySelectorAll('.nav-item');
    expect(navLinks.length).toBe(3);

    const navText = compiled.querySelector('.bz-nav')?.textContent ?? '';
    expect(navText).toContain('Supervisor Dashboard');
    expect(navText).toContain('Assigned Sites');
    expect(navText).not.toContain('Notifications');
    expect(navText).toContain('Settings & Language');
    expect(navText).not.toContain('Contractor Dashboard');
    expect(navText).not.toContain('Tenders & Direct Req');
    expect(navText).not.toContain('Company AI Vault');
    expect(navText).not.toContain('Staff Management');
    expect(navText).not.toContain('Clients');
    expect(navText).not.toContain('Company Profile');

    expect(component.portalTitle()).toContain('Site Operations & Execution Portal');
  });

  it('should render only notifications bell button in topbar without profile pill', () => {
    const compiled = fixture.nativeElement as HTMLElement;
    expect(compiled.querySelector('.bz-icon-notif-btn')).toBeTruthy();
    expect(compiled.querySelector('.bz-icon-profile-btn')).toBeNull();
    expect(compiled.querySelector('.bz-topbar-divider')).toBeNull();
  });

  it('should render Sign Out button in the sidebar footer when authenticated', () => {
    const compiled = fixture.nativeElement as HTMLElement;
    const signOutBtn = compiled.querySelector('.bz-sidebar-footer .bz-sidebar-signout-btn');
    expect(signOutBtn).toBeTruthy();
    expect(signOutBtn?.textContent).toContain('Sign Out');
  });

  it('should collapse desktop sidebar to icon-only mode when menu toggle button is clicked', () => {
    const compiled = fixture.nativeElement as HTMLElement;
    const toggleBtn = compiled.querySelector('.bz-mobile-menu-btn') as HTMLButtonElement | null;
    expect(toggleBtn).toBeTruthy();
    expect(component.sidebarCollapsed()).toBe(false);

    toggleBtn?.click();
    fixture.detectChanges();

    expect(component.sidebarCollapsed()).toBe(true);
    expect(compiled.querySelector('.bz-shell')?.classList.contains('is-collapsed')).toBe(true);
  });

  it('should render organisation name in topbar title', () => {
    const compiled = fixture.nativeElement as HTMLElement;
    expect(compiled.querySelector('.bz-topbar-title')?.textContent).toContain(
      'Lanka Crest Builders (Pvt) Ltd',
    );
  });

  it('should not render mock notifications or fallback PM identity when unauthenticated in prod mode', () => {
    sessionStorage.removeItem('buildzync_contractor_user');
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [ContractorShell],
      providers: [
        provideRouter([]),
        AuthContextService,
      ],
    });
    const prodFixture = TestBed.createComponent(ContractorShell);
    const prodComponent = prodFixture.componentInstance;
    prodFixture.detectChanges();

    const compiled = prodFixture.nativeElement as HTMLElement;
    expect(prodComponent.notifications().length).toBe(0);
    expect(prodComponent.navItems().length).toBe(0);
    expect(compiled.querySelector('.bz-sidebar-footer')).toBeNull();
    expect(compiled.textContent).not.toContain('PrimeBuild Construction Ltd');
    expect(compiled.querySelector('.bz-icon-profile-btn')).toBeNull();
  });
});

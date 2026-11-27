import { TEST_CONTRACTOR_PM_USER, TEST_SUPERVISOR_USER } from '../testing/test-auth.fixtures';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { Location } from '@angular/common';
import { routes } from './app.routes';
import { AuthContextService } from './core/auth/auth-context.service';
import { UserRole } from './core/auth/auth.models';

describe('App Routing Smoke Tests', () => {
  let router: Router;
  let location: Location;
  let authContext: AuthContextService;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      providers: [
        provideRouter(routes),        AuthContextService,
      ],
    }).compileComponents();

    router = TestBed.inject(Router);
    location = TestBed.inject(Location);
    authContext = TestBed.inject(AuthContextService);
    router.initialNavigation();
  });

  it('should render LandingPage on empty path ""', async () => {
    const canNavigate = await router.navigate(['']);
    expect(canNavigate).toBe(true);
    expect(location.path()).toBe('');
  });

  it('should navigate to "/contractor" for authenticated ContractorPM', async () => {
    authContext.setUser(TEST_CONTRACTOR_PM_USER);
    const canNavigate = await router.navigate(['/contractor']);
    expect(canNavigate).toBe(true);
    expect(location.path()).toBe('/contractor');
  });

  it('should redirect unauthenticated "/contractor" navigation to "/auth"', async () => {
    authContext.clearSession();
    await router.navigate(['/contractor']);
    expect(location.path()).toBe('/auth');
  });

  it('should redirect SiteSupervisor from PM commercial routes to "/contractor/projects"', async () => {
    authContext.setUser(TEST_SUPERVISOR_USER);
    await router.navigate(['/contractor/tenders']);
    expect(location.path()).toBe('/contractor/projects');

    await router.navigate(['/contractor/clients']);
    expect(location.path()).toBe('/contractor/projects');

    await router.navigate(['/contractor/ai-vault']);
    expect(location.path()).toBe('/contractor/projects');

    await router.navigate(['/contractor']);
    expect(location.path()).toBe('/contractor/projects');
  });

  it('should navigate to "/contractor/clients" and "/contractor/ai-vault" for ContractorPM', async () => {
    authContext.setUser(TEST_CONTRACTOR_PM_USER);
    const canNavClients = await router.navigate(['/contractor/clients']);
    expect(canNavClients).toBe(true);
    expect(location.path()).toBe('/contractor/clients');

    const canNavAiVault = await router.navigate(['/contractor/ai-vault']);
    expect(canNavAiVault).toBe(true);
    expect(location.path()).toBe('/contractor/ai-vault');
  });

  it('should allow SiteSupervisor on "/contractor/projects"', async () => {
    authContext.setUser(TEST_SUPERVISOR_USER);
    const canNavigate = await router.navigate(['/contractor/projects']);
    expect(canNavigate).toBe(true);
    expect(location.path()).toBe('/contractor/projects');
  });

  it('should navigate to "/auth" and load AuthShell', async () => {
    const canNavigate = await router.navigate(['/auth']);
    expect(canNavigate).toBe(true);
    expect(location.path()).toBe('/auth');
  });

  it('should navigate to "/contractor/verification" and "/contractor/profile" for ContractorPM', async () => {
    authContext.setUser(TEST_CONTRACTOR_PM_USER);
    const canNavVerif = await router.navigate(['/contractor/verification']);
    expect(canNavVerif).toBe(true);
    expect(location.path()).toBe('/contractor/verification');

    const canNavProfile = await router.navigate(['/contractor/profile']);
    expect(canNavProfile).toBe(true);
    expect(location.path()).toBe('/contractor/profile');
  });

  it('should navigate to "/contractor/notifications" for both ContractorPM and SiteSupervisor', async () => {
    authContext.setUser(TEST_CONTRACTOR_PM_USER);
    const canNavPm = await router.navigate(['/contractor/notifications']);
    expect(canNavPm).toBe(true);
    expect(location.path()).toBe('/contractor/notifications');

    await router.navigate(['']);
    authContext.setUser(TEST_SUPERVISOR_USER);
    const canNavSup = await router.navigate(['/contractor/notifications']);
    expect(canNavSup).toBe(true);
    expect(location.path()).toBe('/contractor/notifications');
  });

  it('should navigate to "/contractor/settings" for both ContractorPM and SiteSupervisor', async () => {
    authContext.setUser(TEST_CONTRACTOR_PM_USER);
    const canNavPm = await router.navigate(['/contractor/settings']);
    expect(canNavPm).toBe(true);
    expect(location.path()).toBe('/contractor/settings');

    await router.navigate(['']);
    authContext.setUser(TEST_SUPERVISOR_USER);
    const canNavSup = await router.navigate(['/contractor/settings']);
    expect(canNavSup).toBe(true);
    expect(location.path()).toBe('/contractor/settings');
  });

  it('should navigate to "/contractor/reports" for ContractorPM and redirect SiteSupervisor to "/contractor/projects"', async () => {
    authContext.setUser(TEST_CONTRACTOR_PM_USER);
    const canNavPm = await router.navigate(['/contractor/reports']);
    expect(canNavPm).toBe(true);
    expect(location.path()).toBe('/contractor/reports');

    await router.navigate(['']);
    authContext.setUser(TEST_SUPERVISOR_USER);
    await router.navigate(['/contractor/reports']);
    expect(location.path()).toBe('/contractor/projects');
  });

  it('should navigate to "/staff-invite/:token" and load staff onboarding route', async () => {
    const canNav = await router.navigate(['/staff-invite/inv_token_999']);
    expect(canNav).toBe(true);
    expect(location.path()).toBe('/staff-invite/inv_token_999');
  });

  it('should navigate to "/restricted/suspended", "/restricted/access-denied" and "/restricted/project/:id"', async () => {
    const canNavSusp = await router.navigate(['/restricted/suspended']);
    expect(canNavSusp).toBe(true);
    expect(location.path()).toBe('/restricted/suspended');

    const canNavDenied = await router.navigate(['/restricted/access-denied']);
    expect(canNavDenied).toBe(true);
    expect(location.path()).toBe('/restricted/access-denied');

    const canNavProj = await router.navigate(['/restricted/project/proj_unassigned_01']);
    expect(canNavProj).toBe(true);
    expect(location.path()).toBe('/restricted/project/proj_unassigned_01');
  });

  it('should redirect legacy "/engineer" and "/engineer/dashboard" routes to "/supervisor/dashboard"', async () => {
    authContext.setUser({ ...TEST_SUPERVISOR_USER, role: UserRole.SiteEngineer });
    await router.navigate(['/engineer']);
    expect(location.path()).toBe('/supervisor/dashboard');

    await router.navigate(['/engineer/dashboard']);
    expect(location.path()).toBe('/supervisor/dashboard');
  });

  it('should redirect unknown routes to root "" (LandingPage)', async () => {
    await router.navigate(['/some/unknown/deep/route']);
    expect(location.path()).toBe('');
  });
});

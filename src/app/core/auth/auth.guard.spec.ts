import { TestBed } from '@angular/core/testing';
import { ActivatedRouteSnapshot, Router, RouterStateSnapshot, UrlTree, provideRouter } from '@angular/router';
import { authGuard, roleGuard } from './auth.guard';
import { AuthContextService, IS_DEV_MODE } from './auth-context.service';
import { UserRole } from './auth.models';

describe('Auth and Role Guards', () => {
  let authContext: AuthContextService;
  let router: Router;
  const dummyRoute = {} as ActivatedRouteSnapshot;
  const dummyState = {} as RouterStateSnapshot;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideRouter([]), AuthContextService],
    });

    authContext = TestBed.inject(AuthContextService);
    router = TestBed.inject(Router);
  });

  it('authGuard should allow navigation when authenticated', () => {
    expect(authContext.isAuthenticated()).toBe(true);
    const result = TestBed.runInInjectionContext(() => authGuard(dummyRoute, dummyState));
    expect(result).toBe(true);
  });

  it('authGuard should redirect to /auth when unauthenticated', () => {
    authContext.clearSession();
    const result = TestBed.runInInjectionContext(() => authGuard(dummyRoute, dummyState));
    expect(result instanceof UrlTree).toBe(true);
    expect(router.serializeUrl(result as UrlTree)).toBe('/auth');
  });

  it('roleGuard should allow ContractorPM on PM-only routes', () => {
    authContext.switchRole(UserRole.ContractorPM);
    const guard = roleGuard([UserRole.ContractorPM]);
    const result = TestBed.runInInjectionContext(() => guard(dummyRoute, dummyState));
    expect(result).toBe(true);
  });

  it('roleGuard should redirect SiteSupervisor away from PM-only routes to /contractor/projects', () => {
    authContext.switchRole(UserRole.SiteSupervisor);
    const guard = roleGuard([UserRole.ContractorPM]);
    const result = TestBed.runInInjectionContext(() => guard(dummyRoute, dummyState));
    expect(result instanceof UrlTree).toBe(true);
    expect(router.serializeUrl(result as UrlTree)).toBe('/contractor/projects');
  });

  it('roleGuard should allow SiteSupervisor on shared active-projects routes', () => {
    authContext.switchRole(UserRole.SiteSupervisor);
    const guard = roleGuard([UserRole.ContractorPM, UserRole.SiteSupervisor, UserRole.SiteEngineer]);
    const result = TestBed.runInInjectionContext(() => guard(dummyRoute, dummyState));
    expect(result).toBe(true);
  });

  it('authGuard should block /contractor by default in production mode (IS_DEV_MODE=false)', () => {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: IS_DEV_MODE, useValue: false },
        AuthContextService,
      ],
    });
    const prodAuth = TestBed.inject(AuthContextService);
    const prodRouter = TestBed.inject(Router);

    expect(prodAuth.isAuthenticated()).toBe(false);
    const result = TestBed.runInInjectionContext(() => authGuard(dummyRoute, dummyState));
    expect(result instanceof UrlTree).toBe(true);
    expect(prodRouter.serializeUrl(result as UrlTree)).toBe('/auth');
  });
});

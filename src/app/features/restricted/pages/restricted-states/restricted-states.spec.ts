import { TEST_CONTRACTOR_PM_USER, TEST_SUPERVISOR_USER } from '../../../../../testing/test-auth.fixtures';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, provideRouter, Router } from '@angular/router';
import { RestrictedStatesComponent } from './restricted-states';
import { AuthContextService } from '../../../../core/auth/auth-context.service';
import { UserRole } from '../../../../core/auth/auth.models';

describe('RestrictedStatesComponent', () => {
  let component: RestrictedStatesComponent;
  let fixture: ComponentFixture<RestrictedStatesComponent>;
  let authContext: AuthContextService;
  let router: Router;

  const configureForUrl = async (urlSegments: string[], params: Record<string, string> = {}) => {
    await TestBed.configureTestingModule({
      imports: [RestrictedStatesComponent],
      providers: [
        provideRouter([]),        AuthContextService,
        {
          provide: ActivatedRoute,
          useValue: {
            snapshot: {
              url: urlSegments.map((s) => ({ path: s })),
              paramMap: {
                get: (key: string) => params[key] ?? null,
              },
            },
          },
        },
      ],
    }).compileComponents();

    authContext = TestBed.inject(AuthContextService);
    router = TestBed.inject(Router);
    fixture = TestBed.createComponent(RestrictedStatesComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  };

  afterEach(() => {
    TestBed.resetTestingModule();
  });

  it('should render Suspended Account state on /restricted/suspended', async () => {
    await configureForUrl(['restricted', 'suspended']);
    expect(component.variant()).toBe('suspended');

    const el = fixture.nativeElement as HTMLElement;
    expect(el.textContent).toContain('Account Suspended');
    expect(el.textContent).toContain('Account Access Restricted');
    expect(el.textContent).toContain('Governance Rationale:');
    expect(el.textContent).toContain('Go to Verification & Appeal');
  });

  it('should render Project Restriction state on /restricted/project/:projectId without leaking private info', async () => {
    await configureForUrl(['restricted', 'project', 'proj-kandy-999'], { projectId: 'proj-kandy-999' });
    expect(component.variant()).toBe('project');
    expect(component.projectId()).toBe('proj-kandy-999');

    const el = fixture.nativeElement as HTMLElement;
    expect(el.textContent).toContain('Project Workspace Access Restricted');
    expect(el.textContent).toContain('proj-kandy-999');
    expect(el.textContent).toContain('Return to Assigned Sites');
    // Ensure sensitive financial terms are not leaked
    expect(el.textContent).not.toContain('Profit Margin');
    expect(el.textContent).not.toContain('Contract Sum:');
  });

  it('should render Role Access Denied state on /restricted/access-denied', async () => {
    await configureForUrl(['restricted', 'access-denied']);
    expect(component.variant()).toBe('access-denied');

    const el = fixture.nativeElement as HTMLElement;
    expect(el.textContent).toContain('Permission Restricted');
    expect(el.textContent).toContain('Return to My Workspace');
  });

  it('should navigate to verification on goToVerification()', async () => {
    await configureForUrl(['restricted', 'suspended']);
    const navSpy = vi.spyOn(router, 'navigateByUrl');

    component.goToVerification();
    expect(navSpy).toHaveBeenCalledWith('/contractor/verification');
  });

  it('should navigate to appropriate homeRoute on returnToWorkspace()', async () => {
    await configureForUrl(['restricted', 'access-denied']);
    const navSpy = vi.spyOn(router, 'navigateByUrl');

    authContext.setUser(TEST_CONTRACTOR_PM_USER);
    component.returnToWorkspace();
    expect(navSpy).toHaveBeenCalledWith('/contractor/dashboard');

    authContext.setUser(TEST_SUPERVISOR_USER);
    component.returnToWorkspace();
    expect(navSpy).toHaveBeenCalledWith('/supervisor/dashboard');
  });

  it('should clear session and redirect to /auth on signOut()', async () => {
    await configureForUrl(['restricted', 'suspended']);
    const navSpy = vi.spyOn(router, 'navigateByUrl');
    const clearSpy = vi.spyOn(authContext, 'clearSession');

    component.signOut();
    expect(clearSpy).toHaveBeenCalled();
    expect(navSpy).toHaveBeenCalledWith('/auth');
  });
});

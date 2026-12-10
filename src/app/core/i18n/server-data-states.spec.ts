import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, provideRouter } from '@angular/router';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { AuthContextService } from '../auth/auth-context.service';
import { LandingPage } from '../../features/landing/landing-page';
import { ContractorDashboard } from '../../features/contractor-dashboard/contractor-dashboard';
import { ProjectsPortfolioComponent } from '../../features/active-projects/pages/projects-portfolio/projects-portfolio';
import { SupervisorProjectWorkspaceComponent } from '../../features/supervisor/pages/supervisor-project-workspace/supervisor-project-workspace';
import { ContractorProjectsService } from '../../shared/services/contractor-projects.service';
import { TEST_CONTRACTOR_PM_USER, TEST_SUPERVISOR_USER } from '../../../testing/test-auth.fixtures';

describe('Server Data States (Loading Skeletons, Error Retry & Empty Fallbacks)', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  afterEach(() => {
    localStorage.clear();
  });

  it('LandingPage renders 3 skeleton cards while loading, shows error + retry on failure, and recovers on retry', async () => {
    await TestBed.configureTestingModule({
      imports: [LandingPage],
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting(), AuthContextService],
    }).compileComponents();

    const httpTesting = TestBed.inject(HttpTestingController);
    const fixture = TestBed.createComponent(LandingPage);
    fixture.detectChanges();

    // Pending HTTP request -> shimmer skeleton cards visible
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelectorAll('.bz-skeleton-card').length).toBe(3);

    // Server fails -> error state feedback with Retry button
    const req1 = httpTesting.expectOne('/v1/public/contractors?featuredOnly=true');
    req1.flush({ message: 'Server unavailable' }, { status: 503, statusText: 'Service Unavailable' });
    fixture.detectChanges();

    expect(el.querySelector('.bz-state-box--error')).toBeTruthy();
    const retryBtn = el.querySelector('.bz-state-box--error button') as HTMLButtonElement;
    expect(retryBtn).toBeTruthy();

    // Click Retry -> loading skeleton returns then settles to clean Empty State on []
    retryBtn.click();
    fixture.detectChanges();
    expect(el.querySelectorAll('.bz-skeleton-card').length).toBe(3);

    const req2 = httpTesting.expectOne('/v1/public/contractors?featuredOnly=true');
    req2.flush({ items: [] });
    fixture.detectChanges();

    expect(el.querySelector('.bz-state-box--empty')).toBeTruthy();
    httpTesting.verify();
  });

  it('ContractorDashboard shows loading skeletons then error retry state when server request fails', async () => {
    await TestBed.configureTestingModule({
      imports: [ContractorDashboard],
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting(), AuthContextService],
    }).compileComponents();

    TestBed.inject(AuthContextService).setUser(TEST_CONTRACTOR_PM_USER);
    const httpTesting = TestBed.inject(HttpTestingController);
    const fixture = TestBed.createComponent(ContractorDashboard);
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelectorAll('.bz-skeleton-card').length).toBe(4);

    const req = httpTesting.expectOne('/v1/contractor/dashboard');
    req.flush({ error: 'Down' }, { status: 500, statusText: 'Server Error' });
    fixture.detectChanges();

    expect(el.querySelector('.bz-state-box--error')).toBeTruthy();
    httpTesting.verify();
  });

  it('ProjectsPortfolioComponent renders loading skeletons when projects fetch is pending and error retry on failure', async () => {
    await TestBed.configureTestingModule({
      imports: [ProjectsPortfolioComponent],
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting(), AuthContextService],
    }).compileComponents();

    TestBed.inject(AuthContextService).setUser(TEST_CONTRACTOR_PM_USER);
    const httpTesting = TestBed.inject(HttpTestingController);
    const fixture = TestBed.createComponent(ProjectsPortfolioComponent);
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelectorAll('.bz-skeleton-card').length).toBe(3);

    const req = httpTesting.expectOne('/v1/contractor/projects');
    req.flush({}, { status: 500, statusText: 'Server Error' });
    fixture.detectChanges();

    expect(el.querySelector('.bz-state-box--error')).toBeTruthy();
    httpTesting.verify();
  });

  it('SupervisorProjectWorkspace shows loading skeleton instead of premature 403 while project is loading', async () => {
    await TestBed.configureTestingModule({
      imports: [SupervisorProjectWorkspaceComponent],
      providers: [
        provideRouter([]),
        AuthContextService,
        {
          provide: ActivatedRoute,
          useValue: {
            snapshot: {
              paramMap: {
                get: (key: string) => (key === 'projectId' ? 'proj-active-001' : null),
              },
              queryParamMap: {
                get: () => null,
              },
            },
          },
        },
      ],
    }).compileComponents();

    TestBed.inject(AuthContextService).setUser(TEST_SUPERVISOR_USER);
    const projectsService = TestBed.inject(ContractorProjectsService);
    projectsService.isLoading.set(true);

    const fixture = TestBed.createComponent(SupervisorProjectWorkspaceComponent);
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('.bz-skeleton-card')).toBeTruthy();
    expect(el.querySelector('.bz-access-denied-card')).toBeNull();
  });
});

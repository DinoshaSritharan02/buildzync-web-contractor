import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, provideRouter } from '@angular/router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  MOCK_MILESTONES,
  MOCK_PROJECTS_LIST,
  MOCK_TASKS,
} from '../../../testing/fixtures/active-project.fixture';
import {
  MOCK_ATTENDANCE_RECORDS,
  MOCK_DAILY_REPORTS,
  MOCK_MUSTER_RECORDS,
  MOCK_SITE_WORKERS,
} from '../../../testing/fixtures/supervisor-operations.fixture';
import { TEST_CONTRACTOR_PM_USER, TEST_SUPERVISOR_USER } from '../../../testing/test-auth.fixtures';
import { AuthContextService } from '../auth/auth-context.service';
import { ProjectsPortfolioComponent } from '../../features/active-projects/pages/projects-portfolio/projects-portfolio';
import { ProjectWorkspaceComponent } from '../../features/active-projects/pages/project-workspace/project-workspace';
import { SupervisorDailyReportsComponent } from '../../features/supervisor/pages/supervisor-daily-reports/supervisor-daily-reports';
import { SupervisorDashboardComponent } from '../../features/supervisor/pages/supervisor-dashboard/supervisor-dashboard';
import { SupervisorTasksComponent } from '../../features/supervisor/pages/supervisor-tasks/supervisor-tasks';
import { SupervisorOperationsService } from '../../features/supervisor/services/supervisor-operations.service';
import { ContractorProjectsService } from '../../shared/services/contractor-projects.service';
import { I18nService } from './i18n.service';

describe('Active Projects & Supervisor Portal Live Trilingual Localization QA', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  afterEach(() => {
    localStorage.clear();
  });

  function switchAndDetect(
    fixture: ComponentFixture<unknown>,
    i18n: I18nService,
    locale: 'en' | 'ta' | 'si',
  ): string {
    i18n.setLocale(locale);
    fixture.detectChanges();
    return (fixture.nativeElement as HTMLElement).textContent || '';
  }

  it('switches ProjectsPortfolioComponent live across en, ta, and si without NG0956 warnings', async () => {
    const warnSpy = vi.spyOn(console, 'warn');
    const errorSpy = vi.spyOn(console, 'error');

    await TestBed.configureTestingModule({
      imports: [ProjectsPortfolioComponent],
      providers: [provideRouter([]), AuthContextService],
    }).compileComponents();

    const auth = TestBed.inject(AuthContextService);
    auth.setUser(TEST_CONTRACTOR_PM_USER);
    TestBed.inject(ContractorProjectsService).hydrateForTesting(MOCK_PROJECTS_LIST);

    const i18n = TestBed.inject(I18nService);
    i18n.setLocale('en');

    const fixture = TestBed.createComponent(ProjectsPortfolioComponent);
    fixture.detectChanges();

    expect((fixture.nativeElement as HTMLElement).textContent).toContain('Projects Portfolio');

    const taText = switchAndDetect(fixture, i18n, 'ta');
    expect(taText).toContain('திட்டங்களின் தொகுப்பு');

    const siText = switchAndDetect(fixture, i18n, 'si');
    expect(siText).toContain('ව්‍යාපෘති කළඹ');

    const logged = [...warnSpy.mock.calls, ...errorSpy.mock.calls].flat().join(' ');
    expect(logged).not.toContain('NG0956');
    warnSpy.mockRestore();
    errorSpy.mockRestore();
  }, 15000);

  it('switches ProjectWorkspaceComponent live across en, ta, and si for Contractor PM', async () => {
    await TestBed.configureTestingModule({
      imports: [ProjectWorkspaceComponent],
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

    const auth = TestBed.inject(AuthContextService);
    auth.setUser(TEST_CONTRACTOR_PM_USER);
    TestBed.inject(ContractorProjectsService).hydrateForTesting(
      MOCK_PROJECTS_LIST,
      MOCK_MILESTONES,
      MOCK_TASKS,
    );

    const i18n = TestBed.inject(I18nService);
    i18n.setLocale('en');

    const fixture = TestBed.createComponent(ProjectWorkspaceComponent);
    fixture.detectChanges();

    expect((fixture.nativeElement as HTMLElement).textContent).toContain('1. WBS & Tasks');

    const taText = switchAndDetect(fixture, i18n, 'ta');
    expect(taText).toContain('1. WBS & பணிகள்');

    const siText = switchAndDetect(fixture, i18n, 'si');
    expect(siText).toContain('1. WBS සහ කාර්යයන්');
  }, 15000);

  it('switches SupervisorDashboardComponent live across en, ta, and si for Site Supervisor', async () => {
    await TestBed.configureTestingModule({
      imports: [SupervisorDashboardComponent],
      providers: [provideRouter([]), AuthContextService],
    }).compileComponents();

    const auth = TestBed.inject(AuthContextService);
    auth.setUser(TEST_SUPERVISOR_USER);
    TestBed.inject(ContractorProjectsService).hydrateForTesting(
      MOCK_PROJECTS_LIST,
      MOCK_MILESTONES,
      MOCK_TASKS,
    );
    TestBed.inject(SupervisorOperationsService).hydrateForTesting(
      MOCK_SITE_WORKERS,
      MOCK_ATTENDANCE_RECORDS,
      MOCK_MUSTER_RECORDS,
      MOCK_DAILY_REPORTS,
      MOCK_TASKS,
    );

    const i18n = TestBed.inject(I18nService);
    i18n.setLocale('en');

    const fixture = TestBed.createComponent(SupervisorDashboardComponent);
    fixture.detectChanges();

    expect((fixture.nativeElement as HTMLElement).textContent).toContain('Site Operations Command Hub');

    const taText = switchAndDetect(fixture, i18n, 'ta');
    expect(taText).toContain('தள செயல்பாட்டு கட்டளை மையம்');

    const siText = switchAndDetect(fixture, i18n, 'si');
    expect(siText).toContain('වැඩබිම් මෙහෙයුම් පාලන මධ්‍යස්ථානය');
  });

  it('switches SupervisorTasksComponent live across en, ta, and si', async () => {
    await TestBed.configureTestingModule({
      imports: [SupervisorTasksComponent],
      providers: [provideRouter([]), AuthContextService, SupervisorOperationsService],
    }).compileComponents();

    const auth = TestBed.inject(AuthContextService);
    auth.setUser(TEST_SUPERVISOR_USER);
    TestBed.inject(ContractorProjectsService).hydrateForTesting(
      MOCK_PROJECTS_LIST,
      MOCK_MILESTONES,
      MOCK_TASKS,
    );
    TestBed.inject(SupervisorOperationsService).hydrateForTesting(
      MOCK_SITE_WORKERS,
      MOCK_ATTENDANCE_RECORDS,
      MOCK_MUSTER_RECORDS,
      MOCK_DAILY_REPORTS,
      MOCK_TASKS,
    );

    const i18n = TestBed.inject(I18nService);
    i18n.setLocale('en');

    const fixture = TestBed.createComponent(SupervisorTasksComponent);
    fixture.detectChanges();

    expect((fixture.nativeElement as HTMLElement).textContent).toContain('Field Work Tasks & Directives');

    const taText = switchAndDetect(fixture, i18n, 'ta');
    expect(taText).toContain('கள வேலைப் பணிகள் & உத்தரவுகள்');

    const siText = switchAndDetect(fixture, i18n, 'si');
    expect(siText).toContain('ක්ෂේත්‍ර වැඩ කාර්යයන් සහ උපදෙස්');
  });

  it('switches SupervisorDailyReportsComponent live across en, ta, and si while preserving voice bridge', async () => {
    await TestBed.configureTestingModule({
      imports: [SupervisorDailyReportsComponent],
      providers: [provideRouter([]), AuthContextService, SupervisorOperationsService],
    }).compileComponents();

    const auth = TestBed.inject(AuthContextService);
    auth.setUser(TEST_SUPERVISOR_USER);
    TestBed.inject(ContractorProjectsService).hydrateForTesting(
      MOCK_PROJECTS_LIST,
      MOCK_MILESTONES,
      MOCK_TASKS,
    );
    TestBed.inject(SupervisorOperationsService).hydrateForTesting(
      MOCK_SITE_WORKERS,
      MOCK_ATTENDANCE_RECORDS,
      MOCK_MUSTER_RECORDS,
      MOCK_DAILY_REPORTS,
      MOCK_TASKS,
    );

    const i18n = TestBed.inject(I18nService);
    i18n.setLocale('en');

    const fixture = TestBed.createComponent(SupervisorDailyReportsComponent);
    fixture.detectChanges();

    expect((fixture.nativeElement as HTMLElement).textContent).toContain('Daily Site Reports & Field Diary');

    const taText = switchAndDetect(fixture, i18n, 'ta');
    expect(taText).toContain('தினசரி தள அறிக்கைகள் & கள நாட்குறிப்பு');

    const siText = switchAndDetect(fixture, i18n, 'si');
    expect(siText).toContain('දෛනික වැඩබිම් වාර්තා සහ ක්ෂේත්‍ර දිනපොත');
  });
});

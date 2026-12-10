import { MOCK_ATTENDANCE_RECORDS, MOCK_DAILY_REPORTS, MOCK_MUSTER_RECORDS, MOCK_SITE_WORKERS } from '../../../../../testing/fixtures/supervisor-operations.fixture';
import { MOCK_MILESTONES, MOCK_PROJECTS_LIST, MOCK_TASKS } from '../../../../../testing/fixtures/active-project.fixture';
import { SupervisorOperationsService } from '../../services/supervisor-operations.service';
import { ContractorProjectsService } from '../../../../shared/services/contractor-projects.service';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { beforeEach, describe, expect, it } from 'vitest';
import { AuthContextService } from '../../../../core/auth/auth-context.service';
import { TEST_SUPERVISOR_USER } from '../../../../../testing/test-auth.fixtures';
import { SupervisorDashboardComponent } from './supervisor-dashboard';

describe('SupervisorDashboardComponent (CON-SCR-025)', () => {
  let component: SupervisorDashboardComponent;
  let fixture: ComponentFixture<SupervisorDashboardComponent>;
  let authService: AuthContextService;
  let router: Router;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [SupervisorDashboardComponent],
      providers: [provideRouter([]), AuthContextService],
    }).compileComponents();

    authService = TestBed.inject(AuthContextService);
    router = TestBed.inject(Router);
    authService.setUser(TEST_SUPERVISOR_USER);

    TestBed.inject(ContractorProjectsService).hydrateForTesting(MOCK_PROJECTS_LIST, MOCK_MILESTONES, MOCK_TASKS);
    TestBed.inject(SupervisorOperationsService).hydrateForTesting(MOCK_SITE_WORKERS, MOCK_ATTENDANCE_RECORDS, MOCK_MUSTER_RECORDS, MOCK_DAILY_REPORTS, MOCK_TASKS);
    fixture = TestBed.createComponent(SupervisorDashboardComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create the SupervisorDashboardComponent', () => {
    expect(component).toBeTruthy();
  });

  it('should verify that user is in Site Supervisor context', () => {
    expect(component.isSupervisor()).toBe(true);
    expect(component.currentUser()?.fullName).toBe('Sunil Silva (Site Supervisor)');
  });

  it('should display only explicitly assigned construction sites', () => {
    const sites = component.assignedSites();
    expect(sites.length).toBe(1);
    expect(sites[0].id).toBe('proj-active-001');
    expect(sites.every((s) => authService.hasProjectAccess(s.id))).toBe(true);
  });

  it('should compute priority field tasks for assigned sites', () => {
    const tasks = component.priorityTasks();
    expect(tasks.length).toBeGreaterThan(0);
    expect(tasks.every((t) => t.projectId === 'proj-active-001')).toBe(true);
  });

  it('should allow supervisor to acknowledge task instruction', () => {
    const task = component.tasks().find((t) => t.status === 'NotStarted') || component.tasks()[0];
    const taskId = task.id;

    component.acknowledgeTask(taskId);

    const updated = component.tasks().find((t) => t.id === taskId);
    expect(updated?.status).toBe('InProgress');
    expect(updated?.acknowledgedAt).toBeDefined();
  });

  it('should navigate to site workspace when openSite is called', () => {
    const navigateSpy = vi.spyOn(router, 'navigate');
    component.openSite('proj-active-001');
    expect(navigateSpy).toHaveBeenCalledWith(['/supervisor/sites', 'proj-active-001']);
  });

  it('should enforce zero commercial data in the DOM', () => {
    const compiled = fixture.nativeElement as HTMLElement;
    expect(compiled.textContent).toContain('ZERO COMMERCIAL DATA');
    expect(compiled.textContent).toContain('Rates & Pricing Redacted');
    // Ensure no currency values appear
    expect(compiled.textContent).not.toContain('45,000,000');
    expect(compiled.textContent).not.toContain('78,500,000');
  });

  it('should not render redundant footer links inside KPI cards', () => {
    const compiled = fixture.nativeElement as HTMLElement;
    expect(compiled.querySelectorAll('.kpi-grid .bz-kpi-card').length).toBe(4);
    expect(compiled.querySelectorAll('.kpi-grid .kpi-foot-link').length).toBe(0);
  });
});

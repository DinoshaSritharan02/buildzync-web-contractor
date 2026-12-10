import { MOCK_ATTENDANCE_RECORDS, MOCK_DAILY_REPORTS, MOCK_MUSTER_RECORDS, MOCK_SITE_WORKERS } from '../../../../../testing/fixtures/supervisor-operations.fixture';
import { MOCK_MILESTONES, MOCK_PROJECTS_LIST, MOCK_TASKS } from '../../../../../testing/fixtures/active-project.fixture';
import { ContractorProjectsService } from '../../../../shared/services/contractor-projects.service';
import { ComponentRef } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute } from '@angular/router';
import { beforeEach, describe, expect, it } from 'vitest';
import { AuthContextService } from '../../../../core/auth/auth-context.service';
import { TEST_SUPERVISOR_USER } from '../../../../../testing/test-auth.fixtures';
import { SupervisorOperationsService } from '../../services/supervisor-operations.service';
import { SupervisorAttendanceComponent } from './supervisor-attendance';

describe('SupervisorAttendanceComponent (CON-SCR-029)', () => {
  let component: SupervisorAttendanceComponent;
  let fixture: ComponentFixture<SupervisorAttendanceComponent>;
  let componentRef: ComponentRef<SupervisorAttendanceComponent>;
  let authService: AuthContextService;
  let opsService: SupervisorOperationsService;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [SupervisorAttendanceComponent],
      providers: [
        AuthContextService,
        SupervisorOperationsService,
        {
          provide: ActivatedRoute,
          useValue: {
            snapshot: {
              queryParamMap: {
                get: (key: string) => (key === 'site' ? 'proj-active-001' : null),
              },
            },
          },
        },
      ],
    }).compileComponents();

    authService = TestBed.inject(AuthContextService);
    opsService = TestBed.inject(SupervisorOperationsService);

    authService.setUser(TEST_SUPERVISOR_USER);

    TestBed.inject(ContractorProjectsService).hydrateForTesting(MOCK_PROJECTS_LIST, MOCK_MILESTONES, MOCK_TASKS);
    TestBed.inject(SupervisorOperationsService).hydrateForTesting(MOCK_SITE_WORKERS, MOCK_ATTENDANCE_RECORDS, MOCK_MUSTER_RECORDS, MOCK_DAILY_REPORTS, MOCK_TASKS);
    fixture = TestBed.createComponent(SupervisorAttendanceComponent);
    component = fixture.componentInstance;
    componentRef = fixture.componentRef;
    fixture.detectChanges();
  });

  it('should create the component and render page header when standalone', () => {
    expect(component).toBeTruthy();
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('.bz-page-title')?.textContent).toContain(
      'Workforce Roll Call & Morning Muster',
    );
    expect(el.querySelector('#site-picker')).toBeTruthy();
  });

  it('should hide page header and site picker when embedded with lockedProjectId', () => {
    componentRef.setInput('lockedProjectId', 'proj-active-001');
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('.bz-page-header')).toBeNull();
    expect(el.querySelector('#site-picker')).toBeNull();
  });

  it('should display active site crew workers', () => {
    const workers = component.workers();
    expect(workers.length).toBeGreaterThan(0);

    const el = fixture.nativeElement as HTMLElement;
    const workerCards = el.querySelectorAll('.bz-worker-card');
    expect(workerCards.length).toBe(workers.length);
  });

  it('should mark a worker Present with 8 hours', () => {
    const worker = component.workers()[0];
    component.mark(worker.id, 'Present');
    fixture.detectChanges();

    const record = component.recordFor(worker.id);
    expect(record).toBeDefined();
    expect(record?.status).toBe('Present');
    expect(record?.hoursWorked).toBe(8);
  });

  it('should require correction reason when modifying existing record status', () => {
    const worker = component.workers()[0];
    // First mark as Present
    component.mark(worker.id, 'Present');
    fixture.detectChanges();

    // Attempt to change to Absent without setting correction reason
    component.mark(worker.id, 'Absent');
    fixture.detectChanges();

    expect(component.actionError()).toContain('Audit note reason is required');

    // Now supply reason and change
    component.setCorrectionReason(worker.id, 'Sent home early by engineer due to fever');
    component.mark(worker.id, 'Absent');
    fixture.detectChanges();

    const updated = component.recordFor(worker.id);
    expect(updated?.status).toBe('Absent');
    expect(component.actionError()).toBeNull();
  });

  it('should mark all crew workers Present on "Mark All Present" action', () => {
    component.markAllPresent();
    fixture.detectChanges();

    const records = component.attendanceRecords();
    expect(records.length).toBe(component.workers().length);
    expect(records.every((r) => r.status === 'Present')).toBe(true);
    expect(component.actionMessage()).toContain('marked Present');
  });

  it('should handle morning muster photo upload and submission', () => {
    component.onMusterPhotoChange(['data:image/jpeg;base64,mockmuster']);
    expect(component.musterPhotoUrl()).toBe('data:image/jpeg;base64,mockmuster');

    component.submitMuster();
    fixture.detectChanges();

    expect(component.actionMessage()).toContain('successfully submitted');
    const muster = component.dayMuster();
    expect(muster?.status).toBe('PendingVerification');
  });

  it('should reject muster submission if no photo is attached', () => {
    component.musterPhotoUrl.set('');
    component.submitMuster();
    fixture.detectChanges();

    expect(component.actionError()).toContain('Please select or drag a morning crew muster photo');
  });

  it('should disable modifications when muster is VerifiedLocked by PM', () => {
    // Switch to a date that is VerifiedLocked in fixture (2026-03-24)
    component.onDateChange('2026-03-24');
    fixture.detectChanges();

    expect(component.isDayLocked()).toBe(true);

    const worker = component.workers()[0];
    component.mark(worker.id, 'Present');
    fixture.detectChanges();

    expect(component.actionError()).toContain('locked and verified by Contractor PM');
  });

  it('should open drawer and register a new worker without wage fields', () => {
    component.openWorkerDrawer();
    expect(component.isDrawerOpen()).toBe(true);

    component.newWorkerName.set('Ananda Perera');
    component.newWorkerTrade.set('Mason & Bricklayer');
    component.newWorkerPhone.set('+94 77 999 8888');

    component.saveWorker();

    const registered = component.workers().find((w) => w.fullName === 'Ananda Perera');
    expect(registered).toBeDefined();
    expect(registered?.trade).toBe('Mason & Bricklayer');

    // Ensure wage fields are strictly absent
    expect((registered as any).wageRate).toBeUndefined();
    expect((registered as any).dailyRate).toBeUndefined();
  });

  it('should validate required fields when saving worker', () => {
    component.openWorkerDrawer();
    component.newWorkerName.set('   ');
    component.saveWorker();

    expect(component.registrationError()).toBe('Worker full name is required.');
  });

  it('should populate #work-stage dropdown dynamically from loaded project milestones', () => {
    const projectsSvc = TestBed.inject(ContractorProjectsService);
    projectsSvc.hydrateForTesting(
      [],
      [
        {
          id: 'ms-dyn-1',
          projectId: component.effectiveProjId(),
          title: 'Foundation Piling & Pile Caps',
          orderIndex: 1,
          targetCompletionDate: '2026-06-01',
          percentComplete: 100,
          status: 'Completed',
          tasks: [],
        },
        {
          id: 'ms-dyn-2',
          projectId: component.effectiveProjId(),
          title: 'Upper Slab Shuttering',
          orderIndex: 2,
          targetCompletionDate: '2026-07-01',
          percentComplete: 40,
          status: 'InProgress',
          tasks: [],
        },
      ],
      [],
    );
    fixture.detectChanges();

    const options = Array.from(
      (fixture.nativeElement as HTMLElement).querySelectorAll('#work-stage option'),
    ).map((opt) => opt.textContent?.trim());

    expect(options).toContain('Foundation Piling & Pile Caps');
    expect(options).toContain('Upper Slab Shuttering');
  });

  it('should link attendance to selected WBS task and render task deployment summary on the right panel', () => {
    const task = component.allProjectTasks()[0];
    const worker = component.workers()[0];
    expect(task).toBeDefined();
    expect(worker).toBeDefined();

    component.selectedTaskId.set(task.id);
    component.mark(worker.id, 'Present');
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelectorAll('.bz-worker-card').length).toBe(component.workers().length);
    expect(el.querySelector('.bz-task-deploy-card')?.textContent).toContain(task.title);
    expect(el.querySelector('.bz-task-deploy-card')?.textContent).toContain(worker.fullName);
  });
});

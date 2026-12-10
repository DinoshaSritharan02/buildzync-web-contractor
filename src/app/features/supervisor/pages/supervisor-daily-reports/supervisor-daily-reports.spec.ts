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
import { SupervisorDailyReportsComponent } from './supervisor-daily-reports';

describe('SupervisorDailyReportsComponent (CON-SCR-030)', () => {
  let component: SupervisorDailyReportsComponent;
  let fixture: ComponentFixture<SupervisorDailyReportsComponent>;
  let componentRef: ComponentRef<SupervisorDailyReportsComponent>;
  let authService: AuthContextService;
  let opsService: SupervisorOperationsService;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [SupervisorDailyReportsComponent],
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
    fixture = TestBed.createComponent(SupervisorDailyReportsComponent);
    component = fixture.componentInstance;
    componentRef = fixture.componentRef;
    fixture.detectChanges();
  });

  it('should create the component and render page header when standalone', () => {
    expect(component).toBeTruthy();
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('.bz-page-title')?.textContent).toContain('Daily Site Reports');
    expect(el.querySelector('#report-site')).toBeTruthy();
  });

  it('should hide page header and site picker when embedded with lockedProjectId', () => {
    componentRef.setInput('lockedProjectId', 'proj-active-001');
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('.bz-page-header')).toBeNull();
    expect(el.querySelector('#report-site')).toBeNull();
  });

  it('should list submitted reports in the feed', () => {
    const reports = component.reports();
    expect(reports.length).toBeGreaterThan(0);

    const el = fixture.nativeElement as HTMLElement;
    const items = el.querySelectorAll('.bz-report-item');
    expect(items.length).toBe(reports.length);
  });

  it('should require work summary before submitting report', () => {
    component.workSummary.set('   ');
    component.submitReport();
    fixture.detectChanges();

    expect(component.errorMessage()).toContain('Work summary is required');
  });

  it('should submit daily report and reset form', () => {
    component.reportDate.set('2026-11-28');
    component.workSummary.set('Erected scaffolding for second floor slab and tied reinforcement.');
    component.quantitiesCompleted.set('140 sq.m scaffolding');
    component.weather.set('Clear');
    component.delayHours.set(0);

    component.submitReport();
    fixture.detectChanges();

    expect(component.successMessage()).toContain('submitted to Contractor PM successfully');
    expect(component.workSummary()).toBe('');
    expect(component.quantitiesCompleted()).toBe('');

    const created = component.reports().find((r) => r.reportDate === '2026-11-28');
    expect(created).toBeDefined();
    expect(created?.pmReviewStatus).toBe('Submitted');
  });

  it('should save and restore drafts', () => {
    component.reportDate.set('2026-11-29');
    component.workSummary.set('Draft progress notes for foundation inspection');
    component.quantitiesCompleted.set('3 footings cast');
    component.saveDraft();
    fixture.detectChanges();

    expect(component.draftSavedMessage()).toBe('Draft saved locally.');

    const retrievedDraft = opsService.getReportDraft('proj-active-001', '2026-11-29');
    expect(retrievedDraft?.workSummary).toBe('Draft progress notes for foundation inspection');
  });

  it('should switch voice languages and update placeholder', () => {
    component.voiceLang.set('தமிழ்');
    expect(component.voicePlaceholder()).toContain('தமிழ்');

    component.voiceLang.set('සිංහල');
    expect(component.voicePlaceholder()).toContain('සිංහල');

    component.voiceLang.set('EN');
    expect(component.voicePlaceholder()).toContain('daily progress update');
  });

  it('should capture voice recording simulation and convert to structured log', () => {
    component.voiceLang.set('தமிழ்');
    // Start recording
    component.toggleVoiceRecording();
    expect(component.isRecordingVoice()).toBe(true);

    // Stop recording
    component.toggleVoiceRecording();
    expect(component.isRecordingVoice()).toBe(false);
    expect(component.voiceSpokenText()).toBeTruthy();
    expect(component.workSummary()).toBeTruthy();
    expect(component.lastParsedVoice()).toBeTruthy();
  });

  it('should load returned report into form when clicking Edit / Resubmit', () => {
    const returnedReport = component.reports().find((r) => r.pmReviewStatus === 'Returned');
    expect(returnedReport).toBeDefined();

    if (returnedReport) {
      component.editReturnedReport(returnedReport);
      fixture.detectChanges();

      expect(component.workSummary()).toBe(returnedReport.workSummary);
      expect(component.quantitiesCompleted()).toBe(returnedReport.quantitiesCompleted);
      expect(component.weather()).toBe(returnedReport.weather);
      expect(component.successMessage()).toContain('Loaded returned report');
    }
  });

  it('should update photos and save draft on photo changes', () => {
    component.onPhotosChange(['data:image/jpeg;base64,photo1', 'data:image/jpeg;base64,photo2']);
    expect(component.photos().length).toBe(2);

    const draft = opsService.getReportDraft('proj-active-001', component.reportDate());
    expect(draft?.photos?.length).toBe(2);
  });
});

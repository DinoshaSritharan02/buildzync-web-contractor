import { MOCK_TASKS } from '../../../../../testing/fixtures/active-project.fixture';
import { MOCK_ATTENDANCE_RECORDS, MOCK_DAILY_REPORTS, MOCK_MUSTER_RECORDS, MOCK_SITE_WORKERS } from '../../../../../testing/fixtures/supervisor-operations.fixture';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';
import { AuthContextService } from '../../../../core/auth/auth-context.service';
import { TEST_CONTRACTOR_PM_USER, TEST_SUPERVISOR_USER } from '../../../../../testing/test-auth.fixtures';
import { SupervisorOperationsService } from '../../../supervisor/services/supervisor-operations.service';
import { SiteOpsWorkforceTabComponent } from './site-ops-workforce-tab';

describe('SiteOpsWorkforceTabComponent (CON-SCR-019 / M5-07)', () => {
  let component: SiteOpsWorkforceTabComponent;
  let fixture: ComponentFixture<SiteOpsWorkforceTabComponent>;
  let authService: AuthContextService;
  let opsService: SupervisorOperationsService;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [SiteOpsWorkforceTabComponent],
      providers: [AuthContextService, SupervisorOperationsService],
    }).compileComponents();

    authService = TestBed.inject(AuthContextService);
    opsService = TestBed.inject(SupervisorOperationsService);
    opsService.hydrateForTesting(MOCK_SITE_WORKERS, MOCK_ATTENDANCE_RECORDS, MOCK_MUSTER_RECORDS, MOCK_DAILY_REPORTS, MOCK_TASKS);
    authService.setUser(TEST_CONTRACTOR_PM_USER);

    fixture = TestBed.createComponent(SiteOpsWorkforceTabComponent);
    component = fixture.componentInstance;
    fixture.componentRef.setInput('projectId', 'proj-active-001');
    fixture.detectChanges();
  });

  it('should create the SiteOpsWorkforceTabComponent', () => {
    expect(component).toBeTruthy();
    expect(component.projectId()).toBe('proj-active-001');
  });

  describe('KPI Metrics and Default Data', () => {
    it('should load all daily reports and compute correct status counts', () => {
      const reports = component.allReports();
      expect(reports.length).toBeGreaterThan(0);

      const awaiting = component.awaitingReviewCount();
      const inReview = component.inReviewCount();
      const returned = component.returnedCount();
      const published = component.publishedCount();

      expect(awaiting + inReview + returned + published).toBeLessThanOrEqual(reports.length);
    });

    it('should compute attendance metrics for selected date', () => {
      expect(component.workers().length).toBeGreaterThan(0);
      expect(component.totalManHours()).toBeGreaterThanOrEqual(0);
      expect(component.presentWorkersCount()).toBeGreaterThanOrEqual(0);
      expect(component.halfDayCount()).toBeGreaterThanOrEqual(0);
      expect(component.absentCount()).toBeGreaterThanOrEqual(0);
    });

    it('should calculate estimated day wages only for PM', () => {
      expect(component.isPm()).toBe(true);
      const pmWages = component.estDayWagesLkr();
      expect(pmWages).toBeGreaterThan(0);

      // Switch to supervisor - commercial wages must be strictly zero (redacted)
      authService.setUser(TEST_SUPERVISOR_USER);
      expect(component.isPm()).toBe(false);
      expect(component.estDayWagesLkr()).toBe(0);
    });
  });

  describe('Report Status Filtering', () => {
    it('should filter reports based on selected status pill', () => {
      component.statusFilter.set('ALL');
      expect(component.filteredReports().length).toBe(component.allReports().length);

      component.statusFilter.set('Submitted');
      for (const r of component.filteredReports()) {
        expect(r.pmReviewStatus).toBe('Submitted');
      }

      component.statusFilter.set('InReview');
      for (const r of component.filteredReports()) {
        expect(r.pmReviewStatus).toBe('InReview');
      }

      component.statusFilter.set('Returned');
      for (const r of component.filteredReports()) {
        expect(r.pmReviewStatus).toBe('Returned');
      }

      component.statusFilter.set('Published');
      for (const r of component.filteredReports()) {
        expect(r.pmReviewStatus).toBe('Published');
      }
    });
  });

  describe('PM Review Workflow Actions', () => {
    it('should allow PM to start review on a submitted report', () => {
      const submittedReport = component.allReports().find((r) => r.pmReviewStatus === 'Submitted');
      expect(submittedReport).toBeDefined();

      if (submittedReport) {
        component.startReview(submittedReport);

        const updated = opsService.getDailyReports('proj-active-001').find((r) => r.id === submittedReport.id);
        expect(updated?.pmReviewStatus).toBe('InReview');
        expect(component.actionMessage()).toContain('is now In-Review');

        // Check history event logged
        const latestHistory = updated?.history?.[updated.history.length - 1];
        expect(latestHistory?.action).toBe('InReview');
        expect(latestHistory?.actorName).toContain('Kamal');
      }
    });

    it('should reject startReview if user is not PM', () => {
      authService.setUser(TEST_SUPERVISOR_USER);
      const submittedReport = component.allReports().find((r) => r.pmReviewStatus === 'Submitted');
      if (submittedReport) {
        component.startReview(submittedReport);
        expect(component.actionError()).toContain('Only an authorized Contractor PM');
      }
    });

    it('should open and close return modal', () => {
      const targetReport = component.allReports()[0];
      component.openReturnModal(targetReport);

      expect(component.returnModalOpen()).toBe(true);
      expect(component.activeReportForAction()?.id).toBe(targetReport.id);
      expect(component.returnReasonText()).toBe('');

      component.closeReturnModal();
      expect(component.returnModalOpen()).toBe(false);
      expect(component.activeReportForAction()).toBeNull();
    });

    it('should require mandatory return reason when returning report for correction', () => {
      const targetReport = component.allReports().find((r) => r.pmReviewStatus !== 'Published') || component.allReports()[0];
      component.openReturnModal(targetReport);

      // Attempt submit without reason
      component.returnReasonText.set('   ');
      component.submitReturnForCorrection();

      expect(component.returnReasonError()).toContain('Correction reason is mandatory');
      expect(component.returnModalOpen()).toBe(true);
    });

    it('should successfully return report for correction with valid reason', () => {
      const targetReport = component.allReports().find((r) => r.pmReviewStatus !== 'Published') || component.allReports()[0];
      component.openReturnModal(targetReport);

      component.returnReasonText.set('Casting quantity does not match delivery notes. Please verify cube count.');
      component.submitReturnForCorrection();

      expect(component.returnModalOpen()).toBe(false);
      expect(component.actionMessage()).toContain('returned to Site Supervisor for rework');

      const updated = opsService.getDailyReports('proj-active-001').find((r) => r.id === targetReport.id);
      expect(updated?.pmReviewStatus).toBe('Returned');
      expect(updated?.pmComment).toBe('Casting quantity does not match delivery notes. Please verify cube count.');

      const latestHistory = updated?.history?.[updated.history.length - 1];
      expect(latestHistory?.action).toBe('Returned');
      expect(latestHistory?.notes).toContain('Casting quantity');
    });

    it('should open and close publish modal', () => {
      const targetReport = component.allReports().find((r) => r.pmReviewStatus === 'InReview') || component.allReports()[0];
      component.openPublishModal(targetReport);

      expect(component.publishModalOpen()).toBe(true);
      expect(component.activeReportForAction()?.id).toBe(targetReport.id);

      component.closePublishModal();
      expect(component.publishModalOpen()).toBe(false);
      expect(component.activeReportForAction()).toBeNull();
    });

    it('should verify & lock daily report as internal site log without exposing Published to Owner text', () => {
      // Find or create an InReview report
      let targetReport = component.allReports().find((r) => r.pmReviewStatus === 'InReview');
      if (!targetReport) {
        const submitted = component.allReports().find((r) => r.pmReviewStatus === 'Submitted') || component.allReports()[0];
        opsService.reviewDailyReport('proj-active-001', submitted.id, 'Ruwan Jayasinghe (Contractor PM)', 'Starting review');
        targetReport = opsService.getDailyReports('proj-active-001').find((r) => r.id === submitted.id)!;
      }

      component.openPublishModal(targetReport);
      component.confirmPublishToOwner();
      fixture.detectChanges();

      expect(component.publishModalOpen()).toBe(false);
      expect(component.actionMessage()).toContain('verified & locked as internal site log');
      expect((fixture.nativeElement as HTMLElement).textContent).not.toContain('Published to Owner');

      const published = opsService.getDailyReports('proj-active-001').find((r) => r.id === targetReport!.id);
      expect(published?.pmReviewStatus).toBe('Published');
      expect(published?.publishedByName).toContain('Kamal');
      expect(published?.publishedAt).toBeDefined();

      const latestHistory = published?.history?.[published.history.length - 1];
      expect(latestHistory?.action).toBe('Published');
    });

    it('should prevent non-PM from publishing daily report', () => {
      const targetReport = component.allReports()[0];
      component.openPublishModal(targetReport);

      authService.setUser(TEST_SUPERVISOR_USER);
      component.confirmPublishToOwner();

      expect(component.actionError()).toContain('Only an authorized Contractor PM');
    });
  });

  describe('Version History and Accordion', () => {
    it('should toggle history expansion for reports', () => {
      const reportId = 'dr-001';
      expect(component.isHistoryExpanded(reportId)).toBe(false);

      component.toggleHistory(reportId);
      expect(component.isHistoryExpanded(reportId)).toBe(true);

      component.toggleHistory(reportId);
      expect(component.isHistoryExpanded(reportId)).toBe(false);
    });
  });

  describe('Photo Lightbox Modal', () => {
    it('should open and close the photo lightbox with caption', () => {
      const testUrl = 'https://images.unsplash.com/photo-1541888946425-d0fbb18086f6?auto=format&fit=crop&w=1200&q=80';
      const testCaption = 'Rebar placement inspection';

      component.openLightbox(testUrl, testCaption);
      expect(component.lightboxImg()).toBe(testUrl);
      expect(component.lightboxCaption()).toBe(testCaption);

      component.closeLightbox();
      expect(component.lightboxImg()).toBeNull();
      expect(component.lightboxCaption()).toBe('');
    });
  });

  describe('Morning Muster Verification', () => {
    it('should verify and lock morning muster', () => {
      component.verifyMuster(true);
      expect(component.actionMessage()).toContain('Morning muster verified & locked');

      const muster = opsService.getMuster('proj-active-001', component.selectedDate());
      if (muster) {
        expect(muster.status).toBe('VerifiedLocked');
        expect(muster.isPurged).toBe(true);
      }
    });

    it('should require reason when flagging discrepancy on morning muster', () => {
      component.flagReasonText.set('');
      component.verifyMuster(false);
      expect(component.actionError()).toContain('Please provide a reason');
    });

    it('should flag discrepancy when reason is provided', () => {
      component.flagReasonText.set('Headcount on photo shows 12 workers, but attendance submitted for 15.');
      component.verifyMuster(false);
      expect(component.actionMessage()).toContain('Discrepancy flagged');

      const muster = opsService.getMuster('proj-active-001', component.selectedDate());
      if (muster) {
        expect(muster.status).toBe('FlaggedDiscrepancy');
        expect(muster.pmNotes).toContain('Headcount on photo');
      }
    });
  });

  describe('Workforce Attendance & Registration', () => {
    it('should mark attendance status for a worker', () => {
      const worker = component.workers()[0];
      expect(worker).toBeDefined();

      component.markAttendance(worker.id, 'Present');
      const rec = component.recordFor(worker.id);
      expect(rec?.status).toBe('Present');

      component.markAttendance(worker.id, 'HalfDay');
      const recHalf = component.recordFor(worker.id);
      expect(recHalf?.status).toBe('HalfDay');
    });

    it('should mark all remaining crew present', () => {
      component.markAllRemainingPresent();
      expect(component.actionMessage()).toContain('Marked all');

      const records = component.attendanceRecords();
      expect(records.length).toBe(component.workers().length);
      for (const r of records) {
        expect(r.status).toBe('Present');
      }
    });

    it('should register a new labourer to the roster', () => {
      const initialCount = component.workers().length;
      component.newWorkerName.set('Kamal Dissanayake');
      component.newWorkerTrade.set('Carpenter');
      component.newWorkerPhone.set('+94 77 112 3344');

      component.addLabourer();

      expect(component.workers().length).toBe(initialCount + 1);
      expect(component.actionMessage()).toContain('Kamal Dissanayake');
      expect(component.showAddWorkerDrawer()).toBe(false);
    });

    it('should not register labourer if name is blank', () => {
      const initialCount = component.workers().length;
      component.newWorkerName.set('   ');
      component.addLabourer();
      expect(component.workers().length).toBe(initialCount);
    });

    it('should persist custom dailyRateLkr when Contractor PM registers a labourer, and omit it for non-PM roles', () => {
      component.newWorkerName.set('PM Rated Mason');
      component.newWorkerTrade.set('Mason & Bricklayer');
      component.newWorkerRate.set(6200);
      component.addLabourer();

      const pmCreated = component.workers().find((w) => w.fullName === 'PM Rated Mason');
      expect(pmCreated?.dailyRateLkr).toBe(6200);

      authService.setUser(TEST_SUPERVISOR_USER);
      component.newWorkerName.set('Supervisor Unrated Helper');
      component.newWorkerRate.set(6200);
      component.addLabourer();

      const supCreated = component.workers().find((w) => w.fullName === 'Supervisor Unrated Helper');
      expect(supCreated?.dailyRateLkr).toBeUndefined();
    });

    it('should navigate dates cleanly with changeDate and setToday', () => {
      component.selectedDate.set('2026-04-10');
      component.changeDate(-1);
      expect(component.selectedDate()).toBe('2026-04-09');

      component.changeDate(2);
      expect(component.selectedDate()).toBe('2026-04-11');

      component.setToday();
      expect(component.selectedDate()).toBe(component.todayIso);
    });

    it('should lock attendance mutations when day muster is VerifiedLocked and record audit notes when unlocked', () => {
      const worker = component.workers()[0];
      component.setCorrectionReason(worker.id, 'Late afternoon overtime half shift');
      component.markAttendance(worker.id, 'HalfDay');
      expect(component.recordFor(worker.id)?.auditNote).toBe('Late afternoon overtime half shift');
      expect(component.workerEarnedWageLkr(worker)).toBe(Math.round((worker.dailyRateLkr || 4800) / 2));

      opsService.submitMusterPhoto('proj-active-001', component.selectedDate(), 'data:image/jpeg;base64,abc', 'm.jpg');
      component.verifyMuster(true);
      expect(component.isDayLocked()).toBe(true);

      component.markAttendance(worker.id, 'Absent');
      expect(component.recordFor(worker.id)?.status).toBe('HalfDay');
      expect(component.actionError()).toContain('locked');
    });

    it('should group attendance by WBS task on selected date and hide task wage subtotals from supervisors', () => {
      const task = component.projectTasks()[0];
      const worker = component.workers()[0];
      expect(task).toBeDefined();
      expect(worker).toBeDefined();

      component.selectedTaskId.set(task.id);
      component.markAttendance(worker.id, 'Present');
      fixture.detectChanges();

      const rec = component.recordFor(worker.id);
      expect(rec?.taskId).toBe(task.id);
      expect(rec?.taskTitle).toBe(task.title);

      const group = component.attendanceTaskGroups().find((g) => g.taskId === task.id);
      expect(group).toBeDefined();
      expect(group?.presentCount).toBeGreaterThanOrEqual(1);
      expect(group?.totalWageLkr).toBeGreaterThan(0);

      authService.setUser(TEST_SUPERVISOR_USER);
      fixture.detectChanges();
      const supGroup = component.attendanceTaskGroups().find((g) => g.taskId === task.id);
      expect(supGroup?.totalWageLkr).toBe(0);
    });

    it('should render upgraded KPI badges, attribution toolbar, and semantic segmented controls', () => {
      const el = fixture.nativeElement as HTMLElement;
      expect(el.querySelectorAll('.bz-kpi-card .bz-kpi-icon-badge').length).toBe(6);
      expect(el.querySelector('.bz-attribution-toolbar')).toBeTruthy();
      expect(el.querySelectorAll('.bz-panel-icon').length).toBe(2);
    });
  });
});

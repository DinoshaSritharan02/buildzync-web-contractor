import { MOCK_TASKS } from '../../../../testing/fixtures/active-project.fixture';
import { MOCK_ATTENDANCE_RECORDS, MOCK_DAILY_REPORTS, MOCK_MUSTER_RECORDS, MOCK_SITE_WORKERS } from '../../../../testing/fixtures/supervisor-operations.fixture';
import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';
import { UserRole } from '../../../core/auth/auth.models';
import { SupervisorOperationsService } from './supervisor-operations.service';

describe('SupervisorOperationsService', () => {
  let service: SupervisorOperationsService;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [SupervisorOperationsService],
    });
    service = TestBed.inject(SupervisorOperationsService);
    service.hydrateForTesting(MOCK_SITE_WORKERS, MOCK_ATTENDANCE_RECORDS, MOCK_MUSTER_RECORDS, MOCK_DAILY_REPORTS, MOCK_TASKS);
  });

  it('should be created and load initial mock data', () => {
    expect(service).toBeTruthy();
    expect(service.workers().length).toBeGreaterThan(0);
    expect(service.attendance().length).toBeGreaterThan(0);
    expect(service.musterRecords().length).toBeGreaterThan(0);
    expect(service.dailyReports().length).toBeGreaterThan(0);
  });

  describe('Worker Directory', () => {
    it('should filter workers by projectId', () => {
      const workers = service.getWorkers('proj-active-001');
      expect(workers.length).toBeGreaterThan(0);
      expect(workers.every((w) => w.projectId === 'proj-active-001')).toBe(true);
    });

    it('should register a new non-login worker without wage exposure', () => {
      const newWorker = service.registerWorker('proj-001', {
        fullName: 'Nimal Perera',
        trade: 'Mason',
        phone: '0771234567',
      });

      expect(newWorker.id).toBeTruthy();
      expect(newWorker.fullName).toBe('Nimal Perera');
      expect(newWorker.trade).toBe('Mason');
      expect(newWorker.projectId).toBe('proj-001');

      // Verify absence of any wage or credential fields
      expect((newWorker as any).wageRate).toBeUndefined();
      expect((newWorker as any).hourlyRate).toBeUndefined();
      expect((newWorker as any).password).toBeUndefined();

      const list = service.getWorkers('proj-001');
      expect(list.some((w) => w.id === newWorker.id)).toBe(true);
    });

    it('should throw error when registering worker with empty full name', () => {
      expect(() => {
        service.registerWorker('proj-001', { fullName: '   ', trade: 'Carpenter' });
      }).toThrowError('Worker full name is required.');
    });

    it('should throw error when registering worker with empty trade', () => {
      expect(() => {
        service.registerWorker('proj-001', { fullName: 'Sunil Silva', trade: '' });
      }).toThrowError('Worker trade/skill is required.');
    });
  });

  describe('Attendance Management', () => {
    it('should record new worker attendance with correct hours', () => {
      const record = service.markAttendance(
        'proj-test',
        '2026-11-21',
        'w-test-1',
        'Kamal Gunaratne',
        'Electrician',
        'Present',
        'Dev4 Supervisor',
      );

      expect(record.status).toBe('Present');
      expect(record.hoursWorked).toBe(8);
      expect(record.projectId).toBe('proj-test');
      expect(record.recordedByName).toBe('Dev4 Supervisor');
    });

    it('should calculate 4 hours for HalfDay and 0 hours for Absent', () => {
      const halfDay = service.markAttendance(
        'proj-test',
        '2026-11-21',
        'w-test-2',
        'Rohan Fernando',
        'Plumber',
        'HalfDay',
        'Dev4 Supervisor',
      );
      expect(halfDay.hoursWorked).toBe(4);

      const absent = service.markAttendance(
        'proj-test',
        '2026-11-21',
        'w-test-3',
        'Anura Kumara',
        'Helper',
        'Absent',
        'Dev4 Supervisor',
      );
      expect(absent.hoursWorked).toBe(0);
    });

    it('should require audit note when modifying existing attendance status', () => {
      // First record
      service.markAttendance(
        'proj-corr',
        '2026-11-21',
        'w-corr-1',
        'Test Worker',
        'Mason',
        'Present',
        'Supervisor A',
      );

      // Attempt status change without audit note
      expect(() => {
        service.markAttendance(
          'proj-corr',
          '2026-11-21',
          'w-corr-1',
          'Test Worker',
          'Mason',
          'HalfDay',
          'Supervisor A',
          '',
        );
      }).toThrowError('Audit note is required for attendance corrections.');

      // Valid correction with audit note
      const corrected = service.markAttendance(
        'proj-corr',
        '2026-11-21',
        'w-corr-1',
        'Test Worker',
        'Mason',
        'HalfDay',
        'Supervisor A',
        'Left site at 12:30 PM due to illness approved by Site Engineer',
      );

      expect(corrected.status).toBe('HalfDay');
      expect(corrected.hoursWorked).toBe(4);
      expect(corrected.auditNote).toContain('illness');
    });

    it('should mark all project workers as Present', () => {
      service.markAllPresent('proj-active-001', '2026-11-22', 'Dev4 Supervisor');
      const records = service.getAttendance('proj-active-001', '2026-11-22');
      const workers = service.getWorkers('proj-active-001');

      expect(records.length).toBe(workers.length);
      expect(records.every((r) => r.status === 'Present' && r.hoursWorked === 8)).toBe(true);
    });
  });

  describe('Morning Muster Workflow', () => {
    it('should submit muster photo and set status to PendingVerification', () => {
      const muster = service.submitMusterPhoto(
        'proj-001',
        '2026-11-23',
        'data:image/jpeg;base64,musterphoto',
        'muster_morning.jpg',
        'Morning toolbox talk completed at 07:45 AM',
      );

      expect(muster.status).toBe('PendingVerification');
      expect(muster.photoUrl).toBe('data:image/jpeg;base64,musterphoto');
      expect(muster.photoFileName).toBe('muster_morning.jpg');
    });

    it('should reject muster submission if already VerifiedLocked by PM', () => {
      // Find or create a VerifiedLocked record
      const locked = service.musterRecords().find((m) => m.status === 'VerifiedLocked');
      expect(locked).toBeDefined();

      if (locked) {
        expect(() => {
          service.submitMusterPhoto(
            locked.projectId,
            locked.date,
            'data:image/jpeg;base64,newphoto',
          );
        }).toThrowError('Morning muster is already verified and locked by Contractor PM.');
      }
    });
  });

  describe('Daily Site Reports', () => {
    it('should return reports sorted by date descending', () => {
      const reports = service.getDailyReports('proj-active-001');
      expect(reports.length).toBeGreaterThan(0);
      for (let i = 0; i < reports.length - 1; i++) {
        expect(reports[i].reportDate >= reports[i + 1].reportDate).toBe(true);
      }
    });

    it('should save and retrieve report drafts', () => {
      service.saveReportDraft('proj-active-001', '2026-11-25', {
        workSummary: 'In progress draft summary',
        weather: 'Clear',
      });

      const draft = service.getReportDraft('proj-active-001', '2026-11-25');
      expect(draft).toBeTruthy();
      expect(draft?.workSummary).toBe('In progress draft summary');
    });

    it('should reject submission if workSummary is blank', () => {
      expect(() => {
        service.submitDailyReport('proj-active-001', {
          projectId: 'proj-active-001',
          reportDate: '2026-11-26',
          weather: 'Clear',
          delayHours: 0,
          headcount: 5,
          workSummary: '   ',
          quantitiesCompleted: '',
          photos: [],
          submittedByName: 'Dev4',
        });
      }).toThrowError('Work summary is required before submitting daily report.');
    });

    it('should create new submitted report with version 1 and clear draft', () => {
      service.saveReportDraft('proj-active-001', '2026-11-26', { workSummary: 'Draft' });

      const report = service.submitDailyReport('proj-active-001', {
        projectId: 'proj-active-001',
        reportDate: '2026-11-26',
        weather: 'Clear',
        delayHours: 0,
        headcount: 14,
        workSummary: 'Completed formwork inspection and second floor rebar tie.',
        quantitiesCompleted: 'Rebar tied: 2.4 tonnes; Formwork: 120 m2',
        photos: ['data:image/jpeg;base64,photo1'],
        submittedByName: 'Dev4 Supervisor',
      });

      expect(report.id).toBeTruthy();
      expect(report.version).toBe(1);
      expect(report.pmReviewStatus).toBe('Submitted');

      // Check draft was cleared
      expect(service.getReportDraft('proj-active-001', '2026-11-26')).toBeNull();
    });

    it('should allow PM to move a submitted report to InReview and record history', () => {
      const report = service.dailyReports().find((r) => r.pmReviewStatus === 'Submitted');
      expect(report).toBeDefined();

      if (report) {
        const reviewed = service.reviewDailyReport(
          report.projectId,
          report.id,
          'Ruwan Jayasinghe (PM)',
          'Reviewing site progress against delivery tickets',
        );

        expect(reviewed.pmReviewStatus).toBe('InReview');
        expect(reviewed.reviewedByName).toBe('Ruwan Jayasinghe (PM)');
        expect(reviewed.history?.some((h) => h.action === 'InReview')).toBe(true);
      }
    });

    it('should allow PM to return a report with mandatory correction reason', () => {
      const report = service.dailyReports().find((r) => r.pmReviewStatus === 'Submitted');
      expect(report).toBeDefined();

      if (report) {
        expect(() => {
          service.returnDailyReport(report.projectId, report.id, 'PM Reviewer', '   ');
        }).toThrowError('Return reason is mandatory when returning report for correction.');

        const returned = service.returnDailyReport(
          report.projectId,
          report.id,
          'Ruwan Jayasinghe (PM)',
          'Photo quality blurry, please re-take beam junction photo.',
        );

        expect(returned.pmReviewStatus).toBe('Returned');
        expect(returned.pmComment).toContain('Photo quality blurry');
        expect(returned.history?.some((h) => h.action === 'Returned')).toBe(true);
      }
    });

    it('should allow PM to publish an eligible report and reject publishing returned reports', () => {
      // Find or create an InReview report
      const inReview = service.dailyReports().find((r) => r.pmReviewStatus === 'InReview');
      expect(inReview).toBeDefined();

      if (inReview) {
        const published = service.publishDailyReport(
          inReview.projectId,
          inReview.id,
          'Ruwan Jayasinghe (PM)',
        );

        expect(published.pmReviewStatus).toBe('Published');
        expect(published.publishedByName).toBe('Ruwan Jayasinghe (PM)');
        expect(published.publishedAt).toBeTruthy();
        expect(published.history?.some((h) => h.action === 'Published')).toBe(true);

        // Cannot publish already published report
        expect(() => {
          service.publishDailyReport(published.projectId, published.id, 'Ruwan Jayasinghe (PM)');
        }).toThrowError('Report has already been published to the Project Owner.');
      }

      // Cannot publish a returned report
      const returned = service.dailyReports().find((r) => r.pmReviewStatus === 'Returned');
      if (returned) {
        expect(() => {
          service.publishDailyReport(returned.projectId, returned.id, 'PM Reviewer');
        }).toThrowError('Cannot publish a returned report.');
      }
    });

    it('should verify muster roll and set photo purged or flag discrepancy', () => {
      const today = new Date().toISOString().split('T')[0];
      const verified = service.verifyOrFlagMuster(
        'proj-active-001',
        today,
        true,
        'Ruwan Jayasinghe (PM)',
      );

      expect(verified.status).toBe('VerifiedLocked');
      expect(verified.isPurged).toBe(true);
      expect(verified.verifiedByPmName).toBe('Ruwan Jayasinghe (PM)');
    });
  });

  describe('Task Operations & Evidence Lifecycle (M5-08)', () => {
    it('should acknowledge task instruction and transition to InProgress', () => {
      const targetTask = service.tasks().find((t) => t.status === 'NotStarted') || service.tasks()[0];
      const updated = service.acknowledgeTask(targetTask.id, 'Sunil Silva (Site Supervisor)');

      expect(updated.status).toBe('InProgress');
      expect(updated.acknowledgedAt).toBeTruthy();
    });

    it('should flag and resolve task blockers', () => {
      const task = service.tasks().find((t) => t.status === 'InProgress')!;
      expect(() => {
        service.flagBlocker(task.id, 'Material Delay', '   ');
      }).toThrowError('Blocker description / impediment reason is mandatory.');

      const blocked = service.flagBlocker(task.id, 'Material Delay', 'Cement delivery delayed by 4 hours.');
      expect(blocked.status).toBe('Blocked');
      expect(blocked.blockerCategory).toBe('Material Delay');
      expect(blocked.blockerReason).toBe('Cement delivery delayed by 4 hours.');

      const resolved = service.resolveBlocker(task.id);
      expect(resolved.status).toBe('InProgress');
      expect(resolved.blockerCategory).toBeUndefined();
      expect(resolved.blockerReason).toBeUndefined();
    });

    it('should reject task completion when 0 photos are provided', () => {
      const task = service.tasks().find((t) => t.status === 'InProgress')!;
      expect(() => {
        service.submitTaskCompletion(task.id, {
          photos: [],
          notes: 'Finished rebar tying',
          supervisorName: 'Sunil Silva',
        });
      }).toThrowError('At least 1 verification photo is required to complete task.');
    });

    it('should reject task completion when more than 4 photos are provided', () => {
      const task = service.tasks().find((t) => t.status === 'InProgress')!;
      expect(() => {
        service.submitTaskCompletion(task.id, {
          photos: ['p1.jpg', 'p2.jpg', 'p3.jpg', 'p4.jpg', 'p5.jpg'],
          notes: 'Too many photos',
          supervisorName: 'Sunil Silva',
        });
      }).toThrowError('Cannot upload more than 4 verification photos.');
    });

    it('should reject task completion when user is SiteEngineer (feature-gated)', () => {
      const task = service.tasks().find((t) => t.status === 'InProgress')!;
      expect(() => {
        service.submitTaskCompletion(task.id, {
          photos: ['valid_photo.jpg'],
          notes: 'Attempting completion as Site Engineer',
          supervisorName: 'Dinesh Bandara',
          userRole: UserRole.SiteEngineer,
        });
      }).toThrowError('Task evidence submission is restricted to Site Supervisors. Site Engineer write access is feature-gated.');
    });

    it('should successfully submit task completion with photos and set Awaiting PM Review', () => {
      const task = service.tasks().find((t) => t.status === 'InProgress')!;
      const completed = service.submitTaskCompletion(task.id, {
        photos: ['photo1.webp', 'photo2.webp'],
        notes: 'Rebar placement inspected and verified according to structural drawing STR-02.',
        supervisorName: 'Sunil Silva (Site Supervisor)',
        userRole: UserRole.SiteSupervisor,
      });

      expect(completed.status).toBe('ReportedComplete');
      expect(completed.reportedPercentage).toBe(100);
      expect(completed.publishedToOwner).toBe(false); // PM published != Reported Complete
      expect(completed.pmReviewStatus).toBe('AwaitingReview');
      expect(completed.evidencePhotos?.length).toBe(2);
      expect(completed.completedByName).toBe('Sunil Silva (Site Supervisor)');
      expect(completed.completedAt).toBeTruthy();

      const latestHistory = completed.evidenceHistory?.[completed.evidenceHistory.length - 1];
      expect(latestHistory?.action).toBe('Submitted');
      expect(latestHistory?.photoUrls.length).toBe(2);
    });

    it('should handle returned task and record resubmission revision', () => {
      const task = service.tasks().find((t) => t.id === 'task-005')!;
      expect(task.pmReviewStatus).toBe('Returned');
      expect(task.pmReturnReason).toBeTruthy();

      // Supervisor resubmits corrected evidence
      const resubmitted = service.submitTaskCompletion(task.id, {
        photos: ['photo_corner_closeup.webp', 'photo_overlap_150mm.webp'],
        notes: 'Attached 150mm overlap close-up photo as requested by PM.',
        supervisorName: 'Sunil Silva (Site Supervisor)',
        userRole: UserRole.SiteSupervisor,
      });

      expect(resubmitted.status).toBe('ReportedComplete');
      expect(resubmitted.pmReviewStatus).toBe('AwaitingReview');
      expect(resubmitted.pmReturnReason).toBeUndefined(); // Cleared on resubmit
      expect(resubmitted.version).toBe(2);

      const latestHistory = resubmitted.evidenceHistory?.[resubmitted.evidenceHistory.length - 1];
      expect(latestHistory?.action).toBe('Resubmitted');
      expect(latestHistory?.version).toBe(2);
    });

    it('should allow PM to return task for correction with mandatory reason', () => {
      const task = service.tasks().find((t) => t.status === 'ReportedComplete')!;
      expect(() => {
        service.returnTaskForCorrection(task.id, 'PM Reviewer', '   ');
      }).toThrowError('Return for correction reason is mandatory.');

      const returned = service.returnTaskForCorrection(
        task.id,
        'Eng. Dilshan Wijesinghe (PM)',
        'Shuttering joint needs extra bracing before pouring.',
      );

      expect(returned.status).toBe('InProgress');
      expect(returned.pmReviewStatus).toBe('Returned');
      expect(returned.pmReturnReason).toBe('Shuttering joint needs extra bracing before pouring.');
      expect(returned.pmReturnedAt).toBeTruthy();

      const latestHistory = returned.evidenceHistory?.[returned.evidenceHistory.length - 1];
      expect(latestHistory?.action).toBe('Returned');
      expect(latestHistory?.notes).toContain('Shuttering joint');
    });

    it('should allow PM to publish task to Owner and enforce publication invariants', () => {
      const task = service.tasks().find((t) => t.status === 'ReportedComplete')!;
      const published = service.publishTaskToOwner(task.id, 'Eng. Dilshan Wijesinghe (PM)');

      expect(published.status).toBe('Published');
      expect(published.publishedToOwner).toBe(true);
      expect(published.publishedPercentage).toBe(100);
      expect(published.pmReviewStatus).toBe('Published');
      expect(published.pmPublishedAt).toBeTruthy();

      // Cannot submit completion on already published task
      expect(() => {
        service.submitTaskCompletion(published.id, {
          photos: ['photo.jpg'],
          supervisorName: 'Sunil Silva',
        });
      }).toThrowError('Cannot submit evidence for a task that has already been published or accepted.');
    });
  });
});

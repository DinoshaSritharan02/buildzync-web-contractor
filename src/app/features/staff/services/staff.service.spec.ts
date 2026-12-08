import { MOCK_PROJECTS_LIST } from '../../../../testing/fixtures/active-project.fixture';
import { SEEDED_STAFF_ASSIGNMENTS, SEEDED_SUPERVISORS } from '../../../../testing/fixtures/staff.fixture';
/**
 * BuildZync Construction Collaboration Platform
 * Feature: Contractor Staff Management Service Unit Tests (CON-SCR-013)
 */

import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { AuthContextService } from '../../../core/auth/auth-context.service';
import { UserRole } from '../../../core/auth/auth.models';
import { StaffService } from './staff.service';

describe('StaffService (CON-SCR-013)', () => {
  let service: StaffService;

  const mockPmUser = {
    id: 'user-pm-001',
    fullName: 'Kamal Perera (PM)',
    email: 'kamal@primebuild.lk',
    role: UserRole.ContractorPM,
    organisationId: 'org-cont-001',
  };

  const mockSupervisorUser = {
    id: 'user-sup-001',
    fullName: 'Sunil Silva',
    email: 'supervisor@buildzync.lk',
    role: UserRole.SiteSupervisor,
    organisationId: 'org-cont-001',
  };

  const isPmSignal = signal(true);
  const currentUserSignal = signal<any>(mockPmUser);

  const mockAuthService = {
    isPM: isPmSignal,
    currentUser: currentUserSignal,
  };

  beforeEach(() => {
    isPmSignal.set(true);
    currentUserSignal.set(mockPmUser);

    TestBed.configureTestingModule({
      providers: [
        StaffService,
        { provide: AuthContextService, useValue: mockAuthService },
      ],
    });

    service = TestBed.inject(StaffService);
    service.hydrateForTesting(SEEDED_SUPERVISORS, SEEDED_STAFF_ASSIGNMENTS, MOCK_PROJECTS_LIST);
  });

  describe('Initialization & State', () => {
    it('initializes with seeded supervisors and assignments', () => {
      expect(service.supervisors().length).toBeGreaterThanOrEqual(3);
      expect(service.assignments().length).toBeGreaterThanOrEqual(3);
    });

    it('computes active and pending counts correctly', () => {
      expect(service.activeSupervisorCount()).toBe(2); // Sunil Silva, K. Ruwan Kumara
      expect(service.pendingInvitationCount()).toBe(1); // Tharindu Silva
      expect(service.activeAssignmentCount()).toBe(3); // asgn-001, asgn-002, asgn-003
    });

    it('counts active assignments for a specific user', () => {
      expect(service.activeAssignmentCountForUser('usr-sup-001')).toBe(1);
      expect(service.activeAssignmentCountForUser('usr-sup-002')).toBe(2);
      expect(service.activeAssignmentCountForUser('usr-sup-005')).toBe(0); // revoked
    });
  });

  describe('Supervisor Registration & Validation', () => {
    it('successfully registers a new supervisor with secure token and assignments', () => {
      const initialSupCount = service.supervisors().length;
      const initialAsgnCount = service.assignments().length;

      const result = service.registerSupervisor({
        fullName: 'Asanka Gunaratne',
        email: 'asanka.g@apexbuild.lk',
        phone: '+94 77 555 1234',
        operationalScope: 'Full Site Execution',
        assignedProjectIds: ['proj-active-001', 'proj-active-002'],
      });

      expect(result.ok).toBe(true);
      expect(result.data).toBeDefined();
      expect(result.data?.supervisor.fullName).toBe('Asanka Gunaratne');
      expect(result.data?.supervisor.accountStatus).toBe('InvitationPending');
      expect(result.data?.supervisor.mustChangePassword).toBe(true);
      expect(result.data?.token).toMatch(/^inv_sec_/);
      expect(result.data?.deliveryStatus).toBe('Delivered');

      expect(service.supervisors().length).toBe(initialSupCount + 1);
      expect(service.assignments().length).toBe(initialAsgnCount + 2);
    });

    it('rejects registration from non-PM user', () => {
      isPmSignal.set(false);
      currentUserSignal.set(mockSupervisorUser);

      const result = service.registerSupervisor({
        fullName: 'Test Supervisor',
        email: 'test@example.com',
        operationalScope: 'Full Site Execution',
        assignedProjectIds: ['proj-active-001'],
      });

      expect(result.ok).toBe(false);
      expect(result.error).toContain('Unauthorized');
    });

    it('rejects registration with empty or whitespace-only name', () => {
      const result = service.registerSupervisor({
        fullName: '   ',
        email: 'valid.email@example.com',
        operationalScope: 'Full Site Execution',
        assignedProjectIds: ['proj-active-001'],
      });

      expect(result.ok).toBe(false);
      expect(result.error).toContain('full name is required');
    });

    it('rejects registration with invalid email format', () => {
      const result = service.registerSupervisor({
        fullName: 'Valid Name',
        email: 'not-an-email',
        operationalScope: 'Full Site Execution',
        assignedProjectIds: ['proj-active-001'],
      });

      expect(result.ok).toBe(false);
      expect(result.error).toContain('valid work email');
    });

    it('rejects registration with duplicate email', () => {
      const result = service.registerSupervisor({
        fullName: 'Duplicate Person',
        email: 'supervisor@buildzync.lk', // Already exists in fixtures
        operationalScope: 'Full Site Execution',
        assignedProjectIds: ['proj-active-001'],
      });

      expect(result.ok).toBe(false);
      expect(result.error).toContain('already exists for email');
    });

    it('allows registration with zero assigned projects and optional avatarUrl', () => {
      const result = service.registerSupervisor({
        fullName: 'Valid Name',
        email: 'new.supervisor@example.com',
        operationalScope: 'Full Site Execution',
        assignedProjectIds: [],
        avatarUrl: 'https://cdn.example.com/sup-avatar.png',
      });

      expect(result.ok).toBe(true);
      expect(result.data?.supervisor?.assignedProjectIds).toEqual([]);
      expect(result.data?.supervisor?.avatarUrl).toBe('https://cdn.example.com/sup-avatar.png');
    });

    it('rejects registration with invalid project ID', () => {
      const result = service.registerSupervisor({
        fullName: 'Valid Name',
        email: 'new.supervisor@example.com',
        operationalScope: 'Full Site Execution',
        assignedProjectIds: ['proj-non-existent-999'],
      });

      expect(result.ok).toBe(false);
      expect(result.error).toContain('Invalid project selection');
    });
  });

  describe('Resend Invitation Workflow', () => {
    it('successfully resends invitation for pending supervisor', () => {
      const pendingSup = service.supervisors().find((s) => s.id === 'usr-sup-003')!;
      expect(pendingSup.accountStatus).toBe('InvitationPending');

      const result = service.resendInvitation(pendingSup.id);
      expect(result.ok).toBe(true);
      expect(result.data?.deliveryStatus).toBe('Delivered');

      const updatedSup = service.supervisors().find((s) => s.id === 'usr-sup-003')!;
      expect(updatedSup.invitationToken).toBeDefined();
    });

    it('rejects resend invitation if supervisor is already Active', () => {
      const activeSup = service.supervisors().find((s) => s.id === 'usr-sup-001')!;
      expect(activeSup.accountStatus).toBe('Active');

      const result = service.resendInvitation(activeSup.id);
      expect(result.ok).toBe(false);
      expect(result.error).toContain('already activated their account');
    });

    it('rejects resend invitation from non-PM user', () => {
      isPmSignal.set(false);
      currentUserSignal.set(mockSupervisorUser);

      const result = service.resendInvitation('usr-sup-003');
      expect(result.ok).toBe(false);
      expect(result.error).toContain('Unauthorized');
    });
  });

  describe('Revoke Project Access Workflow (CON-UC-027)', () => {
    it('revokes project assignment with mandatory audit reason >= 5 characters', () => {
      const targetAsgn = service.assignments().find((a) => a.id === 'asgn-001')!;
      expect(targetAsgn.status).toBe('Active');

      const result = service.revokeAssignment({
        assignmentId: 'asgn-001',
        reason: 'Supervisor transferred to Jaffna residential project',
      });

      expect(result.ok).toBe(true);

      const updatedAsgn = service.assignments().find((a) => a.id === 'asgn-001')!;
      expect(updatedAsgn.status).toBe('Revoked');
      expect(updatedAsgn.revokedReason).toBe('Supervisor transferred to Jaffna residential project');
      expect(updatedAsgn.revokedBy).toContain('Kamal Perera');
      expect(updatedAsgn.revokedAt).toBeDefined();

      // Verify project is removed from supervisor's assignedProjectIds
      const sup = service.supervisors().find((s) => s.id === 'usr-sup-001')!;
      expect(sup.assignedProjectIds).not.toContain('proj-active-001');
    });

    it('preserves unrelated project assignments when one assignment is revoked', () => {
      // usr-sup-002 has asgn-002 (proj-active-002) and asgn-003 (proj-handover-001)
      const supBefore = service.supervisors().find((s) => s.id === 'usr-sup-002')!;
      expect(supBefore.assignedProjectIds.length).toBe(2);

      const result = service.revokeAssignment({
        assignmentId: 'asgn-002',
        reason: 'Scope handoff to new mechanical specialist',
      });

      expect(result.ok).toBe(true);

      const supAfter = service.supervisors().find((s) => s.id === 'usr-sup-002')!;
      expect(supAfter.assignedProjectIds).not.toContain('proj-active-002');
      expect(supAfter.assignedProjectIds).toContain('proj-handover-001'); // Preserved!

      // Other assignment remains Active
      const otherAsgn = service.assignments().find((a) => a.id === 'asgn-003')!;
      expect(otherAsgn.status).toBe('Active');
    });

    it('rejects revocation with audit reason shorter than 5 trimmed characters', () => {
      const result = service.revokeAssignment({
        assignmentId: 'asgn-001',
        reason: 'abc ', // 3 chars trimmed
      });

      expect(result.ok).toBe(false);
      expect(result.error).toContain('at least 5 characters');
    });

    it('rejects revoking an already revoked assignment', () => {
      const revokedAsgn = service.assignments().find((a) => a.id === 'asgn-005')!;
      expect(revokedAsgn.status).toBe('Revoked');

      const result = service.revokeAssignment({
        assignmentId: 'asgn-005',
        reason: 'Attempting duplicate revocation',
      });

      expect(result.ok).toBe(false);
      expect(result.error).toContain('already revoked');
    });

    it('rejects revocation from non-PM user', () => {
      isPmSignal.set(false);
      currentUserSignal.set(mockSupervisorUser);

      const result = service.revokeAssignment({
        assignmentId: 'asgn-001',
        reason: 'Unauthorized supervisor attempt',
      });

      expect(result.ok).toBe(false);
      expect(result.error).toContain('Unauthorized');
    });
  });
});

describe('StaffService HTTP Integration', () => {
  let service: StaffService;
  let httpMock: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        {
          provide: AuthContextService,
          useValue: {
            isPM: signal(true).asReadonly(),
            accessToken: signal('pm-jwt-token').asReadonly(),
            currentUser: signal({
              id: 'user-pm-001',
              fullName: 'Havoc Sujee',
              email: 'pm@vcxx.lk',
              role: UserRole.ContractorPM,
              organisationId: 'org-vcxx',
            }).asReadonly(),
          },
        },
      ],
    });
    service = TestBed.inject(StaffService);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpMock.verify();
  });

  it('starts empty in HTTP mode and loads + invites supervisors via backend API', async () => {
    expect(service.isHttpBacked).toBe(true);
    expect(service.supervisors().length).toBe(0);

    const loadPromise = service.loadDirectory();
    const listReq = httpMock.expectOne('/v1/contractor/supervisors');
    expect(listReq.request.method).toBe('GET');
    expect(listReq.request.headers.get('Authorization')).toBe('Bearer pm-jwt-token');
    listReq.flush({ ok: true, supervisors: [], assignments: [], assignableProjects: [] });
    await loadPromise;
    expect(service.supervisors().length).toBe(0);

    const invitePromise = service.registerSupervisorAsync({
      fullName: 'Kamal Supervisor',
      email: 'kamal.sup@buildzync.lk',
      phone: '+94773218844',
      operationalScope: 'Full Site Execution',
      assignedProjectIds: ['proj-active-001'],
    });
    const inviteReq = httpMock.expectOne('/v1/contractor/supervisors/invite');
    expect(inviteReq.request.method).toBe('POST');
    expect(inviteReq.request.body.email).toBe('kamal.sup@buildzync.lk');
    inviteReq.flush({
      ok: true,
      supervisor: {
        id: 'sinv_123',
        fullName: 'Kamal Supervisor',
        email: 'kamal.sup@buildzync.lk',
        phoneNumber: '+94773218844',
        role: 'SiteSupervisor',
        status: 'PendingInvite',
        invitationDeliveryStatus: 'Delivered',
        invitedAt: new Date().toISOString(),
        expiresAt: new Date(Date.now() + 86400000).toISOString(),
        assignedProjectIds: ['proj-active-001'],
        assignedProjectNames: ['Colombo Horizon Luxury Residence'],
      },
      assignments: [],
    });
    const inviteResult = await invitePromise;
    expect(inviteResult.ok).toBe(true);
    expect(service.supervisors().length).toBe(1);
    expect(service.supervisors()[0].accountStatus).toBe('InvitationPending');

    const resendPromise = service.resendInvitationAsync('sinv_123');
    const resendReq = httpMock.expectOne('/v1/contractor/supervisors/sinv_123/resend');
    expect(resendReq.request.method).toBe('POST');
    resendReq.flush({
      ok: true,
      supervisor: {
        id: 'sinv_123',
        fullName: 'Kamal Supervisor',
        email: 'kamal.sup@buildzync.lk',
        phoneNumber: '+94773218844',
        role: 'SiteSupervisor',
        status: 'PendingInvite',
        invitationDeliveryStatus: 'Delivered',
        invitedAt: new Date().toISOString(),
        expiresAt: new Date(Date.now() + 86400000).toISOString(),
        assignedProjectIds: ['proj-active-001'],
        assignedProjectNames: ['Colombo Horizon Luxury Residence'],
      },
    });
    const resendResult = await resendPromise;
    expect(resendResult.ok).toBe(true);

    const revokePromise = service.revokeAssignmentAsync({
      assignmentId: 'asgn-proj-a',
      reason: 'Reassigned to another site supervisor.',
    });
    const revokeReq = httpMock.expectOne('/v1/contractor/staff/assignments/asgn-proj-a/revoke');
    expect(revokeReq.request.method).toBe('POST');
    expect(revokeReq.request.body).toEqual({ reason: 'Reassigned to another site supervisor.' });
    revokeReq.flush({ ok: true });
    await Promise.resolve();
    const dirReload = httpMock.expectOne('/v1/contractor/supervisors');
    dirReload.flush({ ok: true, supervisors: [], assignments: [], assignableProjects: [] });
    const revokeResult = await revokePromise;
    expect(revokeResult.ok).toBe(true);
  });
});

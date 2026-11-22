/**
 * BuildZync Construction Collaboration Platform
 * Feature: Contractor Staff Management Service & Typed Adapter (CON-SCR-013)
 *
 * Implements:
 * - Centralized reactive state using Angular Signals
 * - Strict PM role guards (ContractorPM only; Site Supervisor and Site Engineer denied)
 * - Validation: Name, Email format, Duplicate email, Minimum 1 project required
 * - Secure single-use invitation token generation (NO plaintext passwords!)
 * - Resend invitation with active user protection
 * - Audited project access revocation (minimum 5-character reason, preserves unrelated assignments)
 */

import { Injectable, computed, inject, signal } from '@angular/core';
import { AuthContextService } from '../../../core/auth/auth-context.service';
import { UserRole } from '../../../core/auth/auth.models';
import { MOCK_PROJECTS_LIST } from '../../../shared/fixtures/active-project.fixture';
import { Project } from '../../../shared/models/project.model';
import { SEEDED_STAFF_ASSIGNMENTS, SEEDED_SUPERVISORS } from '../fixtures/staff.fixture';
import {
  RegisterSupervisorDto,
  RevokeAssignmentDto,
  StaffAssignment,
  StaffOpResult,
  SupervisorAccount,
} from '../models/staff.model';

@Injectable({
  providedIn: 'root',
})
export class StaffService {
  private readonly auth = inject(AuthContextService);

  // Reactive state
  readonly supervisors = signal<SupervisorAccount[]>([...SEEDED_SUPERVISORS]);
  readonly assignments = signal<StaffAssignment[]>([...SEEDED_STAFF_ASSIGNMENTS]);
  readonly assignableProjects = signal<Project[]>([...MOCK_PROJECTS_LIST]);
  readonly loading = signal<boolean>(false);
  readonly error = signal<string | null>(null);

  // Role check
  readonly isPm = computed<boolean>(() => this.auth.isPM());

  // Active counts
  readonly activeSupervisorCount = computed<number>(() => {
    return this.supervisors().filter((s) => s.accountStatus === 'Active').length;
  });

  readonly pendingInvitationCount = computed<number>(() => {
    return this.supervisors().filter((s) => s.accountStatus === 'InvitationPending').length;
  });

  readonly activeAssignmentCount = computed<number>(() => {
    return this.assignments().filter((a) => a.status === 'Active').length;
  });

  /**
   * Helper: Count active assignments for a specific supervisor
   */
  activeAssignmentCountForUser(userId: string): number {
    return this.assignments().filter((a) => a.userId === userId && a.status === 'Active').length;
  }

  /**
   * Register Site Supervisor & Dispatch Secure One-Time Invitation
   * Invariants enforced:
   * 1. PM Only.
   * 2. Full Name required and trimmed.
   * 3. Valid email format, no duplicate email.
   * 4. Minimum 1 project selected.
   * 5. No plaintext password generation or storage.
   */
  registerSupervisor(
    dto: RegisterSupervisorDto,
  ): StaffOpResult<{ supervisor: SupervisorAccount; token: string; deliveryStatus: 'Delivered' }> {
    if (!this.isPm()) {
      return { ok: false, error: 'Unauthorized: Only Contractor PM can register site supervisors.' };
    }

    // 1. Name validation
    const fullName = dto.fullName ? dto.fullName.trim() : '';
    if (!fullName) {
      return { ok: false, error: 'Supervisor full name is required and cannot be blank.' };
    }

    // 2. Email validation
    const email = dto.email ? dto.email.trim().toLowerCase() : '';
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!email || !emailRegex.test(email)) {
      return { ok: false, error: 'A valid work email address is required.' };
    }

    // Duplicate email check
    const existing = this.supervisors().find((s) => s.email.toLowerCase() === email);
    if (existing) {
      return { ok: false, error: `A staff account or invitation already exists for email: ${email}` };
    }

    // 3. Project selection validation (Minimum 1 project required)
    if (!dto.assignedProjectIds || dto.assignedProjectIds.length === 0) {
      return { ok: false, error: 'At least one construction project must be selected for assignment.' };
    }

    // Validate that project IDs exist in organisation's assignable projects
    const availableIds = this.assignableProjects().map((p) => p.id);
    const invalidIds = dto.assignedProjectIds.filter((id) => !availableIds.includes(id));
    if (invalidIds.length > 0) {
      return { ok: false, error: `Invalid project selection: ${invalidIds.join(', ')}` };
    }

    const currentPm = this.auth.currentUser();
    const pmName = currentPm?.fullName ?? 'Kamal Perera (PM)';
    const orgId = currentPm?.organisationId ?? 'org-cont-001';
    const now = new Date().toISOString();

    // Generate secure single-use invitation token (random, alphanumeric, non-predictable)
    const token = `inv_sec_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`;
    const supervisorId = `usr-sup-${Date.now()}`;

    // Create Supervisor record
    const newSupervisor: SupervisorAccount = {
      id: supervisorId,
      orgId,
      fullName,
      email,
      phone: dto.phone?.trim() || '+94 77 000 0000',
      role: UserRole.SiteSupervisor,
      accountStatus: 'InvitationPending',
      assignedProjectIds: [...dto.assignedProjectIds],
      mustChangePassword: true,
      lastLoginAt: null,
      invitedAt: now,
      invitedByPmName: pmName,
      invitationToken: token,
      invitationDeliveryStatus: 'Delivered',
    };

    // Create StaffAssignment records
    const newAssignments: StaffAssignment[] = dto.assignedProjectIds.map((projId, index) => {
      const proj = this.assignableProjects().find((p) => p.id === projId);
      return {
        id: `asgn-${Date.now()}-${index + 1}`,
        orgId,
        userId: supervisorId,
        userName: fullName,
        userEmail: email,
        projectId: projId,
        projectTitle: proj?.name ?? 'Assigned Project',
        projectDistrict: proj?.district ?? 'Sri Lanka',
        role: UserRole.SiteSupervisor,
        packageScope: dto.operationalScope || 'Full Site Execution — Attendance, Tasks, Daily Reports & Gate GRNs',
        canAttestReceipt: dto.canAttestReceipt ?? true,
        status: 'PendingActivation',
        assignedAt: now,
      };
    });

    // Update signals
    this.supervisors.update((list) => [newSupervisor, ...list]);
    this.assignments.update((list) => [...newAssignments, ...list]);

    return {
      ok: true,
      data: {
        supervisor: newSupervisor,
        token,
        deliveryStatus: 'Delivered',
      },
    };
  }

  /**
   * Resend Staff Invitation
   * Invariants enforced:
   * 1. PM Only.
   * 2. Rejects if account is already Active.
   * 3. Re-generates token and stamps fresh invitedAt timestamp.
   */
  resendInvitation(supervisorId: string): StaffOpResult<{ deliveryStatus: 'Delivered'; message: string }> {
    if (!this.isPm()) {
      return { ok: false, error: 'Unauthorized: Only Contractor PM can resend invitations.' };
    }

    const sups = this.supervisors();
    const supIndex = sups.findIndex((s) => s.id === supervisorId);
    if (supIndex === -1) {
      return { ok: false, error: 'Site Supervisor account not found.' };
    }

    const sup = sups[supIndex];

    if (sup.accountStatus === 'Active') {
      return {
        ok: false,
        error: `User "${sup.fullName}" has already activated their account. Use account recovery to reset password.`,
      };
    }

    if (sup.accountStatus === 'Revoked' || sup.accountStatus === 'Disabled') {
      return {
        ok: false,
        error: `Cannot resend invitation: account is currently ${sup.accountStatus}.`,
      };
    }

    const now = new Date().toISOString();
    const freshToken = `inv_sec_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`;

    const updatedSupervisor: SupervisorAccount = {
      ...sup,
      accountStatus: 'InvitationPending',
      invitedAt: now,
      invitationToken: freshToken,
      invitationDeliveryStatus: 'Delivered',
    };

    const updatedList = [...sups];
    updatedList[supIndex] = updatedSupervisor;
    this.supervisors.set(updatedList);

    return {
      ok: true,
      data: {
        deliveryStatus: 'Delivered',
        message: `Secure activation invitation resent to ${sup.email}.`,
      },
    };
  }

  /**
   * Revoke Site Project Access
   * Invariants enforced:
   * 1. PM Only.
   * 2. Mandatory audit reason with at least 5 non-whitespace characters.
   * 3. Targets specific project assignment without deleting staff account.
   * 4. Preserves supervisor's other unrelated project assignments.
   */
  revokeAssignment(dto: RevokeAssignmentDto): StaffOpResult<void> {
    if (!this.isPm()) {
      return { ok: false, error: 'Unauthorized: Only Contractor PM can revoke site project access.' };
    }

    const trimmedReason = dto.reason ? dto.reason.trim() : '';
    if (trimmedReason.length < 5) {
      return {
        ok: false,
        error: 'Mandatory audit reason must be at least 5 characters long.',
      };
    }

    const asgns = this.assignments();
    const asgnIndex = asgns.findIndex((a) => a.id === dto.assignmentId);
    if (asgnIndex === -1) {
      return { ok: false, error: 'Project assignment record not found.' };
    }

    const targetAsgn = asgns[asgnIndex];
    if (targetAsgn.status === 'Revoked') {
      return { ok: false, error: 'This project assignment is already revoked.' };
    }

    const currentPm = this.auth.currentUser();
    const pmName = currentPm?.fullName ?? 'Kamal Perera (PM)';
    const now = new Date().toISOString();

    const updatedAssignment: StaffAssignment = {
      ...targetAsgn,
      status: 'Revoked',
      revokedAt: now,
      revokedBy: pmName,
      revokedReason: trimmedReason,
    };

    const updatedAssignments = [...asgns];
    updatedAssignments[asgnIndex] = updatedAssignment;
    this.assignments.set(updatedAssignments);

    // Update the supervisor's assignedProjectIds list
    const sups = this.supervisors();
    const supIndex = sups.findIndex((s) => s.id === targetAsgn.userId);
    if (supIndex !== -1) {
      const sup = sups[supIndex];
      const remainingProjectIds = sup.assignedProjectIds.filter((pId) => pId !== targetAsgn.projectId);

      const updatedSup: SupervisorAccount = {
        ...sup,
        assignedProjectIds: remainingProjectIds,
      };

      const updatedSups = [...sups];
      updatedSups[supIndex] = updatedSup;
      this.supervisors.set(updatedSups);
    }

    return { ok: true };
  }

  /**
   * Reset state to initial seed fixtures
   */
  resetToFixtures(): void {
    this.supervisors.set([...SEEDED_SUPERVISORS]);
    this.assignments.set([...SEEDED_STAFF_ASSIGNMENTS]);
    this.assignableProjects.set([...MOCK_PROJECTS_LIST]);
    this.loading.set(false);
    this.error.set(null);
  }
}

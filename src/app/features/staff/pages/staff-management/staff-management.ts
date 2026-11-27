/**
 * BuildZync Construction Collaboration Platform
 * Feature: Contractor Staff Management Component (CON-SCR-013)
 * Use Cases: CON-UC-025, CON-UC-026, CON-UC-027
 *
 * Implements:
 * - CON-SCR-013 Prototype-faithful layout and design tokens
 * - Executive Registered Site Supervisors register with assigned project pills and activation badges
 * - Project & Gate Access Matrix with Gate Attestation permissions and Revoke action
 * - Register Site Supervisor right slide-over drawer with project checkboxes and operational scope presets
 * - Resend Invitation workflow
 * - Audited Project Access Revocation with ConfirmModalComponent and mandatory 5+ char reason
 * - Production Security: Secure token invitation workflow (NO plaintext passwords)
 * - Role-Based Guard: ContractorPM only; 403 Access Denied for unauthorized roles
 */

import { CommonModule } from '@angular/common';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { AuthContextService } from '../../../../core/auth/auth-context.service';
import { formatDateShort } from '../../../../core/formatters';
import { BzIconComponent } from '../../../../shared/components/bz-icon/bz-icon';
import { ConfirmModalComponent } from '../../../../shared/components/confirm-modal/confirm-modal';
import { StatusBadgeComponent } from '../../../../shared/components/status-badge/status-badge';
import { Project } from '../../../../shared/models/project.model';
import {
  DispatchedInvitationBanner,
  OPERATIONAL_SCOPE_PRESETS,
  OperationalScopePreset,
  StaffAssignment,
  SupervisorAccount,
} from '../../models/staff.model';
import { StaffService } from '../../services/staff.service';

@Component({
  selector: 'app-staff-management',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    BzIconComponent,
    StatusBadgeComponent,
    ConfirmModalComponent,
  ],
  templateUrl: './staff-management.html',
  styleUrls: ['./staff-management.scss'],
})
export class StaffManagementComponent implements OnInit {
  readonly staffService = inject(StaffService);
  private readonly auth = inject(AuthContextService);

  ngOnInit(): void {
    if (this.isPm() && this.staffService.isHttpBacked) {
      void this.staffService.loadDirectory();
    }
  }

  readonly formatDt = formatDateShort;

  // Role permissions
  readonly isPm = computed<boolean>(() => this.auth.isPM());

  // Data signals from service
  readonly supervisors = computed<SupervisorAccount[]>(() => this.staffService.supervisors());
  readonly assignments = computed<StaffAssignment[]>(() => this.staffService.assignments());
  readonly assignableProjects = computed<Project[]>(() => this.staffService.assignableProjects());

  // Drawer & Modal signals
  readonly registerDrawerOpen = signal<boolean>(false);
  readonly revokeTargetAssignmentId = signal<string | null>(null);
  readonly selectedAssignmentForRevoke = computed<StaffAssignment | null>(() => {
    const id = this.revokeTargetAssignmentId();
    if (!id) return null;
    return this.assignments().find((a) => a.id === id) ?? null;
  });

  // Feedback notifications
  readonly dispatchedNotice = signal<DispatchedInvitationBanner | null>(null);
  readonly successMessage = signal<string | null>(null);
  readonly errorMessage = signal<string | null>(null);

  // Form signals
  readonly supName = signal<string>('');
  readonly supEmail = signal<string>('');
  readonly supPhone = signal<string>('+94 77 321 8844');
  readonly operationalScopePresets = OPERATIONAL_SCOPE_PRESETS;
  readonly selectedScopePreset = signal<string>('full-execution');
  readonly selectedProjectIds = signal<string[]>(['proj-active-001']);
  readonly formError = signal<string | null>(null);
  readonly isSubmitting = signal<boolean>(false);

  // Get project title by ID helper
  getProjectTitle(projectId: string): string {
    const p = this.assignableProjects().find((proj) => proj.id === projectId);
    return p ? p.name : projectId;
  }

  // --- Drawer Actions ---
  openRegisterDrawer(): void {
    this.formError.set(null);
    this.supName.set('');
    this.supEmail.set('');
    this.supPhone.set('+94 77 321 8844');
    this.selectedScopePreset.set('full-execution');
    this.selectedProjectIds.set(
      this.assignableProjects().length > 0 ? [this.assignableProjects()[0].id] : [],
    );
    this.registerDrawerOpen.set(true);
  }

  closeRegisterDrawer(): void {
    this.registerDrawerOpen.set(false);
    this.formError.set(null);
  }

  toggleProjectSelection(projectId: string): void {
    this.selectedProjectIds.update((list) =>
      list.includes(projectId) ? list.filter((id) => id !== projectId) : [...list, projectId],
    );
  }

  submitRegisterSupervisor(): void {
    if (this.isSubmitting()) return;

    this.formError.set(null);
    const name = this.supName().trim();
    const email = this.supEmail().trim();

    if (!name) {
      this.formError.set('Supervisor full name is required and cannot be blank.');
      return;
    }

    if (!email) {
      this.formError.set('A valid work email address is required.');
      return;
    }

    if (this.selectedProjectIds().length === 0) {
      this.formError.set('At least one construction project must be selected for assignment.');
      return;
    }

    const preset =
      this.operationalScopePresets.find((p) => p.id === this.selectedScopePreset()) ??
      this.operationalScopePresets[0];

    const payload = {
      fullName: name,
      email,
      phone: this.supPhone().trim(),
      operationalScope: `${preset.name} — ${preset.description}`,
      canAttestReceipt: preset.canAttestReceipt,
      assignedProjectIds: this.selectedProjectIds(),
    };

    if (!this.staffService.isHttpBacked) {
      this.isSubmitting.set(true);
      const result = this.staffService.registerSupervisor(payload);
      this.isSubmitting.set(false);
      this.applyRegisterResult(result, payload.assignedProjectIds.length);
      return;
    }

    this.isSubmitting.set(true);
    void this.staffService
      .registerSupervisorAsync(payload)
      .then((result) => this.applyRegisterResult(result, payload.assignedProjectIds.length))
      .finally(() => this.isSubmitting.set(false));
  }

  private applyRegisterResult(
    result: { ok: boolean; data?: { supervisor: SupervisorAccount; token: string; deliveryStatus: 'Delivered' }; error?: string },
    assignedProjectCount: number,
  ): void {
    if (result.ok && result.data) {
      this.registerDrawerOpen.set(false);
      this.dispatchedNotice.set({
        fullName: result.data.supervisor.fullName,
        email: result.data.supervisor.email,
        deliveryStatus: result.data.deliveryStatus,
        assignedProjectCount,
        message: `A secure one-time activation invitation has been dispatched to ${result.data.supervisor.email}. The supervisor must activate their account and set a personal password upon first login.`,
        invitationToken: result.data.token,
      });
      this.successMessage.set(
        `Site Supervisor "${result.data.supervisor.fullName}" registered and assigned to ${assignedProjectCount} site(s).`,
      );
    } else {
      this.formError.set(result.error ?? 'Could not register Site Supervisor.');
    }
  }

  // --- Resend Invitation Action ---
  resendInvitation(supervisorId: string, fullName: string, email: string): void {
    this.errorMessage.set(null);
    if (!this.staffService.isHttpBacked) {
      const result = this.staffService.resendInvitation(supervisorId);
      this.applyResendResult(result, supervisorId, fullName, email);
      return;
    }

    void this.staffService
      .resendInvitationAsync(supervisorId)
      .then((result) => this.applyResendResult(result, supervisorId, fullName, email));
  }

  private applyResendResult(
    result: { ok: boolean; data?: { deliveryStatus: 'Delivered'; message: string }; error?: string },
    supervisorId: string,
    fullName: string,
    email: string,
  ): void {
    if (result.ok && result.data) {
      this.dispatchedNotice.set({
        fullName,
        email,
        deliveryStatus: result.data.deliveryStatus,
        assignedProjectCount: this.staffService.activeAssignmentCountForUser(supervisorId),
        message: `Fresh secure activation link dispatched to ${email}.`,
      });
      this.successMessage.set(`Invitation resent to ${email}.`);
    } else {
      this.errorMessage.set(result.error ?? 'Failed to resend invitation.');
    }
  }

  // --- Revoke Assignment Action ---
  openRevokeModal(assignmentId: string): void {
    this.revokeTargetAssignmentId.set(assignmentId);
  }

  closeRevokeModal(): void {
    this.revokeTargetAssignmentId.set(null);
  }

  confirmRevoke(reason: string): void {
    const asgnId = this.revokeTargetAssignmentId();
    if (!asgnId) return;

    this.errorMessage.set(null);
    const dto = { assignmentId: asgnId, reason };
    if (!this.staffService.isHttpBacked) {
      this.applyRevokeResult(this.staffService.revokeAssignment(dto));
      return;
    }

    void this.staffService
      .revokeAssignmentAsync(dto)
      .then((result) => this.applyRevokeResult(result));
  }

  private applyRevokeResult(result: { ok: boolean; error?: string }): void {
    if (result.ok) {
      this.successMessage.set('Project access has been revoked and logged in the immutable audit record.');
      this.closeRevokeModal();
    } else {
      this.errorMessage.set(result.error ?? 'Could not revoke project access.');
    }
  }

  clearAlerts(): void {
    this.successMessage.set(null);
    this.errorMessage.set(null);
  }
}

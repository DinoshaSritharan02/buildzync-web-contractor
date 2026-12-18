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
import { Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { AuthContextService } from '../../../../core/auth/auth-context.service';
import { LiveSyncService } from '../../../../core/services/live-sync.service';
import { formatDateShort } from '../../../../core/formatters';
import { I18nService } from '../../../../core/i18n/i18n.service';
import { TranslatePipe } from '../../../../core/i18n/translate.pipe';
import { BzIconComponent } from '../../../../shared/components/bz-icon/bz-icon';
import { ConfirmModalComponent } from '../../../../shared/components/confirm-modal/confirm-modal';
import { ImageUploadDropzoneComponent } from '../../../../shared/components/image-upload-dropzone/image-upload-dropzone';
import { StateFeedbackComponent } from '../../../../shared/components/state-feedback/state-feedback';
import { StatusBadgeComponent } from '../../../../shared/components/status-badge/status-badge';
import { Project } from '../../../../shared/models/project.model';
import { FileStorageService } from '../../../../shared/services/file-storage.service';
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
    ImageUploadDropzoneComponent,
    StateFeedbackComponent,
    TranslatePipe,
  ],
  templateUrl: './staff-management.html',
  styleUrls: ['./staff-management.scss'],
})
export class StaffManagementComponent implements OnInit {
  readonly staffService = inject(StaffService);
  private readonly auth = inject(AuthContextService);
  private readonly fileStorage = inject(FileStorageService, { optional: true });
  private readonly liveSync = inject(LiveSyncService);
  private readonly destroyRef = inject(DestroyRef);
  readonly i18n = inject(I18nService);

  readonly isLoading = this.staffService.loading;
  readonly directoryError = this.staffService.error;
  readonly skeletonSlots = [1, 2, 3] as const;

  ngOnInit(): void {
    this.retryDirectory();
    this.liveSync.watch(() => {
      if (!this.registerDrawerOpen() && !this.assignDrawerSupervisor()) {
        this.retryDirectory();
      }
    }, 8000, this.destroyRef);
  }

  retryDirectory(): void {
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
  readonly assignDrawerSupervisor = signal<SupervisorAccount | null>(null);
  readonly assignSelectedProjectIds = signal<string[]>([]);
  readonly assignFormError = signal<string | null>(null);
  readonly isAssigning = signal<boolean>(false);
  readonly revokeTargetAssignmentId = signal<string | null>(null);
  readonly revokeTargetSupervisor = signal<SupervisorAccount | null>(null);
  readonly selectedAssignmentForRevoke = computed<StaffAssignment | null>(() => {
    const id = this.revokeTargetAssignmentId();
    if (!id) return null;
    return this.assignments().find((a) => a.id === id) ?? null;
  });

  // Feedback notifications
  readonly dispatchedNotice = signal<DispatchedInvitationBanner | null>(null);
  readonly copiedActivationLink = signal<boolean>(false);
  readonly successMessage = signal<string | null>(null);
  readonly errorMessage = signal<string | null>(null);

  copyActivationLink(url: string): void {
    if (!url || typeof navigator === 'undefined' || !navigator.clipboard) return;
    void navigator.clipboard.writeText(url).then(() => {
      this.copiedActivationLink.set(true);
      setTimeout(() => this.copiedActivationLink.set(false), 2500);
    });
  }

  // Form signals
  readonly supName = signal<string>('');
  readonly supEmail = signal<string>('');
  readonly supPhone = signal<string>('+94 77 321 8844');
  readonly supAvatarPhotos = signal<string[]>([]);
  readonly supAvatarFile = signal<File | null>(null);
  readonly operationalScopePresets = OPERATIONAL_SCOPE_PRESETS;
  readonly selectedScopePreset = signal<string>('full-execution');
  readonly formError = signal<string | null>(null);
  readonly isSubmitting = signal<boolean>(false);

  // Get project title by ID helper
  getProjectTitle(projectId: string): string {
    const p = this.assignableProjects().find((proj) => proj.id === projectId);
    return p ? p.name : projectId;
  }

  presetDisplayText(preset: OperationalScopePreset): string {
    if (preset.id === 'full-execution') {
      return `${this.i18n.t('staff.presetFullName')} — ${this.i18n.t('staff.presetFullDesc')}`;
    }
    if (preset.id === 'civil-only') {
      return `${this.i18n.t('staff.presetCivilName')} — ${this.i18n.t('staff.presetCivilDesc')}`;
    }
    if (preset.id === 'mep-finishing') {
      return `${this.i18n.t('staff.presetMepName')} — ${this.i18n.t('staff.presetMepDesc')}`;
    }
    return `${preset.name} — ${preset.description}`;
  }

  // --- Drawer Actions ---
  openRegisterDrawer(prefill?: { fullName: string; email: string; phone?: string }): void {
    this.formError.set(null);
    this.supName.set(prefill?.fullName ?? '');
    this.supEmail.set(prefill?.email ?? '');
    this.supPhone.set(prefill?.phone?.trim() ? prefill.phone : '+94 77 321 8844');
    this.supAvatarPhotos.set([]);
    this.supAvatarFile.set(null);
    this.selectedScopePreset.set('full-execution');
    this.registerDrawerOpen.set(true);
  }

  unassignedProjectsFor(sup: SupervisorAccount): Project[] {
    const assigned = new Set(sup.assignedProjectIds ?? []);
    return this.assignableProjects().filter((p) => !assigned.has(p.id));
  }

  openAssignDrawer(sup: SupervisorAccount): void {
    this.assignFormError.set(null);
    const available = this.unassignedProjectsFor(sup);
    this.assignSelectedProjectIds.set(available.length > 0 ? [available[0].id] : []);
    this.assignDrawerSupervisor.set(sup);
  }

  closeAssignDrawer(): void {
    this.assignDrawerSupervisor.set(null);
    this.assignFormError.set(null);
    this.assignSelectedProjectIds.set([]);
  }

  toggleAssignProjectSelection(projectId: string): void {
    this.assignSelectedProjectIds.update((list) =>
      list.includes(projectId) ? list.filter((id) => id !== projectId) : [...list, projectId],
    );
  }

  submitAssignProjects(): void {
    const sup = this.assignDrawerSupervisor();
    if (!sup || this.isAssigning()) return;

    const targetUserId = sup.userId ?? sup.id;
    const projectIds = this.assignSelectedProjectIds();
    if (projectIds.length === 0) {
      this.assignFormError.set('Select at least one construction project to assign.');
      return;
    }

    this.assignFormError.set(null);
    this.isAssigning.set(true);
    void this.staffService
      .assignSupervisorToProjectsAsync(targetUserId, projectIds)
      .then((res) => {
        if (res.ok) {
          this.closeAssignDrawer();
          this.successMessage.set(
            `Assigned ${sup.fullName} to ${projectIds.length} additional project${projectIds.length > 1 ? 's' : ''}.`,
          );
        } else {
          this.assignFormError.set(res.error ?? 'Could not assign supervisor to selected projects.');
        }
      })
      .finally(() => this.isAssigning.set(false));
  }

  onAvatarPhotosChange(photos: string[]): void {
    this.supAvatarPhotos.set(photos.slice(0, 1));
    if (photos.length === 0) {
      this.supAvatarFile.set(null);
    }
    this.formError.set(null);
  }

  onAvatarFilesSelected(files: File[]): void {
    this.supAvatarFile.set(files[0] ?? null);
  }

  onAvatarUploadError(err: string): void {
    this.formError.set(err);
  }

  clearAvatarPhoto(): void {
    this.supAvatarPhotos.set([]);
    this.supAvatarFile.set(null);
  }

  closeRegisterDrawer(): void {
    this.registerDrawerOpen.set(false);
    this.formError.set(null);
  }

  submitRegisterSupervisor(): void {
    if (this.isSubmitting()) return;

    this.formError.set(null);
    const name = this.supName().trim();
    const email = this.supEmail().trim();

    if (!name) {
      this.formError.set(this.i18n.t('staff.errNameRequired'));
      return;
    }

    if (!email) {
      this.formError.set(this.i18n.t('staff.errEmailRequired'));
      return;
    }

    const preset =
      this.operationalScopePresets.find((p) => p.id === this.selectedScopePreset()) ??
      this.operationalScopePresets[0];

    const basePayload = {
      fullName: name,
      email,
      phone: this.supPhone().trim(),
      operationalScope: `${preset.name} — ${preset.description}`,
      canAttestReceipt: preset.canAttestReceipt,
      assignedProjectIds: [] as string[],
    };

    if (!this.staffService.isHttpBacked) {
      this.isSubmitting.set(true);
      const previewUrl = this.supAvatarPhotos()[0];
      const result = this.staffService.registerSupervisor({
        ...basePayload,
        ...(previewUrl ? { avatarUrl: previewUrl } : {}),
      });
      this.isSubmitting.set(false);
      this.applyRegisterResult(result, basePayload.assignedProjectIds.length);
      return;
    }

    this.isSubmitting.set(true);
    void this.submitHttpRegistration(basePayload).finally(() => this.isSubmitting.set(false));
  }

  private async submitHttpRegistration(
    basePayload: {
      fullName: string;
      email: string;
      phone: string;
      operationalScope: string;
      canAttestReceipt: boolean;
      assignedProjectIds: string[];
    },
  ): Promise<void> {
    let avatarUrl: string | undefined;
    const rawFile = this.supAvatarFile();
    if (rawFile && this.fileStorage?.canUploadOverHttp()) {
      try {
        const completed = await this.fileStorage.uploadFile(rawFile, {
          category: 'VerificationEvidence',
          projectId: null,
          accessClass: 'ContractorPrivate',
        });
        avatarUrl = `/v1/files/${encodeURIComponent(completed.fileAssetId)}/download-url`;
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Failed to upload profile photo.';
        this.formError.set(msg);
        return;
      }
    }

    const result = await this.staffService.registerSupervisorAsync({
      ...basePayload,
      ...(avatarUrl ? { avatarUrl } : {}),
    });
    this.applyRegisterResult(result, basePayload.assignedProjectIds.length);
  }

  private applyRegisterResult(
    result: { ok: boolean; data?: { supervisor: SupervisorAccount; token: string; deliveryStatus: 'Delivered'; activationUrl?: string }; error?: string },
    assignedProjectCount: number,
  ): void {
    if (result.ok && result.data) {
      this.registerDrawerOpen.set(false);
      this.copiedActivationLink.set(false);
      this.dispatchedNotice.set({
        fullName: result.data.supervisor.fullName,
        email: result.data.supervisor.email,
        deliveryStatus: result.data.deliveryStatus,
        assignedProjectCount,
        message: this.i18n.t('staff.inviteDispatchedMsg', { email: result.data.supervisor.email }),
        invitationToken: result.data.token,
        activationUrl: result.data.activationUrl,
      });
      this.successMessage.set(
        assignedProjectCount > 0
          ? this.i18n.t('staff.registerSuccessMsg', {
              name: result.data.supervisor.fullName,
              count: assignedProjectCount,
            })
          : this.i18n.t('staff.registerSuccessNoProjectsMsg', {
              name: result.data.supervisor.fullName,
            }),
      );
    } else {
      this.formError.set(result.error ?? this.i18n.t('staff.registerErrorDefault'));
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

  cancelPendingInvite(invitationId: string, email: string): void {
    this.errorMessage.set(null);
    this.successMessage.set(null);
    void this.staffService.cancelInvitationAsync(invitationId).then((res) => {
      if (res.ok) {
        this.successMessage.set(`Cancelled pending invitation for ${email}.`);
      } else {
        this.errorMessage.set(res.error ?? 'Could not cancel pending invitation.');
      }
    });
  }

  private applyResendResult(
    result: { ok: boolean; data?: { deliveryStatus: 'Delivered'; message: string; activationUrl?: string }; error?: string },
    supervisorId: string,
    fullName: string,
    email: string,
  ): void {
    if (result.ok && result.data) {
      this.copiedActivationLink.set(false);
      this.dispatchedNotice.set({
        fullName,
        email,
        deliveryStatus: result.data.deliveryStatus,
        assignedProjectCount: this.staffService.activeAssignmentCountForUser(supervisorId),
        message: this.i18n.t('staff.resendMessage', { email }),
        activationUrl: result.data.activationUrl,
      });
      this.successMessage.set(this.i18n.t('staff.resendSuccess', { email }));
    } else {
      this.errorMessage.set(result.error ?? this.i18n.t('staff.resendErrorDefault'));
    }
  }

  // --- Revoke Active Supervisor Access (Contractor PM Tenant Admin Control) ---
  openRevokeSupervisorModal(sup: SupervisorAccount): void {
    this.errorMessage.set(null);
    this.revokeTargetSupervisor.set(sup);
  }

  closeRevokeSupervisorModal(): void {
    this.revokeTargetSupervisor.set(null);
  }

  confirmRevokeSupervisor(reason: string): void {
    const sup = this.revokeTargetSupervisor();
    if (!sup) return;

    this.errorMessage.set(null);
    this.successMessage.set(null);
    const targetId = sup.userId ?? sup.id;

    void this.staffService.revokeSupervisorAccessAsync(targetId, reason).then((res) => {
      if (res.ok) {
        this.successMessage.set(
          `Revoked access for ${sup.fullName}. All active sessions and project assignments have been terminated.`,
        );
        this.closeRevokeSupervisorModal();
      } else {
        this.errorMessage.set(res.error ?? 'Could not revoke supervisor access.');
      }
    });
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
      this.successMessage.set(this.i18n.t('staff.revokeSuccess'));
      this.closeRevokeModal();
    } else {
      this.errorMessage.set(result.error ?? this.i18n.t('staff.revokeErrorDefault'));
    }
  }

  clearAlerts(): void {
    this.successMessage.set(null);
    this.errorMessage.set(null);
  }
}

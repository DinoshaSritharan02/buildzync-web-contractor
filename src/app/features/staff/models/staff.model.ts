/**
 * BuildZync Construction Collaboration Platform
 * Feature: Contractor Staff Management (CON-SCR-013)
 * Use Cases: CON-UC-025, CON-UC-026, CON-UC-027
 */

import { UserRole } from '../../../core/auth/auth.models';

export type StaffAccountStatus =
  | 'InvitationPending'
  | 'Active'
  | 'Expired'
  | 'Revoked'
  | 'Disabled';

export type StaffAssignmentStatus =
  | 'Active'
  | 'PendingActivation'
  | 'Revoked';

export interface SupervisorAccount {
  id: string;
  orgId: string;
  userId?: string;
  fullName: string;
  email: string;
  phone: string;
  role: UserRole.SiteSupervisor | UserRole.SiteEngineer;
  accountStatus: StaffAccountStatus;
  assignedProjectIds: string[];
  mustChangePassword: boolean;
  lastLoginAt: string | null;
  invitedAt: string;
  invitedByPmName: string;
  invitationToken?: string;
  invitationDeliveryStatus?: 'Pending' | 'Delivered' | 'Failed';
  avatarUrl?: string;
}

export interface StaffAssignment {
  id: string;
  orgId: string;
  userId: string;
  userName: string;
  userEmail: string;
  projectId: string;
  projectTitle: string;
  projectDistrict: string;
  role: UserRole.SiteSupervisor | UserRole.SiteEngineer;
  packageScope: string;
  canAttestReceipt: boolean;
  status: StaffAssignmentStatus;
  assignedAt: string;
  revokedAt?: string | null;
  revokedBy?: string | null;
  revokedReason?: string | null;
}

export interface OperationalScopePreset {
  id: string;
  name: string;
  description: string;
  canAttestReceipt: boolean;
}

export const OPERATIONAL_SCOPE_PRESETS: OperationalScopePreset[] = [
  {
    id: 'full-execution',
    name: 'Full Site Execution',
    description: 'Attendance, Tasks, Daily Reports & Gate GRNs (No Budget Visibility)',
    canAttestReceipt: true,
  },
  {
    id: 'attendance-reports',
    name: 'Attendance & Daily Reports Only',
    description: 'Workforce roll call, muster verification & daily diaries only',
    canAttestReceipt: false,
  },
  {
    id: 'materials-gate',
    name: 'Material Gate Receipts & Quality Checks',
    description: 'Physical gate delivery docket attestation & inspection photos only',
    canAttestReceipt: true,
  },
];

export interface RegisterSupervisorDto {
  fullName: string;
  email: string;
  phone?: string;
  operationalScope: string;
  canAttestReceipt?: boolean;
  assignedProjectIds: string[];
  avatarUrl?: string;
}

export interface RevokeAssignmentDto {
  assignmentId: string;
  reason: string;
}

export interface StaffOpResult<T = void> {
  ok: boolean;
  data?: T;
  error?: string;
}

export interface DispatchedInvitationBanner {
  fullName: string;
  email: string;
  deliveryStatus: 'Pending' | 'Delivered' | 'Failed';
  assignedProjectCount: number;
  message: string;
  invitationToken?: string; // Stored purely for testing/mock activation link, never password
  activationUrl?: string;
}

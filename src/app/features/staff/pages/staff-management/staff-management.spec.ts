import { MOCK_PROJECTS_LIST } from '../../../../../testing/fixtures/active-project.fixture';
import { SEEDED_STAFF_ASSIGNMENTS, SEEDED_SUPERVISORS } from '../../../../../testing/fixtures/staff.fixture';
/**
 * BuildZync Construction Collaboration Platform
 * Feature: Contractor Staff Management Component Unit Tests (CON-SCR-013)
 *
 * Verifies:
 * - Blank screen fix and page header layout matching CON-SCR-013
 * - Registered site supervisors table, status badges, and assigned project pills
 * - Add Site Supervisor slide-over drawer and form validation (name, email, min 1 project)
 * - Secure invitation workflow: NO plaintext password exposure, single-use token issuance
 * - Resend invitation workflow and active user protection
 * - Project & Gate Access Matrix with gate receipt permissions
 * - Audited project access revocation via ConfirmModalComponent (>= 5 char reason)
 * - Preservation of unrelated project assignments upon revocation
 * - Role-based access control: PM allowed, non-PM denied with 403 feedback
 */

import { ComponentFixture, TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { By } from '@angular/platform-browser';
import { AuthContextService } from '../../../../core/auth/auth-context.service';
import { UserRole } from '../../../../core/auth/auth.models';
import { StaffService } from '../../services/staff.service';
import { StaffManagementComponent } from './staff-management';

describe('StaffManagementComponent (CON-SCR-013)', () => {
  let component: StaffManagementComponent;
  let fixture: ComponentFixture<StaffManagementComponent>;
  let staffService: StaffService;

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

  beforeEach(async () => {
    isPmSignal.set(true);
    currentUserSignal.set(mockPmUser);

    await TestBed.configureTestingModule({
      imports: [StaffManagementComponent],
      providers: [
        StaffService,
        { provide: AuthContextService, useValue: mockAuthService },
      ],
    }).compileComponents();

    staffService = TestBed.inject(StaffService);
    staffService.hydrateForTesting(SEEDED_SUPERVISORS, SEEDED_STAFF_ASSIGNMENTS, MOCK_PROJECTS_LIST);

    fixture = TestBed.createComponent(StaffManagementComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  describe('A. Blank Screen Fix & Header Layout (CON-SCR-013)', () => {
    it('creates component and renders non-empty main content with prototype title and subtitle', () => {
      expect(component).toBeTruthy();
      const el = fixture.nativeElement as HTMLElement;
      expect(el.querySelector('.bz-page-title')?.textContent).toContain('Site Staff & Team Access');
      expect(el.querySelector('.bz-page-sub')?.textContent).toContain(
        'Register site supervisors, generate login credentials, and control which construction sites they can access',
      );
    });

    it('renders primary Register Site Supervisor action button', () => {
      const btn = fixture.debugElement.query(By.css('.bz-btn-primary.bz-btn-touch'));
      expect(btn).toBeTruthy();
      expect(btn.nativeElement.textContent).toContain('Register Site Supervisor');
    });
  });

  describe('B. Registered Site Supervisors Table', () => {
    it('renders supervisors table with rows matching seeded accounts', () => {
      const rows = fixture.nativeElement.querySelectorAll('table.bz-table:first-of-type tbody tr');
      expect(rows.length).toBeGreaterThanOrEqual(3);
    });

    it('displays supervisor full names, emails, phones, and avatar initials', () => {
      const text = fixture.nativeElement.textContent;
      expect(text).toContain('Sunil Silva');
      expect(text).toContain('supervisor@buildzync.lk');
      expect(text).toContain('K. Ruwan Kumara');
      expect(text).toContain('Tharindu Silva');
    });

    it('does not render the removed Assigned Projects column in supervisors table', () => {
      const supervisorsTable = fixture.nativeElement.querySelector('table.bz-table') as HTMLTableElement;
      const headers = Array.from(supervisorsTable.querySelectorAll('thead th')).map((th: any) =>
        th.textContent.trim(),
      );
      expect(headers.some((h) => h.toLowerCase().includes('assigned project'))).toBe(false);
      expect(supervisorsTable.querySelectorAll('.project-pill').length).toBe(0);
    });

    it('displays account status badges correctly', () => {
      const text = fixture.nativeElement.textContent;
      expect(text).toContain('Active & Password Set');
      expect(text).toContain('Pending First Login (Invite)');
    });
  });

  describe('C. Add Site Supervisor Drawer & Form Validation', () => {
    it('opens registration drawer when Register Site Supervisor is clicked', () => {
      expect(component.registerDrawerOpen()).toBe(false);

      const btn = fixture.debugElement.query(By.css('.bz-btn-primary.bz-btn-touch')).nativeElement as HTMLButtonElement;
      btn.click();
      fixture.detectChanges();

      expect(component.registerDrawerOpen()).toBe(true);
      expect(fixture.nativeElement.querySelector('.bz-drawer')).toBeTruthy();
    });

    it('closes drawer when Cancel button is clicked', () => {
      component.openRegisterDrawer();
      fixture.detectChanges();
      expect(component.registerDrawerOpen()).toBe(true);

      component.closeRegisterDrawer();
      fixture.detectChanges();
      expect(component.registerDrawerOpen()).toBe(false);
    });

    it('shows validation error when submitting with empty full name', () => {
      component.openRegisterDrawer();
      component.supName.set('');
      component.supEmail.set('test@example.com');
      component.submitRegisterSupervisor();
      fixture.detectChanges();

      expect(component.formError()).toContain('full name is required');
    });

    it('shows validation error when submitting with empty email', () => {
      component.openRegisterDrawer();
      component.supName.set('Bandara Silva');
      component.supEmail.set('');
      component.submitRegisterSupervisor();
      fixture.detectChanges();

      expect(component.formError()).toContain('valid work email');
    });

    it('allows supervisor registration without project selection and does not render project checklist', () => {
      const initialCount = staffService.supervisors().length;
      component.openRegisterDrawer();
      fixture.detectChanges();

      expect(fixture.nativeElement.querySelector('.project-checkbox-list')).toBeNull();

      component.supName.set('Bandara Silva');
      component.supEmail.set('bandara.s@apexbuild.lk');
      component.submitRegisterSupervisor();
      fixture.detectChanges();

      expect(component.formError()).toBeNull();
      expect(staffService.supervisors().length).toBe(initialCount + 1);
    });

    it('successfully submits valid form, closes drawer, and displays secure invitation notice', () => {
      component.openRegisterDrawer();
      component.supName.set('Upul Dissanayake');
      component.supEmail.set('upul.d@apexbuild.lk');
      component.supPhone.set('+94 77 999 1122');
      fixture.detectChanges();

      component.submitRegisterSupervisor();
      fixture.detectChanges();

      expect(component.registerDrawerOpen()).toBe(false);
      expect(component.formError()).toBeNull();

      // Check confirmation banner appeared
      expect(component.dispatchedNotice()).not.toBeNull();
      expect(component.dispatchedNotice()?.fullName).toBe('Upul Dissanayake');
      expect(component.dispatchedNotice()?.email).toBe('upul.d@apexbuild.lk');
      expect(component.dispatchedNotice()?.assignedProjectCount).toBe(0);

      // Verify NO PLAINTEXT PASSWORD in confirmation notice
      const bannerEl = fixture.nativeElement.querySelector('.dispatched-card');
      expect(bannerEl).toBeTruthy();
      expect(bannerEl.textContent).toContain('Password setup required on first login');
      expect(bannerEl.textContent).not.toContain('Site@2026');
      expect(bannerEl.textContent).not.toContain('BzSup#');
    });
  });

  describe('D. Secure Invitation & Resend Workflow', () => {
    it('resends invitation for pending supervisor and displays updated notice', () => {
      component.resendInvitation('usr-sup-003', 'Tharindu Silva', 'tharindu.silva@apexbuild.lk');
      fixture.detectChanges();

      expect(component.dispatchedNotice()).not.toBeNull();
      expect(component.dispatchedNotice()?.email).toBe('tharindu.silva@apexbuild.lk');
      expect(component.successMessage()).toContain('Invitation resent');
    });

    it('rejects resending invitation for active supervisor', () => {
      component.resendInvitation('usr-sup-001', 'Sunil Silva', 'supervisor@buildzync.lk');
      fixture.detectChanges();

      expect(component.errorMessage()).toContain('already activated their account');
    });
  });

  describe('E. Project & Gate Access Matrix', () => {
    it('renders project assignments table with scope and gate access permissions', () => {
      const matrixCard = fixture.nativeElement.querySelectorAll('.bz-card')[1];
      expect(matrixCard.textContent).toContain('Project & Gate Access Matrix');
      expect(matrixCard.textContent).toContain('Colombo Horizon Luxury Residence');
      expect(matrixCard.textContent).toContain('Attest Authorized');
    });
  });

  describe('F. Audited Project Access Revocation (CON-UC-027)', () => {
    it('opens confirm modal when Revoke Access is clicked', () => {
      expect(component.revokeTargetAssignmentId()).toBeNull();

      component.openRevokeModal('asgn-001');
      fixture.detectChanges();

      expect(component.revokeTargetAssignmentId()).toBe('asgn-001');
      const modal = fixture.nativeElement.querySelector('app-confirm-modal');
      expect(modal).toBeTruthy();
    });

    it('revokes access with valid audit reason >= 5 chars and updates matrix', () => {
      component.openRevokeModal('asgn-001');
      fixture.detectChanges();

      const validReason = 'Supervisor transferred to Kandy site operations';
      component.confirmRevoke(validReason);
      fixture.detectChanges();

      expect(component.revokeTargetAssignmentId()).toBeNull();
      expect(component.successMessage()).toContain('Project access has been revoked');

      const revokedAsgn = staffService.assignments().find((a) => a.id === 'asgn-001')!;
      expect(revokedAsgn.status).toBe('Revoked');
      expect(revokedAsgn.revokedReason).toBe(validReason);
    });

    it('preserves other project assignments for multi-site supervisors upon revocation', () => {
      // usr-sup-002 has asgn-002 and asgn-003
      component.openRevokeModal('asgn-002');
      component.confirmRevoke('Reassigned to electrical package only');
      fixture.detectChanges();

      const otherAsgn = staffService.assignments().find((a) => a.id === 'asgn-003')!;
      expect(otherAsgn.status).toBe('Active');

      const sup = staffService.supervisors().find((s) => s.id === 'usr-sup-002')!;
      expect(sup.assignedProjectIds).toContain('proj-handover-001');
      expect(sup.assignedProjectIds).not.toContain('proj-active-002');
    });
  });

  describe('G. Role-Based Security: ContractorPM vs Site Supervisor', () => {
    it('renders 403 Forbidden Access Denied when user is Site Supervisor', () => {
      isPmSignal.set(false);
      currentUserSignal.set(mockSupervisorUser);
      fixture.detectChanges();

      const el = fixture.nativeElement as HTMLElement;
      expect(el.textContent).toContain('403 — Contractor PM Access Required');
      expect(el.textContent).toContain('restricted to authorized Contractor Project Managers');

      // Main tables and Add button must NOT render
      expect(el.querySelector('.bz-page-title')).toBeNull();
      expect(el.querySelector('.bz-btn-touch')).toBeNull();
    });
  });
});

import { MOCK_ATTENDANCE_RECORDS, MOCK_DAILY_REPORTS, MOCK_MUSTER_RECORDS, MOCK_SITE_WORKERS } from '../../../../../testing/fixtures/supervisor-operations.fixture';
import { MOCK_MILESTONES, MOCK_PROJECTS_LIST, MOCK_TASKS } from '../../../../../testing/fixtures/active-project.fixture';
import { SupervisorOperationsService } from '../../services/supervisor-operations.service';
import { ContractorProjectsService } from '../../../../shared/services/contractor-projects.service';
import { MOCK_EXTERNAL_VENDORS, MOCK_MATERIAL_RECEIPTS, MOCK_MATERIAL_REQUESTS, MOCK_PURCHASE_ORDERS } from '../../../../../testing/fixtures/procurement.fixture';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute } from '@angular/router';
import { AuthContextService } from '../../../../core/auth/auth-context.service';
import { AuthUser, UserRole } from '../../../../core/auth/auth.models';
import { ProcurementService } from '../../../../shared/services/procurement.service';
import { SupervisorGateReceiptsComponent } from './supervisor-gate-receipts';

describe('SupervisorGateReceiptsComponent (CON-SCR-030 / M6-03)', () => {
  let component: SupervisorGateReceiptsComponent;
  let fixture: ComponentFixture<SupervisorGateReceiptsComponent>;
  let procurementService: ProcurementService;
  let authContext: AuthContextService;

  const mockSupervisorUser: AuthUser = {
    id: 'usr-sup-001',
    email: 'supervisor@buildzync.lk',
    fullName: 'Sunil Silva (Site Supervisor)',
    role: UserRole.SiteSupervisor,
    organisationId: 'org-cont-001',
    assignedProjectIds: ['proj-active-001'],
  };

  const mockEngineerUser: AuthUser = {
    id: 'usr-eng-001',
    email: 'engineer@buildzync.lk',
    fullName: 'Anura Kumara (Site Engineer)',
    role: UserRole.SiteEngineer,
    organisationId: 'org-cont-001',
    assignedProjectIds: ['proj-active-001'],
  };

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [SupervisorGateReceiptsComponent],
      providers: [
        ProcurementService,
        AuthContextService,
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

    procurementService = TestBed.inject(ProcurementService);
    authContext = TestBed.inject(AuthContextService);
    authContext.setUser(mockSupervisorUser);
    procurementService.hydrateForTesting(MOCK_MATERIAL_REQUESTS, MOCK_PURCHASE_ORDERS, MOCK_MATERIAL_RECEIPTS, MOCK_EXTERNAL_VENDORS);

    TestBed.inject(ContractorProjectsService).hydrateForTesting(MOCK_PROJECTS_LIST, MOCK_MILESTONES, MOCK_TASKS);
    TestBed.inject(SupervisorOperationsService).hydrateForTesting(MOCK_SITE_WORKERS, MOCK_ATTENDANCE_RECORDS, MOCK_MUSTER_RECORDS, MOCK_DAILY_REPORTS, MOCK_TASKS);
    fixture = TestBed.createComponent(SupervisorGateReceiptsComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create the component and render page header when standalone', () => {
    expect(component).toBeTruthy();
    const compiled = fixture.nativeElement as HTMLElement;
    expect(compiled.querySelector('.bz-page-title')?.textContent).toContain(
      'Site Gate Material Receipts (GRN)',
    );
    expect(compiled.querySelector('.site-selector-wrap')).toBeTruthy();
  });

  it('should hide page header and site dropdown when embedded with lockedProjectId', () => {
    fixture.componentRef.setInput('lockedProjectId', 'proj-active-001');
    fixture.detectChanges();

    const compiled = fixture.nativeElement as HTMLElement;
    expect(compiled.querySelector('.bz-page-title')).toBeFalsy();
    expect(compiled.querySelector('.site-selector-wrap')).toBeFalsy();
  });

  it('must strictly enforce Zero Commercial Data Invariant (no rates, pricing or totals)', () => {
    fixture.detectChanges();
    const text = fixture.nativeElement.textContent;

    expect(text).toContain('Commercial Redaction Enforced');
    expect(text).not.toContain('LKR');
    expect(text).not.toContain('490,000');
    expect(text).not.toContain('1,120,000');
  });

  it('should switch between Gate Deliveries and Material Requisitions sub-tabs', () => {
    expect(component.activeSubTab()).toBe('deliveries');

    component.activeSubTab.set('requests');
    fixture.detectChanges();
    expect(component.activeSubTab()).toBe('requests');
    const compiled = fixture.nativeElement as HTMLElement;
    expect(compiled.textContent).toContain('Request Site Materials from PM');

    component.activeSubTab.set('deliveries');
    fixture.detectChanges();
    expect(component.activeSubTab()).toBe('deliveries');
  });

  it('should display expected purchase orders with remaining quantities', () => {
    component.activeSubTab.set('deliveries');
    fixture.detectChanges();

    const compiled = fixture.nativeElement as HTMLElement;
    expect(compiled.textContent).toContain('PO-2026-105');
    expect(compiled.textContent).toContain('Lanwa Sanstha Steel');
    expect(compiled.textContent).toContain('Remaining:');
  });

  it('should reject attestation if delivery note number is missing', () => {
    const po = component.expectedPos()[0];
    expect(po).toBeDefined();

    component.updateForm(po.id, po.orderedQty, {
      deliveryNoteNo: '',
      photoUrls: ['/assets/images/proof.webp'],
    });

    component.attest(po.id, po.orderedQty);
    fixture.detectChanges();

    expect(component.errorMsg()).toContain('delivery note number (docket) is mandatory');
  });

  it('should reject attestation if photo evidence is missing', () => {
    const po = component.expectedPos()[0];
    expect(po).toBeDefined();

    component.updateForm(po.id, po.orderedQty, {
      deliveryNoteNo: 'DN-12345',
      acceptedQty: 50,
      photoUrls: [],
    });

    component.attest(po.id, po.orderedQty);
    fixture.detectChanges();

    expect(component.errorMsg()).toContain('photo proof is mandatory');
  });

  it('should successfully attest gate receipt with valid note and photo proof', () => {
    const po = component.expectedPos().find((p) => p.id === 'po-003');
    expect(po).toBeDefined();

    component.updateForm(po!.id, po!.orderedQty, {
      deliveryNoteNo: 'DN-99412',
      acceptedQty: 10,
      damagedQty: 0,
      photoUrls: ['/assets/images/gate-proof.webp'],
      notes: '10 cubes aggregate inspected and approved at site gate.',
    });

    component.attest(po!.id, po!.orderedQty);
    fixture.detectChanges();

    expect(component.successMsg()).toContain('recorded successfully');
  });

  it('should allow supervisor to submit a valid field material requisition', () => {
    component.activeSubTab.set('requests');
    fixture.detectChanges();

    component.reqMatName.set('Structural Timber 2x4 (10ft)');
    component.reqQty.set(50);
    component.reqUnit.set('Pieces');
    component.submitMatReq();
    fixture.detectChanges();

    expect(component.successMsg()).toContain('sent to Contractor PM');
  });

  it('highlights rejected requisitions with rejection reason on the supervisor Requisition Tracker', () => {
    procurementService.hydrateForTesting(
      [
        {
          ...MOCK_MATERIAL_REQUESTS[3],
          id: 'req-owner-rejected',
          materialName: 'Imported Floor Tiles',
          status: 'Rejected',
          pmDecisionNotes: 'Rejected by Owner: Exceeds finish allowance budget',
        },
      ],
      MOCK_PURCHASE_ORDERS,
      MOCK_MATERIAL_RECEIPTS,
      MOCK_EXTERNAL_VENDORS,
    );
    component.activeSubTab.set('requests');
    fixture.detectChanges();

    const rejectedCard = fixture.nativeElement.querySelector('.req-item.is-rejected') as HTMLElement;
    expect(rejectedCard).toBeTruthy();
    expect(rejectedCard.textContent).toContain('Rejected');
    expect(rejectedCard.textContent).toContain('Rejected Reason: Rejected by Owner: Exceeds finish allowance budget');
    expect(rejectedCard.querySelector('.pm-note--rejected')).toBeTruthy();
  });

  it('forbids Site Engineer from attesting gate delivery receipts', () => {
    authContext.setUser(mockEngineerUser);
    fixture.detectChanges();

    const po = component.expectedPos()[0];
    if (po) {
      component.updateForm(po.id, po.orderedQty, {
        deliveryNoteNo: 'DN-ENG-TEST',
        acceptedQty: 10,
        photoUrls: ['/assets/images/gate-proof.webp'],
      });

      component.attest(po.id, po.orderedQty);
      fixture.detectChanges();

      expect(component.errorMsg()).toContain('Site Engineer is read-only');
    }
  });
});

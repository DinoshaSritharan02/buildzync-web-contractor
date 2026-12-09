import { CommonModule } from '@angular/common';
import { Component, OnInit, computed, effect, inject, input, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute } from '@angular/router';
import { AuthContextService } from '../../../../core/auth/auth-context.service';
import { I18nService } from '../../../../core/i18n/i18n.service';
import { TranslatePipe } from '../../../../core/i18n/translate.pipe';
import { BzIconComponent } from '../../../../shared/components/bz-icon/bz-icon';
import { ImageUploadDropzoneComponent } from '../../../../shared/components/image-upload-dropzone/image-upload-dropzone';
import { StateFeedbackComponent } from '../../../../shared/components/state-feedback/state-feedback';
import { StatusBadgeComponent } from '../../../../shared/components/status-badge/status-badge';
import {
  ExternalPurchaseOrder,
  MaterialReceipt,
  MaterialRequest,
} from '../../../../shared/models/procurement.model';
import { Project, ProjectTask } from '../../../../shared/models/project.model';
import { ContractorProjectsService } from '../../../../shared/services/contractor-projects.service';
import { ProcurementService } from '../../../../shared/services/procurement.service';
import { SupervisorOperationsService } from '../../services/supervisor-operations.service';

export interface GateDeliveryFormState {
  deliveryNoteNo: string;
  acceptedQty: number;
  damagedQty: number;
  photoUrls: string[];
  notes: string;
}

@Component({
  selector: 'app-supervisor-gate-receipts',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    BzIconComponent,
    StatusBadgeComponent,
    ImageUploadDropzoneComponent,
    StateFeedbackComponent,
    TranslatePipe,
  ],
  templateUrl: './supervisor-gate-receipts.html',
  styleUrls: ['./supervisor-gate-receipts.scss'],
})
export class SupervisorGateReceiptsComponent implements OnInit {
  readonly lockedProjectId = input<string | null>(null);
  readonly lockedTaskId = input<string | null>(null);

  private readonly procurementService = inject(ProcurementService);
  private readonly projectsService = inject(ContractorProjectsService);
  private readonly opsService = inject(SupervisorOperationsService);
  private readonly auth = inject(AuthContextService);
  private readonly route = inject(ActivatedRoute);
  private readonly i18n = inject(I18nService);

  constructor() {
    effect(() => {
      const err = this.procurementService.lastError();
      if (err) {
        this.errorMsg.set(err);
      }
    });
  }

  readonly activeSubTab = signal<'deliveries' | 'requests'>('deliveries');
  readonly siteFilter = signal<string>('ALL');
  readonly errorMsg = signal<string | null>(null);
  readonly successMsg = signal<string | null>(null);
  readonly isLoading = computed(
    () => this.projectsService.isLoading() || this.opsService.isLoading(),
  );
  readonly loadError = computed(
    () => this.projectsService.error() || this.opsService.loadError(),
  );
  readonly skeletonSlots = [1, 2] as const;

  retryLoad(): void {
    this.projectsService.loadProjects().subscribe((list) => {
      const target = list.find((p) => this.auth.hasProjectAccess(p.id));
      if (target) {
        this.opsService.loadProjectOperations(target.id);
      }
    });
  }

  // Forms per PO id
  private readonly forms: Record<string, GateDeliveryFormState> = {};

  // Field Requisition Form State
  reqProjId = signal<string>('proj-active-001');
  reqTaskId = signal<string>('');
  reqMatName = signal<string>('');
  reqQty = signal<number>(20);
  reqUnit = signal<string>('Bags');
  reqNeedByDate = signal<string>(new Date().toISOString().slice(0, 10));
  reqNotes = signal<string>('');
  reqRequiresOwnerSelection = signal<boolean>(false);

  readonly currentUser = computed(() => this.auth.currentUser());

  readonly assignedProjects = computed<Project[]>(() => {
    const user = this.currentUser();
    if (!user) return [];
    const assignedIds = new Set(user.assignedProjectIds);
    return this.projectsService.projects().filter((p) => assignedIds.has(p.id));
  });

  readonly effectiveSiteFilter = computed<string>(() => {
    return this.lockedProjectId() || this.siteFilter();
  });

  readonly expectedPos = computed<ExternalPurchaseOrder[]>(() => {
    const sf = this.effectiveSiteFilter();
    const user = this.currentUser();
    const assignedIds = new Set(user?.assignedProjectIds || []);

    return this.procurementService
      .purchaseOrders()
      .filter((po) => assignedIds.has(po.projectId) && po.status !== 'Delivered' && po.status !== 'Closed')
      .filter((po) => sf === 'ALL' || po.projectId === sf);
  });

  readonly receipts = computed<MaterialReceipt[]>(() => {
    const sf = this.effectiveSiteFilter();
    const user = this.currentUser();
    const assignedIds = new Set(user?.assignedProjectIds || []);

    return this.procurementService
      .materialReceipts()
      .filter((r) => assignedIds.has(r.projectId))
      .filter((r) => sf === 'ALL' || r.projectId === sf);
  });

  readonly matReqs = computed<MaterialRequest[]>(() => {
    const sf = this.effectiveSiteFilter();
    const tid = this.lockedTaskId();
    const user = this.currentUser();
    const assignedIds = new Set(user?.assignedProjectIds || []);

    return this.procurementService
      .materialRequests()
      .filter((m) => assignedIds.has(m.projectId))
      .filter((m) => sf === 'ALL' || m.projectId === sf)
      .filter((m) => !tid || !m.taskId || m.taskId === tid);
  });

  readonly activeLockedTask = computed<ProjectTask | null>(() => {
    const tid = this.lockedTaskId();
    return tid ? this.opsService.tasks().find((t) => t.id === tid) ?? null : null;
  });

  readonly tasksForReqProj = computed<ProjectTask[]>(() => {
    const pid = this.lockedProjectId() || this.reqProjId() || this.assignedProjects()[0]?.id || '';
    return this.opsService.tasks().filter((t) => t.projectId === pid);
  });

  ngOnInit(): void {
    const siteQuery = this.route.snapshot.queryParamMap.get('site');
    if (siteQuery) {
      this.siteFilter.set(siteQuery);
      this.reqProjId.set(siteQuery);
    } else if (this.lockedProjectId()) {
      this.reqProjId.set(this.lockedProjectId()!);
    } else if (this.assignedProjects().length > 0) {
      this.reqProjId.set(this.assignedProjects()[0].id);
    }

    const initialProj = this.lockedProjectId() || (siteQuery && siteQuery !== 'ALL' ? siteQuery : '');
    if (initialProj) {
      this.procurementService.loadProjectProcurement(initialProj);
      this.opsService.loadProjectOperations(initialProj);
    }

    this.projectsService.loadProjects().subscribe((list) => {
      const accessible = list.filter((p) => this.auth.hasProjectAccess(p.id));
      const pid = this.lockedProjectId() || (siteQuery && siteQuery !== 'ALL' ? siteQuery : accessible[0]?.id);
      if (pid && !this.lockedProjectId() && !siteQuery) {
        this.reqProjId.set(pid);
      }
      if (this.lockedProjectId() || (siteQuery && siteQuery !== 'ALL')) {
        if (pid) {
          this.procurementService.loadProjectProcurement(pid);
          this.opsService.loadProjectOperations(pid);
        }
      } else {
        for (const p of accessible) {
          this.procurementService.loadProjectProcurement(p.id);
          this.opsService.loadProjectOperations(p.id);
        }
      }
    });
  }

  milestoneTitleForTask(projectId: string, milestoneId?: string): string {
    if (!milestoneId) return '';
    return (
      this.projectsService
        .getMilestonesForProject(projectId)
        .find((m) => m.id === milestoneId)?.title || ''
    );
  }

  projectTitle(projectId: string): string {
    const p = this.projectsService.projects().find((proj) => proj.id === projectId);
    return p ? p.name : this.i18n.t('supReceipts.fallbackSiteName');
  }

  receivedForPo(poId: string): number {
    return this.procurementService.getReceivedQtyForPo(poId);
  }

  remainingForPo(poId: string, orderedQty: number): number {
    return this.procurementService.getRemainingQtyForPo(poId, orderedQty);
  }

  formFor(poId: string, orderedQty: number): GateDeliveryFormState {
    if (!this.forms[poId]) {
      this.forms[poId] = {
        deliveryNoteNo: '',
        acceptedQty: this.remainingForPo(poId, orderedQty) || orderedQty,
        damagedQty: 0,
        photoUrls: [],
        notes: '',
      };
    }
    return this.forms[poId];
  }

  updateForm(poId: string, orderedQty: number, patch: Partial<GateDeliveryFormState>): void {
    const current = this.formFor(poId, orderedQty);
    this.forms[poId] = { ...current, ...patch };
  }

  attest(poId: string, orderedQty: number): void {
    this.errorMsg.set(null);
    this.successMsg.set(null);

    const f = this.formFor(poId, orderedQty);

    if (!f.deliveryNoteNo || !f.deliveryNoteNo.trim()) {
      this.errorMsg.set(this.i18n.t('supReceipts.errDocketRequired'));
      return;
    }

    if ((Number(f.acceptedQty) || 0) + (Number(f.damagedQty) || 0) <= 0) {
      this.errorMsg.set(this.i18n.t('supReceipts.errPositiveQty'));
      return;
    }

    if (!f.photoUrls || f.photoUrls.length === 0) {
      this.errorMsg.set(this.i18n.t('supReceipts.errPhotoRequired'));
      return;
    }

    const res = this.procurementService.attestGateReceipt({
      poId,
      deliveryNoteNo: f.deliveryNoteNo.trim(),
      acceptedQty: Number(f.acceptedQty) || 0,
      damagedQty: Number(f.damagedQty) || 0,
      rejectedQty: 0,
      photoUrls: f.photoUrls,
      notes: f.notes.trim() || undefined,
    });

    if (res.ok && res.data) {
      this.successMsg.set(
        this.i18n.t('supReceipts.msgAttestSuccess', {
          po: res.data.poNumber,
          docket: res.data.deliveryNoteNo,
        }),
      );
      delete this.forms[poId];
    } else {
      this.errorMsg.set(res.error || this.i18n.t('supReceipts.errAttestFailed'));
    }
  }

  submitMatReq(): void {
    this.errorMsg.set(null);
    this.successMsg.set(null);

    const projId = this.lockedProjectId() || this.reqProjId() || this.assignedProjects()[0]?.id;
    if (!projId) {
      this.errorMsg.set(this.i18n.t('supReceipts.errSelectSite'));
      return;
    }

    if (!this.reqMatName().trim()) {
      this.errorMsg.set(this.i18n.t('supReceipts.errMatRequired'));
      return;
    }

    if (this.reqQty() <= 0) {
      this.errorMsg.set(this.i18n.t('supReceipts.errReqQtyPositive'));
      return;
    }

    const res = this.procurementService.createMaterialRequest({
      projectId: projId,
      taskId: this.lockedTaskId() || this.reqTaskId() || undefined,
      materialName: this.reqMatName().trim(),
      specification: this.reqNotes().trim() || 'SLS Standard Construction Grade',
      unit: this.reqUnit().trim() || 'Units',
      requestedQty: Number(this.reqQty()),
      needByDate: this.reqNeedByDate(),
      requiresOwnerSelection: this.reqRequiresOwnerSelection(),
    });

    if (res.ok && res.data) {
      this.successMsg.set(
        this.i18n.t('supReceipts.msgReqSuccess', {
          mat: res.data.materialName,
          qty: res.data.requestedQty,
          unit: res.data.unit,
        }),
      );
      this.reqMatName.set('');
      this.reqNotes.set('');
      this.reqRequiresOwnerSelection.set(false);
    } else {
      this.errorMsg.set(res.error || this.i18n.t('supReceipts.errReqFailed'));
    }
  }

  formatDate(dateStr: string): string {
    if (!dateStr) return '—';
    try {
      const d = new Date(dateStr);
      return d.toLocaleDateString('en-GB', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
      });
    } catch {
      return dateStr;
    }
  }
}

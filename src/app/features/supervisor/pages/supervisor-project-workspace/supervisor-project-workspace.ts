import { CommonModule } from '@angular/common';
import { Component, computed, inject, OnInit, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { AuthContextService } from '../../../../core/auth/auth-context.service';
import { formatDateShort } from '../../../../core/formatters';
import { BzIconComponent } from '../../../../shared/components/bz-icon/bz-icon';
import { StatusBadgeComponent } from '../../../../shared/components/status-badge/status-badge';
import { DualProgressBarComponent } from '../../../../shared/components/svg-charts/dual-progress-bar';
import {
  MOCK_ACTIVE_PROJECT,
  MOCK_PROJECTS_LIST,
} from '../../../../shared/fixtures/active-project.fixture';
import { Project, ProjectTask } from '../../../../shared/models/project.model';
import { TaskEvidenceModalComponent } from '../../components/task-evidence-modal/task-evidence-modal';
import { SupervisorAttendanceComponent } from '../supervisor-attendance/supervisor-attendance';
import { SupervisorDailyReportsComponent } from '../supervisor-daily-reports/supervisor-daily-reports';
import { SupervisorGateReceiptsComponent } from '../supervisor-gate-receipts/supervisor-gate-receipts';
import { SupervisorDrawingsComponent } from '../supervisor-drawings/supervisor-drawings';
import { SupervisorOperationsService } from '../../services/supervisor-operations.service';
import { CommunicationService } from '../../../../shared/services/communication.service';

export type SupervisorWorkspaceTab =
  | 'tasks'
  | 'attendance'
  | 'reports'
  | 'receipts'
  | 'drawings'
  | 'chat';

export interface SiteAttendanceRecord {
  id: string;
  trade: string;
  headcount: number;
  shift: string;
  supervisorInCharge: string;
  status: 'Checked-In' | 'Late' | 'Standby';
}

export interface GateMaterialReceipt {
  id: string;
  docketNumber: string;
  supplier: string;
  material: string;
  quantity: string;
  vehicleNumber: string;
  timeReceived: string;
  inspectedBy: string;
}

export interface ApprovedDrawing {
  id: string;
  drawingNumber: string;
  title: string;
  discipline: 'Structural' | 'Architectural' | 'MEP';
  revision: string;
  status: 'APPROVED FOR CONSTRUCTION';
  dateIssued: string;
}

export interface SiteDirectiveMessage {
  id: string;
  sender: string;
  role: string;
  time: string;
  message: string;
}

@Component({
  selector: 'app-supervisor-project-workspace',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    RouterLink,
    BzIconComponent,
    StatusBadgeComponent,
    DualProgressBarComponent,
    SupervisorAttendanceComponent,
    SupervisorDailyReportsComponent,
    SupervisorGateReceiptsComponent,
    SupervisorDrawingsComponent,
    TaskEvidenceModalComponent,
  ],
  templateUrl: './supervisor-project-workspace.html',
  styleUrls: ['./supervisor-project-workspace.scss'],
})
export class SupervisorProjectWorkspaceComponent implements OnInit {
  public readonly auth = inject(AuthContextService);
  public readonly opsService = inject(SupervisorOperationsService);
  public readonly commsService = inject(CommunicationService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);

  public readonly projectId = signal<string>('proj-active-001');
  public readonly activeTab = signal<SupervisorWorkspaceTab>('tasks');
  public readonly project = signal<Project | null>(MOCK_ACTIVE_PROJECT);
  public readonly tasks = computed(() => this.opsService.tasks());

  // Field Blocker Dialog State
  public readonly blockerModalOpen = signal<boolean>(false);
  public readonly activeBlockerTaskId = signal<string | null>(null);
  public readonly selectedBlockerCategory = signal<
    'Material Delay' | 'Weather Interruption' | 'Drawing Clarification' | 'Labour Shortage' | 'Safety Concern'
  >('Material Delay');
  public readonly blockerReasonText = signal<string>('');

  // Evidence & Completion Modal State (M5-08)
  public readonly evidenceModalOpen = signal<boolean>(false);
  public readonly activeEvidenceTask = signal<ProjectTask | null>(null);
  public readonly feedbackMessage = signal<string | null>(null);

  // Photo Lightbox State
  public readonly lightboxUrl = signal<string | null>(null);
  public readonly lightboxCaption = signal<string>('');

  // Daily Site Mock Records (Zero Commercial Exposure)
  public readonly attendanceRecords = signal<SiteAttendanceRecord[]>([
    {
      id: 'att-1',
      trade: 'Reinforcement & Bar Bending',
      headcount: 6,
      shift: '07:30 - 17:00 (Day)',
      supervisorInCharge: 'Sunil Perera',
      status: 'Checked-In',
    },
    {
      id: 'att-2',
      trade: 'Formwork & Shuttering',
      headcount: 5,
      shift: '07:30 - 17:00 (Day)',
      supervisorInCharge: 'Sunil Perera',
      status: 'Checked-In',
    },
    {
      id: 'att-3',
      trade: 'Ready-Mix Concrete Gang',
      headcount: 4,
      shift: '08:00 - 18:00 (Pour Shift)',
      supervisorInCharge: 'Sunil Perera',
      status: 'Checked-In',
    },
    {
      id: 'att-4',
      trade: 'Site Safety & Logistics',
      headcount: 3,
      shift: '07:00 - 17:30 (Day)',
      supervisorInCharge: 'Sunil Perera',
      status: 'Checked-In',
    },
  ]);

  public readonly materialReceipts = signal<GateMaterialReceipt[]>([
    {
      id: 'grn-001',
      docketNumber: 'GRN-2026-0881',
      supplier: 'Tokyo Super Cement Lanka PLC',
      material: 'Portland Pozzolana Cement (50kg bags)',
      quantity: '400 Bags',
      vehicleNumber: 'WP-DA-4891',
      timeReceived: '08:45 AM Today',
      inspectedBy: 'Sunil Perera',
    },
    {
      id: 'grn-002',
      docketNumber: 'GRN-2026-0882',
      supplier: 'Melwire Rolling Mills',
      material: 'RB500 High-Yield Deformed Rebar (16mm)',
      quantity: '4.5 Metric Tonnes',
      vehicleNumber: 'WP-LI-2204',
      timeReceived: '11:15 AM Today',
      inspectedBy: 'Sunil Perera',
    },
  ]);

  public readonly approvedDrawings = signal<ApprovedDrawing[]>([
    {
      id: 'dwg-01',
      drawingNumber: 'STR-F-102-REV-C',
      title: 'First Floor Suspended Slab Reinforcement Layout',
      discipline: 'Structural',
      revision: 'Rev C',
      status: 'APPROVED FOR CONSTRUCTION',
      dateIssued: '2026-02-10',
    },
    {
      id: 'dwg-02',
      drawingNumber: 'ARC-GF-004-REV-B',
      title: 'Ground Floor Setting Out & Brickwork Details',
      discipline: 'Architectural',
      revision: 'Rev B',
      status: 'APPROVED FOR CONSTRUCTION',
      dateIssued: '2026-01-20',
    },
    {
      id: 'dwg-03',
      drawingNumber: 'MEP-DR-01-REV-A',
      title: 'Ground Floor Under-Slab Drainage & Soil Pipe Layout',
      discipline: 'MEP',
      revision: 'Rev A',
      status: 'APPROVED FOR CONSTRUCTION',
      dateIssued: '2026-02-05',
    },
  ]);

  public readonly directives = signal<SiteDirectiveMessage[]>([
    {
      id: 'dir-1',
      sender: 'Eng. Dilshan Wijesinghe',
      role: 'Project Manager',
      time: '08:00 AM Today',
      message:
        'Please verify rebar cover blocks for the beam B12 before the 2:00 PM ready-mix batch arrives. Ensure slump test is performed on-site.',
    },
    {
      id: 'dir-2',
      sender: 'Sunil Perera',
      role: 'Site Supervisor',
      time: '09:30 AM Today',
      message:
        'Cover blocks verified and tied. Slump cone and 6 test cube moulds are prepared at the gate testing zone.',
    },
  ]);

  public readonly newDirectiveText = signal<string>('');

  // Authorization and Project Scope Check
  public readonly isSupervisor = computed(() => this.auth.isSupervisor());
  public readonly hasAccess = computed(() => {
    const pid = this.projectId();
    return this.auth.hasProjectAccess(pid);
  });

  public readonly projectTasks = computed<ProjectTask[]>(() => {
    const pid = this.projectId();
    return this.tasks().filter((t) => t.projectId === pid);
  });

  public readonly openTasksCount = computed(() => {
    return this.projectTasks().filter((t) => t.status !== 'Completed').length;
  });

  public readonly blockedTasksCount = computed(() => {
    return this.projectTasks().filter((t) => t.status === 'Blocked').length;
  });

  public readonly totalAttendanceHeadcount = computed(() => {
    return this.attendanceRecords().reduce((sum, r) => sum + r.headcount, 0);
  });

  ngOnInit(): void {
    const idParam = this.route.snapshot.paramMap.get('projectId');
    if (idParam) {
      this.projectId.set(idParam);
      const found = MOCK_PROJECTS_LIST.find((p) => p.id === idParam);
      this.project.set(found || null);
    }

    const tabParam = this.route.snapshot.queryParamMap.get('tab') as SupervisorWorkspaceTab;
    if (tabParam && this.isValidTab(tabParam)) {
      this.activeTab.set(tabParam);
    }
  }

  public setTab(tab: SupervisorWorkspaceTab): void {
    this.activeTab.set(tab);
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { tab },
      queryParamsHandling: 'merge',
    });
  }

  public isValidTab(tab: string): tab is SupervisorWorkspaceTab {
    return ['tasks', 'attendance', 'reports', 'receipts', 'drawings', 'chat'].includes(tab);
  }

  public acknowledgeTask(taskId: string): void {
    const user = this.auth.currentUser();
    this.opsService.acknowledgeTask(taskId, user?.fullName || 'Site Supervisor');
  }

  public openBlockerModal(taskId: string): void {
    this.activeBlockerTaskId.set(taskId);
    this.blockerReasonText.set('');
    this.selectedBlockerCategory.set('Material Delay');
    this.blockerModalOpen.set(true);
  }

  public closeBlockerModal(): void {
    this.blockerModalOpen.set(false);
    this.activeBlockerTaskId.set(null);
  }

  public submitBlocker(): void {
    const taskId = this.activeBlockerTaskId();
    const reason = this.blockerReasonText().trim();
    if (!taskId || !reason) {
      return;
    }

    this.opsService.flagBlocker(taskId, this.selectedBlockerCategory(), reason);
    this.closeBlockerModal();
  }

  public resolveBlocker(taskId: string): void {
    this.opsService.resolveBlocker(taskId);
  }

  public completeTask(taskId: string): void {
    const t = this.projectTasks().find((item) => item.id === taskId);
    if (t) {
      this.openEvidenceModal(t);
    }
  }

  public openEvidenceModal(task: ProjectTask): void {
    this.activeEvidenceTask.set(task);
    this.evidenceModalOpen.set(true);
  }

  public closeEvidenceModal(): void {
    this.evidenceModalOpen.set(false);
    this.activeEvidenceTask.set(null);
  }

  public onEvidenceSubmitted(updatedTask: ProjectTask): void {
    this.closeEvidenceModal();
    this.feedbackMessage.set(`Task "${updatedTask.title}" evidence submitted. Awaiting PM verification.`);
    setTimeout(() => this.feedbackMessage.set(null), 5000);
  }

  public openLightbox(url: string, caption?: string): void {
    this.lightboxUrl.set(url);
    this.lightboxCaption.set(caption || 'Task Evidence Photo');
  }

  public closeLightbox(): void {
    this.lightboxUrl.set(null);
    this.lightboxCaption.set('');
  }

  public postDirectiveMessage(): void {
    const msg = this.newDirectiveText().trim();
    if (!msg) return;

    const user = this.auth.currentUser();
    const newMsg: SiteDirectiveMessage = {
      id: `dir-${Date.now()}`,
      sender: user?.fullName || 'Site Supervisor',
      role: 'Site Supervisor',
      time: 'Just now',
      message: msg,
    };

    this.directives.update((list) => [...list, newMsg]);
    this.commsService.sendMessage({
      projectId: this.projectId(),
      channel: 'InternalTeam',
      text: msg,
    });
    this.newDirectiveText.set('');
  }

  public formatDate(iso: string): string {
    return formatDateShort(iso);
  }
}

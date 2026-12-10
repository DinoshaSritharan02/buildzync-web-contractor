import { CommonModule } from '@angular/common';
import { Component, computed, inject, OnInit, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { AuthContextService } from '../../../../core/auth/auth-context.service';
import { formatDateShort, formatLkr, formatLkrCompact } from '../../../../core/formatters';
import { TranslatePipe } from '../../../../core/i18n/translate.pipe';
import { BzIconComponent } from '../../../../shared/components/bz-icon/bz-icon';
import { StateFeedbackComponent } from '../../../../shared/components/state-feedback/state-feedback';
import { StatusBadgeComponent } from '../../../../shared/components/status-badge/status-badge';
import { DualProgressBarComponent } from '../../../../shared/components/svg-charts/dual-progress-bar';
import { ContractorProjectsService } from '../../../../shared/services/contractor-projects.service';
import { Project } from '../../../../shared/models/project.model';

export type PortfolioFilter = 'ALL' | 'ACTIVE' | 'PRIVATE' | 'HANDOVER';

@Component({
  selector: 'app-projects-portfolio',
  standalone: true,
  imports: [
    CommonModule,
    RouterLink,
    FormsModule,
    BzIconComponent,
    StatusBadgeComponent,
    DualProgressBarComponent,
    StateFeedbackComponent,
    TranslatePipe,
  ],
  templateUrl: './projects-portfolio.html',
  styleUrls: ['./projects-portfolio.scss'],
})
export class ProjectsPortfolioComponent implements OnInit {
  public readonly auth = inject(AuthContextService);
  private readonly projectsService = inject(ContractorProjectsService);
  private readonly router = inject(Router);

  public readonly searchQuery = signal<string>('');
  public readonly activeFilter = signal<PortfolioFilter>('ALL');
  public readonly allProjects = this.projectsService.projects;
  public readonly isLoading = this.projectsService.isLoading;
  public readonly loadError = this.projectsService.error;
  public readonly isCreatingProject = this.projectsService.isCreatingProject;
  public readonly createProjectError = this.projectsService.createProjectError;
  public readonly skeletonSlots = [1, 2, 3] as const;

  // Create Project Modal State (PM Only)
  public readonly showCreateModal = signal<boolean>(false);
  public readonly createdSuccessProject = signal<Project | null>(null);
  public readonly copiedCodeId = signal<string | null>(null);
  public readonly createFormError = signal<string | null>(null);

  public readonly sriLankaDistricts = [
    'Colombo',
    'Gampaha',
    'Kalutara',
    'Kandy',
    'Galle',
    'Matara',
    'Kurunegala',
    'Negombo',
    'Ratnapura',
    'Jaffna',
    'Anuradhapura',
    'Badulla',
  ];

  public newTitle = '';
  public newProjectType = 'Residential';
  public newDistrict = 'Colombo';
  public newLocation = '';
  public newStartDate = new Date().toISOString().slice(0, 10);
  public newExpectedEndDate = new Date(Date.now() + 240 * 86400000).toISOString().slice(0, 10);
  public newContractLkr = 12000000;
  public newRetentionPct = 5;
  public newDlpMonths = 12;
  public newPaymentTerms = 'Milestone progress billing with agreed retention released after Defect Liability Period.';
  public newOwnerEmail = '';
  public newOwnerName = '';
  public newOwnerPhone = '';
  public newMilestones: { title: string; plannedLkr: number; targetDate: string }[] = [];

  ngOnInit(): void {
    this.retryLoad();
  }

  public retryLoad(): void {
    this.projectsService.loadProjects().subscribe();
  }

  public onCoverError(event: Event): void {
    const img = event.target as HTMLImageElement | null;
    const fallback = '/assets/images/phase1/portfolio_1.png';
    if (img && !img.src.endsWith(fallback)) {
      img.src = fallback;
    }
  }

  public readonly filteredProjects = computed(() => {
    const q = this.searchQuery().trim().toLowerCase();
    const filter = this.activeFilter();
    const projects = this.allProjects();

    return projects.filter((p) => {
      // Role scope check: If Site Supervisor, only show assigned projects
      if (this.auth.isSupervisor() && !this.auth.hasProjectAccess(p.id)) {
        return false;
      }

      // Status filter (case-insensitive to handle both 'Active' and 'ACTIVE')
      const normStatus = (p.status || '').toUpperCase();
      if (filter === 'ACTIVE' && normStatus !== 'ACTIVE') return false;
      if (filter === 'HANDOVER' && normStatus !== 'HANDOVER') return false;
      if (
        filter === 'PRIVATE' &&
        normStatus !== 'DRAFT' &&
        p.originType !== 'ContractorOriginated'
      ) {
        return false;
      }

      // Search query
      if (q) {
        const matchesName = p.name.toLowerCase().includes(q);
        const matchesClient = p.clientName.toLowerCase().includes(q);
        const matchesDistrict = p.district.toLowerCase().includes(q);
        const matchesLocation = p.location.toLowerCase().includes(q);
        if (!matchesName && !matchesClient && !matchesDistrict && !matchesLocation) {
          return false;
        }
      }

      return true;
    });
  });

  public readonly portfolioStats = computed(() => {
    const list = this.allProjects();
    const active = list.filter((p) => (p.status || '').toUpperCase() === 'ACTIVE').length;
    const handover = list.filter((p) => (p.status || '').toUpperCase() === 'HANDOVER').length;
    const totalCents = list.reduce((acc, p) => acc + (Number(p.contractValueMinorUnits) || 0), 0);

    return {
      totalCount: list.length,
      activeCount: active,
      handoverCount: handover,
      totalValueFormatted: formatLkrCompact(totalCents / 100),
    };
  });

  public setFilter(filter: PortfolioFilter): void {
    this.activeFilter.set(filter);
  }

  public formatProjectValue(centsStr: string): string {
    const amount = Number(centsStr) / 100;
    return formatLkr(amount);
  }

  public formatDate(iso: string): string {
    return formatDateShort(iso);
  }

  public openCreateModal(): void {
    const start = new Date().toISOString().slice(0, 10);
    const ms1 = new Date(Date.now() + 90 * 86400000).toISOString().slice(0, 10);
    const ms2 = new Date(Date.now() + 210 * 86400000).toISOString().slice(0, 10);
    this.newTitle = '';
    this.newProjectType = 'Residential';
    this.newDistrict = 'Colombo';
    this.newLocation = '';
    this.newStartDate = start;
    this.newExpectedEndDate = new Date(Date.now() + 240 * 86400000).toISOString().slice(0, 10);
    this.newContractLkr = 12000000;
    this.newRetentionPct = 5;
    this.newDlpMonths = 12;
    this.newPaymentTerms = 'Milestone progress billing with agreed retention released after Defect Liability Period.';
    this.newOwnerEmail = '';
    this.newOwnerName = '';
    this.newOwnerPhone = '';
    this.newMilestones = [
      { title: 'Substructure & Foundation Works', plannedLkr: 4800000, targetDate: ms1 },
      { title: 'Superstructure, Roof & Finishing', plannedLkr: 7200000, targetDate: ms2 },
    ];
    this.createFormError.set(null);
    this.projectsService.createProjectError.set(null);
    this.createdSuccessProject.set(null);
    this.showCreateModal.set(true);
  }

  public closeCreateModal(): void {
    this.showCreateModal.set(false);
    this.createdSuccessProject.set(null);
  }

  public addStarterMilestone(): void {
    const target = this.newExpectedEndDate || new Date(Date.now() + 180 * 86400000).toISOString().slice(0, 10);
    this.newMilestones = [
      ...this.newMilestones,
      { title: '', plannedLkr: 0, targetDate: target },
    ];
  }

  public removeStarterMilestone(idx: number): void {
    if (this.newMilestones.length <= 1) return;
    this.newMilestones = this.newMilestones.filter((_, i) => i !== idx);
  }

  public splitMilestonesEqually(): void {
    const count = this.newMilestones.length;
    if (!count || !this.newContractLkr || this.newContractLkr <= 0) return;
    const each = Math.floor(this.newContractLkr / count);
    const remainder = this.newContractLkr - each * count;
    this.newMilestones = this.newMilestones.map((m, i) => ({
      ...m,
      plannedLkr: i === 0 ? each + remainder : each,
    }));
  }

  public allocatedMilestonesTotalLkr(): number {
    return this.newMilestones.reduce((acc, m) => acc + (Number(m.plannedLkr) || 0), 0);
  }

  public submitCreateProject(): void {
    this.createFormError.set(null);
    if (!this.newTitle.trim() || !this.newLocation.trim() || !this.newDistrict.trim()) {
      this.createFormError.set('Project title, district, and site location are required.');
      return;
    }
    if (!this.newContractLkr || this.newContractLkr <= 0) {
      this.createFormError.set('Contract sum (LKR) must be greater than zero.');
      return;
    }
    const validMilestones = this.newMilestones
      .filter((m) => m.title.trim().length > 0)
      .map((m) => ({
        title: m.title.trim(),
        plannedAmountMinorUnits: Math.max(0, Math.round((Number(m.plannedLkr) || 0) * 100)),
        targetDate: m.targetDate || this.newExpectedEndDate,
      }));
    if (validMilestones.length === 0) {
      this.createFormError.set('Add at least one initial WBS milestone stage.');
      return;
    }

    this.projectsService
      .createProject({
        title: this.newTitle.trim(),
        projectType: this.newProjectType,
        district: this.newDistrict.trim(),
        location: this.newLocation.trim(),
        startDate: this.newStartDate,
        expectedCompletionDate: this.newExpectedEndDate,
        approvedContractMinorUnits: Math.round(Number(this.newContractLkr) * 100),
        retentionPct: Number(this.newRetentionPct) || 5,
        defectLiabilityMonths: Number(this.newDlpMonths) || 12,
        paymentTermsText: this.newPaymentTerms.trim(),
        ownerEmail: this.newOwnerEmail.trim() || undefined,
        ownerName: this.newOwnerName.trim() || undefined,
        ownerPhone: this.newOwnerPhone.trim() || undefined,
        milestones: validMilestones,
      })
      .subscribe((created) => {
        if (created) {
          this.createdSuccessProject.set(created);
        }
      });
  }

  public openCreatedWorkspace(projectId: string): void {
    this.closeCreateModal();
    void this.router.navigate(['/contractor/projects', projectId]);
  }

  public copyJoinCode(event: Event, code: string, id: string): void {
    event.preventDefault();
    event.stopPropagation();
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      void navigator.clipboard.writeText(code);
    }
    this.copiedCodeId.set(id);
    setTimeout(() => {
      if (this.copiedCodeId() === id) {
        this.copiedCodeId.set(null);
      }
    }, 2000);
  }
}

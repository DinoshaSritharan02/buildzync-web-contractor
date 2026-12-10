import { CommonModule } from '@angular/common';
import { Component, computed, inject, input, OnInit, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute } from '@angular/router';
import { AuthContextService } from '../../../../core/auth/auth-context.service';
import { formatDateShort } from '../../../../core/formatters';
import { I18nService } from '../../../../core/i18n/i18n.service';
import { TranslatePipe } from '../../../../core/i18n/translate.pipe';
import { BzIconComponent } from '../../../../shared/components/bz-icon/bz-icon';
import { DocumentPreviewModalComponent } from '../../../../shared/components/document-preview-modal/document-preview-modal';
import { StateFeedbackComponent } from '../../../../shared/components/state-feedback/state-feedback';
import { StatusBadgeComponent } from '../../../../shared/components/status-badge/status-badge';
import { DocumentRevision, ProjectDocument } from '../../../../shared/models/document.model';
import { Project } from '../../../../shared/models/project.model';
import { ContractorProjectsService } from '../../../../shared/services/contractor-projects.service';
import { DocumentService } from '../../../../shared/services/document.service';

@Component({
  selector: 'app-supervisor-drawings',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    BzIconComponent,
    DocumentPreviewModalComponent,
    StateFeedbackComponent,
    TranslatePipe,
  ],
  templateUrl: './supervisor-drawings.html',
  styleUrls: ['./supervisor-drawings.scss'],
})
export class SupervisorDrawingsComponent implements OnInit {
  readonly lockedProjectId = input<string | null>(null);

  private readonly docService = inject(DocumentService);
  private readonly projectsService = inject(ContractorProjectsService);
  private readonly auth = inject(AuthContextService);
  private readonly route = inject(ActivatedRoute);
  private readonly i18n = inject(I18nService);

  readonly formatDt = formatDateShort;

  readonly siteFilter = signal<string>('ALL');
  readonly disciplineFilter = signal<string>('ALL');
  readonly searchTerm = signal<string>('');
  readonly previewItem = signal<{
    title: string;
    file: string;
    url?: string;
    fileAssetId?: string | null;
  } | null>(null);
  readonly isLoading = this.projectsService.isLoading;
  readonly loadError = this.projectsService.error;
  readonly skeletonSlots = [1, 2] as const;

  retryLoad(): void {
    this.projectsService.loadProjects().subscribe();
  }

  readonly currentUser = computed(() => this.auth.currentUser());

  readonly assignedProjects = computed<Project[]>(() => {
    const user = this.currentUser();
    if (!user) return [];
    const assignedIds = new Set(user.assignedProjectIds);
    return this.projectsService.projects().filter((p) => assignedIds.has(p.id));
  });

  readonly effectiveSite = computed(() =>
    this.lockedProjectId() || this.siteFilter(),
  );

  /**
   * Published technical drawings across assigned site(s).
   * Automatically isolates and redacts all commercial documents (QS/BOQ, Contracts).
   * Only includes drawings with active published revisions.
   */
  readonly drawingsList = computed<ProjectDocument[]>(() => {
    const targetSite = this.effectiveSite();
    const assignedIds = new Set(this.assignedProjects().map((p) => p.id));

    let projectIdsToQuery: string[] = [];
    if (targetSite === 'ALL') {
      projectIdsToQuery = Array.from(assignedIds);
    } else if (assignedIds.has(targetSite)) {
      projectIdsToQuery = [targetSite];
    } else {
      projectIdsToQuery = [targetSite];
    }

    const allDocs: ProjectDocument[] = [];
    for (const pid of projectIdsToQuery) {
      const docs = this.docService.getPublishedDrawingsForSupervisor(pid);
      allDocs.push(...docs);
    }

    return allDocs;
  });

  readonly filteredDrawings = computed<ProjectDocument[]>(() => {
    const disc = this.disciplineFilter();
    const query = this.searchTerm().trim().toLowerCase();

    return this.drawingsList().filter((doc) => {
      const matchDisc = disc === 'ALL' || doc.category === disc;
      const matchQuery =
        !query ||
        doc.title.toLowerCase().includes(query) ||
        doc.category.toLowerCase().includes(query) ||
        doc.revisions.some((r) => r.fileName.toLowerCase().includes(query) || r.revision.toLowerCase().includes(query));

      return matchDisc && matchQuery;
    });
  });

  readonly totalPublishedDrawings = computed(() => this.drawingsList().length);

  readonly archCount = computed(
    () => this.drawingsList().filter((d) => d.category === 'Architectural').length,
  );

  readonly structCount = computed(
    () => this.drawingsList().filter((d) => d.category === 'Structural').length,
  );

  readonly mepCount = computed(
    () => this.drawingsList().filter((d) => d.category === 'MEP').length,
  );

  ngOnInit(): void {
    const siteParam = this.route.snapshot.queryParamMap.get('site');
    if (siteParam) {
      this.siteFilter.set(siteParam);
    }
    const targetId = this.lockedProjectId() || (siteParam && siteParam !== 'ALL' ? siteParam : '');
    if (targetId) {
      this.docService.loadProjectDocuments(targetId);
    }
    this.projectsService.loadProjects().subscribe((list) => {
      const accessible = list.filter((p) => this.auth.hasProjectAccess(p.id));
      const pid = targetId || (this.siteFilter() !== 'ALL' ? this.siteFilter() : accessible[0]?.id);
      if (pid) {
        this.docService.loadProjectDocuments(pid);
      }
    });
  }

  getProjectName(projectId: string): string {
    return (
      this.assignedProjects().find((p) => p.id === projectId)?.name ||
      this.i18n.t('supDrawings.fallbackProjectName')
    );
  }

  previewSheet(docTitle: string, rev: DocumentRevision): void {
    this.previewItem.set({
      title: `${docTitle} (${rev.revision})`,
      file: rev.fileName,
      url: rev.fileUrl,
      fileAssetId: rev.fileAssetId ?? null,
    });
  }

  closePreview(): void {
    this.previewItem.set(null);
  }
}

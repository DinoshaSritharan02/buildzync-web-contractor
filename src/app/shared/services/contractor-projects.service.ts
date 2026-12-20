import { HttpClient } from '@angular/common/http';
import { Injectable, inject, signal } from '@angular/core';
import { Observable, catchError, map, of, tap } from 'rxjs';
import { AuthContextService } from '../../core/auth/auth-context.service';
import { UserRole } from '../../core/auth/auth.models';
import {
  CreateContractorProjectInput,
  Milestone,
  Project,
  ProjectTask,
} from '../models/project.model';

interface ProjectsListResponse {
  items: Project[];
}

interface ProjectWorkspaceResponse {
  project: Project;
  milestones?: Milestone[];
  tasks?: ProjectTask[];
}

@Injectable({
  providedIn: 'root',
})
export class ContractorProjectsService {
  private readonly http = inject(HttpClient, { optional: true });
  private readonly auth = inject(AuthContextService, { optional: true });
  private useFixturesOnly = false;
  readonly isFixturesOnlyMode = signal<boolean>(false);

  readonly projects = signal<Project[]>([]);
  readonly milestones = signal<Milestone[]>([]);
  readonly tasks = signal<ProjectTask[]>([]);
  readonly isLoading = signal<boolean>(false);
  readonly error = signal<string | null>(null);
  readonly visualPrecheckError = signal<string | null>(null);
  readonly isCreatingProject = signal<boolean>(false);
  readonly createProjectError = signal<string | null>(null);

  private normalizeProject(p: Project): Project {
    const raw = (p?.status ?? 'ACTIVE').toString().trim().toUpperCase();
    const status = (raw === 'AGREEMENT_PENDING' ? 'AGREEMENT' : raw) as Project['status'];
    return { ...p, status };
  }

  loadProjects(silent = false): Observable<Project[]> {
    if (!this.http) {
      return of(this.projects());
    }
    if (!silent) {
      this.isLoading.set(true);
      this.error.set(null);
    }
    return this.http.get<ProjectsListResponse>('/v1/contractor/projects', { withCredentials: true }).pipe(
      map((res) => (res?.items ?? []).map((p) => this.normalizeProject(p))),
      tap((items) => {
        const current = this.projects();
        if (!silent || JSON.stringify(current) !== JSON.stringify(items)) {
          this.projects.set(items);
        }
        if (!this.useFixturesOnly && this.auth) {
          const user = this.auth.currentUser();
          if (
            user &&
            (user.role === UserRole.SiteSupervisor || user.role === UserRole.SiteEngineer)
          ) {
            const nextIds = items.map((p) => p.id);
            const currentSet = new Set(user.assignedProjectIds ?? []);
            const changed =
              nextIds.length !== currentSet.size || nextIds.some((id) => !currentSet.has(id));
            if (changed) {
              this.auth.setUser({ ...user, assignedProjectIds: nextIds });
            }
          }
        }
        if (!silent) {
          this.isLoading.set(false);
        }
      }),
      catchError(() => {
        if (!silent) {
          this.isLoading.set(false);
          this.error.set('Unable to load contractor projects from server.');
        }
        return of(this.projects());
      }),
    );
  }

  createProject(input: CreateContractorProjectInput): Observable<Project | null> {
    if (!this.http || this.useFixturesOnly) {
      const localProj: Project = {
        id: 'prj-' + Date.now(),
        name: input.title.trim(),
        clientName: input.ownerName?.trim() || 'Owner Link Pending',
        clientContactEmail: input.ownerEmail?.trim() || '',
        district: input.district.trim(),
        location: input.location.trim(),
        originType: 'ContractorOriginated',
        privateOwnerLinkStatus: input.ownerEmail?.trim() ? 'PendingOwnerLink' : 'PendingClaim',
        inviteCode: 'BZ-LOCAL1',
        invitedOwnerEmail: input.ownerEmail?.trim() || null,
        status: 'ACTIVE',
        contractValueMinorUnits: String(input.approvedContractMinorUnits),
        currency: 'LKR',
        startDate: input.startDate,
        targetCompletionDate: input.expectedCompletionDate,
        progressPercentage: 0,
        organisationId: this.auth?.currentUser()?.organisationId ?? '',
      };
      this.projects.update((list) => [localProj, ...list]);
      return of(localProj);
    }

    this.isCreatingProject.set(true);
    this.createProjectError.set(null);
    return this.http
      .post<Project>('/v1/contractor/projects', input, { withCredentials: true })
      .pipe(
        map((res) => this.normalizeProject(res)),
        tap((created) => {
          this.projects.update((list) => [created, ...list]);
          this.isCreatingProject.set(false);
        }),
        catchError((err) => {
          this.isCreatingProject.set(false);
          this.createProjectError.set(
            this.extractHttpError(err, 'Unable to create project. Check all required fields.'),
          );
          return of(null);
        }),
      );
  }

  updateOwnerInvite(
    projectId: string,
    payload: {
      ownerEmail?: string;
      ownerName?: string;
      ownerPhone?: string;
      regenerateCode?: boolean;
    },
  ): Observable<{
    projectId: string;
    privateOwnerLinkStatus: string;
    inviteCode: string;
    invitedOwnerEmail?: string | null;
  } | null> {
    if (!this.http || this.useFixturesOnly) {
      return of(null);
    }
    return this.http
      .post<{
        projectId: string;
        privateOwnerLinkStatus: string;
        inviteCode: string;
        invitedOwnerEmail?: string | null;
      }>(
        `/v1/contractor/projects/${encodeURIComponent(projectId)}/owner-invite`,
        payload,
        { withCredentials: true },
      )
      .pipe(
        tap((res) => {
          if (res?.inviteCode) {
            this.projects.update((list) =>
              list.map((p) =>
                p.id === projectId
                  ? {
                      ...p,
                      privateOwnerLinkStatus: res.privateOwnerLinkStatus,
                      inviteCode: res.inviteCode,
                      invitedOwnerEmail: res.invitedOwnerEmail ?? p.invitedOwnerEmail,
                      clientContactEmail: res.invitedOwnerEmail ?? p.clientContactEmail,
                    }
                  : p,
              ),
            );
          }
        }),
        catchError(() => of(null)),
      );
  }

  loadProjectWorkspace(projectId: string, silent = false): Observable<ProjectWorkspaceResponse | null> {
    if (!this.http || !projectId) {
      return of(null);
    }
    if (!silent) {
      this.isLoading.set(true);
      this.error.set(null);
    }
    return this.http
      .get<ProjectWorkspaceResponse>(`/v1/contractor/projects/${encodeURIComponent(projectId)}`, {
        withCredentials: true,
      })
      .pipe(
        tap((res) => {
          if (res?.project) {
            const normalized = this.normalizeProject(res.project);
            const existing = this.projects().find((p) => p.id === normalized.id);
            if (!existing || JSON.stringify(existing) !== JSON.stringify(normalized)) {
              this.projects.update((list) => {
                const exists = list.some((p) => p.id === normalized.id);
                return exists
                  ? list.map((p) => (p.id === normalized.id ? normalized : p))
                  : [normalized, ...list];
              });
            }
            if (!this.useFixturesOnly && this.auth) {
              const user = this.auth.currentUser();
              if (
                user &&
                (user.role === UserRole.SiteSupervisor || user.role === UserRole.SiteEngineer) &&
                !(user.assignedProjectIds ?? []).includes(normalized.id)
              ) {
                this.auth.setUser({
                  ...user,
                  assignedProjectIds: [...(user.assignedProjectIds ?? []), normalized.id],
                });
              }
            }
          }
          if (res?.milestones && (!silent || JSON.stringify(this.milestones()) !== JSON.stringify(res.milestones))) {
            this.milestones.set(res.milestones);
          }
          if (res?.tasks && (!silent || JSON.stringify(this.tasks()) !== JSON.stringify(res.tasks))) {
            this.tasks.set(res.tasks);
          } else if (res?.milestones) {
            this.tasks.set(res.milestones.flatMap((m) => m.tasks ?? []));
          }
          this.isLoading.set(false);
        }),
        catchError(() => {
          this.isLoading.set(false);
          this.error.set('Unable to load project workspace.');
          return of(null);
        }),
      );
  }

  getProjectById(projectId: string): Project | null {
    return this.projects().find((p) => p.id === projectId) ?? null;
  }

  getMilestonesForProject(projectId: string): Milestone[] {
    return this.milestones().filter((m) => m.projectId === projectId);
  }

  getTasksForProject(projectId: string): ProjectTask[] {
    return this.tasks().filter((t) => t.projectId === projectId);
  }

  /** Test-only hydration hook used by unit specs importing from src/testing/. */
  hydrateForTesting(projects: Project[], milestones: Milestone[] = [], tasks: ProjectTask[] = []): void {
    this.useFixturesOnly = true;
    this.isFixturesOnlyMode.set(true);
    this.projects.set([...projects]);
    this.milestones.set([...milestones]);
    this.tasks.set([...tasks]);
  }

  private extractHttpError(err: unknown, fallback: string): string {
    if (err && typeof err === 'object') {
      const e = err as {
        detail?: string;
        message?: string;
        error?: { error?: string; detail?: string; message?: string };
      };
      return e.detail || e.error?.message || e.error?.detail || e.error?.error || e.message || fallback;
    }
    return fallback;
  }

  createMilestone(projectId: string, newMs: Milestone): Milestone {
    const prev = this.milestones();
    this.error.set(null);
    this.milestones.update((list) => [...list, newMs]);
    if (!this.useFixturesOnly && this.http && this.auth?.isAuthenticated()) {
      this.http
        .post<Milestone>(`/v1/contractor/projects/${encodeURIComponent(projectId)}/milestones`, {
          title: newMs.title,
          phaseName: newMs.phaseName,
          targetCompletionDate: newMs.targetCompletionDate,
        }, { withCredentials: true })
        .subscribe({
          next: (persisted) => {
            if (persisted?.id) {
              this.milestones.update((list) => list.map((m) => (m.id === newMs.id ? { ...newMs, ...persisted } : m)));
            }
          },
          error: (err) => {
            this.milestones.set(prev);
            this.error.set(this.extractHttpError(err, 'Failed to create milestone on server.'));
          },
        });
    }
    return newMs;
  }

  updateMilestone(
    projectId: string,
    milestoneId: string,
    patch: { title: string; phaseName?: string; targetCompletionDate?: string },
  ): void {
    const prev = this.milestones();
    this.error.set(null);
    const trimmedTitle = patch.title.trim();
    if (!trimmedTitle) return;

    this.milestones.update((list) =>
      list.map((m) =>
        m.id === milestoneId
          ? {
              ...m,
              title: trimmedTitle,
              phaseName: patch.phaseName?.trim() || m.phaseName,
              targetCompletionDate: patch.targetCompletionDate || m.targetCompletionDate,
            }
          : m,
      ),
    );

    if (!this.useFixturesOnly && this.http && this.auth?.isAuthenticated()) {
      this.http
        .patch<Milestone>(
          `/v1/contractor/projects/${encodeURIComponent(projectId)}/milestones/${encodeURIComponent(milestoneId)}`,
          {
            title: trimmedTitle,
            phaseName: patch.phaseName?.trim(),
            targetCompletionDate: patch.targetCompletionDate,
          },
          { withCredentials: true },
        )
        .subscribe({
          next: (persisted) => {
            if (persisted?.id) {
              this.milestones.update((list) =>
                list.map((m) => (m.id === milestoneId ? { ...m, ...persisted } : m)),
              );
            }
          },
          error: (err) => {
            this.milestones.set(prev);
            this.error.set(this.extractHttpError(err, 'Unable to edit milestone.'));
          },
        });
    }
  }

  updateChildTask(
    projectId: string,
    taskId: string,
    patch: {
      title: string;
      description?: string;
      assignedSupervisorId?: string;
      assigneeName?: string;
      dueDate?: string;
    },
  ): void {
    const prev = this.tasks();
    this.error.set(null);
    const trimmedTitle = patch.title.trim();
    if (!trimmedTitle) return;

    this.tasks.update((list) =>
      list.map((t) =>
        t.id === taskId
          ? {
              ...t,
              title: trimmedTitle,
              description: patch.description !== undefined ? patch.description.trim() : t.description,
              assignedSupervisorId: patch.assignedSupervisorId ?? t.assignedSupervisorId,
              assigneeName: patch.assigneeName ?? t.assigneeName,
              dueDate: patch.dueDate || t.dueDate,
            }
          : t,
      ),
    );

    if (!this.useFixturesOnly && this.http && this.auth?.isAuthenticated()) {
      this.http
        .patch<ProjectTask>(
          `/v1/contractor/projects/${encodeURIComponent(projectId)}/tasks/${encodeURIComponent(taskId)}`,
          {
            title: trimmedTitle,
            description: patch.description?.trim(),
            assignedSupervisorId: patch.assignedSupervisorId,
            dueDate: patch.dueDate,
          },
          { withCredentials: true },
        )
        .subscribe({
          next: (persisted) => {
            if (persisted?.id) {
              this.tasks.update((list) =>
                list.map((t) => (t.id === taskId ? { ...t, ...persisted } : t)),
              );
            }
          },
          error: (err) => {
            this.tasks.set(prev);
            this.error.set(this.extractHttpError(err, 'Unable to edit task.'));
          },
        });
    }
  }

  createChildTask(projectId: string, newTask: ProjectTask): ProjectTask {
    const prev = this.tasks();
    this.error.set(null);
    this.tasks.update((list) => [...list, newTask]);
    if (!this.useFixturesOnly && this.http && this.auth?.isAuthenticated()) {
      this.http
        .post<ProjectTask>(`/v1/contractor/projects/${encodeURIComponent(projectId)}/tasks`, {
          milestoneId: newTask.milestoneId,
          title: newTask.title,
          description: newTask.description,
          assignedSupervisorId: newTask.assignedSupervisorId,
          assigneeName: newTask.assigneeName,
          dueDate: newTask.dueDate,
          instructionText: newTask.instructionText,
          isRectificationTask: newTask.isRectificationTask ?? false,
          parentTaskId: newTask.parentTaskId ?? null,
        }, { withCredentials: true })
        .subscribe({
          next: (persisted) => {
            if (persisted?.id) {
              this.tasks.update((list) => list.map((t) => (t.id === newTask.id ? { ...newTask, ...persisted } : t)));
            }
          },
          error: (err) => {
            this.tasks.set(prev);
            this.error.set(this.extractHttpError(err, 'Failed to create field task on server.'));
          },
        });
    }
    return newTask;
  }

  publishTaskToOwner(projectId: string, taskId: string): void {
    const prev = this.tasks();
    this.error.set(null);
    this.tasks.update((list) =>
      list.map((t) => {
        if (t.id !== taskId) return t;
        const wasFlagged = t.status === 'Flagged' || t.status === 'FlaggedIssue' || !!t.ownerIssueNote;
        return {
          ...t,
          publishedPercentage: t.reportedPercentage,
          publishedToOwner: true,
          pmReviewStatus: 'Published',
          status: wasFlagged ? 'ReinspectionRequired' : (t.reportedPercentage === 100 ? 'Published' : t.status),
        };
      }),
    );
    if (!this.useFixturesOnly && this.http && this.auth?.isAuthenticated()) {
      this.http
        .post<ProjectTask>(`/v1/contractor/projects/${encodeURIComponent(projectId)}/wbs/tasks/${encodeURIComponent(taskId)}/publish`, {}, { withCredentials: true })
        .subscribe({
          next: (persisted) => {
            if (persisted?.id) {
              this.tasks.update((list) => list.map((t) => (t.id === taskId ? { ...t, ...persisted } : t)));
            }
          },
          error: (err) => {
            this.tasks.set(prev);
            this.error.set(this.extractHttpError(err, 'Failed to publish task to Owner. Please try again.'));
          },
        });
    }
  }

  returnTaskForCorrection(projectId: string, taskId: string, reason = 'Returned by PM for site rework'): void {
    const prev = this.tasks();
    this.error.set(null);
    this.tasks.update((list) =>
      list.map((t) =>
        t.id === taskId
          ? {
              ...t,
              status: 'InProgress',
              publishedToOwner: false,
              pmReviewStatus: 'Returned',
              pmReturnReason: reason,
              publishedPercentage: Math.max(0, t.publishedPercentage - 20),
            }
          : t,
      ),
    );
    if (!this.useFixturesOnly && this.http && this.auth?.isAuthenticated()) {
      this.http
        .post<ProjectTask>(`/v1/contractor/projects/${encodeURIComponent(projectId)}/wbs/tasks/${encodeURIComponent(taskId)}/return`, { reason }, { withCredentials: true })
        .subscribe({
          next: (persisted) => {
            if (persisted?.id) {
              this.tasks.update((list) => list.map((t) => (t.id === taskId ? { ...t, ...persisted } : t)));
            }
          },
          error: (err) => {
            this.tasks.set(prev);
            this.error.set(this.extractHttpError(err, 'Failed to return task to Supervisor.'));
          },
        });
    }
  }

  runMilestoneVisualPrecheck(
    projectId: string,
    milestoneId: string,
    stageHint?: string,
    photoAssetIds?: string[],
    taskId?: string,
  ): Observable<{
    jobId?: string;
    outputId?: string;
    readinessScore: number;
    summary: string;
    stageContextAlignment?: string;
    checkItems: { category: string; observation: string; passed: boolean }[];
    disclaimer: string;
    createdAt?: string;
  } | null> {
    if (this.useFixturesOnly || !this.http || !this.auth?.isAuthenticated()) {
      return of(null);
    }
    this.visualPrecheckError.set(null);
    return this.http
      .post<{
        jobId?: string;
        outputId?: string;
        readinessScore: number;
        summary: string;
        stageContextAlignment?: string;
        checkItems: { category: string; observation: string; passed: boolean }[];
        disclaimer: string;
        createdAt?: string;
      }>(
        `/v1/contractor/projects/${encodeURIComponent(projectId)}/milestones/${encodeURIComponent(milestoneId)}/ai/visual-precheck`,
        { stageHint, photoAssetIds, taskId },
        { withCredentials: true },
      )
      .pipe(
        catchError((err) => {
          this.visualPrecheckError.set(
            this.extractHttpError(err, 'AI Visual Pre-Check service is unavailable right now. Please retry.'),
          );
          return of(null);
        }),
      );
  }

  recordTaskVisualPrecheck(
    taskId: string,
    visualCheck: NonNullable<ProjectTask['aiVisualCheck']>,
  ): void {
    this.tasks.update((list) =>
      list.map((t) => (t.id === taskId ? { ...t, aiVisualCheck: visualCheck } : t)),
    );
  }

  dispatchRectificationTask(projectId: string, parentTaskId: string, rectTask: ProjectTask): void {
    const prev = this.tasks();
    this.error.set(null);
    this.tasks.update((list) => [
      ...list.map((t) => (t.id === parentTaskId ? { ...t, status: 'InProgress' as const } : t)),
      rectTask,
    ]);
    if (!this.useFixturesOnly && this.http && this.auth?.isAuthenticated()) {
      this.http
        .post<ProjectTask>(`/v1/contractor/projects/${encodeURIComponent(projectId)}/wbs/tasks/${encodeURIComponent(parentTaskId)}/rectify`, {
          title: rectTask.title,
          instructionText: rectTask.instructionText ?? '',
        }, { withCredentials: true })
        .subscribe({
          next: (persisted) => {
            if (persisted?.id) {
              this.tasks.update((list) => list.map((t) => (t.id === rectTask.id ? { ...rectTask, ...persisted } : t)));
            }
          },
          error: (err) => {
            this.tasks.set(prev);
            this.error.set(this.extractHttpError(err, 'Failed to dispatch rectification task.'));
          },
        });
    }
  }
}

import { HttpClient } from '@angular/common/http';
import { Injectable, inject, signal } from '@angular/core';
import { Observable, catchError, map, of, tap } from 'rxjs';
import { Milestone, Project, ProjectTask } from '../models/project.model';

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

  readonly projects = signal<Project[]>([]);
  readonly milestones = signal<Milestone[]>([]);
  readonly tasks = signal<ProjectTask[]>([]);
  readonly isLoading = signal<boolean>(false);
  readonly error = signal<string | null>(null);

  loadProjects(): Observable<Project[]> {
    if (!this.http) {
      return of(this.projects());
    }
    this.isLoading.set(true);
    this.error.set(null);
    return this.http.get<ProjectsListResponse>('/v1/contractor/projects', { withCredentials: true }).pipe(
      map((res) => res?.items ?? []),
      tap((items) => {
        this.projects.set(items);
        this.isLoading.set(false);
      }),
      catchError(() => {
        this.isLoading.set(false);
        this.error.set('Unable to load contractor projects from server.');
        return of(this.projects());
      }),
    );
  }

  loadProjectWorkspace(projectId: string): Observable<ProjectWorkspaceResponse | null> {
    if (!this.http || !projectId) {
      return of(null);
    }
    this.isLoading.set(true);
    this.error.set(null);
    return this.http
      .get<ProjectWorkspaceResponse>(`/v1/contractor/projects/${encodeURIComponent(projectId)}`, {
        withCredentials: true,
      })
      .pipe(
        tap((res) => {
          if (res?.project) {
            this.projects.update((list) => {
              const exists = list.some((p) => p.id === res.project.id);
              return exists
                ? list.map((p) => (p.id === res.project.id ? res.project : p))
                : [res.project, ...list];
            });
          }
          if (res?.milestones) {
            this.milestones.set(res.milestones);
          }
          if (res?.tasks) {
            this.tasks.set(res.tasks);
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
    this.projects.set([...projects]);
    this.milestones.set([...milestones]);
    this.tasks.set([...tasks]);
  }
}

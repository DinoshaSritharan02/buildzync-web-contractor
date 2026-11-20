import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute } from '@angular/router';
import { of } from 'rxjs';
import { AuthContextService } from '../../../../core/auth/auth-context.service';
import { UserRole } from '../../../../core/auth/auth.models';
import { SupervisorTasksComponent } from './supervisor-tasks';

describe('SupervisorTasksComponent (CON-SCR-028)', () => {
  let component: SupervisorTasksComponent;
  let fixture: ComponentFixture<SupervisorTasksComponent>;
  let mockAuthService: {
    isSupervisor: ReturnType<typeof vi.fn>;
    hasProjectAccess: ReturnType<typeof vi.fn>;
    currentUser: ReturnType<typeof vi.fn>;
  };

  beforeEach(async () => {
    mockAuthService = {
      isSupervisor: vi.fn().mockReturnValue(true),
      hasProjectAccess: vi.fn().mockImplementation((id: string) => id === 'proj-active-001'),
      currentUser: vi.fn().mockReturnValue({
        id: 'usr-sup-01',
        fullName: 'Sunil Perera',
        email: 'sunil.p@buildzync.com',
        role: UserRole.SiteSupervisor,
        organisationId: 'org-cont-001',
        assignedProjectIds: ['proj-active-001'],
      }),
    };

    await TestBed.configureTestingModule({
      imports: [SupervisorTasksComponent],
      providers: [
        { provide: AuthContextService, useValue: mockAuthService },
        {
          provide: ActivatedRoute,
          useValue: {
            snapshot: { paramMap: { get: () => null } },
            queryParams: of({}),
          },
        },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(SupervisorTasksComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  describe('Initial View & Commercial Privacy', () => {
    it('should create the component and render page header', () => {
      expect(component).toBeTruthy();
      const compiled = fixture.nativeElement as HTMLElement;
      expect(compiled.textContent).toContain('Field Work Tasks & Directives');
      expect(compiled.textContent).toContain('ZERO COMMERCIAL DATA');
    });

    it('must NOT expose contract values or commercial financial figures', () => {
      const compiled = fixture.nativeElement as HTMLElement;
      const text = compiled.textContent || '';
      expect(text).not.toContain('78,500,000');
      expect(text).not.toContain('7850000000');
      expect(text).not.toContain('LKR');
    });

    it('should scope tasks only to assigned projects', () => {
      const tasks = component.siteScopedTasks();
      for (const t of tasks) {
        expect(t.projectId).toBe('proj-active-001');
      }
    });
  });

  describe('Filtering & Searching', () => {
    it('should filter tasks by status pills', () => {
      component.setStatusFilter('IN_PROGRESS');
      fixture.detectChanges();
      for (const t of component.filteredTasks()) {
        expect(t.status).toBe('InProgress');
      }

      component.setStatusFilter('BLOCKED');
      fixture.detectChanges();
      for (const t of component.filteredTasks()) {
        expect(t.status).toBe('Blocked');
      }
    });

    it('should show empty state when search finds no matches', () => {
      component.searchQuery.set('xyzNonExistentTask999');
      fixture.detectChanges();

      expect(component.filteredTasks().length).toBe(0);
      const compiled = fixture.nativeElement as HTMLElement;
      expect(compiled.querySelector('.bz-empty-state')).toBeTruthy();
      expect(compiled.textContent).toContain('No matching field tasks');

      component.clearFilters();
      fixture.detectChanges();
      expect(component.searchQuery()).toBe('');
      expect(component.filteredTasks().length).toBeGreaterThan(0);
    });
  });

  describe('Field Operations & Blocker Management', () => {
    it('should acknowledge an instruction and update status to InProgress with timestamp', () => {
      const task = component.siteScopedTasks()[0];
      component.acknowledgeTask(task.id);
      fixture.detectChanges();

      const updated = component.tasks().find((t) => t.id === task.id);
      expect(updated?.status).toBe('InProgress');
      expect(updated?.acknowledgedAt).toBeTruthy();
    });

    it('should flag a blocker via modal and update task status to Blocked', () => {
      const task = component.siteScopedTasks()[0];
      component.openBlockerModal(task.id);
      expect(component.blockerModalOpen()).toBe(true);

      component.selectedBlockerCategory.set('Material Delay');
      component.blockerReasonText.set('Grade 40 ready-mix batch delayed at factory');
      component.submitBlocker();
      fixture.detectChanges();

      expect(component.blockerModalOpen()).toBe(false);
      const updated = component.tasks().find((t) => t.id === task.id);
      expect(updated?.status).toBe('Blocked');
      expect(updated?.blockerCategory).toBe('Material Delay');
      expect(updated?.blockerReason).toBe('Grade 40 ready-mix batch delayed at factory');
    });

    it('should resolve a blocker and transition back to InProgress', () => {
      const task = component.siteScopedTasks()[0];
      component.tasks.update((list) =>
        list.map((t) =>
          t.id === task.id
            ? { ...t, status: 'Blocked' as const, blockerReason: 'Shortage of tie wire' }
            : t,
        ),
      );

      component.resolveBlocker(task.id);
      fixture.detectChanges();

      const updated = component.tasks().find((t) => t.id === task.id);
      expect(updated?.status).toBe('InProgress');
      expect(updated?.blockerReason).toBeUndefined();
    });

    it('should mark an in-progress task as completed', () => {
      const task = component.siteScopedTasks()[0];
      component.completeTask(task.id);
      fixture.detectChanges();

      const updated = component.tasks().find((t) => t.id === task.id);
      expect(updated?.status).toBe('Completed');
    });
  });
});

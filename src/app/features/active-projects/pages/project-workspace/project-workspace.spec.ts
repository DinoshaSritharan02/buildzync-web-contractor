import { MOCK_MILESTONES, MOCK_PROJECTS_LIST, MOCK_TASKS } from '../../../../../testing/fixtures/active-project.fixture';
import { ContractorProjectsService } from '../../../../shared/services/contractor-projects.service';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, provideRouter } from '@angular/router';
import { AuthContextService } from '../../../../core/auth/auth-context.service';
import { TEST_CONTRACTOR_PM_USER, TEST_SUPERVISOR_USER } from '../../../../../testing/test-auth.fixtures';
import { ProjectWorkspaceComponent } from './project-workspace';

describe('ProjectWorkspaceComponent', () => {
  let component: ProjectWorkspaceComponent;
  let fixture: ComponentFixture<ProjectWorkspaceComponent>;
  let authService: AuthContextService;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [ProjectWorkspaceComponent],
      providers: [
        provideRouter([]),
        AuthContextService,
        {
          provide: ActivatedRoute,
          useValue: {
            snapshot: {
              paramMap: {
                get: (key: string) => (key === 'projectId' ? 'proj-active-001' : null),
              },
              queryParamMap: {
                get: (key: string) => null,
              },
            },
          },
        },
      ],
    }).compileComponents();

    authService = TestBed.inject(AuthContextService);
    authService.setUser(TEST_CONTRACTOR_PM_USER);

    TestBed.inject(ContractorProjectsService).hydrateForTesting(MOCK_PROJECTS_LIST, MOCK_MILESTONES, MOCK_TASKS);
    fixture = TestBed.createComponent(ProjectWorkspaceComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  }, 20000);

  it('should create the workspace component', () => {
    expect(component).toBeTruthy();
  });

  it('should display the project name and default to planning tab', () => {
    expect(component.project().name).toBe('Colombo Horizon Luxury Residence');
    expect(component.activeTab()).toBe('planning');
  });

  it('should allow PM to switch to finance tab and only show agreed contract sum card inside finance', () => {
    expect(fixture.nativeElement.querySelector('.hero-finance')).toBeNull();

    component.setTab('finance');
    fixture.detectChanges();
    expect(component.activeTab()).toBe('finance');
    expect(fixture.nativeElement.querySelector('.hero-finance')).toBeTruthy();
  });

  it('should allow PM to switch to variations tab and render app-variations-decisions-tab', () => {
    component.setTab('variations');
    fixture.detectChanges();
    expect(component.activeTab()).toBe('variations');

    const varEl = fixture.nativeElement.querySelector('app-variations-decisions-tab');
    expect(varEl).toBeTruthy();
  });

  it('should prevent Site Supervisor from switching to finance or variations tab', () => {
    authService.setUser(TEST_SUPERVISOR_USER);
    expect(component.isSupervisor()).toBe(true);

    // Attempt to navigate to finance
    component.setTab('finance');
    // Tab should remain on planning
    expect(component.activeTab()).toBe('planning');

    // Attempt to navigate to variations
    component.setTab('variations');
    expect(component.activeTab()).toBe('planning');

    // Allowed tab for supervisor
    component.setTab('siteops');
    expect(component.activeTab()).toBe('siteops');
  });

  it('should switch to siteops tab and render app-site-ops-workforce-tab', () => {
    component.setTab('siteops');
    fixture.detectChanges();
    expect(component.activeTab()).toBe('siteops');

    const siteOpsEl = fixture.nativeElement.querySelector('app-site-ops-workforce-tab');
    expect(siteOpsEl).toBeTruthy();
  });

  it('should detect when user has no access to an unassigned project', () => {
    authService.setUser(TEST_SUPERVISOR_USER);
    component.projectId.set('proj-unassigned-999');
    expect(component.hasAccess()).toBe(false);
  });

  it('should open and close project chat drawer', () => {
    expect(component.showChatDrawer()).toBe(false);

    const chatBtn = fixture.nativeElement.querySelector('.project-chat-btn') as HTMLButtonElement;
    expect(chatBtn).toBeTruthy();
    chatBtn.click();
    fixture.detectChanges();

    expect(component.showChatDrawer()).toBe(true);

    const drawer = fixture.nativeElement.querySelector('app-project-chat-drawer');
    expect(drawer).toBeTruthy();

    component.showChatDrawer.set(false);
    fixture.detectChanges();
    expect(component.showChatDrawer()).toBe(false);
  });

  it('should switch to quality tab and render app-digital-handover-tab', () => {
    component.setTab('quality');
    fixture.detectChanges();
    expect(component.activeTab()).toBe('quality');

    const handoverEl = fixture.nativeElement.querySelector('app-digital-handover-tab');
    expect(handoverEl).toBeTruthy();
  });
});

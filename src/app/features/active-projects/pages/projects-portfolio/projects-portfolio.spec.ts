import { MOCK_PROJECTS_LIST } from '../../../../../testing/fixtures/active-project.fixture';
import { ContractorProjectsService } from '../../../../shared/services/contractor-projects.service';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { AuthContextService } from '../../../../core/auth/auth-context.service';
import { TEST_CONTRACTOR_PM_USER, TEST_SUPERVISOR_USER } from '../../../../../testing/test-auth.fixtures';
import { UserRole } from '../../../../core/auth/auth.models';
import { ProjectsPortfolioComponent } from './projects-portfolio';

describe('ProjectsPortfolioComponent', () => {
  let component: ProjectsPortfolioComponent;
  let fixture: ComponentFixture<ProjectsPortfolioComponent>;
  let authService: AuthContextService;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [ProjectsPortfolioComponent],
      providers: [provideRouter([]), AuthContextService],
    }).compileComponents();

    authService = TestBed.inject(AuthContextService);
    authService.setUser(TEST_CONTRACTOR_PM_USER);

    TestBed.inject(ContractorProjectsService).hydrateForTesting(MOCK_PROJECTS_LIST);
    fixture = TestBed.createComponent(ProjectsPortfolioComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create the portfolio component', () => {
    expect(component).toBeTruthy();
  });

  it('should display all projects by default under PM role', () => {
    const list = component.filteredProjects();
    expect(list.length).toBeGreaterThan(0);
    expect(component.activeFilter()).toBe('ALL');
  });

  it('should filter projects by ACTIVE status when filter is changed', () => {
    component.setFilter('ACTIVE');
    const activeProjects = component.filteredProjects();
    expect(activeProjects.every((p) => p.status === 'ACTIVE')).toBe(true);
  });

  it('should filter projects by search query', () => {
    component.searchQuery.set('Kandy');
    const matched = component.filteredProjects();
    expect(matched.length).toBe(1);
    expect(matched[0].district).toBe('Kandy');
  });

  it('should restrict project visibility when authenticated as Site Supervisor', () => {
    // Switch to Site Supervisor with assignedProjectIds: ['proj-active-001']
    authService.setUser(TEST_SUPERVISOR_USER);
    expect(authService.isSupervisor()).toBe(true);

    const supervisorProjects = component.filteredProjects();
    expect(supervisorProjects.every((p) => authService.hasProjectAccess(p.id))).toBe(true);
    expect(supervisorProjects.length).toBe(1);
    expect(supervisorProjects[0].id).toBe('proj-active-001');
  });

  it('should calculate portfolio statistics correctly for PM', () => {
    const stats = component.portfolioStats();
    expect(stats.totalCount).toBeGreaterThan(0);
    expect(stats.activeCount).toBeGreaterThan(0);
    expect(stats.totalValueFormatted).toContain('LKR');
  });

  it('should create a contractor-originated project with join code and add it to portfolio', () => {
    component.openCreateModal();
    component.newTitle = 'Nugegoda Luxury Duplex';
    component.newDistrict = 'Colombo';
    component.newLocation = 'High Level Road, Nugegoda';
    component.newContractLkr = 14000000;
    component.newOwnerEmail = 'duplex.owner@test.lk';
    component.submitCreateProject();

    expect(component.createdSuccessProject()).toBeTruthy();
    expect(component.createdSuccessProject()?.inviteCode).toContain('BZ-');
    expect(component.allProjects().some((p) => p.name === 'Nugegoda Luxury Duplex')).toBe(true);
  });
});

import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { AuthContextService, MOCK_CONTRACTOR_PM_USER, MOCK_SUPERVISOR_USER } from '../../../../core/auth/auth-context.service';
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
    authService.setUser(MOCK_CONTRACTOR_PM_USER);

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
    authService.setUser(MOCK_SUPERVISOR_USER);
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
});

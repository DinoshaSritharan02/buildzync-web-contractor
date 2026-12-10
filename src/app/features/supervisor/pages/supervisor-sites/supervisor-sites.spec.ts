import { MOCK_MILESTONES, MOCK_PROJECTS_LIST, MOCK_TASKS } from '../../../../../testing/fixtures/active-project.fixture';
import { ContractorProjectsService } from '../../../../shared/services/contractor-projects.service';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { beforeEach, describe, expect, it } from 'vitest';
import { AuthContextService } from '../../../../core/auth/auth-context.service';
import { TEST_SUPERVISOR_USER } from '../../../../../testing/test-auth.fixtures';
import { SupervisorSitesComponent } from './supervisor-sites';

describe('SupervisorSitesComponent (CON-SCR-026)', () => {
  let component: SupervisorSitesComponent;
  let fixture: ComponentFixture<SupervisorSitesComponent>;
  let authService: AuthContextService;
  let router: Router;

  beforeEach(async () => {
    TestBed.resetTestingModule();
    await TestBed.configureTestingModule({
      imports: [SupervisorSitesComponent],
      providers: [provideRouter([]), AuthContextService],
    }).compileComponents();

    authService = TestBed.inject(AuthContextService);
    router = TestBed.inject(Router);
    authService.setUser(TEST_SUPERVISOR_USER);

    TestBed.inject(ContractorProjectsService).hydrateForTesting(MOCK_PROJECTS_LIST, MOCK_MILESTONES, MOCK_TASKS);
    fixture = TestBed.createComponent(SupervisorSitesComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create the SupervisorSitesComponent', () => {
    expect(component).toBeTruthy();
  });

  it('should list only assigned sites for the supervisor', () => {
    const sites = component.assignedSites();
    expect(sites.length).toBe(1);
    expect(sites[0].id).toBe('proj-active-001');
    expect(sites.every((s) => authService.hasProjectAccess(s.id))).toBe(true);
  });

  it('should filter sites by search query', () => {
    component.searchQuery.set('Colombo');
    expect(component.filteredSites().length).toBe(1);

    component.searchQuery.set('NonExistentSiteXYZ');
    expect(component.filteredSites().length).toBe(0);
  });

  it('should filter sites by district', () => {
    component.setDistrict('Colombo');
    expect(component.filteredSites().length).toBe(1);

    component.setDistrict('Galle');
    expect(component.filteredSites().length).toBe(0);
  });

  it('should navigate to specific site execution hub', () => {
    const navigateSpy = vi.spyOn(router, 'navigate');
    component.openSite('proj-active-001');
    expect(navigateSpy).toHaveBeenCalledWith(['/supervisor/sites', 'proj-active-001']);
  });

  it('should enforce zero commercial exposure in template', () => {
    const compiled = fixture.nativeElement as HTMLElement;
    expect(compiled.textContent).toContain('Zero Commercial & Rate Visibility');
    // Ensure no contract value or LKR amount is rendered
    expect(compiled.textContent).not.toContain('45,000,000');
    expect(compiled.textContent).not.toContain('LKR');
  });
});

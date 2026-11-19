import { TestBed } from '@angular/core/testing';
import { AuthContextService } from './auth-context.service';
import { UserRole } from './auth.models';

describe('AuthContextService', () => {
  let service: AuthContextService;

  beforeEach(() => {
    TestBed.configureTestingModule({});
    service = TestBed.inject(AuthContextService);
  });

  it('should initialize with Contractor PM role by default', () => {
    expect(service.isAuthenticated()).toBe(true);
    expect(service.currentRole()).toBe(UserRole.ContractorPM);
    expect(service.isPM()).toBe(true);
    expect(service.isSupervisor()).toBe(false);
  });

  it('should allow switching to Site Supervisor role', () => {
    service.switchRole(UserRole.SiteSupervisor);
    expect(service.currentRole()).toBe(UserRole.SiteSupervisor);
    expect(service.isPM()).toBe(false);
    expect(service.isSupervisor()).toBe(true);
  });

  it('should verify project access correctly for PM and Supervisor', () => {
    // PM has access to all organisation projects
    expect(service.hasProjectAccess('proj-active-001')).toBe(true);
    expect(service.hasProjectAccess('proj-other')).toBe(true);

    // Switch to supervisor with assigned project 'proj-active-001'
    service.switchRole(UserRole.SiteSupervisor);
    expect(service.hasProjectAccess('proj-active-001')).toBe(true);
    expect(service.hasProjectAccess('proj-unassigned')).toBe(false);
  });
});

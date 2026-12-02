import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { ContractorReportsComponent, OrgAuditEvent, ReportsStats } from './contractor-reports';
import { AuthContextService } from '../../../../core/auth/auth-context.service';
import { TEST_CONTRACTOR_PM_USER } from '../../../../../testing/test-auth.fixtures';

const SAMPLE_STATS: ReportsStats = {
  projectsTracked: 4,
  signedAgreements: 3,
  auditEventsCount: 4,
  notificationsCount: 2,
};

const SAMPLE_AUDIT_EVENTS: OrgAuditEvent[] = [
  {
    id: 'aud-01',
    timestamp: '2026-11-24T09:15:00Z',
    eventType: 'QUOTATION_SUBMITTED',
    category: 'Contract',
    actorName: 'Kamal Perera (PM)',
    actorRole: 'ContractorPM',
    projectRef: 'PRJ-2026-004',
    description: 'Submitted Quotation Revision v2 for Nawala Canalfront Townhouse',
    status: 'Immutable',
  },
  {
    id: 'aud-02',
    timestamp: '2026-11-23T14:30:00Z',
    eventType: 'PROGRESS_CLAIM_VERIFIED',
    category: 'Finance',
    actorName: 'Kamal Perera (PM)',
    actorRole: 'ContractorPM',
    projectRef: 'PRJ-2026-001',
    description: 'Verified bank remittance HNB-8839201 for Substructure Claim #1',
    status: 'Verified',
  },
  {
    id: 'aud-03',
    timestamp: '2026-11-22T11:00:00Z',
    eventType: 'MILESTONE_PUBLISHED',
    category: 'Milestone',
    actorName: 'Sunil Silva',
    actorRole: 'SiteSupervisor',
    projectRef: 'PRJ-2026-001',
    description: 'Published structural slab concrete pouring evidence to Project Owner',
    status: 'Published',
  },
  {
    id: 'aud-04',
    timestamp: '2026-11-21T16:45:00Z',
    eventType: 'SUPERVISOR_SCOPE_UPDATED',
    category: 'Security',
    actorName: 'Kamal Perera (PM)',
    actorRole: 'ContractorPM',
    projectRef: 'PRJ-2026-002',
    description: 'Updated site supervisor assignment for Colombo 07 site',
    status: 'Enforced',
  },
];

describe('ContractorReportsComponent', () => {
  let component: ContractorReportsComponent;
  let fixture: ComponentFixture<ContractorReportsComponent>;
  let authContext: AuthContextService;
  let httpTesting: HttpTestingController;

  const setupComponent = async (authenticated = true) => {
    sessionStorage.removeItem('buildzync_contractor_user');
    TestBed.resetTestingModule();
    await TestBed.configureTestingModule({
      imports: [ContractorReportsComponent],
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting(), AuthContextService],
    }).compileComponents();

    authContext = TestBed.inject(AuthContextService);
    httpTesting = TestBed.inject(HttpTestingController);
    if (authenticated) {
      authContext.setUser(TEST_CONTRACTOR_PM_USER);
    }

    fixture = TestBed.createComponent(ContractorReportsComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();

    if (authenticated) {
      const req = httpTesting.expectOne('/v1/contractor/reports/audit-logs');
      req.flush({ stats: SAMPLE_STATS, items: SAMPLE_AUDIT_EVENTS });
      fixture.detectChanges();
    }
  };

  afterEach(() => {
    httpTesting?.verify();
    TestBed.resetTestingModule();
  });

  it('should create ContractorReportsComponent and render page banner', async () => {
    await setupComponent(true);
    expect(component).toBeTruthy();
    const el = fixture.nativeElement as HTMLElement;
    expect(el.textContent).toContain('Organization Reports & Audit Trail');
  });

  it('should render 4 executive organization KPI stat cards', async () => {
    await setupComponent(true);
    const el = fixture.nativeElement as HTMLElement;

    expect(el.textContent).toContain('Projects Tracked');
    expect(el.textContent).toContain('Signed Agreements');
    expect(el.textContent).toContain('Compliance Audit Events');
    expect(el.textContent).toContain('Logged System Alerts');
    expect(component.stats().projectsTracked).toBe(4);
    expect(component.stats().signedAgreements).toBe(3);
  });

  it('should display chronological audit events from backend API', async () => {
    await setupComponent(true);
    expect(component.events().length).toBe(4);
    const el = fixture.nativeElement as HTMLElement;
    expect(el.textContent).toContain('QUOTATION_SUBMITTED');
  });

  it('should filter audit events by search text', async () => {
    await setupComponent(true);
    component.searchQuery.set('Remittance');
    fixture.detectChanges();
    expect(component.filteredEvents().length).toBe(1);
    expect(component.filteredEvents()[0].category).toBe('Finance');
  });

  it('should filter audit events by category dropdown', async () => {
    await setupComponent(true);
    component.selectedCategory.set('Security');
    fixture.detectChanges();
    expect(component.filteredEvents().every((e) => e.category === 'Security')).toBe(true);
  });

  it('should show empty state when search finds no matches and provide clear button', async () => {
    await setupComponent(true);
    component.searchQuery.set('xyz-no-matching-event-12345');
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    expect(el.textContent).toContain('No Audit Events Found');
    expect(el.textContent).toContain('Clear Filters');

    component.clearSearch();
    fixture.detectChanges();
    expect(component.searchQuery()).toBe('');
    expect(component.filteredEvents().length).toBe(component.events().length);
  });

  it('should initialize with empty audit events before authentication', async () => {
    await setupComponent(false);
    expect(component.events().length).toBe(0);
  });
});

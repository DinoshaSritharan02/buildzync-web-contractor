import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { ContractorDashboard } from './contractor-dashboard';
import { AuthContextService } from '../../core/auth/auth-context.service';
import { TEST_CONTRACTOR_PM_USER } from '../../../testing/test-auth.fixtures';

const SAMPLE_DASHBOARD_RESPONSE = {
  projects: [
    {
      id: 'proj-active-001',
      title: 'Cinnamon Gardens Modern Villa',
      district: 'Colombo 07',
      originType: 'OwnerProject',
      status: 'Active',
      reportedProgress: 64,
      acceptedProgress: 60,
      contractAmount: 'LKR 78,500,000',
      targetDate: '2026-12-20',
      coverImage: '/assets/images/phase1/portfolio_1.png',
    },
    {
      id: 'proj-active-002',
      title: 'Nawala Canalfront Townhouse',
      district: 'Colombo',
      originType: 'OwnerProject',
      status: 'Active',
      reportedProgress: 42,
      acceptedProgress: 40,
      contractAmount: 'LKR 46,200,000',
      targetDate: '2027-02-15',
      coverImage: '/assets/images/phase1/portfolio_1.png',
    },
    {
      id: 'proj-active-003',
      title: 'Kandy Hillside Eco Retreat',
      district: 'Kandy',
      originType: 'ContractorOriginated',
      status: 'Active',
      reportedProgress: 25,
      acceptedProgress: 25,
      contractAmount: 'LKR 34,900,000',
      targetDate: '2027-04-30',
      coverImage: '/assets/images/phase1/portfolio_1.png',
    },
  ],
  ownerLinkedCount: 2,
  awaitingCount: 1,
  openTendersCount: 3,
  pendingAgreementsCount: 1,
  activeStaffCount: 4,
  openIssuesCount: 1,
  actionQueueCount: 2,
};

describe('ContractorDashboard', () => {
  let component: ContractorDashboard;
  let fixture: ComponentFixture<ContractorDashboard>;
  let httpTesting: HttpTestingController;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [ContractorDashboard],
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting(), AuthContextService],
    }).compileComponents();

    TestBed.inject(AuthContextService).setUser(TEST_CONTRACTOR_PM_USER);
    httpTesting = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(ContractorDashboard);
    component = fixture.componentInstance;
    fixture.detectChanges();

    const req = httpTesting.expectOne('/v1/contractor/dashboard');
    req.flush(SAMPLE_DASHBOARD_RESPONSE);
    fixture.detectChanges();
    await fixture.whenStable();
  });

  afterEach(() => {
    httpTesting.verify();
    sessionStorage.removeItem('buildzync_contractor_user');
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  it('should render the operations command banner', () => {
    const compiled = fixture.nativeElement as HTMLElement;
    expect(compiled.querySelector('.bz-page-title')?.textContent).toContain(
      'Contractor Command Dashboard',
    );
    expect(compiled.querySelector('.bz-cmd-kicker')?.textContent).toContain(
      'Operations Overview',
    );
  });

  it('should render 3 executive KPI cards', () => {
    const compiled = fixture.nativeElement as HTMLElement;
    const cards = compiled.querySelectorAll('.bz-kpi-card');
    expect(cards.length).toBe(3);
  });

  it('should render project portfolio tiles loaded from backend API', () => {
    const compiled = fixture.nativeElement as HTMLElement;
    const tiles = compiled.querySelectorAll('.bz-project-tile');
    expect(tiles.length).toBe(3);
  });

  it('should render empty state and no mock projects or fake user identity when unauthenticated', () => {
    sessionStorage.removeItem('buildzync_contractor_user');
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [ContractorDashboard],
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting(), AuthContextService],
    });
    TestBed.inject(AuthContextService).clearSession();
    const prodFixture = TestBed.createComponent(ContractorDashboard);
    prodFixture.detectChanges();

    const compiled = prodFixture.nativeElement as HTMLElement;
    expect(compiled.querySelectorAll('.bz-project-tile').length).toBe(0);
    expect(compiled.textContent).not.toContain('Kamal Perera (PM)');
    expect(compiled.textContent).not.toContain('Colombo Horizon Luxury Residence');
    expect(compiled.textContent).toContain('No active projects loaded');
  });
});

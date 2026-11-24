import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { ContractorReportsComponent } from './contractor-reports';
import { AuthContextService, IS_DEV_MODE } from '../../../../core/auth/auth-context.service';

describe('ContractorReportsComponent', () => {
  let component: ContractorReportsComponent;
  let fixture: ComponentFixture<ContractorReportsComponent>;
  let authContext: AuthContextService;

  const setupComponent = async (isDev = true) => {
    TestBed.resetTestingModule();
    await TestBed.configureTestingModule({
      imports: [ContractorReportsComponent],
      providers: [
        provideRouter([]),
        { provide: IS_DEV_MODE, useValue: isDev },
        AuthContextService,
      ],
    }).compileComponents();

    authContext = TestBed.inject(AuthContextService);
    fixture = TestBed.createComponent(ContractorReportsComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  };

  afterEach(() => {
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

  it('should display chronological audit events in dev mode', async () => {
    await setupComponent(true);
    const el = fixture.nativeElement as HTMLElement;

    expect(component.events().length).toBeGreaterThan(0);
    expect(el.textContent).toContain('AgreementDualConfirmed');
    expect(el.textContent).toContain('BankCreditVerified');
    expect(el.textContent).toContain('Kamal Perera');
    expect(el.textContent).toContain('Hillside Residence — Kandy');
  });

  it('should filter audit events by search text', async () => {
    await setupComponent(true);
    component.searchQuery.set('BankCreditVerified');
    fixture.detectChanges();

    const filtered = component.filteredEvents();
    expect(filtered.length).toBe(1);
    expect(filtered[0].eventType).toBe('BankCreditVerified');
  });

  it('should filter audit events by category dropdown', async () => {
    await setupComponent(true);
    component.selectedCategory.set('Security');
    fixture.detectChanges();

    const filtered = component.filteredEvents();
    expect(filtered.every((e) => e.category === 'Security')).toBe(true);
    expect(filtered.length).toBe(2);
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

  it('should show Backend Pending notice when in production mode (IS_DEV_MODE=false)', async () => {
    await setupComponent(false);
    const el = fixture.nativeElement as HTMLElement;

    expect(authContext.isDevEnvironment()).toBe(false);
    expect(el.textContent).toContain('Backend Integration Pending:');
    expect(el.textContent).toContain('/v1/contractor/audit-trail');
    expect(component.events().length).toBe(0);
  });
});

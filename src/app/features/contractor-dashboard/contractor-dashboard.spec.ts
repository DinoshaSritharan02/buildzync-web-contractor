import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { ContractorDashboard } from './contractor-dashboard';
import { AuthContextService, IS_DEV_MODE, MOCK_CONTRACTOR_PM_USER } from '../../core/auth/auth-context.service';

describe('ContractorDashboard', () => {
  let component: ContractorDashboard;
  let fixture: ComponentFixture<ContractorDashboard>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [ContractorDashboard],
      providers: [
        provideRouter([]),
        { provide: IS_DEV_MODE, useValue: true },
        AuthContextService,
      ],
    }).compileComponents();

    TestBed.inject(AuthContextService).setUser(MOCK_CONTRACTOR_PM_USER);
    fixture = TestBed.createComponent(ContractorDashboard);
    component = fixture.componentInstance;
    fixture.detectChanges();
    await fixture.whenStable();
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

  it('should render project portfolio tiles in dev mode', () => {
    const compiled = fixture.nativeElement as HTMLElement;
    const tiles = compiled.querySelectorAll('.bz-project-tile');
    expect(tiles.length).toBe(3);
  });

  it('should not render mock PM projects, action queue, or fake user identity when IS_DEV_MODE is false', () => {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [ContractorDashboard],
      providers: [
        provideRouter([]),
        { provide: IS_DEV_MODE, useValue: false },
        AuthContextService,
      ],
    });
    const prodFixture = TestBed.createComponent(ContractorDashboard);
    prodFixture.detectChanges();

    const compiled = prodFixture.nativeElement as HTMLElement;
    expect(compiled.querySelectorAll('.bz-project-tile').length).toBe(0);
    expect(compiled.textContent).not.toContain('Kamal Perera (PM)');
    expect(compiled.textContent).not.toContain('Colombo Horizon Luxury Residence');
    expect(compiled.textContent).toContain('No active projects loaded');
  });
});

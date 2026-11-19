import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { ContractorDashboard } from './contractor-dashboard';
import { AuthContextService } from '../../core/auth/auth-context.service';

describe('ContractorDashboard', () => {
  let component: ContractorDashboard;
  let fixture: ComponentFixture<ContractorDashboard>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [ContractorDashboard],
      providers: [provideRouter([]), AuthContextService],
    }).compileComponents();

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

  it('should render project portfolio tiles', () => {
    const compiled = fixture.nativeElement as HTMLElement;
    const tiles = compiled.querySelectorAll('.bz-project-tile');
    expect(tiles.length).toBe(3);
  });
});

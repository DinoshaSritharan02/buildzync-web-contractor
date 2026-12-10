import { ComponentFixture, TestBed } from '@angular/core/testing';
import { StatusBadgeComponent } from './status-badge';

describe('StatusBadgeComponent', () => {
  let component: StatusBadgeComponent;
  let fixture: ComponentFixture<StatusBadgeComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [StatusBadgeComponent],
    }).compileComponents();

    fixture = TestBed.createComponent(StatusBadgeComponent);
    component = fixture.componentInstance;
  });

  it('should create', () => {
    fixture.componentRef.setInput('status', 'Active');
    fixture.detectChanges();
    expect(component).toBeTruthy();
  });

  it('should render semantic tone classes based on status', () => {
    const cases: Array<[string, string]> = [
      ['Active', '.bz-badge--success'],
      ['Pending Review', '.bz-badge--warning'],
      ['Rejected', '.bz-badge--danger'],
      ['Tendering', '.bz-badge--info'],
      ['HandedOver', '.bz-badge--orange'],
      ['OtherUnknown', '.bz-badge--neutral'],
    ];

    for (const [status, selector] of cases) {
      fixture.componentRef.setInput('status', status);
      fixture.detectChanges();
      const compiled = fixture.nativeElement as HTMLElement;
      expect(compiled.querySelector(selector)).toBeTruthy();
    }
  });

  it('should display custom label override when provided', () => {
    fixture.componentRef.setInput('status', 'Active');
    fixture.componentRef.setInput('label', 'Live Build');
    fixture.detectChanges();

    const compiled = fixture.nativeElement as HTMLElement;
    expect(compiled.textContent).toContain('Live Build');
    expect(compiled.textContent).not.toContain('Active');
  });
});

import { ComponentFixture, TestBed } from '@angular/core/testing';
import { DualProgressBarComponent } from './dual-progress-bar';

describe('DualProgressBarComponent', () => {
  let component: DualProgressBarComponent;
  let fixture: ComponentFixture<DualProgressBarComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [DualProgressBarComponent],
    }).compileComponents();

    fixture = TestBed.createComponent(DualProgressBarComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
    await fixture.whenStable();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  it('should render contractor reported and owner accepted progress labels', () => {
    fixture.componentRef.setInput('reported', 50);
    fixture.componentRef.setInput('accepted', 40);
    fixture.detectChanges();

    const compiled = fixture.nativeElement as HTMLElement;
    expect(compiled.textContent).toContain('Contractor Reported Progress');
    expect(compiled.textContent).toContain('Owner Accepted Progress');
    expect(compiled.textContent).toContain('50%');
    expect(compiled.textContent).toContain('40%');
  });
});

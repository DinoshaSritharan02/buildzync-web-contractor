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

  it('should render contractor reported and owner accepted progress labels and widths', () => {
    fixture.componentRef.setInput('reported', 50);
    fixture.componentRef.setInput('accepted', 40);
    fixture.detectChanges();

    const compiled = fixture.nativeElement as HTMLElement;
    expect(compiled.textContent).toContain('Contractor Reported Progress');
    expect(compiled.textContent).toContain('Owner Accepted Progress');
    expect(compiled.textContent).toContain('50%');
    expect(compiled.textContent).toContain('40%');

    const reportedFill = compiled.querySelector('.reported-fill') as HTMLElement;
    const acceptedFill = compiled.querySelector('.accepted-fill') as HTMLElement;
    expect(reportedFill.style.width).toBe('50%');
    expect(acceptedFill.style.width).toBe('40%');
  });

  it('should apply dark class and grid layout when inputs are enabled', () => {
    fixture.componentRef.setInput('dark', true);
    fixture.componentRef.setInput('sideBySide', true);
    fixture.detectChanges();

    const compiled = fixture.nativeElement as HTMLElement;
    const wrapper = compiled.firstElementChild as HTMLElement;
    expect(wrapper.classList.contains('is-dark')).toBe(true);
    expect(wrapper.style.display).toBe('grid');
  });
});

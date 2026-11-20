import { ComponentFixture, TestBed } from '@angular/core/testing';
import { StateFeedbackComponent } from './state-feedback';

describe('StateFeedbackComponent', () => {
  let component: StateFeedbackComponent;
  let fixture: ComponentFixture<StateFeedbackComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [StateFeedbackComponent],
    }).compileComponents();

    fixture = TestBed.createComponent(StateFeedbackComponent);
    component = fixture.componentInstance;
  });

  it('should render loading spinner and status text', () => {
    fixture.componentRef.setInput('state', 'loading');
    fixture.componentRef.setInput('title', 'Loading projects...');
    fixture.detectChanges();

    const compiled = fixture.nativeElement as HTMLElement;
    expect(compiled.querySelector('.bz-state-box--loading')).toBeTruthy();
    expect(compiled.querySelector('.bz-spinner')).toBeTruthy();
    expect(compiled.textContent).toContain('Loading projects...');
  });

  it('should render ApiError metadata and emit retry when clicked', () => {
    const retrySpy = vi.fn();
    component.retry.subscribe(retrySpy);

    fixture.componentRef.setInput('state', 'error');
    fixture.componentRef.setInput('retryable', true);
    fixture.componentRef.setInput('error', {
      status: 500,
      title: 'Server Error',
      detail: 'Database unavailable',
      code: 'DB_DOWN',
      traceId: 'trace-999',
    });
    fixture.detectChanges();

    const compiled = fixture.nativeElement as HTMLElement;
    expect(compiled.querySelector('.bz-state-box--error')).toBeTruthy();
    expect(compiled.textContent).toContain('Server Error');
    expect(compiled.textContent).toContain('Database unavailable');
    expect(compiled.textContent).toContain('DB_DOWN');
    expect(compiled.textContent).toContain('trace-999');

    const retryBtn = compiled.querySelector('button') as HTMLButtonElement;
    retryBtn.click();
    expect(retrySpy).toHaveBeenCalledTimes(1);
  });

  it('should render empty state card', () => {
    fixture.componentRef.setInput('state', 'empty');
    fixture.componentRef.setInput('title', 'No projects yet');
    fixture.componentRef.setInput('message', 'Awaiting project activation.');
    fixture.detectChanges();

    const compiled = fixture.nativeElement as HTMLElement;
    expect(compiled.querySelector('.bz-state-box--empty')).toBeTruthy();
    expect(compiled.textContent).toContain('No projects yet');
    expect(compiled.textContent).toContain('Awaiting project activation.');
  });
});

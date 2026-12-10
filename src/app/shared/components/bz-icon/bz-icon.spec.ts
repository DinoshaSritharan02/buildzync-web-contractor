import { ComponentFixture, TestBed } from '@angular/core/testing';
import { BzIconComponent } from './bz-icon';

describe('BzIconComponent', () => {
  let component: BzIconComponent;
  let fixture: ComponentFixture<BzIconComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [BzIconComponent],
    }).compileComponents();

    fixture = TestBed.createComponent(BzIconComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
    await fixture.whenStable();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  it('should render an svg element with default size and fallback circle', () => {
    const compiled = fixture.nativeElement as HTMLElement;
    const svg = compiled.querySelector('svg');
    expect(svg).toBeTruthy();
    expect(svg?.getAttribute('width')).toBe('18');
    expect(svg?.querySelector('circle')).toBeTruthy();
  });

  it('should switch svg paths when name and size inputs change', () => {
    fixture.componentRef.setInput('name', 'dashboard');
    fixture.componentRef.setInput('size', 24);
    fixture.detectChanges();

    const svg = (fixture.nativeElement as HTMLElement).querySelector('svg');
    expect(svg?.getAttribute('width')).toBe('24');
    expect(svg?.querySelectorAll('rect').length).toBe(4);
  });
});

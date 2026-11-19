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

  it('should render an svg element', () => {
    const compiled = fixture.nativeElement as HTMLElement;
    expect(compiled.querySelector('svg')).toBeTruthy();
  });
});

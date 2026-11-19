import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { ContractorShell } from './contractor-shell';
import { AuthContextService } from '../../core/auth/auth-context.service';

describe('ContractorShell', () => {
  let component: ContractorShell;
  let fixture: ComponentFixture<ContractorShell>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [ContractorShell],
      providers: [provideRouter([]), AuthContextService],
    }).compileComponents();

    fixture = TestBed.createComponent(ContractorShell);
    component = fixture.componentInstance;
    fixture.detectChanges();
    await fixture.whenStable();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  it('should render brand title', () => {
    const compiled = fixture.nativeElement as HTMLElement;
    expect(compiled.querySelector('.brand')?.textContent).toContain('BuildZync');
  });

  it('should render navigation links', () => {
    const compiled = fixture.nativeElement as HTMLElement;
    const navLinks = compiled.querySelectorAll('.nav-item');
    expect(navLinks.length).toBeGreaterThanOrEqual(5);
  });

  it('should display current user full name and role', () => {
    const compiled = fixture.nativeElement as HTMLElement;
    expect(compiled.querySelector('.user-name')?.textContent).toContain('Kamal Perera (PM)');
    expect(compiled.querySelector('.user-role')?.textContent).toContain('ContractorPM');
  });

  it('should render portal topbar title', () => {
    const compiled = fixture.nativeElement as HTMLElement;
    expect(compiled.querySelector('.bz-topbar-title')?.textContent).toContain(
      'Contractor Commercial & Operations Portal',
    );
  });

  it('should render notifications bell and user initials', () => {
    const compiled = fixture.nativeElement as HTMLElement;
    expect(compiled.querySelector('.bz-icon-notif-btn')).toBeTruthy();
    expect(compiled.querySelector('.bz-avatar-chip')?.textContent?.trim()).toBe('KP');
  });
});

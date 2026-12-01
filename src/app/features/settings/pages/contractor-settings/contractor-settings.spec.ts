import { TEST_CONTRACTOR_PM_USER, TEST_SUPERVISOR_USER } from '../../../../../testing/test-auth.fixtures';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { ContractorSettingsComponent } from './contractor-settings';
import { AuthContextService } from '../../../../core/auth/auth-context.service';
import { UserRole } from '../../../../core/auth/auth.models';

describe('ContractorSettingsComponent', () => {
  let component: ContractorSettingsComponent;
  let fixture: ComponentFixture<ContractorSettingsComponent>;
  let authContext: AuthContextService;

  beforeEach(async () => {
    TestBed.resetTestingModule();
    if (typeof globalThis.localStorage?.getItem !== 'function') {
      const store = new Map<string, string>();
      Object.defineProperty(globalThis, 'localStorage', {
        configurable: true,
        value: {
          getItem: (k: string) => store.get(k) ?? null,
          setItem: (k: string, v: string) => { store.set(k, String(v)); },
          removeItem: (k: string) => { store.delete(k); },
          clear: () => { store.clear(); },
          key: (i: number) => Array.from(store.keys())[i] ?? null,
          get length() { return store.size; },
        },
      });
    }

    await TestBed.configureTestingModule({
      imports: [ContractorSettingsComponent],
      providers: [
        provideRouter([]),
        AuthContextService,
      ],
    }).compileComponents();

    authContext = TestBed.inject(AuthContextService);
    fixture = TestBed.createComponent(ContractorSettingsComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  afterEach(() => {
    localStorage.removeItem('bz_preferred_locale');
  });

  it('should create ContractorSettingsComponent and render banner title', () => {
    expect(component).toBeTruthy();
    const el = fixture.nativeElement as HTMLElement;
    expect(el.textContent).toContain('Account Settings, Language & Policies');
  });

  it('should display account summary for ContractorPM', () => {
    authContext.setUser(TEST_CONTRACTOR_PM_USER);
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    expect(el.textContent).toContain('Kamal Perera (PM)');
    expect(el.textContent).toContain('kamal@lankacrest.lk');
    expect(el.textContent).toContain('Contractor Project Manager');
    expect(el.textContent).toContain('Lanka Crest Builders (Pvt) Ltd');
  });

  it('should display account summary for SiteSupervisor', () => {
    authContext.setUser(TEST_SUPERVISOR_USER);
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    expect(el.textContent).toContain('Sunil Silva');
    expect(el.textContent).toContain('Site Supervisor');
  });

  it('should update language preference to ta and persist in localStorage', () => {
    component.changeLocale('ta');
    fixture.detectChanges();

    expect(component.selectedLocale()).toBe('ta');
    expect(localStorage.getItem('bz_preferred_locale')).toBe('ta');
    expect(component.localeSaveSuccess()).toContain('Tamil');
  });

  it('should update language preference to si and persist in localStorage', () => {
    component.changeLocale('si');
    fixture.detectChanges();

    expect(component.selectedLocale()).toBe('si');
    expect(localStorage.getItem('bz_preferred_locale')).toBe('si');
    expect(component.localeSaveSuccess()).toContain('Sinhala');
  });

  it('should display active security token version without exposing raw secrets', () => {
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    expect(el.textContent).toContain('Active Security Token Version: v1');
    expect(el.textContent).toContain('Session Security Protected');
    expect(el.textContent).not.toContain('eyJhbGciOi'); // No JWT secret
    expect(el.textContent).not.toContain('refreshToken:');
  });

  it('should render the three approved governance policy sections', () => {
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;

    expect(el.textContent).toContain('Data Retention & Audit Policy');
    expect(el.textContent).toContain('Multi-Role Commercial Redaction Policy');
    expect(el.textContent).toContain('Dual-Confirmation Commercial Rule');
    expect(el.textContent).toContain('v2.4');
  });
});

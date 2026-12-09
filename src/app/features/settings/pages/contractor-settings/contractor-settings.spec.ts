import { TEST_CONTRACTOR_PM_USER, TEST_SUPERVISOR_USER } from '../../../../../testing/test-auth.fixtures';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ContractorSettingsComponent } from './contractor-settings';
import { AuthContextService } from '../../../../core/auth/auth-context.service';
import { AuthService } from '../../../../core/auth/auth.service';
import { API_CONFIG } from '../../../../core/http/api-config';
import { UserRole } from '../../../../core/auth/auth.models';

describe('ContractorSettingsComponent', () => {
  let component: ContractorSettingsComponent;
  let fixture: ComponentFixture<ContractorSettingsComponent>;
  let authContext: AuthContextService;
  let http: HttpTestingController;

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
        provideRouter([{ path: 'auth', children: [] }]),
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: API_CONFIG, useValue: { baseUrl: '/v1', timeoutMs: 30000 } },
        AuthContextService,
        AuthService,
      ],
    }).compileComponents();

    authContext = TestBed.inject(AuthContextService);
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(ContractorSettingsComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  afterEach(() => {
    http.verify();
    localStorage.removeItem('bz_preferred_locale');
  });

  it('should create ContractorSettingsComponent and render banner title', () => {
    expect(component).toBeTruthy();
    const el = fixture.nativeElement as HTMLElement;
    expect(el.textContent).toContain('Account Settings & Language');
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

  it('should not display Session Security Protected card or raw secrets', () => {
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    expect(el.textContent).not.toContain('Active Security Token Version');
    expect(el.textContent).not.toContain('Session Security Protected');
    expect(el.textContent).not.toContain('eyJhbGciOi'); // No JWT secret
    expect(el.textContent).not.toContain('refreshToken:');
  });

  it('should not render Platform Policies & Governance Terms section', () => {
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;

    expect(el.textContent).not.toContain('Platform Policies & Governance Terms');
    expect(el.textContent).not.toContain('Data Retention & Audit Policy');
    expect(el.textContent).not.toContain('Multi-Role Commercial Redaction Policy');
    expect(el.textContent).not.toContain('Dual-Confirmation Commercial Rule');
  });

  it('validates and submits password change and manual account deactivation', async () => {
    authContext.setUser(TEST_CONTRACTOR_PM_USER);

    component.pwCurrent = 'OldPass@123';
    component.pwNew = 'NewPass@123';
    component.pwConfirm = 'Mismatch';
    await component.submitChangePassword();
    expect(component.pwError()).toContain('do not match');

    component.pwConfirm = 'NewPass@123';
    const pwPromise = component.submitChangePassword();
    const pwReq = http.expectOne('/v1/me/change-password');
    expect(pwReq.request.body).toEqual({ currentPassword: 'OldPass@123', newPassword: 'NewPass@123' });
    pwReq.flush({ ok: true });
    await pwPromise;
    expect(component.pwSuccess()).toContain('Password updated');

    component.deactivatePassword = 'NewPass@123';
    const deactPromise = component.submitDeactivateAccount();
    const deactReq = http.expectOne('/v1/me/deactivate-account');
    expect(deactReq.request.body).toEqual({ currentPassword: 'NewPass@123', confirmationText: null });
    deactReq.flush({ ok: true, deactivated: true });
    await deactPromise;
    expect(authContext.isAuthenticated()).toBe(false);
  });
});

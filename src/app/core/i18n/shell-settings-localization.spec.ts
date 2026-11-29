import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { AuthContextService } from '../auth/auth-context.service';
import { I18nService } from './i18n.service';
import { LOCALE_STORAGE_KEY } from './i18n.types';
import { ContractorSettingsComponent } from '../../features/settings/pages/contractor-settings/contractor-settings';
import { ContractorShell } from '../../shells/contractor-shell/contractor-shell';
import {
  TEST_CONTRACTOR_PM_USER,
  TEST_SUPERVISOR_USER,
} from '../../../testing/test-auth.fixtures';

describe('Settings & Shell Live Localization (en / ta / si)', () => {
  let i18n: I18nService;

  beforeEach(() => {
    localStorage.removeItem(LOCALE_STORAGE_KEY);
  });

  afterEach(() => {
    i18n?.setLocale('en');
    localStorage.removeItem(LOCALE_STORAGE_KEY);
  });

  it('switches ContractorSettingsComponent live across en, ta, and si', async () => {
    await TestBed.configureTestingModule({
      imports: [ContractorSettingsComponent],
      providers: [provideRouter([]), AuthContextService],
    }).compileComponents();

    i18n = TestBed.inject(I18nService);
    i18n.setLocale('en');

    const fixture: ComponentFixture<ContractorSettingsComponent> = TestBed.createComponent(
      ContractorSettingsComponent,
    );
    const auth = TestBed.inject(AuthContextService);
    auth.setUser(TEST_CONTRACTOR_PM_USER);
    fixture.detectChanges();

    expect(fixture.nativeElement.textContent).toContain('Account Settings, Language & Policies');

    fixture.componentInstance.changeLocale('ta');
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('கணக்கு அமைப்புகள், மொழி & கொள்கைகள்');
    expect(fixture.nativeElement.textContent).toContain('தரவு தக்கவைப்பு & தணிக்கைக் கொள்கை');

    fixture.componentInstance.changeLocale('si');
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('ගිණුම් සැකසුම්, භාෂාව සහ ප්‍රතිපත්ති');
    expect(fixture.nativeElement.textContent).toContain('දත්ත රඳවා ගැනීමේ සහ විගණන ප්‍රතිපත්තිය');
  });

  it('switches ContractorShell live for both ContractorPM and SiteSupervisor roles', async () => {
    await TestBed.configureTestingModule({
      imports: [ContractorShell],
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        AuthContextService,
      ],
    }).compileComponents();

    i18n = TestBed.inject(I18nService);
    i18n.setLocale('en');

    const fixture = TestBed.createComponent(ContractorShell);
    const auth = TestBed.inject(AuthContextService);
    auth.setUser(TEST_CONTRACTOR_PM_USER);
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('.bz-nav')?.textContent).toContain(
      'Contractor Dashboard',
    );

    i18n.setLocale('ta');
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.bz-nav')?.textContent).toContain(
      'ஒப்பந்ததாரர் முகப்பு',
    );
    expect(fixture.nativeElement.querySelector('.bz-topbar-title')?.textContent).toContain(
      'ஒப்பந்ததாரர் வணிக மற்றும் செயல்பாட்டுத் தளம்',
    );

    auth.setUser(TEST_SUPERVISOR_USER);
    i18n.setLocale('si');
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.bz-nav')?.textContent).toContain(
      'පරීක්ෂක පුවරුව',
    );
    expect(fixture.nativeElement.querySelector('.bz-topbar-title')?.textContent).toContain(
      'වැඩබිම් මෙහෙයුම් සහ ක්‍රියාත්මක කිරීමේ ද්වාරය',
    );
  });
});

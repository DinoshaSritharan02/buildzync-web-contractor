import { TestBed } from '@angular/core/testing';
import { I18nService } from './i18n.service';
import { EN_TRANSLATIONS } from './locales/en';
import { SI_TRANSLATIONS } from './locales/si';
import { TA_TRANSLATIONS } from './locales/ta';
import { LOCALE_STORAGE_KEY } from './i18n.types';

describe('I18nService', () => {
  let service: I18nService;

  beforeEach(() => {
    localStorage.removeItem(LOCALE_STORAGE_KEY);
    TestBed.configureTestingModule({});
    service = TestBed.inject(I18nService);
    service.setLocale('en');
  });

  afterEach(() => {
    service.setLocale('en');
    localStorage.removeItem(LOCALE_STORAGE_KEY);
  });

  it('defaults to en when no stored locale exists', () => {
    expect(service.locale()).toBe('en');
    expect(document.documentElement.lang).toBe('en');
  });

  it('switches locale cleanly between en, ta, and si and persists to localStorage', () => {
    service.setLocale('ta');
    expect(service.locale()).toBe('ta');
    expect(localStorage.getItem(LOCALE_STORAGE_KEY)).toBe('ta');
    expect(document.documentElement.lang).toBe('ta');
    expect(service.t('shell.navContractorDashboard')).toBe('ஒப்பந்ததாரர் முகப்பு');

    service.setLocale('si');
    expect(service.locale()).toBe('si');
    expect(localStorage.getItem(LOCALE_STORAGE_KEY)).toBe('si');
    expect(document.documentElement.lang).toBe('si');
    expect(service.t('shell.navContractorDashboard')).toBe('කොන්ත්‍රාත්කරු පුවරුව');
  });

  it('falls back safely to en when an invalid locale code is passed', () => {
    service.setLocale('fr' as never);
    expect(service.locale()).toBe('en');
  });

  it('interpolates named parameters without leaving raw placeholders', () => {
    expect(service.t('shell.notificationsInboxTitle', { count: 4 })).toBe(
      'Notifications Inbox (4 unread)',
    );
    service.setLocale('ta');
    expect(service.t('shell.notificationsInboxTitle', { count: 4 })).toBe(
      'அறிவிப்புப் பெட்டி (4 படிக்காதவை)',
    );
    service.setLocale('si');
    expect(service.t('shell.notificationsInboxTitle', { count: 4 })).toBe(
      'දැනුම්දීම් (නොකියවූ 4)',
    );
  });

  it('maintains 100% key parity, non-empty strings, and matching placeholders across en, ta, and si', () => {
    const sections = Object.keys(EN_TRANSLATIONS) as (keyof typeof EN_TRANSLATIONS)[];
    for (const section of sections) {
      const enSec = EN_TRANSLATIONS[section] as Record<string, string>;
      const taSec = TA_TRANSLATIONS[section] as Record<string, string>;
      const siSec = SI_TRANSLATIONS[section] as Record<string, string>;

      expect(Object.keys(taSec).sort()).toEqual(Object.keys(enSec).sort());
      expect(Object.keys(siSec).sort()).toEqual(Object.keys(enSec).sort());

      for (const key of Object.keys(enSec)) {
        const enVal = enSec[key];
        const taVal = taSec[key];
        const siVal = siSec[key];

        expect(enVal.trim().length, `${section}.${key} (en)`).toBeGreaterThan(0);
        expect(taVal.trim().length, `${section}.${key} (ta)`).toBeGreaterThan(0);
        expect(siVal.trim().length, `${section}.${key} (si)`).toBeGreaterThan(0);

        const enVars = Array.from(enVal.matchAll(/\{\{(\w+)\}\}/g), (m) => m[1]).sort();
        const taVars = Array.from(taVal.matchAll(/\{\{(\w+)\}\}/g), (m) => m[1]).sort();
        const siVars = Array.from(siVal.matchAll(/\{\{(\w+)\}\}/g), (m) => m[1]).sort();

        expect(taVars, `${section}.${key} (ta placeholders)`).toEqual(enVars);
        expect(siVars, `${section}.${key} (si placeholders)`).toEqual(enVars);
      }
    }
  });
});

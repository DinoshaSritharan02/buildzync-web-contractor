import { computed, Injectable, signal } from '@angular/core';
import {
  LOCALE_STORAGE_KEY,
  LocaleCode,
  SUPPORTED_LOCALES,
  TranslationParams,
} from './i18n.types';
import { EN_TRANSLATIONS } from './locales/en';
import { SI_TRANSLATIONS } from './locales/si';
import { TA_TRANSLATIONS } from './locales/ta';

type ShallowTranslationKey<T> = {
  [S in keyof T & string]: `${S}.${keyof T[S] & string}`;
}[keyof T & string];

export type TranslationKey = ShallowTranslationKey<typeof EN_TRANSLATIONS>;

const TRANSLATION_BUNDLES = {
  en: EN_TRANSLATIONS,
  ta: TA_TRANSLATIONS,
  si: SI_TRANSLATIONS,
} as const;

const STATUS_KEY_MAP: Record<string, TranslationKey> = {
  active: 'shared.statusActive',
  verified: 'shared.statusVerified',
  pending: 'shared.statusPending',
  approved: 'shared.statusApproved',
  accepted: 'shared.statusAccepted',
  rejected: 'shared.statusRejected',
  draft: 'shared.statusDraft',
  submitted: 'shared.statusSubmitted',
  'under review': 'shared.statusUnderReview',
  under_review: 'shared.statusUnderReview',
  underreview: 'shared.statusUnderReview',
  blocked: 'shared.statusBlocked',
  completed: 'shared.statusCompleted',
  'in progress': 'shared.statusInProgress',
  in_progress: 'shared.statusInProgress',
  inprogress: 'shared.statusInProgress',
  assigned: 'shared.statusAssigned',
  open: 'shared.statusOpen',
  closed: 'shared.statusClosed',
  declined: 'shared.statusDeclined',
  expired: 'shared.statusExpired',
  awarded: 'shared.statusAwarded',
  notselected: 'shared.statusNotSelected',
  not_selected: 'shared.statusNotSelected',
  cancelled: 'shared.statusCancelled',
  canceled: 'shared.statusCancelled',
  paid: 'shared.statusPaid',
  partial: 'shared.statusPartial',
  discrepancy: 'shared.statusDiscrepancy',
  published: 'shared.statusPublished',
  'clarification requested': 'shared.statusClarificationRequested',
  clarification_requested: 'shared.statusClarificationRequested',
  acknowledged: 'shared.statusAcknowledged',
  superseded: 'shared.statusSuperseded',
};

function isSupportedLocale(value: unknown): value is LocaleCode {
  return typeof value === 'string' && (SUPPORTED_LOCALES as readonly string[]).includes(value);
}

function readStoredLocale(): LocaleCode {
  try {
    if (typeof localStorage === 'undefined') return 'en';
    const raw = localStorage.getItem(LOCALE_STORAGE_KEY);
    return isSupportedLocale(raw) ? raw : 'en';
  } catch {
    return 'en';
  }
}

function syncDocumentLang(code: LocaleCode): void {
  try {
    if (typeof document !== 'undefined' && document.documentElement) {
      document.documentElement.lang = code;
    }
  } catch {
    // Ignore non-browser environments
  }
}

@Injectable({
  providedIn: 'root',
})
export class I18nService {
  private readonly _locale = signal<LocaleCode>(readStoredLocale());

  readonly locale = this._locale.asReadonly();

  readonly currentBundle = computed(() => TRANSLATION_BUNDLES[this._locale()]);

  constructor() {
    syncDocumentLang(this._locale());
  }

  setLocale(next: LocaleCode): void {
    const safeLocale: LocaleCode = isSupportedLocale(next) ? next : 'en';
    this._locale.set(safeLocale);
    syncDocumentLang(safeLocale);
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(LOCALE_STORAGE_KEY, safeLocale);
      }
    } catch {
      // Ignore storage write errors in restricted contexts
    }
  }

  t(key: TranslationKey, params?: TranslationParams): string {
    const code = this._locale();
    const dotIdx = key.indexOf('.');
    if (dotIdx <= 0) return key;

    const section = key.slice(0, dotIdx);
    const entry = key.slice(dotIdx + 1);

    const activeBundle = TRANSLATION_BUNDLES[code] as Record<string, Record<string, string>>;
    const fallbackBundle = EN_TRANSLATIONS as unknown as Record<string, Record<string, string>>;

    const rawTemplate = activeBundle[section]?.[entry] ?? fallbackBundle[section]?.[entry] ?? key;

    if (!params) {
      return rawTemplate;
    }

    return rawTemplate.replace(/\{\{(\w+)\}\}/g, (_, token: string) => {
      const val = params[token];
      return val !== undefined && val !== null ? String(val) : '';
    });
  }

  statusLabel(rawStatus: string): string {
    if (!rawStatus) return rawStatus;
    const normalized = rawStatus.trim().toLowerCase();
    const mappedKey = STATUS_KEY_MAP[normalized];
    if (!mappedKey) return rawStatus;
    return this.t(mappedKey);
  }
}

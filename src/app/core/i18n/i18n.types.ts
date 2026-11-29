export type LocaleCode = 'en' | 'ta' | 'si';

export type TranslationParams = Record<string, string | number>;

export type DeepTranslationTree<T> = {
  readonly [K in keyof T]: T[K] extends string ? string : DeepTranslationTree<T[K]>;
};

export const SUPPORTED_LOCALES: readonly LocaleCode[] = ['en', 'ta', 'si'] as const;

export const LOCALE_STORAGE_KEY = 'bz_preferred_locale';

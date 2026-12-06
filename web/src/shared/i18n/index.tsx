import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { localeMessages } from './locales';
import { en, type Message, type TranslationKey } from './messages';
import { DISPLAY_NAME } from '../brand';

export type { Message, TranslationKey } from './messages';

export const LANGUAGE_STORAGE_KEY = 'pinchtube-language';
export const languages = [
  { code: 'system', name: 'System default' }, { code: 'en', name: 'English' }, { code: 'ru', name: 'Русский' },
  { code: 'kk', name: 'Қазақша' }, { code: 'uk', name: 'Українська' }, { code: 'es', name: 'Español' },
  { code: 'fr', name: 'Français' }, { code: 'be', name: 'Беларуская' }, { code: 'de', name: 'Deutsch' },
] as const;
export type Language = (typeof languages)[number]['code'];
export type Locale = Exclude<Language, 'system'>;
const supported = new Set<Locale>(['en', 'ru', 'kk', 'uk', 'es', 'fr', 'be', 'de']);

export function resolveLocale(language: Language, browserLanguages = typeof navigator === 'undefined' ? [] : navigator.languages): Locale {
  if (language !== 'system') return language;
  for (const browserLanguage of browserLanguages) {
    const locale = browserLanguage.toLowerCase().split('-')[0] as Locale;
    if (supported.has(locale)) return locale;
  }
  return 'en';
}
function readLanguage(): Language { try { const stored = localStorage.getItem(LANGUAGE_STORAGE_KEY); return languages.some(({ code }) => code === stored) ? stored as Language : 'system'; } catch { return 'system'; } }
function format(message: Message, locale: Locale, values: Record<string, string | number>): string {
  const template = typeof message === 'string' ? message : message[new Intl.PluralRules(locale).select(Number(values.count ?? 0)) === 'one' ? 'one' : 'other'];
  return template.replace(/\{(\w+)\}/g, (_, name: string) => String(values[name] ?? `{${name}}`)).replaceAll('PinchTube', DISPLAY_NAME);
}
interface I18nValue { language: Language; locale: Locale; setLanguage: (language: Language) => void; t: (key: TranslationKey, values?: Record<string, string | number>) => string; formatDate: (value: Date | number, options?: Intl.DateTimeFormatOptions) => string; formatNumber: (value: number, options?: Intl.NumberFormatOptions) => string; formatRelativeTime: (value: number, unit: Intl.RelativeTimeFormatUnit) => string; }
const I18nContext = createContext<I18nValue | null>(null);
export function I18nProvider({ children }: { children: ReactNode }) {
  const [language, setLanguageState] = useState<Language>(readLanguage);
  const locale = resolveLocale(language);
  useEffect(() => { document.documentElement.lang = locale; }, [locale]);
  const setLanguage = (next: Language) => { setLanguageState(next); try { localStorage.setItem(LANGUAGE_STORAGE_KEY, next); } catch { /* private browsing */ } };
  const value = useMemo<I18nValue>(() => ({ language, locale, setLanguage, t: (key, values = {}) => format(localeMessages[locale][key] ?? en[key], locale, values), formatDate: (value, options) => new Intl.DateTimeFormat(locale, options).format(value), formatNumber: (value, options) => new Intl.NumberFormat(locale, options).format(value), formatRelativeTime: (value, unit) => new Intl.RelativeTimeFormat(locale, { numeric: 'auto' }).format(value, unit) }), [language, locale]);
  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}
export function useI18n(): I18nValue { const value = useContext(I18nContext); if (!value) throw new Error('useI18n must be used inside I18nProvider'); return value; }

import { describe, expect, it } from 'vitest';
import { localeMessages } from './locales';
import { en, type Message } from './messages';
import { resolveLocale } from '.';

function interpolationParameters(message: Message): string[] {
  const templates = typeof message === 'string' ? [message] : Object.values(message);
  return [...new Set(templates.flatMap((template) => [...template.matchAll(/\{(\w+)\}/g)].map(([, parameter]) => parameter)))].sort();
}

describe('i18n catalogues', () => {
  const englishKeys = Object.keys(en).sort();

  it('requires every locale to provide every English key itself', () => {
    for (const [locale, messages] of Object.entries(localeMessages)) {
      expect(Object.keys(messages).sort(), locale).toEqual(englishKeys);
      for (const key of englishKeys) {
        expect(Object.prototype.hasOwnProperty.call(messages, key), `${locale}.${key}`).toBe(true);
      }
    }
  });

  it('keeps interpolation parameters and plural structures aligned with English', () => {
    for (const [locale, messages] of Object.entries(localeMessages)) {
      for (const key of englishKeys) {
        const englishMessage = en[key as keyof typeof en];
        const message = messages[key as keyof typeof messages];
        expect(interpolationParameters(message), `${locale}.${key}`).toEqual(interpolationParameters(englishMessage));
        expect(typeof message, `${locale}.${key}`).toBe(typeof englishMessage);
        if (typeof englishMessage !== 'string') {
          expect(typeof message).not.toBe('string');
          if (typeof message !== 'string') expect(Object.keys(message).sort(), `${locale}.${key}`).toEqual(Object.keys(englishMessage).sort());
        }
      }
    }
  });

  it('uses a supported browser language for System default and otherwise English', () => {
    expect(resolveLocale('system', ['de-CH', 'en-US'])).toBe('de');
    expect(resolveLocale('system', ['ja-JP'])).toBe('en');
  });
});

import { IconCheck, IconChevronLeft, IconChevronRight, IconLanguage } from '../ui/Icons';
import { languages, useI18n } from '.';

export function LanguageMenuItem({ onOpen }: { onOpen: () => void }) {
  const { language, t } = useI18n();
  const current = languages.find(({ code }) => code === language)?.name ?? languages[1].name;
  return <button className="profile-menu-item language-menu-trigger" role="menuitem" onClick={onOpen}><IconLanguage /><span>{t('language.label')}</span><span className="language-current">{language === 'system' ? t('language.system') : current}</span><IconChevronRight /></button>;
}
export function LanguageMenu({ onBack, className = '', backLabel }: { onBack: () => void; className?: string; backLabel?: string }) {
  const { language, setLanguage, t } = useI18n();
  return <div className={`language-menu ${className}`}>
    <button className="profile-menu-item language-back" role="menuitem" onClick={onBack}><IconChevronLeft /><span>{backLabel ?? t('language.back')}</span></button>
    <div className="language-menu-title">{t('language.choose')}</div>
    {languages.map(({ code, name }) => <button key={code} className="profile-menu-item language-option" role="menuitemradio" aria-checked={language === code} onClick={() => { setLanguage(code); onBack(); }}><span>{code === 'system' ? t('language.system') : name}</span>{language === code ? <IconCheck /> : null}</button>)}
  </div>;
}

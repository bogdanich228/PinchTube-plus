import type { AppSettings } from '../../shared/api/types';
import { api } from '../../shared/api/client';
import { Row, Toggle } from './ui/SettingsControls';
import { useI18n } from '../../shared/i18n';

export function ShortsSettings({ settings, saveSettings, message, setMessage }: { settings: AppSettings; saveSettings: (patch: { shorts: Partial<AppSettings['shorts']> }) => Promise<AppSettings>; message: string | null; setMessage: (message: string | null) => void }) {
  const { t } = useI18n();
  const classify = async () => {
    if (!window.confirm(t('shorts.classifyConfirm'))) return;
    try { const result = await api.post<{ processed: number }>('/api/settings/shorts/classify', {}); setMessage(t('shorts.classifyDone', { count: result.processed })); }
    catch { setMessage(t('shorts.classifyFailed')); }
  };
  return <section className="panel"><h2>{t('shorts.settingsTitle')}</h2><p className="panel-sub">{t('shorts.settingsHint')}</p>
    <Row label={t('shorts.auto')} hint={t('shorts.autoHint')}><Toggle checked={settings.shorts.autoClassifyVertical} onChange={(value) => void saveSettings({ shorts: { autoClassifyVertical: value } })} /></Row>
    <Row label={t('shorts.durationAuto')} hint={t('shorts.durationAutoHint')}><Toggle checked={settings.shorts.autoClassifyDuration} onChange={(value) => void saveSettings({ shorts: { autoClassifyDuration: value } })} /></Row>
    <Row label={t('shorts.maxDuration')} hint={t('shorts.maxDurationHint')}><div className="settings-inline-input"><input className="input" type="number" min="1" max="86400" value={settings.shorts.maxDurationSeconds} onChange={(event) => { const value = Number(event.target.value); if (Number.isInteger(value) && value > 0) void saveSettings({ shorts: { maxDurationSeconds: value } }); }} /><span>{t('shorts.seconds')}</span></div></Row>
    <div className="settings-subsection"><h3>{t('shorts.existing')}</h3><p className="panel-sub">{t('shorts.existingHint')}</p><button className="btn" type="button" onClick={() => void classify()}>{t('shorts.classify')}</button>{message ? <p className="notice ok">{message}</p> : null}</div>
  </section>;
}

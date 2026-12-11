/*
 * Settings.tsx — the Settings page (/settings).
 *
 * Panels are grouped into Media, Security, Appearance and System tabs.
 * Administrators see server-wide panels; other users see their personal ones.
 *
 * Changes are made to a draft copy and only sent when "Save changes" is
 * pressed (a bar appears along the bottom while there are unsaved changes);
 * colours preview live meanwhile. Settings come from and go to
 * /api/settings via the auth app context; what each setting means is defined
 * in the server settings module.
 */

import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { api } from '../../shared/api/client';
import {
  type MediaPathCheck,
  type ScanStatus,
  type SystemInfo,
} from '../../shared/api/types';
import { useApp } from '../auth/app-context';
import { useI18n } from '../../shared/i18n';
import { Spinner } from '../../shared/ui/Common';
import { useSettingsForm } from './useSettingsForm';
import { MediaSettings } from './MediaSettings';
import { HomeSettings } from './HomeSettings';
import { PlaybackSettings } from './PlaybackSettings';
import { AppearanceSettings } from './AppearanceSettings';
import { SystemSettings } from './SystemSettings';
import { SystemOverview } from './SystemOverview';
import { SecuritySettings } from './SecuritySettings';
import { ShortsSettings } from './ShortsSettings';

type SettingsTab = 'media' | 'security' | 'appearance' | 'system';

export function SettingsPage() {
  const { t } = useI18n();
  const { settings, saveSettings, setVisibleSections, user, logout, dataSaver, setDataSaver } =
    useApp();
  const [params] = useSearchParams();
  // Library, transcoding, users and the system overview are server-wide, so
  // only administrators see them; everything else is each user's own.
  const isAdmin = Boolean(user?.isAdmin);
  const [system, setSystem] = useState<SystemInfo | null>(null);
  const [scan, setScan] = useState<ScanStatus | null>(null);
  const [pathCheck, setPathCheck] = useState<MediaPathCheck | null>(null);
  const requestedTab = params.get('tab');
  const activeTab: SettingsTab =
    requestedTab === 'security' || requestedTab === 'appearance' || (isAdmin && requestedTab === 'system')
      ? requestedTab
      : isAdmin
        ? 'media'
        : 'appearance';

  /** Loads the System panel's numbers (admins only). */
  const loadSystem = () => {
    if (!isAdmin) return;
    api
      .get<SystemInfo>('/api/system')
      .then((info) => {
        setSystem(info);
        setScan(info.scan);
      })
      .catch(() => {});
  };

  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(loadSystem, [isAdmin]);

  // Poll while a scan is running so the progress line stays live.
  useEffect(() => {
    if (!scan?.running) return;
    const timer = window.setInterval(() => {
      api
        .get<{ scan: ScanStatus }>('/api/settings/scan-status')
        .then((data) => {
          setScan(data.scan);
          if (!data.scan.running) loadSystem();
        })
        .catch(() => {});
    }, 1500);
    return () => window.clearInterval(timer);
  }, [scan?.running]);

  const { draft, setDraft, message, setMessage, saving, dirty, update, save } = useSettingsForm({
    settings,
    saveSettings,
    onSaved: loadSystem,
  });

  if (!draft || !settings) return <Spinner center />;

  /** "Scan now" or "Full rescan". */
  const startScan = async (full: boolean) => {
    setMessage(null);
    try {
      await api.post('/api/settings/scan', { full });
      setScan((current) => current
        ? { ...current, running: true, phase: 'starting', error: null }
        : {
            running: true,
            full,
            startedAt: null,
            finishedAt: null,
            phase: 'starting',
            currentPath: null,
            channelsSeen: 0,
            videosAdded: 0,
            videosUpdated: 0,
            videosRemoved: 0,
            error: null,
          });
    } catch (err: unknown) {
      setMessage({ kind: 'error', text: t('settings.error.startScan') });
    }
  };

  /** "Check": asks the server whether the media folder path exists and what is in it. */
  const checkPath = async () => {
    setPathCheck({ checking: true });
    try {
      const result = await api.get(
        `/api/settings/validate-path?path=${encodeURIComponent(draft.library.mediaPath)}`,
      );
      setPathCheck(result);
    } catch (err: unknown) {
      setPathCheck({ ok: false, error: t('settings.error.checkPath') });
    }
  };

  return (
    <div style={{ maxWidth: 860, paddingBottom: dirty ? 90 : 0 }}>
      <h1 className="page-title">{t('settings.title')}</h1>

      {message ? <div className={`notice ${message.kind}`}>{message.text}</div> : null}

      {/* ------------------------------------------------------------ library */}
      {activeTab === 'media' && isAdmin ? (
        <MediaSettings draft={draft} update={update} scan={scan} pathCheck={pathCheck} onCheckPath={() => void checkPath()} onStartScan={(full) => void startScan(full)} />
      ) : null}

      {/* --------------------------------------------------------- home rows */}
      {activeTab === 'appearance' ? <HomeSettings draft={draft} update={update} /> : null}


      {/* ---------------------------------------------------------- playback */}
      {activeTab === 'appearance' ? <PlaybackSettings draft={draft} update={update} dataSaver={dataSaver} setDataSaver={setDataSaver} /> : null}

      {/* ------------------------------------------------------- transcoding */}
      {activeTab === 'system' && isAdmin ? <SystemSettings draft={draft} update={update} system={system} setMessage={setMessage} onReload={loadSystem} /> : null}

      {/* --------------------------------------------------------- interface */}
      {activeTab === 'appearance' ? <AppearanceSettings draft={draft} update={update} setVisibleSections={setVisibleSections} /> : null}
      {activeTab === 'appearance' && isAdmin ? <ShortsSettings settings={settings} saveSettings={saveSettings} message={message?.kind === 'ok' ? message.text : null} setMessage={(text) => setMessage(text ? { kind: 'ok', text } : null)} /> : null}

      {activeTab === 'security' ? <SecuritySettings user={user} isAdmin={isAdmin} onLogout={logout} /> : null}


      {/* ------------------------------------------------------------ system */}
      {activeTab === 'media' && isAdmin ? <SystemOverview system={system} /> : null}

      {/* -------------------------------------------- unsaved-changes bar */}
      {dirty ? (
        <div
          style={{
            position: 'fixed',
            left: 0,
            right: 0,
            bottom: 'calc(var(--tabbar-h) + var(--safe-b))',
            padding: '12px 16px',
            background: 'var(--surface)',
            borderTop: '1px solid var(--border)',
            display: 'flex',
            gap: 10,
            alignItems: 'center',
            justifyContent: 'flex-end',
            zIndex: 44,
          }}
        >
          <span className="muted" style={{ marginRight: 'auto', fontSize: 13 }}>
            {t('settings.unsaved')}
          </span>
          <button className="btn" onClick={() => setDraft(settings)} disabled={saving}>
            {t('settings.discard')}
          </button>
          <button className="btn primary" onClick={() => void save()} disabled={saving}>
            {saving ? t('settings.saving') : t('settings.saveChanges')}
          </button>
        </div>
      ) : null}
    </div>
  );
}

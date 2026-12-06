import { useEffect, useMemo, useState } from 'react';

import type { AppSettings } from '../../shared/api/types';
import { applyColours } from '../../shared/theme/accent';
import { errorMessage } from '../../shared/api/errors';
import type { SettingsMessage, UpdateSettingsDraft } from './settings.types';

interface UseSettingsFormOptions {
  settings: AppSettings | null;
  saveSettings: (settings: AppSettings) => Promise<AppSettings>;
  onSaved: () => void;
}

/** The page-wide draft. It intentionally survives tab changes because the page stays mounted. */
export function useSettingsForm({ settings, saveSettings, onSaved }: UseSettingsFormOptions) {
  const [draft, setDraft] = useState<AppSettings | null>(settings);
  const [message, setMessage] = useState<SettingsMessage>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setDraft(settings);
  }, [settings]);

  const dirty = useMemo(
    () => Boolean(draft && settings && JSON.stringify(draft) !== JSON.stringify(settings)),
    [draft, settings],
  );

  const draftAccent = draft?.appearance.accent;
  const draftSponsor = draft?.appearance.sponsorColor;
  const savedAccent = settings?.appearance.accent;
  const savedSponsor = settings?.appearance.sponsorColor;
  useEffect(() => {
    if (!draftAccent) return;
    applyColours({ accent: draftAccent, sponsor: draftSponsor });
    return () => applyColours({ accent: savedAccent, sponsor: savedSponsor });
  }, [draftAccent, draftSponsor, savedAccent, savedSponsor]);

  const update: UpdateSettingsDraft = (patch) => {
    setDraft((current) => (current ? patch(structuredClone(current)) : current));
  };

  const save = async () => {
    if (!draft) return;
    setSaving(true);
    setMessage(null);
    try {
      await saveSettings(draft);
      setMessage({ kind: 'ok', text: 'Settings saved.' });
      onSaved();
    } catch (err: unknown) {
      setMessage({ kind: 'error', text: errorMessage(err, 'Could not save settings') });
    } finally {
      setSaving(false);
    }
  };

  return { draft, setDraft, message, setMessage, saving, dirty, update, save };
}

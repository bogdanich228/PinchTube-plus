import { useState, type FormEvent } from 'react';

import { api } from '../../shared/api/client';
import { useI18n } from '../../shared/i18n';

/** Changing your own password; saved straight away, separately from the draft. */
export function PasswordPanel() {
  const { t } = useI18n();
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [confirm, setConfirm] = useState('');
  const [state, setState] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setState(null);
    if (next !== confirm) {
      setState({ kind: 'error', text: t('settings.password.mismatch') });
      return;
    }
    setBusy(true);
    try {
      await api.post('/api/auth/password', { current, next });
      setState({ kind: 'ok', text: t('settings.password.changed') });
      setCurrent('');
      setNext('');
      setConfirm('');
    } catch (err: unknown) {
      setState({ kind: 'error', text: t('settings.error.generic') });
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="panel">
      <h2>{t('settings.password.title')}</h2>
      <p className="panel-sub">{t('settings.password.description')}</p>

      {state ? <div className={`notice ${state.kind}`}>{state.text}</div> : null}

      <form onSubmit={submit}>
        <div className="row">
          <div className="field">
            <label htmlFor="current-pw">{t('settings.password.current')}</label>
            <input
              id="current-pw"
              className="input"
              type="password"
              autoComplete="current-password"
              value={current}
              onChange={(event) => setCurrent(event.target.value)}
              required
            />
          </div>
          <div className="field">
            <label htmlFor="new-pw">{t('settings.password.new')}</label>
            <input
              id="new-pw"
              className="input"
              type="password"
              autoComplete="new-password"
              value={next}
              onChange={(event) => setNext(event.target.value)}
              required
            />
          </div>
          <div className="field">
            <label htmlFor="confirm-pw">{t('settings.password.confirm')}</label>
            <input
              id="confirm-pw"
              className="input"
              type="password"
              autoComplete="new-password"
              value={confirm}
              onChange={(event) => setConfirm(event.target.value)}
              required
            />
          </div>
        </div>
        <button className="btn primary" type="submit" disabled={busy}>
          {busy ? t('settings.saving') : t('settings.password.change')}
        </button>
      </form>
    </section>
  );
}

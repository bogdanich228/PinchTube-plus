/*
 * AuthPage.tsx — the sign-in screen, and the first-run setup screen.
 *
 * main.tsx shows this instead of the app until someone is signed in:
 *   - setup (no accounts exist yet): the setup code from the server log, a
 *     username and a password, creating the first administrator
 *   - sign-in: username and password; for an account with two-factor
 *     sign-in, a second step then asks for the app's code or a recovery code
 * The actual calls are made by app-context.tsx (login, verifyTwoFactor,
 * completeSetup).
 */

import { useState, type FormEvent } from 'react';
import { useApp } from '../auth/app-context';
import { ApiError } from '../../shared/api/errors';
import { LanguageMenu } from '../../shared/i18n/LanguageSelector';
import { useI18n } from '../../shared/i18n';
import { LogoMark } from '../../shared/ui/Logo';
import { DISPLAY_NAME } from '../../shared/brand';

export function AuthPage({ mode }: { mode: 'login' | 'setup' }) {
  const { login, verifyTwoFactor, completeSetup } = useApp();
  const { t } = useI18n();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [setupCode, setSetupCode] = useState('');
  /** Set once the password was right on an account with two-factor sign-in. */
  const [ticket, setTicket] = useState<string | null>(null);
  const [code, setCode] = useState('');
  const [useRecovery, setUseRecovery] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [languageOpen, setLanguageOpen] = useState(false);

  const isSetup = mode === 'setup';

  /** Handles all three forms: the 2FA code, first-run setup, or username and password. */
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setError(null);

    if (isSetup && password !== confirm) {
      setError(t('auth.passwordMismatch'));
      return;
    }
    if (isSetup && username.trim().length < 3) {
      setError(t('auth.usernameTooShort'));
      return;
    }
    if (isSetup && username.trim().length > 64) {
      setError(t('auth.usernameTooLong'));
      return;
    }
    if (isSetup && !/^[\w.@-]+$/.test(username.trim())) {
      setError(t('auth.usernameInvalid'));
      return;
    }
    if (isSetup && password.length < 8) {
      setError(t('auth.passwordMin'));
      return;
    }
    if (isSetup && password.length > 256) {
      setError(t('auth.passwordTooLong'));
      return;
    }

    setBusy(true);
    try {
      if (ticket) {
        await verifyTwoFactor(ticket, code.trim());
      } else if (isSetup) {
        await completeSetup(username.trim(), password, setupCode.trim());
      } else {
        const next = await login(username.trim(), password);
        if (next) {
          setTicket(next);
          setCode('');
        }
      }
    } catch (err: unknown) {
      // A spent or expired ticket is identified by the route's stable `restart` field.
      const restart = err instanceof ApiError && typeof err.data === 'object' && err.data !== null
        && 'restart' in err.data && err.data.restart === true;
      if (ticket && restart) {
        setTicket(null);
        setPassword('');
      }
      setError(err instanceof ApiError && err.status === 429 ? t('auth.error.rateLimited') : t('auth.error.generic'));
    } finally {
      setBusy(false);
    }
  };

  const brand = (
    <div className="brand">
      <LogoMark className="brand-mark" />
      <span>{DISPLAY_NAME}</span>
    </div>
  );

  // Step two of signing in: the code from the authenticator app (or a recovery code).
  if (ticket) {
    return (
      <div className="auth-screen">
        <div className="auth-language">
          <button className="btn" type="button" onClick={() => setLanguageOpen((open) => !open)} aria-expanded={languageOpen} aria-haspopup="menu">
            {t('language.label')}
          </button>
          {languageOpen ? <LanguageMenu className="auth-language-menu" onBack={() => setLanguageOpen(false)} backLabel={t('auth.languageBack')} /> : null}
        </div>
        <form className="auth-card" onSubmit={submit}>
          {brand}
          <h1>{t('auth.twoFactor.title')}</h1>
          <p className="sub">
            {useRecovery
              ? t('auth.twoFactor.recoveryDescription')
              : t('auth.twoFactor.appDescription')}
          </p>

          {error ? <div className="notice error">{error}</div> : null}

          <div className="field">
            <label htmlFor="otp">{useRecovery ? t('auth.twoFactor.recoveryCode') : t('auth.twoFactor.code')}</label>
            <input
              id="otp"
              className="input"
              value={code}
              onChange={(event) => setCode(event.target.value)}
              autoComplete="one-time-code"
              inputMode={useRecovery ? 'text' : 'numeric'}
              pattern={useRecovery ? undefined : '[0-9 ]*'}
              maxLength={useRecovery ? 20 : 7}
              autoCapitalize="none"
              autoCorrect="off"
              autoFocus
              required
            />
          </div>

          <button className="btn primary" type="submit" disabled={busy} style={{ width: '100%', marginTop: 6 }}>
            {busy ? t('auth.wait') : t('auth.twoFactor.verify')}
          </button>

          <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 14, fontSize: 13 }}>
            <button
              type="button"
              className="link-button"
              onClick={() => {
                setUseRecovery((value) => !value);
                setCode('');
                setError(null);
              }}
            >
              {useRecovery ? t('auth.twoFactor.useApp') : t('auth.twoFactor.useRecovery')}
            </button>
            <button
              type="button"
              className="link-button"
              onClick={() => {
                setTicket(null);
                setPassword('');
                setError(null);
              }}
            >
              {t('auth.twoFactor.back')}
            </button>
          </div>
        </form>
      </div>
    );
  }

  // Sign-in, or first-run setup (which adds the setup code and password confirmation).
  return (
    <div className="auth-screen">
      <div className="auth-language">
        <button className="btn" type="button" onClick={() => setLanguageOpen((open) => !open)} aria-expanded={languageOpen} aria-haspopup="menu">
          {t('language.label')}
        </button>
        {languageOpen ? <LanguageMenu className="auth-language-menu" onBack={() => setLanguageOpen(false)} backLabel={t('auth.languageBack')} /> : null}
      </div>
      <form className="auth-card" onSubmit={submit}>
        {brand}

        <h1>{isSetup ? t('auth.title.setup') : t('auth.title.login')}</h1>
        <p className="sub">
          {isSetup
            ? t('auth.description.setup')
            : t('auth.description.login')}
        </p>

        {error ? <div className="notice error">{error}</div> : null}

        {isSetup ? (
          <div className="field">
            <label htmlFor="setup-code">{t('auth.setupCode')}</label>
            <input
              id="setup-code"
              className="input"
              value={setupCode}
              onChange={(event) => setSetupCode(event.target.value)}
              autoComplete="off"
              autoCapitalize="characters"
              autoCorrect="off"
              spellCheck={false}
              required
            />
            <div className="hint">
              {t('auth.setupCodeHint', { command: 'docker logs pinchtube' })}
            </div>
          </div>
        ) : null}

        <div className="field">
          <label htmlFor="username">{t('auth.username')}</label>
          <input
            id="username"
            className="input"
            value={username}
            onChange={(event) => setUsername(event.target.value)}
            autoComplete="username"
            autoCapitalize="none"
            autoCorrect="off"
            required
          />
        </div>

        <div className="field">
          <label htmlFor="password">{t('auth.password')}</label>
          <input
            id="password"
            className="input"
            type="password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            autoComplete={isSetup ? 'new-password' : 'current-password'}
            required
          />
          {isSetup ? <div className="hint">{t('auth.passwordMin')}</div> : null}
        </div>

        {isSetup ? (
          <div className="field">
            <label htmlFor="confirm">{t('auth.confirmPassword')}</label>
            <input
              id="confirm"
              className="input"
              type="password"
              value={confirm}
              onChange={(event) => setConfirm(event.target.value)}
              autoComplete="new-password"
              required
            />
          </div>
        ) : null}

        <button className="btn primary" type="submit" disabled={busy} style={{ width: '100%', marginTop: 6 }}>
          {busy ? t('auth.wait') : isSetup ? t('auth.createAccount') : t('auth.title.login')}
        </button>
      </form>
    </div>
  );
}

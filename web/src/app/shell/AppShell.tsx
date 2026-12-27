/*
 * AppShell.tsx — the frame around every page once signed in.
 *
 * Draws the parts that stay put while pages change (main.tsx puts each page
 * inside it):
 *   - the header: menu button, logo, search box, and buttons for queue
 *     mode, data saver and light/dark theme
 *   - the side menu on a wide screen (a slide-out drawer in theater mode)
 *   - the bottom tab bar on a phone
 * Also applies layout-wide classes, such as the card size setting and
 * theater mode on the watch page, which styles/app.css responds to, and runs
 * the "delete downloads once watched" setting, since it is not tied to a page.
 */

import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { Link, NavLink, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { useApp } from '../../features/auth/app-context';
import { useQueue } from '../../features/queue/queue-context';
import { removeWatchedDownloads } from '../../features/downloads/offline';
import {
  IconChannels,
  IconActor,
  IconProducer,
  IconMore,
  IconClose,
  IconGrid,
  IconHistory,
  IconHome,
  IconLibrary,
  IconLogout,
  IconMenu,
  IconDataSaver,
  IconDownload,
  IconMoon,
  IconPlaylist,
  IconQueue,
  IconQueueAdd,
  IconSearch,
  IconSettings,
  IconFilm,
  IconShield,
  IconSun,
} from '../../shared/ui/Icons';
import { LogoMark } from '../../shared/ui/Logo';
import { LanguageMenu, LanguageMenuItem } from '../../shared/i18n/LanguageSelector';
import { useI18n, type TranslationKey } from '../../shared/i18n';
import { DISPLAY_NAME } from '../../shared/brand';

type OptionalSection = 'channels' | 'tags' | 'actors' | 'producers' | 'shorts';

/** The logo, sized for the header. */
function BrandMark() {
  return <LogoMark className="brand-mark" />;
}

/** The side menu's links. */
const NAV = [
  { to: '/', label: 'nav.home', Icon: IconHome, end: true, tab: null },
  { to: '/history', label: 'nav.watchHistory', Icon: IconHistory, end: false, tab: null },
  { to: '/videos', label: 'nav.allVideos', Icon: IconGrid, end: false, tab: null },
  { to: '/shorts/catalog', label: 'nav.shorts', Icon: IconFilm, end: false, tab: null, section: 'shorts' as OptionalSection },
  { to: '/channels', label: 'nav.channels', Icon: IconChannels, end: false, tab: null, section: 'channels' as OptionalSection },
  { to: '/queue', label: 'account.queue', Icon: IconQueue, end: false, tab: null },
  { to: '/playlists', label: 'nav.playlists', Icon: IconPlaylist, end: false, tab: null },
  { to: '/producers', label: 'nav.producers', Icon: IconProducer, end: false, tab: null, section: 'producers' as OptionalSection },
  { to: '/actors', label: 'nav.actors', Icon: IconActor, end: false, tab: null, section: 'actors' as OptionalSection },
  { to: '/tags', label: 'nav.tags', Icon: IconMore, end: false, tab: null, section: 'tags' as OptionalSection },
];

/** Replaces the regular side navigation while the Settings page is open. */
const SETTINGS_NAV = [
  { to: '/settings?tab=media', label: 'settings.media', Icon: IconLibrary, end: true, tab: 'media', admin: false },
  { to: '/settings?tab=security', label: 'settings.security', Icon: IconShield, end: true, tab: 'security', admin: false },
  { to: '/settings?tab=appearance', label: 'settings.appearance', Icon: IconSettings, end: true, tab: 'appearance', admin: false },
  { to: '/settings?tab=system', label: 'settings.system', Icon: IconSettings, end: true, tab: 'system', admin: true },
];

/** How long after leaving a video to check, so its last progress save has landed. */
const WATCHED_CHECK_DELAY_MS = 2000;

/**
 * The "delete downloads once watched" setting: checks when the app opens and
 * each time a video is left, never touching the video open right now.
 */
function useDeleteWatchedDownloads(pathname: string): void {
  const { user, settings } = useApp();
  const userId = user?.id ?? null;
  const enabled = settings?.ui.autoDeleteWatchedDownloads === true;
  const since = settings?.ui.autoDeleteSince ?? 0;
  const watching = pathname.startsWith('/watch/') ? pathname.split('/')[2] : null;
  const previous = useRef<string | null>(null);
  const checkedOnOpen = useRef(false);

  useEffect(() => {
    const left = previous.current;
    previous.current = watching;
    if (!enabled || userId === null) return;
    const opening = !checkedOnOpen.current;
    checkedOnOpen.current = true;
    if (!opening && (!left || left === watching)) return;

    const timer = window.setTimeout(() => {
      void removeWatchedDownloads(userId, since, watching).catch(() => {});
    }, WATCHED_CHECK_DELAY_MS);
    return () => window.clearTimeout(timer);
  }, [watching, enabled, since, userId]);
}

export function AppShell({ children }: { children: ReactNode }) {
  const { theme, setTheme, logout, theater, settings, dataSaver, setDataSaver, user } = useApp();
  const { t } = useI18n();
  const { count: queueCount, queueMode, setQueueMode } = useQueue();
  const navigate = useNavigate();
  const location = useLocation();
  const shortsRoute = location.pathname === '/shorts';
  const [params] = useSearchParams();
  const settingsSidebar = location.pathname === '/settings';
  const sidebarItems = settingsSidebar
    ? SETTINGS_NAV.filter((item) => !item.admin || user?.isAdmin)
    : NAV.filter((item) => !('section' in item) || settings?.appearance.visibleSections[item.section] !== false);
  useDeleteWatchedDownloads(location.pathname);
  const [query, setQuery] = useState('');
  const [navOpen, setNavOpen] = useState(false);
  const [sidebarCompact, setSidebarCompact] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [profileLanguageOpen, setProfileLanguageOpen] = useState(false);
  const profileMenu = useRef<HTMLDivElement>(null);
  /**
   * The drawer only animates once ☰ has been pressed. Switching into theater
   * layout moves the closed drawer off screen too, and that move must not
   * play as a slide every time a video opens.
   */
  const [drawerArmed, setDrawerArmed] = useState(false);

  // Theater only reshapes the layout on a watch page — elsewhere the nav stays put.
  const theaterLayout = theater && location.pathname.startsWith('/watch/');
  const mobileSection =
    location.pathname.startsWith('/videos') || location.pathname.startsWith('/shorts') || location.pathname.startsWith('/channel') || location.pathname.startsWith('/playlist')
      ? 'videos'
      : location.pathname.startsWith('/producer') || location.pathname.startsWith('/actor')
        ? 'library'
        : location.pathname.startsWith('/tag') ? 'other' : null;
  const visibleSections = settings?.appearance.visibleSections;
  const channelsVisible = visibleSections?.channels !== false;
  const actorsVisible = visibleSections?.actors !== false;
  const producersVisible = visibleSections?.producers !== false;
  const tagsVisible = visibleSections?.tags !== false;
  const shortsVisible = visibleSections?.shorts !== false;
  const peopleVisible = actorsVisible || producersVisible;

  // Close the drawer on navigation, and whenever theater mode is left.
  useEffect(() => {
    setNavOpen(false);
    setProfileOpen(false);
    setProfileLanguageOpen(false);
  }, [location.pathname]);

  // Escape closes either open menu.
  useEffect(() => {
    if (!navOpen && !profileOpen) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setNavOpen(false);
      if (event.key === 'Escape') {
        if (profileLanguageOpen) setProfileLanguageOpen(false);
        else setProfileOpen(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [navOpen, profileOpen, profileLanguageOpen]);

  // A profile menu should behave like a native menu: clicking elsewhere closes it.
  useEffect(() => {
    if (!profileOpen) return;
    const closeOnOutsideClick = (event: PointerEvent) => {
      if (!profileMenu.current?.contains(event.target as Node)) setProfileOpen(false);
    };
    window.addEventListener('pointerdown', closeOnOutsideClick);
    return () => window.removeEventListener('pointerdown', closeOnOutsideClick);
  }, [profileOpen]);

  useEffect(() => {
    if (!theaterLayout) {
      setNavOpen(false);
      setDrawerArmed(false);
    }
  }, [theaterLayout]);

  // Keep the box in step with the URL when arriving on /search directly.
  useEffect(() => {
    setQuery(location.pathname === '/search' ? (params.get('q') ?? '') : '');
  }, [location.pathname, params]);

  /** Searching goes to the search page with the words in the address. */
  const submit = (event: FormEvent) => {
    event.preventDefault();
    const trimmed = query.trim();
    if (trimmed) navigate(`/search?q=${encodeURIComponent(trimmed)}`);
  };

  const nextTheme = theme === 'dark' ? 'light' : 'dark';

  return (
    <div
      className={`app card-${settings?.appearance.cardSize ?? 'md'}${theaterLayout ? ' theater' : ''}${shortsRoute ? ' shorts-route' : ''}${
        sidebarCompact ? ' sidebar-compact' : ''
      }${
        drawerArmed && settings?.appearance.animateMenu !== false ? ' drawer-animated' : ''
      }`}
    >
      {/* ---- header ---- */}
      <header className="header">
        <button
          className="icon-btn burger"
          onClick={() => {
            if (theaterLayout) {
              setDrawerArmed(true);
              setNavOpen((open) => !open);
            } else {
              setSidebarCompact((compact) => !compact);
            }
          }}
          aria-label={theaterLayout ? 'Menu' : sidebarCompact ? 'Expand navigation' : 'Collapse navigation'}
          aria-expanded={theaterLayout ? navOpen : !sidebarCompact}
          title={theaterLayout ? 'Menu' : sidebarCompact ? 'Expand navigation' : 'Collapse navigation'}
        >
          <IconMenu />
        </button>

        <Link className="brand" to="/">
          <BrandMark />
          <span className="hide-sm">{DISPLAY_NAME}</span>
        </Link>

        <form className="search" onSubmit={submit} role="search">
          <IconSearch className="search-icon" />
          <input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={t('catalog.search.placeholder')}
            aria-label={t('common.search')}
            enterKeyHint="search"
          />
          {query ? (
            <button
              type="button"
              className="search-clear"
              onClick={() => setQuery('')}
              aria-label={t('catalog.search.clear')}
            >
              <IconClose style={{ width: 15, height: 15, fill: 'currentColor' }} />
            </button>
          ) : null}
        </form>

        {/* Queue mode: tapping videos adds them to the queue */}
        <button
          className={queueMode ? 'icon-btn active' : 'icon-btn'}
          onClick={() => {
            const next = !queueMode;
            setQueueMode(next);
            // The queue page has nothing to add, so go where the videos are.
            if (next && location.pathname === '/queue') navigate('/');
          }}
          aria-pressed={queueMode}
          aria-label="Add-to-queue mode"
          title={
            queueMode
              ? `Adding to the queue (${queueCount}) — tap videos to add them`
              : 'Add-to-queue mode is off'
          }
        >
          <IconQueueAdd />
        </button>

        {/* Data saver: plays at the mobile-data default quality (this device only) */}
        <button
          className={dataSaver ? 'icon-btn active' : 'icon-btn'}
          onClick={() => setDataSaver(!dataSaver)}
          aria-pressed={dataSaver}
          aria-label="Data saver"
          title={dataSaver ? 'Data saver is on' : 'Data saver is off'}
        >
          <IconDataSaver />
        </button>

        {/* Light / dark theme */}
        <button
          className="icon-btn"
          onClick={() => setTheme(nextTheme)}
          aria-label={`Switch to ${nextTheme} theme`}
          title={`Switch to ${nextTheme} theme`}
        >
          {theme === 'dark' ? <IconSun /> : <IconMoon />}
        </button>

        <div className="profile-menu-wrap" ref={profileMenu}>
          <button
            className="profile-button"
            onClick={() => setProfileOpen((open) => !open)}
            aria-label={t('account.menu')}
            aria-expanded={profileOpen}
            aria-haspopup="menu"
            title={user?.username ?? t('account.account')}
          >
            {(user?.username?.trim().charAt(0) || 'U').toUpperCase()}
          </button>
          {profileOpen ? (
            <div className="profile-menu" role="menu" aria-label={t('account.menu')}>
              {profileLanguageOpen ? <LanguageMenu onBack={() => setProfileLanguageOpen(false)} /> : <>
                <div className="profile-menu-name">{user?.username ?? t('account.account')}</div>
                <Link className="profile-menu-item" to="/settings" role="menuitem"><IconSettings /><span>{t('account.settings')}</span></Link>
                <Link className="profile-menu-item" to="/downloads" role="menuitem"><IconDownload /><span>{t('account.downloads')}</span></Link>
                <LanguageMenuItem onOpen={() => setProfileLanguageOpen(true)} />
                <button className="profile-menu-item" role="menuitem" onClick={() => void logout()}><IconLogout /><span>{t('account.signOut')}</span></button>
              </>}
            </div>
          ) : null}
        </div>
      </header>

      {mobileSection && !shortsRoute && (mobileSection !== 'library' || peopleVisible) && (mobileSection !== 'other' || tagsVisible) ? (
        <nav className="mobile-section-tabs" aria-label={t('nav.library')}>
          {mobileSection === 'videos' ? (
            <>
              <Link to="/videos" className={location.pathname.startsWith('/videos') ? 'active' : ''}>{t('nav.allVideos')}</Link>
              {shortsVisible ? <Link to="/shorts" className={location.pathname === '/shorts' ? 'active' : ''}>{t('nav.shorts')}</Link> : null}
              {channelsVisible ? <Link to="/channels" className={location.pathname.startsWith('/channel') ? 'active' : ''}>{t('nav.channels')}</Link> : null}
              <Link to="/playlists" className={location.pathname.startsWith('/playlist') ? 'active' : ''}>{t('nav.playlists')}</Link>
            </>
          ) : mobileSection === 'library' ? (
            <>
              {producersVisible ? <Link to="/producers" className={location.pathname.startsWith('/producer') ? 'active' : ''}>{t('nav.producers')}</Link> : null}
              {actorsVisible ? <Link to="/actors" className={location.pathname.startsWith('/actor') ? 'active' : ''}>{t('nav.actors')}</Link> : null}
            </>
          ) : <>
            <Link to="/tags" className={location.pathname.startsWith('/tag') ? 'active' : ''}>{t('nav.tags')}</Link>
          </>
          }
        </nav>
      ) : null}

      <div className="body">
        {theaterLayout ? (
          <div className={navOpen ? 'nav-scrim open' : 'nav-scrim'} onClick={() => setNavOpen(false)} />
        ) : null}

        {/* ---- side menu (a drawer in theater mode) ---- */}
        <nav className={navOpen ? 'sidebar open' : 'sidebar'}>
          <div className="drawer-head">
            <button className="icon-btn" onClick={() => setNavOpen(false)} aria-label="Close menu">
              <IconMenu />
            </button>
            <Link className="brand" to="/">
              <BrandMark />
              <span>{DISPLAY_NAME}</span>
            </Link>
          </div>

          {sidebarItems.map(({ to, label, Icon, end, tab }) => (
            <NavLink
              key={to}
              to={to}
              end={end}
              title={sidebarCompact ? t(label as TranslationKey) : undefined}
              className={({ isActive }) => {
                const active = tab
                  ? params.get('tab') === tab || (!params.get('tab') && tab === 'media')
                  : isActive;
                return active ? 'nav-link active' : 'nav-link';
              }}
            >
              <Icon />
              <span>{t(label as TranslationKey)}</span>
              {to === '/queue' && queueCount > 0 ? <span className="badge">{queueCount}</span> : null}
            </NavLink>
          ))}
        </nav>

        {/* ---- the current page ---- */}
        <main className={location.pathname === '/shorts' ? 'main shorts-main' : 'main'}>{children}</main>
      </div>

      {/* ---- phone tab bar ---- */}
      <nav className="tabbar">
        <Link to="/" className={location.pathname === '/' ? 'tab active' : 'tab'}><IconHome /><span>{t('nav.home')}</span></Link>
        <Link to="/videos" className={mobileSection === 'videos' ? 'tab active' : 'tab'}><IconGrid /><span>{t('nav.videos')}</span></Link>
        {peopleVisible ? <Link to={producersVisible ? '/producers' : '/actors'} className={mobileSection === 'library' ? 'tab active' : 'tab'}><IconLibrary /><span>{t('nav.library')}</span></Link> : null}
        {tagsVisible ? <Link to="/tags" className={mobileSection === 'other' ? 'tab active' : 'tab'}><IconMore /><span>{t('nav.other')}</span></Link> : null}
        <Link to="/account" className={location.pathname === '/account' ? 'tab active tab-account' : 'tab tab-account'} aria-label={t('account.account')}>{(user?.username?.trim().charAt(0) || 'U').toUpperCase()}</Link>
      </nav>
    </div>
  );
}

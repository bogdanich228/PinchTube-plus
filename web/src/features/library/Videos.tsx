/*
 * Videos.tsx — the "All videos" page (/videos) and search results (/search?q=…).
 *
 * Both are a heading over VideoBrowser.tsx, which does the
 * sorting, filtering and paging. The search box itself is in the header
 * (app/shell/AppShell.tsx).
 */

import { useSearchParams } from 'react-router-dom';
import { VideoBrowser } from '../library/VideoBrowser';
import { useI18n } from '../../shared/i18n';
import { useVisibleSections } from '../auth/useVisibleSections';

/** Every video in the library the user may see. */
export function Videos() {
  const { t } = useI18n();
  const { producers } = useVisibleSections();
  const [params] = useSearchParams();
  const producerId = producers ? params.get('producer') ?? undefined : undefined;
  return (
    <div>
      <h1 className="page-title">{t('catalog.videos.title')}</h1>
      <VideoBrowser producerId={producerId} emptyMessage={t('catalog.browser.empty.filters')} />
    </div>
  );
}

/** Videos whose title, description or channel name match the search words. */
export function Search() {
  const { t } = useI18n();
  const [params] = useSearchParams();
  const query = params.get('q') ?? '';

  return (
    <div>
      <h1 className="page-title">
        {t('catalog.search.resultsFor')} <span style={{ color: 'var(--accent)' }}>{query}</span>
      </h1>
      <VideoBrowser
        search={query}
        emptyTitle={t('catalog.search.empty.title')}
        emptyMessage={t('catalog.search.empty.message')}
      />
    </div>
  );
}

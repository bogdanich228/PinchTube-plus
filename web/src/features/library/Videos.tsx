/*
 * Videos.tsx — the regular and Shorts catalogs and search results (/search?q=…).
 *
 * Both are a heading over VideoBrowser.tsx, which does the
 * sorting, filtering and paging. The search box itself is in the header
 * (app/shell/AppShell.tsx).
 */

import { useSearchParams } from 'react-router-dom';
import { VideoBrowser } from '../library/VideoBrowser';
import { useI18n } from '../../shared/i18n';
import { useVisibleSections } from '../auth/useVisibleSections';

/** Separate catalogs share sorting, filtering and pagination. */
export function Videos({ shorts = false }: { shorts?: boolean }) {
  const { t } = useI18n();
  const { producers } = useVisibleSections();
  const [params] = useSearchParams();
  const producerId = producers ? params.get('producer') ?? undefined : undefined;
  return (
    <div>
      <h1 className="page-title">{t(shorts ? 'shorts.title' : 'catalog.videos.title')}</h1>
      <VideoBrowser key={String(shorts)} shorts={shorts} producerId={producerId} emptyMessage={t('catalog.browser.empty.filters')} />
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

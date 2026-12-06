import type { Chapter } from '../../../shared/api/types';
import { formatDuration } from '../../../shared/utils/format';
import { useI18n } from '../../../shared/i18n';

/** The watch-page chapter rows, with the chapter currently under the playhead highlighted. */
export function WatchChapters({ chapters, activeChapter, onSeek }: { chapters: Chapter[]; activeChapter: Chapter | null; onSeek: (seconds: number) => void }) {
  const { t } = useI18n();
  if (!chapters.length) return null;
  return (
    <div className="chapters">
      <h2>{t('watch.chapters')}</h2>
      {chapters.map((chapter, index) => {
        const active = chapter === activeChapter;
        return (
          <button key={index} type="button" className={`chapter-row${active ? ' active' : ''}${chapter.kind === 'sponsor' ? ' sponsor' : ''}`} onClick={() => onSeek(chapter.start)}>
            <span className="chapter-time">{formatDuration(chapter.start)}</span>
            <span className="chapter-title">{chapter.title}</span>
            {chapter.kind === 'sponsor' ? <span className="chapter-tag">SponsorBlock</span> : null}
          </button>
        );
      })}
    </div>
  );
}

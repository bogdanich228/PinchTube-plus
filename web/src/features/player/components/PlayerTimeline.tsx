import type { PointerEvent as ReactPointerEvent, RefObject } from 'react';

import type { Chapter } from '../../../shared/api/types';
import { formatDuration } from '../../../shared/utils/format';
import { useI18n } from '../../../shared/i18n';

interface PlayerTimelineProps {
  scrubRef: RefObject<HTMLDivElement>;
  dragging: boolean;
  duration: number;
  current: number;
  hasChapters: boolean;
  segments: Chapter[];
  bufferedEnd: number;
  timeline: number;
  playedPercent: number;
  scrubHover: { x: number; time: number; title: string } | null;
  clamp01: (value: number) => number;
  chapterAt: (chapters: Chapter[], seconds: number) => Chapter | null;
  onPointerDown: (event: ReactPointerEvent) => void;
  onPointerMove: (event: ReactPointerEvent) => void;
  onPointerUp: (event: ReactPointerEvent) => void;
  onClearHover: () => void;
}

/** Existing chapter-aware playback scrubber; state and pointer handling stay in Player. */
export function PlayerTimeline(props: PlayerTimelineProps) {
  const { t } = useI18n();
  const { scrubRef, dragging, duration, current, hasChapters, segments, bufferedEnd, timeline, playedPercent, scrubHover, clamp01, chapterAt, onPointerDown, onPointerMove, onPointerUp, onClearHover } = props;
  return (
          <div
            ref={scrubRef}
            className={`player-scrub${dragging ? ' dragging' : ''}`}
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUp}
            onPointerCancel={onPointerUp}
            onPointerLeave={() => {
              if (!dragging) onClearHover();
            }}
            role="slider"
            aria-label={t('player.seek')}
            aria-valuemin={0}
            aria-valuemax={Math.round(duration)}
            aria-valuenow={Math.round(current)}
            tabIndex={0}
          >
            {/* One track per chapter, each filling on its own, with a hairline
                gap between them — the YouTube treatment. Without chapters this
                collapses to a single full-width segment. */}
            <div className={`track${hasChapters ? ' chaptered' : ''}`}>
              {segments.map((segment, index) => {
                const length = segment.end - segment.start;
                const played = clamp01((current - segment.start) / length);
                const buffered = clamp01((bufferedEnd - segment.start) / length);
                const hovered = scrubHover !== null && chapterAt(segments, scrubHover.time) === segment;
                return (
                  <div
                    key={index}
                    className={`seg${segment.kind === 'sponsor' ? ' sponsor' : ''}${hovered ? ' hovered' : ''}`}
                    // Placed by time rather than laid out in a row, so the bar
                    // matches the clock however many tiny chapters there are.
                    // Every piece but the last leaves a hairline gap after it.
                    style={{
                      left: `${(segment.start / timeline) * 100}%`,
                      width:
                        index === segments.length - 1
                          ? `${(length / timeline) * 100}%`
                          : `max(1px, calc(${(length / timeline) * 100}% - 2px))`,
                    }}
                  >
                    {/* Buffering shown on a sponsor segment reads as "watched", and
                        says little about a part that is usually skipped anyway. */}
                    {segment.kind === 'sponsor' ? null : (
                      <div className="buffered" style={{ width: `${buffered * 100}%` }} />
                    )}
                    <div className="played" style={{ width: `${played * 100}%` }} />
                  </div>
                );
              })}
              <div className="knob" style={{ left: `${playedPercent}%` }} />
            </div>

            {scrubHover ? (
              <div className="scrub-tip" style={{ left: scrubHover.x }}>
                {scrubHover.title ? <span className="scrub-tip-title">{scrubHover.title}</span> : null}
                <span className="scrub-tip-time">{formatDuration(scrubHover.time)}</span>
              </div>
            ) : null}
          </div>
  );
}

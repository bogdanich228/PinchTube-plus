import { useEffect, useMemo, useState } from 'react';

import { api } from '../../shared/api/client';
import type { HomeChannelDto } from '../../shared/api/types';
import { useI18n } from '../../shared/i18n';
import { usePreviewGeneration } from './usePreviewGeneration';
import { ChannelIndexDialog } from './ChannelIndexDialog';
import { Spinner } from '../../shared/ui/Common';
import { IconPin } from '../../shared/ui/Icons';
import { SortableList } from '../../shared/ui/SortableList';

/**
 * The "Channel rows" list under Home page: show or hide each channel's row,
 * pin channels to the top, and drag pinned ones into order.
 */
export function ChannelRowsEditor({
  rows,
  onChange,
}: {
  rows: { id: string; enabled: boolean; pinned: boolean }[];
  onChange: (rows: { id: string; enabled: boolean; pinned: boolean }[]) => void;
}) {
  const { t } = useI18n();
  const previews = usePreviewGeneration();
  const { job } = previews;
  const [diagnosing, setDiagnosing] = useState<HomeChannelDto | null>(null);
  const [channels, setChannels] = useState<HomeChannelDto[] | null>(null);

  // Every channel, once.
  useEffect(() => {
    api
      .get<{ items: HomeChannelDto[] }>('/api/home/channels')
      .then((data) => setChannels(data.items))
      .catch(() => setChannels([]));
  }, []);

  // Pinned channels first in their saved order, then everything else. Channels
  // the settings have never mentioned are simply unpinned and visible.
  const list = useMemo(() => {
    if (!channels) return [] as HomeChannelDto[];
    const byId = new Map(channels.map((channel) => [channel.id, channel]));
    const saved = new Map(rows.map((row) => [row.id, row]));

    const pinned: HomeChannelDto[] = [];
    for (const row of rows) {
      const channel = byId.get(row.id);
      if (channel && row.pinned) pinned.push({ ...channel, enabled: row.enabled, pinned: true });
    }

    const pinnedIds = new Set(pinned.map((channel) => channel.id));
    const rest = channels
      .filter((channel) => !pinnedIds.has(channel.id))
      .map((channel) => {
        const row = saved.get(channel.id);
        return { ...channel, enabled: row ? row.enabled : true, pinned: false };
      });

    return [...pinned, ...rest];
  }, [channels, rows]);

  const pinnedCount = list.filter((channel) => channel.pinned).length;

  /** Hands the new list back to the page's draft, in the shape the settings store. */
  const emit = (next: HomeChannelDto[]) =>
    onChange(
      next.map((channel) => ({
        id: channel.id,
        enabled: channel.enabled,
        pinned: channel.pinned,
      })),
    );

  /** Shows/hides or pins/unpins one channel. */
  const setAt = (index: number, changes: Partial<HomeChannelDto>) => {
    const next = list.slice();
    next[index] = { ...next[index], ...changes };
    const [moved] = next.splice(index, 1);
    if (changes.pinned === undefined) {
      next.splice(index, 0, moved);
    } else {
      // Pinning appends to the pinned block; unpinning drops in just after it.
      next.splice(next.filter((c) => c.pinned).length, 0, moved);
    }
    emit(next);
  };

  const moveTo = (from: number, to: number) => {
    const next = list.slice();
    const [item] = next.splice(from, 1);
    next.splice(to, 0, item);
    emit(next);
  };

  if (!channels) return <Spinner />;
  if (list.length === 0) {
    return (
      <p className="muted" style={{ fontSize: 13 }}>
        No channels have been scanned yet.
      </p>
    );
  }

  const hidden = list.filter((channel) => !channel.enabled).length;

  return (
    <>
      {diagnosing && <ChannelIndexDialog channel={diagnosing} onClose={() => setDiagnosing(null)} />}
      <button type="button" className="btn" disabled={previews.busy || previews.active}
        onClick={() => void previews.start()}>{t('preview.createAll')}</button>
      {job && (
        <div role="status">
          <span>{job.channelId ? channels.find((channel) => channel.id === job.channelId)?.title : t('nav.library')}</span>
          {' · '}{t(`preview.${job.state}`)}
          {' · '}{t('preview.progress', { processed: job.processed, remaining: job.remaining, failed: job.failed })}
          {previews.active && <button type="button" className="btn" disabled={previews.busy || job.state === 'cancelling'}
            onClick={() => void previews.cancel()}>{t('common.cancel')}</button>}
        </div>
      )}
      {previews.error && <p role="alert">{t('preview.error')}</p>}
      <SortableList
        items={list}
        keyOf={(channel) => channel.id}
        canDrag={(channel) => channel.pinned}
        // Pinned rows can only be shuffled among themselves.
        canMove={(_from, to) => to < pinnedCount}
        onMove={moveTo}
        renderItem={(channel, index, { handle, dragging }) => (
          <div
            className={`homerow${channel.pinned ? ' pinned draggable' : ''}${
              dragging ? ' dragging' : ''
            }`}
            onClick={(event) => {
              if (!dragging && event.target === event.currentTarget) setDiagnosing(channel);
            }}
          >
            {handle}

            <button
              type="button"
              className={channel.pinned ? 'pin-btn on' : 'pin-btn'}
              onClick={() => setAt(index, { pinned: !channel.pinned })}
              aria-pressed={channel.pinned}
              title={t(channel.pinned ? 'index.unpin' : 'index.pin')}
              aria-label={t(channel.pinned ? 'index.unpin' : 'index.pin')}
            >
              <IconPin />
            </button>

            <button type="button" className="grow channel-index-trigger"
              onClick={() => setDiagnosing(channel)} aria-label={t('index.open', { channel: channel.title })}>
              <span className="label">{channel.title}</span>
              <span className="hint">
                {t('common.videos', { count: channel.videoCount })}
                {channel.pinned ? ` · ${t('index.pinned')}` : ''}
                {channel.enabled ? '' : ` · ${t('index.hidden')}`}
              </span>
            </button>

            <button type="button" className="btn" disabled={previews.busy || previews.active}
              aria-label={t('preview.channel', { channel: channel.title })}
              onClick={() => void previews.start(channel.id)}>{t('preview.create')}</button>

            <label className="switch" title={t('index.showRow')}>
              <input
                type="checkbox"
                aria-label={t('index.showRow')}
                checked={channel.enabled}
                onChange={(event) => setAt(index, { enabled: event.target.checked })}
              />
              <span className="track" />
            </label>
          </div>
        )}
      />

      <p className="muted" style={{ fontSize: 12.5, marginTop: 10 }}>
        {pinnedCount > 0 ? `${pinnedCount} pinned to the top. ` : ''}
        {hidden > 0 ? `${hidden} hidden from the home page.` : ''}
        {pinnedCount === 0 && hidden === 0 ? 'Every channel follows the default order.' : ''}
      </p>
    </>
  );
}

import { useEffect, useMemo, useState } from 'react';

import { api } from '../../shared/api/client';
import type { HomeChannelDto } from '../../shared/api/types';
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
          >
            {handle}

            <button
              type="button"
              className={channel.pinned ? 'pin-btn on' : 'pin-btn'}
              onClick={() => setAt(index, { pinned: !channel.pinned })}
              aria-pressed={channel.pinned}
              title={channel.pinned ? 'Unpin' : 'Pin to the top'}
            >
              <IconPin />
            </button>

            <div className="grow" style={{ minWidth: 0 }}>
              <div className="label" style={{ overflowWrap: 'anywhere' }}>
                {channel.title}
              </div>
              <div className="hint">
                {channel.videoCount.toLocaleString()} videos
                {channel.pinned ? ' · pinned' : ''}
                {channel.enabled ? '' : ' · hidden from home'}
              </div>
            </div>

            <label className="switch" title="Show this channel's row on the home page">
              <input
                type="checkbox"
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

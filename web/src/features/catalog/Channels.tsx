/*
 * Channels.tsx — the Channels page (/channels) and a single channel's page
 * (/channel/:id).
 *
 *   Channels  every channel the user may see, A–Z or by latest upload, as a
 *             grid or list (the "Channel layout" setting)
 *   Channel   one channel: banner, avatar, name, counts and description,
 *             then its videos (features/library/VideoBrowser.tsx); administrators
 *             also get an Edit button (ChannelEditDialog.tsx)
 * Data comes from /api/channels (server/src/routes/library.ts).
 */

import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useParams } from 'react-router-dom';
import { api } from '../../shared/api/client';
import { urls, type ChannelDto } from '../../shared/api/types';
import { ChannelCard, EmptyState, Spinner } from '../../shared/ui/Common';
import { useApp } from '../auth/app-context';
import { VideoBrowser } from '../library/VideoBrowser';
import { ChannelEditDialog } from './ChannelEditDialog';
import { IconEdit } from '../../shared/ui/Icons';
import { formatRelative } from '../../shared/utils/format';
import { useI18n } from '../../shared/i18n';

/** Every channel, as cards. */
export function Channels() {
  const { t } = useI18n();
  const { settings, user } = useApp();
  const [channels, setChannels] = useState<ChannelDto[] | null>(null);
  const [order, setOrder] = useState<'name' | 'recent'>('name');
  const [error, setError] = useState<string | null>(null);

  // Reload whenever the order changes.
  useEffect(() => {
    let cancelled = false;
    setChannels(null);
    api
      .get<{ items: ChannelDto[] }>(`/api/channels?order=${order}`)
      .then((data) => {
        if (!cancelled) setChannels(data.items);
      })
      .catch((err) => {
        if (!cancelled) setError(err?.message ?? 'Could not load channels');
      });
    return () => {
      cancelled = true;
    };
  }, [order]);

  return (
    <div>
      <h1 className="page-title">{t('catalog.channels.title')}</h1>

      <div className="toolbar">
        <button className={order === 'name' ? 'chip active' : 'chip'} onClick={() => setOrder('name')}>
          {t('catalog.channels.orderName')}
        </button>
        <button className={order === 'recent' ? 'chip active' : 'chip'} onClick={() => setOrder('recent')}>
          {t('catalog.channels.orderRecent')}
        </button>
      </div>

      {error ? <div className="notice error">{error}</div> : null}

      {!channels ? (
        <Spinner center />
      ) : channels.length === 0 ? (
        <EmptyState
          title={t('catalog.channels.empty.title')}
          message={
            user?.isAdmin
              ? t('catalog.channels.empty.admin')
              : t('catalog.channels.empty.user')
          }
        />
      ) : (
        <div className={`channel-${settings?.appearance.channelLayout ?? 'auto'}`}>
          {channels.map((channel) => (
            <ChannelCard key={channel.id} channel={channel} />
          ))}
        </div>
      )}
    </div>
  );
}

/** A channel's description, cut to three lines with "Show more" if there is more to show. */
export function ChannelPlot({ text }: { text: string }) {
  const { t } = useI18n();
  const body = useRef<HTMLDivElement>(null);
  const [expanded, setExpanded] = useState(false);
  const [overflows, setOverflows] = useState(false);

  // Measured rather than guessed from its length, and again if the page resizes.
  useLayoutEffect(() => {
    const element = body.current;
    if (!element || expanded) return;
    const measure = () => setOverflows(element.scrollHeight > element.clientHeight + 1);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [text, expanded]);

  return (
    <>
      <div ref={body} className={expanded ? 'channel-plot' : 'channel-plot clamp-3'}>
        {text}
      </div>
      {overflows ? (
        <button
          className="muted"
          style={{ fontSize: 13, fontWeight: 650, marginTop: 6 }}
          onClick={() => setExpanded((value) => !value)}
        >
          {expanded ? t('catalog.channels.showLess') : t('catalog.channels.showMore')}
        </button>
      ) : null}
    </>
  );
}

/** One channel's page. */
export function Channel() {
  const { t, locale } = useI18n();
  const { id = '' } = useParams();
  const { user } = useApp();
  const [channel, setChannel] = useState<ChannelDto | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);

  // Load the channel's details when the address changes.
  useEffect(() => {
    let cancelled = false;
    setChannel(null);
    api
      .get<{ channel: ChannelDto }>(`/api/channels/${id}`)
      .then((data) => {
        if (!cancelled) setChannel(data.channel);
      })
      .catch((err) => {
        if (!cancelled) setError(err?.message ?? 'Could not load this channel');
      });
    return () => {
      cancelled = true;
    };
  }, [id]);

  if (error) return <div className="notice error">{error}</div>;
  if (!channel) return <Spinner center />;

  return (
    <div>
      {/* Banner, avatar, name, counts and a description that expands */}
      <div className="channel-hero">
        {channel.hasBanner || channel.hasFanart ? (
          <img
            className="channel-hero-banner"
            src={urls.channelArt(channel.id, channel.hasBanner ? 'banner' : 'fanart', 1280, channel.artVersion)}
            alt=""
            onError={(event) => {
              (event.currentTarget as HTMLImageElement).style.display = 'none';
            }}
          />
        ) : null}

        <div className="channel-hero-body">
          <img
            className="avatar-lg"
            src={urls.channelArt(channel.id, 'poster', 240, channel.artVersion)}
            alt=""
            onError={(event) => {
              (event.currentTarget as HTMLImageElement).style.visibility = 'hidden';
            }}
          />
          <div className="grow" style={{ minWidth: 0 }}>
            <h1>{channel.title}</h1>
            <div className="sub">
              {t('common.videos', { count: channel.videoCount })}
              {channel.unwatchedCount > 0 ? ` · ${t('catalog.channels.unwatched', { count: channel.unwatchedCount })}` : ''}
              {channel.latestAired ? ` · ${t('catalog.channels.latest', { date: formatRelative(channel.latestAired, locale) })}` : ''}
            </div>
            {channel.plot ? <ChannelPlot text={channel.plot} /> : null}
          </div>
          {user?.isAdmin ? (
            <button
              className="btn"
              style={{ flexShrink: 0 }}
              onClick={() => setEditing(true)}
              aria-label={t('catalog.channels.edit')}
              title={t('catalog.channels.edit')}
            >
              <IconEdit />
              <span className="hide-sm">{t('catalog.people.edit')}</span>
            </button>
          ) : null}
        </div>
      </div>

      {editing ? (
        <ChannelEditDialog channel={channel} onChanged={setChannel} onClose={() => setEditing(false)} />
      ) : null}

      {/* The channel's videos */}
      <VideoBrowser
        channelId={channel.id}
        showChannel={false}
        emptyMessage={t('catalog.channels.empty.videos')}
      />
    </div>
  );
}

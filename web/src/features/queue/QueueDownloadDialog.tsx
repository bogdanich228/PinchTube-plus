/*
 * QueueDownloadDialog.tsx — the pop-up behind the Queue page's "Download all".
 *
 * Saves every video in the queue to the browser cache, at one chosen quality
 * (the queue's own, or Original if that is Auto). It says how many videos that
 * is and roughly how much space they take, using a plan from the server
 * (POST /api/downloads/plan), which also picks the nearest quality for any
 * video that cannot offer the chosen one. Videos already saved or on their way
 * are left out.
 *
 * Confirming lines them up in features/downloads/offline.ts, which works through them one at
 * a time in the background; the Downloads page shows how it is going.
 */

import { useEffect, useMemo, useRef, useState } from 'react';
import { api } from '../../shared/api/client';
import type { DownloadPlanItem, VideoDto } from '../../shared/api/types';
import { formatBytes } from '../../shared/utils/format';
import { listOffline, startDownload, useDownloadTasks } from '../downloads/offline';
import { Dialog, Select } from '../../shared/ui/Common';
import { IconDownload } from '../../shared/ui/Icons';
import { useI18n } from '../../shared/i18n';

const QUALITY_VALUES = ['original', '2160p', '1440p', '1080p', '720p', '480p', '360p', 'audio'] as const;

export function QueueDownloadDialog({
  videos,
  userId,
  defaultQuality,
  onClose,
}: {
  videos: VideoDto[];
  userId: number;
  /** The queue's quality; Auto is not a fixed quality, so it starts on Original. */
  defaultQuality: string;
  onClose: () => void;
}) {
  const { t } = useI18n();
  const translate = useRef(t);
  useEffect(() => { translate.current = t; }, [t]);
  const qualityOptions = QUALITY_VALUES.map((value) => ({ value, label: value === 'original' ? t('player.original') : value === 'audio' ? t('player.audioOnly') : value }));
  const [quality, setQuality] = useState(
    QUALITY_VALUES.includes(defaultQuality as (typeof QUALITY_VALUES)[number]) ? defaultQuality : 'original',
  );
  const [savedIds, setSavedIds] = useState<Set<string> | null>(null);
  const [plan, setPlan] = useState<DownloadPlanItem[] | null>(null);
  const [free, setFree] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Downloads already under way when this opened; they are left to finish.
  const tasks = useDownloadTasks();
  const [underWay] = useState(
    () => new Set(tasks.filter((task) => task.phase !== 'failed').map((task) => task.videoId)),
  );

  // What is already saved in this browser, and how much room is left (only
  // browsers on HTTPS will say).
  useEffect(() => {
    listOffline(userId)
      .then((saved) => setSavedIds(new Set(saved.map((video) => video.videoId))))
      .catch(() => setSavedIds(new Set()));
    navigator.storage
      ?.estimate?.()
      .then(({ quota, usage }) => {
        if (quota !== undefined) setFree(quota - (usage ?? 0));
      })
      .catch(() => {});
  }, [userId]);

  const wanted = useMemo(
    () => (savedIds ? videos.filter((video) => !savedIds.has(video.id) && !underWay.has(video.id)) : null),
    [videos, savedIds, underWay],
  );

  // A new plan for each quality, as both the sizes and the fallbacks change.
  useEffect(() => {
    if (!wanted) return;
    let cancelled = false;
    setPlan(null);
    setError(null);
    api
      .post<{ items: DownloadPlanItem[] }>('/api/downloads/plan', { ids: wanted.map((video) => video.id), quality })
      .then((result) => {
        if (!cancelled) setPlan(result.items);
      })
      .catch((err) => {
        if (!cancelled) setError(err?.message ?? translate.current('download.queuePlanFailed'));
      });
    return () => {
      cancelled = true;
    };
  }, [wanted, quality]);

  const total = plan?.reduce((sum, item) => sum + (item.bytes ?? 0), 0) ?? 0;
  const exact = plan?.every((item) => item.quality === 'original' && item.bytes !== null) ?? false;
  const skipped = wanted ? videos.length - wanted.length : 0;

  /** Lines everything up, then gets out of the way. */
  const begin = () => {
    if (!plan) return;
    const byId = new Map(videos.map((video) => [video.id, video]));
    for (const item of plan) {
      const video = byId.get(item.id);
      if (!video) continue;
      startDownload(
        {
          userId,
          videoId: video.id,
          title: video.title,
          channelTitle: video.channelTitle,
          channelId: video.channelId,
          aired: video.aired,
          quality: item.quality,
          qualityLabel: item.label,
          mode: 'device',
          release: true,
        },
        { atBack: true },
      );
    }
    onClose();
  };

  return (
    <Dialog title={t('download.queueDialog')} onClose={onClose} width={480}>
      {error ? <div className="notice error">{error}</div> : null}

      <div className="field">
        <label htmlFor="queue-download-quality">{t('download.quality')}</label>
        <Select
          value={quality}
          onChange={setQuality}
          ariaLabel={t('download.qualityLabel')}
          style={{ width: '100%', height: 40 }}
          wrapStyle={{ display: 'block' }}
          options={qualityOptions}
        />
        <div className="hint">
          {quality === 'original'
            ? t('download.queueOriginalHint')
            : t('download.queueQualityHint')}
        </div>
      </div>

      {/* How many, and how big */}
      {!plan ? (
        error ? null : (
          <p className="muted">{t('download.queueCalculating')}</p>
        )
      ) : plan.length === 0 ? (
        <p>{t('download.queueComplete')}</p>
      ) : (
        <>
          <p style={{ marginTop: 0 }}>
            {t('download.queuePrompt', { count: t('common.videos', { count: plan.length }) })}
            {total ? (
              <>
                , {exact ? '' : `${t('download.aboutSize', { size: '' })} `}
                <strong>{formatBytes(total)}</strong>
              </>
            ) : null}
          </p>
          {free !== null && total > free ? (
            <div className="notice error">
              {t('download.queueLowSpace', { size: formatBytes(free) })}
            </div>
          ) : null}
          <p className="hint">
            {skipped ? `${t('download.queueSkipped', { count: t('common.videos', { count: skipped }) })} ` : ''}
            {t('download.queueExplanation')}
          </p>
        </>
      )}

      <div className="download-actions" style={{ justifyContent: 'flex-end', marginTop: 12 }}>
        <button className="btn" onClick={onClose}>
          {t('common.cancel')}
        </button>
        <button className="btn primary" disabled={!plan || plan.length === 0} onClick={begin}>
          <IconDownload />
          {t('watch.download')}
        </button>
      </div>
    </Dialog>
  );
}

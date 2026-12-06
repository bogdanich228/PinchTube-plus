import { useCallback, useMemo, type Dispatch, type RefObject, type SetStateAction } from 'react';
import type { NavigateFunction } from 'react-router-dom';
import { api } from '../../../shared/api/client';
import type { AppSettings, WatchPayload } from '../../../shared/api/types';
import type { PlayerHandle } from '../../player/Player';
import type { PlaylistPlayback } from '../../playlists/playlist-playback';
import { useQueue } from '../../queue/queue-context';

interface UseWatchNavigationOptions {
  id: string;
  data: WatchPayload | null;
  settings: AppSettings | null;
  navigate: NavigateFunction;
  playerRef: RefObject<PlayerHandle | null>;
  playingQueue: boolean;
  listId: number | null;
  list: PlaylistPlayback;
  playingList: boolean;
  setWatched: Dispatch<SetStateAction<boolean>>;
}

/** Calculates queue, playlist and autoplay transitions for the watch player. */
export function useWatchNavigation({
  id,
  data,
  settings,
  navigate,
  playerRef,
  playingQueue,
  listId,
  list,
  playingList,
  setWatched,
}: UseWatchNavigationOptions) {
  const { playOrder, loop: queueLoop, add: addToQueue, remove: removeFromQueue, contains } = useQueue();
  const next = useMemo(() => data?.upNext?.[0] ?? null, [data]);

  const listIndex = playingList ? list.playOrder.findIndex((item) => item.id === id) : -1;
  const listPrevious = !playingList
    ? null
    : listIndex > 0
      ? list.playOrder[listIndex - 1]
      : list.loop && list.playOrder.length > 1
        ? list.playOrder[list.playOrder.length - 1]
        : null;
  const listNext = !playingList
    ? null
    : ((listIndex >= 0 ? list.playOrder[listIndex + 1] : list.playOrder[0]) ??
      (list.loop && list.playOrder.length > 0 ? list.playOrder[0] : null));

  const advanceQueue = useCallback(
    (reason: 'next' | 'ended') => {
      // Work out where to go before anything is dropped off the queue.
      const index = playOrder.findIndex((item) => item.id === id);
      let following = index >= 0 ? playOrder[index + 1] : playOrder[0];
      if (!following && queueLoop) following = playOrder[0];

      const rule = settings?.playback.queueAdvance ?? 'always';
      let done: boolean;
      if (reason === 'ended') {
        done = rule !== 'never';
      } else {
        const { position, duration } = playerRef.current?.getPosition() ?? { position: 0, duration: 0 };
        const fraction = duration > 0 ? position / duration : 0;
        switch (rule) {
          case 'always':
            done = true;
            break;
          case 'threshold':
            done = fraction >= (settings?.playback.watchedThreshold ?? 0.9);
            break;
          case 'custom':
            done = fraction >= (settings?.playback.queueAdvancePercent ?? 80) / 100;
            break;
          case 'complete':
            // "To the end" allows for the credits' last couple of seconds.
            done = duration > 0 && duration - position <= 2;
            break;
          default:
            done = false;
        }
      }

      // Finishing a video always counts as watching it; the rule only decides
      // whether "next" counts too, and whether the video leaves the queue.
      if (done || reason === 'ended') {
        setWatched(true);
        void api.post(`/api/videos/${id}/watched`, { watched: true }).catch(() => {});
      }
      if (done && index >= 0) void removeFromQueue(id);
      if (!following) return;
      if (following.id === id) {
        // Looping a queue of one: start it again rather than "navigating" to
        // the page already open. If it was just removed, there is nothing left.
        if (!done) playerRef.current?.seekTo(0);
        return;
      }
      navigate(`/watch/${following.id}?queue=1`);
    },
    [id, navigate, playOrder, queueLoop, removeFromQueue, settings],
  );

  const onEnded = useCallback(() => {
    if (!data) return;

    if (playingQueue) {
      advanceQueue('ended');
      return;
    }

    setWatched(true);
    void api.post(`/api/videos/${id}/watched`, { watched: true }).catch(() => {});

    // A playlist always plays on to its next video, the way YouTube's do.
    if (playingList) {
      if (!listNext) return;
      if (listNext.id === id) playerRef.current?.seekTo(0);
      else navigate(`/watch/${listNext.id}?list=${listId}`);
      return;
    }

    if (data.playback.autoplayNext && next) navigate(`/watch/${next.id}`);
  }, [advanceQueue, data, id, listId, listNext, navigate, next, playingList, playingQueue]);

  const queueIndex = playingQueue ? playOrder.findIndex((item) => item.id === id) : -1;
  const previousVideo = !playingQueue
    ? null
    : queueIndex > 0
      ? playOrder[queueIndex - 1]
      : queueLoop && playOrder.length > 1
        ? playOrder[playOrder.length - 1]
        : null;
  const nextVideo = !playingQueue
    ? next
    : ((queueIndex >= 0 ? playOrder[queueIndex + 1] : playOrder[0]) ??
      (queueLoop && playOrder.length > 0 ? playOrder[0] : null));

  const goPrevious = useCallback(() => {
    if (playingList) {
      if (listPrevious) navigate(`/watch/${listPrevious.id}?list=${listId}`);
      return;
    }
    if (previousVideo) navigate(`/watch/${previousVideo.id}?queue=1`);
  }, [listId, listPrevious, navigate, playingList, previousVideo]);

  const goNext = useCallback(() => {
    if (playingQueue) {
      advanceQueue('next');
      return;
    }
    if (playingList) {
      if (listNext && listNext.id !== id) navigate(`/watch/${listNext.id}?list=${listId}`);
      else if (listNext) playerRef.current?.seekTo(0);
      return;
    }
    if (nextVideo) navigate(`/watch/${nextVideo.id}`);
  }, [advanceQueue, id, listId, listNext, navigate, nextVideo, playingList, playingQueue]);

  return {
    playOrder,
    addToQueue,
    contains,
    next,
    listPrevious,
    listNext,
    previousVideo,
    nextVideo,
    onEnded,
    goPrevious,
    goNext,
  };
}

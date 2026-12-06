import type { MutableRefObject, RefObject } from 'react';
import Hls from 'hls.js';
import type { Chapter, VideoDto, WatchPayload } from '../../../shared/api/types';
import { urls } from '../../../shared/api/types';
import { IconForward, IconPause, IconPlay, IconSun, IconVolume, IconVolumeMute } from '../../../shared/ui/Icons';
import { StatsPanel } from '../StatsPanel';
import { useI18n } from '../../../shared/i18n';

interface PlayerOverlaysProps {
  video: VideoDto;
  playback: WatchPayload['playback'];
  isAudio: boolean;
  seekFlash: 'left' | 'right' | null;
  controlsVisible: boolean;
  playing: boolean;
  waiting: boolean;
  onTogglePlay: () => void;
  activeSponsor: Chapter | null;
  skipped: Chapter | null;
  onSkipSponsor: (segment: Chapter) => void;
  onUnskipSponsor: (segment: Chapter) => void;
  gestureHud: { kind: 'volume' | 'brightness'; value: number } | null;
  flash: { kind: 'play' | 'pause'; id: number } | null;
  statsOpen: boolean;
  videoRef: RefObject<HTMLVideoElement>;
  hlsRef: MutableRefObject<Hls | null>;
  qualityLabel: string;
  isDirect: boolean;
  playingRendition: () => string | null;
  fileBitrate: number | null;
  codec: string | null;
  onCloseStats: () => void;
  toast: string | null;
  error: string | null;
}

/** Existing visual feedback layers; Player continues to own their state and callbacks. */
export function PlayerOverlays({
  video,
  playback,
  isAudio,
  seekFlash,
  controlsVisible,
  playing,
  waiting,
  onTogglePlay,
  activeSponsor,
  skipped,
  onSkipSponsor,
  onUnskipSponsor,
  gestureHud,
  flash,
  statsOpen,
  videoRef,
  hlsRef,
  qualityLabel,
  isDirect,
  playingRendition,
  fileBitrate,
  codec,
  onCloseStats,
  toast,
  error,
}: PlayerOverlaysProps) {
  const { t } = useI18n();
  return <>
    {isAudio ? (
      <div className="player-audio-art">
        {video.hasThumb ? <img src={urls.videoThumb(video.id, 640)} alt="" /> : null}
        <span>{t('player.audioOnly')}</span>
      </div>
    ) : null}

    {seekFlash ? (
      <div className="seek-flash" style={seekFlash === 'left' ? { left: 0 } : { right: 0 }}>
        {seekFlash === 'left' ? '−' : '+'}
        {playback.seekStep || 10}s
      </div>
    ) : null}

    <div
      className={`player-center${
        (playback.centerPlayButton && (controlsVisible || !playing)) || (waiting && playing)
          ? ' visible'
          : ''
      }`}
    >
      {waiting && playing ? (
        <div className="spinner" style={{ borderTopColor: '#fff' }} />
      ) : (
        <button className="player-bigplay" onClick={onTogglePlay} aria-label={playing ? t('player.pause') : t('player.play')}>
          {playing ? <IconPause /> : <IconPlay />}
        </button>
      )}
    </div>

    {activeSponsor ? (
      <div className="sponsor-skip">
        <button type="button" onClick={() => onSkipSponsor(activeSponsor)}>
          {t('player.skipSponsor')}
          <IconForward />
        </button>
      </div>
    ) : skipped ? (
      <div className="sponsor-skip">
        <button type="button" onClick={() => onUnskipSponsor(skipped)}>
          {t('player.skippedSponsor')}
          <span className="sponsor-undo">{t('player.undo')}</span>
        </button>
      </div>
    ) : null}

    {gestureHud ? (
      <div className={`gesture-hud ${gestureHud.kind === 'volume' ? 'right' : 'left'}`} aria-hidden="true">
        <span className="gesture-icon">
          {gestureHud.kind === 'brightness' ? <IconSun /> : gestureHud.value === 0 ? <IconVolumeMute /> : <IconVolume />}
        </span>
        <span className="gesture-bar"><span className="gesture-fill" style={{ height: `${gestureHud.value * 100}%` }} /></span>
      </div>
    ) : null}

    {flash ? (
      <div className="player-flash" key={flash.id} aria-hidden="true">
        <span className="player-flash-icon">{flash.kind === 'pause' ? <IconPause /> : <IconPlay />}</span>
      </div>
    ) : null}

    {statsOpen ? (
      <StatsPanel
        videoRef={videoRef}
        hlsRef={hlsRef}
        videoId={video.id}
        label={qualityLabel}
        direct={isDirect}
        rendition={playingRendition}
        fileBitrate={fileBitrate}
        codec={codec}
        onClose={onCloseStats}
      />
    ) : null}

    {toast ? <div className="player-toast">{toast}</div> : null}
    {error ? <div className="player-error">{error}</div> : null}
  </>;
}

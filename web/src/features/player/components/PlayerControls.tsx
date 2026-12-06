import type { Chapter, VideoDto } from '../../../shared/api/types';
import { formatDuration } from '../../../shared/utils/format';
import { useI18n } from '../../../shared/i18n';
import { IconCaptions, IconFullscreen, IconFullscreenExit, IconGearSmall, IconPause, IconPip, IconPlay, IconSkipNext, IconSkipPrevious, IconTheater, IconVolume, IconVolumeMute } from '../../../shared/ui/Icons';

interface Props {
  trackButtons: boolean; onPrevious?: () => void; onNext?: () => void; playing: boolean; onTogglePlay: () => void;
  muted: boolean; volume: number; onToggleMute: () => void; onVolumeChange: (value: number) => void;
  current: number; duration: number; chapter: Chapter | null; video: VideoDto; captions: number;
  onOpenMenu: (tab: 'root' | 'quality' | 'speed' | 'captions') => void; qualityLabel: string; narrow: boolean;
  onPictureInPicture: () => void; onToggleTheater?: () => void; theater: boolean; fullscreen: boolean; onToggleFullscreen: () => void;
}

export function PlayerControls({ trackButtons, onPrevious, onNext, playing, onTogglePlay, muted, volume, onToggleMute, onVolumeChange, current, duration, chapter, video, captions, onOpenMenu, qualityLabel, narrow, onPictureInPicture, onToggleTheater, theater, fullscreen, onToggleFullscreen }: Props) {
  const { t } = useI18n();
  return <div className="player-buttons">
    {trackButtons ? <button className="pbtn" onClick={onPrevious} disabled={!onPrevious} aria-label={t('player.previous')} title={`${t('player.previous')} (Shift+P)`}><IconSkipPrevious /></button> : null}
    <button className="pbtn" onClick={onTogglePlay} aria-label={playing ? t('player.pause') : t('player.play')}>{playing ? <IconPause /> : <IconPlay />}</button>
    {trackButtons ? <button className="pbtn" onClick={onNext} disabled={!onNext} aria-label={t('player.next')} title={`${t('player.next')} (Shift+N)`}><IconSkipNext /></button> : null}
    <div className="volume-wrap"><button className="pbtn" onClick={onToggleMute} aria-label={muted ? t('player.unmute') : t('player.mute')}>{muted || volume === 0 ? <IconVolumeMute /> : <IconVolume />}</button><input className="volume-slider" type="range" min={0} max={1} step={0.05} value={muted ? 0 : volume} aria-label={t('player.volume')} onChange={(event) => onVolumeChange(Number(event.target.value))} /></div>
    <span className="player-time">{formatDuration(current)} / {formatDuration(duration)}{chapter ? <span className="player-chapter" title={chapter.title}><span className="dot">•</span>{chapter.title}</span> : null}</span>
    <span className="player-spacer" />
    {video.subtitles.length ? <button className="pbtn" data-menu-button onClick={() => onOpenMenu('captions')} aria-label={t('player.subtitles')} style={captions >= 0 ? { color: 'var(--accent)' } : undefined}><IconCaptions /></button> : null}
    <button className="pbtn text hide-sm" data-menu-button onClick={() => onOpenMenu('quality')}>{qualityLabel}</button>
    <button className="pbtn" data-menu-button onClick={() => onOpenMenu(narrow ? 'root' : 'speed')} aria-label={t('player.settings')}><IconGearSmall /></button>
    {'requestPictureInPicture' in HTMLVideoElement.prototype ? <button className="pbtn hide-sm" onClick={onPictureInPicture} aria-label={t('player.pictureInPicture')}><IconPip /></button> : null}
    {onToggleTheater ? <button className="pbtn hide-sm" onClick={onToggleTheater} aria-label={theater ? t('player.exitTheater') : t('player.theater')} title={`${theater ? t('player.exitTheater') : t('player.theater')} (t)`} style={theater ? { color: 'var(--accent)' } : undefined}><IconTheater /></button> : null}
    <button className="pbtn" onClick={onToggleFullscreen} aria-label={t('player.fullscreen')}>{fullscreen ? <IconFullscreenExit /> : <IconFullscreen />}</button>
  </div>;
}

import type { VideoDto, WatchPayload } from '../../../shared/api/types';
import { IconCheck, IconChevronLeft, IconChevronRight } from '../../../shared/ui/Icons';
import { useI18n } from '../../../shared/i18n';
import type { PlayerMenuTab } from '../player.types';

/** Playback speeds in the speed menu. */
const SPEEDS = [0.5, 0.75, 1, 1.25, 1.5, 1.75, 2];

interface PlayerMenusProps {
  menu: PlayerMenuTab;
  fromRoot: boolean;
  video: VideoDto;
  playback: WatchPayload['playback'];
  offline: { label: string } | null;
  quality: string;
  qualityLabel: string;
  autoLevelLabel: string;
  originalSize: number | null;
  speed: number;
  captions: number;
  statsOpen: boolean;
  onOpenSubmenu: (tab: Exclude<PlayerMenuTab, null>) => void;
  onBackToRoot: () => void;
  onToggleStats: () => void;
  onSwitchQuality: (quality: string) => void;
  onSelectSpeed: (speed: number) => void;
  onSelectCaptions: (captions: number) => void;
}

/** Existing player menus; state and event handling remain owned by Player. */
export function PlayerMenus({
  menu,
  fromRoot,
  video,
  playback,
  offline,
  quality,
  qualityLabel,
  autoLevelLabel,
  originalSize,
  speed,
  captions,
  statsOpen,
  onOpenSubmenu,
  onBackToRoot,
  onToggleStats,
  onSwitchQuality,
  onSelectSpeed,
  onSelectCaptions,
}: PlayerMenusProps) {
  const { t } = useI18n();
  return <>
    {menu === 'root' ? (
      <div className="player-menu">
        <MenuLink label={t('player.quality')} value={qualityLabel} onClick={() => onOpenSubmenu('quality')} />
        <MenuLink
          label={t('player.speed')}
          value={speed === 1 ? t('player.normal') : `${speed}×`}
          onClick={() => onOpenSubmenu('speed')}
        />
        {video.subtitles.length ? (
          <MenuLink
            label={t('player.subtitles')}
            value={video.subtitles.find((track) => track.index === captions)?.label ?? t('player.off')}
            onClick={() => onOpenSubmenu('captions')}
          />
        ) : null}
        <MenuItem label={t('player.stats')} selected={statsOpen} onClick={onToggleStats} />
      </div>
    ) : null}

    {menu === 'quality' ? (
      <div className="player-menu">
        <MenuHead title={t('player.quality')} onBack={fromRoot ? onBackToRoot : undefined} />
        {offline ? (
          <MenuItem label={t('player.browserCache')} hint={offline.label} selected={quality === 'device'} onClick={() => onSwitchQuality('device')} />
        ) : null}
        <MenuItem label={t('player.auto')} hint={autoLevelLabel} selected={quality === 'auto'} onClick={() => onSwitchQuality('auto')} />
        {playback.original.available ? (
          <MenuItem label={t('player.original')} hint={originalSize ? `${originalSize}p` : undefined} selected={quality === 'original'} onClick={() => onSwitchQuality('original')} />
        ) : null}
        {playback.renditions.map((rendition) => (
          <MenuItem key={rendition.id} label={rendition.label} selected={quality === rendition.id} onClick={() => onSwitchQuality(rendition.id)} />
        ))}
        {playback.audioOnly?.available ? (
          <MenuItem label={playback.audioOnly.label} hint={t('player.lowestData')} selected={quality === 'audio'} onClick={() => onSwitchQuality('audio')} />
        ) : null}
      </div>
    ) : null}

    {menu === 'speed' ? (
      <div className="player-menu">
        <MenuHead title={t('player.speed')} onBack={fromRoot ? onBackToRoot : undefined} />
        {SPEEDS.map((value) => (
          <MenuItem key={value} label={value === 1 ? t('player.normal') : `${value}×`} selected={speed === value} onClick={() => onSelectSpeed(value)} />
        ))}
        {fromRoot ? null : <>
          <div className="menu-head">{t('player.diagnostics')}</div>
          <MenuItem label={t('player.stats')} selected={statsOpen} onClick={onToggleStats} />
        </>}
      </div>
    ) : null}

    {menu === 'captions' ? (
      <div className="player-menu">
        <MenuHead title={t('player.subtitles')} onBack={fromRoot ? onBackToRoot : undefined} />
        <MenuItem label={t('player.off')} selected={captions < 0} onClick={() => onSelectCaptions(-1)} />
        {video.subtitles.map((track) => (
          <MenuItem key={track.index} label={track.label} selected={captions === track.index} onClick={() => onSelectCaptions(track.index)} />
        ))}
      </div>
    ) : null}
  </>;
}

function MenuHead({ title, onBack }: { title: string; onBack?: () => void }) {
  if (!onBack) return <div className="menu-head">{title}</div>;
  return <button type="button" className="menu-back" onClick={onBack}><IconChevronLeft /><span>{title}</span></button>;
}

function MenuLink({ label, value, onClick }: { label: string; value: string; onClick: () => void }) {
  return <button type="button" className="menu-link" onClick={onClick}><span className="tick" /><span>{label}</span><span className="sub">{value}</span><IconChevronRight className="menu-arrow" /></button>;
}

function MenuItem({ label, hint, selected, onClick }: { label: string; hint?: string; selected: boolean; onClick: () => void }) {
  return <button onClick={onClick} type="button"><span className="tick">{selected ? <IconCheck /> : null}</span><span>{label}</span>{hint ? <span className="sub">{hint}</span> : null}</button>;
}

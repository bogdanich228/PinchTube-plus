import type { AppSettings } from '../../shared/api/types';
import type { UpdateSettingsDraft } from './settings.types';
import { Choice, NumberField, Row, Toggle } from './ui/SettingsControls';

const QUALITY_LABELS: Record<string, string> = { original: 'Original (direct play, no transcoding)', '2160p': '2160p', '1440p': '1440p', '1080p': '1080p', '720p': '720p', '480p': '480p', '360p': '360p' };
const QUALITY_ORDER = ['original', '2160p', '1440p', '1080p', '720p', '480p', '360p'];
const SUBTITLE_SIZES = [{ value: '75', label: 'Small' }, { value: '100', label: 'Standard' }, { value: '125', label: 'Large' }, { value: '150', label: 'Larger' }, { value: '200', label: 'Huge' }, { value: '250', label: 'Enormous' }];

export function PlaybackSettings({ draft, update, dataSaver, setDataSaver }: { draft: AppSettings; update: UpdateSettingsDraft; dataSaver: boolean; setDataSaver: (value: boolean) => void }) {
  const qualityOptions = QUALITY_ORDER.map((value) => ({ value, label: QUALITY_LABELS[value] }));
  const playableOptions = [{ value: 'auto', label: 'Auto (adapt to connection speed)' }, ...qualityOptions, { value: 'audio', label: 'Audio only (lowest data use)' }];
  return <>
<section className="panel">
        <h2>Playback</h2>
        <p className="panel-sub">
          Defaults for the quality menu. Anything other than “Original” is transcoded on the fly.
        </p>

        <Row label="Default quality" hint="Used whenever data saving mode is off.">
          <Choice
            value={draft.playback.defaultQualityWifi}
            options={playableOptions}
            width={280}
            onChange={(value) =>
              update((current) => {
                current.playback.defaultQualityWifi = value;
                return current;
              })
            }
          />
        </Row>

        <Row label="Default quality on data saving mode" hint="Used whenever data saving mode is on.">
          <Choice
            value={draft.playback.defaultQualityCellular}
            options={playableOptions}
            width={280}
            onChange={(value) =>
              update((current) => {
                current.playback.defaultQualityCellular = value;
                return current;
              })
            }
          />
        </Row>

        <Row
          label="Data saving"
          hint="Enable data saving mode: all videos are locked to the quality above. Saved per device."
        >
          <Toggle checked={dataSaver} onChange={setDataSaver} />
        </Row>

        <Row label="Maximum quality" hint="Caps the quality menu. Set below Original to always transcode.">
          <Choice
            value={draft.playback.maxQuality}
            options={qualityOptions}
            width={280}
            onChange={(value) =>
              update((current) => {
                current.playback.maxQuality = value;
                return current;
              })
            }
          />
        </Row>

        <Row label="Show subtitles by default" hint="When a video has a sidecar .srt or .vtt file.">
          <Toggle
            checked={draft.playback.subtitlesDefault}
            onChange={(value) =>
              update((current) => {
                current.playback.subtitlesDefault = value;
                return current;
              })
            }
          />
        </Row>

        <Row
          label="Show play/pause button over the video"
          hint="Show a play/pause button in the middle of the video while the controls are visible."
        >
          <Toggle
            checked={draft.playback.centerPlayButton}
            onChange={(value) =>
              update((current) => {
                current.playback.centerPlayButton = value;
                return current;
              })
            }
          />
        </Row>

        <Row
          label="Skip sponsor segments automatically"
          hint="Jumps straight over SponsorBlock-marked sponsor segments as they start, with a moment to undo it."
        >
          <Toggle
            checked={draft.playback.sponsorAutoSkip}
            onChange={(value) =>
              update((current) => {
                current.playback.sponsorAutoSkip = value;
                return current;
              })
            }
          />
        </Row>

        <Row
          label="Show a skip button on sponsor segments"
          hint={
            draft.playback.sponsorAutoSkip
              ? 'Not needed while sponsor segments are skipped automatically.'
              : 'Pops up during SponsorBlock-marked sponsor segments; one tap jumps to where the segment ends.'
          }
          disabled={draft.playback.sponsorAutoSkip}
        >
          <Toggle
            disabled={draft.playback.sponsorAutoSkip}
            checked={draft.playback.sponsorSkipPrompt && !draft.playback.sponsorAutoSkip}
            onChange={(value) =>
              update((current) => {
                current.playback.sponsorSkipPrompt = value;
                return current;
              })
            }
          />
        </Row>

        <Row
          label="Swipe for volume"
          hint="On a phone in fullscreen, drag up or down on the right half of the video."
        >
          <Toggle
            checked={draft.playback.gestureVolume}
            onChange={(value) =>
              update((current) => {
                current.playback.gestureVolume = value;
                return current;
              })
            }
          />
        </Row>

        <Row
          label="Swipe for brightness"
          hint="On a phone in fullscreen, drag up or down on the left half. This dims the picture — a web page cannot change the screen's own brightness."
        >
          <Toggle
            checked={draft.playback.gestureBrightness}
            onChange={(value) =>
              update((current) => {
                current.playback.gestureBrightness = value;
                return current;
              })
            }
          />
        </Row>

        <Row label="Fade audio out when pausing" hint="Eases the sound down instead of cutting it dead.">
          <Choice
            value={String(draft.playback.fadeOutSeconds)}
            options={[
              { value: '0', label: 'Off' },
              { value: '1', label: '1 second' },
              { value: '2', label: '2 seconds' },
              { value: '3', label: '3 seconds' },
            ]}
            onChange={(value) =>
              update((current) => {
                current.playback.fadeOutSeconds = Number(value) || 0;
                return current;
              })
            }
          />
        </Row>

        <Row label="Subtitle size" hint="Subtitles also sit clear of the control bar so nothing covers them.">
          <Choice
            value={String(draft.playback.subtitleFontScale)}
            options={SUBTITLE_SIZES}
            onChange={(value) =>
              update((current) => {
                current.playback.subtitleFontScale = Number(value) || 125;
                return current;
              })
            }
          />
        </Row>

        <Row
          label="Play automatically when opened"
          hint="Some browsers block this until you have interacted with the site; the play button is always there."
        >
          <Toggle
            checked={draft.playback.autoplayOnOpen}
            onChange={(value) =>
              update((current) => {
                current.playback.autoplayOnOpen = value;
                return current;
              })
            }
          />
        </Row>

        <Row label="Autoplay the next video" hint="Plays the next video from the same channel when one ends.">
          <Toggle
            checked={draft.playback.autoplayNext}
            onChange={(value) =>
              update((current) => {
                current.playback.autoplayNext = value;
                return current;
              })
            }
          />
        </Row>

        <Row label="Skip step" hint="How far the skip buttons, arrow keys and double-taps jump.">
          <NumberField
            value={draft.playback.seekStep}
            min={5}
            max={60}
            suffix="seconds"
            onChange={(value) =>
              update((current) => {
                current.playback.seekStep = value;
                return current;
              })
            }
          />
        </Row>

        <Row label="Counts as watched at" hint="Portion of a video that must be played before it is marked watched.">
          <NumberField
            value={Math.round(draft.playback.watchedThreshold * 100)}
            min={50}
            max={99}
            suffix="%"
            onChange={(value) =>
              update((current) => {
                current.playback.watchedThreshold = value / 100;
                return current;
              })
            }
          />
        </Row>

        <Row
          label="Mark and remove queued videos"
          hint="When to mark a queued video as watched and then remove it from the queue when advancing. A video that plays to the end is always marked watched; it stays queued only with Never."
        >
          <Choice
            value={draft.playback.queueAdvance}
            width={280}
            options={[
              { value: 'always', label: 'Always' },
              { value: 'threshold', label: 'If watched past “Counts as watched at”' },
              { value: 'custom', label: 'If watched past a custom percentage' },
              { value: 'complete', label: 'Only if watched to the end' },
              { value: 'never', label: 'Never (remove videos by hand)' },
            ]}
            onChange={(value) =>
              update((current) => {
                current.playback.queueAdvance = value;
                return current;
              })
            }
          />
        </Row>

        <Row
          label="Custom percentage"
          hint="Used when the option above is set to a custom percentage."
          disabled={draft.playback.queueAdvance !== 'custom'}
        >
          <NumberField
            value={draft.playback.queueAdvancePercent}
            min={1}
            max={100}
            suffix="%"
            onChange={(value) =>
              update((current) => {
                current.playback.queueAdvancePercent = value;
                return current;
              })
            }
          />
        </Row>

        <Row label="Resume if past" hint="Below this point a video restarts from the beginning instead of resuming.">
          <NumberField
            value={draft.playback.resumeThresholdSeconds}
            min={0}
            max={600}
            suffix="seconds"
            onChange={(value) =>
              update((current) => {
                current.playback.resumeThresholdSeconds = value;
                return current;
              })
            }
          />
        </Row>
      </section>
  </>;
}

import type { AppSettings, MediaPathCheck, ScanStatus } from '../../shared/api/types';

import { ChannelRowsEditor } from './ChannelRowsEditor';
import type { UpdateSettingsDraft } from './settings.types';
import { Choice, NumberField, Row, Toggle } from './ui/SettingsControls';
import { IconFolder, IconRefresh } from '../../shared/ui/Icons';

interface MediaSettingsProps {
  draft: AppSettings;
  update: UpdateSettingsDraft;
  scan: ScanStatus | null;
  pathCheck: MediaPathCheck | null;
  onCheckPath: () => void;
  onStartScan: (full: boolean) => void;
}

/** Server-wide library configuration and per-channel home rows. */
export function MediaSettings({ draft, update, scan, pathCheck, onCheckPath, onStartScan }: MediaSettingsProps) {
  return <>
      <section className="panel">
        <h2>Library</h2>
        <p className="panel-sub">Where your downloads live, and how often to look for new files.</p>

        <div className="field">
          <label htmlFor="mediaPath">Media folder on the server</label>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <input
              id="mediaPath"
              className="input"
              style={{ flex: 1, minWidth: 220 }}
              value={draft.library.mediaPath}
              onChange={(event) =>
                update((current) => {
                  current.library.mediaPath = event.target.value;
                  return current;
                })
              }
            />
            <button className="btn" onClick={() => void onCheckPath()}>
              <IconFolder />
              Check
            </button>
          </div>
          <div className="hint">
            This is the path <strong>inside the container</strong>. With the default docker-compose it is{' '}
            <code>/media</code>. Expected layout: <code>/media/Channel Name/Season 2026/video.mp4</code> or{' '}
            <code>/media/Channel Name/video.mp4</code>
          </div>
          {pathCheck?.checking ? <div className="hint">Checking…</div> : null}
          {pathCheck && !pathCheck.checking ? (
            <div className={pathCheck.ok ? 'notice ok' : 'notice error'} style={{ marginTop: 10 }}>
              {pathCheck.ok
                ? `Found ${pathCheck.channelCount} channel folder(s): ${(pathCheck.sample ?? []).join(', ')}${
                    pathCheck.channelCount > (pathCheck.sample?.length ?? 0) ? '…' : ''
                  }`
                : pathCheck.error}
            </div>
          ) : null}
        </div>

        <Row label="Scan interval" hint="How often to scan for new videos.">
          <NumberField
            value={draft.library.scanIntervalMinutes}
            min={1}
            max={10080}
            suffix="minutes"
            onChange={(value) =>
              update((current) => {
                current.library.scanIntervalMinutes = value;
                return current;
              })
            }
          />
        </Row>

        <Row
          label="Watch media folder for changes"
          hint="Picks up new videos within seconds instead of waiting for the next scan."
        >
          <Toggle
            checked={draft.library.watcherEnabled}
            onChange={(value) =>
              update((current) => {
                current.library.watcherEnabled = value;
                return current;
              })
            }
          />
        </Row>

        <Row
          label="Use polling for the watcher"
          hint="Only needed if the media folder is on a network share (NFS/SMB), where file events do not fire."
          disabled={!draft.library.watcherEnabled}
        >
          <Toggle
            checked={draft.library.watcherUsePolling}
            disabled={!draft.library.watcherEnabled}
            onChange={(value) =>
              update((current) => {
                current.library.watcherUsePolling = value;
                return current;
              })
            }
          />
        </Row>

        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 14 }}>
          <button className="btn primary" onClick={() => void onStartScan(false)} disabled={scan?.running}>
            <IconRefresh />
            {scan?.running ? 'Scanning…' : 'Scan now'}
          </button>
          <button className="btn" onClick={() => void onStartScan(true)} disabled={scan?.running}>
            Full rescan
          </button>
        </div>

        {scan ? (
          <div className={scan.error ? 'notice error' : 'notice info'} style={{ marginTop: 12 }}>
            {scan.error
              ? scan.error
              : scan.running
                ? `${scan.phase} — ${scan.videosAdded} added, ${scan.videosUpdated} updated`
                : scan.finishedAt
                  ? `Last scan finished ${new Date(scan.finishedAt).toLocaleString()} — ${scan.channelsSeen} channels, ${scan.videosAdded} added, ${scan.videosUpdated} updated, ${scan.videosRemoved} removed.`
                  : 'No scan has run yet.'}
          </div>
        ) : null}
      </section>

<section className="panel">
        <h2>Channel rows</h2>
        <p className="panel-sub">
          Enable or disable specific channels. Pinned channels override the default channel row order.
        </p>

        <Row label="Default channel row order">
          <Choice
            value={draft.home.channelOrder}
            options={[
              { value: 'recent', label: 'Most recently active' },
              { value: 'name', label: 'Alphabetical' },
            ]}
            onChange={(value) =>
              update((current) => {
                current.home.channelOrder = value;
                return current;
              })
            }
          />
        </Row>

        <ChannelRowsEditor
          rows={draft.home.channelRows}
          onChange={(rows) =>
            update((current) => {
              current.home.channelRows = rows;
              return current;
            })
          }
        />
      </section>
  </>;
}

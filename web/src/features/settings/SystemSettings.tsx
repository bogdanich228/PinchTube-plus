import type { AppSettings, SystemInfo } from '../../shared/api/types';
import { api } from '../../shared/api/client';
import { formatBytes } from '../../shared/utils/format';
import { UsersPanel } from '../auth/UsersPanel';
import type { SettingsMessage, UpdateSettingsDraft } from './settings.types';
import { Choice, NumberField, Row } from './ui/SettingsControls';

interface SystemSettingsProps { draft: AppSettings; update: UpdateSettingsDraft; system: SystemInfo | null; setMessage: (message: SettingsMessage) => void; onReload: () => void; }

/** Transcoding configuration and administrator management. */
export function SystemSettings({ draft, update, system, setMessage, onReload }: SystemSettingsProps) {
  return <>
      <section className="panel">
        <h2>Transcoding</h2>
        <p className="panel-sub">{system?.transcode.status ?? 'Checking ffmpeg…'}</p>

        {system?.transcode.error ? <div className="notice error">{system.transcode.error}</div> : null}

        <Row
          label="Hardware acceleration"
          hint="Auto uses the first GPU encoder that passed a test when the server started — NVIDIA, then VAAPI, then Quick Sync — and the CPU otherwise. A GPU also has to be passed through to the container; see the README."
        >
          <Choice
            value={draft.transcode.hwaccel}
            width={260}
            options={[
              { value: 'auto', label: 'Auto (recommended)' },
              { value: 'vaapi', label: 'VAAPI (Requires AMD or Intel)' },
              { value: 'qsv', label: 'Quick Sync (Requires Intel)' },
              { value: 'nvenc', label: 'NVENC (Requires NVIDIA)' },
              { value: 'none', label: 'Software only (CPU)' },
            ]}
            onChange={(value) =>
              update((current) => {
                current.transcode.hwaccel = value;
                return current;
              })
            }
          />
        </Row>

        {system?.transcode.tested ? (
          <>
            {(() => {
              // Picking a GPU this server cannot use is allowed — it may be
              // fixed later — but say plainly that the CPU is doing the work.
              const mode = draft.transcode.hwaccel;
              const { available, tested } = system.transcode;
              if (mode === 'none') return null;
              if (mode === 'auto') {
                return available.vaapi || available.qsv || available.nvenc ? null : (
                  <div className="notice info">
                    No GPU encoder is available on this server, so videos are transcoded in software on the CPU.
                  </div>
                );
              }
              if (available[mode]) return null;
              const name = { vaapi: 'VAAPI', qsv: 'Quick Sync', nvenc: 'NVENC' }[mode];
              return (
                <div className="notice error">
                  {name} is not available on this server ({tested[mode].toLowerCase()}), so videos are transcoded
                  in software on the CPU instead.
                </div>
              );
            })()}

            <div className="hw-tests">
              {(
                [
                  ['vaapi', 'VAAPI (AMD / Intel)'],
                  ['qsv', 'Quick Sync (Intel)'],
                  ['nvenc', 'NVENC (NVIDIA)'],
                ] as const
              ).map(([kind, label]) => {
                const detail = system.transcode.details?.[kind];
                return (
                  <div key={kind} className="hw-test">
                    <span className={system.transcode.available[kind] ? 'hw-dot ok' : 'hw-dot'} aria-hidden="true" />
                    <span className="hw-name">{label}</span>
                    {detail ? (
                      <details className="hw-result">
                        <summary>{system.transcode.tested[kind]}</summary>
                        <pre className="hw-detail">{detail}</pre>
                      </details>
                    ) : (
                      <span className="hw-result">{system.transcode.tested[kind]}</span>
                    )}
                  </div>
                );
              })}
            </div>
          </>
        ) : null}

        <Row label="Software encoder preset" hint="Only used when falling back to libx264. Faster presets use less CPU.">
          <Choice
            value={draft.transcode.preset}
            options={['ultrafast', 'superfast', 'veryfast', 'faster', 'fast', 'medium'].map((value) => ({
              value,
              label: value,
            }))}
            onChange={(value) =>
              update((current) => {
                current.transcode.preset = value;
                return current;
              })
            }
          />
        </Row>

        <Row label="Segment length" hint="Shorter segments start faster; longer ones are more efficient.">
          <NumberField
            value={draft.transcode.segmentSeconds}
            min={2}
            max={10}
            suffix="seconds"
            onChange={(value) =>
              update((current) => {
                current.transcode.segmentSeconds = value;
                return current;
              })
            }
          />
        </Row>

        <Row label="Concurrent transcodes" hint="How many ffmpeg jobs may run at once before the oldest is stopped.">
          <NumberField
            value={draft.transcode.maxConcurrentJobs}
            min={1}
            max={10}
            onChange={(value) =>
              update((current) => {
                current.transcode.maxConcurrentJobs = value;
                return current;
              })
            }
          />
        </Row>

        <Row
          label="Transcode cache limit"
          hint={
            system
              ? `Currently using ${formatBytes(system.cache.bytes)} of ${formatBytes(system.cache.limitBytes)}.`
              : 'Cached segments make rewatching instant.'
          }
        >
          <NumberField
            value={draft.transcode.cacheSizeGb}
            min={1}
            max={2000}
            suffix="GB"
            onChange={(value) =>
              update((current) => {
                current.transcode.cacheSizeGb = value;
                return current;
              })
            }
          />
        </Row>

        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 14 }}>
          <button
            className="btn"
            onClick={async () => {
              await api.post('/api/settings/cache/clear', { which: 'transcode' });
              setMessage({ kind: 'ok', text: 'Transcode cache cleared.' });
              onReload();
            }}
          >
            Clear transcode cache
          </button>
          <button
            className="btn"
            onClick={async () => {
              await api.post('/api/settings/cache/clear', { which: 'images' });
              setMessage({ kind: 'ok', text: 'Thumbnail cache cleared.' });
              onReload();
            }}
          >
            Clear thumbnail cache
          </button>
        </div>
      </section>
      <UsersPanel />
  </>;
}

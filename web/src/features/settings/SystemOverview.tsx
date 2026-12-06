import type { SystemInfo } from '../../shared/api/types';
import { Spinner } from '../../shared/ui/Common';
import { formatBytes } from '../../shared/utils/format';
import { DISPLAY_NAME } from '../../shared/brand';
import { SizeCharts } from './SizeCharts';

/** Server overview shown below the media controls. */
export function SystemOverview({ system }: { system: SystemInfo | null }) {
  return <>
      <section className="panel">
        <h2>System</h2>
        <p className="panel-sub">
          {DISPLAY_NAME} {system?.version ? (/^\d/.test(system.version) ? `v${system.version}` : system.version) : ''}
        </p>

        {system ? (
          <div className="stat-grid">
            <div className="stat">
              <div className="k">Videos</div>
              <div className="v">{system.library.videos.toLocaleString()}</div>
            </div>
            <div className="stat">
              <div className="k">Channels</div>
              <div className="v">{system.library.channels.toLocaleString()}</div>
            </div>
            <div className="stat">
              <div className="k">Watched</div>
              <div className="v">{system.library.watched.toLocaleString()}</div>
            </div>
            <div className="stat">
              <div className="k">Cache</div>
              <div className="v">{formatBytes(system.cache.bytes)}</div>
            </div>
            <div className="stat">
              <div className="k">ffmpeg</div>
              <div className="v" style={{ fontSize: 14 }}>
                {system.transcode.ffmpegVersion ?? 'unknown'}
              </div>
            </div>
            <div className="stat">
              <div className="k">Active transcodes</div>
              <div className="v">{system.transcode.activeJobs.length}</div>
            </div>
            <div className="stat">
              <div className="k">Media path</div>
              <div className="v" style={{ fontSize: 13 }}>
                {system.paths.media}
              </div>
            </div>
          </div>
        ) : (
          <Spinner />
        )}

        <div className="viz-panel">
          <SizeCharts />
        </div>
      </section>
  </>;
}

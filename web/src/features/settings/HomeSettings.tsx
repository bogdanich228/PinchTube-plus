import type { AppSettings } from '../../shared/api/types';
import { SortableList } from '../../shared/ui/SortableList';
import type { UpdateSettingsDraft } from './settings.types';

const ROW_DESCRIPTIONS: Record<string, string> = {
  continue: 'Videos you started but have not finished.',
  recent: 'The newest downloads across every channel.',
  random: 'A shuffled pick of older, unwatched videos.',
  channels: 'One row per channel, newest first.',
};
const ROW_LABELS: Record<string, string> = { continue: 'Continue watching', recent: 'Recently added', random: 'Rediscover', channels: 'Per-channel rows' };

export function HomeSettings({ draft, update }: { draft: AppSettings; update: UpdateSettingsDraft }) {
  const moveRowTo = (from: number, to: number) => update((current) => {
    const rows = current.home.rows.slice();
    const [row] = rows.splice(from, 1);
    rows.splice(to, 0, row);
    current.home.rows = rows;
    return current;
  });
  return <>
<section className="panel">
        <h2>Home page</h2>
        <p className="panel-sub">Choose which rows appear, what they are called, and in what order.</p>

        <p className="hint" style={{ marginBottom: 10 }}>
          Drag the handle to change the order rows appear in.
        </p>

        <SortableList
          items={draft.home.rows}
          keyOf={(row) => row.id}
          onMove={moveRowTo}
          renderItem={(row, index, { handle, dragging }) => (
            <div className={`homerow draggable${dragging ? ' dragging' : ''}`}>
              {handle}

              <div className="grow" style={{ minWidth: 0 }}>
                <input
                  className="input homerow-title"
                  value={row.title}
                  aria-label="Row title"
                  onChange={(event) =>
                    update((current) => {
                      current.home.rows[index].title = event.target.value;
                      return current;
                    })
                  }
                />
                <div className="hint">{ROW_DESCRIPTIONS[row.id] ?? ROW_LABELS[row.id]}</div>

                <div className="homerow-controls">
                  <label className="switch">
                    <input
                      type="checkbox"
                      checked={row.enabled}
                      onChange={(event) =>
                        update((current) => {
                          current.home.rows[index].enabled = event.target.checked;
                          return current;
                        })
                      }
                    />
                    <span className="track" />
                    <span className="switch-text">Show</span>
                  </label>

                  <label className="num-field">
                    <input
                      type="number"
                      min={4}
                      max={100}
                      value={row.limit}
                      onChange={(event) =>
                        update((current) => {
                          current.home.rows[index].limit = Number(event.target.value) || 4;
                          return current;
                        })
                      }
                    />
                    <span>{row.id === 'channels' ? 'channels' : 'videos'}</span>
                  </label>

                  {row.id === 'channels' ? (
                    <label className="num-field">
                      <input
                        type="number"
                        min={4}
                        max={50}
                        value={row.videosPerChannel ?? 15}
                        onChange={(event) =>
                          update((current) => {
                            current.home.rows[index].videosPerChannel =
                              Number(event.target.value) || 4;
                            return current;
                          })
                        }
                      />
                      <span>videos per channel</span>
                    </label>
                  ) : null}
                </div>
              </div>
            </div>
          )}
        />
      </section>
  </>;
}


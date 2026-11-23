import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api, urls, type ProducerDto } from '../lib/api';
import { Dialog, EmptyState, Spinner } from '../components/Common';
import { IconPlus, IconTrash } from '../components/Icons';
import { useApp } from '../lib/app-context';
import { VideoBrowser } from '../components/VideoBrowser';

const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'];

function ProducerDialog({ producer, onSaved, onClose }: { producer?: ProducerDto; onSaved: () => void; onClose: () => void }) {
  const [name, setName] = useState(producer?.name ?? '');
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const save = async () => {
    setBusy(true); setError(null);
    try {
      const result = producer
        ? await api.put<{ producer: ProducerDto }>(`/api/producers/${producer.id}`, { name })
        : await api.post<{ producer: ProducerDto }>('/api/producers', { name });
      if (file) await api.putFile(`/api/producers/${result.producer.id}/image`, file);
      onSaved(); onClose();
    } catch (err: any) { setError(err?.message ?? 'Producer could not be saved'); }
    finally { setBusy(false); }
  };
  return <Dialog title={producer ? 'Edit producer' : 'Create producer'} onClose={onClose} width={480}>
    {error ? <div className="notice error">{error}</div> : null}
    <div className="field"><label htmlFor="producer-name">Name</label><input id="producer-name" className="input" value={name} maxLength={120} onChange={(e) => setName(e.target.value)} /></div>
    <div className="field"><label htmlFor="producer-image">Image</label><input id="producer-image" type="file" accept={IMAGE_TYPES.join(',')} onChange={(e) => {
      const next = e.target.files?.[0] ?? null; if (next && !IMAGE_TYPES.includes(next.type)) { setError('Use a JPEG, PNG or WebP image.'); return; } setFile(next);
    }} /><div className="hint">It is automatically resized to 512 px and stored as a compressed JPEG.</div></div>
    <div className="download-actions" style={{ justifyContent: 'flex-end', marginTop: 12 }}><button className="btn" onClick={onClose}>Cancel</button><button className="btn primary" disabled={busy || !name.trim()} onClick={() => void save()}>{busy ? 'Saving…' : 'Save'}</button></div>
  </Dialog>;
}

export function Producers() {
  const { user } = useApp();
  const [producers, setProducers] = useState<ProducerDto[] | null>(null);
  const [editing, setEditing] = useState<ProducerDto | null | undefined>(undefined);
  const load = () => api.get<{ items: ProducerDto[] }>('/api/producers').then((data) => setProducers(data.items));
  useEffect(() => { void load(); }, []);
  const remove = async (producer: ProducerDto) => { if (!window.confirm(`Delete ${producer.name}?`)) return; await api.del(`/api/producers/${producer.id}`); await load(); };
  if (!producers) return <Spinner center />;
  return <div className="page producers-page">
    <div className="section-head"><h1 className="page-title">Producers</h1>{user?.isAdmin ? <button className="btn primary" onClick={() => setEditing(null)}><IconPlus /> Add producer</button> : null}</div>
    {!producers.length ? <EmptyState title="No producers yet" message={user?.isAdmin ? 'Add a producer, then attach them from Edit metadata on a video.' : 'No producers have been added yet.'} /> : <div className="producer-grid">{producers.map((producer) => <article className="producer-card" key={producer.id}>
      <Link className="producer-card-link" to={`/producer/${producer.id}`}><img src={urls.producerImage(producer.id, producer.imageVersion)} alt="" onError={(event) => { event.currentTarget.style.opacity = '0'; }} /><div><h2>{producer.name}</h2><p>{producer.videoCount ?? 0} videos</p></div></Link>
      {user?.isAdmin ? <div className="producer-card-actions"><button className="btn" onClick={() => setEditing(producer)}>Edit</button><button className="icon-btn danger" title="Delete producer" onClick={() => void remove(producer)}><IconTrash /></button></div> : null}
    </article>)}</div>}
    {editing !== undefined ? <ProducerDialog producer={editing ?? undefined} onSaved={() => void load()} onClose={() => setEditing(undefined)} /> : null}
  </div>;
}

export function Producer() {
  const { id = '' } = useParams();
  const [producer, setProducer] = useState<ProducerDto | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let cancelled = false;
    api.get<{ producer: ProducerDto }>(`/api/producers/${id}`).then((data) => { if (!cancelled) setProducer(data.producer); }).catch((err) => {
      if (!cancelled) setError(err?.message ?? 'Producer not found');
    });
    return () => { cancelled = true; };
  }, [id]);
  if (error) return <EmptyState title="Producer unavailable" message={error} />;
  if (!producer) return <Spinner center />;
  return <div>
    <section className="producer-hero">
      <img src={urls.producerImage(producer.id, producer.imageVersion)} alt="" onError={(event) => { event.currentTarget.style.opacity = '0'; }} />
      <div><h1>{producer.name}</h1><p>{producer.videoCount ?? 0} videos</p></div>
    </section>
    <VideoBrowser producerId={producer.id} emptyTitle="No videos for this producer" emptyMessage="Assign this producer from Edit metadata on a video." />
  </div>;
}

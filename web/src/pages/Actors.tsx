import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api, urls, type ActorDto } from '../lib/api';
import { Dialog, EmptyState, Spinner } from '../components/Common';
import { IconPlus, IconTrash } from '../components/Icons';
import { useApp } from '../lib/app-context';
import { VideoBrowser } from '../components/VideoBrowser';
import { LibrarySwitch } from '../components/LibrarySwitch';

const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'];

function ActorDialog({ actor, onSaved, onClose }: { actor?: ActorDto; onSaved: () => void; onClose: () => void }) {
  const [name, setName] = useState(actor?.name ?? '');
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const save = async () => {
    setBusy(true); setError(null);
    try {
      const result = actor
        ? await api.put<{ actor: ActorDto }>(`/api/actors/${actor.id}`, { name })
        : await api.post<{ actor: ActorDto }>('/api/actors', { name });
      if (file) await api.putFile(`/api/actors/${result.actor.id}/image`, file);
      onSaved(); onClose();
    } catch (err: any) { setError(err?.message ?? 'Actor could not be saved'); }
    finally { setBusy(false); }
  };
  return <Dialog title={actor ? 'Edit actor' : 'Create actor'} onClose={onClose} width={480}>
    {error ? <div className="notice error">{error}</div> : null}
    <div className="field"><label htmlFor="actor-name">Name</label><input id="actor-name" className="input" value={name} maxLength={120} onChange={(e) => setName(e.target.value)} /></div>
    <div className="field"><label htmlFor="actor-image">Photo</label><input id="actor-image" type="file" accept={IMAGE_TYPES.join(',')} onChange={(e) => {
      const next = e.target.files?.[0] ?? null; if (next && !IMAGE_TYPES.includes(next.type)) { setError('Use a JPEG, PNG or WebP image.'); return; } setFile(next);
    }} /><div className="hint">It is automatically resized to 512 px and stored as a compressed JPEG.</div></div>
    <div className="download-actions" style={{ justifyContent: 'flex-end', marginTop: 12 }}><button className="btn" onClick={onClose}>Cancel</button><button className="btn primary" disabled={busy || !name.trim()} onClick={() => void save()}>{busy ? 'Saving…' : 'Save'}</button></div>
  </Dialog>;
}

export function Actors() {
  const { user } = useApp();
  const [actors, setActors] = useState<ActorDto[] | null>(null);
  const [editing, setEditing] = useState<ActorDto | null | undefined>(undefined);
  const load = () => api.get<{ items: ActorDto[] }>('/api/actors').then((data) => setActors(data.items));
  useEffect(() => { void load(); }, []);
  const remove = async (actor: ActorDto) => { if (!window.confirm(`Delete ${actor.name}?`)) return; await api.del(`/api/actors/${actor.id}`); await load(); };
  if (!actors) return <Spinner center />;
  return <div className="page actors-page">
    <LibrarySwitch current="actors" />
    <div className="section-head"><h1 className="page-title">Actors</h1>{user?.isAdmin ? <button className="btn primary" onClick={() => setEditing(null)}><IconPlus /> Add actor</button> : null}</div>
    {!actors.length ? <EmptyState title="No actors yet" message={user?.isAdmin ? 'Add an actor, then attach them from Edit metadata on a video.' : 'No actors have been added yet.'} /> : <div className="actor-grid">{actors.map((actor) => <article className="actor-card" key={actor.id}>
      <Link className="actor-card-link" to={`/actor/${actor.id}`}><img src={urls.actorImage(actor.id, actor.imageVersion)} alt="" onError={(event) => { event.currentTarget.style.opacity = '0'; }} /><div><h2>{actor.name}</h2><p>{actor.videoCount ?? 0} videos</p></div></Link>
      {user?.isAdmin ? <div className="actor-card-actions"><button className="btn" onClick={() => setEditing(actor)}>Edit</button><button className="icon-btn danger" title="Delete actor" onClick={() => void remove(actor)}><IconTrash /></button></div> : null}
    </article>)}</div>}
    {editing !== undefined ? <ActorDialog actor={editing ?? undefined} onSaved={() => void load()} onClose={() => setEditing(undefined)} /> : null}
  </div>;
}

/** One actor and every video in which they were assigned. */
export function Actor() {
  const { id = '' } = useParams();
  const [actor, setActor] = useState<ActorDto | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let cancelled = false;
    api.get<{ actor: ActorDto }>(`/api/actors/${id}`).then((data) => { if (!cancelled) setActor(data.actor); }).catch((err) => {
      if (!cancelled) setError(err?.message ?? 'Actor not found');
    });
    return () => { cancelled = true; };
  }, [id]);
  if (error) return <EmptyState title="Actor unavailable" message={error} />;
  if (!actor) return <Spinner center />;
  return <div>
    <LibrarySwitch current="actors" />
    <section className="actor-hero">
      <img src={urls.actorImage(actor.id, actor.imageVersion)} alt="" onError={(event) => { event.currentTarget.style.opacity = '0'; }} />
      <div><h1>{actor.name}</h1><p>{actor.videoCount ?? 0} videos</p></div>
    </section>
    <VideoBrowser actorId={actor.id} emptyTitle="No videos for this actor" emptyMessage="Assign this actor from Edit metadata on a video." />
  </div>;
}

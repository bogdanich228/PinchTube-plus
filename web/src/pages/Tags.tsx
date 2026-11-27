import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api, type TagDto } from '../lib/api';
import { EmptyState, Spinner } from '../components/Common';
import { IconClose, IconPlus } from '../components/Icons';
import { useApp } from '../lib/app-context';
import { VideoBrowser } from '../components/VideoBrowser';

export function Tags() {
  const { user } = useApp();
  const [tags, setTags] = useState<TagDto[] | null>(null);
  const [name, setName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const load = () => api.get<{ items: TagDto[] }>('/api/tags').then((data) => setTags(data.items));
  useEffect(() => { void load(); }, []);
  const add = async () => { try { setError(null); await api.post('/api/tags', { name }); setName(''); await load(); } catch (err: any) { setError(err?.message ?? 'Tag could not be created'); } };
  const remove = async (tag: TagDto) => { if (!window.confirm(`Delete #${tag.name}?`)) return; await api.del(`/api/tags/${tag.id}`); await load(); };
  if (!tags) return <Spinner center />;
  return <div className="page tags-page"><h1 className="page-title">Tags</h1>
    <div className="tag-create">{user?.isAdmin ? <><input className="input" value={name} placeholder="Tag name" maxLength={80} onChange={(event) => setName(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter') void add(); }} /><button className="btn primary" disabled={!name.trim()} onClick={() => void add()}><IconPlus /> Add tag</button></> : null}<Link className="btn" to="/tags/untagged">Без тегов</Link></div>
    {error ? <div className="notice error">{error}</div> : null}
    {!tags.length ? <EmptyState title="No tags yet" message={user?.isAdmin ? 'Create tags here, then assign them in Edit metadata.' : 'No tags have been created yet.'} /> : <div className="tag-manager">{tags.map((tag) => <div className="tag-manager-row" key={tag.id}><Link className="tag-chip" to={`/tag/${tag.id}`}>#{tag.name}</Link>{user?.isAdmin ? <button className="icon-btn danger" title="Delete tag" onClick={() => void remove(tag)}><IconClose /></button> : null}</div>)}</div>}
  </div>;
}

export function Tag() {
  const { id = '' } = useParams();
  const [tag, setTag] = useState<TagDto | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let cancelled = false;
    api.get<{ tag: TagDto }>(`/api/tags/${id}`).then((data) => { if (!cancelled) setTag(data.tag); }).catch((err) => { if (!cancelled) setError(err?.message ?? 'Tag not found'); });
    return () => { cancelled = true; };
  }, [id]);
  if (error) return <EmptyState title="Tag unavailable" message={error} />;
  if (!tag) return <Spinner center />;
  return <div><section className="tag-hero"><h1>#{tag.name}</h1><p>{tag.videoCount ?? 0} videos</p></section><VideoBrowser tagId={tag.id} emptyTitle="No videos for this tag" emptyMessage="Assign this tag from Edit metadata on a video." /></div>;
}

export function UntaggedVideos() {
  return <div><section className="tag-hero"><h1>Без тегов</h1><p>Videos without any tags</p></section><VideoBrowser untagged emptyTitle="No untagged videos" emptyMessage="Every video in the library has at least one tag." /></div>;
}

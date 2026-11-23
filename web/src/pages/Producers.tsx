import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, type ProducerDto } from '../lib/api';
import { EmptyState, Spinner } from '../components/Common';
import { IconPlus } from '../components/Icons';
import { useApp } from '../lib/app-context';

export function Producers() {
  const { user } = useApp();
  const [items, setItems] = useState<ProducerDto[] | null>(null);
  const [name, setName] = useState('');
  const load = () => api.get<{ items: ProducerDto[] }>('/api/producers').then((data) => setItems(data.items));
  useEffect(() => { void load(); }, []);
  if (!items) return <Spinner center />;
  const add = async () => { if (!name.trim()) return; await api.post('/api/producers', { name }); setName(''); await load(); };
  return <div className="page"><h1 className="page-title">Producers</h1>
    {user?.isAdmin ? <div className="tag-create"><input className="input" value={name} placeholder="Producer name" onChange={(event) => setName(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter') void add(); }} /><button className="btn primary" onClick={() => void add()}><IconPlus /> Add producer</button></div> : null}
    {!items.length ? <EmptyState title="No producers yet" message="Add a producer, then attach it from Edit metadata on a video." /> : <div className="tag-manager">{items.map((producer) => <div className="tag-manager-row" key={producer.id}><Link className="tag-chip" to={`/videos?producer=${producer.id}`}>{producer.name}</Link><span className="muted">{producer.videoCount ?? 0} videos</span></div>)}</div>}
  </div>;
}

import { randomUUID } from 'node:crypto';
import { posterStateForVideo } from '../../media/poster.js';
import { posterCandidates, thumbnailSource } from './video.repository.js';

interface Generation {
  id: string;
  channelId: string | null;
  state: 'running' | 'cancelling' | 'cancelled' | 'complete';
  processed: number;
  remaining: number;
  failed: number;
}

let current: Generation | null = null;
export const previewGeneration = () => current;

export function cancelPreviewGeneration(id: string): void {
  if (current?.id === id && current.state === 'running') current.state = 'cancelling';
}

async function generate(job: Generation, candidates: { id: string }[]): Promise<void> {
  for (const { id } of candidates) {
    if (job.state !== 'running') break;
    try {
      const row = thumbnailSource(id);
      if (row && !row.thumb && (!job.channelId || row.channel_id === job.channelId)) {
        const poster = await posterStateForVideo(id, row.path, row.duration, row.mtime, true);
        if (poster.state === 'failed') job.failed++;
      }
    } catch {
      job.failed++;
    }
    job.processed++;
    job.remaining--;
  }
  job.state = job.state === 'cancelling' ? 'cancelled' : 'complete';
}

export function startPreviewGeneration(channelId: string | null): Generation | null {
  if (current?.state === 'running' || current?.state === 'cancelling') return null;
  const candidates = posterCandidates(channelId);
  const job: Generation = {
    id: randomUUID(), channelId, state: 'running', processed: 0, remaining: candidates.length, failed: 0,
  };
  current = job;
  setImmediate(() => void generate(job, candidates));
  return job;
}

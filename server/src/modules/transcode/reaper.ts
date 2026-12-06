import { reapIdleJobs } from './job-manager.js';

let reaper: NodeJS.Timeout | null = null;

export function startReaper(): void {
  if (reaper) return;
  reaper = setInterval(() => {
    reapIdleJobs();
  }, 15_000);
  reaper.unref?.();
}

export function stopReaper(): void {
  if (reaper) clearInterval(reaper);
  reaper = null;
}

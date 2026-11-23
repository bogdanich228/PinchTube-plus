import { VideoBrowser } from '../components/VideoBrowser';

/** Videos this user has started, newest activity first. */
export function History() {
  return <div>
    <h1 className="page-title">Watch history</h1>
    <VideoBrowser history emptyTitle="No watch history" emptyMessage="Videos you start watching will appear here." />
  </div>;
}

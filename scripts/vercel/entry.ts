// The Vercel function: the Express app of server/index.ts, behind one route (/api/* -> this function).
import type { IncomingMessage, ServerResponse } from 'node:http';
import app from '../../server/index';

export default function handler(req: IncomingMessage, res: ServerResponse) {
  // The route sends /api/<path> here as /api?__p=<path>; the app is given its own address back.
  const url = new URL(req.url ?? '/', 'http://localhost');
  const rest = url.searchParams.get('__p');
  if (url.pathname === '/api' && rest !== null) {
    url.searchParams.delete('__p');
    req.url = `/api/${rest}${url.search}`;
  }
  return (app as unknown as (a: IncomingMessage, b: ServerResponse) => void)(req, res);
}

// מזרים קובץ שמגיע מהחבר ישר להורדות של הדפדפן, בלי להחזיק אותו בזיכרון.
const jobs = new Map();
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
self.addEventListener('message', e => {
  const d = e.data;
  if (d.t === 'ping') return;
  if (d.t !== 'job') return;
  const port = e.ports[0];
  let ctrl, next = null;
  const stream = new ReadableStream({
    start(c) { ctrl = c; },
    pull() { return new Promise(r => { next = r; port.postMessage('pull'); }); },
    cancel() { port.postMessage('cancel'); }
  }, { highWaterMark: 0 });
  port.onmessage = m => {
    const r = next; next = null;
    try {
      if (m.data === 'end') ctrl.close();
      else if (m.data === 'abort') ctrl.error(new Error('aborted'));
      else ctrl.enqueue(new Uint8Array(m.data));
    } catch (_) {}
    if (r) r();
  };
  jobs.set(d.id, { stream, port, name: d.name, size: d.size });
  port.postMessage('ready');
});
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (u.origin !== location.origin || !u.pathname.startsWith('/__dl/')) return;
  const id = u.pathname.split('/')[2], job = jobs.get(id);
  if (!job) return e.respondWith(new Response('', { status: 404 }));
  jobs.delete(id);
  job.port.postMessage('hit');
  const name = encodeURIComponent(job.name).replace(/['()*]/g, c => '%' + c.charCodeAt(0).toString(16));
  e.respondWith(new Response(job.stream, { headers: {
    'Content-Type': 'application/octet-stream',
    'Content-Length': String(job.size),
    'Content-Disposition': "attachment; filename*=UTF-8''" + name,
    'X-Content-Type-Options': 'nosniff'
  } }));
});

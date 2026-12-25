// Keeps the app's own files on the phone, so PhoneDrop opens instantly, and
// still opens away from home, when the hub is only reachable over Tailscale.
// Served from the cache first and refreshed in the background. Clips, files
// and the hub's address list always go over the network.
const CACHE = 'phonedrop-v3';
const SHELL = ['/', '/app.js', '/style.css', '/shared/crypto.js', '/shared/connect.js', '/manifest.webmanifest', '/icon.svg', '/icon-512.png'];

// Shown when the hub can't be reached and there's no saved copy of the app
// (iOS clears it now and then). Everything is inline: nothing else can load.
function unreachablePage() {
  const { protocol, hostname, port, origin } = self.location;
  // The setup page is on the hub's plain-HTTP port, one below the HTTPS one.
  const setup = protocol === 'https:' ? `http://${hostname}:${Number(port || 443) - 1}/` : `${origin}/setup.html`;
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><title>PhoneDrop</title>
<style>body{margin:0;padding:18vh 24px 24px;background:#000;color:#eee;font:16px/1.5 -apple-system,system-ui,sans-serif;text-align:center}
main{max-width:420px;margin:auto}h1{font-size:22px}ul{text-align:left;color:#b4b4bc;padding-left:20px}li{margin:8px 0}
a{display:block;margin:12px 0;padding:13px;border-radius:12px;background:#24262c;color:#eee;text-decoration:none;font-weight:600}
a.primary{background:#1a66d9;color:#fff}</style></head><body><main>
<h1>Can't reach your computer</h1>
<ul><li>Is PhoneDrop running on your hub computer, and is it awake?</li>
<li>Is this device on the same Wi-Fi, or connected to Tailscale?</li>
<li>Is <b>PhoneDrop Local CA</b> switched on in Settings → General → About → Certificate Trust Settings?</li></ul>
<a class="primary" href="/">Try again</a>
<a href="${setup}">Set up the certificate again</a>
</main></body></html>`;
  return new Response(html, { status: 503, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' } });
}

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== self.location.origin || !SHELL.includes(url.pathname)) return;
  e.respondWith(caches.open(CACHE).then(async (cache) => {
    const cached = await cache.match(e.request, { ignoreSearch: true });
    const fresh = fetch(e.request)
      .then((res) => {
        if (res.ok) cache.put(e.request, res.clone());
        return res;
      })
      // respondWith() must always get a response, or Safari shows its own cryptic error.
      .catch(() => cached || (e.request.mode === 'navigate' ? unreachablePage() : Response.error()));
    return cached || fresh;
  }));
});

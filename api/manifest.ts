// GET /api/manifest?j=<couple code>
// Same manifest as /manifest.webmanifest, except the installed app opens on a join link.
// A home-screen web app on iOS starts with empty storage, so without this the freshly
// installed app would not know which card it belongs to.
import { buildManifest, normalizeCode } from './_lib/manifest.js';

export default {
  fetch(request: Request): Response {
    const code = normalizeCode(new URL(request.url).searchParams.get('j'));
    const manifest = buildManifest(code ? `/?j=${code}` : '/');
    return new Response(JSON.stringify(manifest), {
      headers: {
        'Content-Type': 'application/manifest+json; charset=utf-8',
        'Cache-Control': 'private, no-store',
      },
    });
  },
};

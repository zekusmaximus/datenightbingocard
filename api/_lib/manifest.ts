// The web app manifest, shared by the build (vite.config.ts) and by /api/manifest,
// which serves the same manifest with a start_url that carries a join code.
export const APP_NAME = 'Date Bingo';

export function buildManifest(startUrl = '/') {
  return {
    name: APP_NAME,
    short_name: APP_NAME,
    description: 'A year of dates for two, played as a bingo card.',
    id: '/',
    start_url: startUrl,
    scope: '/',
    display: 'standalone' as const,
    orientation: 'portrait' as const,
    lang: 'en',
    theme_color: '#14102A',
    background_color: '#14102A',
    icons: [
      { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' },
      { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png' },
      { src: '/icons/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' as const },
    ],
  };
}

/** Couple codes look like "u7c3-j849-jedy-m2dd". Returns the canonical form or null. */
export function normalizeCode(input: string | null | undefined): string | null {
  if (!input) return null;
  const raw = input.toLowerCase().replace(/[^a-z0-9]/g, '');
  if (raw.length !== 16) return null;
  return raw.match(/.{4}/g)!.join('-');
}

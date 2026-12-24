// Loaded into the generated service worker (see workbox.importScripts in vite.config.ts).
//
// A phone that still has an older build open cannot pick up a new version on its own:
// the 2026 app only registered the worker and never listened for updates, so it would
// keep showing last year's screens until the app was closed and opened again.
//
// When a new worker takes over, it asks each open page whether it handles updates
// itself. Current builds answer and reload on their own; pages that stay silent are
// reloaded from here so they come back on the new build.
const CHECK = 'DATE_BINGO_UPDATE_CHECK';

function pageHandlesUpdates(page) {
  return new Promise((resolve) => {
    const channel = new MessageChannel();
    const timer = setTimeout(() => resolve(false), 1500);
    channel.port1.onmessage = () => {
      clearTimeout(timer);
      resolve(true);
    };
    try {
      page.postMessage({ type: CHECK }, [channel.port2]);
    } catch (error) {
      clearTimeout(timer);
      resolve(false);
    }
  });
}

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      // The pages that were running on the worker before this one. The page of a first visit
      // is not among them: it came fresh from the network, and must not be loaded again in
      // the middle of the opening because it was too busy to answer.
      const pages = await self.clients.matchAll({ type: 'window' });
      await self.clients.claim();
      const silent = [];
      await Promise.all(
        pages.map(async (page) => {
          if (!(await pageHandlesUpdates(page))) silent.push(page);
        }),
      );
      // Start the reloads without waiting for them. A reload is a request this worker
      // has to answer, and it cannot answer anything until activation has finished, so
      // waiting here would hold both up for good.
      for (const page of silent) {
        const url = new URL(page.url);
        // Safari takes a move to the address a page already has as a jump within that page
        // when the address has a # in it, and loads nothing. An invitation always has one
        // (#j=...), so it would leave the phone on last year's card. One word more in the
        // query makes it a different address. src/lib/links.ts takes the word out again.
        if (url.href.includes('#')) url.searchParams.set('updated', '1');
        page.navigate(url.href).catch(() => {
          // The page will get the new build the next time it is opened.
        });
      }
    })(),
  );
});

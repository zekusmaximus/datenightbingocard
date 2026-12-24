// Keeping two phones in step.
//
// The server's rows are the truth. A change on the other phone rings a doorbell (a
// Supabase Realtime message) and this phone fetches the cards again; the message
// itself is never trusted for data. If the doorbell is not working (bad signal, a
// blocked websocket), the app still catches up: it refetches whenever it comes back
// to the foreground or back online, and every 25 seconds while it is on screen. While
// an answer is missing, every ten.
import type { RealtimeChannel } from '@supabase/supabase-js';
import { supabase } from '@/integrations/supabase/client';
import { useCard } from '@/stores/card';

const POLL_WHEN_QUIET_MS = 25_000;
const POLL_WHEN_LIVE_MS = 120_000;
const POLL_WHEN_OFFLINE_MS = 10_000;
const DOORBELL_DEBOUNCE_MS = 250;

let channel: RealtimeChannel | null = null;
let channelKey = '';
let live = false;
let pollTimer: ReturnType<typeof setTimeout> | null = null;
let bellTimer: ReturnType<typeof setTimeout> | null = null;
let started = false;
let unsubscribeStore: (() => void) | null = null;
/** The last look brought nothing, though the line is up: a server that was busy for a moment. */
let missed = false;

function refresh(): void {
  if (document.visibilityState !== 'visible') return;
  const { refresh: fetchCards, syncedAt: before } = useCard.getState();
  void fetchCards({ quiet: true })
    .catch(() => undefined)
    .then(() => {
      const { phase, syncedAt } = useCard.getState();
      const again = missed;
      missed = phase === 'ready' && syncedAt === before;
      if (missed && !again) schedulePoll();
    });
}

function ring(): void {
  if (bellTimer) clearTimeout(bellTimer);
  bellTimer = setTimeout(() => {
    bellTimer = null;
    refresh();
  }, DOORBELL_DEBOUNCE_MS);
}

/**
 * How long until the next look. A doorbell that works says nothing about an answer that
 * got lost: on New Year's Eve the card may have been given, with last year's still on
 * screen, and nobody will ring again.
 */
function pause(): number {
  if (useCard.getState().offline || missed) return POLL_WHEN_OFFLINE_MS;
  return live ? POLL_WHEN_LIVE_MS : POLL_WHEN_QUIET_MS;
}

function schedulePoll(): void {
  if (pollTimer) clearTimeout(pollTimer);
  pollTimer = setTimeout(() => {
    refresh();
    schedulePoll();
  }, pause());
}

function closeChannel(): void {
  if (channel) {
    void supabase.removeChannel(channel);
    channel = null;
  }
  channelKey = '';
  live = false;
}

function openChannel(boardIds: string[]): void {
  const key = [...boardIds].sort().join(',');
  if (key === channelKey) return;
  closeChannel();
  if (boardIds.length === 0) return;
  channelKey = key;

  const filter = `board_id=in.(${boardIds.join(',')})`;
  const next = supabase
    .channel(`cards:${boardIds[0]}`)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'squares', filter }, ring)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'photos' }, ring)
    // No filter: row-level security already limits this to cards the phone is on, and
    // it is how a card that has just been handed over announces itself.
    .on('postgres_changes', { event: '*', schema: 'public', table: 'boards' }, ring)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'prizes' }, ring)
    // The socket joins before the database side of the subscription is ready; anything
    // changed in that gap would be missed, so fetch once more when it confirms.
    .on('system', {}, (message: { extension?: string; status?: string }) => {
      if (message.extension === 'postgres_changes' && message.status === 'ok') ring();
    });

  next.subscribe((status) => {
    if (channel !== next) return;
    const wasLive = live;
    live = status === 'SUBSCRIBED';
    // Anything that happened while the line was down is picked up now.
    if (live && !wasLive) ring();
    // Only when it came up or went down: a line that keeps failing is tried again every
    // few seconds, and each of those would push the next catch-up further away.
    if (live !== wasLive) schedulePoll();
  });
  channel = next;
  schedulePoll();
}

function onVisibility(): void {
  if (document.visibilityState === 'visible') {
    refresh();
    schedulePoll();
  }
}

/** The phone has its connection back: what waits to be sent goes now, not when its pause is over. */
function onOnline(): void {
  refresh();
  void useCard.getState().flushOutbox();
}

/** Call once after the app has loaded. Safe to call again. */
export function startLiveUpdates(): void {
  if (started || typeof document === 'undefined') return;
  started = true;

  const sync = () => {
    const state = useCard.getState();
    if (state.phase === 'ready') openChannel(state.boards.map((b) => b.id));
    else closeChannel();
  };
  sync();
  let lastKey = '';
  let wasOffline = useCard.getState().offline;
  unsubscribeStore = useCard.subscribe((state) => {
    if (state.offline !== wasOffline) {
      wasOffline = state.offline;
      schedulePoll();
    }
    const key = state.phase + ':' + state.boards.map((b) => b.id).join(',');
    if (key !== lastKey) {
      lastKey = key;
      sync();
    }
  });

  document.addEventListener('visibilitychange', onVisibility);
  window.addEventListener('online', onOnline);
  window.addEventListener('pageshow', onVisibility);
  schedulePoll();
}

export function stopLiveUpdates(): void {
  if (!started) return;
  started = false;
  unsubscribeStore?.();
  unsubscribeStore = null;
  document.removeEventListener('visibilitychange', onVisibility);
  window.removeEventListener('online', onOnline);
  window.removeEventListener('pageshow', onVisibility);
  if (pollTimer) clearTimeout(pollTimer);
  if (bellTimer) clearTimeout(bellTimer);
  pollTimer = null;
  bellTimer = null;
  missed = false;
  closeChannel();
}

/** Whether the doorbell is connected (for a small status line in settings). */
export function isLive(): boolean {
  return live;
}

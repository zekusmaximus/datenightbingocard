// GET /api/keepalive, called once a day by the cron entry in vercel.json.
// Supabase pauses a free-plan project after about a week without database activity,
// which takes the whole app down until someone restores it by hand. One small write a
// day keeps the card reachable through quiet stretches.
const BEATS = 5;

export default {
  async fetch(): Promise<Response> {
    const url = process.env.VITE_SUPABASE_URL;
    const key = process.env.VITE_SUPABASE_PUBLISHABLE_KEY;
    if (!url || !key) {
      return Response.json(
        { ok: false, error: 'VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY are not set for this deployment.' },
        { status: 500 },
      );
    }
    try {
      // A handful of small writes, a few seconds apart, so the day registers as activity.
      let beatAt: unknown = null;
      for (let i = 0; i < BEATS; i++) {
        const res = await fetch(`${url.replace(/\/$/, '')}/rest/v1/rpc/heartbeat`, {
          method: 'POST',
          headers: { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
          body: '{}',
        });
        const text = await res.text();
        if (!res.ok) {
          return Response.json({ ok: false, status: res.status, error: text.slice(0, 300) }, { status: 502 });
        }
        beatAt = JSON.parse(text);
        if (i < BEATS - 1) await new Promise((resolve) => setTimeout(resolve, 1500));
      }
      return Response.json({ ok: true, beats: BEATS, beat_at: beatAt }, { headers: { 'Cache-Control': 'no-store' } });
    } catch (error) {
      return Response.json({ ok: false, error: error instanceof Error ? error.message : String(error) }, { status: 502 });
    }
  },
};

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@supabase/supabase-js', () => ({ createClient: () => ({}) }));
vi.stubGlobal('localStorage', {});

const READ = 'http://card.test/rest/v1/squares?select=*';
const lost = () => Promise.reject(new TypeError('Failed to fetch'));
const answer = (text: string, init?: ResponseInit) => Promise.resolve(new Response(text, init));
/** An answer that begins like any other, and then breaks off, or stops without ending. */
const half = (how: 'breaks' | 'stops') =>
  Promise.resolve(
    new Response(
      new ReadableStream({
        start(body) {
          body.enqueue(new TextEncoder().encode('[{"id":'));
          if (how === 'breaks') setTimeout(() => body.error(new TypeError('network error')), 50);
        },
      }),
    ),
  );

const line = vi.fn<typeof fetch>();
let fetchWithLimit: typeof import('./client').fetchWithLimit;

beforeEach(async () => {
  vi.useFakeTimers();
  vi.stubGlobal('navigator', { onLine: true });
  vi.stubGlobal('fetch', line);
  line.mockReset();
  ({ fetchWithLimit } = await import('./client'));
});
afterEach(() => vi.useRealTimers());

/** What came of it in the end: the text of the answer, or what went wrong. */
async function outcome(asked: Promise<Response>): Promise<string> {
  const told = asked.then(
    (response) => response.text(),
    (error: Error) => `${error.name}: ${error.message}`,
  );
  await vi.advanceTimersByTimeAsync(200_000);
  return told;
}

describe('asking the server', () => {
  it('asks again when a request or its answer is lost on the way', async () => {
    line.mockImplementationOnce(lost).mockImplementationOnce(() => half('breaks')).mockImplementationOnce(() => answer('[]'));
    expect(await outcome(fetchWithLimit(READ))).toBe('[]');
    expect(line).toHaveBeenCalledTimes(3);
  });

  it('gives up after the third time', async () => {
    line.mockImplementation(lost);
    expect(await outcome(fetchWithLimit(READ))).toBe('TypeError: Failed to fetch');
    expect(line).toHaveBeenCalledTimes(3);
  });

  it('never sends a save twice by itself: by then there may be a newer one', async () => {
    line.mockImplementation(lost);
    await outcome(fetchWithLimit(READ, { method: 'PATCH', body: '{}' }));
    await outcome(fetchWithLimit('http://card.test/rest/v1/rpc/set_my_persona', { method: 'POST', body: '{}' }));
    expect(line).toHaveBeenCalledTimes(2);
    // Joining a card comes to the same thing however often it arrives.
    await outcome(fetchWithLimit('http://card.test/rest/v1/rpc/join_board_by_code', { method: 'POST', body: '{}' }));
    expect(line).toHaveBeenCalledTimes(5);
  });

  it('does not wait for ever for the rest of an answer', async () => {
    line.mockImplementation((_input, init) =>
      half('stops').then((response) => {
        init?.signal?.addEventListener('abort', () => void response.body?.cancel().catch(() => undefined));
        const body = new Promise<ArrayBuffer>((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => reject(init.signal?.reason));
        });
        return Object.assign(response, { arrayBuffer: () => body });
      }),
    );
    expect(await outcome(fetchWithLimit(READ))).toBe('TimeoutError: The server took too long to answer.');
    expect(line).toHaveBeenCalledOnce();
  });

  it('does not ask again without a connection', async () => {
    vi.stubGlobal('navigator', { onLine: false });
    line.mockImplementation(lost);
    await outcome(fetchWithLimit(READ));
    expect(line).toHaveBeenCalledOnce();
  });

  it('hands an answer on as it came, also one without anything in it', async () => {
    line.mockImplementationOnce(() => answer('{"message":"no"}', { status: 409, headers: { 'x-from': 'card' } }));
    const refused = await fetchWithLimit(READ);
    expect([refused.status, refused.headers.get('x-from'), await refused.text()]).toEqual([409, 'card', '{"message":"no"}']);
    line.mockImplementationOnce(() => Promise.resolve(new Response(null, { status: 204 })));
    expect((await fetchWithLimit(READ, { method: 'DELETE' })).status).toBe(204);
  });

  it('takes a server in trouble for one that cannot be reached when the sign-in is renewed', async () => {
    const renewal = 'http://card.test/auth/v1/token?grant_type=refresh_token';
    line.mockImplementation(() => answer('busy', { status: 500 }));
    expect((await fetchWithLimit(renewal, { method: 'POST' })).status).toBe(503);
    line.mockImplementation(() => answer('{}', { status: 400 }));
    expect((await fetchWithLimit(renewal, { method: 'POST' })).status).toBe(400);
  });
});

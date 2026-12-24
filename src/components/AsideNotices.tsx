// Says what became of words that could not go where they were written (src/lib/aside.ts),
// and asks what to do with them. A question stays until it is answered. One that is pushed
// off the screen, or a notice that leaves by itself, decides nothing: the words are still
// on this phone, and it comes back when the app is next opened. What there is only to tell,
// like the square an idea had to move to, is said here once.
import { useEffect, useRef } from 'react';
import { useLocation } from 'react-router-dom';
import { copyText } from '@/components/give/share';
import { asideNotice, type Aside } from '@/lib/aside';
import { isSealedFor } from '@/lib/cards';
import { notify } from '@/lib/notify';
import { wordsOf } from '@/lib/outbox';
import { personaNow, useCard } from '@/stores/card';
import { otherPersona, personaName } from '@/types';

const PASSING_SECONDS = 12;

const noticeId = (aside: Pick<Aside, 'id'>) => `aside:${aside.id}`;

async function copyAndLetGo(aside: Aside): Promise<void> {
  if (await copyText(wordsOf(aside.patch))) {
    useCard.getState().answerAside(aside.id, false);
    notify.done('Copied.');
  } else {
    notify.error("Couldn't copy it. Try again.");
  }
}

export function AsideNotices() {
  const asides = useCard((s) => s.asides);
  const news = useCard((s) => s.news);
  const boards = useCard((s) => s.boards);
  const squares = useCard((s) => s.squares);
  const members = useCard((s) => s.members);
  const userId = useCard((s) => s.userId);
  const guest = useCard((s) => s.guest);
  const { pathname } = useLocation();
  /** What each notice on screen says, by its id: one that says the same is not put up again. */
  const shown = useRef(new Map<string, string>());

  // Nothing talks over the opening. And while the other person holds this phone, what its
  // owner wrote is not theirs to read.
  const quiet = pathname === '/opening' || guest !== null;

  useEffect(() => {
    if (quiet || news.length === 0) return;
    for (const { text, bad } of useCard.getState().takeNews()) {
      if (bad) notify.error(text);
      else notify.info(text);
    }
  }, [news, quiet]);

  useEffect(() => {
    const standing = new Set<string>();
    for (const aside of quiet ? [] : asides) {
      const board = boards.find((b) => b.id === aside.boardId);
      const square = squares.find((s) => s.id === aside.squareId);
      if (!board || !square) continue;
      const me = personaNow({ members, userId, guest: null }, board.id);
      const { message, description, act, end, passing } = asideNotice(aside, {
        otherName: me ? personaName(board, otherPersona(me)) : '',
        year: board.year,
        sealed: isSealedFor(square, me),
      });
      const id = noticeId(aside);
      const says = [message, description, act, end].join('\n');
      standing.add(id);
      if (shown.current.get(id) === says) continue;
      shown.current.set(id, says);
      notify.ask(id, message, {
        description,
        act,
        onAct: () => {
          if (aside.kind !== 'refused') return useCard.getState().answerAside(aside.id, true);
          void copyAndLetGo(aside);
          return 'stay';
        },
        end,
        onEnd: () => useCard.getState().answerAside(aside.id, false),
        seconds: passing ? PASSING_SECONDS : undefined,
      });
    }
    for (const id of [...shown.current.keys()]) {
      if (standing.has(id)) continue;
      shown.current.delete(id);
      notify.settle(id);
    }
  }, [asides, boards, squares, members, userId, quiet]);

  return null;
}

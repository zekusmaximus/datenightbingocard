// One date that happened, as a stub in the book: a strip across the top with its call
// number and its day, torn along a perforation from the keepsake underneath.
//
// With a photo, the photo leads. Without one, the title is the picture: set large over
// the mark the date left on the card (a blot of dauber ink, or last year's heart).
import { Link } from 'react-router-dom';
import { Blot } from '@/components/ink/Blot';
import { Heart } from '@/components/kept/Heart';
import { Dabs } from '@/components/square/Dabs';
import { photoAlt } from '@/components/square/PhotoPicks';
import { callNumber } from '@/lib/callNumbers';
import type { Skin } from '@/lib/skin';
import { cn } from '@/lib/utils';
import { KeeperPrint } from './KeeperPrint';
import type { Keeper } from './keepers';

interface KeeperStubProps {
  boardId: string;
  skin: Skin;
  keeper: Keeper;
  /** The square's own sheet. */
  to: string;
}

const RATING_LABEL = 'How was it?';

/** Last year's rating: small hearts in last year's red. */
function Hearts({ value }: { value: number }) {
  return (
    <span role="img" aria-label={`${RATING_LABEL} ${value} of 5`} className="inline-flex gap-[5px] align-middle">
      {[1, 2, 3, 4, 5].map((step) => (
        <Heart key={step} className={cn('h-[15px] w-[16.5px] flex-none', step <= value ? 'text-hall' : 'text-news-3')} />
      ))}
    </span>
  );
}

export function KeeperStub({ boardId, skin, keeper, to }: KeeperStubProps) {
  const hall = skin === 'hall';
  const number = hall && !keeper.isFree ? callNumber(boardId, keeper.position).label : '';
  const [first, ...others] = keeper.photos;
  const alt = photoAlt(keeper.title);

  const link = (
    <Link
      to={to}
      // The title is the link's name; its tap area and focus ring are the whole stub.
      className="outline-none after:absolute after:inset-0 after:content-[''] focus-visible:after:outline focus-visible:after:outline-[3px] focus-visible:after:outline-offset-2 focus-visible:after:outline-ink"
    >
      {keeper.title}
    </Link>
  );

  return (
    <article
      className={cn(
        'relative transition-transform duration-press ease-press has-[a:active]:scale-[0.985]',
        hall ? 'border-2 border-hall' : 'overflow-hidden rounded-xl border border-news-3 bg-[var(--kept-cell)]',
      )}
    >
      {(number !== '' || keeper.when !== '') && (
        <p
          className={cn(
            'flex items-baseline justify-between gap-3 border-dashed px-3 py-2 text-hall',
            hall ? 'border-b-2 border-hall' : 'border-b border-news-3',
          )}
        >
          {number !== '' && <span className="t-label flex-none">{number}</span>}
          <span className={cn('t-small-label', number !== '' && 'text-right')}>{keeper.when}</span>
        </p>
      )}

      <div className="px-3 pb-4 pt-4">
        {first ? (
          <>
            <div className="flex items-start">
              <KeeperPrint photo={first} alt={alt} large className="min-w-0 flex-1" />
              {others.length > 0 && (
                <div className="relative z-10 -ml-2 mt-3 flex w-[27%] flex-none flex-col gap-2">
                  {others.map((photo) => (
                    <KeeperPrint key={photo.id} photo={photo} alt={alt} />
                  ))}
                </div>
              )}
            </div>
            <h3 className="t-title mt-4 [overflow-wrap:anywhere]">{link}</h3>
          </>
        ) : (
          <div className="relative isolate pb-1 pt-2">
            {/* As tall as the title and no taller, so the ink never runs under the rating's own dabs. */}
            <span aria-hidden="true" className="pointer-events-none absolute -bottom-1 -right-1 -top-3 -z-10 block aspect-square max-h-[9rem]">
              {hall ? <Blot seed={keeper.id} multiply={false} /> : <Heart className="h-full w-full text-heart opacity-25" />}
            </span>
            <h3
              className="t-title [overflow-wrap:anywhere]"
              // Inline, so it also holds inside last year's skin, which sets its own title size.
              style={{ fontSize: 'clamp(2.5rem, 13.5vw, 3.25rem)', lineHeight: hall ? 0.94 : 1 }}
            >
              {link}
            </h3>
          </div>
        )}

        {keeper.aside !== '' && <p className="t-teaser mt-2 text-ink-soft">{keeper.aside}</p>}

        {keeper.rating !== null && (
          <p className="mt-3">{hall ? <Dabs value={keeper.rating} size={18} label={RATING_LABEL} /> : <Hearts value={keeper.rating} />}</p>
        )}

        {keeper.lines.map((line) => (
          <figure key={line.who} className="mt-4 border-l-[3px] border-heart pl-3">
            <blockquote className="t-body italic [overflow-wrap:anywhere]">
              {'\u201C'}
              {line.text}
              {'\u201D'}
            </blockquote>
            <figcaption className="t-small-label mt-1 text-ink-soft">{line.name}</figcaption>
          </figure>
        ))}

        {keeper.notes !== '' && <p className="t-body mt-4 whitespace-pre-line [overflow-wrap:anywhere]">{keeper.notes}</p>}
      </div>
    </article>
  );
}

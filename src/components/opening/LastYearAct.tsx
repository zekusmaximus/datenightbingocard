// The first act: last year, on last year's paper.
//
//   cover   two lines and "Open it"
//   card    last year's card whole, then the dates that happened lift off it
//   date    one scene per date, oldest first
//   rest    back to the card: the other ideas gather at the foot
//   back    the card turns over
//
// The card is one object from "card" to "back", so it stays mounted (unseen) while the
// scenes play. Timing inside a beat lives here; moving between beats is the screen's job.
import { useEffect, useRef, useState } from 'react';
import { play } from '@/lib/sound';
import type { Skin } from '@/lib/skin';
import { cn } from '@/lib/utils';
import type { Board, Square } from '@/types';
import type { Beat, Script } from './beats';
import { Cover } from './Cover';
import { DateSceneView } from './DateSceneView';
import { useLatest } from './hooks';
import { LIFT_STAGGER_MS, LastYearCard, type CardStage } from './LastYearCard';
import { timeline } from './timeline';
import type { Picture } from './useShowAssets';

/** How long the whole card is held before anything lifts: time to recognize it. */
const CARD_HOLD_MS = 2300;
/** The back of the card is the giver's line: nobody taps past it by accident. */
const BACK_HOLD_MS = 2500;
const SCENE_LEAVE_MS = 260;

interface LastYearActProps {
  script: Script;
  /** Last year's card; null when this phone cannot see one (then only the cover plays). */
  previous: Board | null;
  previousSquares: readonly Square[];
  skin: Skin;
  beat: Beat;
  typeReady: boolean;
  canOpen: boolean;
  /** The cover mentions the sound and the silent switch. */
  soundNote: boolean;
  /** Signed links by storage path. */
  photoUrls: Record<string, string>;
  /** The photos that have arrived, by storage path; null for one that would not load. */
  pictures: Record<string, Picture | null>;
  reduced: boolean;
  onOpen: () => void;
  /** The beat has finished moving and can be tapped past. */
  onSettled: () => void;
  /** What the beat says, for the screen reader's live region. */
  onSay: (text: string) => void;
  onFail: (error: unknown) => void;
}

type Layer = 'cover' | 'card' | 'scene';

function layerOf(beat: Beat, last: Layer): Layer {
  if (beat.kind === 'cover') return 'cover';
  if (beat.kind === 'date') return 'scene';
  if (beat.kind === 'card' || beat.kind === 'rest' || beat.kind === 'back') return 'card';
  // Night is falling over whatever was showing.
  return last;
}

export function LastYearAct({
  script,
  previous,
  previousSquares,
  skin,
  beat,
  typeReady,
  canOpen,
  soundNote,
  photoUrls,
  pictures,
  reduced,
  onOpen,
  onSettled,
  onSay,
  onFail,
}: LastYearActProps) {
  const [stage, setStage] = useState<CardStage>('whole');
  const [caption, setCaption] = useState('');
  const [scenes, setScenes] = useState<{ current: number | null; leaving: number | null }>({ current: null, leaving: null });
  const pileAnchor = useRef<HTMLDivElement>(null);
  const lastLayer = useRef<Layer>('cover');
  const layer = layerOf(beat, lastLayer.current);
  lastLayer.current = layer;

  const settled = useLatest(onSettled);
  const say = useLatest(onSay);
  const fail = useLatest(onFail);
  const latest = useLatest(script);

  const sceneIndex = beat.kind === 'date' ? beat.scene : null;
  const beatKey = `${beat.kind}:${sceneIndex ?? ''}`;

  useEffect(() => {
    const { lines, quiet, kept, scenes: all } = latest.current;
    const run = timeline((error) => fail.current(error));
    const speak = (text: string) => {
      setCaption(text);
      say.current(text);
    };

    switch (beat.kind) {
      case 'card': {
        setStage('whole');
        speak(lines.lastCard);
        if (quiet) {
          run.at(CARD_HOLD_MS, () => speak(lines.afterCard));
          run.at(CARD_HOLD_MS + 700, () => settled.current());
        } else {
          run.at(CARD_HOLD_MS, () => setStage('lifted'));
          kept.forEach((_, i) => run.at(CARD_HOLD_MS + i * LIFT_STAGGER_MS + 60, () => play('tick')));
          run.at(CARD_HOLD_MS + 420, () => speak(lines.afterCard));
          run.at(CARD_HOLD_MS + kept.length * LIFT_STAGGER_MS + 800, () => settled.current());
        }
        break;
      }
      case 'date': {
        const scene = all[beat.scene];
        setStage('away');
        setCaption('');
        if (scene) say.current([scene.month, scene.title, scene.words ? `“${scene.words}”` : scene.aside].filter(Boolean).join('. '));
        run.at(330, () => play('thock'));
        run.at(900, () => settled.current());
        break;
      }
      case 'rest': {
        setStage('returned');
        setCaption('');
        run.at(650, () => setStage('piled'));
        run.at(1100, () => speak(lines.rest));
        run.at(2000, () => settled.current());
        break;
      }
      case 'back': {
        setStage('back');
        setCaption('');
        say.current(lines.back.signedBy ? `“${lines.back.text}” ${lines.back.signedBy}.` : lines.back.text);
        run.at(BACK_HOLD_MS, () => settled.current());
        break;
      }
      default:
        break;
    }
    return run.clear;
    // The beat is the only thing that restarts its own timing; everything else is read fresh.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [beatKey]);

  // The scene before stays for a moment under the new one, so one fades into the next.
  useEffect(() => {
    if (sceneIndex === null) return;
    setScenes((prev) => (prev.current === sceneIndex ? prev : { current: sceneIndex, leaving: prev.current }));
    const timer = setTimeout(() => setScenes((prev) => (prev.leaving === null ? prev : { ...prev, leaving: null })), SCENE_LEAVE_MS);
    return () => clearTimeout(timer);
  }, [sceneIndex]);

  const sceneView = (index: number, leaving: boolean) => {
    const scene = script.scenes[index];
    if (!scene) return null;
    const path = scene.photo?.path;
    return (
      <DateSceneView
        key={scene.squareId}
        scene={scene}
        skin={skin}
        index={index}
        // A photo there is no link to is as good as none.
        picture={path && photoUrls[path] ? pictures[path] : null}
        leaving={leaving}
      />
    );
  };

  return (
    <div className={cn('op-last absolute inset-0 overflow-hidden', skin === '2026' ? 'skin-2026' : 'paper')}>
      <div className="app-column relative h-full">
        <div className={cn('op-layer', layer === 'cover' && 'is-on')}>
          <Cover lines={script.lines.cover} soundNote={soundNote} typeReady={typeReady} ready={canOpen} onOpen={onOpen} />
        </div>

        {previous && (
          <div
            className={cn('op-layer flex flex-col items-center', layer === 'card' && 'is-on')}
            style={{ paddingTop: 'calc(var(--safe-top) + 3.5rem)', paddingBottom: 'calc(var(--safe-bottom) + 3.5rem)' }}
            aria-hidden="true"
          >
            <div className="max-h-10 min-h-0 flex-1" />
            <LastYearCard
              board={previous}
              squares={previousSquares}
              skin={skin}
              kept={script.kept}
              rest={script.rest}
              stage={stage}
              back={script.lines.back}
              reduced={reduced}
              pileAnchor={pileAnchor}
            />
            <div className="flex min-h-[5.5rem] w-full flex-none items-start justify-center px-6 pt-5 text-center">
              {caption && (
                <p key={caption} className="op-caption op-in-fade">
                  {caption}
                </p>
              )}
            </div>
            <div className="min-h-0 flex-1" />
            {/* Where the heap settles: the card measures to the middle of this. */}
            <div ref={pileAnchor} className="h-[4.5rem] w-px flex-none" />
          </div>
        )}

        <div className={cn('op-layer', layer === 'scene' && 'is-on')} aria-hidden="true">
          {scenes.leaving !== null && sceneView(scenes.leaving, true)}
          {scenes.current !== null && sceneView(scenes.current, false)}
        </div>
      </div>
    </div>
  );
}

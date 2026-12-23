// "Whose phone is this?", asked in the page rather than in a sheet, where the answer
// decides what the rest of the page says (who the card is from, who it is for).
import { useState } from 'react';
import { notify } from '@/lib/notify';
import { useCard } from '@/stores/card';
import { personaName, type Board, type Persona } from '@/types';

const PERSONAS: readonly Persona[] = ['a', 'b'];

export function WhosePhone({ board, reason }: { board: Board; reason: string }) {
  const [saving, setSaving] = useState(false);

  const choose = async (persona: Persona) => {
    setSaving(true);
    try {
      await useCard.getState().setPersona(board.id, persona);
    } catch (error) {
      notify.error(error);
    } finally {
      setSaving(false);
    }
  };

  return (
    <section aria-labelledby="whose-phone-heading">
      <h2 id="whose-phone-heading" className="t-heading">
        Whose phone is this?
      </h2>
      <p className="t-body mt-2">{reason}</p>
      <div className="mt-4 grid grid-cols-2 gap-3">
        {PERSONAS.map((persona) => (
          <button key={persona} type="button" className="btn btn-outline min-w-0 break-words" disabled={saving} onClick={() => void choose(persona)}>
            {personaName(board, persona)}
          </button>
        ))}
      </div>
    </section>
  );
}

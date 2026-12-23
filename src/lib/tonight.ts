// "Tonight" or "today". A card is made to be opened, and a date to be daubed, of an
// evening, but nothing stops two people from doing it over breakfast, and what the app
// says has to be true then as well.
import { now } from './clock';

/** What to call this moment: "tonight" from five in the afternoon until five in the morning. */
export function tonightOrToday(at: Date = now()): 'tonight' | 'today' {
  const hour = at.getHours();
  return hour >= 17 || hour < 5 ? 'tonight' : 'today';
}

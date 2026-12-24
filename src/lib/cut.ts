/**
 * Text cut to a length. Most emoji are two characters long, and half of one is a character
 * no phone can show and the database turns down, with everything that was sent along.
 */
export function cut(text: string, max: number): string {
  return text.slice(0, max).replace(/\p{Cs}/gu, '');
}

// Drawing a QR code: its dark modules as one SVG path.

/**
 * `modules[row][col]` is true where the code is dark. Each run of dark modules along
 * a row becomes one rectangle, one unit high, so the path stays short and neighbouring
 * modules share no edge for a hairline to show through. `margin` shifts everything in
 * by that many modules: the quiet zone a camera needs around the code.
 */
export function qrPath(modules: ReadonlyArray<ReadonlyArray<boolean>>, margin = 0): string {
  let d = '';
  for (let row = 0; row < modules.length; row++) {
    const line = modules[row];
    let col = 0;
    while (col < line.length) {
      if (!line[col]) {
        col += 1;
        continue;
      }
      let end = col;
      while (end < line.length && line[end]) end += 1;
      const run = end - col;
      d += `M${col + margin} ${row + margin}h${run}v1h-${run}z`;
      col = end;
    }
  }
  return d;
}

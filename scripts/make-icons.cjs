// Draws the app's icons and share image from scratch and writes them to public/.
// Re-run after changing the design:  node scripts/make-icons.cjs
// Needs Playwright (any recent version with Chromium).
//
// The icon is a glossy pink bingo ball on hall blue. It carries no year on purpose:
// a phone never refreshes a Home Screen icon, so a number on it would be wrong by
// next December.
const { chromium } = require('playwright');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const PUBLIC = path.join(ROOT, 'public');
// Fonts are embedded as data URLs: a page set from a string cannot load file:// fonts.
const fontUrl = (file) => 'data:font/woff2;base64,' + fs.readFileSync(path.join(ROOT, 'node_modules', file)).toString('base64');

const HALL = '#1F3FCC';
const INK = '#15123F';
const PINK = '#FF3D9A';
const NEWS = '#ECEEF1';

/** The ball, as SVG, centered at (cx, cy) with radius r, in a 100-unit square. */
function ball(cx, cy, r) {
  return `
    <ellipse cx="${cx}" cy="${cy + r * 1.08}" rx="${r * 0.82}" ry="${r * 0.16}" fill="${INK}" opacity="0.28"/>
    <circle cx="${cx}" cy="${cy}" r="${r}" fill="url(#ball)"/>`;
}

const defs = `
  <defs>
    <radialGradient id="ball" cx="34%" cy="28%" r="78%">
      <stop offset="0" stop-color="#FFE3F0"/>
      <stop offset="0.16" stop-color="#FFC2DE"/>
      <stop offset="0.42" stop-color="#FF74B6"/>
      <stop offset="0.7" stop-color="${PINK}"/>
      <stop offset="1" stop-color="#D81F78"/>
    </radialGradient>
  </defs>`;

function iconSvg({ ballRadius = 30, cy = 47 } = {}) {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" width="100%" height="100%">
    ${defs}
    <rect width="100" height="100" fill="${HALL}"/>
    ${ball(50, cy, ballRadius)}
  </svg>`;
}

// A closed, slightly irregular blob (the same idea as src/lib/ink.ts, fixed seed).
function blot(cx, cy, r) {
  const jitter = [0.03, -0.05, 0.04, 0.06, -0.03, 0.02, -0.06, 0.05, 0.01, -0.04, 0.06, -0.02, 0.03, -0.05];
  const n = jitter.length;
  const pts = jitter.map((j, i) => {
    const a = (i / n) * Math.PI * 2 + 0.4;
    return [cx + Math.cos(a) * r * (1 + j), cy + Math.sin(a) * r * (1 + j)];
  });
  let d = `M${pts[0][0].toFixed(2)},${pts[0][1].toFixed(2)}`;
  for (let i = 0; i < n; i++) {
    const p0 = pts[(i - 1 + n) % n], p1 = pts[i], p2 = pts[(i + 1) % n], p3 = pts[(i + 2) % n];
    const c1 = [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6];
    const c2 = [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6];
    d += `C${c1[0].toFixed(2)},${c1[1].toFixed(2)} ${c2[0].toFixed(2)},${c2[1].toFixed(2)} ${p2[0].toFixed(2)},${p2[1].toFixed(2)}`;
  }
  return d + 'Z';
}

function ogHtml() {
  const squares = ['Sunrise hike', 'Pho run', '', 'Stargazing', 'Mini golf'];
  const size = 150;
  const gap = 4;
  const total = squares.length * size + (squares.length - 1) * gap;
  const left = (1200 - total) / 2;
  const top = 257;
  const cells = squares
    .map((title, i) => {
      const x = left + i * (size + gap);
      const middle = i === 2;
      return `
        <rect x="${x}" y="${top}" width="${size}" height="${size}" fill="${NEWS}"/>
        ${middle ? '' : `<text x="${x + size / 2}" y="${top + size / 2 + 10}" text-anchor="middle" font-family="Big Shoulders" font-weight="700" font-size="27" fill="${INK}">${title}</text>`}
        ${middle ? `<path d="${blot(x + size / 2, top + size / 2, 56)}" fill="${PINK}"/><circle cx="${x + size / 2 + 62}" cy="${top + 28}" r="4.5" fill="${PINK}"/><circle cx="${x + 22}" cy="${top + size - 20}" r="3.2" fill="${PINK}"/>` : ''}`;
    })
    .join('');
  const letters = ['B', 'I', 'N', 'G', 'O']
    .map((l, i) => `<text x="${left + i * (size + gap) + size / 2}" y="219" text-anchor="middle" font-family="Big Shoulders" font-weight="900" font-size="150" fill="#fff" style="font-variation-settings:'opsz' 72">${l}</text>`)
    .join('');
  return `<!doctype html><html><head><meta charset="utf-8"><style>
    @font-face { font-family: "Big Shoulders"; font-weight: 100 900; src: url("${fontUrl('@fontsource-variable/big-shoulders/files/big-shoulders-latin-standard-normal.woff2')}") format("woff2-variations"); }
    @font-face { font-family: "Besley"; font-style: italic; font-weight: 400 900; src: url("${fontUrl('@fontsource-variable/besley/files/besley-latin-wght-italic.woff2')}") format("woff2-variations"); }
    html, body { margin: 0; width: 1200px; height: 630px; overflow: hidden; background: ${HALL}; }
  </style></head><body>
    <svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630">
      <rect width="1200" height="630" fill="${HALL}"/>
      ${letters}
      ${cells}
      <text x="${left}" y="517" font-family="Besley" font-style="italic" font-weight="500" font-size="64" fill="#fff">Date Bingo</text>
      <text x="${left + total}" y="513" text-anchor="end" font-family="Big Shoulders" font-weight="600" font-size="34" fill="#fff" opacity="0.92">a year of dates for two</text>
    </svg>
  </body></html>`;
}

function page(svg, size, { background = HALL } = {}) {
  return `<!doctype html><html><head><meta charset="utf-8"><style>
    html, body { margin: 0; width: ${size}px; height: ${size}px; overflow: hidden; background: ${background}; }
    svg { display: block; }
  </style></head><body>${svg}</body></html>`;
}

/** Wraps PNG images (same picture at several sizes) in an .ico container. */
function ico(images) {
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(images.length, 4);
  const entries = [];
  let offset = 6 + images.length * 16;
  for (const { size, png } of images) {
    const e = Buffer.alloc(16);
    e.writeUInt8(size >= 256 ? 0 : size, 0);
    e.writeUInt8(size >= 256 ? 0 : size, 1);
    e.writeUInt8(0, 2);
    e.writeUInt8(0, 3);
    e.writeUInt16LE(1, 4);
    e.writeUInt16LE(32, 6);
    e.writeUInt32LE(png.length, 8);
    e.writeUInt32LE(offset, 12);
    offset += png.length;
    entries.push(e);
  }
  return Buffer.concat([header, ...entries, ...images.map((i) => i.png)]);
}

(async () => {
  fs.mkdirSync(path.join(PUBLIC, 'icons'), { recursive: true });
  const browser = await chromium.launch();
  const shoot = async (html, width, height) => {
    const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 1 });
    const p = await context.newPage();
    await p.setContent(html, { waitUntil: 'load' });
    await p.evaluate(() => document.fonts.ready);
    const png = await p.screenshot({ type: 'png', omitBackground: false });
    await context.close();
    return png;
  };

  const written = [];
  const save = (file, data) => {
    fs.writeFileSync(path.join(PUBLIC, file), data);
    written.push(`${file} (${data.length} bytes)`);
  };

  const standard = iconSvg({ ballRadius: 30, cy: 47 });
  // Maskable: launchers may crop to a circle, so the ball stays well inside the middle.
  const maskable = iconSvg({ ballRadius: 23, cy: 48 });

  save('icons/icon-192.png', await shoot(page(standard, 192), 192, 192));
  save('icons/icon-512.png', await shoot(page(standard, 512), 512, 512));
  save('icons/icon-maskable-512.png', await shoot(page(maskable, 512), 512, 512));
  save('icons/apple-touch-icon.png', await shoot(page(standard, 180), 180, 180));

  const png32 = await shoot(page(standard, 32), 32, 32);
  const png16 = await shoot(page(standard, 16), 16, 16);
  save('favicon.ico', ico([{ size: 16, png: png16 }, { size: 32, png: png32 }]));

  save(
    'favicon.svg',
    Buffer.from(
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">${defs.trim()}<rect width="100" height="100" fill="${HALL}"/>${ball(50, 47, 30)}</svg>\n`.replace(/\n\s+/g, ''),
    ),
  );

  save('og.png', await shoot(ogHtml(), 1200, 630));

  // A 48px render, only to check the icon still reads when it is small.
  const look = path.join(ROOT, 'e2e', '.state');
  fs.mkdirSync(look, { recursive: true });
  fs.writeFileSync(path.join(look, 'icon-48-preview.png'), await shoot(page(standard, 48), 48, 48));

  await browser.close();
  console.log(written.join('\n'));
})().catch((error) => {
  console.error(error);
  process.exit(1);
});

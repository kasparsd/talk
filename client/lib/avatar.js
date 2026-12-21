// A face drawn from a name: the same name and choice give the same face on every device. There are
// three kinds, three of each: creatures, robots and pixel heads.
// Pure data for a 64×64 SVG. Each shape is [class, path]; app.css gives the classes their paint.

export const COLOURS = 10;
export const FACES = 9; // how many each name has to choose from: three of each kind, in this order

const circle = (x, y, r) => `M${x - r} ${y}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0Z`;
const both = (draw) => draw(1) + draw(-1);
// x mirrored around the middle
const x = (side, value) => 32 - side * (32 - value);

// Drawn behind the head.
const TOPS = [
  // round ears
  [['skin', both((s) => circle(x(s, 13), 18, 9))], ['ink', both((s) => circle(x(s, 13), 18, 4))]],
  // pointed ears
  [['skin', both((s) => `M${x(s, 15)} 34L${x(s, 11)} 6L${x(s, 30)} 19Z`)]],
  // two feelers
  [['stalk', both((s) => `M${x(s, 25)} 22L${x(s, 17)} 7`)], ['skin', both((s) => circle(x(s, 17), 7, 5))]],
  // one feeler
  [['stalk', 'M32 20V7'], ['skin', circle(32, 7, 6)]],
  // horns
  [['horn', both((s) => `M${x(s, 14)} 27Q${x(s, 6)} 16 ${x(s, 11)} 4Q${x(s, 16)} 15 ${x(s, 27)} 19Z`)]],
  // hanging ears
  [['shade', both((s) => `M${x(s, 19)} 17Q${x(s, 1)} 14 ${x(s, 3)} 40Q${x(s, 8)} 49 ${x(s, 15)} 38Z`)]],
  // spiky tuft
  [['skin', 'M17 24L19 6L27 16L32 2L37 16L45 6L47 24Z']],
];

const HEADS = [
  circle(32, 38, 23),
  'M25 16H39Q55 16 55 32V44Q55 60 39 60H25Q9 60 9 44V32Q9 16 25 16Z', // block
  'M32 17C50 17 60 27 60 39S50 59 32 59S4 51 4 39S14 17 32 17Z', // wide
  'M32 13C46 13 52 30 52 41C52 54 43 61 32 61S12 54 12 41C12 30 18 13 32 13Z', // egg
  'M32 16C45 16 57 46 57 50Q57 60 45 60H19Q7 60 7 50C7 46 19 16 32 16Z', // drop
];

const eyes = (points, r, pupil) => [
  ['white', points.map(([cx, cy]) => circle(cx, cy, r)).join('')],
  ['ink', points.map(([cx, cy]) => circle(cx, cy + 0.5, pupil)).join('')],
];

const EYES = [
  eyes([[23, 34], [41, 34]], 7, 3.5),
  eyes([[32, 33]], 11, 5),
  eyes([[20, 36], [32, 29], [44, 36]], 5.5, 3),
  [['ink', circle(23, 35, 4) + circle(41, 35, 4)]],
  // happy, closed
  [['line', 'M17 37q6 -8 12 0M35 37q6 -8 12 0']],
  // glasses
  [...eyes([[22, 34], [42, 34]], 8, 3), ['line', circle(22, 34, 8) + circle(42, 34, 8) + 'M30 34h4']],
];

const MOUTHS = [
  [['line', 'M23 47q9 8 18 0']], // smile
  [['ink', 'M21 46H43Q41 57 32 57T21 46Z']], // open grin
  [['ink', 'M22 46H42Q40 53 32 53T22 46Z'], ['tongue', 'M27 51h10q0 8 -5 8t-5 -8Z']], // tongue out
  [['line', 'M22 47H42'], ['tooth', 'M24 47h6l-3 7ZM34 47h6l-3 7Z']], // fangs
  [['ink', circle(32, 50, 4.5)]], // surprised
  [['line', 'M22 50q5 -6 10 0t10 0']], // wavy
];

const box = (x, y, w, h, r = 0) =>
  r
    ? `M${x + r} ${y}h${w - 2 * r}q${r} 0 ${r} ${r}v${h - 2 * r}q0 ${r} ${-r} ${r}h${2 * r - w}q${-r} 0 ${-r} ${-r}v${2 * r - h}q0 ${-r} ${r} ${-r}Z`
    : `M${x} ${y}h${w}v${h}h${-w}Z`;

// Robots: something on top, side bolts, a metal head, lamps for eyes and a grille or screen mouth.
const AERIALS = [
  [['stalk', 'M32 16V6'], ['horn', circle(32, 6, 5)]],
  [['stalk', 'M22 16L17 6M42 16L47 6'], ['horn', circle(17, 6, 4) + circle(47, 6, 4)]],
  [['shade', box(20, 8, 24, 10, 4)]],
];
const PLATES = [box(10, 15, 44, 44, 6), box(10, 15, 44, 44, 18), 'M16 15H48L56 59H8Z'];
const LAMPS = [
  [['white', box(17, 26, 12, 12, 2) + box(35, 26, 12, 12, 2)], ['ink', box(21, 30, 5, 5) + box(39, 30, 5, 5)]],
  [['ink', box(15, 25, 34, 13, 6)], ['white', circle(24, 31.5, 3.5) + circle(40, 31.5, 3.5)]],
  eyes([[32, 31]], 10, 4.5),
];
const GRILLES = [
  [['ink', box(20, 44, 24, 9, 2)], ['tooth', box(23, 46, 3, 5) + box(30.5, 46, 3, 5) + box(38, 46, 3, 5)]],
  [['line', 'M20 49l4 -4 4 6 4 -6 4 6 4 -6 4 4']],
  [['line', 'M22 46q10 9 20 0']],
];

// Pixel heads on an 8 by 8 grid of 8-unit blocks, mirrored left to right.
const block = (column, row, width = 1, height = 1) => box(column * 8, row * 8, width * 8, height * 8);
const HAIR = [
  block(1, 1, 6),
  block(1, 0, 6, 2),
  block(1, 1, 6) + block(1, 2) + block(6, 2),
  block(2, 0, 4) + block(1, 1, 6),
  block(1, 0) + block(6, 0) + block(1, 1, 6),
];
const PIXEL_MOUTHS = [
  block(3, 6, 2),
  block(2, 5) + block(5, 5) + block(3, 6, 2),
  block(2, 6, 4),
  block(3, 5, 2, 2),
];

const oval = (x, y, rx, ry) => `M${x - rx} ${y}a${rx} ${ry} 0 1 0 ${2 * rx} 0a${rx} ${ry} 0 1 0 ${-2 * rx} 0Z`;

// Talking, at loudness 1 to 3, each kind in its own manner. These take the place of the resting mouth.
const creatureTalk = (level) => [
  ['ink', oval(32, 50, 5 + level * 1.5, 1 + level * 2.2)],
  ...(level > 2 ? [['tongue', oval(32, 53.5, 4.5, 2)]] : []),
];
// a sound meter
const robotTalk = (level) => [
  ['ink', box(19, 43, 26, 12, 3)],
  ['tooth', [0.55, 0.85, 1, 0.75, 0.5].map((part, i) => {
    const height = Math.max(1.5, level * 3 * part);
    return box(21.5 + i * 4.6, 49 - height / 2, 2.6, height);
  }).join('')],
];
const pixelTalk = (level) => [['ink', [box(28, 44, 8, 12), box(24, 44, 16, 12), box(16, 40, 32, 16)][level - 1]]];

function pixel(pick, level) {
  const eye = pick(3, 2) ? 3 : 4; // the row the eyes are on
  return [
    ['skin', block(1, 1, 6, 7) + (pick(4, 2) ? block(0, 3, 1, 2) + block(7, 3, 1, 2) : '')],
    ['shade', HAIR[pick(5, HAIR.length)]],
    ['white', block(2, eye) + block(5, eye)],
    ['ink', box(2 * 8 + 4, eye * 8, 4, 8) + box(5 * 8, eye * 8, 4, 8)],
    ...(level ? pixelTalk(level) : [['ink', PIXEL_MOUTHS[pick(6, PIXEL_MOUTHS.length)]]]),
  ];
}

function creature(pick, level) {
  return [
    ...TOPS[pick(2, TOPS.length)],
    ['skin', HEADS[pick(3, HEADS.length)]],
    ...EYES[pick(4, EYES.length)],
    ...(level ? creatureTalk(level) : MOUTHS[pick(5, MOUTHS.length)]),
  ];
}

function robot(pick, level) {
  return [
    ...AERIALS[pick(2, AERIALS.length)],
    ['shade', box(3, 31, 8, 14, 2) + box(53, 31, 8, 14, 2)],
    ['skin', PLATES[pick(3, PLATES.length)]],
    ...LAMPS[pick(4, LAMPS.length)],
    ...(level ? robotTalk(level) : GRILLES[pick(5, GRILLES.length)]),
  ];
}

const KINDS = [creature, robot, pixel];

// FNV-1a, then a finaliser for each trait, so that similar names still differ.
function hash(text) {
  let h = 0x811c9dc5;
  for (const char of text) h = Math.imul(h ^ char.codePointAt(0), 0x01000193);
  return h >>> 0;
}

function mix(h) {
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return (h ^ (h >>> 16)) >>> 0;
}

export function avatar(name, face = 0, level = 0) {
  // Keyboards differ in how they compose letters like ē, so compare them in one form.
  // Names cannot hold a line break, so no name can pass for another one's second face.
  const seed = hash(name.normalize('NFC') + (face ? `\n${face}` : ''));
  const pick = (trait, count) => mix((seed + Math.imul(trait, 0x9e3779b9)) >>> 0) % count;
  return { colour: pick(1, COLOURS), shapes: KINDS[Math.floor(face / 3) % KINDS.length](pick, level) };
}

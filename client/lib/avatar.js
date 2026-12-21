// A creature face drawn from a name: the same name gives the same face on every device.
// Pure data for a 64×64 SVG. Each shape is [class, path]; app.css gives the classes their paint.

export const COLOURS = 10;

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

export function avatar(name) {
  // Keyboards differ in how they compose letters like ē, so compare them in one form.
  const seed = hash(name.normalize('NFC'));
  const pick = (trait, count) => mix((seed + Math.imul(trait, 0x9e3779b9)) >>> 0) % count;
  return {
    colour: pick(1, COLOURS),
    shapes: [
      ...TOPS[pick(2, TOPS.length)],
      ['skin', HEADS[pick(3, HEADS.length)]],
      ...EYES[pick(4, EYES.length)],
      ...MOUTHS[pick(5, MOUTHS.length)],
    ],
  };
}

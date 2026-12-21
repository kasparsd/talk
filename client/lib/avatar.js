// A face drawn from a name: the same name and choice give the same face on every device. There are
// three kinds, three of each: animals, robots and pixel heads.
// Pure data for a 64×64 SVG. Each shape is [class, path]; app.css gives the classes their paint.

export const COLOURS = 10;
export const FACES = 9; // how many each name has to choose from: three of each kind, in this order

export const circle = (x, y, r) => `M${x - r} ${y}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0Z`;
const both = (draw) => draw(1) + draw(-1);
// x mirrored around the middle
const x = (side, value) => 32 - side * (32 - value);

const eyes = (points, r, pupil) => [
  ['white', points.map(([cx, cy]) => circle(cx, cy, r)).join('')],
  ['ink', points.map(([cx, cy]) => circle(cx, cy + 0.5, pupil)).join('')],
];

export const box = (x, y, w, h, r = 0) =>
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

export const oval = (x, y, rx, ry) => `M${x - rx} ${y}a${rx} ${ry} 0 1 0 ${2 * rx} 0a${rx} ${ry} 0 1 0 ${-2 * rx} 0Z`;

// Talking, at loudness 1 to 3, each kind in its own manner. These take the place of the resting mouth.
// a sound meter, whose screen grows with it
const robotTalk = (level) => {
  const [width, height, tall] = [[24, 9, 3], [26, 12, 7], [30, 15, 11], [36, 20, 17]][level - 1];
  const middle = 49 - (level > 3 ? 2 : 0);
  return [
    ['ink', box(32 - width / 2, middle - height / 2, width, height, 3)],
    ['tooth', [0.55, 0.85, 1, 0.75, 0.5].map((part, i) => {
      const bar = Math.max(1.5, tall * part);
      return box(32 - width / 2 + 2.5 + i * ((width - 7.6) / 4), middle - bar / 2, 2.6, bar);
    }).join('')],
  ];
};
const pixelTalk = (level) => [
  ['ink', [box(28, 44, 8, 8), box(24, 44, 16, 12), box(16, 40, 32, 16), box(12, 40, 40, 24)][level - 1]],
];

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

function robot(pick, level) {
  return [
    ...AERIALS[pick(2, AERIALS.length)],
    ['shade', box(3, 31, 8, 14, 2) + box(53, 31, 8, 14, 2)],
    ['skin', PLATES[pick(3, PLATES.length)]],
    ...LAMPS[pick(4, LAMPS.length)],
    ...(level ? robotTalk(level) : GRILLES[pick(5, GRILLES.length)]),
  ];
}

// Animals: each has its own colour, so it reads as that animal.
const ears = (x, y, r) => circle(x, y, r) + circle(64 - x, y, r);
const beads = (y = 33, gap = 9, r = 3.2) => [
  ['ink', ears(32 - gap, y, r)],
  ['white', circle(33 - gap, y - 1, 1) + circle(33 + gap, y - 1, 1)],
];

// Openings grow faster than the loudness steps, so a shout looks like one. Index 0 is the resting mouth.
const LEVELS = [1, 2, 3, 4];

// The resting mouth under a nose at height y, then the openings.
const muzzle = (y, rest = `M25 ${y}q3.5 4 7 0q3.5 4 7 0`) => [
  [['line', rest]],
  ...LEVELS.map((level) => {
    const [rx, ry] = [[4.5, 2.5], [6.5, 4.5], [9.5, 7.5], [14, 11.5]][level - 1];
    const middle = Math.min(y + ry / 2, 63 - ry); // a wide one moves up to stay in the picture
    return [
      ['ink', oval(32, middle, rx, ry)],
      ...(level > 1 ? [['tongue', oval(32, middle + ry * 0.55, rx * 0.65, ry * 0.35)]] : []),
    ];
  }),
];

const ANIMALS = {
  cat: {
    shapes: [
      ['skin', 'M11 34L10 6L29 20ZM53 34L54 6L35 20Z'], ['tongue', 'M14 24V13L23 20ZM50 24V13L41 20Z'],
      ['skin', oval(32, 38, 24, 21)], ['shade', 'M28 18l2 9h-3ZM35 18l-1 9h3Z'], ...beads(34, 10),
      ['tongue', 'M28.5 42h7l-3.5 4Z'], ['line', 'M5 40l12 3M5 48l12 -1M59 40l-12 3M59 48l-12 -1'],
    ],
    mouths: muzzle(48),
  },
  dog: {
    shapes: [
      ['skin', oval(32, 36, 21, 23)], ['shade', 'M16 15Q0 14 3 40Q7 50 16 38ZM48 15Q64 14 61 40Q57 50 48 38Z'],
      ['cream', oval(32, 47, 13, 11)], ...beads(31), ['ink', oval(32, 41, 5.5, 4)],
    ],
    mouths: muzzle(48),
  },
  rabbit: {
    shapes: [
      ['skin', oval(21, 17, 7, 16) + oval(43, 17, 7, 16)], ['tongue', oval(21, 17, 3, 11) + oval(43, 17, 3, 11)],
      ['skin', oval(32, 42, 21, 19)], ...beads(38), ['tongue', oval(32, 45, 3.5, 2.5)],
    ],
    mouths: [
      [['line', 'M32 47v3M27 51q5 3 10 0'], ['white', 'M29 53h2.6v5h-2.6ZM32.4 53h2.6v5h-2.6Z']],
      ...muzzle(49).slice(1),
    ],
  },
  frog: {
    shapes: [
      ['skin', ears(18, 19, 11) + oval(32, 39, 27, 20)], ['white', ears(18, 19, 7)], ['ink', ears(18, 19, 3.5)],
      ['ink', ears(28, 34, 1.3)],
    ],
    mouths: [
      [['line', 'M13 42q19 13 38 0']],
      ...LEVELS.map((level) => {
        const deep = [4, 9, 14, 20][level - 1];
        const side = level > 3 ? 8 : 13;
        return [
          ['ink', `M${side} 42Q32 ${44 + level} ${64 - side} 42Q${64 - side} ${42 + deep} 32 ${43 + deep}T${side} 42Z`],
          ['tongue', oval(32, 41 + deep * 0.75, 4 + level * 2, deep * 0.18)],
        ];
      }),
    ],
  },
  fox: {
    shapes: [
      ['skin', 'M7 34L9 4L29 19ZM57 34L55 4L35 19Z'], ['ink', 'M11 16V9L18 14ZM53 16V9L46 14Z'],
      ['skin', 'M32 14C50 14 60 28 58 38L32 61L6 38C4 28 14 14 32 14Z'], ['white', 'M6 38Q22 36 32 47Q42 36 58 38L32 61Z'],
      ...beads(33, 10), ['ink', oval(32, 45, 4, 3)],
    ],
    mouths: muzzle(51),
  },
  panda: {
    shapes: [
      ['ink', ears(14, 17, 9)], ['skin', oval(32, 37, 24, 22)], ['ink', oval(21, 35, 7, 9) + oval(43, 35, 7, 9)],
      ['white', ears(22, 34, 3)], ['ink', ears(22, 34, 1.6) + oval(32, 44, 4.5, 3.2)],
    ],
    mouths: muzzle(49),
  },
  pig: {
    shapes: [
      ['shade', 'M10 30L9 8L28 18ZM54 30L55 8L36 18Z'], ['skin', oval(32, 37, 24, 22)], ...beads(30, 11),
      ['shade', oval(32, 41, 11, 8)], ['ink', oval(28, 41, 2, 3) + oval(36, 41, 2, 3)],
    ],
    mouths: muzzle(52, 'M26 52q6 4 12 0'),
  },
  owl: {
    shapes: [
      ['skin', 'M12 26L9 6L27 17H37L55 6L52 26ZM8 36C8 18 56 18 56 36C56 66 8 66 8 36Z'], ['cream', ears(22, 32, 11)],
      ['ink', ears(22, 32, 5)], ['white', circle(24, 30, 1.6) + circle(44, 30, 1.6)],
      ['shade', 'M22 50l3 4 3 -4ZM29 53l3 4 3 -4ZM36 50l3 4 3 -4Z'],
    ],
    mouths: [
      [['beak', 'M27 40h10l-5 8Z']],
      ...LEVELS.map((level) => {
        const gap = [3, 7, 11, 16][level - 1];
        return [
          ['ink', `M28 40h8l-4 ${6 + gap}Z`],
          ['beak', `M27 39h10l-5 6ZM29 ${42 + gap}h6l-3 4Z`],
        ];
      }),
    ],
  },
  bear: {
    shapes: [
      ['skin', ears(14, 18, 9)], ['cream', ears(14, 18, 4)], ['skin', oval(32, 37, 24, 22)], ['cream', oval(32, 47, 12, 10)],
      ...beads(32, 10), ['ink', oval(32, 42, 5, 3.5)],
    ],
    mouths: muzzle(49),
  },
};

export const ANIMAL_NAMES = Object.keys(ANIMALS);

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

// pick(trait, count): one number below count per trait, each drawn from the same text.
export function picker(text) {
  const seed = hash(text);
  return (trait, count) => mix((seed + Math.imul(trait, 0x9e3779b9)) >>> 0) % count;
}

export function avatar(name, face = 0, level = 0) {
  // Keyboards differ in how they compose letters like ē, so compare them in one form.
  // Names cannot hold a line break, so no name can pass for another one's second face.
  const pick = picker(name.normalize('NFC') + (face ? `\n${face}` : ''));
  const choice = face % FACES;
  if (choice < 3) {
    // The name picks where to start, so the three choices are three different animals.
    const animal = ANIMAL_NAMES[(pick(2, ANIMAL_NAMES.length) + choice * 3) % ANIMAL_NAMES.length];
    const { shapes, mouths } = ANIMALS[animal];
    return { paint: animal, shapes: [...shapes, ...mouths[level]] };
  }
  return { paint: `a${pick(1, COLOURS)}`, shapes: (choice < 6 ? robot : pixel)(pick, level) };
}

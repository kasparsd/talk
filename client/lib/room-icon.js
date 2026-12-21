// A free-form shape drawn from a room's name, like a face from a person's: same name, same shape.
// Same format and paint classes as avatar.js, so it needs no colours of its own.
import { COLOURS, picker } from './avatar.js';

const round = (n) => Math.round(n * 10) / 10;

// A soft closed outline through `points` corners around (x, y), each corner pulled in or out by the name.
function blob(pick, trait, x, y, size, points) {
  const corners = Array.from({ length: points }, (_, i) => {
    const angle = ((i + pick(trait + i, 40) / 100) / points) * 2 * Math.PI;
    const r = size * (0.72 + pick(trait + 20 + i, 29) / 100);
    return [x + r * Math.cos(angle), y + r * Math.sin(angle)];
  });
  const mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  const at = ([px, py]) => `${round(px)} ${round(py)}`;
  let d = `M${at(mid(corners.at(-1), corners[0]))}`;
  corners.forEach((corner, i) => (d += `Q${at(corner)} ${at(mid(corner, corners[(i + 1) % points]))}`));
  return `${d}Z`;
}

// On top, sometimes: one more small, light shape. No round dots: those read as eyes, and rooms are not creatures.
const ACCENTS = [
  () => [],
  (pick) => [['white', blob(pick, 70, 22 + pick(80, 20), 22 + pick(81, 20), 5 + pick(82, 4), 3 + pick(83, 3))]],
];

export function roomIcon(room) {
  // Not the same seed as a person's name, so a room called Anna is no animal's twin.
  const pick = picker(`room\n${room.normalize('NFC')}`);
  return {
    paint: `a${pick(1, COLOURS)}`,
    shapes: [
      ['skin', blob(pick, 100, 32, 32, 30, 5 + pick(2, 4))],
      ['shade', blob(pick, 200, 20 + pick(3, 24), 20 + pick(4, 24), 12 + pick(5, 7), 3 + pick(6, 4))],
      ...ACCENTS[pick(7, ACCENTS.length)](pick),
    ],
  };
}

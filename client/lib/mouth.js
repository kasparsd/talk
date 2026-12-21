// How far a face's mouth opens for a loudness of 0 to 1, as browsers report it.
export const mouthLevel = (volume = 0) => (volume < 0.01 ? 0 : volume < 0.05 ? 1 : volume < 0.15 ? 2 : 3);

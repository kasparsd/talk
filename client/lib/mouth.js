// How far a face's mouth opens for a loudness of 0 to 1, as browsers report it. The last step is a shout.
export const mouthLevel = (volume = 0) => (volume < 0.01 ? 0 : volume < 0.04 ? 1 : volume < 0.1 ? 2 : volume < 0.22 ? 3 : 4);

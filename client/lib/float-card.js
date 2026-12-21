// The picture for the floating window when whoever is talking has no camera on: their face and name,
// drawn to a canvas that plays as video.
export function faceStream() {
  const canvas = Object.assign(document.createElement('canvas'), { width: 480, height: 270 });
  const context = canvas.getContext('2d');
  const [track] = canvas.captureStream?.().getVideoTracks() ?? [];

  /** `face` is a rendered Avatar, so the paint is the same as on the tiles. */
  function draw(face, name) {
    context.resetTransform();
    context.fillStyle = 'black';
    context.fillRect(0, 0, 480, 270);
    context.fillStyle = 'white';
    context.font = '600 32px system-ui, sans-serif';
    context.textAlign = 'center';
    context.fillText(name, 240, 245, 450);
    context.translate(144, 10);
    context.scale(3, 3); // the face is 64 units square
    for (const element of face.querySelectorAll('path')) {
      const { fill, stroke, strokeWidth, strokeLinecap, strokeLinejoin } = getComputedStyle(element);
      const path = new Path2D(element.getAttribute('d'));
      if (fill !== 'none') {
        context.fillStyle = fill;
        context.fill(path);
      }
      if (stroke !== 'none') {
        Object.assign(context, { strokeStyle: stroke, lineWidth: parseFloat(strokeWidth) });
        Object.assign(context, { lineCap: strokeLinecap, lineJoin: strokeLinejoin });
        context.stroke(path);
      }
    }
  }

  return track && { track, draw };
}

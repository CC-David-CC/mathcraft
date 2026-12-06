import { chartPalette } from './chart.mjs';

const extents = new WeakMap();
const plotLayers = new WeakMap();

function context(canvas) {
  const width = canvas.clientWidth;
  const height = canvas.clientHeight;
  if (!width || !height) return null;
  const pixelRatio = Math.min(canvas.ownerDocument.defaultView.devicePixelRatio || 1, 2);
  const pixelsWide = Math.round(width * pixelRatio);
  const pixelsHigh = Math.round(height * pixelRatio);
  if (canvas.width !== pixelsWide) canvas.width = pixelsWide;
  if (canvas.height !== pixelsHigh) canvas.height = pixelsHigh;
  const ctx = canvas.getContext('2d');
  ctx.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
  ctx.clearRect(0, 0, width, height);
  return { ctx, width, height, color: chartPalette(canvas) };
}

export function rangeFor(runs) {
  let magnitude = 0;
  for (const run of runs) {
    if (!extents.has(run)) {
      let extent = 0;
      for (const [, x] of run.motion) extent = Math.max(extent, Math.abs(x));
      extents.set(run, extent);
    }
    magnitude = Math.max(magnitude, extents.get(run));
  }
  if (magnitude === 0) return 0.1;
  const unit = 10 ** Math.floor(Math.log10(magnitude));
  return unit * Math.ceil(magnitude / unit);
}

export function positionAt(run, time) {
  if (!run) return 0;
  const index = Math.max(0, Math.min(run.motion.length - 1, Math.round(time * 400)));
  return run.motion[index][1];
}

function drawSeries({ctx, width, height, color}, runs, range) {
  const left = 57, right = width - 15, top = 30, bottom = height - 40;
  const x = t => left + t * (right - left) / 10;
  const y = mm => top + (range - mm) * (bottom - top) / (range * 2);
  ctx.font = '12px system-ui';
  ctx.fillStyle = color('text');
  ctx.textAlign = 'left';
  ctx.fillText('Position (mm)', left, 17);
  function line(x1, y1, x2, y2, stroke) {
    ctx.beginPath();
    ctx.strokeStyle = stroke;
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();
  }
  for (let i = -2; i <= 2; i++) {
    const value = range * i / 2;
    const at = y(value);
    line(left, at, right, at, color(i === 0 ? 'marker' : 'grid-horizontal'));
    ctx.fillStyle = color('text');
    ctx.textAlign = 'right';
    ctx.fillText(Number(value.toPrecision(3)).toString(), left - 7, at + 4);
  }
  for (let t = 0; t <= 10; t += 2) {
    const at = x(t);
    line(at, top, at, bottom, color('grid-vertical'));
    ctx.fillStyle = color('text');
    ctx.textAlign = 'center';
    ctx.fillText(t, at, bottom + 17);
  }
  ctx.fillText('Time (s)', (left + right) / 2, height - 4);
  ctx.save();
  ctx.beginPath();
  ctx.rect(left, top, right - left, bottom - top);
  ctx.clip();
  for (const [index, run] of runs.entries()) {
    ctx.beginPath();
    ctx.lineWidth = 2;
    ctx.strokeStyle = color(run.color);
    ctx.setLineDash(index % 2 ? [6, 3] : []);
    for (const [i, [t, position]] of run.motion.entries()) {
      if (i === 0) ctx.moveTo(x(t), y(position));
      else ctx.lineTo(x(t), y(position));
    }
    ctx.stroke();
  }
  ctx.setLineDash([]);
  ctx.restore();
}

export function drawMotion(canvas, runs, range, time) {
  const view = context(canvas);
  if (!view) return;
  const {ctx, width, height, color} = view;
  const key = [canvas.width, canvas.height, width, height, color('background'), range, ...runs.map(run => run.id)].join();
  let layer = plotLayers.get(canvas);
  if (layer?.key !== key) {
    const image = layer?.image ?? canvas.ownerDocument.createElement('canvas');
    image.width = canvas.width;
    image.height = canvas.height;
    const base = image.getContext('2d');
    base.setTransform(image.width / width, 0, 0, image.height / height, 0, 0);
    drawSeries({ ...view, ctx: base }, runs, range);
    layer = { key, image };
    plotLayers.set(canvas, layer);
  }
  ctx.drawImage(layer.image, 0, 0, width, height);
  if (runs.length) {
    const x = 57 + time * (width - 72) / 10;
    ctx.lineWidth = 1;
    ctx.strokeStyle = color('focus');
    ctx.beginPath();
    ctx.moveTo(x, 30);
    ctx.lineTo(x, height - 40);
    ctx.stroke();
  }
}

export function drawCart(canvas, {weights, rpm}, position, range, time, paint = 'current') {
  const view = context(canvas);
  if (!view) return;
  const {ctx, width, height, color} = view;
  const center = width / 2, mid = height * 0.49;
  const travel = Math.min(width * 0.11, 72);
  const cx = center + position / range * travel;
  const cartWidth = Math.min(width * 0.30, 210), cartHeight = Math.min(105, height * 0.62);
  const wheel = cartHeight * 0.34;
  const wall = 22;
  ctx.lineWidth = 5;
  ctx.strokeStyle = color('grid-horizontal');
  for (const gy of [mid - cartHeight * 0.40, mid + cartHeight * 0.40]) {
    ctx.beginPath();
    ctx.moveTo(wall, gy);
    ctx.lineTo(width - wall, gy);
    ctx.stroke();
  }
  function spring(start, end) {
    ctx.strokeStyle = color('marker');
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(start, mid);
    for (let i = 1; i < 16; i++) {
      ctx.lineTo(start + (end - start) * i / 16, mid + (i % 2 ? 8 : -8));
    }
    ctx.lineTo(end, mid);
    ctx.stroke();
  }
  spring(wall, cx - cartWidth / 2);
  spring(width - wall, cx + cartWidth / 2);
  ctx.fillStyle = color('text');
  ctx.fillRect(wall - 5, mid - 32, 8, 64);
  ctx.fillRect(width - wall - 3, mid - 32, 8, 64);
  ctx.beginPath();
  ctx.roundRect(cx - cartWidth / 2, mid - cartHeight / 2, cartWidth, cartHeight, 12);
  ctx.fillStyle = color('background');
  ctx.fill();
  ctx.strokeStyle = color(paint);
  ctx.lineWidth = 2.5;
  ctx.stroke();
  function disc(x, y, radius, fill, outline) {
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, 2 * Math.PI);
    ctx.fillStyle = fill;
    ctx.fill();
    if (outline) {
      ctx.strokeStyle = outline;
      ctx.lineWidth = 1.4;
      ctx.stroke();
    }
  }
  disc(cx, mid, wheel, color('grid-vertical'), color('marker'));
  disc(cx, mid, 2.5, color('focus'));
  const angle = -Math.PI / 2 + time * rpm * 2 * Math.PI / 60;
  for (const [slot, weight] of weights.entries()) {
    const a = angle + slot * Math.PI / 2;
    const x = cx + 0.70 * wheel * Math.cos(a);
    const y = mid + 0.70 * wheel * Math.sin(a);
    disc(x, y, weight > 0 ? 7.5 : 6.5, weight > 0 ? color('pinned') : color('background'), color('marker'));
    ctx.fillStyle = weight > 0 ? color('background') : color('focus');
    ctx.font = '600 9px system-ui';
    ctx.textAlign = 'center';
    ctx.fillText(slot + 1, x, y + 3);
  }
}

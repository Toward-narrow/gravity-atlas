/* Common 2D canvas sizing. Drawing coordinates stay in CSS pixels. Offscreen
   exports can choose their own logical size and scale independently of the display. */
'use strict';
window.LabCanvas = function(canvas, options = {}) {
  const {width, height, minWidth=0, minHeight=0, scale} = options;
  const box = width && height ? null : canvas.getBoundingClientRect();
  const w = width || Math.max(minWidth, box.width);
  const h = height || Math.max(minHeight, box.height);
  const ratio = scale || Math.min(2, window.devicePixelRatio || 1);
  const pixelsX = Math.round(w * ratio), pixelsY = Math.round(h * ratio);
  const ctx = canvas.getContext('2d');
  // Preserve the fresh drawing state formerly provided by assigning width every frame.
  if (canvas.width === pixelsX && canvas.height === pixelsY) {
    if (ctx.reset) ctx.reset();
    else canvas.width = pixelsX;
  } else {
    if (canvas.width !== pixelsX) canvas.width = pixelsX;
    if (canvas.height !== pixelsY) canvas.height = pixelsY;
  }
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  return {ctx, w, h};
};

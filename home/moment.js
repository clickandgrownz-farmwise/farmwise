/* The moment: scroll drives p from 0 to 1 while the screen is held; the tablet's corners are moved by matrix3d. */
(function () {
  var sec = document.querySelector(".moment"); if (!sec) return;
  var stick = sec.querySelector(".m-stick"), photo = sec.querySelector(".m-photo"), copy = sec.querySelector(".m-copy"),
      plane = sec.querySelector(".m-plane"), white = sec.querySelector(".m-white"), cap = sec.querySelector(".m-cap"),
      tag = sec.querySelector(".m-tag"), hint = sec.querySelector(".m-hint"), dim = sec.querySelector(".m-dim");
  var IMG_W = 1400, IMG_H = 935, PW = 1400, PH = 900;
  var CORNERS = [[565, 455], [647, 445], [712, 562], [627, 570]]; /* tablet in the photo: top left, top right, bottom right, bottom left */
  var ZOOM = 1.9, NAV = 0;
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) { photo.classList.add("static"); return; }
  function seg(t, a, b) { return Math.min(1, Math.max(0, (t - a) / (b - a))); }
  function inOut(t) { return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2; }
  function lerpQ(a, b, t) { return a.map(function (p, i) { return { x: p.x + (b[i].x - p.x) * t, y: p.y + (b[i].y - p.y) * t }; }); }
  function scaleQ(q, c, s) { return q.map(function (p) { return { x: c.x + (p.x - c.x) * s, y: c.y + (p.y - c.y) * s }; }); }
  function rectQ(cx, cy, w, h) { return [{ x: cx - w / 2, y: cy - h / 2 }, { x: cx + w / 2, y: cy - h / 2 }, { x: cx + w / 2, y: cy + h / 2 }, { x: cx - w / 2, y: cy + h / 2 }]; }
  function m3d(w, h, q) {
    var p0 = q[0], p1 = q[1], p2 = q[2], p3 = q[3];
    var dx1 = p1.x - p2.x, dy1 = p1.y - p2.y, dx2 = p3.x - p2.x, dy2 = p3.y - p2.y;
    var sx = p0.x - p1.x + p2.x - p3.x, sy = p0.y - p1.y + p2.y - p3.y, det = dx1 * dy2 - dx2 * dy1;
    var g = (sx * dy2 - dx2 * sy) / det, k = (dx1 * sy - sx * dy1) / det;
    var a = p1.x - p0.x + g * p1.x, b = p3.x - p0.x + k * p3.x, d = p1.y - p0.y + g * p1.y, e = p3.y - p0.y + k * p3.y;
    return "matrix3d(" + [a / w, d / w, 0, g / w, b / h, e / h, 0, k / h, 0, 0, 1, 0, p0.x, p0.y, 0, 1].map(function (v) { return +v.toFixed(8); }).join(",") + ")";
  }
  var last = -1, lastW = 0, lastH = 0;
  function frame() {
    var W = stick.clientWidth, H = stick.clientHeight;
    var r = sec.getBoundingClientRect(), span = sec.offsetHeight - H - 72;
    var p = span > 0 ? Math.min(1, Math.max(0, (72 - r.top) / span)) : 0;
    if (p !== last || W !== lastW || H !== lastH) {
      last = p; lastW = W; lastH = H;
      /* photo covers the screen; on narrow screens keep the tablet in view */
      var s = Math.max(W / IMG_W, H / IMG_H), bw = IMG_W * s, bh = IMG_H * s;
      var tx = 640 * s, bx = Math.min(0, Math.max(W - bw, W < 700 ? W * 0.5 - tx : (W - bw) / 2)), by = (H - bh) / 2;
      var base = CORNERS.map(function (c) { return { x: bx + c[0] * s, y: by + c[1] * s }; });
      var c = { x: 0, y: 0 }; base.forEach(function (q) { c.x += q.x / 4; c.y += q.y / 4; });
      var z = 1 + (ZOOM - 1) * inOut(seg(p, 0, 0.6));
      photo.style.width = bw + "px"; photo.style.height = bh + "px";
      photo.style.transform = "translate(" + (c.x + (bx - c.x) * z) + "px," + (c.y + (by - c.y) * z) + "px) scale(" + z + ")";
      var inPhoto = scaleQ(base, c, z);
      var hh = ((inPhoto[3].y - inPhoto[0].y + inPhoto[2].y - inPhoto[1].y) / 2) * 0.9;
      var turned = lerpQ(inPhoto, rectQ(c.x, c.y, hh * PW / PH, hh), inOut(seg(p, 0.12, 0.5)));
      var top = NAV + 24, bottom = W < 700 ? 120 : 110;
      var fw = Math.min(W * (W < 700 ? 0.94 : 0.84), (H - top - bottom) * PW / PH), fh = fw * PH / PW;
      var full = rectQ(W / 2, top + (H - top - bottom) / 2, fw, fh);
      var q = lerpQ(turned, full, inOut(seg(p, 0.45, 0.85)));
      plane.style.transform = m3d(PW, PH, q);
      plane.style.opacity = seg(p, 0.04, 0.2);
      white.style.opacity = 1 - seg(p, 0.5, 0.72);
      copy.style.opacity = 1 - seg(p, 0.08, 0.3);
      copy.style.transform = "translateY(" + (-80 * seg(p, 0.05, 0.4)) + "px)";
      tag.style.opacity = 1 - seg(p, 0.1, 0.3);
      if (hint) hint.style.opacity = 0.8 * (1 - seg(p, 0, 0.08));
      cap.style.opacity = seg(p, 0.82, 0.95);
      dim.style.opacity = 0.6 * seg(p, 0.4, 0.85);
    }
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
})();

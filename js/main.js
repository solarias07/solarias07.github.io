// main.js: the moving parts of the page.
// First the shard blocks: the SHARD KIT that every shard on the page is drawn with, the HERO FIELD,
// DIVIDER D1 and TRANSITION T1.
// Then the page wiring: low-power mode, B decrypt name, E boot lines, G shard field, K dividers,
// heading glitch-in, Skills slots, scroll progress bar, early screenshot decoding,
// no hover effects mid-scroll, HUD nav readout, console message.
// Every effect checks for reduced motion first and, if it's on, shows the finished state at once.

/* ======================================================================
   SHARD KIT v1. Besides the shapes, it hands out speckPattern (last
   line), because the T1 transition paints the divider's grain on canvas.

   Every shard this file draws (hero field, dividers, section
   transition) is one of these six shapes, drawn by one rule.

   Shapes live in "unit" space: the tail tip is at x = 0, the head tip
   at x = 100, the middle line is y = 0, and the shard points right.
   Each is 11 to 20 units wide (5 to 9 times longer than wide): one long,
   nearly straight edge, a sharp shoulder on the other side, two acute
   tips, and one bent or notched edge.
   "inlay" is that shape's thin green sliver, along its upper edge.

   Layering, back to front:
     1. edge   violet copy of the shape, moved down and right by edgeOffset(length)
     2. body   pink
     3. speck  light grain over the body, only when length >= SPECK_FROM
     4. inlay  thin green sliver, only on shards placed with inlay: true (rare)
   "far" shards (small background ones) are plain violet with no edge.

   A placed shard is a plain object:
     { shape: "fang", x: 120, y: 40, len: 160, ang: 0.3, flip: false, inlay: false, far: false }
   x, y: its middle, in px. len: tail tip to head tip, in px.
   ang: how far it's turned, in radians. flip: mirrored across its middle line.
   ====================================================================== */
var SHARD_KIT = (function () {
  "use strict";

  var SHAPES = {
    // broken-glass blade: straight-ish top edge with one slight bend, sharp shoulder low near the tail
    needle:   { pts: [[0, 0], [60, -4], [100, 0], [34, 12]],
                inlay: [[18, 0.8], [35.2, -0.6], [52.3, -2], [70, -0.8], [52.3, 1.4], [35.2, 3.3]] },
    // shoulder near the tail and a small step notched into the lower edge
    notch:    { pts: [[0, 2], [100, -3], [62, 8], [52, 4], [26, 13]],
                inlay: [[16, 3.2], [32.5, 1.6], [49, 0.2], [66, 0.8], [49, 1.7], [32.5, 4.5]] },
    // thin tail, shoulder up near the head, lower edge bent once
    splinter: { pts: [[0, 1], [100, -2], [74, 10], [22, 6]],
                inlay: [[30, 1.8], [46.5, 0.6], [63, 0.3], [80, 0.8], [63, 3.1], [46.5, 2.9]] },
    // lightning kink: thin tail, a step up, then the head
    hook:     { pts: [[0, 6], [50, -3], [58, -13], [100, -10], [62, 3]],
                inlay: [[58, -8.8], [68.6, -10.7], [79.1, -10.5], [90, -9.6], [79.1, -8], [68.6, -7]] },
    // the broadest one, for big shards and the cursor: high shoulder with a notch behind it
    fang:     { pts: [[0, 0], [66, -14], [74, -8], [100, 0], [44, 10]],
                inlay: [[20, -2], [34.5, -5.5], [49, -8.1], [64, -8.4], [49, -2.6], [34.5, -1.3]] },
    // split tail: a V cut into the back end, the two prongs uneven
    dart:     { pts: [[0, -9], [100, 0], [8, 8], [24, 0]],
                inlay: [[32, -3], [47.2, -3.6], [62.4, -2.6], [78, -1], [62.4, -0.7], [47.2, -1]] }
  };

  var COLORS = { body: "#FF2E63", edge: "#7C4DFF", inlay: "#39FF88", speck: "#FFE3EC" };
  var SPECK_FROM = 120; // px: shards this long or longer get the speckle

  // the violet edge: 2px on small shards, growing with length
  function edgeOffset(len) { return Math.max(2, Math.round(len / 40)); }

  // small seeded random generator, so a layout comes out the same on every visit
  function rng(seed) {
    return function () {
      seed = (seed + 0x6D2B79F5) | 0;
      var t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  // one unit point of shard s, moved to its place on the page
  function toPage(s, p) {
    var k = s.len / 100, f = s.flip ? -1 : 1;
    var lx = (p[0] - 50) * k, ly = p[1] * k * f;
    var c = Math.cos(s.ang), n = Math.sin(s.ang);
    return [s.x + lx * c - ly * n, s.y + lx * n + ly * c];
  }
  function pointsAttr(s, list) {
    return list.map(function (p) {
      var q = toPage(s, p);
      return q[0].toFixed(1) + "," + q[1].toFixed(1);
    }).join(" ");
  }

  // the speckle: one 40 x 40 px tile of light grains [x, y, radius, opacity], shared by SVG and canvas
  var SPECK = (function () {
    var r = rng(7), out = [];
    for (var i = 0; i < 60; i++) {
      out.push([Math.round(r() * 400) / 10, Math.round(r() * 400) / 10,
                Math.round((0.35 + r() * 0.6) * 10) / 10, Math.round((0.4 + r() * 0.5) * 100) / 100]);
    }
    return out;
  })();

  // ----- SVG -----
  // put svgDefs(id) once inside the svg's <defs>, then svg(shard, id) for each shard
  function svgDefs(id) {
    return '<pattern id="' + id + '" width="40" height="40" patternUnits="userSpaceOnUse">' +
      SPECK.map(function (d) {
        return '<circle cx="' + d[0] + '" cy="' + d[1] + '" r="' + d[2] + '" fill="' + COLORS.speck + '" fill-opacity="' + d[3] + '"/>';
      }).join("") + "</pattern>";
  }
  function svg(s, speckId) {
    var shape = SHAPES[s.shape], body = pointsAttr(s, shape.pts), off = edgeOffset(s.len), out = "";
    if (s.far) return '<polygon fill="' + COLORS.edge + '" points="' + body + '"/>';
    out += '<polygon fill="' + COLORS.edge + '" transform="translate(' + off + ' ' + off + ')" points="' + body + '"/>';
    out += '<polygon fill="' + COLORS.body + '" points="' + body + '"/>';
    if (s.len >= SPECK_FROM && speckId) out += '<polygon fill="url(#' + speckId + ')" points="' + body + '"/>';
    if (s.inlay) out += '<polygon fill="' + COLORS.inlay + '" points="' + pointsAttr(s, shape.inlay) + '"/>';
    return out;
  }

  // ----- Canvas -----
  // trace adds a shard's outline to the current path. ox, oy shift it on screen (for the edge).
  // m is optional motion for animations: { dx, dy, dr, sx, sy } = extra move, turn, and stretch
  // along (sx) and across (sy) the shard.
  var STILL = { dx: 0, dy: 0, dr: 0, sx: 1, sy: 1 };
  function trace(ctx, s, list, ox, oy, m) {
    m = m || STILL;
    var k = s.len / 100;
    ctx.save();
    ctx.translate(s.x + m.dx + ox, s.y + m.dy + oy);
    ctx.rotate(s.ang + m.dr);
    ctx.scale(k * m.sx, k * m.sy * (s.flip ? -1 : 1));
    ctx.beginPath();
    ctx.moveTo(list[0][0] - 50, list[0][1]);
    for (var i = 1; i < list.length; i++) ctx.lineTo(list[i][0] - 50, list[i][1]); // a plain loop: nothing new is made each frame
    ctx.closePath();
    ctx.restore(); // the path keeps its place; only the transform is undone
  }
  var speckTile = null;
  function speckPattern(ctx) {
    if (!speckTile) {
      speckTile = document.createElement("canvas");
      speckTile.width = speckTile.height = 40;
      var g = speckTile.getContext("2d");
      g.fillStyle = COLORS.speck;
      SPECK.forEach(function (d) {
        g.globalAlpha = d[3];
        g.beginPath(); g.arc(d[0], d[1], d[2], 0, Math.PI * 2); g.fill();
      });
    }
    if (!ctx.__kitSpeck) ctx.__kitSpeck = ctx.createPattern(speckTile, "repeat");
    return ctx.__kitSpeck;
  }
  function draw(ctx, s, m) {
    var shape = SHAPES[s.shape];
    if (s.far) { trace(ctx, s, shape.pts, 0, 0, m); ctx.fillStyle = COLORS.edge; ctx.fill(); return; }
    var off = edgeOffset(s.len);
    trace(ctx, s, shape.pts, off, off, m); ctx.fillStyle = COLORS.edge; ctx.fill();
    trace(ctx, s, shape.pts, 0, 0, m); ctx.fillStyle = COLORS.body; ctx.fill();
    if (s.len >= SPECK_FROM) { ctx.fillStyle = speckPattern(ctx); ctx.fill(); }
    if (s.inlay) { trace(ctx, s, shape.inlay, 0, 0, m); ctx.fillStyle = COLORS.inlay; ctx.fill(); }
  }

  return {
    SHAPES: SHAPES, COLORS: COLORS, SPECK_FROM: SPECK_FROM, edgeOffset: edgeOffset,
    rng: rng, toPage: toPage, svgDefs: svgDefs, svg: svg, trace: trace, draw: draw,
    speckPattern: speckPattern // added for the T1 transition
  };
})();
/* ======================= end of SHARD KIT ======================= */


/* ======================================================================
   HERO FIELD v3: the shard field behind the hero. Uses the SHARD KIT.
   In short: each shard is drawn once into a hidden picture sheet, and
   every frame only copies those pictures to where the shards are now.
   If frames come out slow anyway, it draws fewer pixels, then fewer
   small shards, and at last holds the field still (low-power mode).
   H2's layout, sizes, springs and reactions, with H1's ease-in on load.

   Use:
     var field = HERO_FIELD.create({
       canvas: document.getElementById("shards"),   // fills the hero, behind the text
       stage:  document.getElementById("top"),      // the hero: gets the pointer and touch events
       avoid:  [nameEl, roleEl, bootEl, buttonsEl], // the text the shards keep off, line by line
       isReduced: function () { return matchMedia("(prefers-reduced-motion: reduce)").matches; }
     });
     field.replay();   // run the ease-in again
     field.refresh();  // call after the reduced motion setting changes
     field.toLowPower(); // call when the page turns low-power mode on
   Options also: calm (phones), lowPower (computers drawing without the
   graphics card) and onSlow (called if frames stay slow after stepping
   down, or if the graphics card drops the canvas).

   How a layout is built (the same every visit, from a fixed seed):
     1. 4 or 5 big shards sit on the corners and edges, partly off screen,
        pointing away from the name like a burst. Phones get one in each
        corner, so the bands above and below the text are even on both sides.
     2. A band of medium shards, then many small chips; sizes follow a
        power law (lots of small, few large). Spots are picked at random
        but kept more often near the edges and corners, near the big
        shards' tails, and never on the text. Each new shard must keep a
        gap from the others, so nothing clumps. Then, on screens 768px and
        wider, a second round of medium and small ones fills the band
        between the edges and the text, so the field thins out gradually
        toward the name.
        "The text" here is each line of it (name, each role line, the boot
        block, each row of buttons) with 44px of open space around it, not
        one box around all of it, so the room beside the shorter lines gets
        shards too. On phones it stays one box around all the text.
        Big and medium shards that run off the top or bottom edge cross it
        steeply, so the field looks like it carries on past the edge
        instead of being sliced flat.
     3. Each shard gets a depth z from 0 (far) to 1 (near). Far ones are
        small, plain violet, dimmer and slower; near ones move most.

   How it moves:
     On load (H1): far shards fade in first, near ones last, each easing
     out from a spot pulled slightly toward the name, like a slow push in.
     That pull is cut down per shard so no shard crosses the text, even
     mid ease-in.
     After that (H2): every shard is a springy weight tied to its home.
       target = small drift around home + parallax from the pointer
       force  = spring toward target + push away from the pointer
                + a pull along a fast swipe (fling), which also spins it
     Pushed shards tilt edge on and flash pale pink, and a slow glint
     wave crosses every 9 s. Shards pushed onto the text slide back off.
     The loop takes small fixed steps (120 per second) whatever the
     screen's refresh rate, and stops when the hero is off screen or the
     tab is hidden. While the page is scrolling and less than 30% of the
     hero is on screen, it keeps moving the shards but skips drawing them.
     When only the slow drift is left (pointer still, nothing pushed), it
     runs (moves and draws) 30 frames a second instead of every frame.
     The hero stays empty until the ease-in starts, which waits for the
     web fonts (at most 1 s), so the resting field never flashes first.

   Cost:
     Sprites. Each shard is drawn once, at home, into a hidden "sprite
     sheet" canvas (edge, body, grain and inlay together). Every frame
     only copies those pictures onto the hero canvas with drawImage,
     moved, turned and squashed by one transform. No outlines or grain
     are filled per frame, which was the slow part for the graphics card.
     The sprites are redrawn only when the layout, size or pixel ratio
     changes.
     The canvas is drawn at no more than 1.5 canvas pixels per CSS pixel
     (MAX_DPR), and the soft fades at its bottom and top are erased inside the
     canvas, so the browser never has to mask a large canvas every frame.
     Adaptive quality: after the ease-in it keeps timing its frames. If
     the middle frame time of 60 is over 20 ms, it steps down once: 1
     canvas pixel per CSS pixel, then, if still slow, about 40% fewer
     small chips. It never steps back up. If the middle frame is still
     over 25 ms after a step down, it calls onSlow, and the page switches
     to low-power mode.

   Low-power mode (lowPower returns true): the field moves like it does
   on phones (ease in, hold still, a nudge only on a click or tap, then
   stop) but keeps the laptop layout, at 1 canvas pixel per CSS pixel.
   ====================================================================== */
var HERO_FIELD = (function () {
  "use strict";
  var K = SHARD_KIT;
  var ALL = ["needle", "notch", "splinter", "hook", "fang", "dart"];
  var BIG = ["fang", "notch", "hook", "fang", "needle"];

  // Units: px, seconds.
  var P = {
    spring: 38, zeta: 0.42,       // spring stiffness, and damping (below 1 = snaps back with a little bounce)
    push: 7000, radius: 170,      // pointer push strength and reach
    speedPush: 1, fling: 4,       // extra push from a fast pointer, and pull along a swipe
    torque: 0.0012, rotZeta: 0.35,// how much a push turns a shard, and how bouncy that turn is
    parallax: 12, cam: 9,         // how far near shards slide with the pointer, and how quickly
    drift: 5, period: [8, 13],    // idle drift size and its period range
    spin: 0.035,                  // idle turn, radians
    tiltGain: 0.008,              // shards tilt edge on when pushed and flash a highlight
    sweep: 9,                     // a slow glint wave crosses every 9 s
    density: 1, wall: 3200,       // how many shards, and how hard the text pushes stray ones off
    easeIn: 1.8,                  // H1's ease-in: seconds per shard
    pull: 0.14, turn: 0.25        // H1's ease-in: how far toward the name it starts, and how turned
  };

  // Canvas pixels per CSS pixel, at most. On a sharp (2x) screen the shards are drawn at 1.5x and
  // stretched to fit: a 2x canvas holds 1.78 times as many pixels, and the graphics card has to
  // fill all of them on every frame. 1.5 still looks sharp; 1.25 made the small shards look soft.
  var MAX_DPR = 1.5;

  // The fade over the field's bottom 64px (it used to be a CSS mask on the canvas): how much of
  // the field still shows at each distance from the bottom edge, on a smooth S-curve, so there is
  // no visible line where the fade starts. [px above the bottom, share still showing]
  // In short: an S-shaped fade written as 13 numbers. render() erases with it inside the canvas,
  // because a CSS mask over a big moving canvas is slow.
  var FADE = [[64, 1], [59, .995], [53, .965], [48, .896], [43, .79], [37, .653], [32, .5],
              [27, .347], [21, .21], [16, .104], [11, .035], [5, .005], [0, 0]];
  var FADE_H = 64;
  // The top gets the same S-curve squeezed into 40px, so shards melt into the nav bar instead of
  // being cut flat along it. Shorter than the bottom one, so the top band keeps most of its shards.
  var TOP_FADE_H = 40;

  var SLOW_MS = 20, SAMPLES = 60;      // adaptive quality: step down if the middle of 60 frame times is over 20 ms
  var LOW_MS = 25;                     // still over 25 ms after a step down: switch to low-power mode
  var SHEET_W = 2048, SHEET_MAX = 4096; // sprite sheet width, and the most height one sheet gets

  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function outCubic(t) { t = clamp(t, 0, 1); var u = 1 - t; return 1 - u * u * u; }
  // the smallest box {l, r, t, b} around a list of boxes
  function union(list) {
    var u = { l: Infinity, r: -Infinity, t: Infinity, b: -Infinity };
    list.forEach(function (b) {
      u.l = Math.min(u.l, b.l); u.r = Math.max(u.r, b.r); u.t = Math.min(u.t, b.t); u.b = Math.max(u.b, b.b);
    });
    return u;
  }

  // distance from (x, y) to the long middle line of shard s (tail tip to head tip)
  function axisDist(x, y, s) {
    var a = K.toPage(s, [0, 0]), b = K.toPage(s, [100, 0]);
    var vx = b[0] - a[0], vy = b[1] - a[1], wx = x - a[0], wy = y - a[1];
    var t = clamp((wx * vx + wy * vy) / (vx * vx + vy * vy), 0, 1);
    return Math.hypot(wx - vx * t, wy - vy * t);
  }

  // ---------- 1. Composition ----------
  // boxes: the text in canvas px, one {l, r, t, b} per line of text. Returns the shards, far to near.
  function compose(W, H, boxes, seed, calm) {
    var r = K.rng(seed), out = [];
    function rnd(a, b) { return a + (b - a) * r(); }
    function pick(list) { return list[Math.floor(r() * list.length)]; }
    // bounded power law: many values near lo, few near hi
    function power(lo, hi, a) { return lo * Math.pow(1 - r() * (1 - Math.pow(lo / hi, a)), -1 / a); }

    var phone = W < 640, minSide = Math.min(W, H), A = W * H;
    var pad = phone ? 24 : 44; // open space kept around the text
    var box = union(boxes);    // one box around all the text
    // The keep-out boxes. On laptops each line keeps its own open space, so the empty room beside
    // the shorter lines (boot lines, buttons, the end of the role line) can hold shards too.
    // On phones the text fills the width anyway, so it stays one box around all of it.
    var keep = (phone ? [box] : boxes).map(function (b) {
      return { l: b.l - pad, r: b.r + pad, t: b.t - pad, b: b.b + pad };
    });
    var fx = (box.l + box.r) / 2, fy = (box.t + box.b) / 2; // the burst comes from the name

    function inBox(x, y) {
      for (var i = 0; i < keep.length; i++) {
        var k = keep[i];
        if (x > k.l && x < k.r && y > k.t && y < k.b) return true;
      }
      return false;
    }
    // how far (x, y) is from the nearest keep-out box, 0 inside one
    function gap(x, y) {
      var best = Infinity;
      for (var i = 0; i < keep.length; i++) {
        var k = keep[i];
        best = Math.min(best, Math.hypot(Math.max(k.l - x, 0, x - k.r), Math.max(k.t - y, 0, y - k.b)));
      }
      return best;
    }
    // true if no part of the shard's outline touches the text box
    function clear(s) {
      var pts = K.SHAPES[s.shape].pts, n = pts.length, steps = Math.max(1, Math.ceil(s.len / 24));
      for (var i = 0; i < n; i++) {
        var a = K.toPage(s, pts[i]), b = K.toPage(s, pts[(i + 1) % n]);
        for (var j = 0; j < steps; j++) {
          var u = j / steps;
          if (inBox(a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u)) return false;
        }
      }
      return !inBox(s.x, s.y);
    }
    function radial(x, y) { return Math.atan2(y - fy, x - fx); }

    var bigN = W < 1280 ? 4 : 5;
    var bigBase = Math.min(H * 0.78, W * (phone ? 0.68 : 0.42));
    var medMin = phone ? 30 : 44, medMax = Math.max(medMin * 1.8, bigBase * 0.5); // medium shard sizes

    // Laptops: a big or medium shard that runs off the top or bottom of the hero must cross that
    // edge steeply (at least 35 degrees from flat), so it looks like it carries on past the edge.
    // One lying along the edge would be sliced lengthwise, which reads as a flat crop.
    // Small chips and phones: no limit.
    function edgeOk(s) {
      if (phone || s.len < medMin || Math.abs(Math.sin(s.ang)) >= 0.57) return true;
      var pts = K.SHAPES[s.shape].pts;
      for (var i = 0; i < pts.length; i++) {
        var y = K.toPage(s, pts[i])[1];
        if (y < 0 || y > H) return false;
      }
      return true;
    }

    // big shards: corners and edge middles, farthest from the name first.
    // Phones: one in each corner, so the bands above and below the text both carry shards on both
    // sides, with the bottom two set higher so the bottom fade doesn't erase them.
    var spots = (phone ? [[0.05, 0.06], [0.95, 0.07], [0.94, 0.88], [0.06, 0.88]]
                       : [[0.05, 0.06], [0.95, 0.07], [0.94, 0.94], [0.06, 0.95], [0.5, 0.02], [1, 0.5], [0.52, 0.99], [0, 0.5]])
      .map(function (p) {
        var x = p[0] * W, y = p[1] * H;
        return { x: x, y: y, score: Math.hypot((x - fx) / W, (y - fy) / H) + r() * 0.35 };
      })
      .sort(function (a, b) { return b.score - a.score; });
    var bigs = [];
    for (var i = 0; i < spots.length && bigs.length < bigN; i++) {
      var sp = spots[i];
      // keep big shards apart (measured as a share of the box, so wide screens still get all four corners)
      if (bigs.some(function (b) { return Math.hypot((b.ax - sp.x) / W, (b.ay - sp.y) / H) < 0.32; })) continue;
      var len = bigBase * (bigs.length === 0 ? 1 : rnd(0.62, 0.9));
      // up to 40 tries: turn it a little, slide it out a little, shrink it a little, until it clears the text
      for (var k = 0; k < 40; k++) {
        var ang = radial(sp.x, sp.y) + rnd(-0.5, 0.5);
        var push = len * rnd(0.05, 0.3);
        var s = { shape: pick(BIG), x: sp.x + Math.cos(ang) * push, y: sp.y + Math.sin(ang) * push, len: len, ang: ang,
                  flip: r() < 0.5, inlay: bigs.length === 1, far: false, big: true, z: rnd(0.9, 1), ax: sp.x, ay: sp.y };
        var m = len * 0.2; // at least part of it must stay on screen
        if (s.x > -m && s.x < W + m && s.y > -m && s.y < H + m && clear(s) && edgeOk(s)) { bigs.push(s); out.push(s); break; }
        len *= 0.97;
      }
    }

    // how welcome a shard is at (x, y): more near the edges, corners and big shards, none on the text
    function density(x, y) {
      var away = Math.min(1, gap(x, y) / (minSide * 0.5));
      var edge = clamp(1 - Math.min(x, W - x, y, H - y) / (minSide * 0.42), 0, 1);
      var near = 0;
      bigs.forEach(function (b) {
        var d = axisDist(x, y, b), reach = b.len * 0.55;
        if (d < reach) near = Math.max(near, 0.5 * (1 - d / reach));
      });
      return 0.03 + 0.42 * Math.sqrt(away) + 0.45 * edge * edge + near;
    }
    // true if s would sit too close to a shard already placed
    function crowded(s) {
      for (var i = 0; i < out.length; i++) {
        var o = out[i];
        if (o.big) { if (axisDist(s.x, s.y, o) < o.len * 0.11 + s.len * 0.35) return true; continue; }
        var need = (s.len + o.len) * (o.far === s.far ? 0.36 : 0.18); // far and near can overlap a little
        if (Math.hypot(s.x - o.x, s.y - o.y) < need) return true;
      }
      return false;
    }
    // the band between the text and the screen edges: rises just outside the open space around
    // the text and fades out toward the edges, so the field fills in toward the middle
    function band(x, y) {
      var away = gap(x, y) / (minSide * 0.5);                     // 0 right at the open space
      var edge = Math.min(x, W - x, y, H - y) / (minSide * 0.42); // 0 at the screen edge
      return 0.8 * clamp(away / 0.12, 0, 1) * clamp(edge, 0, 1);
    }
    // welcome(x, y) says how likely a shard is to be kept at (x, y): density or band
    function scatter(count, lo, hi, a, zOf, inlayChance, welcome) {
      for (var tries = 0, placed = 0; placed < count && tries < count * 60; tries++) {
        var x = rnd(-0.03, 1.03) * W, y = rnd(-0.03, 1.03) * H;
        if (r() > welcome(x, y)) continue;
        var len = power(lo, hi, a), z = clamp(zOf((len - lo) / (hi - lo)), 0, 1);
        // most point away from the name; one in five lies across the burst
        var ang = radial(x, y) + (r() < 0.2 ? Math.PI / 2 : 0) + rnd(-0.5, 0.5);
        var s = { shape: pick(ALL), x: x, y: y, len: len, ang: ang, flip: r() < 0.5,
                  inlay: len >= 40 && r() < inlayChance, far: z < 0.3, big: false, z: z };
        if (!clear(s) || !edgeOk(s) || crowded(s)) continue;
        out.push(s); placed++;
      }
    }
    function medZ(t) { return 0.45 + 0.5 * t + rnd(-0.08, 0.08); }
    function smallZ(t) { return 0.1 + 0.55 * t + rnd(-0.15, 0.15); }
    // medium, then small shards, mostly toward the edges and around the big ones
    scatter(Math.round(clamp(A / 38000, 10, 36) * P.density), medMin, medMax, 1.6, medZ, 0.1, density);
    // (laptops get a few fewer here and more in the band below, so the middle isn't empty)
    var smallN = phone ? clamp(A / 6000, 55, 180) : clamp(A / 7000, 55, 150);
    scatter(Math.round(smallN * P.density), phone ? 8 : 10, medMin, 1.4, smallZ, 0, density);
    // then extra medium and small ones in the band between the edges and the text.
    // Laptop-size screens and up only (768px+): on phones the field stays as light as it was.
    if (W >= 768) {
      scatter(Math.round(clamp(A / 60000, 8, 30) * P.density), medMin, medMax * 0.7, 1.6, medZ, 0.1, band);
      scatter(Math.round(clamp(A / 18000, 24, 120) * P.density), 10, medMin, 1.4, smallZ, 0, band);
    }
    // the small chips (shorter than the medium ones): the adaptive quality may leave some out
    out.forEach(function (s) { s.chip = !s.big && s.len < medMin; });

    // phones: the strip under the buttons gets fewer and smaller shards
    if (calm) {
      out = out.filter(function (s) {
        if (s.y < box.b) return true;              // beside or above the text: unchanged
        if (s.big) { s.len *= 0.55; return true; }  // the big corner shards stay, smaller
        s.len *= 0.8;
        return r() < 0.45;                          // keep about half of the rest
      });
    }

    // motion settings for each shard
    var maxLen = 0;
    out.forEach(function (s) { maxLen = Math.max(maxLen, s.len); });
    out.forEach(function (s) {
      var a = radial(s.x, s.y);
      s.ux = Math.cos(a); s.uy = Math.sin(a);                    // outward from the name
      s.mass = clamp(Math.pow(s.len / 40, 0.7), 0.6, 6);         // big shards are heavy
      s.depth = 0.12 + Math.pow(s.z, 1.5);                       // how much parallax it gets
      s.w = (Math.PI * 2 / rnd(P.period[0], P.period[1])) * (0.5 + 0.5 * s.z); // far ones drift slower
      s.ph = rnd(0, Math.PI * 2);
      s.sgn = r() < 0.5 ? -1 : 1;
      s.size = s.len / maxLen;
      s.alpha = s.far ? 0.5 + s.z : Math.min(1, 0.62 + s.z * 0.5); // far ones dimmer
    });
    out.sort(function (a, b) { return a.z - b.z; }); // draw far first
    return { shards: out, keep: keep, fx: fx, fy: fy, clear: clear };
  }

  // ---------- 2. The live field ----------
  function create(o) {
    var canvas = o.canvas, stage = o.stage || canvas.parentNode, ctx = canvas.getContext("2d");
    var reduced = o.isReduced || function () { return window.matchMedia("(prefers-reduced-motion: reduce)").matches; };
    var seed = o.seed || 2026;
    var calm = o.calm || function () { return false; }; // phones: hold still after the ease-in
    var lowPower = o.lowPower || function () { return false; }; // no graphics card: move like on phones
    function hold() { return calm() || lowPower(); }    // ease in, then hold still; nudge only on a tap
    var W = 0, H = 0, dpr = 1, comp = { shards: [], keep: [], fx: 0, fy: 0, clear: null };
    var text = [];      // the text's own boxes, without the open space around them
    var ptr = { x: 0, y: 0, nx: 0, ny: 0, vx: 0, vy: 0, t: 0, on: false, pulse: 0 };
    var cam = { x: 0, y: 0, vx: 0, vy: 0 };
    var clock = 0, introT = 0, introOn = false, introEnd = 0, started = false;
    var visible = false, raf = 0, last = 0;
    var idle = 0;       // the 25 ms timer between frames while only the slow drift is left
    var shown = 0;      // how much of the hero is on screen, 0 to 1 (from the IntersectionObserver below)
    var scrolledAt = 0; // when the page last scrolled, in ms
    var fade = null, topFade = null; // the bottom and top fades' gradients, made once per layout
    var sheets = [];    // the sprite sheets: hidden canvases holding every shard's pictures
    var cap = MAX_DPR;  // canvas pixels per CSS pixel, at most (adaptive quality can drop it to 1)
    var thin = false;   // true once adaptive quality has left out some of the small chips
    var stepped = false; // true once adaptive quality has stepped down at least once
    var seenDpr = 0;    // the screen's pixel ratio the sprites were made for
    var fast = false;   // true while some shard moves faster than the idle drift
    var lastTick = 0, drewLast = false, times = []; // the last frame's time, and the frame time check
    var lastSig = "";   // the size and text boxes of the last layout, to skip layouts that change nothing
    var fontsIn = !document.fonts; // true once the web fonts are in (or the browser can't tell us)

    function still() {
      introOn = false;
      cam.x = cam.y = cam.vx = cam.vy = 0;
      comp.shards.forEach(function (s) { s.px = s.py = s.vx = s.vy = s.pr = s.vr = s.tilt = s.vt = 0; });
    }

    // The boxes the text in el really covers, one per line, in canvas px (c: the canvas's box).
    // A Range gives the boxes of the text itself, not the full-width block around it, so a short
    // line leaves the space beside it open. Boxes that overlap from top to bottom (the parts of one
    // line, or all the rows of the boot block) merge into one. The name's hidden screen reader copy
    // counts too: its text has the name's final width even while the visible copy scrambles.
    function lineBoxes(el, c) {
      var range = document.createRange();
      range.selectNodeContents(el);
      var rects = Array.prototype.slice.call(range.getClientRects())
        .filter(function (q) { return q.width > 1 && q.height > 1; }) // skips the 1px box around that hidden copy
        .sort(function (a, b) { return a.top - b.top; });
      var lines = [];
      rects.forEach(function (q) {
        var b = { l: q.left - c.left, r: q.right - c.left, t: q.top - c.top, b: q.bottom - c.top };
        var m = lines[lines.length - 1];
        if (m && b.t < m.b) { m.l = Math.min(m.l, b.l); m.r = Math.max(m.r, b.r); m.b = Math.max(m.b, b.b); }
        else lines.push(b);
      });
      return lines;
    }

    function layout() {
      var c = canvas.getBoundingClientRect();
      if (!c.width || !c.height) return;
      var blocks = [], lines = [];
      (o.avoid || []).forEach(function (el) {
        var b = el.getBoundingClientRect();
        if (!b.width) return;
        blocks.push({ l: b.left - c.left, r: b.right - c.left, t: b.top - c.top, b: b.bottom - c.top });
        lines = lines.concat(lineBoxes(el, c));
      });
      // phones keep one box around all the text blocks, as before; laptops get a box per line
      var boxes = c.width < 640 ? [union(blocks)] : lines;
      if (!blocks.length || !lines.length) boxes = [{ l: c.width / 2, r: c.width / 2, t: c.height / 2, b: c.height / 2 }];
      // nothing moved (say a resize watcher fired for the first time): keep the field as it is
      var sig = c.width + "x" + c.height + ":" + JSON.stringify(boxes);
      if (sig === lastSig) return;
      lastSig = sig;
      var easing = introOn; // a new layout stops the ease-in, so note whether it was playing
      W = c.width; H = c.height; text = boxes;
      fade = fadeGradient(H - FADE_H, H);  // bottom: nothing erased at H - 64, all of it at H
      topFade = fadeGradient(TOP_FADE_H, 0); // top: the same curve upside down, all erased at 0
      comp = compose(W, H, boxes, seed, calm());
      if (thin) thinOut();
      still();
      setScale();
      if (easing && !reduced()) startIntro(); // it was easing in: start it over on the new layout
      render();
    }

    // a fade as a gradient of how much to erase (1 minus how much still shows), running from
    // y "from" (nothing erased) to y "to" (all erased), on FADE's S-curve
    function fadeGradient(from, to) {
      var g = ctx.createLinearGradient(0, from, 0, to);
      FADE.forEach(function (f) { g.addColorStop(1 - f[0] / FADE_H, "rgba(0, 0, 0, " + (1 - f[1]) + ")"); });
      return g;
    }

    // size the canvas for the screen's pixel ratio (at most cap) and make the sprites to match
    function setScale() {
      seenDpr = window.devicePixelRatio || 1;
      dpr = Math.min(lowPower() ? 1 : cap, seenDpr); // low-power mode: 1 canvas pixel per CSS pixel
      canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
      makeSprites();
      times = []; // start the frame time check over at the new size
    }

    // leave out about 40% of the small chips, picked by a fixed seed so it's the same ones every time
    function thinOut() {
      var r = K.rng(seed + 1);
      comp.shards = comp.shards.filter(function (s) { return !s.chip || r() >= 0.4; });
    }

    // adaptive quality: frames are slow, so draw fewer canvas pixels first, then fewer chips.
    // It never steps back up.
    function stepDown() {
      if (cap > 1 && (window.devicePixelRatio || 1) > 1) cap = 1;
      else if (!thin) { thin = true; thinOut(); }
      else return; // already as light as it goes while still looking like the same field
      stepped = true;
      setScale();
    }

    // ---------- Sprites ----------
    // Each shard is drawn once, at home, into a hidden sprite sheet: its full look ("main": violet
    // edge, pink body, grain, green inlay), and for near shards two plain outlines, "sil" in violet
    // (the wider edge while it tilts) and "flash" in pale pink (the glint). Its opacity is baked in,
    // so a resting shard copied onto the hero looks exactly as if it were drawn there layer by layer.
    function makeSprites() {
      var all = [];
      comp.shards.forEach(function (s) {
        // the shard's box on the hero canvas, in canvas pixels, with room for its violet edge
        var off = s.far ? 0 : K.edgeOffset(s.len), l = Infinity, t = Infinity, r = -Infinity, b = -Infinity;
        K.SHAPES[s.shape].pts.forEach(function (p) {
          var q = K.toPage(s, p);
          l = Math.min(l, q[0]); t = Math.min(t, q[1]); r = Math.max(r, q[0] + off); b = Math.max(b, q[1] + off);
        });
        var ox = Math.floor(l * dpr) - 2, oy = Math.floor(t * dpr) - 2; // 2px of clear border all round
        var w = Math.ceil(r * dpr) + 2 - ox, h = Math.ceil(b * dpr) + 2 - oy;
        s.sprite = {};
        (s.far ? ["main"] : ["main", "sil", "flash"]).forEach(function (kind) {
          // qx, qy: the sprite's corner measured from the shard's middle, in canvas pixels
          var sp = { kind: kind, s: s, w: w, h: h, ox: ox, oy: oy, qx: ox - s.x * dpr, qy: oy - s.y * dpr };
          s.sprite[kind] = sp; all.push(sp);
        });
      });

      // pack them: tallest first, in rows from left to right, and a new sheet when one is full
      all.sort(function (a, b) { return b.h - a.h; });
      var sheetW = SHEET_W, pages = [], x = 0, y = 0, rowH = 0;
      all.forEach(function (sp) { sheetW = Math.max(sheetW, sp.w); });
      all.forEach(function (sp) {
        if (x + sp.w > sheetW) { x = 0; y += rowH; rowH = 0; }
        if (!pages.length || y + sp.h > SHEET_MAX) { pages.push({ list: [], h: 0 }); x = y = rowH = 0; }
        var pg = pages[pages.length - 1];
        sp.sx = x; sp.sy = y; x += sp.w; rowH = Math.max(rowH, sp.h);
        pg.h = Math.max(pg.h, y + sp.h); pg.list.push(sp);
      });

      // draw them
      sheets.forEach(function (c) { c.width = c.height = 0; }); // let go of the old sheets' memory
      sheets = pages.map(function (pg) {
        var c = document.createElement("canvas");
        c.width = sheetW; c.height = pg.h;
        var g = c.getContext("2d");
        pg.list.forEach(function (sp) {
          var s = sp.s;
          sp.sheet = c;
          // hero canvas pixel (ox, oy) lands on the slot's corner (sx, sy)
          g.setTransform(dpr, 0, 0, dpr, sp.sx - sp.ox, sp.sy - sp.oy);
          g.globalAlpha = s.alpha;
          if (sp.kind === "main") K.draw(g, s);
          else {
            K.trace(g, s, K.SHAPES[s.shape].pts, 0, 0);
            g.fillStyle = sp.kind === "sil" ? K.COLORS.edge : K.COLORS.speck; g.fill();
          }
        });
        return c;
      });
    }

    // true if shard s, pulled toward the name by f and turned by t, stays off the text
    // (checked at the start of its ease-in and at two points on the way out)
    function pullClear(s, f, t) {
      for (var q = 1; q > 0.2; q -= 0.35) {
        var probe = { shape: s.shape, len: s.len, flip: s.flip, ang: s.ang + t * q,
                      x: s.x + (comp.fx - s.x) * f * q, y: s.y + (comp.fy - s.y) * f * q };
        if (!comp.clear(probe)) return false;
      }
      return true;
    }

    // H1's ease-in: far layer first, near layer last
    function startIntro() {
      introT = 0; introOn = true; introEnd = 0;
      comp.shards.forEach(function (s) {
        s.px = s.py = s.vx = s.vy = s.pr = s.vr = s.tilt = s.vt = 0;
        s.wait = s.z * 0.5;
        introEnd = Math.max(introEnd, s.wait + P.easeIn);
        var f = P.pull * (0.35 + s.z), t = P.turn * s.sgn;
        for (var k = 0; k < 6 && !pullClear(s, f, t); k++) { f *= 0.6; t *= 0.6; }
        if (!pullClear(s, f, t)) f = t = 0;
        s.pull = f; s.turn = t;
      });
    }

    // one small time step of h seconds
    function sim(h) {
      clock += h;
      var holding = hold(); // phones and low-power mode: no idle drift, turn or glint wave
      if (introOn) { introT += h; if (introT > introEnd) introOn = false; }
      ptr.pulse = Math.max(0, ptr.pulse - h);
      var decay = Math.exp(-h * 7); ptr.vx *= decay; ptr.vy *= decay;

      // the camera eases toward the pointer; near shards slide most (parallax)
      var ck = P.cam * P.cam, cc = 2 * P.cam;
      cam.vx += (ck * ((ptr.on ? ptr.nx : 0) - cam.x) - cc * cam.vx) * h; cam.x += cam.vx * h;
      cam.vy += (ck * ((ptr.on ? ptr.ny : 0) - cam.y) - cc * cam.vy) * h; cam.y += cam.vy * h;

      var k = P.spring, c = 2 * Math.sqrt(k) * P.zeta, kr = 10, cr = 2 * Math.sqrt(kr) * P.rotZeta;
      var speed = Math.hypot(ptr.vx, ptr.vy);
      var boost = (1 + P.speedPush * Math.min(2, speed / 900)) * (1 + 1.6 * ptr.pulse / 0.35);
      var active = ptr.on || ptr.pulse > 0;
      var reach = P.radius * (W < 640 ? 0.75 : 1);
      var keep = comp.keep;
      // the glint wave: a soft band moving left to right
      var wave = -1;
      if (P.sweep && !introOn && !holding) { var wp = (clock % P.sweep) / 2.4; if (wp < 1) wave = -0.15 + wp * 1.3; }

      var list = comp.shards;
      fast = false;
      for (var i = 0; i < list.length; i++) {
        var s = list[i];
        if (introOn && introT < s.wait) continue;
        var ph = clock * s.w + s.ph, amp = (holding ? 0 : P.drift) * (0.35 + 0.65 * s.z);
        var sn = Math.sin(ph), cs = Math.cos(ph * 0.71 + 1.3);
        var gx = s.ux * amp * sn - s.uy * amp * 0.45 * cs - cam.x * P.parallax * s.depth;
        var gy = s.uy * amp * sn + s.ux * amp * 0.45 * cs - cam.y * P.parallax * 0.7 * s.depth;
        var ax = k * (gx - s.px) - c * s.vx, ay = k * (gy - s.py) - c * s.vy;
        var ar = kr * ((holding ? 0 : P.spin) * (0.4 + 0.6 * s.z) * Math.sin(ph * 0.8 + s.ph) - s.pr) - cr * s.vr;
        var tf = 0, X = s.x + s.px, Y = s.y + s.py;

        if (active) {
          var dx = X - ptr.x, dy = Y - ptr.y, d = Math.hypot(dx, dy) || 1, Rr = reach + s.len * 0.22;
          if (d < Rr) {
            var q = 1 - d / Rr, f = P.push * q * q * boost * (0.35 + 0.65 * s.z) / s.mass;
            var nx = dx / d, ny = dy / d;
            ax += nx * f; ay += ny * f;
            ax += ptr.vx * q * P.fling / s.mass; ay += ptr.vy * q * P.fling / s.mass;
            var cross = Math.cos(s.ang + s.pr) * ny - Math.sin(s.ang + s.pr) * nx; // push across the shard turns it
            ar += cross * f * P.torque;
            tf = (cross >= 0 ? 1 : -1) * f * P.tiltGain;
          }
        }
        // loose shards that get pushed onto the text slide back off it, out the nearest side
        for (var j = 0; j < keep.length && !s.big; j++) {
          var B = keep[j];
          if (X > B.l && X < B.r && Y > B.t && Y < B.b) {
            var el = X - B.l, er = B.r - X, et = Y - B.t, eb = B.b - Y, m = Math.min(el, er, et, eb), w = P.wall * Math.min(1, m / 30);
            if (m === el) ax -= w; else if (m === er) ax += w; else if (m === et) ay -= w; else ay += w;
            break;
          }
        }
        s.vx += ax * h; s.vy += ay * h; s.px += s.vx * h; s.py += s.vy * h;
        s.vr += ar * h; s.pr += s.vr * h;
        if (s.vx * s.vx + s.vy * s.vy > 400) fast = true; // over 20 px/s: the idle drift stays under 5

        // tilt: pushed shards turn edge on; the glint wave tips the near ones as it passes
        var gt = 0;
        if (wave > -1 && s.z > 0.4) {
          var wd = Math.abs((s.x / W) * 0.75 + (s.y / H) * 0.25 - wave);
          if (wd < 0.08) gt = 0.85 * (1 - wd / 0.08) * s.sgn;
        }
        s.vt += (70 * (gt - s.tilt) - 2 * Math.sqrt(70) * 0.2 * s.vt + tf) * h;
        s.tilt = clamp(s.tilt + s.vt * h, -1.35, 1.35);
      }
    }

    // copy one sprite onto the hero canvas, with the transform already set
    function put(sp) { ctx.drawImage(sp.sheet, sp.sx, sp.sy, sp.w, sp.h, sp.qx, sp.qy, sp.w, sp.h); }

    function render() {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, W, H);
      // before the ease-in has started the hero stays empty, so the resting field never flashes
      // first (under reduced motion there is no ease-in: the still field shows at once)
      if (!started && !reduced()) return;
      var list = comp.shards;
      for (var i = 0; i < list.length; i++) {
        var s = list[i], a = 1, mdx = 0, mdy = 0, mdr = 0; // a: opacity on top of the one baked into the sprite
        if (introOn) { // fade in while easing out from the pulled-in spot: a slow push in
          var t = (introT - s.wait) / P.easeIn;
          if (t <= 0) continue;
          var e = outCubic(t), q = 1 - e;
          a = e;
          mdx = (comp.fx - s.x) * s.pull * q; mdy = (comp.fy - s.y) * s.pull * q; mdr = s.turn * q;
        }
        var tl = s.tilt || 0, side = Math.abs(Math.sin(tl));
        var sy = Math.max(0.22, Math.abs(Math.cos(tl))); // tilting edge on makes it narrower

        // The sprite shows the shard at home. This transform takes it to where it is now: turned
        // by the extra angle and squashed by sy across its length (A, B, C, D = rotate to now,
        // squash, unrotate from home), with its middle moved to (X, Y). In canvas pixels.
        var A = 1, B = 0, C = 0, D = 1;
        if (s.pr + mdr !== 0 || sy !== 1) {
          var ang = s.ang + s.pr + mdr, ct = Math.cos(ang), st = Math.sin(ang), ca = Math.cos(s.ang), sa = Math.sin(s.ang);
          A = ct * ca + st * sy * sa; B = st * ca - ct * sy * sa;
          C = ct * sa - st * sy * ca; D = st * sa + ct * sy * ca;
        }
        var X = (s.x + s.px + mdx) * dpr, Y = (s.y + s.py + mdy) * dpr;

        ctx.globalAlpha = a;
        if (side > 0.02 && !s.far) { // the violet edge shows more as it tilts
          var off = K.edgeOffset(s.len) * (1 + 1.3 * side) * dpr;
          ctx.setTransform(A, B, C, D, X + off, Y + off); put(s.sprite.sil);
        }
        ctx.setTransform(A, B, C, D, X, Y); put(s.sprite.main);
        var glint = clamp((side - 0.28) / 0.55, 0, 1);
        if (glint > 0.01 && !s.far) { // flat glass catches the light all at once
          ctx.globalAlpha = a * glint * 0.9; put(s.sprite.flash);
        }
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.globalAlpha = 1;
      // then erase the text's boxes, so even a shard flung hard at the text never shows on it.
      // (Erasing a few boxes is much cheaper for the graphics card than clipping every shard to
      // "the canvas minus the boxes", which is what this used to do.)
      text.forEach(function (b) { ctx.clearRect(b.l, b.t, b.r - b.l, b.b - b.t); });
      // and fade out the bottom 64px and the top 40px: "destination-out" erases what's already
      // drawn, by as much as the gradient says at each height
      ctx.globalCompositeOperation = "destination-out";
      ctx.fillStyle = fade;
      ctx.fillRect(0, H - FADE_H, W, FADE_H);
      ctx.fillStyle = topFade;
      ctx.fillRect(0, 0, W, TOP_FADE_H);
      ctx.globalCompositeOperation = "source-over";
    }

    // true once every shard is back home and still
    function settled() {
      var list = comp.shards;
      for (var i = 0; i < list.length; i++) {
        var s = list[i];
        if (Math.abs(s.px) + Math.abs(s.py) + 0.1 * (Math.abs(s.vx) + Math.abs(s.vy)) > 0.08) return false;
        if (Math.abs(s.pr) + Math.abs(s.tilt) + 0.05 * (Math.abs(s.vr) + Math.abs(s.vt)) > 0.004) return false;
      }
      return true;
    }

    // adaptive quality: gap is how long the frame after a drawn one took, in ms. Every 60 of
    // them, if the middle one is over 20 ms, step down. If it's still over 25 ms after a step
    // down, tell the page (onSlow), which turns on low-power mode.
    function checkPace(gap) {
      times.push(gap);
      if (times.length < SAMPLES) return;
      times.sort(function (a, b) { return a - b; });
      var middle = times[SAMPLES / 2];
      times = [];
      if (middle > LOW_MS && stepped) quiet();
      else if (middle > SLOW_MS) stepDown();
    }

    // ask the page for low-power mode (it then calls toLowPower below)
    function quiet() { if (o.onSlow && !lowPower()) o.onSlow(); }
    // low-power mode just turned on: hold still at 1 canvas pixel per CSS pixel
    function toLowPower() {
      offPtr();     // let go of the pointer, so the shards can settle and the loop can stop
      setScale();   // 1 canvas pixel per CSS pixel
      render();
      run();
    }

    function frame(now) {
      raf = 0;
      // the frame time check: how long the frame after a busy drawn one took
      var gap = lastTick ? now - lastTick : 0;
      lastTick = now;
      if (drewLast && !introOn && !lowPower() && gap > 0 && gap < 250) checkPace(gap); // skip hiccups like a tab switch
      drewLast = false;
      var dt = last ? Math.min(0.05, (now - last) / 1000) : 1 / 60; // a long pause never makes a jump
      last = now;
      if ((window.devicePixelRatio || 1) !== seenDpr) setScale(); // moved to a screen with another pixel ratio
      var n = Math.ceil(dt * 120 - 1e-6), h = dt / n;
      for (var i = 0; i < n; i++) sim(h);
      // mid-scroll with most of the hero gone: keep the motion going, but don't spend a frame drawing it
      var drawn = !(shown < 0.3 && now - scrolledAt < 150);
      if (drawn) render();
      // phones and low-power mode: once everything is at rest, draw one exact still frame and stop the loop
      if (hold() && !introOn && ptr.pulse <= 0 && settled()) { still(); render(); return; }
      // Busy (ease-in, pointer moving, shards pushed): the next frame comes at the screen's full rate.
      // Only the slow drift left: it moves about 0.1 px a frame, so 30 frames a second look the same
      // as 60 or 120. So the next frame waits 25 ms first, and the page does no work in between.
      var busy = introOn || fast || ptr.pulse > 0 || (ptr.on && now - ptr.t < 400);
      if (busy) { raf = requestAnimationFrame(frame); drewLast = drawn; }
      else idle = setTimeout(wake, 25);
    }
    // ask for the next frame now (from the 25 ms wait, or early when the pointer moves)
    function wake() {
      clearTimeout(idle); idle = 0;
      if (!raf) raf = requestAnimationFrame(frame);
    }
    function run() {
      cancelAnimationFrame(raf); clearTimeout(idle); raf = idle = 0; last = lastTick = 0;
      if (reduced()) { still(); render(); return; } // one still frame
      if (visible && !document.hidden) raf = requestAnimationFrame(frame);
    }

    // pointer, pen and touch
    function setPtr(e) {
      var c = canvas.getBoundingClientRect(), x = e.clientX - c.left, y = e.clientY - c.top, now = performance.now();
      if (ptr.on && ptr.t) {
        var dt = Math.max(8, now - ptr.t);
        ptr.vx = ptr.vx * 0.5 + (x - ptr.x) / dt * 500; ptr.vy = ptr.vy * 0.5 + (y - ptr.y) / dt * 500;
      }
      ptr.x = x; ptr.y = y; ptr.t = now; ptr.on = true;
      ptr.nx = clamp(x / W * 2 - 1, -1, 1); ptr.ny = clamp(y / H * 2 - 1, -1, 1);
      if (idle) wake(); // the loop was waiting out an idle pause: react on the next frame
    }
    function offPtr() { ptr.on = false; ptr.t = 0; }
    stage.addEventListener("pointermove", function (e) { if (!hold()) setPtr(e); }); // phones and low-power: shards don't follow the pointer
    stage.addEventListener("pointerdown", function (e) {
      setPtr(e); ptr.pulse = 0.35; // a tap gives a quick push
      if (hold()) { ptr.on = false; run(); } // phones and low-power: only that push, and wake the loop for it
    });
    stage.addEventListener("pointerup", function (e) { if (e.pointerType !== "mouse") offPtr(); });
    stage.addEventListener("pointerleave", offPtr);
    stage.addEventListener("pointercancel", offPtr);

    // The graphics card can drop the canvas (a driver crash). Go to low-power mode at once, so a
    // crash can't happen again and again, and redraw when the browser hands the canvas back.
    canvas.addEventListener("contextlost", quiet);
    canvas.addEventListener("contextrestored", function () { setScale(); render(); run(); });

    // new layout when the hero or the text changes size (fonts loading, rotating a phone)
    var queued = false;
    function queueLayout() {
      if (queued) return;
      queued = true;
      requestAnimationFrame(function () { queued = false; layout(); });
    }
    var watch = new ResizeObserver(queueLayout);
    watch.observe(canvas);
    (o.avoid || []).forEach(function (el) { watch.observe(el); });

    // The ease-in starts once the hero is on screen and the web fonts are in, so the text boxes it
    // keeps off are final and no new layout restarts it halfway. If the fonts take longer than
    // 1 s, it starts anyway (a late font then lays out again and starts the ease-in over).
    function begin() {
      if (started || !visible || !fontsIn) return;
      started = true;
      if (!reduced()) startIntro();
      run();
    }
    if (document.fonts) {
      // asking for fonts.ready makes the browser lay out the whole page right then, so it waits
      // for the first frame instead of holding up the page while it loads
      requestAnimationFrame(function () {
        document.fonts.ready.then(function () {
          requestAnimationFrame(function () { layout(); fontsIn = true; begin(); });
        });
      });
      setTimeout(function () { fontsIn = true; begin(); }, 1000);
    }

    // run only while the hero is on screen and the tab is open. The thresholds make the observer
    // report again when 30% of the hero comes on or goes off screen, so "shown" stays current.
    new IntersectionObserver(function (entries) {
      var e = entries[entries.length - 1];
      shown = e.intersectionRatio;
      var was = visible;
      visible = e.isIntersecting;
      begin();
      if (visible !== was) run(); // only start or stop the loop when it comes on or goes off screen
    }, { threshold: [0, 0.3] }).observe(stage);
    document.addEventListener("visibilitychange", run);
    window.addEventListener("scroll", function () { scrolledAt = performance.now(); }, { passive: true });

    // the first layout waits for the first frame, so it doesn't hold up the page's first paint
    queueLayout();
    return {
      replay: function () { if (!reduced()) startIntro(); run(); },
      refresh: function () { if (!reduced() && started) startIntro(); run(); },
      toLowPower: toLowPower
    };
  }

  return { create: create, PRESET: P };
})();
/* ======================= end of HERO FIELD ======================= */


/* ======================================================================
   DIVIDER D1: blade and escort, ending at the tip. Uses the SHARD KIT.
     DIVIDER_D1.build(width)  lays out one divider for that exact width
                              in px, so shards never stretch or squash:
       { W, H, MID, s, off, grain, body, top, bot, ends, core, slivers }
       body: the blade outline. core: the thin light line inside it.
       slivers: kit shards. top, bot and ends let T1 cut the blade.
     DIVIDER_D1.svg(D, id)    turns one into an <svg> string; id names
                              its grain pattern, so give each one its own.
     DIVIDER_D1.mount(box)    keeps one in a box at the box's exact width.
   No slivers past the blade's tip: the row of slivers stops before the
   last one would reach past the point, so it ends cleanly at the tip.
   ====================================================================== */
var DIVIDER_D1 = (function () {
  "use strict";
  var K = SHARD_KIT;
  function cl(v, a, b) { return v < a ? a : v > b ? b : v; }
  function lerp(a, b, t) { return a + (b - a) * t; }

  function build(W) {
    var s = cl(W / 1440, 0.7, 1.25), H = W < 600 ? 88 : 112, MID = Math.round(H / 2), r = K.rng(41);
    // the blade runs from xs to its tip at xe
    var xs = Math.round(W * 0.03), xe = Math.round(W * (W < 600 ? 0.84 : 0.79)), L = xe - xs;
    var T = 18 * s, uS = 0.74, xS = xs + uS * L; // T: thickest point, at the shoulder xS
    // thickness along the blade: a fine tail that swells to the shoulder, then a sharp point
    function th(u) { return u < uS ? T * (0.2 + 0.8 * Math.pow(u / uS, 1.1)) : T * Math.pow((1 - u) / (1 - uS), 0.85); }
    var step = 26 * s, x, u;
    // top: the long, nearly straight edge
    var top = [[xs, MID]];
    for (x = xs + step; x < xe - step * 0.5; x += step) {
      u = (x - xs) / L;
      top.push([x, MID - th(u) * 0.42 + (r() - 0.5) * 0.5]);
    }
    top.push([xe, MID - 1]);
    // bottom: notches at a rhythm (a short step in, then a barb out) and one sharp shoulder
    var feats = [], spans = [];
    var notchGap = cl(L / 7, 110, 260), rhythm = [1, 0.72, 1.18, 0.86], k = 0;
    for (x = xs + notchGap * 0.9; x < xe - 40 * s; x += notchGap * rhythm[k++ % 4]) {
      u = (x - xs) / L;
      if (u < 0.12 || u > 0.93 || Math.abs(x - xS) < 30 * s) continue;
      var t = th(u), yb = MID + t * 0.58;
      feats.push([x, yb], [x + 2 * s, yb - t * 0.42], [x + 10 * s, yb - t * 0.3], [x + 12 * s, yb + 1.6 * s + t * 0.12]);
      spans.push([x - 4 * s, x + 16 * s]);
    }
    feats.push([xS, MID + T * 0.58 + 2.5 * s]);
    spans.push([xS - 8 * s, xS + 8 * s]);
    for (x = xs + step; x < xe - step * 0.5; x += step) {
      var inside = spans.some(function (sp) { return x > sp[0] && x < sp[1]; });
      if (!inside) feats.push([x, MID + th((x - xs) / L) * 0.58 + (r() - 0.5) * 0.6]);
    }
    feats.sort(function (a, b) { return a[0] - b[0]; });
    var bot = [[xs, MID]].concat(feats, [[xe, MID - 1]]);
    var body = top.concat(bot.slice(1, -1).reverse());

    // slivers: alternate above and below, with a 5-beat rhythm of gaps and sizes,
    // each tucked against the blade with its head tilted onto it
    var slivers = [], gapBase = cl(W * 0.09, 96, 230);
    var gaps = [1, 0.7, 1.3, 0.85, 1.15], sizes = [1, 0.7, 0.9, 0.62, 0.82];
    var big = ["fang", "notch", "hook"], small = ["needle", "splinter", "dart"];
    for (var i = 0, x2 = xs + gapBase * 0.55; ; x2 += gapBase * gaps[i % 5], i++) {
      var side = i % 2 ? 1 : -1; // -1 above the blade, 1 below
      var env = x2 <= xS ? lerp(0.5, 1, (x2 - xs) / (xS - xs)) : lerp(1, 0.4, (x2 - xS) / (W - xS));
      var len = Math.max(22, 130 * s * env * sizes[i % 5]);
      if (x2 + len / 2 > xe - 6 * s) break; // ends at the tip: no sliver reaches past the point
      var shape = len > 84 * s ? big[i % 3] : small[i % 3];
      u = (x2 - xs) / L;
      var edgeY = side < 0 ? MID - th(u) * 0.42 : MID + th(u) * 0.58;
      slivers.push({ shape: shape, x: x2, y: edgeY + side * (len * 0.06 + 1.5 * s), len: len,
                     ang: -side * lerp(0.05, 0.09, r()), flip: side < 0 });
    }
    // one green inlay, on the sliver nearest the middle of the screen
    var pick = null;
    slivers.forEach(function (sl) { if (sl.len >= 50 && (!pick || Math.abs(sl.x - W * 0.55) < Math.abs(pick.x - W * 0.55))) pick = sl; });
    if (pick) pick.inlay = true;

    return {
      W: W, H: H, MID: MID, s: s, off: Math.max(3, Math.round(4 * s)), grain: 0.5,
      body: body, top: top, bot: bot, ends: [[xs, xs], [xe, xe]],
      core: { x0: xs + 0.2 * L, x1: xs + 0.86 * L, y: MID - 0.5, h: 1.5 },
      slivers: slivers
    };
  }

  function pts(list) { return list.map(function (p) { return p[0].toFixed(1) + "," + p[1].toFixed(1); }).join(" "); }
  function svg(D, id) {
    var b = pts(D.body);
    return '<svg width="' + D.W + '" height="' + D.H + '" viewBox="0 0 ' + D.W + " " + D.H +
      '" aria-hidden="true" focusable="false">\n  <defs>' + K.svgDefs(id) + "</defs>\n" +
      '  <polygon fill="' + K.COLORS.edge + '" transform="translate(' + D.off + " " + D.off + ')" points="' + b + '"/>\n' +
      '  <polygon fill="' + K.COLORS.body + '" points="' + b + '"/>\n' +
      '  <polygon fill="url(#' + id + ')" opacity="' + D.grain + '" points="' + b + '"/>\n' +
      D.slivers.map(function (sl) { return "  " + K.svg(sl, id); }).join("\n") + "\n" +
      '  <rect fill="#EDEAF5" x="' + D.core.x0.toFixed(1) + '" y="' + D.core.y.toFixed(2) + '" width="' + (D.core.x1 - D.core.x0).toFixed(1) + '" height="' + D.core.h + '"/>\n</svg>';
  }

  // keeps an SVG divider in a box, rebuilt when the box's width changes.
  // Resizes are debounced: it rebuilds once the width has held still for 120 ms.
  // Until then the old one is clipped by the box (CSS), never stretched or squashed.
  var uid = 0;
  function mount(slot) {
    var last = 0, timer = 0;
    function render() {
      var w = Math.round(slot.clientWidth);
      if (!w || w === last) return;
      last = w;
      slot.innerHTML = svg(build(w), "d1grain" + (++uid));
    }
    requestAnimationFrame(render); // in the first frame, before it's painted: no early layout at load
    new ResizeObserver(function () {
      clearTimeout(timer);
      timer = setTimeout(render, 120);
    }).observe(slot);
  }

  return { build: build, svg: svg, mount: mount };
})();
/* ======================= end of DIVIDER D1 ======================= */


/* ======================================================================
   TRANSITION T1: the slice, landing on D1. Uses the SHARD KIT and
   DIVIDER D1. Use, on a .shard-div box that DIVIDER_D1.mount fills:
     var t1 = TRANSITION_T1.create({ slot: el, isReduced: fn });
     t1.still();    // stop and show the finished divider
   It plays once by itself when the box is fully on screen. Under reduced
   motion it never plays: the SVG divider just stands still.

   What happens (about 0.75 s):
     1. A light streak with a pink trail crosses the line (260 ms).
     2. Behind it, the blade is cut into slanted pieces; each piece and
        each sliver starts stretched, turned and sprung open away from the
        line, and snaps into place with a small overshoot.
     3. As each one locks it flickers green, then violet, with a white
        hairline. Green flicks and short scan bars pop along the way.
     4. Two glitch frames, then the clean D1 while its light core runs
        out from the middle. The last frame is exactly the SVG divider.
   ====================================================================== */
var TRANSITION_T1 = (function () {
  "use strict";
  var K = SHARD_KIT;
  var C = { white: "#EDEAF5", lvio: "#A78BFA", green: "#39FF88", pink: "#FF2E63", vio: "#7C4DFF" };
  var PADY = 40;    // room above and below the divider for pieces in flight
  var BLADE = 260;  // ms for the streak to cross

  function lerp(a, b, t) { return a + (b - a) * t; }
  function clamp(t) { return t < 0 ? 0 : t > 1 ? 1 : t; }
  function outBack(t, s) { t = clamp(t); var u = t - 1; return 1 + (s + 1) * u * u * u + s * u * u; }
  function outCubic(t) { t = clamp(t); var u = 1 - t; return 1 - u * u * u; }
  function shardPts(s) { return K.SHAPES[s.shape].pts; }

  function pathPoly(ctx, list, ox, oy) {
    ctx.beginPath();
    list.forEach(function (p, i) { if (i) ctx.lineTo(p[0] + ox, p[1] + oy); else ctx.moveTo(p[0] + ox, p[1] + oy); });
    ctx.closePath();
  }
  // one cut piece at its current place, turn and stretch (the offset stays in screen space)
  function pathPiece(ctx, p, st, ox, oy) {
    ctx.save();
    ctx.translate(p.cx + st.dx + ox, p.cy + st.dy + oy);
    ctx.rotate(st.r); ctx.scale(st.sx, st.sy);
    pathPoly(ctx, p.local, 0, 0);
    ctx.restore();
  }
  // a thin pointed sliver (the streak's head and the green flicks)
  function needle(ctx, x, y, len, th, ang, color, alpha) {
    if (alpha <= 0) return;
    ctx.save(); ctx.globalAlpha = Math.min(1, alpha);
    ctx.translate(x, y); ctx.rotate(ang);
    ctx.beginPath();
    ctx.moveTo(-len / 2, 0); ctx.lineTo(len * 0.18, -th / 2); ctx.lineTo(len / 2, 0); ctx.lineTo(-len * 0.05, th / 2);
    ctx.closePath(); ctx.fillStyle = color; ctx.fill();
    ctx.restore();
  }

  // the y of a polyline at x, and the part of it between xa and xb
  function yAt(line, x) {
    if (x <= line[0][0]) return line[0][1];
    for (var i = 1; i < line.length; i++) {
      if (x <= line[i][0]) {
        var a = line[i - 1], b = line[i], t = (x - a[0]) / ((b[0] - a[0]) || 1);
        return a[1] + (b[1] - a[1]) * t;
      }
    }
    return line[line.length - 1][1];
  }
  function slice(line, xa, xb) {
    var out = [[xa, yAt(line, xa)]];
    line.forEach(function (p) { if (p[0] > xa && p[0] < xb) out.push(p); });
    out.push([xb, yAt(line, xb)]);
    return out;
  }
  // cuts the blade into pieces with slanted cuts
  function cutBody(D, r, minW, maxW) {
    var a = D.ends[0], z = D.ends[1], start = Math.max(a[0], a[1]), end = Math.min(z[0], z[1]);
    var cuts = [], x = start;
    for (;;) {
      x += lerp(minW, maxW, r()) * D.s;
      if (x > end - minW * D.s * 0.8) break;
      cuts.push(x);
    }
    var bounds = [a];
    cuts.forEach(function (c, i) {
      var prev = i ? cuts[i - 1] : start, next = i < cuts.length - 1 ? cuts[i + 1] : end;
      var sl = (r() < 0.5 ? -1 : 1) * Math.min(0.4 * Math.min(c - prev, next - c), lerp(5, 13, r()) * D.s);
      bounds.push([c + sl, c - sl]);
    });
    bounds.push(z);
    var pieces = [];
    for (var i = 0; i < bounds.length - 1; i++) {
      var A = bounds[i], B = bounds[i + 1];
      var poly = slice(D.top, A[0], B[0]).concat(slice(D.bot, A[1], B[1]).reverse());
      var cx = 0, cy = 0;
      poly.forEach(function (p) { cx += p[0]; cy += p[1]; });
      cx /= poly.length; cy /= poly.length;
      pieces.push({ cx: cx, cy: cy, local: poly.map(function (p) { return [p[0] - cx, p[1] - cy]; }) });
    }
    return pieces;
  }

  // the finished divider on canvas, matching the SVG; dx shifts it, rgb adds green and violet copies
  function drawDivider(ctx, D, dx, rgb, core, glint) {
    var m = { dx: dx, dy: 0, dr: 0, sx: 1, sy: 1 };
    if (rgb) {
      [[C.green, 1], [C.lvio, -1]].forEach(function (c) {
        ctx.fillStyle = c[0];
        pathPoly(ctx, D.body, dx + rgb[0] * c[1], rgb[1] * c[1]); ctx.fill();
        D.slivers.forEach(function (s) { K.trace(ctx, s, shardPts(s), rgb[0] * c[1], rgb[1] * c[1], m); ctx.fill(); });
      });
    }
    ctx.fillStyle = C.vio; pathPoly(ctx, D.body, dx + D.off, D.off); ctx.fill();
    ctx.fillStyle = C.pink; pathPoly(ctx, D.body, dx, 0); ctx.fill();
    ctx.save(); ctx.globalAlpha = D.grain; ctx.fillStyle = K.speckPattern(ctx); ctx.fill(); ctx.restore();
    D.slivers.forEach(function (s) { K.draw(ctx, s, m); });
    if (core > 0) {
      var c = (D.core.x0 + D.core.x1) / 2, half = (D.core.x1 - D.core.x0) / 2 * core;
      ctx.fillStyle = C.white;
      ctx.fillRect(c - half + dx, D.core.y, half * 2, D.core.h);
      if (glint) { ctx.fillRect(c - half - 8 + dx, D.core.y - 1, 14, D.core.h + 2); ctx.fillRect(c + half - 6 + dx, D.core.y - 1, 14, D.core.h + 2); }
    }
  }

  // how far along its flight a piece is: null before it's born
  function fly(p, T) {
    var t = (T - p.delay) / p.dur;
    if (t <= 0) return null;
    var q = 1 - outBack(t, p.os);
    return { dx: p.from.dx * q, dy: p.from.dy * q, r: p.from.r * q, sx: 1 + (p.from.sx - 1) * q, sy: 1 + (p.from.sy - 1) * q, a: clamp(t / 0.14) };
  }

  // when the streak passes x
  function bornAt(W, x) { var v = clamp((x + 60) / (W + 120)); return (1 - Math.cbrt(1 - v)) * BLADE; }

  // ----- the plan: where every piece starts and when it lands -----
  function plan(D) {
    var r = K.rng(77), W = D.W, mid = D.MID, P = { D: D };
    P.pieces = cutBody(D, r, 26, 92).map(function (p, i) {
      var up = i % 2 ? -1 : 1;
      p.delay = Math.max(0, bornAt(W, p.cx) - 10); p.dur = 330; p.os = 1.4;
      p.from = { dx: -lerp(8, 26, r()), dy: up * lerp(14, 30, r()), r: -up * lerp(0.08, 0.28, r()), sx: lerp(1.3, 1.7, r()), sy: 0.7 };
      return p;
    });
    P.slivers = D.slivers.map(function (s) {
      var side = s.y < mid ? -1 : 1; // springs open away from the blade
      return { s: s, delay: Math.max(0, bornAt(W, s.x) - 10), dur: 380, os: 1.4,
        from: { dx: -lerp(10, 28, r()), dy: side * lerp(18, 32, r()), r: -side * lerp(0.14, 0.3, r()), sx: lerp(1.3, 1.6, r()), sy: 0.75 } };
    });
    // glitch scan bars and green flicks, kept within the blade (from its tail to its tip)
    var x0 = D.ends[0][0], x1 = D.ends[1][0];
    P.bars = [C.white, C.green, C.lvio, C.pink, C.white, C.green].map(function (color, k) {
      var w = lerp(24, 140, r());
      return { color: color, y: mid + (k % 2 ? -1 : 1) * lerp(12, 38, r()), w: w, h: r() < 0.5 ? 2 : 3,
        xa: x0 + r() * Math.max(0, x1 - x0 - w), xb: x0 + r() * Math.max(0, x1 - x0 - w), t0: lerp(30, 300, r()), dur: lerp(50, 90, r()) };
    });
    P.flicks = [0.22, 0.5, 0.78].map(function (f, k) {
      var x = x0 + (x1 - x0) * f;
      return { x: x, t0: bornAt(W, x), up: k % 2 ? 1 : -1, len: lerp(24, 46, r()), ang: lerp(0.35, 0.7, r()), dist: lerp(26, 40, r()) };
    });
    var m = 0;
    P.pieces.concat(P.slivers).forEach(function (p) { m = Math.max(m, p.delay + p.dur); });
    P.lockT = m + 72; // everything has locked
    return P;
  }

  // ----- one frame at T ms; returns true once finished -----
  function frame(ctx, P, T) {
    var D = P.D, W = D.W, mid = D.MID;
    if (T >= P.lockT) { // two glitch frames, then the clean divider while its core runs out from the middle
      var u = T - P.lockT, c = clamp((u - 50) / 150);
      if (u < 80) {
        var k = u < 40 ? 0 : 1, ys = [-PADY, mid - 3, mid + 2, D.H + PADY];
        var dxs = k ? [3, -3, 1] : [-6, 4, -2], rgb = k ? [2, 1] : [-4, -2];
        for (var i = 0; i < 3; i++) {
          ctx.save(); ctx.beginPath(); ctx.rect(-20, ys[i], W + 40, ys[i + 1] - ys[i]); ctx.clip();
          drawDivider(ctx, D, dxs[i], rgb, 0, false);
          ctx.restore();
        }
      } else drawDivider(ctx, D, 0, null, outCubic(c), c < 1);
      return u >= 200;
    }
    // blade pieces: violet edges, then lock flickers, then pink faces, then hairlines
    var sts = P.pieces.map(function (p) { return fly(p, T); });
    P.pieces.forEach(function (p, i) {
      if (!sts[i]) return;
      ctx.globalAlpha = sts[i].a; ctx.fillStyle = C.vio; pathPiece(ctx, p, sts[i], D.off, D.off); ctx.fill();
    });
    P.pieces.forEach(function (p, i) {
      var age = T - (p.delay + p.dur);
      if (!sts[i] || age < 0 || age >= 72) return;
      ctx.globalAlpha = 1; ctx.fillStyle = age < 36 ? C.green : C.lvio;
      pathPiece(ctx, p, sts[i], age < 36 ? -3 : 3, age < 36 ? -1 : 1); ctx.fill();
    });
    P.pieces.forEach(function (p, i) {
      if (!sts[i]) return;
      ctx.globalAlpha = sts[i].a; ctx.fillStyle = C.pink; pathPiece(ctx, p, sts[i], 0, 0); ctx.fill();
      ctx.globalAlpha = sts[i].a * D.grain; ctx.fillStyle = K.speckPattern(ctx); ctx.fill();
    });
    P.pieces.forEach(function (p, i) {
      var age = T - (p.delay + p.dur);
      if (!sts[i] || age < 0 || age >= 36) return;
      ctx.globalAlpha = 0.85; ctx.strokeStyle = C.white; ctx.lineWidth = 1;
      pathPiece(ctx, p, sts[i], 0, 0); ctx.stroke();
    });
    ctx.globalAlpha = 1;
    // kit slivers, with the same lock flicker
    P.slivers.forEach(function (p) {
      var st = fly(p, T);
      if (!st) return;
      var m = { dx: st.dx, dy: st.dy, dr: st.r, sx: st.sx, sy: st.sy }, age = T - (p.delay + p.dur), list = shardPts(p.s);
      ctx.save(); ctx.globalAlpha = st.a;
      if (age >= 0 && age < 72) {
        K.trace(ctx, p.s, list, age < 36 ? -3 : 3, age < 36 ? -1 : 1, m);
        ctx.fillStyle = age < 36 ? C.green : C.lvio; ctx.fill();
      }
      K.draw(ctx, p.s, m);
      if (age >= 0 && age < 36) { K.trace(ctx, p.s, list, 0, 0, m); ctx.strokeStyle = C.white; ctx.lineWidth = 1; ctx.stroke(); }
      ctx.restore();
    });
    P.flicks.forEach(function (f) {
      var t = (T - f.t0) / 300;
      if (t < 0 || t > 1) return;
      var d = f.dist * outCubic(t), a = -f.up * f.ang;
      needle(ctx, f.x + Math.cos(a) * d, mid + Math.sin(a) * d, f.len, 2.4, a, C.green, t < 0.5 ? 1 : 1 - (t - 0.5) / 0.5);
    });
    P.bars.forEach(function (b) {
      var t = (T - b.t0) / b.dur;
      if (t < 0 || t > 1) return;
      ctx.globalAlpha = 0.9; ctx.fillStyle = b.color;
      ctx.fillRect(t < 0.5 ? b.xa : b.xb, b.y, b.w, b.h);
      ctx.globalAlpha = 1;
    });
    // the streak: a light point with a pink trail over a violet line
    var bt = T / BLADE;
    if (bt < 1.35) {
      var hx = -60 + (W + 120) * outCubic(bt), fade = bt < 1 ? 1 : 1 - (bt - 1) / 0.35;
      var grad = ctx.createLinearGradient(hx - 240, 0, hx, 0);
      grad.addColorStop(0, "rgba(255,46,99,0)"); grad.addColorStop(1, "rgba(255,46,99,1)");
      ctx.save(); ctx.globalAlpha = fade;
      ctx.fillStyle = "rgba(124,77,255,.9)"; ctx.fillRect(hx - 200, mid + 1, 200, 2);
      ctx.fillStyle = grad; ctx.fillRect(hx - 240, mid - 1, 240, 3);
      ctx.restore();
      if (bt < 1) needle(ctx, hx - 20, mid, 80, 3.5, 0, C.white, 1);
    }
    return false;
  }

  // ----- player: plays once over one divider box as it scrolls in -----
  // The SVG divider in the box is always the real one. While T1 waits (.armed) and plays
  // (.playing) the SVG is hidden and a canvas lies on top; finish() removes the canvas and
  // shows the SVG again. The last frame matches the SVG, so the swap can't be seen.
  // finish() runs when the play ends, and also from a backup timer, so no canvas can
  // stay stuck (say the tab was hidden mid-play and the frames stopped).
  function create(o) {
    var slot = o.slot;
    var isReduced = o.isReduced || function () { return window.matchMedia("(prefers-reduced-motion: reduce)").matches; };
    var state = "armed", canvas = null, raf = 0, timer = 0;

    // the end state: the SVG divider showing, no canvas, nothing listening
    function finish() {
      state = "done";
      cancelAnimationFrame(raf);
      clearTimeout(timer);
      window.removeEventListener("scroll", check);
      window.removeEventListener("resize", check);
      window.removeEventListener("load", check);
      if (canvas) { canvas.remove(); canvas = null; }
      slot.classList.remove("armed", "playing");
    }

    function play() {
      var W = Math.round(slot.clientWidth);
      if (!W) { finish(); return; }
      state = "playing";
      var D = DIVIDER_D1.build(W), P = plan(D), h = D.H + PADY * 2;
      // 1 canvas pixel per CSS pixel, even on sharp screens: at 1.5x and 2x this big canvas crashed
      // the graphics card in Chrome (measured Dec 17). The play is short and ends on the sharp SVG.
      var d = 1;
      canvas = document.createElement("canvas");
      // if the graphics card drops the canvas anyway: show the finished divider and tell the page
      canvas.addEventListener("contextlost", function () { finish(); if (o.onLost) o.onLost(); });
      canvas.width = Math.round(W * d); canvas.height = Math.round(h * d);
      canvas.style.height = h + "px";
      slot.appendChild(canvas);
      slot.classList.remove("armed");
      slot.classList.add("playing");
      var ctx = canvas.getContext("2d"), t0 = performance.now();
      function tick(now) {
        if (Math.round(slot.clientWidth) !== W) { finish(); return; } // resized mid-play: just show the divider
        ctx.setTransform(d, 0, 0, d, 0, 0);
        ctx.clearRect(0, 0, W, h);
        ctx.translate(0, PADY);
        if (frame(ctx, P, now - t0)) { finish(); return; } // played to the end
        raf = requestAnimationFrame(tick);
      }
      raf = requestAnimationFrame(tick);
      timer = setTimeout(finish, P.lockT + 200 + 1000); // backup: about 1 s after it should have ended
    }

    // Plays as soon as the box's top edge comes about 8% into the window (above 92% of the
    // window height), so the slice starts while the divider is entering, not after.
    // If a fast scroll or a jump carried it past the top of the window first, it just shows still.
    // If the tab is hidden, frames can't run, so it also just shows still: an armed divider
    // is never left blank on screen.
    // Browsers send at most one scroll event per frame, so this check stays cheap.
    function check() {
      if (state !== "armed") return;
      var r = slot.getBoundingClientRect();
      if (r.top >= window.innerHeight * 0.92) return; // still below that line: keep waiting
      if (r.bottom > 0 && !document.hidden) play(); else finish();
    }

    if (isReduced()) finish();
    else {
      slot.classList.add("armed"); // the SVG waits hidden until T1 slices it in
      window.addEventListener("scroll", check, { passive: true });
      window.addEventListener("resize", check);
      window.addEventListener("load", check); // late fonts and images can move the box without a scroll
      requestAnimationFrame(check); // first check in the first frame, so it doesn't force an early layout
    }
    return { still: finish };
  }

  return { create: create, plan: plan, frame: frame, drawDivider: drawDivider };
})();
/* ======================= end of TRANSITION T1 ======================= */


(function () {
  "use strict";

  // ---------- Reduced motion ----------
  var motionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
  function reduced() { return motionQuery.matches; }
  // phones: the same 640px line the hero field uses for its phone layout
  var phoneQuery = window.matchMedia("(max-width: 640px)");


  // ---------- Low-power mode ----------
  // Some computers draw the page without the graphics card (no hardware acceleration), so every
  // frame is painted by the processor and the moving shards get choppy. Low-power mode turns on
  // once, at load, if WebGL isn't available (a sign there's no graphics card to use), or a few
  // seconds in, if the hero field measures slow frames even after stepping its quality down.
  // It also turns on if the graphics card drops one of the page's canvases (a driver crash), so one
  // crash can't turn into three (after three, Chrome turns graphics acceleration off for good).
  // Then: the hero shards ease in and hold still like on phones, and the dividers show already
  // finished. It never turns back off.
  var lowPower = false;
  var dividerPlayers = []; // the T1 players, one per divider (filled under K below)
  var heroField = null;    // the hero's shard field (made under G below)

  // true if WebGL works on the graphics card. failIfMajorPerformanceCaveat makes the browser say
  // no instead of handing back a slow version that runs on the processor.
  // This is a guess, not a guarantee: the frame time check in the hero field catches the rest.
  function hasGraphicsCard() {
    var test = document.createElement("canvas"), opts = { failIfMajorPerformanceCaveat: true };
    try { return !!(test.getContext("webgl2", opts) || test.getContext("webgl", opts)); }
    catch (e) { return false; } // some browsers throw instead of saying no
  }

  function goLowPower() {
    if (lowPower) return;
    lowPower = true;
    // dividers that haven't sliced in yet just show finished (at load there are none yet, and
    // the ones made under K check lowPower themselves)
    dividerPlayers.forEach(function (t1) { t1.still(); });
    // the hero holds still (at load it doesn't exist yet, and it reads lowPower when it starts)
    if (heroField) heroField.toLowPower();
  }
  if (!hasGraphicsCard()) goLowPower();

  function wait(ms) { return new Promise(function (resolve) { setTimeout(resolve, ms); }); }


  // ---------- B. Decrypt the name ----------
  // Letters scramble through glyphs and lock in from left to right in 0.8 s.
  // Screen readers read the hidden plain copy in the h1, not this one.
  var dec = document.getElementById("decrypt");
  var GLYPHS = "!/\\[]{}=+*^?#%@$01_";
  var decRaf = 0;

  function decrypt() {
    var finalText = dec.dataset.text;
    cancelAnimationFrame(decRaf);
    if (reduced()) { dec.textContent = finalText; return; }
    var start = performance.now(), dur = 800, n = finalText.length, last = -100;

    function frame(now) {
      var t = now - start;
      if (t - last > 40 || t >= dur) { // redraw about 25 times a second
        last = t;
        dec.textContent = "";
        for (var i = 0; i < n; i++) {
          var ch = finalText[i];
          var lockAt = dur * (0.25 + 0.75 * i / (n - 1)); // when letter i stops scrambling
          if (ch === " " || t >= lockAt) {
            dec.appendChild(document.createTextNode(ch));
          } else {
            var s = document.createElement("span");
            s.className = Math.random() < 0.3 ? "g p" : "g"; // some glyphs pink, most violet
            s.textContent = GLYPHS[Math.floor(Math.random() * GLYPHS.length)];
            dec.appendChild(s);
          }
        }
      }
      if (t < dur) decRaf = requestAnimationFrame(frame);
      else dec.textContent = finalText;
    }
    decRaf = requestAnimationFrame(frame);
  }


  // ---------- E. Boot lines ----------
  // The lines are already in the HTML. Here we blank them, type them back in,
  // pop an OK pill after each, then show the READY tag.
  var boot = document.getElementById("boot");
  var bootRows = Array.prototype.slice.call(boot.querySelectorAll("li"));
  var bootReady = document.getElementById("boot-ready");
  var bootTexts = bootRows.map(function (li) { return li.querySelector(".txt").textContent; });
  var bootToken = 0; // bumping this stops a typing run that's in progress

  // The block is only as wide as its lines, so each line is set to the width of its full text
  // (1ch = one letter in this monospace font). Without this the block would grow with every
  // typed letter, and the shard field, which keeps off the block, would redo its layout each time.
  bootRows.forEach(function (li, i) { li.querySelector(".txt").style.width = bootTexts[i].length + "ch"; });

  // Hero actions (A1c): size the button block to the boot lines' real width, and keep it in
  // step when that width changes (the font grows with the window on big screens).
  var acts = document.getElementById("acts");
  function fitActs() { acts.style.setProperty("--boot-w", boot.getBoundingClientRect().width + "px"); }
  // in the first frame (before it's painted), so it doesn't force an early layout while the page loads
  requestAnimationFrame(fitActs);
  new ResizeObserver(fitActs).observe(boot);

  function bootShowAll() {
    bootToken++;
    boot.classList.remove("typing");
    bootRows.forEach(function (li, i) { li.querySelector(".txt").textContent = bootTexts[i]; });
  }

  async function bootType() {
    if (reduced()) { bootShowAll(); return; }
    var token = ++bootToken;
    boot.classList.add("typing");
    bootRows.forEach(function (li) {
      li.classList.remove("started");
      li.querySelector(".txt").textContent = "";
      li.querySelector(".pill").classList.remove("show");
    });
    bootReady.classList.remove("show");

    for (var k = 0; k < bootRows.length; k++) {
      var row = bootRows[k], txt = row.querySelector(".txt"), full = bootTexts[k];
      row.classList.add("started");
      for (var i = 1; i <= full.length; i++) {
        txt.textContent = full.slice(0, i);
        await wait(14);
        if (token !== bootToken) return;
      }
      await wait(90); if (token !== bootToken) return;
      row.querySelector(".pill").classList.add("show");
      await wait(90); if (token !== bootToken) return;
    }
    await wait(200); if (token !== bootToken) return;
    bootReady.classList.add("show");
  }


  // ---------- G. Shard field behind the hero ----------
  // Drawn by the HERO FIELD block above. The shards keep off every part of the hero text
  // (name, role line, boot lines, buttons), pause when the hero is off screen, and show
  // one still frame under reduced motion.
  heroField = HERO_FIELD.create({
    canvas: document.getElementById("shards"),
    stage: document.getElementById("top"),
    avoid: Array.prototype.slice.call(document.querySelector("#top .hero-text").children),
    isReduced: reduced,
    calm: function () { return phoneQuery.matches; },
    lowPower: function () { return lowPower; },
    onSlow: goLowPower
  });


  // ---------- K. Shard dividers and the T1 transition ----------
  // Each empty .shard-div box between sections gets a D1 divider (DIVIDER D1 block above),
  // built for the box's exact width and rebuilt when that width changes. Then T1 slices it in
  // once as it scrolls into view (TRANSITION T1 block above); under reduced motion it just shows.
  document.querySelectorAll(".shard-div").forEach(function (box) {
    DIVIDER_D1.mount(box);
    // phones and low-power mode: no slice-in, the finished divider is simply there
    dividerPlayers.push(TRANSITION_T1.create({
      slot: box,
      isReduced: function () { return reduced() || phoneQuery.matches || lowPower; },
      onLost: goLowPower // a graphics card crash mid-play: low-power mode from then on
    }));
  });
  // printing (or saving as PDF) shows every divider, even ones never scrolled to
  window.addEventListener("beforeprint", function () {
    dividerPlayers.forEach(function (t1) { t1.still(); });
  });


  // ---------- Heading glitch-in ----------
  // Each section heading flickers once (0.3 s) the first time it scrolls into view.
  // The heading is never hidden: it's visible from the start, and the flicker only plays on top.
  // So if JS fails or the observer never fires, the heading is simply there.
  // The two colored copies are aria-hidden, so screen readers still read the heading text once.
  var glitchFinishers = []; // one per heading; used if reduced motion turns on mid-way

  function setupGlitch(h2) {
    if (reduced()) return; // the heading just stays as it is
    var text = h2.textContent;
    ["gl gl-p", "gl gl-v"].forEach(function (cls) {
      var copy = document.createElement("span");
      copy.className = cls;
      copy.setAttribute("aria-hidden", "true");
      copy.textContent = text;
      h2.appendChild(copy);
    });

    // when the heading's own animation ends (not a copy's), remove the class so it rests with no animation
    h2.addEventListener("animationend", function (e) {
      if (e.target === h2) h2.classList.remove("gl-play");
    });

    function play() {
      if (!reduced()) h2.classList.add("gl-play");
    }

    var io = new IntersectionObserver(function (entries) {
      if (entries[0].isIntersecting) { io.disconnect(); play(); }
    }, { threshold: 0.6 });
    io.observe(h2);
    glitchFinishers.push(function () { io.disconnect(); h2.classList.remove("gl-play"); });
  }

  document.querySelectorAll(".sec-head h2").forEach(setupGlitch);


  // ---------- Skills slots (tabs) ----------
  // Each slot button opens its readout card and hides the others with the hidden attribute.
  // Every card is written out in index.html, so without JS they all just show, one under another.
  // Keys work like standard tabs: arrows move to the next or previous slot, Home and End jump to the ends.
  var loBody = document.querySelector(".lo-body");
  var slots = Array.prototype.slice.call(document.querySelectorAll(".slot"));

  function slotCard(slot) { return document.getElementById(slot.getAttribute("aria-controls")); }

  function openSlot(slot, moveFocus) {
    slots.forEach(function (s) {
      var on = s === slot;
      var card = slotCard(s);
      s.setAttribute("aria-selected", on ? "true" : "false");
      s.tabIndex = on ? 0 : -1; // only the open slot is in the Tab order
      card.hidden = !on;
      if (on && !reduced()) {
        card.classList.remove("swap");
        void card.offsetWidth; // forces a reflow so the swap can play again
        card.classList.add("swap");
      }
    });
    if (moveFocus) slot.focus();
    aimNotch();
  }

  // Phones only (see css/style.css): point the readout's notch at the middle of the open slot.
  // On laptops the notch isn't drawn, so setting --tip there changes nothing.
  var loCards = document.querySelector(".lo-cards");
  function aimNotch() {
    var on = document.querySelector('.slot[aria-selected="true"]');
    if (!on || !loCards) return;
    var r = on.getBoundingClientRect(), c = loCards.getBoundingClientRect();
    loCards.style.setProperty("--tip", Math.round(r.left + r.width / 2 - c.left) + "px");
  }

  slots.forEach(function (slot, i) {
    slot.addEventListener("click", function () { openSlot(slot, false); });
    slot.addEventListener("keydown", function (e) {
      var next = null;
      if (e.key === "ArrowDown" || e.key === "ArrowRight") next = slots[(i + 1) % slots.length];
      if (e.key === "ArrowUp" || e.key === "ArrowLeft") next = slots[(i - 1 + slots.length) % slots.length];
      if (e.key === "Home") next = slots[0];
      if (e.key === "End") next = slots[slots.length - 1];
      if (next) { e.preventDefault(); openSlot(next, true); }
    });
    // remove the swap class once it has played, so the card rests with no animation
    // (the heading's own animation also ends here, so only react to the card itself)
    slotCard(slot).addEventListener("animationend", function (e) {
      if (e.target === slotCard(slot)) slotCard(slot).classList.remove("swap");
    });
  });

  // Start: show the slots, open the first one (no glitch on load), hide the other cards.
  if (loBody && slots.length) {
    loBody.classList.add("tabs");
    slots.forEach(function (s, i) {
      s.setAttribute("aria-selected", i === 0 ? "true" : "false");
      s.tabIndex = i === 0 ? 0 : -1;
      slotCard(s).hidden = i !== 0;
    });
    // aim the notch now, again once the fonts have loaded, and whenever the window changes size
    // in the first frame, not while the page is still loading (reading fonts.ready forces a layout too)
    requestAnimationFrame(function () { aimNotch(); document.fonts.ready.then(aimNotch); });
    window.addEventListener("resize", aimNotch);
  }


  // ---------- Scroll progress bar (big screens only) ----------
  // Sets --p on the bar to how far down the page you are, 0 to 1 (CSS turns it into a slide).
  // No animation, so it's the same with reduced motion. It only runs while the bar is shown (2000px and up, see css/style.css).
  var bar = document.getElementById("scroll-bar");
  var bigScreen = window.matchMedia("(min-width: 2000px)");
  var barQueued = false;

  function updateBar() {
    barQueued = false;
    if (!bigScreen.matches) return;
    var max = document.documentElement.scrollHeight - window.innerHeight;
    var progress = max > 0 ? window.scrollY / max : 0;
    bar.style.setProperty("--p", progress.toFixed(4));
  }
  // at most one update per frame, however many scroll events arrive
  function queueBar() {
    if (!barQueued) { barQueued = true; requestAnimationFrame(updateBar); }
  }
  window.addEventListener("scroll", queueBar, { passive: true });
  window.addEventListener("resize", queueBar);
  queueBar();


  // ---------- Screenshots: decode early ----------
  // The project screenshots are big, so they are decoded early.
  // When a screenshot's card gets about one screen away, img.decode() unpacks the picture
  // ahead of time, so it isn't unpacked in the middle of a scroll frame.
  var decodeWatch = new IntersectionObserver(function (entries) {
    entries.forEach(function (entry) {
      if (!entry.isIntersecting) return;
      decodeWatch.unobserve(entry.target);
      entry.target.decode().catch(function () {}); // a failed decode just means it decodes later, as before
    });
  }, { rootMargin: "100% 0px" }); // "100%" = one window height above and below the screen
  document.querySelectorAll(".shot-littafin img, .shot-lago img, .shot-monkeys img, .shot-desk img").forEach(function (img) {
    decodeWatch.observe(img);
  });


  // ---------- No hover effects mid-scroll ----------
  // While the page scrolls, cards slide under a still mouse and would set off their hover effects
  // (echo copies, corner brackets) one after another. So <html> gets the class
  // "scrolling" while scroll events keep coming, and CSS keeps those hover effects at rest until
  // 150 ms after the last one. Clicks and keyboard focus aren't affected.
  var root = document.documentElement;
  var scrollEnd = 0; // the one timer that removes the class
  window.addEventListener("scroll", function () {
    if (!scrollEnd) root.classList.add("scrolling");
    clearTimeout(scrollEnd);
    scrollEnd = setTimeout(function () { scrollEnd = 0; root.classList.remove("scrolling"); }, 150);
  }, { passive: true });


  // ---------- HUD nav readout ----------
  // As you scroll, the nav link for the section you're in gets aria-current (CSS lights it up),
  // and the readout next to the name shows its number and name, like "02/04 SKILLS".
  // In the hero no section is active, so no link is lit and the readout is hidden.
  // No animation of its own, so it's the same with reduced motion (CSS turns off the bar's slide).
  var navLinks = Array.prototype.slice.call(document.querySelectorAll(".nav ul a"));
  var navSections = navLinks.map(function (a) { return document.querySelector(a.getAttribute("href")); });
  var readout = document.getElementById("readout");
  var readNum = readout.querySelector(".ro-num");
  var readName = readout.querySelector(".ro-name");
  var activeIndex = -2; // -1 means the hero; -2 means not worked out yet
  var hudQueued = false;

  function pad(n) { return (n < 10 ? "0" : "") + n; }

  function updateHud() {
    hudQueued = false;
    // a section counts as "in" once its top passes 40% of the way down the window
    var line = window.innerHeight * 0.4;
    var active = -1;
    navSections.forEach(function (sec, i) {
      if (sec.getBoundingClientRect().top <= line) active = i;
    });
    // at the very bottom of the page, the last section counts (Contact is too short to reach the line)
    var atBottom = window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 2;
    if (atBottom) active = navSections.length - 1;
    if (active === activeIndex) return; // nothing changed
    activeIndex = active;

    navLinks.forEach(function (a, i) {
      if (i === active) a.setAttribute("aria-current", "location");
      else a.removeAttribute("aria-current");
    });
    if (active < 0) { readout.hidden = true; return; }
    readNum.textContent = pad(active + 1) + "/" + pad(navLinks.length);
    readName.textContent = navLinks[active].textContent.toUpperCase();
    readout.hidden = false;
  }
  // at most one update per frame, however many scroll events arrive
  function queueHud() {
    if (!hudQueued) { hudQueued = true; requestAnimationFrame(updateHud); }
  }
  window.addEventListener("scroll", queueHud, { passive: true });
  window.addEventListener("resize", queueHud);
  queueHud(); // the first update waits for the first frame, like the other layout reads at load


  // ---------- Console message ----------
  // A note for anyone who opens DevTools, styled like the hero's boot lines. Logged once on load.
  // "%c" tells the console to style the text after it with the CSS string passed next.
  var CONSOLE_CSS = "font: 700 18px monospace; line-height: 1.6; color: #FF2E63; background: #0E0B16; " +
    "padding: 6px 12px; border-left: 4px solid #8B5CF6; display: inline-block;";
  console.log(
    "%c> user: guest\n> status: looking for a summer internship\n> contact: dsaria@illinois.edu",
    CONSOLE_CSS
  );


  // ---------- Start ----------
  decrypt();
  bootType();

  // If the reduced-motion setting changes while the page is open, settle everything.
  motionQuery.addEventListener("change", function () {
    if (reduced()) {
      decrypt();
      bootShowAll();
      glitchFinishers.forEach(function (fn) { fn(); });
      dividerPlayers.forEach(function (t1) { t1.still(); });
    }
    heroField.refresh(); // still frame, or the moving field again
  });
})();

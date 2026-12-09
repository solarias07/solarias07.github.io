// main.js: the moving parts of the page.
// B decrypt name, E boot lines, G shard field, H section reveal.
// Every effect checks for reduced motion first and, if it's on, shows the finished state at once.
(function () {
  "use strict";

  // ---------- Reduced motion ----------
  var motionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
  function reduced() { return motionQuery.matches; }

  function wait(ms) { return new Promise(function (resolve) { setTimeout(resolve, ms); }); }
  function rand(a, b) { return a + Math.random() * (b - a); }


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
  // Shards fly in and assemble, drift a little around their home spots,
  // and get pushed away from the pointer (or a finger). The loop stops when the hero is off screen.
  var hero = document.getElementById("top");
  var canvas = document.getElementById("shards");
  var ctx = canvas.getContext("2d");
  var heroText = hero.querySelector(".hero-text");
  var W = 0, H = 0, shards = [], narrow = false;
  var pointer = { x: 0, y: 0, on: false };
  var heroVisible = false, fieldRaf = 0, assembled = false;
  // mostly pink, then violets, and one in seven green
  var COLORS = ["#FF2E63", "#FF2E63", "#FF2E63", "#8B5CF6", "#7C4DFF", "#A78BFA", "#39FF88"];

  // Reaction settings. The demo used PUSH 2.2, PULL 0.02, DAMP 0.86;
  // a stronger push and less friction make the shards react right away.
  var RADIUS = 150; // how close the pointer has to be to push a shard (px)
  var PUSH = 5.5;   // push strength
  var PULL = 0.03;  // spring pulling each shard back home
  var DAMP = 0.8;   // friction: speed is multiplied by this every frame

  // how many shards for a hero this wide: fewer on phones, about 80 on big screens
  function shardCount(w) {
    if (w < 700) return 22;
    if (w < 1600) return 48;
    return 80;
  }

  // Wide screens: a random spot anywhere in the hero, but not behind the text.
  // Returns [x, y] as fractions of the hero's width and height.
  function wideHome() {
    var c = canvas.getBoundingClientRect(), t = heroText.getBoundingClientRect();
    var pad = 40; // room around the text so no shard touches a letter
    var left = t.left - c.left - pad, right = t.right - c.left + pad;
    var top = t.top - c.top - pad, bottom = t.bottom - c.top + pad;
    for (var tries = 0; tries < 30; tries++) {
      var x = rand(0.02, 0.98) * W, y = rand(0.03, 0.97) * H;
      var behindText = x > left && x < right && y > top && y < bottom;
      if (!behindText) return [x / W, y / H];
    }
    return [rand(0.8, 0.98), rand(0.1, 0.9)]; // fallback: the right edge
  }

  function makeShards() {
    narrow = W < 700;
    var count = shardCount(W);
    shards = [];
    for (var i = 0; i < count; i++) {
      var len = rand(14, 46), wid = rand(4, 12);
      // a jagged, stretched 4 or 5 point shard
      var pts = [[-len / 2, rand(-2, 2)], [-len * rand(0, .2), -wid], [len / 2, rand(-wid / 3, wid / 3)], [len * rand(0, .25), wid]];
      if (Math.random() < 0.5) pts.splice(3, 0, [len * .3, wid * .2]);
      // home spot as a fraction of the hero.
      // Phones: adding two randoms clusters them toward the middle; they're faded (see draw).
      // Wide screens: anywhere in the hero except behind the text.
      var hx, hy;
      if (narrow) {
        hx = 0.5 + (Math.random() + Math.random() - 1) * 0.46;
        hy = 0.5 + (Math.random() + Math.random() - 1) * 0.42;
      } else {
        var home = wideHome();
        hx = home[0]; hy = home[1];
      }
      shards.push({
        pts: pts, color: COLORS[i % COLORS.length],
        hx: hx, hy: hy, hr: rand(-1.2, 1.2),
        x: 0, y: 0, r: 0, vx: 0, vy: 0, vr: 0,
        phase: rand(0, Math.PI * 2), speed: rand(0.0006, 0.0013)
      });
    }
  }

  // start every shard far outside, so the springs pull them in (the assemble)
  function scatter() {
    shards.forEach(function (s) {
      var a = rand(0, Math.PI * 2), d = rand(0.6, 1.1) * Math.max(W, H);
      s.x = W / 2 + Math.cos(a) * d; s.y = H / 2 + Math.sin(a) * d;
      s.r = rand(-6, 6); s.vx = s.vy = s.vr = 0;
    });
  }

  function placeHome() {
    shards.forEach(function (s) { s.x = s.hx * W; s.y = s.hy * H; s.r = s.hr; s.vx = s.vy = s.vr = 0; });
  }

  function resize() {
    var dpr = window.devicePixelRatio || 1;
    var rect = canvas.getBoundingClientRect();
    W = rect.width; H = rect.height;
    canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0); // draw in CSS pixels
    // a new size bracket (phone, laptop, big screen): rebuild with the right number of shards
    if (shards.length !== shardCount(W)) {
      makeShards();
      if (assembled || reduced()) placeHome(); else scatter();
    }
    if (reduced()) placeHome();
    draw(); // resizing a canvas clears it, so redraw right away
  }

  function poly(pts, ox, oy) {
    ctx.beginPath();
    ctx.moveTo(pts[0][0] + ox, pts[0][1] + oy);
    for (var i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0] + ox, pts[i][1] + oy);
    ctx.closePath();
  }

  function draw() {
    ctx.clearRect(0, 0, W, H);
    ctx.globalAlpha = narrow ? 0.35 : 1; // on phones the shards sit behind the text, so fade them
    shards.forEach(function (s) {
      ctx.save();
      ctx.translate(s.x, s.y); ctx.rotate(s.r);
      // violet offset copy behind pink and green shards, like an edge glow
      if (s.color === "#FF2E63" || s.color === "#39FF88") { poly(s.pts, 2.5, 2.5); ctx.fillStyle = "#7C4DFF"; ctx.fill(); }
      poly(s.pts, 0, 0); ctx.fillStyle = s.color; ctx.fill();
      ctx.restore();
    });
  }

  function step(now) {
    shards.forEach(function (s) {
      // home spot, wobbling a few pixels so the field feels alive
      var tx = s.hx * W + Math.sin(now * s.speed + s.phase) * 5;
      var ty = s.hy * H + Math.cos(now * s.speed * 1.3 + s.phase) * 5;
      var ax = (tx - s.x) * PULL, ay = (ty - s.y) * PULL, ar = (s.hr - s.r) * PULL;
      if (pointer.on) {
        var dx = s.x - pointer.x, dy = s.y - pointer.y, d = Math.sqrt(dx * dx + dy * dy) || 1;
        if (d < RADIUS) {
          var f = (1 - d / RADIUS) * PUSH; // closer means a harder push
          ax += dx / d * f; ay += dy / d * f; ar += f * 0.02;
        }
      }
      s.vx = (s.vx + ax) * DAMP; s.vy = (s.vy + ay) * DAMP; s.vr = (s.vr + ar) * DAMP;
      s.x += s.vx; s.y += s.vy; s.r += s.vr;
    });
    draw();
    fieldRaf = requestAnimationFrame(step);
  }

  function startField() {
    cancelAnimationFrame(fieldRaf);
    if (reduced()) { placeHome(); draw(); return; } // drawn once, ignores the pointer
    if (heroVisible && !document.hidden) fieldRaf = requestAnimationFrame(step);
  }

  function setPointer(e) {
    var r = canvas.getBoundingClientRect();
    pointer.x = e.clientX - r.left; pointer.y = e.clientY - r.top; pointer.on = true;
  }
  function clearPointer() { pointer.on = false; }
  hero.addEventListener("pointermove", setPointer);
  hero.addEventListener("pointerdown", setPointer); // a tap pushes shards right away on phones
  hero.addEventListener("pointerleave", clearPointer);
  hero.addEventListener("pointercancel", clearPointer);

  resize();
  new ResizeObserver(resize).observe(canvas);
  // run the loop only while the hero is on screen
  new IntersectionObserver(function (entries) {
    heroVisible = entries[0].isIntersecting;
    if (heroVisible && !assembled) { assembled = true; if (!reduced()) scatter(); }
    if (heroVisible) startField(); else cancelAnimationFrame(fieldRaf);
  }).observe(hero);
  // and only while the tab is open
  document.addEventListener("visibilitychange", function () {
    if (document.hidden) cancelAnimationFrame(fieldRaf); else startField();
  });


  // ---------- H. Jagged section reveal ----------
  // Each .reveal section's content opens through a growing jagged shape the first time
  // it scrolls into view, then the slash beside its heading drops in.
  var revealFinishers = []; // one per section; used if reduced motion turns on mid-way

  // A jagged polygon around the center. r is the radius in percent of the box.
  function jagged(r, seed) {
    return "polygon(" + seed.map(function (p) {
      var rr = r * p.j;
      return (50 + rr * Math.cos(p.a)).toFixed(2) + "% " + (50 + rr * Math.sin(p.a)).toFixed(2) + "%";
    }).join(", ") + ")";
  }

  function setupReveal(section) {
    if (reduced()) return; // nothing gets hidden, so nothing to reveal
    var inner = section.querySelector(".reveal-in");
    // 28 points alternating far and near, which makes the spiky edge
    var seed = [];
    for (var i = 0; i < 28; i++) {
      seed.push({ a: (i / 28) * Math.PI * 2, j: i % 2 ? rand(0.55, 0.75) : rand(1.0, 1.25) });
    }
    var anim = null, done = false;
    var slash = section.querySelector(".slash");

    // the slash has dropped: remove its animation so nothing on the page stays "moving"
    function settle() { section.classList.add("settled"); }
    slash.addEventListener("animationend", settle);

    function finish() {
      if (done) return; // can be called twice (animation end and the backup timer)
      done = true;
      if (anim) anim.cancel();
      inner.style.clipPath = "none"; // fully open: drop the clip so no corner stays cut
      section.classList.add("open"); // starts the slash
      setTimeout(settle, 600);       // backup in case animationend never fires
    }

    function open() {
      if (reduced()) { finish(); return; }
      anim = inner.animate(
        [{ clipPath: jagged(1, seed) }, { clipPath: jagged(30, seed), offset: 0.45 }, { clipPath: jagged(170, seed) }],
        { duration: 750, easing: "cubic-bezier(.7, 0, .25, 1)", fill: "forwards" }
      );
      anim.onfinish = finish;
      // backup: the end state is guaranteed even if the browser never reports the finish
      // (for example when the tab is hidden mid-animation)
      setTimeout(finish, 1100);
    }

    section.classList.add("armed");
    inner.style.clipPath = jagged(1, seed);
    // watch the section, not the clipped content (clipped content barely counts as visible)
    var io = new IntersectionObserver(function (entries) {
      if (entries[0].isIntersecting) { io.disconnect(); open(); }
    }, { rootMargin: "0px 0px -15% 0px" });
    io.observe(section);
    revealFinishers.push(function () { io.disconnect(); finish(); });
  }

  document.querySelectorAll(".reveal").forEach(setupReveal);


  // ---------- Start ----------
  decrypt();
  bootType();

  // If the reduced-motion setting changes while the page is open, settle everything.
  motionQuery.addEventListener("change", function () {
    if (reduced()) {
      decrypt();
      bootShowAll();
      revealFinishers.forEach(function (fn) { fn(); });
    }
    startField();
  });
})();

// main.js: the moving parts of the page.
// B decrypt name, E boot lines, G shard field, H section reveal, heading glitch-in, HUD nav readout, console message.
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
  var W = 0, H = 0, shards = [];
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

  // Spacing: the hero is cut into square cells this big and each cell gets at most one shard.
  // Bigger cells on wide screens; phones get small cells but smaller shards too (see makeShards).
  function cellSize(w) {
    if (w < 700) return 78;
    if (w < 1600) return 118;
    return 135;
  }

  // The boxes the shards must stay out of: the name, the role line, the boot lines and each button.
  // Measured one by one (not the whole text block) so the empty space beside short lines still gets shards.
  function textBoxes() {
    var c = canvas.getBoundingClientRect();
    var parts = [document.getElementById("decrypt"), document.getElementById("role"),
                 document.getElementById("boot")].concat(Array.prototype.slice.call(hero.querySelectorAll(".btn-row a")));
    return parts.map(function (el) {
      var r = el.getBoundingClientRect();
      return { left: r.left - c.left, right: r.right - c.left, top: r.top - c.top, bottom: r.bottom - c.top };
    });
  }

  // true if a shard of radius rad at (x, y) would touch any text box (plus some breathing room)
  function hitsText(x, y, rad, boxes) {
    var pad = (W < 700 ? 14 : 32) + rad;
    return boxes.some(function (b) {
      return x > b.left - pad && x < b.right + pad && y > b.top - pad && y < b.bottom + pad;
    });
  }

  // Jittered grid: one shard per cell, at a random spot inside the middle 70% of the cell.
  // That spreads them evenly across the whole hero (no clumps, no big holes) but never in neat rows.
  function makeShards() {
    var phone = W < 700;
    var cell = cellSize(W);
    var cols = Math.max(1, Math.round(W / cell)), rows = Math.max(1, Math.round(H / cell));
    var cw = W / cols, ch = H / rows;
    var boxes = textBoxes();
    shards = [];
    for (var row = 0; row < rows; row++) {
      for (var col = 0; col < cols; col++) {
        // size: most shards small, a few big (squaring the random number favors small ones)
        var size = 0.55 + Math.pow(Math.random(), 2) * 1.3;
        if (phone) size *= 0.75;
        var len = 26 * size, wid = len * rand(0.22, 0.34);
        var x = (col + rand(0.15, 0.85)) * cw;
        var y = (row + rand(0.15, 0.85)) * ch;
        if (hitsText(x, y, len / 2, boxes)) continue; // this cell's spot is on the text: leave it empty
        // a jagged, stretched 4 or 5 point shard
        var pts = [[-len / 2, rand(-2, 2)], [-len * rand(0, .2), -wid], [len / 2, rand(-wid / 3, wid / 3)], [len * rand(0, .25), wid]];
        if (Math.random() < 0.5) pts.splice(3, 0, [len * .3, wid * .2]);
        shards.push({
          pts: pts, color: COLORS[Math.floor(Math.random() * COLORS.length)],
          hx: x / W, hy: y / H, hr: rand(-1.2, 1.2), // home spot as a fraction of the hero
          x: 0, y: 0, r: 0, vx: 0, vy: 0, vr: 0,
          phase: rand(0, Math.PI * 2), speed: rand(0.0006, 0.0013)
        });
      }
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

  // Runs at start, when the hero changes size, and when the text changes size (e.g. fonts load).
  // The text may have moved, so the shards get new homes.
  var lastLayout = "";
  function resize() {
    var rect = canvas.getBoundingClientRect();
    // skip if nothing moved (the size watcher also calls this once when it starts)
    var layout = [rect.width, rect.height].concat(textBoxes().map(function (b) { return b.right + "," + b.bottom; })).join("|");
    if (layout === lastLayout) return;
    lastLayout = layout;

    var dpr = window.devicePixelRatio || 1;
    W = rect.width; H = rect.height;
    canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0); // draw in CSS pixels

    var old = shards;
    makeShards();
    if (reduced()) placeHome();       // still picture: straight home
    else if (!assembled) scatter();   // not seen yet: wait outside for the fly-in
    else {
      // already on screen: each new shard starts where an old one was and glides to its new home
      scatter(); // extra shards (if there are more than before) fly in from outside
      shards.forEach(function (s, i) {
        var o = old[i];
        if (o) { s.x = o.x; s.y = o.y; s.r = o.r; s.vx = o.vx; s.vy = o.vy; s.vr = o.vr; }
      });
    }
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
  var sizeWatch = new ResizeObserver(resize);
  sizeWatch.observe(canvas);
  sizeWatch.observe(heroText); // e.g. the fonts finish loading and the name gets wider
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
  // Nothing is hidden up front: content is only hidden once the observer has reported that the
  // section is still below the window, and that same observer opens it. So if JS fails or the
  // observer never runs, every section simply stays visible.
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

    var armed = false, firstReport = true;

    // hide the content (and the slash) until it opens
    function arm() {
      armed = true;
      section.classList.add("armed");
      inner.style.clipPath = jagged(1, seed);
    }

    // Watch the section, not the clipped content (clipped content barely counts as visible).
    // The first report decides: a section already on screen or above it (say, after a reload
    // halfway down) is left as it is; only one still below the window gets hidden and waits.
    var io = new IntersectionObserver(function (entries) {
      var e = entries[0];
      if (firstReport) {
        firstReport = false;
        var below = !e.isIntersecting && e.boundingClientRect.top > 0;
        if (below && !reduced()) arm(); else io.disconnect();
        return;
      }
      if (e.isIntersecting) { io.disconnect(); open(); }
    });
    io.observe(section);
    revealFinishers.push(function () { io.disconnect(); if (armed) finish(); });
  }

  document.querySelectorAll(".reveal").forEach(setupReveal);
  // printing (or saving as PDF) shows every section open, even ones never scrolled to
  window.addEventListener("beforeprint", function () {
    revealFinishers.forEach(function (fn) { fn(); });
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
        void card.offsetWidth; // forces a reflow so the glitch can play again
        card.classList.add("swap");
      }
    });
    if (moveFocus) slot.focus();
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
    // remove the glitch class once it has played, so the card rests with no animation
    slotCard(slot).addEventListener("animationend", function () { slotCard(slot).classList.remove("swap"); });
  });

  // Start: show the slots, open the first one (no glitch on load), hide the other cards.
  if (loBody && slots.length) {
    loBody.classList.add("tabs");
    slots.forEach(function (s, i) {
      s.setAttribute("aria-selected", i === 0 ? "true" : "false");
      s.tabIndex = i === 0 ? 0 : -1;
      slotCard(s).hidden = i !== 0;
    });
  }


  // ---------- Scroll progress bar (big screens only) ----------
  // Sets the bar's width to how far down the page you are. No animation, so it's the same with
  // reduced motion. It only runs while the bar is shown (2000px and up, see css/style.css).
  var bar = document.getElementById("scroll-bar");
  var bigScreen = window.matchMedia("(min-width: 2000px)");
  var barQueued = false;

  function updateBar() {
    barQueued = false;
    if (!bigScreen.matches) return;
    var max = document.documentElement.scrollHeight - window.innerHeight;
    var progress = max > 0 ? window.scrollY / max : 0;
    bar.style.width = (progress * 100).toFixed(2) + "%";
  }
  // at most one update per frame, however many scroll events arrive
  function queueBar() {
    if (!barQueued) { barQueued = true; requestAnimationFrame(updateBar); }
  }
  window.addEventListener("scroll", queueBar, { passive: true });
  window.addEventListener("resize", queueBar);
  updateBar();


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
  updateHud();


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
      revealFinishers.forEach(function (fn) { fn(); });
      glitchFinishers.forEach(function (fn) { fn(); });
    }
    startField();
  });
})();

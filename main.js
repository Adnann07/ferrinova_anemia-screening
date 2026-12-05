/* ============================================
   MAIN.JS — FerriNova Landing Page
   ============================================ */

/* ===== FORCE SCROLL TO TOP ON RELOAD ===== */
if ("scrollRestoration" in history) {
  history.scrollRestoration = "manual";
}
window.scrollTo(0, 0);
window.addEventListener("load", () => window.scrollTo(0, 0));

/* ===== TYPING ANIMATION ===== */
(function () {
  const text = "An Hb estimate starts with an eye photo.";
  const el = document.getElementById("typed-text");

  if (!el) return;

  const TYPE_SPEED   = 42;
  const DELETE_SPEED = 24;
  const PAUSE_AFTER  = 2800;
  const PAUSE_BEFORE = 600;

  let idx = 0;
  let deleting = false;
  let paused = false;

  function tick() {
    if (paused) return;

    if (!deleting) {
      idx++;
      el.textContent = text.slice(0, idx);

      if (idx === text.length) {
        paused = true;
        setTimeout(() => {
          paused = false;
          deleting = true;
          tick();
        }, PAUSE_AFTER);
        return;
      }
      setTimeout(tick, TYPE_SPEED + Math.random() * 30);
    } else {
      idx--;
      el.textContent = text.slice(0, idx);

      if (idx === 0) {
        paused = true;
        setTimeout(() => {
          paused = false;
          deleting = false;
          tick();
        }, PAUSE_BEFORE);
        return;
      }
      setTimeout(tick, DELETE_SPEED);
    }
  }

  setTimeout(tick, 600);
})();


/* ===== DRIFTING RED BLOOD CELL FIELD ===== */
(function () {
  const container = document.getElementById("cellField");
  if (!container) return;

  const canvas = document.createElement("canvas");
  canvas.style.cssText = "position:absolute;inset:0;width:100%;height:100%;pointer-events:none;";
  container.appendChild(canvas);

  const ctx = canvas.getContext("2d");
  let W, H, cells;

  const COUNT = 34;

  function rand(min, max) { return Math.random() * (max - min) + min; }

  function createCell() {
    return {
      x: rand(0, W),
      y: rand(0, H),
      r: rand(4, 11),
      speedX: rand(-0.08, 0.08),
      speedY: rand(-0.22, -0.05),
      opacity: rand(0.06, 0.22),
      opacityDir: rand(0.0006, 0.0016),
    };
  }

  function resize() {
    W = canvas.width  = canvas.offsetWidth;
    H = canvas.height = canvas.offsetHeight;
    cells = Array.from({ length: COUNT }, createCell);
  }

  function draw() {
    ctx.clearRect(0, 0, W, H);

    for (const c of cells) {
      c.x += c.speedX;
      c.y += c.speedY;
      c.opacity += c.opacityDir;

      if (c.opacity >= 0.24 || c.opacity <= 0.04) c.opacityDir *= -1;
      if (c.y < -15) { c.y = H + 15; c.x = rand(0, W); }
      if (c.x < -15) { c.x = W + 15; }
      if (c.x > W + 15) { c.x = -15; }

      // biconcave red-blood-cell look: donut gradient
      const grad = ctx.createRadialGradient(c.x, c.y, c.r * 0.15, c.x, c.y, c.r);
      grad.addColorStop(0, `rgba(200, 30, 44, ${c.opacity * 0.4})`);
      grad.addColorStop(0.6, `rgba(200, 30, 44, ${c.opacity})`);
      grad.addColorStop(1, `rgba(200, 30, 44, 0)`);

      ctx.beginPath();
      ctx.arc(c.x, c.y, c.r, 0, Math.PI * 2);
      ctx.fillStyle = grad;
      ctx.fill();
    }

    requestAnimationFrame(draw);
  }

  resize();
  window.addEventListener("resize", resize);
  requestAnimationFrame(draw);
})();


/* ===== SCROLL REVEAL ===== */
(function () {
  const targets = document.querySelectorAll(
    ".mission-card, .how-step, .learn-table-card, .learn-list-card, .bar-row"
  );

  if (!("IntersectionObserver" in window)) {
    targets.forEach(el => el.classList.add("visible"));
    return;
  }

  const obs = new IntersectionObserver(
    (entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          const group = entry.target.parentElement;
          const delay = (group && (group.classList.contains("mission-grid") || group.classList.contains("how-grid") || group.classList.contains("learn-grid") || group.classList.contains("bar-chart")))
            ? Array.from(group.children).indexOf(entry.target) * 110
            : 0;
          setTimeout(() => entry.target.classList.add("visible"), delay);
          obs.unobserve(entry.target);
        }
      });
    },
    { threshold: 0.15 }
  );

  targets.forEach(el => obs.observe(el));
})();


/* ===== ANIMATE BAR CHART FILLS ON SCROLL ===== */
(function () {
  const chart = document.getElementById("barChart");
  if (!chart) return;
  const fills = chart.querySelectorAll(".bar-fill");

  if (!("IntersectionObserver" in window)) {
    fills.forEach(f => f.classList.add("filled"));
    return;
  }

  const obs = new IntersectionObserver(
    (entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          fills.forEach((f, i) => setTimeout(() => f.classList.add("filled"), i * 140));
          obs.unobserve(entry.target);
        }
      });
    },
    { threshold: 0.3 }
  );

  obs.observe(chart);
})();


/* ===== NAV SCROLL OPACITY ===== */
(function () {
  const nav = document.querySelector(".nav");
  if (!nav) return;

  window.addEventListener("scroll", () => {
    if (window.scrollY > 60) {
      nav.style.background = "rgba(27,10,13,0.97)";
      nav.style.backdropFilter = "blur(12px)";
    } else {
      nav.style.background = "";
      nav.style.backdropFilter = "blur(2px)";
    }
  }, { passive: true });
})();


/* ===== SMOOTH ANCHOR SCROLL ===== */
document.querySelectorAll('a[href^="#"]').forEach(anchor => {
  anchor.addEventListener("click", function (e) {
    const target = document.querySelector(this.getAttribute("href"));
    if (target) {
      e.preventDefault();
      target.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  });
});


/* ===== DOWNLOAD BUTTON FEEDBACK ===== */
document.querySelectorAll('a[download]').forEach(btn => {
  btn.addEventListener("click", () => {
    btn.style.opacity = "0.7";
    setTimeout(() => { btn.style.opacity = "1"; }, 800);
  });
});

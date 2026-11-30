(async function () {
  const status = document.getElementById('status');

  try {
    // --------------------------------------------------
    // UNIFIED PRUSSIAN DARK-MODE & BP−RP COLOUR SYSTEM
    // --------------------------------------------------
    const PRUSSIAN = {
      bg: '#040E1E',
      surface: '#091930',
      surfaceElevated: '#0E2342',
      surfaceCard: 'rgba(9, 25, 48, 0.95)',
      borderSubtle: 'rgba(140, 224, 255, 0.18)',
      borderStrong: 'rgba(140, 224, 255, 0.34)',
      textPrimary: '#F1F5F9',
      textSecondary: '#CBD5E1',
      textMuted: '#94A3B8',
      axisStroke: '#475569',
      gridStroke: 'rgba(148, 163, 184, 0.16)',
      missingRgb: [126, 139, 158],
      missingHex: '#7E8B9E',
      // Sampled from cover artwork, ordered from hottest/bluest (low BP-RP) to coolest/warmest (high BP-RP)
      bprpStops: [
        [-0.2, [140, 224, 255]], // #8CE0FF
        [0.2, [56, 178, 232]],   // #38B2E8
        [0.7, [180, 181, 220]],  // #B4B5DC
        [1.3, [206, 122, 138]],  // #CE7A8A
        [2.2, [232, 135, 56]],   // #E88738
        [3.2, [247, 198, 40]],   // #F7C628
      ],
    };

    const OUTSIDE_BG = PRUSSIAN.bg;
    document.documentElement.style.backgroundColor = PRUSSIAN.bg;
    document.body.style.backgroundColor = PRUSSIAN.bg;
    document.body.style.color = PRUSSIAN.textPrimary;

    const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
    const lerp = (a, b, t) => a + (b - a) * t;
    const smooth = (v) => {
      const t = clamp(v, 0, 1);
      return t * t * (3 - 2 * t);
    };

    function parseNum(value) {
      if (value == null) return NaN;
      const trimmed = String(value).trim();
      if (!trimmed) return NaN;
      const num = Number(trimmed);
      return Number.isFinite(num) ? num : NaN;
    }

    function getBprpRgb(bprp) {
      if (!Number.isFinite(bprp)) return PRUSSIAN.missingRgb;
      const stops = PRUSSIAN.bprpStops;
      if (bprp <= stops[0][0]) return stops[0][1];
      for (let i = 0; i < stops.length - 1; i++) {
        const [x0, c0] = stops[i];
        const [x1, c1] = stops[i + 1];
        if (bprp <= x1) {
          const t = clamp((bprp - x0) / (x1 - x0 || 1), 0, 1);
          return [
            Math.round(lerp(c0[0], c1[0], t)),
            Math.round(lerp(c0[1], c1[1], t)),
            Math.round(lerp(c0[2], c1[2], t)),
          ];
        }
      }
      return stops[stops.length - 1][1];
    }

    function getBprpCss(bprp) {
      const [r, g, b] = getBprpRgb(bprp);
      return `rgb(${r}, ${g}, ${b})`;
    }

    // --------------------------------------------------
    // LOAD CATALOGUE DATA
    // --------------------------------------------------
    const mountEl =
      document.getElementById('starfield-mount') ||
      document.getElementById('app') ||
      document.body;

    const csvPath =
      (mountEl && mountEl.dataset && mountEl.dataset.csv) ||
      document.body.dataset.csv ||
      'stars.csv';

    const rows = await d3.csv(csvPath);
    if (!Array.isArray(rows) || rows.length === 0) {
      throw new Error(`No star rows loaded from ${csvPath}`);
    }

    const size = 980;
    const pad = 68;
    const W = size;
    const H = size;
    const cx = W * 0.5;
    const cy = H * 0.5;
    const discRadius = size * 0.5 - pad;
    const topInset = 0;

    // --------------------------------------------------
    // TANGENT-PLANE ASTROMETRIC PROJECTION
    // --------------------------------------------------
    const rawStars = rows
      .map((r, i) => {
        const ra = parseNum(r.ra);
        const dec = parseNum(r.dec);
        const mag = parseNum(r.phot_g_mean_mag);
        const absMag = parseNum(r.absolute_g_mag_uncorrected);
        const bprp = parseNum(r.bp_rp);
        return {
          id: r.source_id != null ? String(r.source_id) : String(i),
          name: String(r.display_name || r.main_id || '').trim() || null,
          ra,
          dec,
          mag,
          absMag,
          bprp,
          hasApparent: Number.isFinite(mag),
          hasAbsolute: Number.isFinite(absMag),
          hasColour: Number.isFinite(bprp),
        };
      })
      .filter((d) => Number.isFinite(d.ra) && Number.isFinite(d.dec));

    let sinSum = 0;
    let cosSum = 0;
    let decSum = 0;
    for (const s of rawStars) {
      const raRad = (s.ra * Math.PI) / 180;
      sinSum += Math.sin(raRad);
      cosSum += Math.cos(raRad);
      decSum += s.dec;
    }
    const ra0 = Math.atan2(sinSum / rawStars.length, cosSum / rawStars.length);
    const dec0 = ((decSum / rawStars.length) * Math.PI) / 180;

    let minPx = Infinity;
    let maxPx = -Infinity;
    let minPy = Infinity;
    let maxPy = -Infinity;

    const projectedRaw = rawStars.map((s) => {
      const ra = (s.ra * Math.PI) / 180;
      const dec = (s.dec * Math.PI) / 180;
      const dra = ra - ra0;
      const cosc =
        Math.sin(dec0) * Math.sin(dec) +
        Math.cos(dec0) * Math.cos(dec) * Math.cos(dra);
      const safeCosc =
        Math.abs(cosc) < 1e-4 ? (cosc >= 0 ? 1e-4 : -1e-4) : cosc;
      const px = (Math.cos(dec) * Math.sin(dra)) / safeCosc;
      const py =
        -(
          Math.cos(dec0) * Math.sin(dec) -
          Math.sin(dec0) * Math.cos(dec) * Math.cos(dra)
        ) / safeCosc;

      if (px < minPx) minPx = px;
      if (px > maxPx) maxPx = px;
      if (py < minPy) minPy = py;
      if (py > maxPy) maxPy = py;
      return { ...s, px, py };
    });

    const midPx = (minPx + maxPx) * 0.5;
    const midPy = (minPy + maxPy) * 0.5;

    const centeredRaw = projectedRaw.map((s) => {
      const dx = s.px - midPx;
      const dy = s.py - midPy;
      return { ...s, dx, dy, rNorm: Math.hypot(dx, dy) };
    });

    const sortedR = centeredRaw.map((s) => s.rNorm).sort((a, b) => a - b);
    const p995 =
      sortedR[Math.min(sortedR.length - 1, Math.floor(sortedR.length * 0.995))] ||
      sortedR[sortedR.length - 1] ||
      1;
    const skyScale = (discRadius * 0.96) / p995;

    const apparentStars = centeredRaw
      .filter((d) => d.hasApparent)
      .sort((a, b) => a.mag - b.mag);
    const absoluteStars = centeredRaw
      .filter((d) => d.hasAbsolute)
      .sort((a, b) => a.absMag - b.absMag);

    const brightestStar = apparentStars[0] || null;
    const faintestStar = apparentStars[apparentStars.length - 1] || null;

    const appRankMap = new Map(apparentStars.map((d, i) => [d.id, i]));
    const absRankMap = new Map(absoluteStars.map((d, i) => [d.id, i]));

    function magBallRadius(rankIdx, maxR = 26) {
      if (!Number.isFinite(rankIdx) || rankIdx < 0) return 0;
      const t = Math.pow(0.965, rankIdx);
      return 1.35 + (maxR - 1.35) * t;
    }

    function getStarVisuals(mag, hasApparent) {
      if (!hasApparent) {
        return {
          radius: 1.05,
          coreAlpha: 0.42,
          haloRadius: 0,
          haloAlpha: 0,
        };
      }
      const norm = clamp((13.5 - mag) / 14.5, 0, 1);
      const radius = 0.85 + Math.pow(norm, 1.75) * 4.4;
      const coreAlpha = 0.35 + Math.pow(norm, 1.1) * 0.65;
      const haloRadius = mag <= 7.5 ? radius * (3.0 + norm * 3.2) : 0;
      const haloAlpha = mag <= 7.5 ? 0.14 + Math.pow(norm, 1.5) * 0.34 : 0;
      return { radius, coreAlpha, haloRadius, haloAlpha };
    }

    const allStars = centeredRaw.map((s) => {
      const x = cx + s.dx * skyScale;
      const y = cy + s.dy * skyScale;
      const radialNorm = clamp(Math.hypot(x - cx, y - cy) / discRadius, 0, 1);
      const rgb = getBprpRgb(s.bprp);
      return {
        ...s,
        x,
        y,
        radialNorm,
        rgb,
        plainRgb: rgb,
        apparentIndex: appRankMap.has(s.id) ? appRankMap.get(s.id) : -1,
        absoluteIndex: absRankMap.has(s.id) ? absRankMap.get(s.id) : -1,
      };
    });

    for (const d of allStars) {
      Object.assign(d, getStarVisuals(d.mag, d.hasApparent));
      d.apparentBallR = d.hasApparent ? magBallRadius(d.apparentIndex, 26) : 0;
      d.absoluteBallR = d.hasAbsolute ? magBallRadius(d.absoluteIndex, 26) : 0;
      d.currentRadius = d.radius;
      d.currentAlpha = d.coreAlpha;
    }

    const stars = [...allStars].sort((a, b) => {
      const ma = a.hasApparent ? a.mag : 99;
      const mb = b.hasApparent ? b.mag : 99;
      return mb - ma;
    });

    function mulberry32(seed) {
      let a = seed >>> 0;
      return function () {
        a |= 0;
        a = (a + 0x6d2b79f5) | 0;
        let t = Math.imul(a ^ (a >>> 15), 1 | a);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
      };
    }

    const dpr = Math.min(window.devicePixelRatio || 1, 2);

    // --------------------------------------------------
    // OFF-SCREEN PRUSSIAN SKY DISC TEXTURE
    // --------------------------------------------------
    const skyCache = document.createElement('canvas');
    skyCache.width = W * dpr;
    skyCache.height = H * dpr;
    const skyCtx = skyCache.getContext('2d');
    skyCtx.scale(dpr, dpr);

    skyCtx.clearRect(0, 0, W, H);
    skyCtx.save();
    skyCtx.beginPath();
    skyCtx.arc(cx, cy, discRadius, 0, Math.PI * 2);
    skyCtx.clip();

    const baseSky = skyCtx.createLinearGradient(
      0,
      cy - discRadius,
      0,
      cy + discRadius
    );
    baseSky.addColorStop(0, '#040E1E');
    baseSky.addColorStop(0.45, '#071730');
    baseSky.addColorStop(0.85, '#0B2144');
    baseSky.addColorStop(1, '#0F2B56');
    skyCtx.fillStyle = baseSky;
    skyCtx.fillRect(0, 0, W, H);

    const rng = mulberry32(20261123);
    for (let i = 0; i < 65; i++) {
      const ang = rng() * Math.PI * 2;
      const dist = Math.sqrt(rng()) * discRadius * 0.88;
      const px = cx + Math.cos(ang) * dist;
      const py = cy + Math.sin(ang) * dist;
      const rad = discRadius * (0.16 + rng() * 0.26);

      const isBrightWash = rng() > 0.42;
      const puffGrad = skyCtx.createRadialGradient(
        px,
        py,
        rad * 0.05,
        px,
        py,
        rad
      );
      if (isBrightWash) {
        puffGrad.addColorStop(0, 'rgba(56, 178, 232, 0.065)');
        puffGrad.addColorStop(0.55, 'rgba(20, 52, 96, 0.04)');
        puffGrad.addColorStop(1, 'rgba(11, 33, 68, 0)');
      } else {
        puffGrad.addColorStop(0, 'rgba(2, 8, 18, 0.18)');
        puffGrad.addColorStop(0.6, 'rgba(4, 14, 30, 0.08)');
        puffGrad.addColorStop(1, 'rgba(4, 14, 30, 0)');
      }
      skyCtx.fillStyle = puffGrad;
      skyCtx.beginPath();
      skyCtx.arc(px, py, rad, 0, Math.PI * 2);
      skyCtx.fill();
    }

    const edgeVignette = skyCtx.createRadialGradient(
      cx,
      cy,
      discRadius * 0.72,
      cx,
      cy,
      discRadius
    );
    edgeVignette.addColorStop(0, 'rgba(4, 14, 30, 0)');
    edgeVignette.addColorStop(1, 'rgba(2, 8, 18, 0.68)');
    skyCtx.fillStyle = edgeVignette;
    skyCtx.fillRect(0, 0, W, H);
    skyCtx.restore();

    function drawZoomedStarfield(
      targetCtx,
      outW,
      outH,
      panX,
      panY,
      zoomScale,
      darkness = 0
    ) {
      targetCtx.save();
      targetCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
      targetCtx.clearRect(0, 0, outW, outH);

      const bgGrad = targetCtx.createLinearGradient(0, 0, 0, outH);
      bgGrad.addColorStop(0, '#030A16');
      bgGrad.addColorStop(0.5, '#040E1E');
      bgGrad.addColorStop(1, '#081A36');
      targetCtx.fillStyle = bgGrad;
      targetCtx.fillRect(0, 0, outW, outH);

      targetCtx.save();
      targetCtx.translate(outW * 0.5 + panX, outH * 0.5 + panY);
      targetCtx.scale(zoomScale, zoomScale);
      targetCtx.translate(-cx, -cy);

      targetCtx.drawImage(skyCache, 0, 0, W, H);

      targetCtx.save();
      targetCtx.globalCompositeOperation = 'lighter';
      for (const star of stars) {
        if (!star.haloAlpha || !star.haloRadius) continue;
        const [r, g, b] = star.rgb;
        const glow = targetCtx.createRadialGradient(
          star.x,
          star.y,
          0,
          star.x,
          star.y,
          star.haloRadius
        );
        glow.addColorStop(
          0,
          `rgba(${r},${g},${b},${star.haloAlpha.toFixed(3)})`
        );
        glow.addColorStop(
          0.35,
          `rgba(${r},${g},${b},${(star.haloAlpha * 0.35).toFixed(3)})`
        );
        glow.addColorStop(1, `rgba(${r},${g},${b},0)`);
        targetCtx.fillStyle = glow;
        targetCtx.beginPath();
        targetCtx.arc(star.x, star.y, star.haloRadius, 0, Math.PI * 2);
        targetCtx.fill();
      }
      targetCtx.restore();

      for (const star of stars) {
        const alpha = star.coreAlpha;
        if (alpha <= 0.005 || star.radius <= 0.1) continue;
        const [r, g, b] = star.rgb;
        targetCtx.fillStyle = `rgba(${r},${g},${b},${alpha.toFixed(3)})`;
        targetCtx.beginPath();
        targetCtx.arc(star.x, star.y, star.radius, 0, Math.PI * 2);
        targetCtx.fill();

        if (star.hasApparent && star.mag <= 3.5) {
          targetCtx.fillStyle = `rgba(255,255,255,${(0.94 * alpha).toFixed(
            3
          )})`;
          targetCtx.beginPath();
          targetCtx.arc(star.x, star.y, star.radius * 0.52, 0, Math.PI * 2);
          targetCtx.fill();
        }
      }

      targetCtx.restore();

      if (darkness > 0) {
        targetCtx.fillStyle = `rgba(4, 14, 30, ${clamp(darkness, 0, 0.92).toFixed(
          3
        )})`;
        targetCtx.fillRect(0, 0, outW, outH);
      }

      targetCtx.restore();
    }

    // --------------------------------------------------
    // HERO BANNER: 1536x960 ZOOMED CENTRE CROP + MOUSE EXPLORE
    // --------------------------------------------------
    const heroMount =
      document.getElementById('hero-starfield-mount') ||
      document.querySelector('.hero-banner, .hero-section, #hero');

    const HERO_W = 1536;
    const HERO_H = 960;

    let heroHost = heroMount;
    if (!heroHost) {
      heroHost = document.createElement('section');
      heroHost.id = 'hero-starfield-mount';
      const pageRoot = document.querySelector('.page') || document.body;
      pageRoot.insertBefore(heroHost, pageRoot.firstChild);
    }

    if (heroHost) {
      heroHost.style.cssText = [
        'position:relative',
        `width:min(${HERO_W}px, 100%)`,
        `max-width:${HERO_W}px`,
        `aspect-ratio:${HERO_W} / ${HERO_H}`,
        `max-height:${HERO_H}px`,
        'margin:0 auto',
        'overflow:hidden',
        `background:${PRUSSIAN.bg}`,
        'user-select:none',
      ].join(';');

      const heroCanvas = document.createElement('canvas');
      heroCanvas.width = HERO_W * dpr;
      heroCanvas.height = HERO_H * dpr;
      heroCanvas.style.cssText =
        'position:absolute;inset:0;width:100%;height:100%;display:block;';

      const heroCtx = heroCanvas.getContext('2d');
      heroCtx.setTransform(dpr, 0, 0, dpr, 0, 0);

      const heroZoom = (HERO_W / (discRadius * 1.18)) * 1.12;
      const maxExploreX = Math.max(24, discRadius * heroZoom * 0.24);
      const maxExploreY = Math.max(24, discRadius * heroZoom * 0.24);

      let targetPanX = 0;
      let targetPanY = 0;
      let currentPanX = 0;
      let currentPanY = 0;
      let heroAnimating = false;

      function renderHeroStarfield() {
        drawZoomedStarfield(
          heroCtx,
          HERO_W,
          HERO_H,
          currentPanX,
          currentPanY,
          heroZoom,
          0
        );

        heroCtx.save();
        heroCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
        const lowerShade = heroCtx.createLinearGradient(
          0,
          HERO_H * 0.42,
          0,
          HERO_H
        );
        lowerShade.addColorStop(0, 'rgba(4, 14, 30, 0)');
        lowerShade.addColorStop(0.55, 'rgba(4, 14, 30, 0.45)');
        lowerShade.addColorStop(1, 'rgba(4, 14, 30, 0.88)');
        heroCtx.fillStyle = lowerShade;
        heroCtx.fillRect(0, 0, HERO_W, HERO_H);
        heroCtx.restore();
      }

      function stepHeroPan() {
        const dx = targetPanX - currentPanX;
        const dy = targetPanY - currentPanY;
        if (Math.abs(dx) < 0.15 && Math.abs(dy) < 0.15) {
          currentPanX = targetPanX;
          currentPanY = targetPanY;
          renderHeroStarfield();
          heroAnimating = false;
          return;
        }
        currentPanX += dx * 0.08;
        currentPanY += dy * 0.08;
        renderHeroStarfield();
        requestAnimationFrame(stepHeroPan);
      }

      function startHeroPan() {
        if (!heroAnimating) {
          heroAnimating = true;
          requestAnimationFrame(stepHeroPan);
        }
      }

      heroHost.addEventListener('pointermove', (event) => {
        const rect = heroHost.getBoundingClientRect();
        if (!rect.width || !rect.height) return;
        const nx = clamp(
          ((event.clientX - rect.left) / rect.width) * 2 - 1,
          -1,
          1
        );
        const ny = clamp(
          ((event.clientY - rect.top) / rect.height) * 2 - 1,
          -1,
          1
        );
        targetPanX = -nx * maxExploreX;
        targetPanY = -ny * maxExploreY;
        startHeroPan();
      });

      heroHost.addEventListener('pointerleave', () => {
        targetPanX = 0;
        targetPanY = 0;
        startHeroPan();
      });

      const heroCopy = document.createElement('div');
      heroCopy.className = 'hero-lower-copy';
      heroCopy.style.cssText = [
        'position:absolute',
        'left:50%',
        'top:44%',
        'transform:translateX(-50%)',
        'width:min(760px, calc(100% - 48px))',
        'text-align:center',
        `color:${PRUSSIAN.textPrimary}`,
        'pointer-events:none',
        'z-index:2',
      ].join(';');

      const heroTitle = document.createElement('h1');
      heroTitle.textContent = 'The sky that night';
      heroTitle.style.cssText = [
        'margin:0 0 36px',
        "font-family:'Arvo', Georgia, serif",
        'font-size:clamp(38px, 5.2vw, 68px)',
        'font-weight:700',
        'line-height:1.1',
        'letter-spacing:-0.02em',
        `color:${PRUSSIAN.textPrimary}`,
        'text-align:center',
        'text-shadow:0 4px 24px rgba(4, 14, 30, 0.72)',
      ].join(';');

      const heroSubtitle = document.createElement('p');
      heroSubtitle.textContent =
        'Unpacking a single 30-second night-sky photograph through astrometry, stellar physics, deep time and human stories.';
      heroSubtitle.style.cssText = [
        'margin:0 auto',
        'max-width:560px',
        "font-family:'Lato', Arial, sans-serif",
        'font-size:clamp(16px, 1.4vw, 19px)',
        'font-weight:400',
        'line-height:1.45',
        `color:${PRUSSIAN.textSecondary}`,
        'text-align:center',
        'text-shadow:0 2px 14px rgba(4, 14, 30, 0.78)',
      ].join(';');

      heroCopy.append(heroTitle, heroSubtitle);
      renderHeroStarfield();
      heroHost.replaceChildren(heroCanvas, heroCopy);
    }

    // --------------------------------------------------
    // CHAPTER 01: SCROLL-DRIVEN STARFIELD DISC
    // --------------------------------------------------
    let cursor = 0;
    const addSeg = (name, len) => {
      const seg = { name, start: cursor, end: cursor + len, len };
      cursor += len;
      return seg;
    };

    addSeg('fitEmpty', 360);
    const card1Seg = addSeg('card1', 860);
    addSeg('gap1', 720);
    const card2Seg = addSeg('card2', 860);
    const apparentSeg = addSeg('apparentScale', 780);
    const card3Seg = addSeg('card3', 900);
    const absoluteSeg = addSeg('absoluteScale', 780);
    addSeg('postBuffer', 520);
    const scrollRange = cursor;

    const container = document.createElement('div');
    container.style.cssText = `position:relative;width:100%;background:${OUTSIDE_BG};margin-top:-${Math.round(
      topInset
    )}px;`;

    const track = document.createElement('div');
    track.style.cssText = `position:relative;width:100%;height:calc(${scrollRange}px + 100vh);background:${OUTSIDE_BG};`;

    const stage = document.createElement('div');
    stage.style.cssText = `position:absolute;left:0;top:0;width:100%;height:100vh;min-height:560px;background:${OUTSIDE_BG};overflow:hidden;`;

    const discBox = document.createElement('div');
    discBox.style.cssText = `
      position:relative;
      width:min(${size}px, 96vw, 94vh);
      aspect-ratio:1 / 1;
      margin:0 auto;
      top:50%;
      transform:translateY(-50%);
      background:transparent;
    `;
    stage.appendChild(discBox);

    const canvas = document.createElement('canvas');
    canvas.width = W * dpr;
    canvas.height = H * dpr;
    canvas.style.cssText = 'display:block;width:100%;height:100%;';
    discBox.appendChild(canvas);

    const ctx = canvas.getContext('2d');
    ctx.scale(dpr, dpr);

    const ns = 'http://www.w3.org/2000/svg';
    const el = (tag, attrs = {}, textContent = null) => {
      const node = document.createElementNS(ns, tag);
      for (const [k, v] of Object.entries(attrs))
        node.setAttribute(k, String(v));
      if (textContent != null) node.textContent = textContent;
      return node;
    };

    const svg = el('svg', {
      viewBox: `0 0 ${W} ${H}`,
      preserveAspectRatio: 'xMidYMid meet',
      role: 'img',
      'aria-label': 'starfield',
      style:
        'position:absolute;inset:0;width:100%;height:100%;cursor:crosshair;z-index:2;',
    });

    svg.appendChild(
      el('circle', {
        cx,
        cy,
        r: discRadius,
        fill: 'none',
        stroke: '#244A7A',
        'stroke-width': '1.5',
      })
    );
    svg.appendChild(
      el('circle', {
        cx,
        cy,
        r: discRadius + 7,
        fill: 'none',
        stroke: 'rgba(140, 224, 255, 0.24)',
        'stroke-width': '1',
      })
    );

    for (let deg = 0; deg < 360; deg += 5) {
      const rad = (deg * Math.PI) / 180;
      const major = deg % 30 === 0;
      svg.appendChild(
        el('line', {
          x1: (cx + Math.cos(rad) * discRadius).toFixed(2),
          y1: (cy + Math.sin(rad) * discRadius).toFixed(2),
          x2: (cx + Math.cos(rad) * (discRadius + (major ? 7 : 3.5))).toFixed(
            2
          ),
          y2: (cy + Math.sin(rad) * (discRadius + (major ? 7 : 3.5))).toFixed(
            2
          ),
          stroke: major ? '#94A3B8' : '#475569',
          'stroke-width': major ? '1.1' : '0.8',
        })
      );
    }

    const dirStyle = {
      'font-family': 'Lato, sans-serif',
      'font-size': '16',
      'letter-spacing': '1.24px',
      fill: PRUSSIAN.textSecondary,
    };
    svg.appendChild(
      el(
        'text',
        {
          x: cx,
          y: cy - discRadius - 14,
          'text-anchor': 'middle',
          ...dirStyle,
        },
        '−DEC (SOUTH)'
      )
    );
    svg.appendChild(
      el(
        'text',
        {
          x: cx,
          y: cy + discRadius + 28,
          'text-anchor': 'middle',
          ...dirStyle,
        },
        '+DEC (NORTH)'
      )
    );
    svg.appendChild(
      el(
        'text',
        {
          x: cx - discRadius - 14,
          y: cy + 5,
          'text-anchor': 'end',
          ...dirStyle,
        },
        '−RA'
      )
    );
    svg.appendChild(
      el(
        'text',
        {
          x: cx + discRadius + 14,
          y: cy + 5,
          'text-anchor': 'start',
          ...dirStyle,
        },
        '+RA'
      )
    );

    const highlight = el('circle', {
      fill: 'none',
      stroke: '#8CE0FF',
      'stroke-width': '1.5',
      r: '9',
      opacity: '0',
      style: 'pointer-events:none',
    });
    svg.appendChild(highlight);
    discBox.appendChild(svg);

    const tooltip = document.createElement('div');
    tooltip.style.cssText = `position:absolute;display:none;z-index:30;pointer-events:none;background:${PRUSSIAN.surface};color:${PRUSSIAN.textPrimary};border:1px solid ${PRUSSIAN.borderStrong};border-radius:3px;padding:12px 15px;font:12px/1.7 Lato,sans-serif;box-shadow:0 6px 22px rgba(0,0,0,0.45);min-width:195px;max-width:260px;`;
    discBox.appendChild(tooltip);

    function formatRA(degrees) {
      const wrapped = ((degrees % 360) + 360) % 360;
      const totalSeconds = (wrapped / 15) * 3600;
      const h = Math.floor(totalSeconds / 3600);
      const m = Math.floor((totalSeconds % 3600) / 60);
      const s = (totalSeconds % 60).toFixed(2);
      return `${String(h).padStart(2, '0')}h ${String(m).padStart(
        2,
        '0'
      )}m ${String(s).padStart(5, '0')}s`;
    }

    function formatDec(degrees) {
      const sign = degrees < 0 ? '−' : '+';
      const abs = Math.abs(degrees);
      const d = Math.floor(abs);
      const m = Math.floor((abs - d) * 60);
      const s = (((abs - d) * 60 - m) * 60).toFixed(1);
      return `${sign}${String(d).padStart(2, '0')}° ${String(m).padStart(
        2,
        '0'
      )}′ ${String(s).padStart(4, '0')}″`;
    }

    const cellSize = 24;
    const grid = new Map();
    for (const d of stars) {
      const gx = Math.floor(d.x / cellSize);
      const gy = Math.floor(d.y / cellSize);
      const key = `${gx},${gy}`;
      if (!grid.has(key)) grid.set(key, []);
      grid.get(key).push(d);
    }

    let starVisibility = 0;

    function findNearest(mx, my, maxDist) {
      if (starVisibility <= 0.05) return null;
      if (Math.hypot(mx - cx, my - cy) > discRadius + 6) return null;
      const gx0 = Math.floor(mx / cellSize);
      const gy0 = Math.floor(my / cellSize);
      let best = null;
      let bestDist = maxDist;
      for (let dx = -1; dx <= 1; dx++) {
        for (let dy = -1; dy <= 1; dy++) {
          const bucket = grid.get(`${gx0 + dx},${gy0 + dy}`);
          if (!bucket) continue;
          for (const d of bucket) {
            if (d.currentAlpha <= 0.05 || d.currentRadius <= 0.2) continue;
            const dist = Math.hypot(d.x - mx, d.y - my);
            const hitR = Math.max(bestDist, Math.min(28, d.currentRadius + 5));
            if (dist < hitR && dist < bestDist) {
              bestDist = dist;
              best = d;
            }
          }
        }
      }
      return best;
    }

    let activeStar = null;
    let selectedStar = null;

    function showStar(d, px, py) {
      if (!d || starVisibility <= 0.05 || d.currentAlpha <= 0.05) {
        tooltip.style.display = 'none';
        highlight.setAttribute('opacity', '0');
        return;
      }

      highlight.setAttribute('cx', String(d.x));
      highlight.setAttribute('cy', String(d.y));
      highlight.setAttribute('r', String(Math.max(8, d.currentRadius + 5)));
      highlight.setAttribute('opacity', '1');

      tooltip.replaceChildren();
      const title = document.createElement('div');
      title.style.cssText = `font-size:14px;font-weight:700;margin-bottom:8px;color:${PRUSSIAN.textPrimary};`;
      title.textContent = d.name || `Gaia DR3 ${d.id}`;
      tooltip.appendChild(title);

      const rowsData = [
        ['Apparent magnitude', d.hasApparent ? d.mag.toFixed(2) : 'N/A'],
        ['Absolute G magnitude', d.hasAbsolute ? d.absMag.toFixed(2) : 'N/A'],
        ['BP−RP colour', d.hasColour ? d.bprp.toFixed(2) : 'Slate (N/A)'],
        ['Right ascension', formatRA(d.ra)],
        ['Declination', formatDec(d.dec)],
      ];

      rowsData.forEach(([label, value]) => {
        const row = document.createElement('div');
        row.style.cssText =
          'display:flex;justify-content:space-between;gap:18px;font-size:12px;line-height:1.7;';
        const k = document.createElement('span');
        k.style.color = PRUSSIAN.textMuted;
        k.textContent = label;
        const v = document.createElement('span');
        v.style.cssText = `font-weight:600;text-align:right;color:${PRUSSIAN.textPrimary};`;
        v.textContent = value;
        row.append(k, v);
        tooltip.appendChild(row);
      });

      tooltip.style.display = 'block';
      const rect = discBox.getBoundingClientRect();
      const leftPx = (px / W) * rect.width;
      const topPx = (py / H) * rect.height;
      tooltip.style.left = `${Math.max(
        8,
        Math.min(rect.width - 268, leftPx + 14)
      )}px`;
      tooltip.style.top = `${Math.max(
        8,
        Math.min(rect.height - 160, topPx + 14)
      )}px`;
    }

    function getLogicalCoords(event) {
      const rect = svg.getBoundingClientRect();
      return [
        ((event.clientX - rect.left) / (rect.width || W)) * W,
        ((event.clientY - rect.top) / (rect.height || H)) * H,
      ];
    }

    svg.addEventListener('pointermove', (event) => {
      if (selectedStar) {
        showStar(selectedStar, selectedStar.x, selectedStar.y);
        return;
      }
      const [mx, my] = getLogicalCoords(event);
      const hovered = findNearest(mx, my, 13);
      if (hovered !== activeStar) {
        activeStar = hovered;
        showStar(hovered, mx, my);
      }
    });

    svg.addEventListener('click', (event) => {
      const [mx, my] = getLogicalCoords(event);
      const clicked = findNearest(mx, my, 16);
      selectedStar = clicked
        ? selectedStar === clicked
          ? null
          : clicked
        : null;
      activeStar = null;
      showStar(
        selectedStar,
        selectedStar ? selectedStar.x : mx,
        selectedStar ? selectedStar.y : my
      );
    });

    svg.addEventListener('pointerleave', () => {
      activeStar = null;
      if (!selectedStar) showStar(null);
    });

    function buildMagnitudeScaleSvg() {
      const vbW = 500;
      const vbH = 128;
      const axisY = 74;
      const xStart = 32;
      const xEnd = 468;

      const minScaleMag = -28;
      const maxScaleMag = 16;
      const magToX = (m) =>
        xStart +
        ((clamp(m, minScaleMag, maxScaleMag) - minScaleMag) /
          (maxScaleMag - minScaleMag)) *
          (xEnd - xStart);

      const gSvg = el('svg', {
        viewBox: `0 0 ${vbW} ${vbH}`,
        width: '100%',
        style: 'display:block;margin:14px 0 12px;overflow:visible;',
      });

      gSvg.appendChild(
        el('line', {
          x1: xStart - 8,
          y1: axisY,
          x2: xEnd + 8,
          y2: axisY,
          stroke: PRUSSIAN.textSecondary,
          'stroke-width': '1.1',
        })
      );

      for (let m = -25; m <= 15; m += 5) {
        const tx = magToX(m);
        gSvg.appendChild(
          el('line', {
            x1: tx,
            y1: axisY - 5,
            x2: tx,
            y2: axisY + 5,
            stroke: PRUSSIAN.textSecondary,
            'stroke-width': '1',
          })
        );
        const labelStr = m > 0 ? `+${m}` : `${m}`;
        gSvg.appendChild(
          el(
            'text',
            {
              x: tx,
              y: axisY + 18,
              'text-anchor': 'middle',
              'font-family': 'Geist Mono, monospace',
              'font-size': '10.5',
              fill: PRUSSIAN.textSecondary,
            },
            labelStr
          )
        );
      }

      gSvg.appendChild(
        el(
          'text',
          {
            x: xStart,
            y: axisY + 35,
            'text-anchor': 'start',
            'font-family': 'Lato, sans-serif',
            'font-size': '11.5',
            fill: PRUSSIAN.textMuted,
          },
          'very bright'
        )
      );
      gSvg.appendChild(
        el(
          'text',
          {
            x: xEnd,
            y: axisY + 35,
            'text-anchor': 'end',
            'font-family': 'Lato, sans-serif',
            'font-size': '11.5',
            fill: PRUSSIAN.textMuted,
          },
          'very faint'
        )
      );

      const items = [
        { title: 'Sun', magVal: -26.7, textX: 48, anchor: 'start' },
        { title: 'Moon', magVal: -12.7, textX: 175, anchor: 'middle' },
      ];

      if (brightestStar) {
        const bName = brightestStar.name || `Gaia DR3 ${brightestStar.id}`;
        items.push({
          title: `Brightest (${bName})`,
          magVal: brightestStar.mag,
          textX: 300,
          anchor: 'middle',
        });
      }

      if (faintestStar) {
        items.push({
          title: 'Faintest star',
          magVal: faintestStar.mag,
          textX: 438,
          anchor: 'middle',
        });
      }

      items.forEach((item) => {
        const ax = magToX(item.magVal);
        const topLabelY = 18;
        const elbowY = 42;

        gSvg.appendChild(
          el('polyline', {
            points: `${item.textX},${topLabelY + 14} ${
              item.textX
            },${elbowY} ${ax},${axisY - 2}`,
            fill: 'none',
            stroke: PRUSSIAN.textMuted,
            'stroke-width': '0.9',
          })
        );

        gSvg.appendChild(
          el(
            'text',
            {
              x: item.textX,
              y: topLabelY,
              'text-anchor': item.anchor,
              'font-family': 'Lato, sans-serif',
              'font-size': '11',
              'font-weight': '700',
              fill: PRUSSIAN.textPrimary,
            },
            item.title
          )
        );

        gSvg.appendChild(
          el(
            'text',
            {
              x: item.textX,
              y: topLabelY + 12,
              'text-anchor': item.anchor,
              'font-family': 'Geist Mono, monospace',
              'font-size': '10',
              fill: '#8CE0FF',
            },
            `(${item.magVal > 0 ? '+' : ''}${item.magVal.toFixed(1)})`
          )
        );
      });

      return gSvg;
    }

    const cardOverlay = document.createElement('div');
    cardOverlay.style.cssText =
      'position:absolute;inset:0;z-index:20;pointer-events:none;overflow:visible;';
    stage.appendChild(cardOverlay);

    const cardsConfig = [
      {
        id: 'card1',
        seg: card1Seg,
        title: 'Sense to the Stars',
        paragraphs: [
          `This disc maps ${stars.length.toLocaleString(
            'en-IN'
          )} stars from this patch of sky by their position overhead. At first, a star's size reflects how bright it looks from Earth—brighter stars look larger and glow more, while fainter ones stay small.`,
        ],
      },
      {
        id: 'card2',
        seg: card2Seg,
        title: 'Apparent Magnitude',
        paragraphs: [
          'Apparent magnitude is how bright a star looks from Earth.',
          'The scale runs backwards: lower (or negative) numbers are brighter, and higher numbers are fainter. A drop of 5 magnitudes means 100 times more brightness.',
        ],
        magnitudeScale: true,
        afterParagraphs: [
          'As the circles scale up, size shows how bright each star appears from Earth. Stars missing brightness data fade out.',
        ],
      },
      {
        id: 'card3',
        seg: card3Seg,
        title: 'Absolute Magnitude',
        paragraphs: [
          'A star can look dim simply because it is far away, or bright simply because it is nearby.',
          'Absolute magnitude puts every star at the same standard distance (10 parsecs) so you can compare their true light output.',
          'Even at equal distance, a handful of stars—those along the Milky Way band—tower over the rest. Stars missing this data fade out.',
        ],
      },
    ];

    const cardEls = new Map();

    for (const cfg of cardsConfig) {
      const article = document.createElement('article');
      article.className = 'story-card';
      Object.assign(article.style, {
        position: 'absolute',
        top: '0px',
        left: '50%',
        width: 'min(640px, calc(100vw - 40px))',
        boxSizing: 'border-box',
        padding: '34px 40px',
        background: PRUSSIAN.surfaceCard,
        color: PRUSSIAN.textPrimary,
        border: `1px solid ${PRUSSIAN.borderStrong}`,
        borderRadius: '3px',
        boxShadow: '0 22px 60px rgba(0, 0, 0, 0.55)',
        opacity: '0',
        pointerEvents: 'none',
        zIndex: '2',
        willChange: 'transform, opacity',
      });

      const h2 = document.createElement('h2');
      h2.textContent = cfg.title;
      h2.style.color = PRUSSIAN.textPrimary;
      article.appendChild(h2);

      cfg.paragraphs.forEach((text) => {
        const p = document.createElement('p');
        p.textContent = text;
        p.style.color = PRUSSIAN.textSecondary;
        article.appendChild(p);
      });

      if (cfg.formula) {
        const f = document.createElement('div');
        f.className = 'story-formula';
        f.textContent = cfg.formula;
        article.appendChild(f);
      }

      if (cfg.magnitudeScale) {
        article.appendChild(buildMagnitudeScaleSvg());
      }

      if (cfg.afterParagraphs) {
        cfg.afterParagraphs.forEach((text) => {
          const p = document.createElement('p');
          p.textContent = text;
          p.style.color = PRUSSIAN.textSecondary;
          article.appendChild(p);
        });
      }

      cardOverlay.appendChild(article);
      cardEls.set(cfg.id, { cfg, el: article });
    }

    function drawScene(scrollY) {
      const rippleWave = clamp(
        (scrollY - card1Seg.start) / (card1Seg.len * 0.78),
        0,
        1.25
      );
      starVisibility = smooth(clamp(rippleWave, 0, 1));

      const appT = smooth((scrollY - apparentSeg.start) / apparentSeg.len);
      const absT = smooth((scrollY - absoluteSeg.start) / absoluteSeg.len);
      const plainMix = Math.max(appT, absT);

      ctx.clearRect(0, 0, W, H);
      ctx.drawImage(skyCache, 0, 0, W, H);

      if (rippleWave <= 0.001) {
        for (const d of stars) {
          d.currentRadius = d.radius;
          d.currentAlpha = 0;
        }
        return;
      }

      ctx.save();
      ctx.beginPath();
      ctx.arc(cx, cy, discRadius, 0, Math.PI * 2);
      ctx.clip();

      const glowFactor = 1 - plainMix;
      if (glowFactor > 0.01) {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        for (const d of stars) {
          if (d.haloAlpha <= 0 || d.haloRadius <= 0) continue;
          const localTwinkle = smooth(
            (rippleWave - d.radialNorm * 0.65) / 0.35
          );
          const alpha = d.haloAlpha * localTwinkle * glowFactor;
          if (alpha <= 0.004) continue;

          const [r, g, b] = d.rgb;
          const glowGrad = ctx.createRadialGradient(
            d.x,
            d.y,
            0,
            d.x,
            d.y,
            d.haloRadius
          );
          glowGrad.addColorStop(
            0,
            `rgba(${r}, ${g}, ${b}, ${alpha.toFixed(3)})`
          );
          glowGrad.addColorStop(
            0.35,
            `rgba(${r}, ${g}, ${b}, ${(alpha * 0.35).toFixed(3)})`
          );
          glowGrad.addColorStop(1, `rgba(${r}, ${g}, ${b}, 0)`);
          ctx.fillStyle = glowGrad;
          ctx.beginPath();
          ctx.arc(d.x, d.y, d.haloRadius, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }

      for (const d of stars) {
        const localTwinkle = smooth((rippleWave - d.radialNorm * 0.65) / 0.35);
        if (localTwinkle <= 0.005) {
          d.currentRadius = d.radius;
          d.currentAlpha = 0;
          continue;
        }

        const appFieldFactor = d.hasApparent ? 1 : 1 - appT;
        const absFieldFactor = d.hasAbsolute
          ? 1
          : 1 -
            smooth(
              clamp(
                (scrollY - card3Seg.start) / (card3Seg.len + absoluteSeg.len),
                0,
                1
              )
            );
        const fieldAlpha =
          absT > 0
            ? lerp(appFieldFactor, absFieldFactor, absT)
            : appFieldFactor;

        const baseAlpha = lerp(d.coreAlpha, 1, plainMix);
        const alpha = clamp(baseAlpha * localTwinkle * fieldAlpha, 0, 1);
        d.currentAlpha = alpha;
        if (alpha <= 0.005) {
          d.currentRadius = 0;
          continue;
        }

        const twinkleScale =
          lerp(0.2, 1.15, Math.sin(localTwinkle * Math.PI * 0.85)) *
            localTwinkle +
          (1 - localTwinkle) * 0.2;
        const baseR =
          lerp(d.radius * 0.35, d.radius, localTwinkle) *
          lerp(1, twinkleScale, 1 - localTwinkle);

        const appR = d.hasApparent
          ? lerp(baseR, d.apparentBallR, appT)
          : baseR * (1 - appT);
        const absR = d.hasAbsolute
          ? lerp(appR, d.absoluteBallR, absT)
          : appR * (1 - absT);

        const finalR = Math.max(0.25, absR * fieldAlpha);
        d.currentRadius = finalR;

        const [r, g, b] = d.rgb.map((ch, idx) =>
          Math.round(lerp(ch, d.plainRgb[idx], plainMix))
        );
        ctx.fillStyle = `rgba(${r}, ${g}, ${b}, ${alpha.toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(d.x, d.y, finalR, 0, Math.PI * 2);
        ctx.fill();

        const coreWhite = (1 - plainMix) * localTwinkle * fieldAlpha;
        if (d.hasApparent && d.mag <= 3.5 && coreWhite > 0.01) {
          ctx.fillStyle = `rgba(255, 255, 255, ${(0.94 * coreWhite).toFixed(
            3
          )})`;
          ctx.beginPath();
          ctx.arc(d.x, d.y, finalR * 0.52, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      ctx.restore();
    }

    function updateCards(scrollY, stageHeight) {
      for (const { cfg, el: cardEl } of cardEls.values()) {
        const p = clamp((scrollY - cfg.seg.start) / cfg.seg.len, 0, 1);
        const cardH = cardEl.offsetHeight || 300;
        const centerY = Math.max(24, (stageHeight - cardH) / 2);
        let y;
        if (p < 0.28) {
          y = lerp(stageHeight + 30, centerY, smooth(p / 0.28));
        } else if (p <= 0.72) {
          y = centerY;
        } else {
          y = lerp(centerY, -cardH - 30, smooth((p - 0.72) / 0.28));
        }
        const active = p > 0 && p < 1;
        const opacity = active ? Math.min(1, p / 0.14, (1 - p) / 0.14) : 0;
        cardEl.style.opacity = active ? opacity.toFixed(3) : '0';
        cardEl.style.pointerEvents = active && opacity > 0.2 ? 'auto' : 'none';
        cardEl.style.transform = `translate3d(-50%, ${y.toFixed(1)}px, 0)`;
      }
    }

    let rafId = null;
    function syncScroll() {
      rafId = null;
      const rect = track.getBoundingClientRect();
      const vh = window.innerHeight || 800;
      const stageH = stage.offsetHeight || vh;
      const maxPin = Math.max(0, rect.height - stageH);

      if (rect.top >= 0) {
        stage.style.position = 'absolute';
        stage.style.top = '0px';
        stage.style.left = '0px';
        stage.style.width = '100%';
      } else if (rect.bottom <= stageH) {
        stage.style.position = 'absolute';
        stage.style.top = `${maxPin}px`;
        stage.style.left = '0px';
        stage.style.width = '100%';
      } else {
        stage.style.position = 'fixed';
        stage.style.top = '0px';
        stage.style.left = `${rect.left}px`;
        stage.style.width = `${rect.width}px`;
      }

      const scrollY = clamp(-rect.top, 0, scrollRange);
      drawScene(scrollY);
      updateCards(scrollY, stageH);

      const inView = rect.bottom > 0 && rect.top < vh;
      if (!inView || starVisibility <= 0.05) {
        tooltip.style.display = 'none';
        highlight.setAttribute('opacity', '0');
      } else if (selectedStar || activeStar) {
        const target = selectedStar || activeStar;
        showStar(target, target.x, target.y);
      }
    }

    function requestSync() {
      if (rafId !== null) return;
      rafId = requestAnimationFrame(syncScroll);
    }

    window.addEventListener('scroll', requestSync, { passive: true });
    window.addEventListener('resize', requestSync, { passive: true });

    track.appendChild(stage);
    container.appendChild(track);
    mountEl.replaceChildren(container);
    syncScroll();

    // --------------------------------------------------
    // TOP 50 APPARENT VS. TOP 50 ABSOLUTE SANKEY
    // --------------------------------------------------
    const sankeyRoot = document.getElementById('sankey-root');
    if (sankeyRoot) {
      sankeyRoot.style.backgroundColor = PRUSSIAN.bg;

      const allValidStars = rows
        .map((r, i) => ({
          id: String(r.source_id || i),
          name: String(
            r.display_name ||
              r.main_id ||
              (r.source_id ? `Gaia DR3 ${r.source_id}` : `Star ${i + 1}`)
          ).trim(),
          apparent: parseNum(r.phot_g_mean_mag),
          absolute: parseNum(r.absolute_g_mag_uncorrected),
          colour: parseNum(r.bp_rp),
          distance: parseNum(r.distance_geo_ly),
        }))
        .filter(
          (d) => Number.isFinite(d.apparent) && Number.isFinite(d.absolute)
        );

      const fullByApp = [...allValidStars].sort(
        (a, b) => a.apparent - b.apparent
      );
      const fullByAbs = [...allValidStars].sort(
        (a, b) => a.absolute - b.absolute
      );
      const fullAppRank = new Map(fullByApp.map((d, i) => [d.id, i]));
      const fullAbsRank = new Map(fullByAbs.map((d, i) => [d.id, i]));

      const topApp = fullByApp.slice(0, 50);
      const topAbs = fullByAbs.slice(0, 50);
      const topAppSet = new Set(topApp.map((d) => d.id));
      const topAbsSet = new Set(topAbs.map((d) => d.id));

      const byId = new Map();
      [...topApp, ...topAbs].forEach((d) => {
        byId.set(d.id, {
          ...d,
          inApp: topAppSet.has(d.id),
          inAbs: topAbsSet.has(d.id),
          appRank: fullAppRank.get(d.id),
          absRank: fullAbsRank.get(d.id),
        });
      });

      const ribbonsData = Array.from(byId.values());

      const makeLinear = (domain, range) => {
        const [d0, d1] = domain;
        const [r0, r1] = range;
        const span = d1 - d0 || 1;
        return (x) => {
          const t = clamp((x - d0) / span, 0, 1);
          return r0 + t * (r1 - r0);
        };
      };

      const appMin = topApp.length
        ? Math.min(...topApp.map((d) => d.apparent))
        : 0;
      const appMax = topApp.length
        ? Math.max(...topApp.map((d) => d.apparent))
        : 1;
      const absMin = topAbs.length
        ? Math.min(...topAbs.map((d) => d.absolute))
        : 0;
      const absMax = topAbs.length
        ? Math.max(...topAbs.map((d) => d.absolute))
        : 1;

      const apparentWidth = makeLinear([appMin, appMax], [25, 5]);
      const absoluteWidth = makeLinear([absMin, absMax], [25, 5]);

      const sWidth = 1240;
      const sHeight = 1350;
      const sMargin = { top: 120, right: 240, bottom: 60, left: 240 };
      const plotTop = sMargin.top;
      const plotBottom = sHeight - sMargin.bottom;
      const plotHeight = plotBottom - plotTop;
      const sourceX = sMargin.left;
      const targetX = sWidth - sMargin.right;
      const curveWidth = targetX - sourceX;
      const stepY = plotHeight / 49;
      const yFromTrueRank = (rank) => plotTop + rank * stepY;

      function getSankeyGeometry(d) {
        const y0 = yFromTrueRank(d.appRank);
        const y1 = yFromTrueRank(d.absRank);
        const w0 = d.inApp
          ? apparentWidth(d.apparent) / 2
          : Math.max(3, apparentWidth(appMax) * 0.25);
        const w1 = d.inAbs
          ? absoluteWidth(d.absolute) / 2
          : Math.max(3, absoluteWidth(absMax) * 0.25);
        return { y0, y1, w0, w1 };
      }

      function sankeyRibbonPath(d) {
        const { y0, y1, w0, w1 } = getSankeyGeometry(d);
        const c1 = sourceX + curveWidth * 0.38;
        const c2 = sourceX + curveWidth * 0.62;
        return [
          `M ${sourceX} ${y0 - w0}`,
          `C ${c1} ${y0 - w0}, ${c2} ${y1 - w1}, ${targetX} ${y1 - w1}`,
          `L ${targetX} ${y1 + w1}`,
          `C ${c2} ${y1 + w1}, ${c1} ${y0 + w0}, ${sourceX} ${y0 + w0}`,
          'Z',
        ].join(' ');
      }

      const sankeySvg = el('svg', {
        viewBox: `0 0 ${sWidth} ${sHeight}`,
        width: sWidth,
        height: sHeight,
        class: 'sankey-svg',
        role: 'img',
        'aria-label':
          'Top 50 apparent and top 50 absolute magnitude stars with true-rank trajectories fading outside top 50',
      });

      sankeySvg.appendChild(
        el('rect', { width: sWidth, height: sHeight, fill: PRUSSIAN.bg })
      );

      const sDefs = el('defs');
      const clipPlot = el('clipPath', { id: 'top50-plot-clip' });
      clipPlot.appendChild(
        el('rect', {
          x: 0,
          y: plotTop - 24,
          width: sWidth,
          height: plotHeight + 48,
        })
      );
      sDefs.appendChild(clipPlot);
      sankeySvg.appendChild(sDefs);

      sankeySvg.appendChild(
        el(
          'text',
          {
            x: sourceX,
            y: 38,
            'font-family': '"Arvo", Georgia, serif',
            'font-size': 24,
            fill: PRUSSIAN.textPrimary,
          },
          'Apparent magnitude (Top 50)'
        )
      );
      sankeySvg.appendChild(
        el(
          'text',
          {
            x: targetX,
            y: 38,
            'text-anchor': 'end',
            'font-family': '"Arvo", Georgia, serif',
            'font-size': 24,
            fill: PRUSSIAN.textPrimary,
          },
          'Absolute magnitude (Top 50)'
        )
      );
      sankeySvg.appendChild(
        el(
          'text',
          {
            x: sourceX,
            y: 63,
            'font-family': 'Lato, sans-serif',
            'font-size': 12,
            fill: PRUSSIAN.textMuted,
          },
          'How bright the star appears from Earth'
        )
      );
      sankeySvg.appendChild(
        el(
          'text',
          {
            x: targetX,
            y: 63,
            'text-anchor': 'end',
            'font-family': 'Lato, sans-serif',
            'font-size': 12,
            fill: PRUSSIAN.textMuted,
          },
          'How bright it would appear at 10 parsecs'
        )
      );

      sankeySvg.appendChild(
        el('line', {
          x1: sourceX,
          x2: sourceX,
          y1: plotTop - 12,
          y2: plotBottom + 12,
          stroke: 'rgba(140, 224, 255, 0.25)',
          'stroke-width': 1,
        })
      );
      sankeySvg.appendChild(
        el('line', {
          x1: targetX,
          x2: targetX,
          y1: plotTop - 12,
          y2: plotBottom + 12,
          stroke: 'rgba(140, 224, 255, 0.25)',
          'stroke-width': 1,
        })
      );

      sankeySvg.appendChild(
        el(
          'text',
          {
            x: sourceX,
            y: plotTop - 22,
            'font-family': 'Lato, sans-serif',
            'font-size': 10,
            fill: PRUSSIAN.textMuted,
          },
          'BRIGHTER'
        )
      );
      sankeySvg.appendChild(
        el(
          'text',
          {
            x: sourceX,
            y: plotBottom + 30,
            'font-family': 'Lato, sans-serif',
            'font-size': 10,
            fill: PRUSSIAN.textMuted,
          },
          'FAINTER'
        )
      );
      sankeySvg.appendChild(
        el(
          'text',
          {
            x: targetX,
            y: plotTop - 22,
            'text-anchor': 'end',
            'font-family': 'Lato, sans-serif',
            'font-size': 10,
            fill: PRUSSIAN.textMuted,
          },
          'BRIGHTER'
        )
      );
      sankeySvg.appendChild(
        el(
          'text',
          {
            x: targetX,
            y: plotBottom + 30,
            'text-anchor': 'end',
            'font-family': 'Lato, sans-serif',
            'font-size': 10,
            fill: PRUSSIAN.textMuted,
          },
          'FAINTER'
        )
      );

      const ribbonsGroup = el('g', {
        class: 'ribbons',
        'clip-path': 'url(#top50-plot-clip)',
      });

      ribbonsData.forEach((d, idxNum) => {
        const col = getBprpCss(d.colour);
        let fillAttr = col;
        let fillOp = '0.84';

        if (d.inApp && !d.inAbs) {
          const gradId = `fade-out-${idxNum}`;
          const grad = el('linearGradient', {
            id: gradId,
            x1: '0%',
            y1: '0%',
            x2: '100%',
            y2: '0%',
          });
          grad.appendChild(
            el('stop', {
              offset: '0%',
              'stop-color': col,
              'stop-opacity': '0.52',
            })
          );
          grad.appendChild(
            el('stop', {
              offset: '45%',
              'stop-color': col,
              'stop-opacity': '0.18',
            })
          );
          grad.appendChild(
            el('stop', {
              offset: '100%',
              'stop-color': col,
              'stop-opacity': '0',
            })
          );
          sDefs.appendChild(grad);
          fillAttr = `url(#${gradId})`;
          fillOp = '1';
        } else if (!d.inApp && d.inAbs) {
          const gradId = `fade-in-${idxNum}`;
          const grad = el('linearGradient', {
            id: gradId,
            x1: '0%',
            y1: '0%',
            x2: '100%',
            y2: '0%',
          });
          grad.appendChild(
            el('stop', { offset: '0%', 'stop-color': col, 'stop-opacity': '0' })
          );
          grad.appendChild(
            el('stop', {
              offset: '55%',
              'stop-color': col,
              'stop-opacity': '0.18',
            })
          );
          grad.appendChild(
            el('stop', {
              offset: '100%',
              'stop-color': col,
              'stop-opacity': '0.52',
            })
          );
          sDefs.appendChild(grad);
          fillAttr = `url(#${gradId})`;
          fillOp = '1';
        }

        ribbonsGroup.appendChild(
          el('path', {
            d: sankeyRibbonPath(d),
            fill: fillAttr,
            'fill-opacity': fillOp,
            stroke: 'none',
          })
        );
      });
      sankeySvg.appendChild(ribbonsGroup);

      const leftLabels = el('g', { class: 'labels-left' });
      topApp.forEach((d, i) => {
        leftLabels.appendChild(
          el(
            'text',
            {
              x: sourceX - 10,
              y: yFromTrueRank(i),
              dy: '0.32em',
              'text-anchor': 'end',
              'font-family': 'Lato, sans-serif',
              'font-size': '11',
              fill: PRUSSIAN.textSecondary,
            },
            d.name
          )
        );
      });
      sankeySvg.appendChild(leftLabels);

      const rightLabels = el('g', { class: 'labels-right' });
      topAbs.forEach((d, i) => {
        rightLabels.appendChild(
          el(
            'text',
            {
              x: targetX + 10,
              y: yFromTrueRank(i),
              dy: '0.32em',
              'text-anchor': 'start',
              'font-family': 'Lato, sans-serif',
              'font-size': '11',
              fill: PRUSSIAN.textSecondary,
            },
            d.name
          )
        );
      });
      sankeySvg.appendChild(rightLabels);

      const sHighlightLayer = el('g', {
        'pointer-events': 'none',
        'clip-path': 'url(#top50-plot-clip)',
      });
      const sHighlightUnderlay = el('path', {
        fill: 'none',
        stroke: PRUSSIAN.bg,
        'stroke-width': '5',
        'stroke-linejoin': 'round',
        display: 'none',
      });
      const sHighlightStroke = el('path', {
        fill: 'none',
        stroke: '#8CE0FF',
        'stroke-width': '1.6',
        'stroke-linejoin': 'round',
        display: 'none',
      });
      sHighlightLayer.appendChild(sHighlightUnderlay);
      sHighlightLayer.appendChild(sHighlightStroke);
      sankeySvg.appendChild(sHighlightLayer);

      document.querySelectorAll('.ribbon-star-tip').forEach((n) => n.remove());
      const sankeyTip = document.createElement('div');
      sankeyTip.className = 'ribbon-star-tip';
      sankeyTip.style.cssText = `position:fixed;display:none;z-index:99999;pointer-events:none;background:${PRUSSIAN.surface};color:${PRUSSIAN.textPrimary};border:1px solid ${PRUSSIAN.borderStrong};border-radius:3px;padding:12px 15px;box-shadow:0 8px 26px rgba(0,0,0,0.55);font-family:Lato,sans-serif;`;
      document.body.appendChild(sankeyTip);

      function showSankeyTooltip(d, event) {
        sankeyTip.replaceChildren();
        const title = document.createElement('div');
        title.style.cssText = `font-size:14px;font-weight:700;margin-bottom:8px;color:${PRUSSIAN.textPrimary};`;
        title.textContent = d.name;
        sankeyTip.appendChild(title);

        const rankStatus =
          d.inApp && d.inAbs
            ? `Top 50 both (#${d.appRank + 1} app · #${d.absRank + 1} abs)`
            : d.inApp
            ? `Top 50 app (#${d.appRank + 1}) · Abs rank #${
                d.absRank + 1
              } (fades out)`
            : `App rank #${d.appRank + 1} · Top 50 abs (#${
                d.absRank + 1
              }) (fades in)`;
        const unavailable = 'Not available in this catalogue';
        const details = [
          ['Rank context', rankStatus],
          [
            'Distance from Earth',
            Number.isFinite(d.distance)
              ? `${Math.round(d.distance).toLocaleString('en-IN')} light-years`
              : unavailable,
          ],
          ['Apparent magnitude', d.apparent.toFixed(2)],
          ['Absolute magnitude', d.absolute.toFixed(2)],
          [
            'BP−RP colour',
            Number.isFinite(d.colour) ? d.colour.toFixed(2) : unavailable,
          ],
        ];

        details.forEach(([label, value]) => {
          const row = document.createElement('div');
          row.style.cssText =
            'display:flex;justify-content:space-between;gap:18px;font-size:12px;line-height:1.7;';
          const k = document.createElement('span');
          k.style.color = PRUSSIAN.textMuted;
          k.textContent = label;
          const v = document.createElement('span');
          v.style.cssText = `font-weight:600;text-align:right;max-width:230px;color:${PRUSSIAN.textPrimary};`;
          v.textContent = value;
          row.append(k, v);
          sankeyTip.appendChild(row);
        });

        sankeyTip.style.display = 'block';
        const rect = sankeyTip.getBoundingClientRect();
        let x = event.clientX + 16;
        let y = event.clientY + 16;
        if (x + rect.width > window.innerWidth - 12)
          x = event.clientX - rect.width - 16;
        if (y + rect.height > window.innerHeight - 12)
          y = event.clientY - rect.height - 16;
        sankeyTip.style.left = `${Math.max(8, x)}px`;
        sankeyTip.style.top = `${Math.max(8, y)}px`;
      }

      function findNearestSankeyStar(mouseX, mouseY) {
        const t = clamp((mouseX - sourceX) / curveWidth, 0, 1);
        let nearest = null;
        let nearestDistance = 16;
        ribbonsData.forEach((d) => {
          const { y0, y1 } = getSankeyGeometry(d);
          const mt = 1 - t;
          const y =
            mt ** 3 * y0 +
            3 * mt ** 2 * t * y0 +
            3 * mt * t ** 2 * y1 +
            t ** 3 * y1;
          const distance = Math.abs(mouseY - y);
          if (distance < nearestDistance) {
            nearestDistance = distance;
            nearest = d;
          }
        });
        return nearest;
      }

      sankeySvg.addEventListener('pointermove', (event) => {
        const rect = sankeySvg.getBoundingClientRect();
        const scaleX = sWidth / (rect.width || sWidth);
        const scaleY = sHeight / (rect.height || sHeight);
        const mouseX = (event.clientX - rect.left) * scaleX;
        const mouseY = (event.clientY - rect.top) * scaleY;
        const activeSankeyStar =
          mouseX < sourceX ||
          mouseX > targetX ||
          mouseY < plotTop ||
          mouseY > plotBottom
            ? null
            : findNearestSankeyStar(mouseX, mouseY);

        if (activeSankeyStar) {
          const path = sankeyRibbonPath(activeSankeyStar);
          sHighlightUnderlay.setAttribute('d', path);
          sHighlightUnderlay.removeAttribute('display');
          sHighlightStroke.setAttribute('d', path);
          sHighlightStroke.removeAttribute('display');
          showSankeyTooltip(activeSankeyStar, event);
        } else {
          sHighlightUnderlay.setAttribute('display', 'none');
          sHighlightStroke.setAttribute('display', 'none');
          sankeyTip.style.display = 'none';
        }
      });

      sankeySvg.addEventListener('pointerleave', () => {
        sHighlightUnderlay.setAttribute('display', 'none');
        sHighlightStroke.setAttribute('display', 'none');
        sankeyTip.style.display = 'none';
      });

      sankeySvg.appendChild(
        el(
          'text',
          {
            x: sWidth / 2,
            y: sHeight - 16,
            'text-anchor': 'middle',
            'font-family': 'Lato, sans-serif',
            'font-size': 11,
            fill: PRUSSIAN.textMuted,
          },
          'Colours of the stars are taken from the BP − RP index'
        )
      );

      sankeyRoot.replaceChildren(sankeySvg);
    }

    // --------------------------------------------------
    // CHAPTER 02: TEMPERATURE & COLOUR VISUALISATIONS
    // --------------------------------------------------
    const chart1Mount = document.getElementById('ch2-chart-1');
    const scrollySection = document.getElementById('hr-scrolly');
    const chart2Mount = document.getElementById('ch2-chart-2');
    const notesMount = document.getElementById('ch2-data-notes');

    if (chart1Mount && scrollySection && chart2Mount && notesMount) {
      chart1Mount.style.backgroundColor = PRUSSIAN.bg;
      scrollySection.style.backgroundColor = PRUSSIAN.bg;
      chart2Mount.style.backgroundColor = PRUSSIAN.bg;
      notesMount.style.backgroundColor = PRUSSIAN.bg;

      const luminosityColumn = [
        'lum_flame',
        'luminosity',
        'luminosity_lsun',
      ].find((column) =>
        rows.some((d) => Object.prototype.hasOwnProperty.call(d, column))
      );

      const solarTemperature = 5772;
      const allParsedStars = rows.map((d) => {
        const rawId = d.source_id != null ? String(d.source_id) : '';
        const cleanProper =
          typeof d.proper_name_clean === 'string'
            ? d.proper_name_clean.trim()
            : '';
        const temp = parseNum(d.teff_gspphot);
        const luminosity = luminosityColumn
          ? parseNum(d[luminosityColumn])
          : NaN;
        const bpRp = parseNum(d.bp_rp);
        const absMag = parseNum(d.absolute_g_mag_uncorrected);
        const radius =
          Number.isFinite(temp) &&
          temp > 0 &&
          Number.isFinite(luminosity) &&
          luminosity > 0
            ? Math.sqrt(luminosity) * Math.pow(solarTemperature / temp, 2)
            : NaN;

        return {
          id: rawId,
          name: d.display_name || d.main_id || 'Unidentified star',
          properName: cleanProper || null,
          temp,
          g: parseNum(d.phot_g_mean_mag),
          bpRp,
          absMag,
          luminosity,
          radius,
        };
      });

      const temperatureStars = allParsedStars.filter(
        (d) =>
          Number.isFinite(d.temp) &&
          d.temp > 0 &&
          Number.isFinite(d.luminosity) &&
          d.luminosity > 0
      );

      const hrStars = allParsedStars.filter(
        (d) => Number.isFinite(d.bpRp) && Number.isFinite(d.absMag)
      );

      if (hrStars.length === 0) {
        throw new Error(
          'No stars found with both bp_rp and absolute_g_mag_uncorrected.'
        );
      }

      // Cool/red (3000K) to hot/blue (42000K) using the artwork stops
      const colour = d3
        .scaleLinear()
        .domain([3000, 4200, 5800, 8500, 16000, 35000])
        .range([
          '#F7C628',
          '#E88738',
          '#CE7A8A',
          '#B4B5DC',
          '#38B2E8',
          '#8CE0FF',
        ])
        .interpolate(d3.interpolateRgb)
        .clamp(true);

      // Low BP-RP (hot/blue) to high BP-RP (cool/gold)
      const bpRpColour = d3
        .scaleLinear()
        .domain(PRUSSIAN.bprpStops.map(([v]) => v))
        .range(
          PRUSSIAN.bprpStops.map(([, [r, g, b]]) => `rgb(${r}, ${g}, ${b})`)
        )
        .interpolate(d3.interpolateRgb)
        .clamp(true);

      const validRadii = hrStars
        .map((d) => d.radius)
        .filter((r) => Number.isFinite(r) && r > 0)
        .sort(d3.ascending);
      const radiusDomain =
        validRadii.length > 1
          ? [d3.quantile(validRadii, 0.05), d3.quantile(validRadii, 0.95)]
          : [0.1, 10];
      const starSize = d3
        .scaleSqrt()
        .domain(radiusDomain)
        .range([3, 6])
        .clamp(true);
      const getStarPointRadius = (d) =>
        Number.isFinite(d.radius) && d.radius > 0 ? starSize(d.radius) : 3.2;

      function createChart(targetEl, title, subtitle, height = 540) {
        const width = 1192;
        const margin = { top: 45, right: 45, bottom: 80, left: 80 };
        const innerWidth = width - margin.left - margin.right;
        const innerHeight = height - margin.top - margin.bottom;

        const section = document.createElement('div');
        section.style.cssText = `width:100%;margin:0 auto;background:${PRUSSIAN.bg};`;

        const heading = document.createElement('div');
        heading.style.cssText = `
          max-width: 900px;
          margin: 0 0 18px ${margin.left}px;
        `;

        const titleElement = document.createElement('div');
        titleElement.textContent = title;
        titleElement.style.cssText = `
          font-family: 'Arvo', Georgia, serif;
          font-size: 24px;
          line-height: 1.3;
          margin-bottom: 10px;
          color: ${PRUSSIAN.textPrimary};
        `;

        const subtitleElement = document.createElement('div');
        subtitleElement.textContent = subtitle;
        subtitleElement.style.cssText = `
          font-family: 'Lato', Arial, sans-serif;
          font-size: 16px;
          line-height: 1.24;
          color: ${PRUSSIAN.textMuted};
          max-width: 720px;
        `;

        heading.append(titleElement, subtitleElement);

        const svg = d3
          .create('svg')
          .attr('viewBox', `0 0 ${width} ${height}`)
          .attr('width', '100%')
          .attr('preserveAspectRatio', 'xMidYMid meet')
          .style('display', 'block')
          .style('background', PRUSSIAN.bg)
          .style('overflow', 'visible');

        const plot = svg
          .append('g')
          .attr('transform', `translate(${margin.left}, ${margin.top})`);

        section.append(heading, svg.node());
        targetEl.replaceChildren(section);

        return { plot, width, height, innerWidth, innerHeight };
      }

      function styleAxes(plot) {
        plot
          .selectAll('.domain')
          .attr('stroke', PRUSSIAN.axisStroke)
          .attr('stroke-width', 0.9);
        plot.selectAll('.tick line').attr('stroke', PRUSSIAN.axisStroke);
        plot
          .selectAll('.tick text')
          .attr('fill', PRUSSIAN.textSecondary)
          .style('font-family', 'Lato, Arial, sans-serif')
          .style('font-size', '12px');
      }

      function addAxisLabel(plot, x, y, text, rotation = 0) {
        plot
          .append('text')
          .attr('transform', rotation ? `rotate(${rotation})` : null)
          .attr('x', x)
          .attr('y', y)
          .attr('text-anchor', 'middle')
          .attr('fill', PRUSSIAN.textSecondary)
          .style('font-family', 'Lato, Arial, sans-serif')
          .style('font-size', '13px')
          .text(text);
      }

      function addStarAnnotations(plot, data, options = {}) {
        const x = options.x || ((d) => d.x);
        const y = options.y || ((d) => d.y);
        const label = options.label || ((d) => d.properName);
        const maxLabels = options.maxLabels || 16;
        const fontSize = options.fontSize || 11;
        const lineColour = options.lineColour || PRUSSIAN.textMuted;
        const textColour = options.textColour || PRUSSIAN.textPrimary;
        const defaultRise = options.diagonalRise || 18;
        const defaultRun = options.diagonalRun || 28;
        const lineGap = options.lineGap || 8;
        const minLabelGap = options.minLabelGap || 20;
        const configs = options.configs || {};

        const selected = data
          .filter(
            (d) => label(d) && Number.isFinite(x(d)) && Number.isFinite(y(d))
          )
          .slice(0, maxLabels);

        const items = selected.map((d) => {
          const name = label(d);
          const cfg = configs[name] || {};
          const side = cfg.side || options.direction || 'right';
          const sign = side === 'right' ? 1 : -1;
          const run = cfg.run != null ? cfg.run : defaultRun;
          const rise = cfg.rise != null ? cfg.rise : defaultRise;
          const px = x(d);
          const py = y(d);
          const elbowX = px + sign * run;
          const elbowY = py - rise;

          return {
            d,
            name,
            px,
            py,
            sign,
            run,
            rise,
            elbowX,
            elbowY,
            shelfY: elbowY,
            shelfWidth: cfg.shelfWidth || null,
          };
        });

        ['right', 'left'].forEach((sideKey) => {
          const signVal = sideKey === 'right' ? 1 : -1;
          const group = items
            .filter((it) => it.sign === signVal)
            .sort((a, b) => a.shelfY - b.shelfY);
          for (let i = 1; i < group.length; i++) {
            const prev = group[i - 1];
            const curr = group[i];
            if (curr.shelfY - prev.shelfY < minLabelGap) {
              curr.shelfY = prev.shelfY + minLabelGap;
            }
          }
        });

        const annotations = plot.append('g').attr('class', 'star-annotations');

        items.forEach((it) => {
          const cfg = configs[it.name] || {};
          const text = annotations
            .append('text')
            .attr('font-family', 'Lato, sans-serif')
            .attr('font-size', fontSize)
            .attr('font-weight', 600)
            .attr('fill', textColour)
            .attr('text-anchor', 'middle')
            .text(it.name);

          const textWidth = text.node().getComputedTextLength();
          const horizontalLength =
            it.shelfWidth != null
              ? Math.max(it.shelfWidth, textWidth + lineGap)
              : textWidth + lineGap * 2;
          const endX = it.elbowX + it.sign * horizontalLength;

          const adjustedElbowX =
            it.px +
            it.sign *
              Math.max(
                12,
                Math.abs(it.shelfY - it.py) * (it.run / Math.max(8, it.rise))
              );

          annotations
            .insert('path', 'text')
            .attr(
              'd',
              `M ${it.px},${it.py} L ${adjustedElbowX},${it.shelfY} L ${endX},${it.shelfY}`
            )
            .attr('fill', 'none')
            .attr('stroke', lineColour)
            .attr('stroke-width', 1)
            .attr('stroke-linecap', 'round')
            .attr('stroke-linejoin', 'round');

          text.attr('x', (adjustedElbowX + endX) / 2).attr('y', it.shelfY - 5);
          if (cfg.labelOffsetX) {
            text.attr('dx', cfg.labelOffsetX);
          }
        });

        return annotations;
      }

      function addFastStarHover(plot, starsList, options = {}) {
        const x = options.x || ((d) => d.x);
        const y = options.y || ((d) => d.y);
        const radius = options.radius || 18;
        const tooltip = options.tooltip;
        const moveTooltip = options.moveTooltip;
        const formatSubtext =
          options.formatSubtext ||
          ((d) =>
            `Temperature: ${Math.round(d.temp).toLocaleString('en-IN')} K`);

        const delaunay = d3.Delaunay.from(starsList, x, y);
        const svgNode = plot.node().ownerSVGElement;
        const svg = d3.select(svgNode);

        const focusRing = plot
          .append('circle')
          .attr('r', 6)
          .attr('fill', 'none')
          .attr('stroke', '#8CE0FF')
          .attr('stroke-width', 1.4)
          .style('pointer-events', 'none')
          .style('display', 'none');

        let activeStar = null;

        svg
          .on('pointermove.star-hover', (event) => {
            const [mouseX, mouseY] = d3.pointer(event, plot.node());
            const idx = delaunay.find(mouseX, mouseY);
            const candidate = idx >= 0 ? starsList[idx] : null;
            let nearestStar = null;
            if (candidate) {
              const dx = x(candidate) - mouseX;
              const dy = y(candidate) - mouseY;
              if (dx * dx + dy * dy <= radius * radius) {
                nearestStar = candidate;
              }
            }

            if (nearestStar !== activeStar) {
              activeStar = nearestStar;
              if (activeStar) {
                focusRing
                  .attr('cx', x(activeStar))
                  .attr('cy', y(activeStar))
                  .style('display', null);
                tooltip.html('');
                tooltip
                  .append('div')
                  .style('font-size', '13px')
                  .style('font-weight', '700')
                  .style('margin-bottom', '2px')
                  .style('color', PRUSSIAN.textPrimary)
                  .text(activeStar.name || `Gaia DR3 ${activeStar.id}`);
                tooltip
                  .append('div')
                  .style('font-size', '12px')
                  .style('color', PRUSSIAN.textMuted)
                  .text(formatSubtext(activeStar));
                tooltip.style('display', 'block');
              } else {
                focusRing.style('display', 'none');
                tooltip.style('display', 'none');
              }
            }

            if (activeStar && moveTooltip) {
              moveTooltip(event);
            }
          })
          .on('pointerleave.star-hover', () => {
            activeStar = null;
            focusRing.style('display', 'none');
            tooltip.style('display', 'none');
          });
      }

      if (temperatureStars.length > 0) {
        const grid7BinWidth = 500;
        const grid7Min = 3000;
        const grid7Max = 25000;
        const grid7Stars = temperatureStars.filter(
          (star) => star.temp >= grid7Min && star.temp <= grid7Max
        );

        const {
          plot: grid7Plot,
          innerWidth: grid7Width,
          innerHeight: grid7Height,
        } = createChart(
          chart1Mount,
          chart1Mount.dataset.chartTitle ||
            'Stellar Distribution of Temperature',
          chart1Mount.dataset.chartSubtitle ||
            'Distribution of effective temperature estimates across stars in the catalogue.'
        );

        const grid7Bins = d3
          .bin()
          .value((d) => d.temp)
          .domain([grid7Min, grid7Max])
          .thresholds(
            d3.range(grid7Min + grid7BinWidth, grid7Max, grid7BinWidth)
          )(grid7Stars);

        const grid7X = d3
          .scaleLinear()
          .domain([grid7Min, grid7Max])
          .range([0, grid7Width]);

        const grid7Y = d3
          .scaleLinear()
          .domain([0, d3.max(grid7Bins, (d) => d.length) || 1])
          .range([grid7Height, 0]);

        grid7Plot
          .append('g')
          .call(d3.axisLeft(grid7Y).ticks(5))
          .call((g) => g.select('.domain').attr('stroke', PRUSSIAN.axisStroke))
          .call((g) =>
            g.selectAll('.tick line').attr('stroke', PRUSSIAN.axisStroke)
          );

        grid7Plot
          .append('g')
          .attr('class', 'gridlines')
          .call(
            d3.axisLeft(grid7Y).ticks(5).tickSize(-grid7Width).tickFormat('')
          )
          .call((g) => g.select('.domain').remove())
          .call((g) =>
            g
              .selectAll('.tick line')
              .attr('stroke', PRUSSIAN.gridStroke)
              .attr('stroke-dasharray', '2,4')
          );

        const grid7Points = grid7Stars.map((d) => {
          const bin = grid7Bins.find(
            (b, i) =>
              d.temp >= b.x0 &&
              (d.temp < b.x1 || (i === grid7Bins.length - 1 && d.temp <= b.x1))
          );
          const binCount = bin ? bin.length : 0;
          const top = grid7Y(binCount);
          let hash = 0;
          const id = String(d.id);
          for (let i = 0; i < id.length; i++) {
            hash = (hash * 31 + id.charCodeAt(i)) >>> 0;
          }
          const randomX = (hash % 10000) / 10000;
          hash = (hash * 1664525 + 1013904223) >>> 0;
          const randomY = hash / 4294967296;

          return {
            ...d,
            x: grid7X(d.temp) + (randomX - 0.5) * 7,
            y: grid7Height - randomY * (grid7Height - top),
          };
        });

        const grid7Size = d3
          .scaleSqrt()
          .domain(radiusDomain)
          .range([3, 6])
          .clamp(true);

        grid7Plot
          .append('g')
          .attr('opacity', 0.92)
          .selectAll('circle')
          .data(grid7Points)
          .join('circle')
          .attr('cx', (d) => d.x)
          .attr('cy', (d) => d.y)
          .attr('r', (d) =>
            Number.isFinite(d.luminosity) && d.luminosity > 0
              ? grid7Size(
                  Math.sqrt(d.luminosity) *
                    Math.pow(solarTemperature / d.temp, 2)
                )
              : 0.9
          )
          .attr('fill', (d) => colour(d.temp));

        addStarAnnotations(grid7Plot, grid7Points, {
          x: (d) => d.x,
          y: (d) => d.y,
          direction: 'right',
          maxLabels: 12,
        });

        const grid7Tooltip = d3
          .select(document.body)
          .append('div')
          .style('position', 'fixed')
          .style('display', 'none')
          .style('z-index', '99999')
          .style('pointer-events', 'none')
          .style('background', PRUSSIAN.surface)
          .style('color', PRUSSIAN.textPrimary)
          .style('border', `1px solid ${PRUSSIAN.borderStrong}`)
          .style('border-radius', '3px')
          .style('padding', '9px 13px')
          .style('min-width', '145px')
          .style('box-shadow', '0 6px 22px rgba(0,0,0,0.45)')
          .style('font-family', 'Lato, Arial, sans-serif')
          .style('line-height', '1.5');

        function grid7MoveTooltip(event) {
          let left = event.clientX + 14;
          let top = event.clientY + 14;
          if (left + 190 > window.innerWidth - 8) left = event.clientX - 204;
          if (top + 64 > window.innerHeight - 8) top = event.clientY - 78;
          grid7Tooltip.style('left', `${left}px`).style('top', `${top}px`);
        }

        addFastStarHover(grid7Plot, grid7Points, {
          x: (d) => d.x,
          y: (d) => d.y,
          radius: 20,
          tooltip: grid7Tooltip,
          moveTooltip: grid7MoveTooltip,
        });

        grid7Plot
          .append('g')
          .attr('transform', `translate(0,${grid7Height})`)
          .call(
            d3
              .axisBottom(grid7X)
              .ticks(9)
              .tickFormat((d) => `${(d / 1000).toFixed(0)}k`)
          );

        styleAxes(grid7Plot);
        addAxisLabel(
          grid7Plot,
          grid7Width / 2,
          grid7Height + 55,
          'Effective temperature (K)'
        );
        addAxisLabel(
          grid7Plot,
          -grid7Height / 2,
          -55,
          'Number of stars (approx.)',
          -90
        );

        const grid7Peak = d3.greatest(grid7Bins, (bin) => bin.length);
        if (grid7Peak) {
          const grid7PeakX = grid7X((grid7Peak.x0 + grid7Peak.x1) / 2);
          const grid7PeakY = grid7Y(grid7Peak.length);
          grid7Plot
            .append('line')
            .attr('x1', grid7PeakX)
            .attr('x2', grid7PeakX)
            .attr('y1', grid7PeakY - 8)
            .attr('y2', Math.max(0, grid7PeakY - 35))
            .attr('stroke', PRUSSIAN.textMuted)
            .attr('stroke-width', 0.8);
        }
      }

      const bpRpExtent = d3.extent(hrStars, (d) => d.bpRp);
      const absMagExtent = d3.extent(hrStars, (d) => d.absMag);

      const bpRpMin = Math.min(
        -0.4,
        Math.floor((bpRpExtent[0] - 0.1) * 10) / 10
      );
      const bpRpMax = Math.max(5.4, Math.ceil((bpRpExtent[1] + 0.1) * 10) / 10);
      const absMagBrightest = Math.min(
        -12,
        Math.floor((absMagExtent[0] - 0.5) * 2) / 2
      );
      const absMagFaintest = Math.max(
        10,
        Math.ceil((absMagExtent[1] + 0.5) * 2) / 2
      );

      const hrChart = createChart(
        chart2Mount,
        scrollySection.dataset.chartTitle ||
          'The brightness and colour of stars',
        scrollySection.dataset.chartSubtitle || '',
        610
      );

      const {
        plot: hrPlot,
        innerWidth: hrWidth,
        innerHeight: hrHeight,
      } = hrChart;

      const hrX = d3
        .scaleLinear()
        .domain([bpRpMin, bpRpMax])
        .range([0, hrWidth]);

      const hrY = d3
        .scaleLinear()
        .domain([absMagFaintest, absMagBrightest])
        .range([hrHeight, 0]);

      hrPlot
        .append('g')
        .call(d3.axisLeft(hrY).ticks(8).tickSize(-hrWidth).tickFormat(''))
        .call((g) => g.select('.domain').remove())
        .call((g) =>
          g
            .selectAll('line')
            .attr('stroke', PRUSSIAN.gridStroke)
            .attr('stroke-dasharray', '2,4')
        );

      hrPlot
        .append('g')
        .attr('class', 'hr-stars-layer')
        .attr('opacity', 0.9)
        .selectAll('circle')
        .data(hrStars)
        .join('circle')
        .attr('cx', (d) => hrX(d.bpRp))
        .attr('cy', (d) => hrY(d.absMag))
        .attr('r', (d) => getStarPointRadius(d))
        .attr('fill', (d) => bpRpColour(d.bpRp));

      const section8Configs = {
        "Herschel's Garnet Star": {
          side: 'right',
          run: 28,
          rise: 18,
          shelfWidth: 110,
        },
        Miram: { side: 'right', run: 28, rise: 18, shelfWidth: 52 },
        Schedar: { side: 'right', run: 28, rise: 18, shelfWidth: 58 },
        Segin: { side: 'left', run: 28, rise: 18, shelfWidth: 48 },
        'Gorgonea Secunda': {
          side: 'left',
          run: 28,
          rise: 18,
          shelfWidth: 105,
        },
        Ruchbah: { side: 'right', run: 28, rise: 18, shelfWidth: 58 },
        Misam: { side: 'right', run: 28, rise: 18, shelfWidth: 52 },
        'MOAI 1': { side: 'left', run: 28, rise: 18, shelfWidth: 54 },
        Adhil: { side: 'right', run: 28, rise: 18, shelfWidth: 48 },
        Errai: { side: 'right', run: 28, rise: 18, shelfWidth: 50 },
        Achird: { side: 'right', run: 28, rise: 18, shelfWidth: 52 },
        'Gorgonea Quarta': {
          side: 'left',
          run: 28,
          rise: 18,
          shelfWidth: 105,
        },
      };

      const hrAnnotationsGroup = addStarAnnotations(hrPlot, hrStars, {
        x: (d) => hrX(d.bpRp),
        y: (d) => hrY(d.absMag),
        direction: 'right',
        maxLabels: 14,
        diagonalRise: 18,
        diagonalRun: 28,
        minLabelGap: 22,
        configs: section8Configs,
      });

      const defs = hrPlot.append('defs');
      const spotlightMask = defs
        .append('mask')
        .attr('id', 'hr-spotlight-mask')
        .attr('maskUnits', 'userSpaceOnUse')
        .attr('x', 0)
        .attr('y', 0)
        .attr('width', hrWidth)
        .attr('height', hrHeight);

      spotlightMask
        .append('rect')
        .attr('x', 0)
        .attr('y', 0)
        .attr('width', hrWidth)
        .attr('height', hrHeight)
        .attr('fill', '#ffffff');

      const spotlightHole = spotlightMask
        .append('path')
        .attr('fill', '#000000')
        .attr('d', '');

      const veilLayer = hrPlot
        .append('g')
        .attr('class', 'hr-spotlight-veil')
        .style('pointer-events', 'none')
        .style('opacity', 0)
        .style('transition', 'opacity 220ms ease');

      veilLayer
        .append('rect')
        .attr('x', 0)
        .attr('y', 0)
        .attr('width', hrWidth)
        .attr('height', hrHeight)
        .attr('fill', 'rgba(4, 14, 30, 0.78)')
        .attr('mask', 'url(#hr-spotlight-mask)');

      const spotlightOutline = veilLayer
        .append('path')
        .attr('fill', 'none')
        .attr('stroke', 'rgba(140, 224, 255, 0.42)')
        .attr('stroke-width', 1.1)
        .attr('stroke-dasharray', '4,4')
        .attr('d', '');

      const regionPaths = {
        'main-sequence': `M ${hrX(-0.35)},${hrY(-3.5)} L ${hrX(0.35)},${hrY(
          -5.5
        )} L ${hrX(2.4)},${hrY(9.0)} L ${hrX(1.35)},${hrY(9.5)} Z`,
        giants: `M ${hrX(0.65)},${hrY(-5.2)} L ${hrX(bpRpMax)},${hrY(
          -5.2
        )} L ${hrX(bpRpMax)},${hrY(1.4)} L ${hrX(0.65)},${hrY(1.4)} Z`,
        supergiants: `M ${hrX(bpRpMin)},${hrY(absMagBrightest)} L ${hrX(
          bpRpMax
        )},${hrY(absMagBrightest)} L ${hrX(bpRpMax)},${hrY(-2.4)} L ${hrX(
          bpRpMin
        )},${hrY(-2.4)} Z`,
        'faint-dwarfs': `M ${hrX(bpRpMin)},${hrY(4.2)} L ${hrX(bpRpMax)},${hrY(
          4.2
        )} L ${hrX(bpRpMax)},${hrY(absMagFaintest)} L ${hrX(bpRpMin)},${hrY(
          absMagFaintest
        )} Z`,
      };

      let currentRegion = null;
      function applyHrSpotlight(regionKey) {
        const activeRegion = regionKey || 'full';
        if (activeRegion === currentRegion) return;
        currentRegion = activeRegion;

        if (activeRegion === 'full') {
          veilLayer.style('opacity', 0);
          hrAnnotationsGroup.style('opacity', 1);
          return;
        }

        const pathD = regionPaths[activeRegion] || '';
        spotlightHole.attr('d', pathD);
        spotlightOutline.attr('d', pathD);
        veilLayer.style('opacity', 1);
        hrAnnotationsGroup.style('opacity', 0.35);
      }

      const hr8Tooltip = d3
        .select(document.body)
        .append('div')
        .style('position', 'fixed')
        .style('display', 'none')
        .style('z-index', '99999')
        .style('pointer-events', 'none')
        .style('background', PRUSSIAN.surface)
        .style('color', PRUSSIAN.textPrimary)
        .style('border', `1px solid ${PRUSSIAN.borderStrong}`)
        .style('border-radius', '3px')
        .style('padding', '9px 13px')
        .style('min-width', '145px')
        .style('box-shadow', '0 6px 22px rgba(0,0,0,0.45)')
        .style('font-family', 'Lato, Arial, sans-serif')
        .style('line-height', '1.25');

      function hr8MoveTooltip(event) {
        let left = event.clientX + 14;
        let top = event.clientY + 14;
        if (left + 190 > window.innerWidth - 8) left = event.clientX - 204;
        if (top + 64 > window.innerHeight - 8) top = event.clientY - 78;
        hr8Tooltip.style('left', `${left}px`).style('top', `${top}px`);
      }

      addFastStarHover(hrPlot, hrStars, {
        x: (d) => hrX(d.bpRp),
        y: (d) => hrY(d.absMag),
        radius: 20,
        tooltip: hr8Tooltip,
        moveTooltip: hr8MoveTooltip,
        formatSubtext: (d) =>
          `BP − RP: ${d.bpRp.toFixed(2)} · Mv: ${d.absMag.toFixed(2)}`,
      });

      hrPlot
        .append('g')
        .attr('transform', `translate(0,${hrHeight})`)
        .call(
          d3
            .axisBottom(hrX)
            .ticks(10)
            .tickFormat((d) => d.toFixed(1))
        );

      hrPlot.append('g').call(d3.axisLeft(hrY).ticks(8));
      styleAxes(hrPlot);
      addAxisLabel(
        hrPlot,
        hrWidth / 2,
        hrHeight + 57,
        'Gaia colour index (BP − RP)'
      );
      addAxisLabel(hrPlot, -hrHeight / 2, -55, 'Absolute magnitude', -90);

      const stepCards = Array.from(
        scrollySection.querySelectorAll('.hr-step-card')
      );
      stepCards.forEach((card) => {
        card.style.background = PRUSSIAN.surfaceCard;
        card.style.color = PRUSSIAN.textPrimary;
        card.style.borderColor = PRUSSIAN.borderStrong;
      });

      let activeCard = null;
      let scrollTicking = false;

      function syncHrScrollStep() {
        scrollTicking = false;
        if (!stepCards.length) return;
        const focusLine = window.innerHeight * 0.52;
        let bestCard = stepCards[0];
        let bestDistance = Infinity;
        for (let i = 0; i < stepCards.length; i++) {
          const rect = stepCards[i].getBoundingClientRect();
          const dist = Math.abs(rect.top + rect.height * 0.5 - focusLine);
          if (dist < bestDistance) {
            bestDistance = dist;
            bestCard = stepCards[i];
          }
        }
        if (bestCard !== activeCard) {
          if (activeCard) activeCard.classList.remove('is-active');
          bestCard.classList.add('is-active');
          activeCard = bestCard;
          applyHrSpotlight(bestCard.dataset.hrRegion || 'full');
        }
      }

      function onScrollOrResize() {
        if (!scrollTicking) {
          scrollTicking = true;
          requestAnimationFrame(syncHrScrollStep);
        }
      }

      window.addEventListener('scroll', onScrollOrResize, { passive: true });
      window.addEventListener('resize', onScrollOrResize, { passive: true });
      syncHrScrollStep();

      const note = document.createElement('div');
      note.style.cssText = `
        max-width: 900px;
        margin: 0 auto;
        padding: 18px 12px;
        border-top: 1px solid ${PRUSSIAN.borderSubtle};
        font-family: Lato, Arial, sans-serif;
        font-size: 12px;
        line-height: 1.8;
        color: ${PRUSSIAN.textMuted};
      `;
      note.innerHTML = `
        <strong style="color:${PRUSSIAN.textSecondary};">DATA NOTES</strong><br>
        Temperature and radius distribution: ${temperatureStars.length.toLocaleString(
          'en-IN'
        )} stars with valid temperature and luminosity estimates.<br>
        Magnitude-colour diagram: ${hrStars.length.toLocaleString(
          'en-IN'
        )} stars with valid absolute G magnitude and BP − RP colour index.<br>
        Stellar radii are estimated using the Stefan-Boltzmann law where luminosity (solar units) and temperature (kelvin) are available.<br>
        Circle sizes use a square-root scale with the 5th and 95th percentile radius values as display limits. Extreme values are capped for legibility.<br>
        Absolute magnitudes are uncorrected for interstellar extinction.
      `;
      notesMount.replaceChildren(note);
    }

    // --------------------------------------------------
    // CHAPTER 03: 3D STAR POINTS + COORDINATE FRAME
    // --------------------------------------------------
    const ch3Mount = document.getElementById('ch3-webgl-mount');
    const ch3ResetBtn = document.getElementById('ch3-reset-view');

    if (ch3Mount) {
      ch3Mount.style.backgroundColor = PRUSSIAN.bg;
      if (ch3ResetBtn) {
        ch3ResetBtn.style.background = PRUSSIAN.surface;
        ch3ResetBtn.style.color = PRUSSIAN.textPrimary;
        ch3ResetBtn.style.borderColor = PRUSSIAN.borderStrong;
      }

      try {
        const coneStarsRaw = (Array.isArray(rows) ? rows : [])
          .map((d) => {
            const distPc = parseNum(d.distance_geo_pc ?? d.r_med_geo);
            const raDeg = parseNum(d.ra);
            const decDeg = parseNum(d.dec);
            const bpRp = parseNum(d.bp_rp);
            const absMag = parseNum(d.absolute_g_mag_uncorrected);
            const errLo = parseNum(d.distance_uncertainty_lower_pc);
            const errHi = parseNum(d.distance_uncertainty_upper_pc);
            const rLo = parseNum(d.r_lo_geo);
            const rHi = parseNum(d.r_hi_geo);

            return {
              id: d.source_id != null ? String(d.source_id) : '',
              name: d.display_name || d.main_id || 'Unidentified star',
              raDeg,
              decDeg,
              distPc,
              absMag: Number.isFinite(absMag) ? absMag : null,
              errLo: Number.isFinite(errLo) ? Math.abs(errLo) : null,
              errHi: Number.isFinite(errHi) ? Math.abs(errHi) : null,
              rLo: Number.isFinite(rLo) ? rLo : null,
              rHi: Number.isFinite(rHi) ? rHi : null,
              bpRp,
            };
          })
          .filter(
            (d) =>
              Number.isFinite(d.raDeg) &&
              Number.isFinite(d.decDeg) &&
              Number.isFinite(d.distPc) &&
              d.distPc > 0
          );

        if (!coneStarsRaw.length) {
          throw new Error(
            'No rows found with valid ra, dec, and distance_geo_pc.'
          );
        }

        let sinSum = 0;
        let cosSum = 0;
        let decSum = 0;
        for (const s of coneStarsRaw) {
          const raRad = (s.raDeg * Math.PI) / 180;
          sinSum += Math.sin(raRad);
          cosSum += Math.cos(raRad);
          decSum += s.decDeg;
        }
        const ra0 = Math.atan2(
          sinSum / coneStarsRaw.length,
          cosSum / coneStarsRaw.length
        );
        const dec0 = ((decSum / coneStarsRaw.length) * Math.PI) / 180;

        let minPx = Infinity;
        let maxPx = -Infinity;
        let minPy = Infinity;
        let maxPy = -Infinity;

        const projected = coneStarsRaw.map((s) => {
          const ra = (s.raDeg * Math.PI) / 180;
          const dec = (s.decDeg * Math.PI) / 180;
          const dra = ra - ra0;
          const cosc =
            Math.sin(dec0) * Math.sin(dec) +
            Math.cos(dec0) * Math.cos(dec) * Math.cos(dra);
          const safeCosc =
            Math.abs(cosc) < 1e-4 ? (cosc >= 0 ? 1e-4 : -1e-4) : cosc;

          const px = (Math.cos(dec) * Math.sin(dra)) / safeCosc;
          const py =
            -(
              Math.cos(dec0) * Math.sin(dec) -
              Math.sin(dec0) * Math.cos(dec) * Math.cos(dra)
            ) / safeCosc;

          if (px < minPx) minPx = px;
          if (px > maxPx) maxPx = px;
          if (py < minPy) minPy = py;
          if (py > maxPy) maxPy = py;

          return { ...s, px, py };
        });

        const midPx = (minPx + maxPx) * 0.5;
        const midPy = (minPy + maxPy) * 0.5;

        const centered = projected.map((s) => {
          const cxRel = s.px - midPx;
          const cyRel = s.py - midPy;
          return { ...s, cxRel, cyRel, r2d: Math.hypot(cxRel, cyRel) };
        });

        const sortedR2d = centered.map((s) => s.r2d).sort((a, b) => a - b);
        const p995Idx = Math.min(
          sortedR2d.length - 1,
          Math.max(0, Math.floor(sortedR2d.length * 0.995))
        );
        const fitRadius =
          sortedR2d[p995Idx] || sortedR2d[sortedR2d.length - 1] || 1;

        const discRadius = 6.5;
        const discScale = (discRadius * 0.92) / fitRadius;

        const sortedDists = coneStarsRaw
          .map((d) => d.distPc)
          .filter(Number.isFinite)
          .sort(d3.ascending);
        const maxDist =
          d3.quantile(sortedDists, 0.995) ??
          sortedDists[sortedDists.length - 1] ??
          1000;

        const heightScale = d3
          .scalePow()
          .exponent(0.45)
          .domain([0, Math.max(100, maxDist)])
          .range([0.15, 10.4])
          .clamp(true);

        const validAbsMags = coneStarsRaw
          .map((d) => d.absMag)
          .filter(Number.isFinite)
          .sort(d3.ascending);
        const absMagMin = validAbsMags.length
          ? d3.quantile(validAbsMags, 0.02) ?? -8
          : -8;
        const absMagMax = validAbsMags.length
          ? d3.quantile(validAbsMags, 0.98) ?? 8
          : 8;

        const absMagToSize = d3
          .scaleLinear()
          .domain([absMagMin, absMagMax])
          .range([24, 3.2])
          .clamp(true);

        const starPositions = centered.map((d) => {
          const x = d.cxRel * discScale;
          const z = -d.cyRel * discScale;
          const y = heightScale(d.distPc);
          const pointSize = d.absMag != null ? absMagToSize(d.absMag) : 4.5;
          return { ...d, x, y, z, pointSize };
        });

        const scene = new THREE.Scene();
        scene.background = new THREE.Color(PRUSSIAN.bg);

        const rect0 = ch3Mount.getBoundingClientRect();
        const initialWidth = Math.max(400, Math.round(rect0.width) || 1192);
        const initialHeight = Math.max(360, Math.round(rect0.height) || 640);

        const camera = new THREE.PerspectiveCamera(
          42,
          initialWidth / initialHeight,
          0.01,
          250
        );
        const defaultCamPos = new THREE.Vector3(14.8, 11.4, 15.8);
        const defaultTarget = new THREE.Vector3(0, 3.4, 0);
        camera.position.copy(defaultCamPos);

        const renderer = new THREE.WebGLRenderer({
          antialias: true,
          powerPreference: 'high-performance',
        });
        renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
        renderer.setSize(initialWidth, initialHeight, false);
        ch3Mount.replaceChildren(renderer.domElement);

        const controls = new OrbitControls(camera, renderer.domElement);
        controls.enableDamping = true;
        controls.dampingFactor = 0.06;
        controls.minDistance = 0.08;
        controls.maxDistance = 75;
        controls.maxPolarAngle = Math.PI * 0.495;
        controls.target.copy(defaultTarget);
        controls.update();

        if (ch3ResetBtn) {
          ch3ResetBtn.addEventListener('click', () => {
            camera.position.copy(defaultCamPos);
            controls.target.copy(defaultTarget);
            controls.update();
          });
        }

        const coordGroup = new THREE.Group();
        const boxHalf = discRadius;
        const boxTop = heightScale(Math.max(100, maxDist));
        const gridDivs = 10;
        const step = (boxHalf * 2) / gridDivs;

        const floorGrid = new THREE.GridHelper(
          boxHalf * 2,
          gridDivs,
          '#244A7A',
          '#112847'
        );
        floorGrid.position.y = 0;
        coordGroup.add(floorGrid);

        const wallLineMat = new THREE.LineBasicMaterial({
          color: '#132C4E',
          transparent: true,
          opacity: 0.78,
        });
        const wallFrameMat = new THREE.LineBasicMaterial({ color: '#2E5B94' });
        const wallSegs = [];

        for (let i = 0; i <= gridDivs; i++) {
          const offset = -boxHalf + i * step;
          wallSegs.push(offset, 0, -boxHalf, offset, boxTop, -boxHalf);
          wallSegs.push(-boxHalf, 0, offset, -boxHalf, boxTop, offset);
        }

        const horizSteps = 6;
        for (let j = 1; j <= horizSteps; j++) {
          const wy = (boxTop * j) / horizSteps;
          wallSegs.push(-boxHalf, wy, -boxHalf, boxHalf, wy, -boxHalf);
          wallSegs.push(-boxHalf, wy, -boxHalf, -boxHalf, wy, boxHalf);
        }

        coordGroup.add(
          new THREE.LineSegments(
            new THREE.BufferGeometry().setAttribute(
              'position',
              new THREE.Float32BufferAttribute(wallSegs, 3)
            ),
            wallLineMat
          )
        );

        coordGroup.add(
          new THREE.LineSegments(
            new THREE.BufferGeometry().setFromPoints([
              new THREE.Vector3(-boxHalf, 0, -boxHalf),
              new THREE.Vector3(-boxHalf, boxTop, -boxHalf),
              new THREE.Vector3(-boxHalf, boxTop, -boxHalf),
              new THREE.Vector3(boxHalf, boxTop, -boxHalf),
              new THREE.Vector3(-boxHalf, boxTop, -boxHalf),
              new THREE.Vector3(-boxHalf, boxTop, boxHalf),
              new THREE.Vector3(-boxHalf, 0, -boxHalf),
              new THREE.Vector3(boxHalf, 0, -boxHalf),
              new THREE.Vector3(-boxHalf, 0, -boxHalf),
              new THREE.Vector3(-boxHalf, 0, boxHalf),
            ]),
            wallFrameMat
          )
        );

        function makeCoordLabelSprite(
          text,
          fontSize = 26,
          color = PRUSSIAN.textSecondary,
          scaleW = 1.9,
          scaleH = 0.46
        ) {
          const c = document.createElement('canvas');
          c.width = 384;
          c.height = 80;
          const g = c.getContext('2d');
          g.font = `600 ${fontSize}px Lato, Arial, sans-serif`;
          g.fillStyle = color;
          g.textAlign = 'center';
          g.textBaseline = 'middle';
          g.fillText(text, c.width / 2, c.height / 2);

          const tex = new THREE.CanvasTexture(c);
          tex.minFilter = THREE.LinearFilter;
          const mat = new THREE.SpriteMaterial({
            map: tex,
            transparent: true,
            depthTest: false,
          });
          const sprite = new THREE.Sprite(mat);
          sprite.scale.set(scaleW, scaleH, 1);
          return sprite;
        }

        const distTicks = [0, 0.25, 0.5, 0.75, 1.0].map((f) =>
          Math.round(f * Math.max(100, maxDist))
        );
        const tickLinePts = [];
        for (const pcVal of distTicks) {
          const ty = heightScale(pcVal);
          tickLinePts.push(
            new THREE.Vector3(-boxHalf - 0.18, ty, -boxHalf),
            new THREE.Vector3(-boxHalf, ty, -boxHalf)
          );
          const lbl = makeCoordLabelSprite(
            `${pcVal.toLocaleString('en-IN')} pc`,
            24,
            PRUSSIAN.textPrimary,
            1.75,
            0.42
          );
          lbl.position.set(-boxHalf - 1.15, ty, -boxHalf);
          coordGroup.add(lbl);
        }

        const yAxisTitle = makeCoordLabelSprite(
          'Y · Distance (pc)',
          26,
          '#8CE0FF',
          2.4,
          0.52
        );
        yAxisTitle.position.set(-boxHalf - 1.25, boxTop + 0.55, -boxHalf);
        coordGroup.add(yAxisTitle);

        const xDegPerUnit =
          discScale > 0 ? Math.atan(1 / discScale) * (180 / Math.PI) : 1;
        const xTicks = [-6, -3, 0, 3, 6];
        for (const xv of xTicks) {
          if (Math.abs(xv) > boxHalf) continue;
          tickLinePts.push(
            new THREE.Vector3(xv, 0, boxHalf),
            new THREE.Vector3(xv, 0, boxHalf + 0.18)
          );
          const degVal = xv * xDegPerUnit;
          const signStr = degVal > 0 ? '+' : '';
          const lbl = makeCoordLabelSprite(
            `${signStr}${degVal.toFixed(1)}°`,
            22,
            PRUSSIAN.textMuted,
            1.45,
            0.38
          );
          lbl.position.set(xv, 0.08, boxHalf + 0.55);
          coordGroup.add(lbl);
        }

        const xAxisTitle = makeCoordLabelSprite(
          'X · ΔRA sky offset (°)',
          25,
          '#8CE0FF',
          2.6,
          0.5
        );
        xAxisTitle.position.set(0, 0.08, boxHalf + 1.35);
        coordGroup.add(xAxisTitle);

        const zTicks = [-6, -3, 0, 3, 6];
        for (const zv of zTicks) {
          if (Math.abs(zv) > boxHalf) continue;
          tickLinePts.push(
            new THREE.Vector3(boxHalf, 0, zv),
            new THREE.Vector3(boxHalf + 0.18, 0, zv)
          );
          const degVal = -zv * xDegPerUnit;
          const signStr = degVal > 0 ? '+' : '';
          const lbl = makeCoordLabelSprite(
            `${signStr}${degVal.toFixed(1)}°`,
            22,
            PRUSSIAN.textMuted,
            1.45,
            0.38
          );
          lbl.position.set(boxHalf + 0.82, 0.08, zv);
          coordGroup.add(lbl);
        }

        const zAxisTitle = makeCoordLabelSprite(
          'Z · ΔDec sky offset (°)',
          25,
          '#8CE0FF',
          2.7,
          0.5
        );
        zAxisTitle.position.set(boxHalf + 1.85, 0.08, 0);
        coordGroup.add(zAxisTitle);

        coordGroup.add(
          new THREE.LineSegments(
            new THREE.BufferGeometry().setFromPoints(tickLinePts),
            wallFrameMat
          )
        );
        scene.add(coordGroup);

        const ptPositions = new Float32Array(starPositions.length * 3);
        const ptColors = new Float32Array(starPositions.length * 3);
        const ptSizes = new Float32Array(starPositions.length);
        const cA = new THREE.Color();

        for (let i = 0; i < starPositions.length; i++) {
          const s = starPositions[i];
          ptPositions[i * 3] = s.x;
          ptPositions[i * 3 + 1] = s.y;
          ptPositions[i * 3 + 2] = s.z;

          cA.set(getBprpCss(s.bpRp));
          ptColors[i * 3] = cA.r;
          ptColors[i * 3 + 1] = cA.g;
          ptColors[i * 3 + 2] = cA.b;

          ptSizes[i] = s.pointSize;
        }

        const pointsGeo = new THREE.BufferGeometry();
        pointsGeo.setAttribute(
          'position',
          new THREE.BufferAttribute(ptPositions, 3)
        );
        pointsGeo.setAttribute('color', new THREE.BufferAttribute(ptColors, 3));
        pointsGeo.setAttribute('aSize', new THREE.BufferAttribute(ptSizes, 1));

        const pointsMat = new THREE.ShaderMaterial({
          uniforms: {
            uPixelRatio: { value: renderer.getPixelRatio() },
          },
          vertexShader: `
            attribute float aSize;
            varying vec3 vColor;
            uniform float uPixelRatio;
            void main() {
              vColor = color;
              vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
              gl_PointSize = clamp(aSize * uPixelRatio * (10.0 / max(0.35, -mvPosition.z)), 2.0, 42.0);
              gl_Position = projectionMatrix * mvPosition;
            }
          `,
          fragmentShader: `
            varying vec3 vColor;
            void main() {
              vec2 uv = gl_PointCoord * 2.0 - 1.0;
              float r2 = dot(uv, uv);
              if (r2 > 1.0) discard;
              float aa = 1.0 - smoothstep(0.92, 1.0, r2);
              gl_FragColor = vec4(vColor, aa);
            }
          `,
          vertexColors: true,
          transparent: true,
          depthWrite: false,
        });

        const starPoints = new THREE.Points(pointsGeo, pointsMat);
        scene.add(starPoints);

        const hoverBorderGeo = new THREE.RingGeometry(0.84, 1.0, 32);
        const hoverBorderMat = new THREE.MeshBasicMaterial({
          color: '#8CE0FF',
          side: THREE.DoubleSide,
          transparent: true,
          opacity: 0.95,
          depthTest: false,
        });
        const hoverBorderMesh = new THREE.Mesh(hoverBorderGeo, hoverBorderMat);
        hoverBorderMesh.visible = false;
        hoverBorderMesh.renderOrder = 999;
        scene.add(hoverBorderMesh);

        const ch3Tooltip = d3
          .select(document.body)
          .append('div')
          .style('position', 'fixed')
          .style('display', 'none')
          .style('z-index', '99999')
          .style('pointer-events', 'none')
          .style('background', PRUSSIAN.surface)
          .style('color', PRUSSIAN.textPrimary)
          .style('border', `1px solid ${PRUSSIAN.borderStrong}`)
          .style('border-radius', '3px')
          .style('padding', '12px 15px')
          .style('min-width', '195px')
          .style('max-width', '260px')
          .style('box-shadow', '0 6px 22px rgba(0, 0, 0, 0.45)')
          .style('font-family', 'Lato, Arial, sans-serif')
          .style('line-height', '1.7');

        const raycaster = new THREE.Raycaster();
        raycaster.params.Points.threshold = 0.14;
        const pointerNdc = new THREE.Vector2();
        const scratchSize = new THREE.Vector2();
        const worldPos = new THREE.Vector3();
        let hoveredIndex = -1;
        let selectedIndex = -1;
        let lastDisplayedIndex = -1;
        let pointerDownPos = null;

        function renderStarCard(star) {
          const loText =
            star.errLo != null ? `−${star.errLo.toFixed(1)}` : 'n/a';
          const hiText =
            star.errHi != null ? `+${star.errHi.toFixed(1)}` : 'n/a';
          const absText = star.absMag != null ? star.absMag.toFixed(2) : 'n/a';

          ch3Tooltip.html('');
          ch3Tooltip
            .append('div')
            .style('font-size', '14px')
            .style('font-weight', '700')
            .style('margin-bottom', '6px')
            .style('color', PRUSSIAN.textPrimary)
            .text(star.name || `Gaia DR3 ${star.id}`);

          ch3Tooltip
            .append('div')
            .style('font-size', '12px')
            .style('color', PRUSSIAN.textSecondary)
            .text(
              `Distance: ${star.distPc.toFixed(
                1
              )} pc (${loText} / ${hiText} pc)`
            );

          ch3Tooltip
            .append('div')
            .style('font-size', '12px')
            .style('color', PRUSSIAN.textMuted)
            .text(`Absolute G mag: ${absText}`);

          ch3Tooltip.style('display', 'block');
        }

        function positionCardAtScreen(screenX, screenY) {
          const node = ch3Tooltip.node();
          const rect = node
            ? node.getBoundingClientRect()
            : { width: 220, height: 96 };
          let left = screenX + 14;
          let top = screenY + 14;
          if (left + rect.width > window.innerWidth - 8) {
            left = screenX - rect.width - 14;
          }
          if (top + rect.height > window.innerHeight - 8) {
            top = screenY - rect.height - 14;
          }
          ch3Tooltip
            .style('left', `${Math.max(8, left)}px`)
            .style('top', `${Math.max(8, top)}px`);
        }

        function positionCardAtStar(star) {
          const mountRect = renderer.domElement.getBoundingClientRect();
          worldPos.set(star.x, star.y, star.z).project(camera);
          const sx =
            mountRect.left + (worldPos.x * 0.5 + 0.5) * mountRect.width;
          const sy =
            mountRect.top + (-worldPos.y * 0.5 + 0.5) * mountRect.height;
          positionCardAtScreen(sx, sy);
        }

        function hideHoverReadout() {
          hoveredIndex = -1;
          if (selectedIndex < 0) {
            lastDisplayedIndex = -1;
            hoverBorderMesh.visible = false;
            ch3Tooltip.style('display', 'none');
          }
        }

        function updateHoverBorder(star) {
          hoverBorderMesh.position.set(star.x, star.y, star.z);
          hoverBorderMesh.quaternion.copy(camera.quaternion);
          const distToCam = Math.max(
            0.35,
            camera.position.distanceTo(hoverBorderMesh.position)
          );
          const pxSize = clamp(
            star.pointSize * renderer.getPixelRatio() * (10.0 / distToCam),
            2.0,
            42.0
          );
          renderer.getSize(scratchSize);
          const worldRadius =
            ((pxSize * 0.5) / Math.max(1, scratchSize.y)) *
            2.0 *
            distToCam *
            Math.tan(THREE.MathUtils.degToRad(camera.fov * 0.5));
          const ringR = Math.max(0.035, worldRadius * 1.25);
          hoverBorderMesh.scale.set(ringR, ringR, 1);
          hoverBorderMesh.visible = true;
        }

        function pickStarAtEvent(event) {
          const rect = renderer.domElement.getBoundingClientRect();
          if (!rect.width || !rect.height) return -1;
          pointerNdc.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
          pointerNdc.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;
          raycaster.setFromCamera(pointerNdc, camera);
          const hits = raycaster.intersectObject(starPoints, false);
          return hits.length > 0 && typeof hits[0].index === 'number'
            ? hits[0].index
            : -1;
        }

        renderer.domElement.addEventListener('pointerdown', (event) => {
          pointerDownPos = { x: event.clientX, y: event.clientY };
        });

        renderer.domElement.addEventListener('click', (event) => {
          if (
            pointerDownPos &&
            Math.hypot(
              event.clientX - pointerDownPos.x,
              event.clientY - pointerDownPos.y
            ) > 5
          ) {
            return;
          }
          const pickedIdx = pickStarAtEvent(event);
          if (pickedIdx >= 0) {
            selectedIndex = selectedIndex === pickedIdx ? -1 : pickedIdx;
          } else {
            selectedIndex = -1;
          }

          const activeIdx = selectedIndex >= 0 ? selectedIndex : hoveredIndex;
          if (activeIdx >= 0 && starPositions[activeIdx]) {
            const star = starPositions[activeIdx];
            renderStarCard(star);
            lastDisplayedIndex = activeIdx;
            updateHoverBorder(star);
            if (selectedIndex >= 0) {
              positionCardAtStar(star);
            } else {
              positionCardAtScreen(event.clientX, event.clientY);
            }
          } else {
            lastDisplayedIndex = -1;
            hoverBorderMesh.visible = false;
            ch3Tooltip.style('display', 'none');
          }
        });

        renderer.domElement.addEventListener('pointermove', (event) => {
          const idx = pickStarAtEvent(event);
          hoveredIndex = idx;

          if (selectedIndex >= 0) {
            const snappedStar = starPositions[selectedIndex];
            if (snappedStar) {
              if (lastDisplayedIndex !== selectedIndex) {
                renderStarCard(snappedStar);
                lastDisplayedIndex = selectedIndex;
              }
              updateHoverBorder(snappedStar);
              positionCardAtStar(snappedStar);
            }
            return;
          }

          if (idx >= 0 && starPositions[idx]) {
            const star = starPositions[idx];
            if (lastDisplayedIndex !== idx) {
              renderStarCard(star);
              lastDisplayedIndex = idx;
            }
            updateHoverBorder(star);
            positionCardAtScreen(event.clientX, event.clientY);
            return;
          }

          hideHoverReadout();
        });

        renderer.domElement.addEventListener('pointerleave', hideHoverReadout);

        window.addEventListener('resize', () => {
          const r = ch3Mount.getBoundingClientRect();
          const w = Math.max(400, Math.round(r.width) || initialWidth);
          const h = Math.max(360, Math.round(r.height) || initialHeight);
          const pr = Math.min(window.devicePixelRatio || 1, 2);
          camera.aspect = w / h;
          camera.updateProjectionMatrix();
          pointsMat.uniforms.uPixelRatio.value = pr;
          renderer.setPixelRatio(pr);
          renderer.setSize(w, h, false);
        });

        function animateCh3() {
          requestAnimationFrame(animateCh3);
          controls.update();
          const activeIdx = selectedIndex >= 0 ? selectedIndex : hoveredIndex;
          if (activeIdx >= 0 && starPositions[activeIdx]) {
            const star = starPositions[activeIdx];
            updateHoverBorder(star);
            if (selectedIndex >= 0) {
              positionCardAtStar(star);
            }
          }
          renderer.render(scene, camera);
        }

        animateCh3();
      } catch (ch3Err) {
        console.error('Chapter 03 error:', ch3Err);
        ch3Mount.innerHTML = `<div style="padding:48px 24px;color:#CE7A8A;font-family:'Lato',Arial,sans-serif;font-size:13px;">Chapter 03 render error: ${
          ch3Err && ch3Err.message ? ch3Err.message : String(ch3Err)
        }</div>`;
      }
    }

    // --------------------------------------------------
    // CHAPTER 03B: 3D LOOKBACK TUNNEL (SCROLL-DRIVEN)
    // --------------------------------------------------
    const coneSection = document.getElementById('ch3-lookback-cone');
    const coneFrame = coneSection
      ? coneSection.querySelector('.ch3-lookback-frame')
      : null;
    const coneCanvas = document.getElementById('ch3-lookback-canvas');
    const leaderSvg = document.getElementById('ch3-leader-svg');
    const calloutLayer = document.getElementById('ch3-callout-layer');

    if (coneSection && coneFrame && coneCanvas && calloutLayer) {
      coneSection.style.backgroundColor = PRUSSIAN.bg;
      coneFrame.style.backgroundColor = PRUSSIAN.bg;

      try {
        const clampNum = (val, min, max) => Math.min(max, Math.max(min, val));

        const lookbackStarsRaw = (Array.isArray(rows) ? rows : [])
          .map((d) => {
            const lyRaw = parseNum(
              d.distance_geo_ly ?? d.light_travel_time_years
            );
            const pcRaw = parseNum(d.distance_geo_pc ?? d.r_med_geo);
            const ly =
              Number.isFinite(lyRaw) && lyRaw > 0
                ? lyRaw
                : Number.isFinite(pcRaw) && pcRaw > 0
                ? pcRaw * 3.261563777
                : NaN;
            const bpRp = parseNum(d.bp_rp);
            const absMag = parseNum(d.absolute_g_mag_uncorrected);
            return {
              id: d.source_id != null ? String(d.source_id) : '',
              name: d.display_name || d.main_id || 'Unidentified star',
              ly,
              bpRp,
              absMag: Number.isFinite(absMag) ? absMag : null,
            };
          })
          .filter((s) => Number.isFinite(s.ly) && s.ly > 0)
          .sort((a, b) => a.ly - b.ly);

        if (!lookbackStarsRaw.length) {
          throw new Error(
            'No rows found with valid light-year/parsec distance.'
          );
        }

        const eraDefinitions = [
          {
            yearsText: 'c. 1946 – 2026 CE',
            period: 'Contemporary & Space Age',
          },
          {
            yearsText: 'c. 1826 – 1946 CE',
            period: 'Industrial & Modern Era',
          },
          {
            yearsText: 'c. 1576 – 1826 CE',
            period: 'Early Modern & Enlightenment',
          },
          {
            yearsText: 'c. 1126 – 1576 CE',
            period: 'Late Medieval & Renaissance',
          },
          {
            yearsText: 'c. 526 – 1126 CE',
            period: 'Early Medieval & Golden Age',
          },
          {
            yearsText: 'c. 475 BCE – 526 CE',
            period: 'Classical Antiquity',
          },
          {
            yearsText: 'c. 2200 – 475 BCE',
            period: 'Bronze & Iron Age Civilizations',
          },
          {
            yearsText: 'Before c. 2200 BCE',
            period: 'Deep Prehistory',
          },
        ];

        const eraCount = eraDefinitions.length;
        const allLys = lookbackStarsRaw.map((s) => s.ly);

        const milestones = eraDefinitions.map((def, idx) => {
          const qStart = idx / eraCount;
          const qEnd = (idx + 1) / eraCount;
          const qMid = (qStart + qEnd) * 0.5;
          const lyMin = idx === 0 ? 0 : d3.quantile(allLys, qStart) ?? 0;
          const lyMax =
            idx === eraCount - 1
              ? Infinity
              : d3.quantile(allLys, qEnd) ?? Infinity;
          const anchorLy = Math.round(d3.quantile(allLys, qMid) ?? lyMin);
          return {
            ...def,
            idx,
            lyMin,
            lyMax,
            anchorLy,
          };
        });

        const tunnelRadius = 9.0;
        const tunnelLength = 78.0;

        const tunnelYForRank = (rank) =>
          1.0 + clampNum(rank, 0, 1) * (tunnelLength - 2.0);

        const validAbsMags = lookbackStarsRaw
          .map((d) => d.absMag)
          .filter(Number.isFinite)
          .sort(d3.ascending);
        const absMagMin = validAbsMags.length
          ? d3.quantile(validAbsMags, 0.02) ?? -8
          : -8;
        const absMagMax = validAbsMags.length
          ? d3.quantile(validAbsMags, 0.98) ?? 8
          : 8;

        const absMagToSize = d3
          .scaleLinear()
          .domain([absMagMin, absMagMax])
          .range([20, 2])
          .clamp(true);

        const getEraIndexForLy = (ly) => {
          for (let i = 0; i < milestones.length; i++) {
            const isLast = i === milestones.length - 1;
            if (
              ly >= milestones[i].lyMin &&
              (isLast || ly < milestones[i].lyMax)
            ) {
              return i;
            }
          }
          return milestones.length - 1;
        };

        const tunnelStars = lookbackStarsRaw.map((s, idx) => {
          const rank =
            lookbackStarsRaw.length > 1
              ? idx / (lookbackStarsRaw.length - 1)
              : 0.5;
          const y = tunnelYForRank(rank);
          const eraIdx = getEraIndexForLy(s.ly);
          const hash = (n) => {
            const v = Math.sin(n * 127.1 + 311.7) * 43758.5453123;
            return v - Math.floor(v);
          };
          const baseTheta = idx * 2.399963229728653;
          const angularJitter = (hash(idx + 101) - 0.5) * 0.12;
          const theta = baseTheta + angularJitter;
          const radialJitter = (hash(idx + 907) - 0.5) * 0.035;
          const rad = tunnelRadius * (0.96 + radialJitter);
          const x = Math.cos(theta) * rad;
          const z = Math.sin(theta) * rad;
          const basePointSize = s.absMag != null ? absMagToSize(s.absMag) : 8.0;
          const sizeVariation = 0.92 + hash(idx + 1901) * 0.16;
          const pointSize = basePointSize * sizeVariation;
          const colorHex = getBprpCss(s.bpRp);
          return { ...s, eraIdx, x, y, z, pointSize, colorHex };
        });

        const milestoneMeta = milestones.map((m) => {
          const starCount = tunnelStars.filter(
            (s) => s.eraIdx === m.idx
          ).length;
          const anchorY = tunnelYForRank((m.idx + 0.5) / eraCount);
          return { ...m, starCount, anchorY };
        });

        const scene = new THREE.Scene();
        scene.background = new THREE.Color(PRUSSIAN.bg);

        let width = 1120;
        let height = 620;
        let tunnelDpr = 1;

        const camera = new THREE.PerspectiveCamera(
          44,
          width / height,
          0.05,
          220
        );
        const renderer = new THREE.WebGLRenderer({
          canvas: coneCanvas,
          antialias: true,
          powerPreference: 'high-performance',
        });

        const tunnelGroup = new THREE.Group();
        const ringMat = new THREE.LineBasicMaterial({
          color: '#1E3A63',
          transparent: true,
          opacity: 0.45,
        });
        const ringSegments = 72;
        const ringCount = 22;

        for (let r = 0; r <= ringCount; r++) {
          const ry = (tunnelLength * r) / ringCount;
          const ringPts = [];
          for (let i = 0; i <= ringSegments; i++) {
            const a = (i / ringSegments) * Math.PI * 2;
            ringPts.push(
              new THREE.Vector3(
                Math.cos(a) * tunnelRadius,
                ry,
                Math.sin(a) * tunnelRadius
              )
            );
          }
          tunnelGroup.add(
            new THREE.Line(
              new THREE.BufferGeometry().setFromPoints(ringPts),
              ringMat
            )
          );
        }
        scene.add(tunnelGroup);

        const ptPositions = new Float32Array(tunnelStars.length * 3);
        const ptColors = new Float32Array(tunnelStars.length * 3);
        const ptSizes = new Float32Array(tunnelStars.length);
        const ptEraIdx = new Float32Array(tunnelStars.length);
        const tmpColor = new THREE.Color();

        for (let i = 0; i < tunnelStars.length; i++) {
          const s = tunnelStars[i];
          ptPositions[i * 3] = s.x;
          ptPositions[i * 3 + 1] = s.y;
          ptPositions[i * 3 + 2] = s.z;

          tmpColor.set(s.colorHex);
          ptColors[i * 3] = tmpColor.r;
          ptColors[i * 3 + 1] = tmpColor.g;
          ptColors[i * 3 + 2] = tmpColor.b;

          ptSizes[i] = s.pointSize;
          ptEraIdx[i] = s.eraIdx;
        }

        const pointsGeo = new THREE.BufferGeometry();
        pointsGeo.setAttribute(
          'position',
          new THREE.BufferAttribute(ptPositions, 3)
        );
        pointsGeo.setAttribute('color', new THREE.BufferAttribute(ptColors, 3));
        pointsGeo.setAttribute('aSize', new THREE.BufferAttribute(ptSizes, 1));
        pointsGeo.setAttribute(
          'aEraIdx',
          new THREE.BufferAttribute(ptEraIdx, 1)
        );

        const pointsMat = new THREE.ShaderMaterial({
          uniforms: {
            uPixelRatio: { value: 1 },
            uEraCursor: { value: 0.0 },
            uMinOtherOpacity: { value: 0.14 },
            uGradientSpan: { value: 2.2 },
          },
          vertexShader: `
            attribute float aSize;
            attribute float aEraIdx;
            varying vec3 vColor;
            varying float vAlpha;
            uniform float uPixelRatio;
            uniform float uEraCursor;
            uniform float uMinOtherOpacity;
            uniform float uGradientSpan;

            void main() {
              vColor = color;

              float distEra = abs(aEraIdx - uEraCursor);
              float grad = 1.0 - smoothstep(0.0, uGradientSpan, distEra);
              vAlpha = mix(uMinOtherOpacity, 1.0, grad);

              vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
              float distEye = max(0.35, -mvPosition.z);
              float sizeScale = mix(1.0, 1.28, grad);
              gl_PointSize = clamp(aSize * sizeScale * uPixelRatio * (17.0 / distEye), 1.8, 44.0);
              gl_Position = projectionMatrix * mvPosition;
            }
          `,
          fragmentShader: `
            varying vec3 vColor;
            varying float vAlpha;

            void main() {
              vec2 uv = gl_PointCoord * 2.0 - 1.0;
              float r2 = dot(uv, uv);
              if (r2 > 1.0) discard;
              float aa = (1.0 - smoothstep(0.88, 1.0, r2)) * vAlpha;
              if (aa < 0.005) discard;
              gl_FragColor = vec4(vColor, aa);
            }
          `,
          vertexColors: true,
          transparent: true,
          depthWrite: false,
        });

        const tunnelPoints = new THREE.Points(pointsGeo, pointsMat);
        scene.add(tunnelPoints);

        const hoverRingGeo = new THREE.RingGeometry(0.84, 1.0, 32);
        const hoverRingMat = new THREE.MeshBasicMaterial({
          color: '#8CE0FF',
          side: THREE.DoubleSide,
          transparent: true,
          opacity: 0.95,
          depthTest: false,
        });
        const hoverRingMesh = new THREE.Mesh(hoverRingGeo, hoverRingMat);
        hoverRingMesh.visible = false;
        hoverRingMesh.renderOrder = 999;
        scene.add(hoverRingMesh);

        if (leaderSvg) {
          leaderSvg.replaceChildren();
          leaderSvg.style.display = 'none';
        }
        calloutLayer.replaceChildren();

        const centeredCard = document.createElement('div');
        centeredCard.className = 'ch3-ring-card';
        Object.assign(centeredCard.style, {
          position: 'absolute',
          left: '50%',
          top: '50%',
          transform: 'translate(-50%, -50%)',
          background: PRUSSIAN.surfaceCard,
          color: PRUSSIAN.textPrimary,
          border: `1px solid ${PRUSSIAN.borderStrong}`,
          borderRadius: '3px',
          padding: '16px 22px',
          minWidth: '240px',
          maxWidth: '320px',
          textAlign: 'center',
          boxShadow: '0 12px 32px rgba(0, 0, 0, 0.55)',
          fontFamily: 'Lato, Arial, sans-serif',
          pointerEvents: 'none',
        });
        calloutLayer.appendChild(centeredCard);

        let currentCardEraIdx = -1;

        function updateCardForEra(idx) {
          const clampedIdx = clampNum(idx, 0, milestoneMeta.length - 1);
          if (clampedIdx === currentCardEraIdx) return;
          currentCardEraIdx = clampedIdx;

          const m = milestoneMeta[clampedIdx];
          centeredCard.innerHTML = `
            <div style="font-size:12px;color:#8CE0FF;margin-bottom:4px;">${
              m.yearsText
            } · ~${m.anchorLy.toLocaleString('en-IN')} ly</div>
            <div style="font-size:18px;font-weight:700;line-height:1.25;color:${
              PRUSSIAN.textPrimary
            };margin-bottom:6px;">${m.period}</div>
            <div style="font-size:13px;color:${
              PRUSSIAN.textMuted
            };">${m.starCount.toLocaleString('en-IN')} stars in period</div>
          `;
        }

        const ch3bTooltip = d3
          .select(document.body)
          .append('div')
          .style('position', 'fixed')
          .style('display', 'none')
          .style('z-index', '99999')
          .style('pointer-events', 'none')
          .style('background', PRUSSIAN.surface)
          .style('color', PRUSSIAN.textPrimary)
          .style('border', `1px solid ${PRUSSIAN.borderStrong}`)
          .style('border-radius', '3px')
          .style('padding', '12px 15px')
          .style('min-width', '195px')
          .style('max-width', '260px')
          .style('box-shadow', '0 6px 22px rgba(0, 0, 0, 0.45)')
          .style('font-family', 'Lato, Arial, sans-serif')
          .style('line-height', '1.7');

        const raycaster = new THREE.Raycaster();
        raycaster.params.Points.threshold = 0.16;
        const pointerNdc = new THREE.Vector2();
        const scratchSize = new THREE.Vector2();
        let hoveredStarIdx = -1;
        let lastHoveredStarIdx = -1;
        let pointerScreen = null;

        function renderStarHoverCard(star) {
          const absText = star.absMag != null ? star.absMag.toFixed(2) : 'n/a';
          const eraLabel = milestoneMeta[star.eraIdx]?.period || '';

          ch3bTooltip.html('');
          ch3bTooltip
            .append('div')
            .style('font-size', '14px')
            .style('font-weight', '700')
            .style('margin-bottom', '6px')
            .style('color', PRUSSIAN.textPrimary)
            .text(star.name || `Gaia DR3 ${star.id}`);

          ch3bTooltip
            .append('div')
            .style('font-size', '12px')
            .style('color', PRUSSIAN.textSecondary)
            .text(`Lookback: ${star.ly.toFixed(1)} ly`);

          ch3bTooltip
            .append('div')
            .style('font-size', '12px')
            .style('color', PRUSSIAN.textMuted)
            .text(`Absolute G mag: ${absText}`);

          if (eraLabel) {
            ch3bTooltip
              .append('div')
              .style('font-size', '11px')
              .style('color', '#8CE0FF')
              .text(eraLabel);
          }

          ch3bTooltip.style('display', 'block');
        }

        function positionStarTooltip(screenX, screenY) {
          const node = ch3bTooltip.node();
          const rect = node
            ? node.getBoundingClientRect()
            : { width: 220, height: 100 };
          let left = screenX + 14;
          let top = screenY + 14;
          if (left + rect.width > window.innerWidth - 8) {
            left = screenX - rect.width - 14;
          }
          if (top + rect.height > window.innerHeight - 8) {
            top = screenY - rect.height - 14;
          }
          ch3bTooltip
            .style('left', `${Math.max(8, left)}px`)
            .style('top', `${Math.max(8, top)}px`);
        }

        function updateStarHoverRing(star) {
          hoverRingMesh.position.set(star.x, star.y, star.z);
          hoverRingMesh.quaternion.copy(camera.quaternion);
          const distToCam = Math.max(
            0.35,
            camera.position.distanceTo(hoverRingMesh.position)
          );
          const isAct = star.eraIdx === currentCardEraIdx ? 1.2 : 0.75;
          const pxSize = clampNum(
            star.pointSize *
              (isAct === 1.2 ? 1.28 : 1.0) *
              tunnelDpr *
              (17.0 / distToCam),
            1.8,
            44.0
          );
          renderer.getSize(scratchSize);
          const worldRadius =
            ((pxSize * 0.5) / Math.max(1, scratchSize.y)) *
            2.0 *
            distToCam *
            Math.tan(THREE.MathUtils.degToRad(camera.fov * 0.5));
          const ringR = Math.max(0.04, worldRadius * 1.25);
          hoverRingMesh.scale.set(ringR, ringR, 1);
          hoverRingMesh.visible = true;
        }

        function clearStarHover() {
          hoveredStarIdx = -1;
          lastHoveredStarIdx = -1;
          pointerScreen = null;
          hoverRingMesh.visible = false;
          ch3bTooltip.style('display', 'none');
        }

        coneCanvas.addEventListener('pointermove', (event) => {
          const rect = coneCanvas.getBoundingClientRect();
          if (!rect.width || !rect.height) return;
          pointerScreen = { x: event.clientX, y: event.clientY };
          pointerNdc.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
          pointerNdc.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;

          raycaster.setFromCamera(pointerNdc, camera);
          const hits = raycaster.intersectObject(tunnelPoints, false);
          const idx =
            hits.length > 0 && typeof hits[0].index === 'number'
              ? hits[0].index
              : -1;

          hoveredStarIdx = idx;
          if (idx >= 0 && tunnelStars[idx]) {
            const star = tunnelStars[idx];
            if (lastHoveredStarIdx !== idx) {
              renderStarHoverCard(star);
              lastHoveredStarIdx = idx;
            }
            updateStarHoverRing(star);
            positionStarTooltip(event.clientX, event.clientY);
          } else {
            lastHoveredStarIdx = -1;
            hoverRingMesh.visible = false;
            ch3bTooltip.style('display', 'none');
          }
        });

        coneCanvas.addEventListener('pointerleave', clearStarHover);

        function resizeConeStage() {
          const rect = coneFrame.getBoundingClientRect();
          width = Math.max(320, Math.round(rect.width) || 1120);
          height = Math.max(320, Math.round(rect.height) || 620);
          tunnelDpr = Math.min(window.devicePixelRatio || 1, 2);

          camera.aspect = width / height;
          camera.updateProjectionMatrix();

          renderer.setPixelRatio(tunnelDpr);
          renderer.setSize(width, height, false);
          pointsMat.uniforms.uPixelRatio.value = tunnelDpr;
        }

        resizeConeStage();
        window.addEventListener('resize', resizeConeStage);
        if (typeof ResizeObserver !== 'undefined') {
          new ResizeObserver(resizeConeStage).observe(coneFrame);
        }

        function getScrollProgress() {
          const rect = coneSection.getBoundingClientRect();
          const frameH = coneFrame.getBoundingClientRect().height || height;
          const scrollable = Math.max(1, coneSection.offsetHeight - frameH);
          const traveled = clampNum(-rect.top, 0, scrollable);
          return traveled / scrollable;
        }

        let targetProgress = getScrollProgress();
        let smoothedProgress = targetProgress;

        window.addEventListener(
          'scroll',
          () => {
            targetProgress = getScrollProgress();
          },
          { passive: true }
        );

        function updateTunnel(p) {
          const camStartY = -24.0;
          const camEndY = tunnelLength - 9.0;

          const camY = camStartY + p * (camEndY - camStartY);
          const lookY = camY + 10.0;
          camera.position.set(0, camY, 0);
          camera.up.set(0, 0, -1);
          camera.lookAt(0, lookY, 0);

          const eraCursor = clampNum(
            p * (milestoneMeta.length - 1),
            0,
            milestoneMeta.length - 1
          );
          pointsMat.uniforms.uEraCursor.value = eraCursor;

          const cardIdx = clampNum(
            Math.round(eraCursor),
            0,
            milestoneMeta.length - 1
          );
          updateCardForEra(cardIdx);

          if (hoveredStarIdx >= 0 && tunnelStars[hoveredStarIdx]) {
            const hStar = tunnelStars[hoveredStarIdx];
            updateStarHoverRing(hStar);
            if (pointerScreen) {
              positionStarTooltip(pointerScreen.x, pointerScreen.y);
            }
          }
        }

        updateTunnel(smoothedProgress);

        function animateCone() {
          requestAnimationFrame(animateCone);
          smoothedProgress += (targetProgress - smoothedProgress) * 0.08;
          updateTunnel(smoothedProgress);
          renderer.render(scene, camera);
        }

        animateCone();
      } catch (ch3bErr) {
        console.error('Chapter 03B error:', ch3bErr);
        coneFrame.innerHTML = `<div style="padding:48px 24px;color:#CE7A8A;font-family:'Lato',Arial,sans-serif;font-size:13px;">Chapter 03B render error: ${
          ch3bErr && ch3bErr.message ? ch3bErr.message : String(ch3bErr)
        }</div>`;
      }
    }

    // --------------------------------------------------
    // CHAPTER 04: ORIGINAL STARFIELD + CONSTELLATION REVEAL
    // --------------------------------------------------
    const ch4Mount = document.getElementById('ch4-starfield-mount');

    if (ch4Mount) {
      ch4Mount.style.backgroundColor = PRUSSIAN.bg;

      try {
        const ch4Clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
        const ch4Smooth = (v) => {
          const t = ch4Clamp(v, 0, 1);
          return t * t * (3 - 2 * t);
        };

        const constellationById = new Map();
        for (const row of rows) {
          const id = String(row.source_id || '');
          const constellation = String(
            row.iau_constellation ||
              row.constellation ||
              row.constellation_name ||
              ''
          ).trim();
          if (id && constellation) constellationById.set(id, constellation);
        }

        const constellationGroups = new Map();
        for (const star of allStars) {
          const constellation = constellationById.get(star.id);
          if (
            !constellation ||
            !Number.isFinite(star.x) ||
            !Number.isFinite(star.y)
          )
            continue;
          if (!constellationGroups.has(constellation))
            constellationGroups.set(constellation, []);
          constellationGroups.get(constellation).push(star);
        }

        function computePaddedHull(pts, pad = 16) {
          if (!pts || pts.length < 3) return null;
          const cross = (o, a, b) =>
            (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);

          const sorted = [...pts].sort((a, b) =>
            a.x === b.x ? a.y - b.y : a.x - b.x
          );
          const lower = [];
          for (const p of sorted) {
            while (
              lower.length >= 2 &&
              cross(lower[lower.length - 2], lower[lower.length - 1], p) <= 0
            ) {
              lower.pop();
            }
            lower.push(p);
          }
          const upper = [];
          for (let i = sorted.length - 1; i >= 0; i--) {
            const p = sorted[i];
            while (
              upper.length >= 2 &&
              cross(upper[upper.length - 2], upper[upper.length - 1], p) <= 0
            ) {
              upper.pop();
            }
            upper.push(p);
          }
          upper.pop();
          lower.pop();
          const hull = lower.concat(upper);
          if (hull.length < 3) return null;

          let cxHull = 0;
          let cyHull = 0;
          for (const p of hull) {
            cxHull += p.x;
            cyHull += p.y;
          }
          cxHull /= hull.length;
          cyHull /= hull.length;

          return hull.map((p) => {
            const dx = p.x - cxHull;
            const dy = p.y - cyHull;
            const dist = Math.hypot(dx, dy) || 1;
            return {
              x: p.x + (dx / dist) * pad,
              y: p.y + (dy / dist) * pad,
            };
          });
        }

        const constellationHulls = new Map();
        for (const [name, members] of constellationGroups) {
          const hull = computePaddedHull(members, 18);
          if (hull) constellationHulls.set(name, hull);
        }

        const ch4ConstellationEdges = [];
        for (const [name, members] of constellationGroups) {
          const selected = [...members]
            .filter((d) => d.hasApparent)
            .sort((a, b) => a.mag - b.mag)
            .slice(0, 9);

          if (selected.length < 2) continue;

          const connected = new Set([0]);
          while (connected.size < selected.length) {
            let best = null;
            let bestDistance = Infinity;

            for (const fromIndex of connected) {
              const from = selected[fromIndex];
              for (let toIndex = 0; toIndex < selected.length; toIndex++) {
                if (connected.has(toIndex)) continue;
                const to = selected[toIndex];
                const distance = Math.hypot(from.x - to.x, from.y - to.y);
                if (distance < bestDistance) {
                  bestDistance = distance;
                  best = { from, to, toIndex, constellation: name };
                }
              }
            }

            if (!best) break;
            connected.add(best.toIndex);
            if (bestDistance <= discRadius * 0.22)
              ch4ConstellationEdges.push(best);
          }
        }

        const ch4ScrollSection = document.createElement('div');
        ch4ScrollSection.className = 'ch4-starfield-scrolly';
        ch4ScrollSection.style.cssText = `position:relative;width:100%;height:260vh;background:${PRUSSIAN.bg};`;

        const ch4Sticky = document.createElement('div');
        ch4Sticky.className = 'ch4-starfield-sticky';
        ch4Sticky.style.cssText = [
          'position:sticky',
          'top:0',
          'height:100vh',
          'min-height:560px',
          'width:100%',
          'display:flex',
          'align-items:center',
          'justify-content:center',
          'overflow:hidden',
          `background:${PRUSSIAN.bg}`,
        ].join(';');

        const ch4ResetBtn = document.createElement('button');
        ch4ResetBtn.type = 'button';
        ch4ResetBtn.className = 'ch4-reset-starfield-btn';
        ch4ResetBtn.textContent = 'Reset starfield';
        ch4ResetBtn.style.cssText = [
          'position:absolute',
          'top:24px',
          'right:24px',
          'z-index:15',
          'padding:9px 14px',
          `background:${PRUSSIAN.surface}`,
          `color:${PRUSSIAN.textPrimary}`,
          `border:1px solid ${PRUSSIAN.borderStrong}`,
          'border-radius:3px',
          "font-family:'Lato', Arial, sans-serif",
          'font-size:14px',
          'font-weight:600',
          'line-height:1.2',
          'cursor:pointer',
          'box-shadow:0 4px 16px rgba(0, 0, 0, 0.35)',
        ].join(';');
        ch4Sticky.appendChild(ch4ResetBtn);

        const ch4Disc = document.createElement('div');
        ch4Disc.className = 'ch4-starfield-disc';
        ch4Disc.style.cssText = [
          `position:relative;width:min(${size}px,94vw,94vh)`,
          'aspect-ratio:1/1',
          'flex:none',
        ].join(';');

        const ch4BaseCanvas = document.createElement('canvas');
        const ch4SelectionCanvas = document.createElement('canvas');
        const ch4LineCanvas = document.createElement('canvas');
        ch4BaseCanvas.className = 'ch4-original-sky-canvas';
        ch4SelectionCanvas.className = 'ch4-selection-canvas';
        ch4LineCanvas.className = 'ch4-constellation-canvas';

        for (const canvasEl of [
          ch4BaseCanvas,
          ch4SelectionCanvas,
          ch4LineCanvas,
        ]) {
          canvasEl.width = W * dpr;
          canvasEl.height = H * dpr;
          canvasEl.style.cssText =
            'position:absolute;inset:0;width:100%;height:100%;display:block;';
        }
        ch4SelectionCanvas.style.pointerEvents = 'none';
        ch4LineCanvas.style.opacity = '0';
        ch4LineCanvas.style.transition = 'opacity 180ms linear';
        ch4LineCanvas.style.pointerEvents = 'none';
        ch4Disc.append(ch4BaseCanvas, ch4SelectionCanvas, ch4LineCanvas);

        const ch4SnapSvg = el('svg', {
          viewBox: `0 0 ${W} ${H}`,
          preserveAspectRatio: 'xMidYMid meet',
          style:
            'position:absolute;inset:0;width:100%;height:100%;pointer-events:none;z-index:6;',
        });
        const ch4SnapRing = el('circle', {
          fill: 'none',
          stroke: '#8CE0FF',
          'stroke-width': '1.6',
          r: '9',
          opacity: '0',
          style: 'pointer-events:none;',
        });
        ch4SnapSvg.appendChild(ch4SnapRing);
        ch4Disc.appendChild(ch4SnapSvg);

        const ch4BaseCtx = ch4BaseCanvas.getContext('2d');
        const ch4SelectionCtx = ch4SelectionCanvas.getContext('2d');
        const ch4LineCtx = ch4LineCanvas.getContext('2d');
        if (!ch4BaseCtx || !ch4SelectionCtx || !ch4LineCtx) {
          throw new Error(
            'The Chapter 04 starfield canvas could not be created.'
          );
        }
        ch4BaseCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ch4SelectionCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ch4LineCtx.setTransform(dpr, 0, 0, dpr, 0, 0);

        ch4BaseCtx.clearRect(0, 0, W, H);
        ch4BaseCtx.drawImage(skyCache, 0, 0, W, H);
        ch4BaseCtx.save();
        ch4BaseCtx.beginPath();
        ch4BaseCtx.arc(cx, cy, discRadius, 0, Math.PI * 2);
        ch4BaseCtx.clip();

        ch4BaseCtx.save();
        ch4BaseCtx.globalCompositeOperation = 'lighter';
        for (const star of stars) {
          if (!star.haloAlpha || !star.haloRadius) continue;
          const [r, g, b] = star.rgb;
          const glow = ch4BaseCtx.createRadialGradient(
            star.x,
            star.y,
            0,
            star.x,
            star.y,
            star.haloRadius
          );
          glow.addColorStop(
            0,
            `rgba(${r},${g},${b},${star.haloAlpha.toFixed(3)})`
          );
          glow.addColorStop(
            0.35,
            `rgba(${r},${g},${b},${(star.haloAlpha * 0.35).toFixed(3)})`
          );
          glow.addColorStop(1, `rgba(${r},${g},${b},0)`);
          ch4BaseCtx.fillStyle = glow;
          ch4BaseCtx.beginPath();
          ch4BaseCtx.arc(star.x, star.y, star.haloRadius, 0, Math.PI * 2);
          ch4BaseCtx.fill();
        }
        ch4BaseCtx.restore();

        for (const star of stars) {
          const alpha = star.coreAlpha;
          if (alpha <= 0.005 || star.radius <= 0.1) continue;
          const [r, g, b] = star.rgb;
          ch4BaseCtx.fillStyle = `rgba(${r},${g},${b},${alpha.toFixed(3)})`;
          ch4BaseCtx.beginPath();
          ch4BaseCtx.arc(star.x, star.y, star.radius, 0, Math.PI * 2);
          ch4BaseCtx.fill();

          if (star.hasApparent && star.mag <= 3.5) {
            ch4BaseCtx.fillStyle = `rgba(255,255,255,${(0.94 * alpha).toFixed(
              3
            )})`;
            ch4BaseCtx.beginPath();
            ch4BaseCtx.arc(star.x, star.y, star.radius * 0.52, 0, Math.PI * 2);
            ch4BaseCtx.fill();
          }
        }
        ch4BaseCtx.restore();

        ch4BaseCtx.beginPath();
        ch4BaseCtx.arc(cx, cy, discRadius, 0, Math.PI * 2);
        ch4BaseCtx.strokeStyle = '#244A7A';
        ch4BaseCtx.lineWidth = 1.5;
        ch4BaseCtx.stroke();
        ch4BaseCtx.beginPath();
        ch4BaseCtx.arc(cx, cy, discRadius + 7, 0, Math.PI * 2);
        ch4BaseCtx.strokeStyle = 'rgba(140, 224, 255, 0.24)';
        ch4BaseCtx.lineWidth = 1;
        ch4BaseCtx.stroke();

        for (let deg = 0; deg < 360; deg += 5) {
          const angle = (deg * Math.PI) / 180;
          const major = deg % 30 === 0;
          ch4BaseCtx.beginPath();
          ch4BaseCtx.moveTo(
            cx + Math.cos(angle) * discRadius,
            cy + Math.sin(angle) * discRadius
          );
          ch4BaseCtx.lineTo(
            cx + Math.cos(angle) * (discRadius + (major ? 7 : 3.5)),
            cy + Math.sin(angle) * (discRadius + (major ? 7 : 3.5))
          );
          ch4BaseCtx.strokeStyle = major ? '#94A3B8' : '#475569';
          ch4BaseCtx.lineWidth = major ? 1.1 : 0.8;
          ch4BaseCtx.stroke();
        }

        ch4BaseCtx.save();
        ch4BaseCtx.font = '16px Lato, sans-serif';
        ch4BaseCtx.fillStyle = PRUSSIAN.textSecondary;
        ch4BaseCtx.textAlign = 'center';
        ch4BaseCtx.fillText('−DEC (SOUTH)', cx, cy - discRadius - 14);
        ch4BaseCtx.fillText('+DEC (NORTH)', cx, cy + discRadius + 28);
        ch4BaseCtx.textAlign = 'right';
        ch4BaseCtx.fillText('−RA', cx - discRadius - 14, cy + 5);
        ch4BaseCtx.textAlign = 'left';
        ch4BaseCtx.fillText('+RA', cx + discRadius + 14, cy + 5);
        ch4BaseCtx.restore();

        const ch4Card = document.createElement('article');
        ch4Card.className = 'ch4-float-card';
        ch4Card.innerHTML = `
          <h2 style="color:${PRUSSIAN.textPrimary};">Connecting the Dots</h2>
          <p style="color:${PRUSSIAN.textSecondary};">The constellations most familiar to us today belong to a system of 88 officially recognised regions of the sky.</p>
          <p style="color:${PRUSSIAN.textSecondary};">These are the constellations used by modern astronomers. They give every part of the night sky a recognised name and boundary.</p>
        `;
        Object.assign(ch4Card.style, {
          position: 'absolute',
          left: '50%',
          top: '0',
          width: 'min(580px,calc(100vw - 36px))',
          padding: '36px 42px 32px',
          background: PRUSSIAN.surfaceCard,
          color: PRUSSIAN.textPrimary,
          border: `1px solid ${PRUSSIAN.borderStrong}`,
          borderRadius: '3px',
          boxShadow: '0 22px 60px rgba(0, 0, 0, 0.55)',
          fontFamily: 'Lato,Arial,sans-serif',
          fontSize: '16px',
          opacity: '0',
          pointerEvents: 'none',
          willChange: 'transform,opacity',
          zIndex: '5',
        });

        ch4Sticky.append(ch4Disc, ch4Card);
        ch4ScrollSection.appendChild(ch4Sticky);
        ch4Mount.replaceChildren(ch4ScrollSection);

        const ch4Tooltip = document.createElement('div');
        ch4Tooltip.className = 'ch4-star-tooltip';
        ch4Tooltip.setAttribute('role', 'status');
        ch4Tooltip.style.cssText = `position:absolute;display:none;z-index:12;pointer-events:none;background:${PRUSSIAN.surface};color:${PRUSSIAN.textPrimary};border:1px solid ${PRUSSIAN.borderStrong};border-radius:3px;padding:10px 13px;min-width:180px;max-width:240px;font:16px/1.5 Lato,Arial,sans-serif;box-shadow:0 6px 22px rgba(0,0,0,.45);`;
        ch4Disc.appendChild(ch4Tooltip);

        let ch4HoveredStar = null;
        let ch4PinnedStar = null;
        let ch4ActiveConstellation = null;
        const ch4StarMeta = new Map();
        for (const row of rows) {
          const id = String(row.source_id || '');
          if (!id) continue;
          ch4StarMeta.set(id, {
            name: String(
              row.display_name || row.main_id || `Gaia DR3 ${id}`
            ).trim(),
            constellation: String(
              row.iau_constellation ||
                row.constellation ||
                row.constellation_name ||
                'Unassigned'
            ).trim(),
          });
        }

        function ch4NearestStar(px, py) {
          let best = null;
          let bestDistance = 24;
          for (const star of stars) {
            if (!Number.isFinite(star.x) || !Number.isFinite(star.y)) continue;
            const distance = Math.hypot(star.x - px, star.y - py);
            if (distance <= bestDistance) {
              best = star;
              bestDistance = distance;
            }
          }
          return best;
        }

        function ch4ShowTooltip(star, px, py) {
          if (!star) {
            ch4Tooltip.style.display = 'none';
            ch4SnapRing.setAttribute('opacity', '0');
            return;
          }
          const meta = ch4StarMeta.get(star.id) || {};
          const name = meta.name || star.name || `Gaia DR3 ${star.id}`;
          const constellation =
            meta.constellation ||
            constellationById.get(star.id) ||
            'Unassigned';
          const isConstellationMatched =
            Boolean(ch4ActiveConstellation) &&
            constellation === ch4ActiveConstellation;
          ch4Tooltip.innerHTML = `<div style="font-size:16px;font-weight:700;margin-bottom:4px;color:${
            PRUSSIAN.textPrimary
          };">${name}</div><div style="font-size:16px;color:${
            PRUSSIAN.textSecondary
          };">${constellation}</div>${
            isConstellationMatched
              ? `<div style="font-size:12px;color:#8CE0FF;margin-top:4px;">Selected constellation</div>`
              : ''
          }`;
          ch4Tooltip.style.display = 'block';
          const rect = ch4Disc.getBoundingClientRect();
          const tipRect = ch4Tooltip.getBoundingClientRect();
          const leftPx = (px / W) * rect.width + 14;
          const topPx = (py / H) * rect.height - 12;
          const maxLeft = Math.max(8, rect.width - tipRect.width - 8);
          const maxTop = Math.max(8, rect.height - tipRect.height - 8);
          ch4Tooltip.style.left = `${ch4Clamp(leftPx, 8, maxLeft)}px`;
          ch4Tooltip.style.top = `${ch4Clamp(topPx, 8, maxTop)}px`;

          const snapX = Number.isFinite(star.x) ? star.x : px;
          const snapY = Number.isFinite(star.y) ? star.y : py;
          ch4SnapRing.setAttribute('cx', String(snapX));
          ch4SnapRing.setAttribute('cy', String(snapY));
          ch4SnapRing.setAttribute(
            'r',
            String(Math.max(9, (star.radius || 3) + 6))
          );
          ch4SnapRing.setAttribute('opacity', '1');
        }

        function ch4ClearSelectionOverlay() {
          ch4SelectionCtx.clearRect(0, 0, W, H);
        }

        function ch4DrawConstellationOverlay() {
          ch4LineCtx.clearRect(0, 0, W, H);
          const edges = ch4ActiveConstellation
            ? ch4ConstellationEdges.filter(
                (edge) => edge.constellation === ch4ActiveConstellation
              )
            : ch4ConstellationEdges;
          const hull = ch4ActiveConstellation
            ? constellationHulls.get(ch4ActiveConstellation)
            : null;
          if (!edges.length && !hull) return;

          ch4LineCtx.save();
          ch4LineCtx.beginPath();
          ch4LineCtx.arc(cx, cy, discRadius, 0, Math.PI * 2);
          ch4LineCtx.clip();

          if (hull && hull.length >= 3) {
            ch4LineCtx.save();
            ch4LineCtx.beginPath();
            ch4LineCtx.moveTo(hull[0].x, hull[0].y);
            for (let i = 1; i < hull.length; i++) {
              ch4LineCtx.lineTo(hull[i].x, hull[i].y);
            }
            ch4LineCtx.closePath();
            ch4LineCtx.fillStyle = 'rgba(140, 224, 255, 0.1)';
            ch4LineCtx.fill();
            ch4LineCtx.strokeStyle = 'rgba(140, 224, 255, 0.62)';
            ch4LineCtx.lineWidth = 1.25;
            ch4LineCtx.setLineDash([4, 4]);
            ch4LineCtx.stroke();
            ch4LineCtx.restore();
          }

          if (edges.length) {
            ch4LineCtx.strokeStyle = ch4ActiveConstellation
              ? 'rgba(140, 224, 255, 0.88)'
              : 'rgba(180, 181, 220, 0.72)';
            ch4LineCtx.lineWidth = ch4ActiveConstellation ? 1.8 : 1.1;
            for (const edge of edges) {
              ch4LineCtx.beginPath();
              ch4LineCtx.moveTo(edge.from.x, edge.from.y);
              ch4LineCtx.lineTo(edge.to.x, edge.to.y);
              ch4LineCtx.stroke();
            }
          }
          ch4LineCtx.restore();
        }

        function ch4DrawSelectedConstellation(name) {
          ch4ActiveConstellation = name || null;
          ch4ClearSelectionOverlay();
          ch4DrawConstellationOverlay();
          if (ch4ActiveConstellation) {
            ch4LineCanvas.style.opacity = '1';
          } else {
            ch4SyncScroll();
          }
        }

        const ch4MatrixSection = document.createElement('section');
        ch4MatrixSection.className = 'ch4-constellation-matrix';
        ch4MatrixSection.setAttribute('aria-label', 'Constellation selector');
        ch4MatrixSection.style.backgroundColor = PRUSSIAN.bg;

        const ch4Grid = document.createElement('div');
        ch4Grid.className = 'ch4-constellation-grid';
        ch4Grid.setAttribute('role', 'group');
        ch4Grid.setAttribute('aria-label', 'Constellations in the sky');

        const ch4Items = [];
        const ch4ConstellationCounts = new Map();
        for (const star of stars) {
          const constellation = constellationById.get(star.id);
          if (constellation) {
            ch4ConstellationCounts.set(
              constellation,
              (ch4ConstellationCounts.get(constellation) || 0) + 1
            );
          }
        }

        const ch4Constellations = Array.from(
          ch4ConstellationCounts.entries()
        )
          .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
          .map(([name]) => name);

        function ch4SelectConstellation(name) {
          const nextConstellation = ch4ActiveConstellation === name ? null : name;
          ch4Items.forEach(({ button, name: itemName }) => {
            const active = itemName === nextConstellation;
            button.classList.toggle('is-active', active);
            button.setAttribute('aria-pressed', String(active));
            button.style.backgroundColor = active
              ? PRUSSIAN.surfaceElevated
              : PRUSSIAN.surface;
            button.style.borderColor = active
              ? '#8CE0FF'
              : PRUSSIAN.borderSubtle;
          });
          ch4DrawSelectedConstellation(nextConstellation);
        }

        ch4Constellations.forEach((name) => {
          const button = document.createElement('button');
          button.type = 'button';
          button.className = 'ch4-constellation-item';
          button.setAttribute('aria-pressed', 'false');
          button.style.backgroundColor = PRUSSIAN.surface;
          button.style.color = PRUSSIAN.textPrimary;
          button.style.border = `1px solid ${PRUSSIAN.borderSubtle}`;

          const labelSpan = document.createElement('span');
          labelSpan.className = 'ch4-constellation-item__label';
          labelSpan.textContent = name;
          labelSpan.style.color = PRUSSIAN.textPrimary;

          const detailsSpan = document.createElement('span');
          detailsSpan.className = 'ch4-constellation-item__details';
          const count = ch4ConstellationCounts.get(name) || 0;
          detailsSpan.textContent = `${count.toLocaleString(
            'en-IN'
          )} catalogue stars in this constellation.`;
          detailsSpan.style.color = PRUSSIAN.textMuted;

          button.append(labelSpan, detailsSpan);
          button.addEventListener('click', () => ch4SelectConstellation(name));
          ch4Grid.appendChild(button);
          ch4Items.push({ button, name });
        });

        ch4ResetBtn.addEventListener('click', () => {
          ch4PinnedStar = null;
          ch4HoveredStar = null;
          ch4ShowTooltip(null);
          ch4SelectConstellation(null);
        });

        ch4MatrixSection.appendChild(ch4Grid);
        ch4Mount.appendChild(ch4MatrixSection);

        function ch4PointerCoords(event) {
          const rect = ch4BaseCanvas.getBoundingClientRect();
          return {
            px: ((event.clientX - rect.left) / (rect.width || 1)) * W,
            py: ((event.clientY - rect.top) / (rect.height || 1)) * H,
          };
        }

        ch4BaseCanvas.addEventListener('pointermove', (event) => {
          const { px, py } = ch4PointerCoords(event);
          if (ch4PinnedStar) {
            ch4ShowTooltip(
              ch4PinnedStar,
              ch4PinnedStar.x ?? px,
              ch4PinnedStar.y ?? py
            );
            return;
          }
          const star = ch4NearestStar(px, py);
          ch4HoveredStar = star;
          ch4ShowTooltip(star, px, py);
        });

        ch4BaseCanvas.addEventListener('click', (event) => {
          const { px, py } = ch4PointerCoords(event);
          const star = ch4NearestStar(px, py);
          if (!star) {
            ch4PinnedStar = null;
            ch4ShowTooltip(null);
            return;
          }
          ch4PinnedStar = ch4PinnedStar === star ? null : star;
          ch4ShowTooltip(
            ch4PinnedStar,
            ch4PinnedStar ? ch4PinnedStar.x ?? px : px,
            ch4PinnedStar ? ch4PinnedStar.y ?? py : py
          );
        });

        ch4BaseCanvas.addEventListener('pointerleave', () => {
          ch4HoveredStar = null;
          if (!ch4PinnedStar) ch4ShowTooltip(null);
        });

        ch4DrawConstellationOverlay();

        function ch4SyncScroll() {
          const rect = ch4ScrollSection.getBoundingClientRect();
          const vh = window.innerHeight || 800;
          const total = Math.max(1, rect.height - vh);
          const progress = ch4Clamp(-rect.top / total, 0, 1);

          const cardStart = 0.08;
          const cardEnd = 0.72;
          const cardT = ch4Clamp(
            (progress - cardStart) / (cardEnd - cardStart),
            0,
            1
          );
          const cardH = ch4Card.offsetHeight || 220;
          const stageH = ch4Sticky.offsetHeight || vh;
          const startY = stageH + 24;
          const centerY = Math.max(24, (stageH - cardH) * 0.5);
          const endY = -cardH - 24;

          let y;
          let opacity = 0;
          if (progress <= cardStart || progress >= cardEnd) {
            y = progress <= cardStart ? startY : endY;
            opacity = 0;
          } else if (cardT < 0.28) {
            const t = ch4Smooth(cardT / 0.28);
            y = startY + (centerY - startY) * t;
            opacity = ch4Clamp(t * 1.4, 0, 1);
          } else if (cardT <= 0.72) {
            y = centerY;
            opacity = 1;
          } else {
            const t = ch4Smooth((cardT - 0.72) / 0.28);
            y = centerY + (endY - centerY) * t;
            opacity = ch4Clamp(1 - t * 1.4, 0, 1);
          }

          ch4Card.style.opacity = opacity.toFixed(3);
          ch4Card.style.pointerEvents = opacity > 0.2 ? 'auto' : 'none';
          ch4Card.style.transform = `translate3d(-50%, ${y.toFixed(1)}px, 0)`;

          if (!ch4ActiveConstellation) {
            const lineProgress = ch4Clamp((progress - 0.35) / 0.4, 0, 1);
            ch4LineCanvas.style.opacity = ch4Smooth(lineProgress).toFixed(3);
          }
        }

        window.addEventListener('scroll', ch4SyncScroll, { passive: true });
        window.addEventListener('resize', ch4SyncScroll, { passive: true });
        ch4SyncScroll();
      } catch (ch4Err) {
        console.error('Chapter 04 error:', ch4Err);
        ch4Mount.innerHTML = `<div style="padding:48px 24px;color:#CE7A8A;font-family:'Lato',Arial,sans-serif;font-size:13px;">Chapter 04 render error: ${
          ch4Err && ch4Err.message ? ch4Err.message : String(ch4Err)
        }</div>`;
      }
    }
  } catch (err) {
    if (status) {
      status.textContent = `Error: ${err && err.message ? err.message : String(err)}`;
    }
  }
})();

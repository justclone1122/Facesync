// Expression retargeting in the portrait's own coordinate system.
const upperOuter = [61,185,40,39,37,0,267,269,270,409,291];
const lowerOuter = [61,146,91,181,84,17,314,405,321,375,291];
const innerUpper = [78,191,80,81,82,13,312,311,310,415,308];
const innerLower = [78,95,88,178,87,14,317,402,318,324,308];
const lipsUpper = new Set([...upperOuter, ...innerUpper]);
const lipsLower = new Set([...lowerOuter, ...innerLower]);
const innerUpperSet = new Set(innerUpper);
const lipCorners = new Set([61,291,78,308]);
const eyeDefs = [
  { outer: 33, inner: 133, upper: [246,161,160,159,158,157,173], lower: [7,163,144,145,153,154,155], iris: [468,469,470,471,472], blink: 'eyeBlinkRight', wide: 'eyeWideRight', squint: 'eyeSquintRight', cheek: 'cheekSquintRight' },
  { outer: 263, inner: 362, upper: [466,388,387,386,385,384,398], lower: [249,390,373,374,380,381,382], iris: [473,474,475,476,477], blink: 'eyeBlinkLeft', wide: 'eyeWideLeft', squint: 'eyeSquintLeft', cheek: 'cheekSquintLeft' }
];
const browDefs = [
  { ids: [70,63,105,66,107,46,53,52,65,55], side: -1, down: 'browDownRight', outerUp: 'browOuterUpRight', innerUp: 'browInnerUp' },
  { ids: [300,293,334,296,336,276,283,282,295,285], side: 1, down: 'browDownLeft', outerUp: 'browOuterUpLeft', innerUp: 'browInnerUp' }
];
const boundary = new Set([10,338,297,332,284,251,389,356,454,323,361,288,397,365,379,378,400,377,152,148,176,149,150,136,172,58,132,93,234,127,162,21,54,103,67,109]);

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const smooth = (a, b, v) => {
  const t = clamp((v - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
const clampColor = c => c.map(v => clamp(Math.round(v), 0, 255));
const mixColor = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const shade = (c, k) => clampColor([c[0] * k, c[1] * k, c[2] * k]);
const css = (c, a = 1) => a >= 0.999
  ? `rgb(${Math.round(c[0])},${Math.round(c[1])},${Math.round(c[2])})`
  : `rgba(${Math.round(c[0])},${Math.round(c[1])},${Math.round(c[2])},${clamp(a, 0, 1)})`;

function buildLook(skin, lip, enamelBase, lash) {
  const lum = 0.2126 * skin[0] + 0.7152 * skin[1] + 0.0722 * skin[2];
  const light = clamp(lum / 185, 0.68, 1.02);
  const tongueBase = mixColor([160, 76, 88], lip, 0.24);
  return {
    cavityTop: clampColor(mixColor(lip, [18, 7, 12], 0.86)),
    cavityMid: clampColor(mixColor(lip, [44, 18, 26], 0.71)),
    cavityLow: clampColor(mixColor(lip, [76, 34, 44], 0.6)),
    tongueLight: clampColor(mixColor(shade(tongueBase, 1.02), [224, 150, 150], 0.2)),
    tongueMid: clampColor(tongueBase),
    tongueDark: clampColor(mixColor(tongueBase, [84, 34, 46], 0.58)),
    enamelMid: clampColor(mixColor(shade([222, 205, 184], light), lip, 0.08)),
    enamelLight: clampColor(mixColor(shade([238, 226, 206], light), [255, 250, 240], 0.15)),
    enamelShade: clampColor(mixColor(shade([168, 148, 130], light), lip, 0.12)),
    lash: clampColor(mixColor(lash, [42, 31, 27], 0.55))
  };
}

function sampleAt(g, image, xy, ids, radius) {
  let r = 0, gr = 0, b = 0, n = 0;
  for (const id of ids) {
    const p = xy[id];
    if (!p) continue;
    const x = clamp(Math.round(p.x), radius, image.width - 1 - radius);
    const y = clamp(Math.round(p.y), radius, image.height - 1 - radius);
    const data = g.getImageData(x - radius, y - radius, radius * 2 + 1, radius * 2 + 1).data;
    for (let i = 0; i < data.length; i += 4) {
      r += data[i]; gr += data[i + 1]; b += data[i + 2]; n++;
    }
  }
  return n ? [r / n, gr / n, b / n] : null;
}

// Head relief from the portrait's landmark depth, used for subtle 3D parallax.
function buildRelief(xy, faceCount, D) {
  const raw = new Array(faceCount);
  let any = false;
  for (let i = 0; i < faceCount; i++) {
    const z = xy[i].z || 0;
    if (z) any = true;
    raw[i] = -z / D;
  }
  if (!any) return null;
  const sorted = [...raw].sort((a, b) => a - b);
  const lo = sorted[Math.floor(faceCount * 0.08)];
  const hi = sorted[Math.floor(faceCount * 0.92)];
  const center = (lo + hi) / 2;
  const scale = Math.max(0.05, (hi - lo) / 2);
  return raw.map(v => clamp((v - center) / scale, -1.2, 1.2));
}

function ensureLook(portrait) {
  if (portrait.look) return portrait.look;
  const { image, xy, faceCount = 478 } = portrait;
  let skin = [222, 177, 154];
  let lip = [176, 102, 106];
  let lash = [74, 54, 44];
  try {
    if (typeof document !== 'undefined') {
      const canvas = document.createElement('canvas');
      canvas.width = image.width; canvas.height = image.height;
      const g = canvas.getContext('2d', { willReadFrequently: true });
      g.drawImage(image, 0, 0);
      const s = sampleAt(g, image, xy, [50, 280, 101, 330, 205, 425], 2);
      if (s) skin = s;
      const l = sampleAt(g, image, xy, [0, 17, 267, 314, 37, 84], 1);
      if (l) {
        const delta = Math.hypot(l[0] - skin[0], l[1] - skin[1], l[2] - skin[2]);
        lip = clampColor(mixColor(l, [176, 102, 106], clamp(1 - delta / 55, 0, 0.8)));
      }
      const b = sampleAt(g, image, xy, [105, 334, 66, 296, 55, 285, 107, 336], 2);
      if (b) lash = b;
    }
  } catch {}
  const D = Math.hypot(xy[263].x - xy[33].x, xy[263].y - xy[33].y) || 1;
  portrait.look = {
    ...buildLook(skin, lip, [242, 231, 212], lash),
    relief: buildRelief(xy, faceCount, D)
  };
  return portrait.look;
}

function buildDestination(portrait, pose, blend, strength, look) {
  const { image, xy, faceCount = 478 } = portrait;
  const origin = xy[33], right = xy[263];
  const D = Math.hypot(right.x - origin.x, right.y - origin.y) || 1;
  const ux = (right.x - origin.x) / D, uy = (right.y - origin.y) / D;
  const vx = -uy, vy = ux;
  const points = xy.map(p => ({
    x: ((p.x - origin.x) * ux + (p.y - origin.y) * uy) / D,
    y: ((p.x - origin.x) * vx + (p.y - origin.y) * vy) / D
  }));

  const V = key => clamp((blend[key] || 0) * strength, 0, 1.4);
  const jaw = V('jawOpen'), jawLeft = V('jawLeft'), jawRight = V('jawRight');
  const smileR = V('mouthSmileRight'), smileL = V('mouthSmileLeft');
  const frownR = V('mouthFrownRight'), frownL = V('mouthFrownLeft');
  const dimpleR = V('mouthDimpleRight'), dimpleL = V('mouthDimpleLeft');
  const stretchR = V('mouthStretchRight'), stretchL = V('mouthStretchLeft');
  const pucker = V('mouthPucker'), funnel = V('mouthFunnel');
  const upperUpR = V('mouthUpperUpRight'), upperUpL = V('mouthUpperUpLeft');
  const lowerDownR = V('mouthLowerDownRight'), lowerDownL = V('mouthLowerDownLeft');
  const shrugUpper = V('mouthShrugUpper'), shrugLower = V('mouthShrugLower');
  const rollUpper = V('mouthRollUpper'), rollLower = V('mouthRollLower');
  const close = V('mouthClose'), press = Math.max(V('mouthPressLeft'), V('mouthPressRight'));
  const cheekR = V('cheekSquintRight'), cheekL = V('cheekSquintLeft');
  const squintR = V('eyeSquintRight'), squintL = V('eyeSquintLeft');
  const sneerR = V('noseSneerRight'), sneerL = V('noseSneerLeft');

  const mouth = { x: (points[61].x + points[291].x) / 2, y: (points[13].y + points[14].y) / 2 };
  const W = Math.max(0.14, Math.abs(points[291].x - points[61].x));
  const drop = jaw * W * 0.58;
  const cheekAnchors = [points[50], points[280]];
  const noseAnchors = [points[98], points[327]];
  const dxs = new Float64Array(points.length);
  const dys = new Float64Array(points.length);

  // Mouth, jaw, cheeks and nose.
  for (let i = 0; i < faceCount; i++) {
    const p = points[i];
    const mx = (p.x - mouth.x) / W;
    const my = (p.y - mouth.y) / W;
    const ax = Math.abs(mx);
    const sgn = mx < 0 ? -1 : 1;
    const R = sgn < 0;
    let dx = 0, dy = 0;

    const sm = R ? smileR : smileL;
    const fr = R ? frownR : frownL;
    const dim = R ? dimpleR : dimpleL;
    const st = R ? stretchR : stretchL;
    const chk = R ? cheekR : cheekL;
    const upU = R ? upperUpR : upperUpL;
    const loD = R ? lowerDownR : lowerDownL;
    const sqEye = R ? squintR : squintL;
    const sideW = R ? smooth(-0.35, 0.25, -mx) : smooth(-0.35, 0.25, mx);

    const isUpperLip = lipsUpper.has(i);
    const isLowerLip = lipsLower.has(i);
    if (jaw > 0.0005 && !isUpperLip && !isLowerLip) {
      const below = smooth(-0.08, 0.16, my);
      const field = below * Math.exp(-(mx * mx) / 0.9);
      dy += drop * field;
      dx += (jawLeft - jawRight) * W * 0.11 * field;
    }

    if (lipCorners.has(i)) {
      dy += drop * 0.42;
      dx -= sgn * jaw * W * 0.035;
      dy -= (sm * 0.205 + st * 0.035 - fr * 0.15) * W;
      dx += sgn * (sm * 0.17 + st * 0.21 - fr * 0.045 - dim * 0.05) * W;
      dx -= sgn * (pucker * 0.16 + funnel * 0.125) * W;
      dy -= dim * W * 0.025;
    } else if (isUpperLip || isLowerLip) {
      const taper = Math.max(0.32, 1 - 0.8 * Math.pow(Math.min(1, ax / 0.55), 1.7));
      const edgeW = smooth(0.05, 0.55, ax) * 0.95 + 0.05;
      const centerW = Math.exp(-(mx * mx) / 0.3);
      if (isLowerLip) {
        dy += drop * taper;
        dy += loD * W * 0.085 * sideW;
        dy -= shrugLower * W * 0.04 * sideW;
        dy -= rollLower * W * 0.03 * taper;
        dy -= (close + press) * W * 0.022 * taper;
        dy -= pucker * W * 0.02 * centerW;
        dy += funnel * W * 0.065 * centerW;
      } else {
        dy -= jaw * W * (innerUpperSet.has(i) ? 0.085 : 0.045) * taper;
        dy -= upU * W * 0.075 * sideW;
        dy -= sm * W * 0.022 * taper;
        dy -= shrugUpper * W * 0.05 * sideW;
        dy += rollUpper * W * 0.035 * taper;
        dy += (close + press) * W * 0.022 * taper;
        dy += pucker * W * 0.022 * centerW;
        dy -= funnel * W * 0.075 * centerW;
      }
      dy -= (sm * 0.16 - fr * 0.12 + st * 0.02) * W * edgeW;
      dx += sgn * (sm * 0.14 + st * 0.17 - fr * 0.03 - dim * 0.035) * W * edgeW;
      dx -= mx * W * (0.36 * pucker + 0.30 * funnel);
    } else {
      const cornerField = Math.exp(-Math.pow((ax - 0.5) / 0.42, 2) - (my * my) / 0.52);
      const edge = smooth(0.04, 0.42, ax);
      dy -= (sm * 0.10 - fr * 0.09 + chk * 0.035) * W * cornerField * edge;
      dx += sgn * (sm * 0.09 + st * 0.11 - fr * 0.025) * W * cornerField * edge;
      dx -= mx * W * (0.22 * pucker + 0.18 * funnel) * Math.exp(-(my * my) / 0.85);
    }

    const cheekAnchor = R ? cheekAnchors[0] : cheekAnchors[1];
    const cheekW = Math.exp(-((p.x - cheekAnchor.x) ** 2 + (p.y - cheekAnchor.y) ** 2) / (0.52 * W) ** 2);
    dy -= (sm * 0.072 + chk * 0.09 + sqEye * 0.03) * W * cheekW;
    dx += sgn * (sm * 0.038 + chk * 0.04) * W * cheekW;

    const sn = R ? sneerR : sneerL;
    if (sn > 0.001) {
      const noseAnchor = R ? noseAnchors[0] : noseAnchors[1];
      const noseW = Math.exp(-((p.x - noseAnchor.x) ** 2 + (p.y - noseAnchor.y) ** 2) / (0.3 * W) ** 2);
      dy -= sn * W * 0.055 * noseW;
      dx += sgn * sn * W * 0.025 * noseW;
    }

    dxs[i] += dx;
    dys[i] += dy;
  }

  // Eye rigs with lid curves, blink, widening, squint and gaze.
  const lidIds = new Set();
  const eyeRigs = eyeDefs.map(def => {
    const outerPt = points[def.outer], innerPt = points[def.inner];
    const ex = innerPt.x - outerPt.x, ey = innerPt.y - outerPt.y;
    const w = Math.hypot(ex, ey) || 0.1;
    const euX = ex / w, euY = ey / w;
    let evX = -euY, evY = euX;
    if (evY < 0) { evX = -evX; evY = -evY; }
    const toEye = p => {
      const rx = p.x - outerPt.x, ry = p.y - outerPt.y;
      return { u: (rx * euX + ry * euY) / w, v: (rx * evX + ry * evY) / w };
    };
    const upper = def.upper.map(id => ({ id, ...toEye(points[id]) }));
    const lower = def.lower.map(id => ({ id, ...toEye(points[id]) }));
    for (const id of [...def.upper, ...def.lower, ...def.iris]) lidIds.add(id);
    const curveFrom = list => {
      const s = [{ u: 0, v: 0 }, ...list, { u: 1, v: 0 }].sort((a, b) => a.u - b.u);
      return u => {
        const uu = clamp(u, 0, 1);
        if (uu <= s[0].u) return s[0].v;
        for (let j = 1; j < s.length; j++) {
          if (uu <= s[j].u) {
            const a = s[j - 1], b = s[j];
            return a.v + (b.v - a.v) * ((uu - a.u) / (b.u - a.u || 1));
          }
        }
        return s[s.length - 1].v;
      };
    };
    return {
      def, w, evX, evY, toEye, upper, lower,
      lowerCurve: curveFrom(lower),
      upperCurve: curveFrom(upper),
      blink: def.blink, wide: def.wide, squint: def.squint, cheek: def.cheek
    };
  });

  for (const rig of eyeRigs) {
    const b = clamp(V(rig.blink), 0, 1);
    const wide = V(rig.wide);
    const sq = Math.max(V(rig.squint), V(rig.cheek) * 0.65);
    for (const pt of rig.upper) {
      if (pt.id >= faceCount) continue;
      const uu = clamp(pt.u, 0, 1);
      const arch = Math.pow(Math.max(0, Math.sin(Math.PI * uu)), 0.8);
      let dv = (rig.lowerCurve(uu) - pt.v) * b * 0.96;
      dv -= wide * 0.105 * arch;
      dv += sq * 0.05 * arch;
      dxs[pt.id] += rig.evX * dv * rig.w;
      dys[pt.id] += rig.evY * dv * rig.w;
    }
    for (const pt of rig.lower) {
      if (pt.id >= faceCount) continue;
      const uu = clamp(pt.u, 0, 1);
      const arch = Math.pow(Math.max(0, Math.sin(Math.PI * uu)), 0.8);
      let dv = (rig.upperCurve(uu) - pt.v) * b * 0.17;
      dv += (rig.upperCurve(uu) - pt.v) * sq * 0.22 * (0.4 + 0.6 * arch);
      dv += wide * 0.035 * arch;
      dxs[pt.id] += rig.evX * dv * rig.w;
      dys[pt.id] += rig.evY * dv * rig.w;
    }
    const openAmount = 1 - b * 0.92;
    const gx = clamp(pose.gazeX || 0, -0.32, 0.32) * rig.w * 0.9 * openAmount;
    const gy = clamp(pose.gazeY || 0, -0.32, 0.32) * rig.w * 0.75 * openAmount;
    for (const id of rig.def.iris) {
      if (id >= faceCount) continue;
      const e = rig.toEye(points[id]);
      const uu = clamp(e.u, 0, 1);
      const targetV = rig.lowerCurve(uu) + (e.v - rig.lowerCurve(uu)) * (1 - b * 0.94);
      const dv = targetV - e.v;
      dxs[id] += rig.evX * dv * rig.w + gx;
      dys[id] += rig.evY * dv * rig.w + gy;
    }
  }

  // Brows, with forehead skin following the brow ridge.
  const browRigs = browDefs.map(def => {
    const samples = def.ids.map(id => ({ ...points[id], id }));
    const xs = samples.map(s => s.x);
    const minX = Math.min(...xs), maxX = Math.max(...xs);
    const ys = samples.map(s => s.y);
    for (const s of samples) s.t = def.side < 0
      ? (maxX - s.x) / (maxX - minX || 1)
      : (s.x - minX) / (maxX - minX || 1);
    return {
      def, samples, minX, maxX,
      minY: Math.min(...ys), maxY: Math.max(...ys),
      ids: new Set(def.ids),
      eyeW: eyeRigs[def.side < 0 ? 0 : 1].w
    };
  });

  for (const rig of browRigs) {
    const out = V(rig.def.outerUp), inn = V(rig.def.innerUp), dn = V(rig.def.down);
    if (out <= 0.001 && inn <= 0.001 && dn <= 0.001) continue;
    const radius = 0.58 * rig.eyeW;
    for (let i = 0; i < faceCount; i++) {
      if (lidIds.has(i)) continue;
      const p = points[i];
      if (p.x < rig.minX - radius * 2.4 || p.x > rig.maxX + radius * 2.4) continue;
      if (p.y < rig.minY - radius * 2.4 || p.y > rig.maxY + radius * 2.4) continue;
      let best = Infinity, bt = 0.5, by = rig.minY;
      for (const s of rig.samples) {
        const d = (p.x - s.x) ** 2 + (p.y - s.y) ** 2;
        if (d < best) { best = d; bt = s.t; by = s.y; }
      }
      let w = Math.exp(-best / (radius * radius));
      if (w < 0.01) continue;
      if (!rig.ids.has(i) && p.y > by) w *= 0.45;
      const lift = out * (0.3 + 0.7 * bt) + inn * (1 - 0.6 * bt) - dn * (0.9 - 0.25 * bt);
      dxs[i] += -rig.def.side * (inn * 0.7 + dn * 0.6) * rig.eyeW * 0.055 * w * (1 - 0.65 * bt);
      dys[i] += -lift * rig.eyeW * 0.27 * w;
    }
  }

  // Head motion, breathing zoom and depth parallax.
  const center = { x: 0.5, y: 0.12 };
  const yaw = clamp((pose.x || 0) / 170, -0.19, 0.19);
  const pitch = clamp((pose.y || 0) / 90, -0.25, 0.25);
  const dest = new Array(points.length);
  for (let i = 0; i < points.length; i++) {
    const p = points[i];
    let dx = dxs[i], dy = dys[i];
    const radius = ((p.x - center.x) / 0.95) ** 2 + ((p.y - center.y) / 1.4) ** 2;
    const edge = Math.min(xy[i].x, xy[i].y, image.width - xy[i].x, image.height - xy[i].y);
    const mask = (1 - smooth(0.65, 2.45, radius)) * smooth(0, D * 0.2, edge);
    dx += (clamp(pose.headX || 0, -0.45, 0.45) * 0.78 + yaw * 0.55 - (p.x - 0.5) * Math.abs(yaw) * 0.17) * mask;
    dy += clamp(pose.headY || 0, -0.4, 0.4) * 0.78 * mask;
    const zoom = clamp(pose.headScale || 0, -0.2, 0.2) * 0.65 * mask;
    dx += (p.x - center.x) * zoom;
    dy += (p.y - center.y) * zoom;
    const roll = clamp(pose.roll || 0, -0.45, 0.45) * mask * 0.85;
    dx -= (p.y - center.y) * roll;
    dy += (p.x - center.x) * roll;
    if (i < faceCount && look.relief) {
      const relief = look.relief[i];
      dx += relief * yaw * 0.28 * mask;
      dy += relief * pitch * 0.24 * mask;
    }
    dest[i] = { x: xy[i].x + D * (dx * ux + dy * vx), y: xy[i].y + D * (dx * uy + dy * vy) };
  }
  return { dest, faceCount };
}

function drawMouthInterior(ctx, dest, blend, strength, look) {
  const E = key => clamp((blend[key] || 0) * strength, 0, 1.4);
  const jaw = E('jawOpen');
  const tongueOut = E('tongueOut');
  const cornersL = dest[78], cornersR = dest[308];
  const mdx = cornersR.x - cornersL.x, mdy = cornersR.y - cornersL.y;
  const mw = Math.hypot(mdx, mdy);
  if (mw < 2) return;
  const tx = mdx / mw, ty = mdy / mw;
  const nx = -ty, ny = tx;
  const ox = (cornersL.x + cornersR.x) / 2, oy = (cornersL.y + cornersR.y) / 2;
  const toMouth = p => ({
    x: (p.x - ox) * tx + (p.y - oy) * ty,
    y: (p.x - ox) * nx + (p.y - oy) * ny
  });
  const yTop = toMouth(dest[13]).y;
  const yBot = toMouth(dest[14]).y;
  const H = yBot - yTop;
  if (H < 1.1) return;
  const open = smooth(0.016, 0.07, H / mw);
  if (open <= 0.015) return;
  const ring = [...innerUpper, ...innerLower.slice(1, -1).reverse()].map(i => dest[i]);
  const angle = Math.atan2(ty, tx);

  ctx.save();
  ctx.beginPath();
  for (let i = 0; i < ring.length; i++) {
    const p = ring[i], q = ring[(i + 1) % ring.length];
    if (i === 0) {
      const prev = ring[ring.length - 1];
      ctx.moveTo((prev.x + p.x) / 2, (prev.y + p.y) / 2);
    }
    ctx.quadraticCurveTo(p.x, p.y, (p.x + q.x) / 2, (p.y + q.y) / 2);
  }
  ctx.closePath();
  ctx.clip();
  ctx.translate(ox, oy);
  ctx.rotate(angle);

  const cavity = ctx.createLinearGradient(0, yTop, 0, yBot);
  cavity.addColorStop(0, css(look.cavityTop));
  cavity.addColorStop(0.28, css(look.cavityMid));
  cavity.addColorStop(0.72, css(look.cavityLow));
  cavity.addColorStop(1, css(look.cavityMid));
  ctx.fillStyle = cavity;
  ctx.fillRect(-mw * 1.15, yTop - H * 0.35, mw * 2.3, H * 1.7 + 6);

  const openRatio = H / mw;
  const tongueVis = clamp(Math.max(smooth(0.18, 0.52, jaw), smooth(0.16, 0.38, openRatio)), 0, 1);
  if (tongueVis > 0.02) {
    const tw = mw * (0.27 + 0.04 * Math.min(1.3, tongueOut));
    const tx0 = (E('mouthLeft') - E('mouthRight')) * mw * 0.1;
    const rise = H * (0.16 + 0.08 * tongueVis + 0.05 * Math.min(1, tongueOut));
    const ty0 = yBot - rise;
    const tg = ctx.createLinearGradient(0, ty0, 0, yBot + 4);
    tg.addColorStop(0, css(look.tongueMid, 0.92 * tongueVis));
    tg.addColorStop(0.42, css(look.tongueLight, 0.94 * tongueVis));
    tg.addColorStop(1, css(look.tongueDark, 0.96 * tongueVis));
    ctx.fillStyle = tg;
    ctx.beginPath();
    ctx.moveTo(tx0 - tw, yBot + 8);
    ctx.bezierCurveTo(tx0 - tw * 1.02, ty0 + rise * 0.62, tx0 - tw * 0.82, ty0, tx0 - tw * 0.28, ty0 - rise * 0.03);
    ctx.bezierCurveTo(tx0 - tw * 0.1, ty0 - rise * 0.04, tx0 + tw * 0.1, ty0 - rise * 0.04, tx0 + tw * 0.28, ty0 - rise * 0.03);
    ctx.bezierCurveTo(tx0 + tw * 0.82, ty0, tx0 + tw * 1.02, ty0 + rise * 0.62, tx0 + tw, yBot + 8);
    ctx.closePath();
    ctx.fill();
    const shading = ctx.createLinearGradient(0, ty0 - rise * 0.06, 0, ty0 + rise * 0.7);
    shading.addColorStop(0, css(look.cavityTop, 0.66 * tongueVis));
    shading.addColorStop(0.55, css(look.cavityTop, 0.24 * tongueVis));
    shading.addColorStop(1, css(look.cavityTop, 0));
    ctx.fillStyle = shading;
    ctx.fill();
    ctx.strokeStyle = css(look.tongueDark, 0.45 * tongueVis);
    ctx.lineWidth = Math.max(0.6, mw * 0.01);
    ctx.beginPath();
    ctx.moveTo(tx0, ty0 + rise * 0.28);
    ctx.quadraticCurveTo(tx0 - mw * 0.01, ty0 + rise * 0.62, tx0, yBot);
    ctx.stroke();
    ctx.fillStyle = `rgba(255,232,226,${0.07 * tongueVis})`;
    ctx.beginPath();
    ctx.ellipse(tx0 - tw * 0.3, ty0 + rise * 0.55, tw * 0.2, rise * 0.11, -0.35, 0, Math.PI * 2);
    ctx.fill();
  }

  const lowVis = smooth(0.27, 0.42, openRatio) * smooth(0.5, 0.78, jaw);
  if (lowVis > 0.03) {
    const lw = mw * (0.46 + 0.1 * Math.min(1, openRatio / 0.35));
    const lh = Math.min(H * 0.15, mw * 0.045) * lowVis;
    const widths = [0.13, 0.16, 0.16, 0.16, 0.16, 0.13];
    const total = widths.reduce((a, b) => a + b, 0);
    const lg = ctx.createLinearGradient(0, yBot - lh, 0, yBot + 2);
    lg.addColorStop(0, css(look.enamelShade));
    lg.addColorStop(0.5, css(look.enamelMid));
    lg.addColorStop(1, css(look.enamelShade));
    ctx.fillStyle = lg;
    ctx.strokeStyle = css(look.enamelShade, 0.3);
    ctx.lineWidth = Math.max(0.3, mw * 0.003);
    let x = -lw / 2;
    for (const frac of widths) {
      const tw = (frac / total) * lw;
      const tc = x + tw / 2;
      const riseAt = 1 - 0.35 * Math.pow(tc / (lw * 0.5), 2);
      const topY = yBot - lh * riseAt - H * 0.02;
      ctx.beginPath();
      ctx.moveTo(x + tw * 0.1, yBot + 4);
      ctx.lineTo(x + tw * 0.06, topY + lh * 0.22);
      ctx.quadraticCurveTo(x + tw * 0.5, topY - lh * 0.08, x + tw * 0.94, topY + lh * 0.22);
      ctx.lineTo(x + tw * 0.9, yBot + 4);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      x += tw;
    }
  }

  const teethVis = smooth(0.02, 0.06, openRatio);
  if (teethVis > 0.02) {
    const rowW = mw * (0.47 + 0.31 * smooth(0.04, 0.28, openRatio));
    const toothH = Math.min(H * 0.42, mw * 0.16);
    const widths = [0.11, 0.14, 0.17, 0.17, 0.14, 0.11];
    const total = widths.reduce((a, b) => a + b, 0);
    const tg = ctx.createLinearGradient(0, yTop - 2, 0, yTop + toothH);
    tg.addColorStop(0, css(look.enamelShade));
    tg.addColorStop(0.42, css(look.enamelMid));
    tg.addColorStop(0.86, css(look.enamelLight));
    tg.addColorStop(1, css(look.enamelShade));
    ctx.fillStyle = tg;
    ctx.strokeStyle = css(look.enamelShade, 0.2);
    ctx.lineWidth = Math.max(0.25, mw * 0.0022);
    let x = -rowW / 2;
    const topEdge = yTop - H * 0.2;
    for (const frac of widths) {
      const tw = (frac / total) * rowW;
      const tc = x + tw / 2;
      const sideways = Math.min(1, Math.abs(tc) / (rowW * 0.5));
      const arch = sideways * sideways * toothH * 0.16;
      const bottomY = yTop + toothH * (1 - 0.08 * sideways * sideways) - arch;
      ctx.beginPath();
      ctx.moveTo(x + tw * 0.06, topEdge);
      ctx.lineTo(x + tw * 0.94, topEdge);
      ctx.lineTo(x + tw * 0.94, bottomY - toothH * 0.2);
      ctx.quadraticCurveTo(x + tw * 0.85, bottomY, x + tw * 0.5, bottomY + toothH * 0.025);
      ctx.quadraticCurveTo(x + tw * 0.15, bottomY, x + tw * 0.06, bottomY - toothH * 0.2);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      x += tw;
    }
    for (const side of [-1, 1]) {
      const x0 = side * rowW * 0.5;
      const sideShade = ctx.createLinearGradient(x0, 0, x0 - side * rowW * 0.26, 0);
      sideShade.addColorStop(0, css(look.cavityTop, 0.78));
      sideShade.addColorStop(1, css(look.cavityTop, 0));
      ctx.fillStyle = sideShade;
      ctx.fillRect(side > 0 ? rowW * 0.24 : -rowW * 0.5, yTop - H * 0.24, rowW * 0.26, toothH + H * 0.24);
    }
    const lipShadow = ctx.createLinearGradient(0, yTop - H * 0.06, 0, yTop + toothH * 0.72);
    lipShadow.addColorStop(0, 'rgba(22,8,13,.72)');
    lipShadow.addColorStop(0.55, 'rgba(22,8,13,.24)');
    lipShadow.addColorStop(1, 'rgba(22,8,13,0)');
    ctx.fillStyle = lipShadow;
    ctx.fillRect(-rowW * 0.9, yTop - H * 0.24, rowW * 1.8, toothH * 0.96 + H * 0.24);
  }

  const topShadow = ctx.createLinearGradient(0, yTop, 0, yTop + Math.min(H * 0.42, mw * 0.14));
  topShadow.addColorStop(0, 'rgba(16,5,10,.55)');
  topShadow.addColorStop(1, 'rgba(16,5,10,0)');
  ctx.fillStyle = topShadow;
  ctx.fillRect(-mw * 1.1, yTop - H * 0.3, mw * 2.2, Math.min(H * 0.42, mw * 0.14) + H * 0.3);
  const floorBand = Math.min(H * 0.3, mw * 0.1);
  const floorShadow = ctx.createLinearGradient(0, yBot - floorBand, 0, yBot);
  floorShadow.addColorStop(0, 'rgba(16,5,10,0)');
  floorShadow.addColorStop(1, 'rgba(16,5,10,.44)');
  ctx.fillStyle = floorShadow;
  ctx.fillRect(-mw * 1.1, yBot - floorBand, mw * 2.2, floorBand + 4);
  for (const side of [-1, 1]) {
    const cx = side * mw * 0.52;
    const cornerShadow = ctx.createRadialGradient(cx, 0, 0, cx, 0, mw * 0.32);
    cornerShadow.addColorStop(0, 'rgba(12,3,7,.48)');
    cornerShadow.addColorStop(1, 'rgba(12,3,7,0)');
    ctx.fillStyle = cornerShadow;
    ctx.fillRect(-mw * 1.05, yTop - H, mw * 2.1, H * 2);
  }
  ctx.restore();

  if (tongueOut > 0.18 && jaw > 0.15) {
    const amt = smooth(0.18, 0.85, tongueOut);
    const tw = mw * (0.17 + 0.05 * amt);
    const tipW = tw * 0.7;
    const startY = yBot - H * 0.14;
    const tipY = yBot + mw * (0.03 + 0.2 * amt);
    ctx.save();
    ctx.translate(ox, oy);
    ctx.rotate(angle);
    const contact = ctx.createRadialGradient(0, yBot + mw * 0.08, mw * 0.04, 0, yBot + mw * 0.08, mw * 0.3);
    contact.addColorStop(0, 'rgba(26,9,14,.34)');
    contact.addColorStop(1, 'rgba(26,9,14,0)');
    ctx.fillStyle = contact;
    ctx.beginPath();
    ctx.ellipse(0, yBot + mw * 0.11, mw * 0.3, mw * 0.14, 0, 0, Math.PI * 2);
    ctx.fill();
    const grad = ctx.createLinearGradient(0, startY, 0, tipY);
    grad.addColorStop(0, css(look.tongueDark));
    grad.addColorStop(0.4, css(look.tongueMid));
    grad.addColorStop(0.86, css(look.tongueLight));
    grad.addColorStop(1, css(look.tongueMid));
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(-tw * 0.85, startY);
    ctx.bezierCurveTo(-tw * 1.05, yBot + (tipY - yBot) * 0.36, -tipW * 1.12, tipY - tipW * 0.22, 0, tipY);
    ctx.bezierCurveTo(tipW * 1.12, tipY - tipW * 0.22, tw * 1.05, yBot + (tipY - yBot) * 0.36, tw * 0.85, startY);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = css(look.tongueDark, 0.5);
    ctx.lineWidth = Math.max(0.65, mw * 0.011);
    ctx.beginPath();
    ctx.moveTo(0, startY + (yBot - startY) * 0.45);
    ctx.quadraticCurveTo(-mw * 0.01, (yBot + tipY) * 0.55, 0, tipY - mw * 0.025);
    ctx.stroke();
    ctx.fillStyle = 'rgba(255,234,228,.12)';
    ctx.beginPath();
    ctx.ellipse(-tw * 0.25, (yBot + tipY) * 0.52, tw * 0.24, Math.max(1, (tipY - yBot) * 0.2), -0.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
}

function drawClosedLids(ctx, dest, blend, strength, look) {
  for (const def of eyeDefs) {
    const b = clamp((blend[def.blink] || 0) * strength, 0, 1);
    const seam = smooth(0.58, 0.98, b);
    if (seam <= 0.01) continue;
    const pts = [dest[def.outer], ...def.lower.map(i => dest[i]), dest[def.inner]];
    const a = pts[0], z = pts[pts.length - 1];
    const eyeW = Math.hypot(z.x - a.x, z.y - a.y) || 20;
    const trace = () => {
      ctx.beginPath();
      ctx.moveTo(pts[0].x, pts[0].y);
      for (let i = 1; i < pts.length - 1; i++) {
        const p = pts[i], q = pts[i + 1];
        ctx.quadraticCurveTo(p.x, p.y, (p.x + q.x) / 2, (p.y + q.y) / 2);
      }
      ctx.lineTo(z.x, z.y);
    };
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    trace();
    ctx.strokeStyle = css(look.lash, 0.42 * seam);
    ctx.lineWidth = Math.max(1.8, eyeW * 0.1);
    ctx.stroke();
    trace();
    const core = ctx.createLinearGradient(a.x, a.y, z.x, z.y);
    core.addColorStop(0, css(look.lash, 0));
    core.addColorStop(0.14, css(look.lash, 0.72 * seam));
    core.addColorStop(0.5, css(look.lash, 0.9 * seam));
    core.addColorStop(0.86, css(look.lash, 0.72 * seam));
    core.addColorStop(1, css(look.lash, 0));
    ctx.strokeStyle = core;
    ctx.lineWidth = Math.max(1, eyeW * 0.036);
    ctx.stroke();
    ctx.restore();
  }
}

export function drawRetargeted(ctx, portrait, pose = {}, blend = {}, strength = 1) {
  const { image, backdrop, xy, triangles, faceCount = 478 } = portrait;
  const scale = Math.min(960 / image.width, 540 / image.height);
  const ox = (960 - image.width * scale) / 2, oy = (540 - image.height * scale) / 2;
  if (backdrop) ctx.drawImage(backdrop, 0, 0);
  else {
    ctx.fillStyle = '#17121e';
    ctx.fillRect(0, 0, 960, 540);
  }
  ctx.drawImage(image, ox, oy, image.width * scale, image.height * scale);

  const poseActive = ['x', 'y', 'roll', 'headX', 'headY', 'headScale', 'gazeX', 'gazeY']
    .some(key => Math.abs(pose[key] || 0) > 0.001);
  const blendActive = Object.values(blend).some(value => Math.abs(value) > 0.001);
  if (!poseActive && !blendActive) return;

  const look = ensureLook(portrait);
  const { dest } = buildDestination(portrait, pose, blend, strength, look);

  ctx.save();
  ctx.translate(ox, oy);
  ctx.scale(scale, scale);
  for (const [a, b, cIndex] of triangles) {
    const s = [xy[a], xy[b], xy[cIndex]], d = [dest[a], dest[b], dest[cIndex]];
    if (s.every((p, i) => Math.abs(p.x - d[i].x) + Math.abs(p.y - d[i].y) < 0.12)) continue;
    const [A, B, C] = s;
    const den = A.x * (B.y - C.y) + B.x * (C.y - A.y) + C.x * (A.y - B.y);
    if (Math.abs(den) < 0.01) continue;
    const coeff = v => [
      (v[0] * (B.y - C.y) + v[1] * (C.y - A.y) + v[2] * (A.y - B.y)) / den,
      (v[0] * (C.x - B.x) + v[1] * (A.x - C.x) + v[2] * (B.x - A.x)) / den,
      (v[0] * (B.x * C.y - C.x * B.y) + v[1] * (C.x * A.y - A.x * C.y) + v[2] * (A.x * B.y - B.x * A.y)) / den
    ];
    const X = coeff(d.map(p => p.x)), Y = coeff(d.map(p => p.y));
    const cx = (d[0].x + d[1].x + d[2].x) / 3, cy = (d[0].y + d[1].y + d[2].y) / 3;
    ctx.save();
    ctx.beginPath();
    d.forEach((p, i) => {
      const len = Math.hypot(p.x - cx, p.y - cy) || 1;
      const x = p.x + (p.x - cx) / len * 0.65 / scale;
      const y = p.y + (p.y - cy) / len * 0.65 / scale;
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    });
    ctx.closePath();
    ctx.clip();
    ctx.transform(X[0], Y[0], X[1], Y[1], X[2], Y[2]);
    const left = Math.max(0, Math.floor(Math.min(A.x, B.x, C.x)) - 3);
    const top = Math.max(0, Math.floor(Math.min(A.y, B.y, C.y)) - 3);
    const right = Math.min(image.width, Math.ceil(Math.max(A.x, B.x, C.x)) + 3);
    const bottom = Math.min(image.height, Math.ceil(Math.max(A.y, B.y, C.y)) + 3);
    if (right > left && bottom > top)
      ctx.drawImage(image, left, top, right - left, bottom - top, left, top, right - left, bottom - top);
    ctx.restore();
  }
  drawClosedLids(ctx, dest, blend, strength, look);
  drawMouthInterior(ctx, dest, blend, strength, look);
  ctx.restore();
}

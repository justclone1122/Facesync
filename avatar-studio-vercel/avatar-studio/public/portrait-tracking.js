// Driver-side face metrics, neutral calibration and adaptive smoothing.
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const smooth = (a, b, v) => {
  const t = clamp((v - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

const POSE_RANGE = {
  x: 32, y: 15, roll: 0.45, headX: 0.45, headY: 0.4,
  headScale: 0.2, blink: 1, mouth: 1, smile: 1, gazeX: 0.3, gazeY: 0.3
};

const EYES = [
  { outer: 33, inner: 133, iris: 468, upper: 159, lower: 145 },
  { outer: 263, inner: 362, iris: 473, upper: 386, lower: 374 }
];

export function faceMetrics(points, aspect = 1) {
  const pt = i => points[i] ? { x: points[i].x * aspect, y: points[i].y } : null;
  const outerR = pt(33), innerR = pt(133), outerL = pt(263), innerL = pt(362);
  if (!outerR || !innerR || !outerL || !innerL) return null;
  const eyeR = { x: (outerR.x + innerR.x) / 2, y: (outerR.y + innerR.y) / 2 };
  const eyeL = { x: (outerL.x + innerL.x) / 2, y: (outerL.y + innerL.y) / 2 };
  const ex = eyeL.x - eyeR.x, ey = eyeL.y - eyeR.y;
  const dist = Math.hypot(ex, ey) || 1;
  const ux = ex / dist, uy = ey / dist;
  const vx = -uy, vy = ux;
  const cx = (eyeR.x + eyeL.x) / 2, cy = (eyeR.y + eyeL.y) / 2;
  const nose = pt(1);
  const nx = nose ? nose.x - cx : 0, ny = nose ? nose.y - cy : 0;
  const yaw = (nx * ux + ny * uy) / dist;
  const pitch = (nx * vx + ny * vy) / dist;
  const angle = Math.atan2(ey, ex);

  const mL = pt(61), mR = pt(291), mTop = pt(13), mBot = pt(14);
  let gapRatio = 0, mouthRatio = 0;
  if (mL && mR && mTop && mBot) {
    const mw = Math.hypot(mR.x - mL.x, mR.y - mL.y) || dist;
    const gap = Math.abs((mBot.x - mTop.x) * vx + (mBot.y - mTop.y) * vy);
    gapRatio = gap / mw;
    mouthRatio = mw / dist;
  }

  const eyes = EYES.map(e => {
    const outer = pt(e.outer), inner = pt(e.inner), up = pt(e.upper), low = pt(e.lower);
    if (!outer || !inner || !up || !low) return { openRatio: 0, gx: 0, gy: 0 };
    const w = Math.hypot(inner.x - outer.x, inner.y - outer.y) || 1;
    const openRatio = Math.hypot(up.x - low.x, up.y - low.y) / w;
    const iris = pt(e.iris);
    let gx = 0, gy = 0;
    if (iris) {
      const midX = (outer.x + inner.x) / 2, midY = (outer.y + inner.y) / 2;
      gx = ((iris.x - midX) * ux + (iris.y - midY) * uy) / w;
      gy = ((iris.x - midX) * vx + (iris.y - midY) * vy) / w;
    }
    return { openRatio, gx, gy };
  });

  return {
    cx, cy, dist, angle, yaw, pitch,
    mouthRatio, gapRatio,
    eyeOpen: (eyes[0].openRatio + eyes[1].openRatio) / 2,
    gaze: { x: (eyes[0].gx + eyes[1].gx) / 2, y: (eyes[0].gy + eyes[1].gy) / 2 },
    hasIris: points.length >= 478
  };
}

// Averages the first neutral frames so an at-rest face maps to a neutral portrait.
export class NeutralCalibrator {
  constructor(frames = 14) {
    this.frames = frames;
    this.reset();
  }
  reset() {
    this.count = 0;
    this.ready = false;
    this.geo = null;
    this.blend = {};
    this.gaze = { x: 0, y: 0 };
    this.gapRatio = 0;
    this.eyeOpen = 0;
  }
  observe(metrics, blends) {
    if (!metrics) return this;
    if (!this.geo) {
      this.geo = {
        cx: metrics.cx, cy: metrics.cy, dist: metrics.dist,
        angle: metrics.angle, yaw: metrics.yaw, pitch: metrics.pitch
      };
      this.blend = { ...blends };
      this.gaze = { ...metrics.gaze };
      this.gapRatio = metrics.gapRatio;
      this.eyeOpen = metrics.eyeOpen;
      this.count = 1;
      return this;
    }
    if (!this.ready) {
      const a = 1 / Math.min(this.frames, this.count + 1);
      for (const key of ['cx', 'cy', 'dist', 'angle', 'yaw', 'pitch'])
        this.geo[key] += (metrics[key] - this.geo[key]) * a;
      for (const key of Object.keys(blends))
        this.blend[key] = (this.blend[key] || 0) + (blends[key] - (this.blend[key] || 0)) * a;
      this.gaze.x += (metrics.gaze.x - this.gaze.x) * a;
      this.gaze.y += (metrics.gaze.y - this.gaze.y) * a;
      this.gapRatio += (metrics.gapRatio - this.gapRatio) * a;
      this.eyeOpen += (metrics.eyeOpen - this.eyeOpen) * a;
      this.count++;
      if (this.count >= this.frames) this.ready = true;
    }
    return this;
  }
}

export function normalizeBlendshapes(raw, baseline) {
  const out = {};
  for (const [key, value] of Object.entries(raw)) {
    const base = baseline[key] || 0;
    const span = Math.max(0.35, 1 - base * 0.6);
    out[key] = clamp((value - base) / span, 0, 1.25);
  }
  return out;
}

// Faster response for large moves, calmer filtering while idle.
function alphaFor(dt, smoothing, relativeSpeed) {
  if (smoothing <= 0) return 1;
  const tau = (0.004 + smoothing * 0.17) / (1 + relativeSpeed * 8);
  return dt > 0 ? 1 - Math.exp(-dt / tau) : 1;
}

export function smoothValue(prev, target, dt, smoothing, range = 1) {
  const diff = target - prev;
  if (Math.abs(diff) < 0.0006 * range) return prev;
  return prev + diff * alphaFor(dt, smoothing, Math.abs(diff) / Math.max(0.0001, range));
}

export function smoothPose(pose, target, dt, smoothing) {
  for (const key in target) {
    pose[key] = smoothValue(pose[key] || 0, target[key], dt, smoothing, POSE_RANGE[key] || 1);
    if (Math.abs(pose[key]) < 1e-5) pose[key] = 0;
  }
  return pose;
}

export function smoothBlends(current, target, dt, smoothing) {
  for (const key in target) {
    current[key] = smoothValue(current[key] || 0, target[key], dt, smoothing, 0.35);
    if (Math.abs(current[key]) < 0.0008) current[key] = 0;
  }
  return current;
}

export function fuseJaw(rawBlend, metrics, calibration) {
  const base = rawBlend.jawOpen || 0;
  const gap = metrics.gapRatio - calibration.gapRatio;
  const fromGap = smooth(0.03, 0.36, gap) * 0.92;
  return Math.max(base, fromGap);
}

export const ranges = [
    [0, 120],
    [0, 135],
    [-45, 45],
  ],
  limits = [150, 150, 120],
  names = ["어깨", "팔꿈치", "손목", "회전", "그리퍼"],
  pins = [5, 6, 7, 4, 8];
export const defaults = () => limits.map(() => [90, 120, false]);
export const valid = (s) =>
  Array.isArray(s) &&
  s.length === 3 &&
  s.every(
    (r, i) =>
      Array.isArray(r) &&
      r.length === 3 &&
      r.slice(0, 2).every(Number.isInteger) &&
      r[0] >= 90 &&
      r[0] < r[1] &&
      r[1] <= limits[i] &&
      typeof r[2] === "boolean",
  );
export const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
export const round = (v) =>
  v % 1 === 0.5 && Math.floor(v) % 2 === 0 ? Math.floor(v) : Math.round(v);
export const scale = (v, a, b, l, h) =>
  l + clamp((v - a) / (b - a), 0, 1) * (h - l);
export function target(i, x, s) {
  const [a, b, rev] = s[i];
  return scale(x, ...ranges[i], rev ? b : a, rev ? a : b);
}
function turn(a, b, c) {
  if (!a || !b || !c) return null;
  const x = b[0] - a[0],
    y = a[1] - b[1],
    u = c[0] - b[0],
    v = b[1] - c[1];
  if (Math.min(Math.hypot(x, y), Math.hypot(u, v)) < 8) return null;
  return (Math.atan2(x * v - y * u, x * u + y * v) * 180) / Math.PI;
}
export function angles([a, b, c, d, e]) {
  const s = turn(a, b, c),
    f = turn(b, c, d),
    w = turn(c, d, e);
  return [
    s == null ? null : 180 - Math.abs(s),
    f == null ? null : Math.abs(f),
    Math.abs(w) > 100 ? null : w,
  ];
}
export function observe(pose, hands, w, h) {
  const px = (p, flip = false) => [
    round((flip ? 1 - p.x : p.x) * (w - 1)),
    round(p.y * (h - 1)),
  ];
  function joint(i) {
    const p = pose?.[i];
    return p &&
      p.visibility >= 0.6 &&
      p.x >= 0 &&
      p.x <= 1 &&
      p.y >= 0 &&
      p.y <= 1
      ? px(p, true)
      : null;
  }
  const points = [24, 12, 14, 16].map(joint),
    anchors = [joint(15), points[3]],
    found = [null, null];
  const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  // Pose 손목과 Hand 손목을 같은 거울 좌표계에서 비교합니다.
  const size = Math.min(w, h);
  const matches = [[], []];
  hands.landmarks.forEach((hand, i) => {
    if (
      hand.length !== 21 ||
      hand.some((p) => !Number.isFinite(p.x) || !Number.isFinite(p.y))
    )
      return;
    const label = hands.handedness?.[i]?.[0];
    const side =
      label?.categoryName === "Right"
        ? 1
        : label?.categoryName === "Left"
          ? 0
          : null;
    const pts = hand.map((p) => px(p));
    const distances = anchors.map((a) =>
      a ? dist(a, pts[0]) / size : Infinity,
    );
    const nearest = distances[0] < distances[1] ? 0 : 1;
    const near = distances[nearest],
      far = distances[1 - nearest];
    // 겹친 손은 제어하지 않습니다. 좌우 판정이 약해도 위치가 확실하면 사용합니다.
    if (far - near < 0.035) return;
    let k;
    if (near <= 0.1 && (far < Infinity || side === nearest || near <= 0.055)) {
      k = nearest;
    } else if (
      side != null &&
      label.score >= 0.75 &&
      (!anchors[side] || distances[side] <= 0.18) &&
      distances[1 - side] > 0.18
    ) {
      k = side;
    } else return;
    const d = (a, b) =>
      Math.hypot((hand[a].x - hand[b].x) * w, (hand[a].y - hand[b].y) * h);
    const palm = Math.max(d(0, 9), d(5, 17));
    const inside = [0, 4, 8, 9].every(
      (j) =>
        hand[j].x >= 0 && hand[j].x <= 1 && hand[j].y >= 0 && hand[j].y <= 1,
    );
    matches[k].push({
      pts,
      error: distances[k],
      ratio:
        inside && palm >= Math.max(9, 0.018 * size) ? d(4, 8) / palm : null,
    });
  });
  for (const k of [0, 1]) {
    const group = matches[k].sort((a, b) => a.error - b.error);
    if (
      group.length === 1 ||
      (group.length > 1 && group[0].error + 0.04 < group[1].error)
    )
      found[k] = group[0];
  }
  const r = found[1]?.pts;
  points.push(
    r && points[3] && found[1].error <= 0.12
      ? points[3].map((p, i) => p + r[9][i] - r[0][i])
      : null,
  );
  return {
    points,
    hands: found,
    raw: [...angles(points), found[0]?.ratio ?? null, found[1]?.ratio ?? null],
    w,
    h,
  };
}
export class Control {
  constructor(settings = defaults()) {
    this.settings = settings;
    this.sync([90, 90, 90, 90, 5]);
  }
  sync(v) {
    this.v = [...v];
    this.f = [...v.slice(0, 3), null, null];
  }
  update(raw) {
    raw.forEach((x, i) => {
      if (x == null) {
        this.f[i] = i < 3 ? this.v[i] : null;
        return;
      }
      const t = i < 3 ? target(i, x, this.settings) : x;
      const n = (this.f[i] =
        this.f[i] == null
          ? t
          : this.f[i] + (i < 3 ? 0.4 : 0.35) * (t - this.f[i]));
      if (i < 3) {
        const [a, b] = this.settings[i],
          v = clamp(round(n), a, b);
        if (Math.abs(v - this.v[i]) >= 2 || v === a || v === b) this.v[i] = v;
      } else if (i === 3)
        this.v[i] = clamp(round(scale(n, 0.06, 0.45, 5, 175)), 90, 150);
      else if (n < 0.22) this.v[i] = 175;
      else if (n > 0.28) this.v[i] = 5;
    });
    return this.v.map((v, i) => (raw[i] == null ? "-" : v)).join(",");
  }
}

/**
 * perspective.js — single-view metrology for character auto-sizing.
 *
 * Pure maths, no DOM. The editor UI (src/editor/guide-tools/perspective/) turns the guides a
 * user marks on the backdrop into elements, this module solves them into a
 * "ground scale" and answers one question: how many pixels tall is a 1 m
 * vertical object whose base stands at image point (x, y)?
 *
 * Model
 * -----
 * For a pinhole camera looking at a flat ground plane, the image height of an
 * upright object of real height H standing at image point P is (to first order,
 * and exactly when the camera is level)
 *
 *     h(P) = H · (A·x + B·y + C)
 *
 * where A·x + B·y + C = 0 is the HORIZON line and the scale (|A, B|) is
 * 1 / camera height. Everything a user can mark reduces to equations on
 * (A, B, C):
 *
 *   - a height post (foot + head + real height) -> h/H = A·x + B·y + C;
 *   - a vanishing point (two lines that are parallel on the ground, or at
 *     equal heights) lies ON the horizon -> A·vx + B·vy + C·vw = 0
 *     (homogeneous, so points at infinity — parallel image lines — work too);
 *   - side lines (bottom edge + the same edge at a known height): their
 *     intersection is a vanishing point, and the vertical gap between them
 *     at each marked point is a height post;
 *   - a ground rectangle: the intersections of its opposite sides are two
 *     vanishing points (-> the horizon). With its real size the camera can
 *     be recovered fully (focal length from the rectangle's right angles,
 *     principal point assumed at the image centre), which yields synthetic
 *     height posts — true heights without any vertical reference.
 *
 * With at least one post the fit is ABSOLUTE (true heights). With horizon
 * information only it is RELATIVE: sizes are proportional to the distance
 * below the horizon but the overall scale must come from elsewhere (the UI
 * anchors it on the first character placed, until an eye-test reference — a
 * placed model of known height, i.e. one more post — makes it absolute).
 *
 * Coordinates: callers pass points in FRAME pixels (the backdrop image's
 * natural pixels, or the canvas for colour backgrounds). Internally they are
 * normalised around the frame centre by the larger dimension so the maths is
 * well conditioned and the principal point is the origin.
 */

export const CM_PER_INCH = 2.54;
export const DEFAULT_GUIDE_HEIGHT_CM = 182.88; // 6 ft
export const DEFAULT_CHARACTER_HEIGHT_CM = 167.64; // 5′6″
export const CHAR_SCALE_MIN = 0.1;
export const CHAR_SCALE_MAX = 2;
export const OVERRIDE_MIN = 0.25;
export const OVERRIDE_MAX = 4;

/** Character-scale labels. Each band includes its lower edge. */
export const POSE_BANDS = [
  { min: 0.1, max: 0.25, label: "lying down" },
  { min: 0.25, max: 0.75, label: "sitting" },
  { min: 0.75, max: 0.9, label: "leaning" },
  { min: 0.9, max: 1.1, label: "standing" },
  { min: 1.1, max: 1.2, label: "on tiptoes / in high heels" },
  { min: 1.2, max: 1.5, label: "jumping / midair / elevated" },
  { min: 1.5, max: 2, label: "S T I L T S" },
];

export function clampCharScale(v) {
  const n = Number(v);
  if (!Number.isFinite(n)) return 1;
  return Math.min(CHAR_SCALE_MAX, Math.max(CHAR_SCALE_MIN, n));
}

export function clampOverride(v) {
  const n = Number(v);
  if (!Number.isFinite(n)) return 1;
  return Math.min(OVERRIDE_MAX, Math.max(OVERRIDE_MIN, n));
}

/** Pose label for a character scale (0.25 is "sitting", 2 is "S T I L T S"). */
export function poseLabel(scale) {
  // Round away float noise from sliders (0.25000000001 / 0.2499999999).
  const s = Math.round(clampCharScale(scale) * 1e6) / 1e6;
  for (const band of POSE_BANDS) if (s < band.max) return band.label;
  return POSE_BANDS[POSE_BANDS.length - 1].label;
}

/* ------------------------------------------------------------------ *
 * Units
 * ------------------------------------------------------------------ */

/** cm -> { ft, inch } with inches rounded to 0.5 and carried into feet. */
export function cmToFtIn(cm) {
  const total = Math.round((cm / CM_PER_INCH) * 2) / 2;
  let ft = Math.floor(total / 12);
  let inch = total - ft * 12;
  if (inch >= 12) {
    ft += 1;
    inch -= 12;
  }
  return { ft, inch };
}

export function ftInToCm(ft, inch) {
  return ((Number(ft) || 0) * 12 + (Number(inch) || 0)) * CM_PER_INCH;
}

export function formatHeight(cm, units = "imperial") {
  if (!Number.isFinite(cm)) return "—";
  if (units === "metric") return `${Math.round(cm)} cm`;
  const { ft, inch } = cmToFtIn(cm);
  return `${ft}′${Number.isInteger(inch) ? inch : inch.toFixed(1)}″`;
}

export function formatLength(cm, units = "imperial") {
  if (!Number.isFinite(cm)) return "—";
  if (units === "metric") return cm >= 1000 ? `${(cm / 100).toFixed(2)} m` : `${Math.round(cm)} cm`;
  return formatHeight(cm, units);
}

/* ------------------------------------------------------------------ *
 * Small linear algebra
 * ------------------------------------------------------------------ */

const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const norm = (a) => Math.hypot(a[0], a[1], a[2]);
const unit = (a) => {
  const n = norm(a);
  return n > 0 ? [a[0] / n, a[1] / n, a[2] / n] : [0, 0, 0];
};
const lineThrough = (p, q) => cross([p[0], p[1], 1], [q[0], q[1], 1]);

/** Solve a small dense system (Gaussian elimination, partial pivoting). */
function solveLinear(M, b) {
  const n = b.length;
  const a = M.map((row, i) => [...row, b[i]]);
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(a[r][c]) > Math.abs(a[p][c])) p = r;
    if (Math.abs(a[p][c]) < 1e-14) return null;
    [a[c], a[p]] = [a[p], a[c]];
    for (let r = 0; r < n; r++) {
      if (r === c) continue;
      const f = a[r][c] / a[c][c];
      if (!f) continue;
      for (let k = c; k <= n; k++) a[r][k] -= f * a[c][k];
    }
  }
  return a.map((row, i) => row[n] / row[i]);
}

/** Eigen-decomposition of a symmetric 3×3 matrix (cyclic Jacobi).
 *  Returns eigenvalues descending with matching unit eigenvectors. */
function eigenSym3(S) {
  const a = S.map((r) => [...r]);
  const v = [
    [1, 0, 0],
    [0, 1, 0],
    [0, 0, 1],
  ];
  for (let sweep = 0; sweep < 50; sweep++) {
    const off = Math.abs(a[0][1]) + Math.abs(a[0][2]) + Math.abs(a[1][2]);
    if (off < 1e-18) break;
    for (const [p, q] of [
      [0, 1],
      [0, 2],
      [1, 2],
    ]) {
      if (Math.abs(a[p][q]) < 1e-20) continue;
      const theta = (a[q][q] - a[p][p]) / (2 * a[p][q]);
      const t = Math.sign(theta || 1) / (Math.abs(theta) + Math.sqrt(theta * theta + 1));
      const c = 1 / Math.sqrt(t * t + 1);
      const s = t * c;
      for (let k = 0; k < 3; k++) {
        const akp = a[k][p];
        const akq = a[k][q];
        a[k][p] = c * akp - s * akq;
        a[k][q] = s * akp + c * akq;
      }
      for (let k = 0; k < 3; k++) {
        const apk = a[p][k];
        const aqk = a[q][k];
        a[p][k] = c * apk - s * aqk;
        a[q][k] = s * apk + c * aqk;
      }
      for (let k = 0; k < 3; k++) {
        const vkp = v[k][p];
        const vkq = v[k][q];
        v[k][p] = c * vkp - s * vkq;
        v[k][q] = s * vkp + c * vkq;
      }
    }
  }
  const pairs = [0, 1, 2].map((i) => ({ value: a[i][i], vector: [v[0][i], v[1][i], v[2][i]] }));
  pairs.sort((x, y) => y.value - x.value);
  return pairs;
}

/** Homography mapping 4 source points to 4 destination points (h33 = 1).
 *  Returned row-major as a flat array of 9, or null when degenerate. */
export function homography4(src, dst) {
  const M = [];
  const b = [];
  for (let i = 0; i < 4; i++) {
    const [X, Y] = src[i];
    const [x, y] = dst[i];
    M.push([X, Y, 1, 0, 0, 0, -x * X, -x * Y]);
    b.push(x);
    M.push([0, 0, 0, X, Y, 1, -y * X, -y * Y]);
    b.push(y);
  }
  const h = solveLinear(M, b);
  return h ? [...h, 1] : null;
}

/* ------------------------------------------------------------------ *
 * Ground rectangle with a known size -> synthetic height posts
 * ------------------------------------------------------------------ */

/**
 * Recover the camera from a ground rectangle of known size (corners in
 * normalised coordinates, principal point at the origin) and return 1 m
 * height posts at its centre and corners, or null when the camera cannot be
 * recovered (e.g. a perfectly face-on view gives no focal length).
 */
export function rectanglePosts(corners, widthM, lengthM) {
  const H = homography4(
    [
      [0, 0],
      [widthM, 0],
      [widthM, lengthM],
      [0, lengthM],
    ],
    corners
  );
  if (!H) return null;
  const h1 = [H[0], H[3], H[6]];
  const h2 = [H[1], H[4], H[7]];
  const h3 = [H[2], H[5], H[8]];
  // r1 ⟂ r2 and |r1| = |r2| with K = diag(f, f, 1) give two equations
  // a·u + b = 0 in u = 1/f². Least squares over both (each normalised).
  const eqs = [
    [h1[0] * h2[0] + h1[1] * h2[1], h1[2] * h2[2]],
    [h1[0] ** 2 + h1[1] ** 2 - h2[0] ** 2 - h2[1] ** 2, h1[2] ** 2 - h2[2] ** 2],
  ];
  let num = 0;
  let den = 0;
  for (const [a, b] of eqs) {
    const n = Math.hypot(a, b);
    if (n < 1e-12) continue;
    num += (a / n) * (b / n);
    den += (a / n) ** 2;
  }
  if (den < 1e-12) return null;
  const u = -num / den;
  if (!(u > 0)) return null;
  const f = 1 / Math.sqrt(u);
  if (!(f > 0.1 && f < 50)) return null;
  const m1 = [h1[0] / f, h1[1] / f, h1[2]];
  const m2 = [h2[0] / f, h2[1] / f, h2[2]];
  const m3 = [h3[0] / f, h3[1] / f, h3[2]];
  let lambda = 2 / (norm(m1) + norm(m2));
  // Ground points must be in front of the camera (positive depth).
  const centre = [widthM / 2, lengthM / 2];
  const depth = lambda * (m1[2] * centre[0] + m2[2] * centre[1] + m3[2]);
  if (depth < 0) lambda = -lambda;
  const r1 = m1.map((x) => x * lambda);
  const r2 = m2.map((x) => x * lambda);
  const t = m3.map((x) => x * lambda);
  const r3 = unit(cross(r1, r2));
  // Camera centre in world coordinates: C = -Rᵀ t; its Z is the height.
  const camZ = -dot(r3, t);
  if (Math.abs(camZ) < 1e-9) return null;
  const up = Math.sign(camZ);
  const project = (X, Y, Z) => {
    const pc = [
      r1[0] * X + r2[0] * Y + r3[0] * Z + t[0],
      r1[1] * X + r2[1] * Y + r3[1] * Z + t[1],
      r1[2] * X + r2[2] * Y + r3[2] * Z + t[2],
    ];
    if (pc[2] <= 1e-9) return null;
    return [(f * pc[0]) / pc[2], (f * pc[1]) / pc[2]];
  };
  const posts = [];
  const spots = [centre, [0, 0], [widthM, 0], [widthM, lengthM], [0, lengthM]];
  for (const [X, Y] of spots) {
    const foot = project(X, Y, 0);
    const head = project(X, Y, up * 1);
    if (!foot || !head) continue;
    const h = Math.hypot(head[0] - foot[0], head[1] - foot[1]);
    if (h > 0) posts.push({ x: foot[0], y: foot[1], ratio: h });
  }
  return posts.length ? { posts, focal: f, cameraHeightM: Math.abs(camZ) } : null;
}

/* ------------------------------------------------------------------ *
 * Solver
 * ------------------------------------------------------------------ */

/**
 * @typedef {{x:number,y:number}} Pt  frame pixels
 * Elements (frame pixels):
 *   { id, type: "side", bottom: [Pt, Pt], top: [Pt, Pt], heightCm }
 *   { id, type: "post", foot: Pt, head: Pt, heightCm, eyeTest?: bool }
 *   { id, type: "rect", corners: [Pt, Pt, Pt, Pt], widthCm?, lengthCm? }
 *
 * @returns {{
 *   status: "empty"|"insufficient"|"relative"|"absolute",
 *   needs: string,               // what is missing (insufficient) or a hint
 *   pxPerMeter: (x:number, y:number, relK?:number) => number,  // frame px per metre of height at foot (x, y); <= 0 above the horizon
 *   horizon: number[]|null,      // [a, b, c] in frame px, a·x + b·y + c = 0
 *   vanishing: Pt[],             // finite vanishing points (frame px)
 *   rollAssumed: boolean,        // a level camera had to be assumed
 *   fit: { posts: number, rms: number|null },
 *   references: Array<{ id, error: number }>,  // eye-test agreement (relative error)
 *   elementInfo: Record<string, { ok: boolean, note?: string }>,
 * }}
 */
export function solvePerspective(elements, frame) {
  const W = Math.max(1, frame?.w || 1);
  const Hh = Math.max(1, frame?.h || 1);
  const S = Math.max(W, Hh);
  const cx = W / 2;
  const cy = Hh / 2;
  const N = (p) => [(p.x - cx) / S, (p.y - cy) / S];

  const posts = []; // { x, y, ratio (normalised px per metre), weight, id, eyeTest }
  const hpoints = []; // { v: unit homogeneous [x, y, w], id }
  const groundPts = []; // normalised ground points (orientation of relative fits)
  const elementInfo = {};
  const vanishingFrame = [];

  const addHPoint = (v, id) => {
    const u = unit(v);
    if (norm(u) === 0) return;
    hpoints.push({ v: u, id });
    if (Math.abs(u[2]) > 1e-6) {
      const x = u[0] / u[2];
      const y = u[1] / u[2];
      // Keep drawable points only (not absurdly far away).
      if (Math.abs(x) < 50 && Math.abs(y) < 50) vanishingFrame.push({ x: x * S + cx, y: y * S + cy });
    }
  };

  for (const el of elements || []) {
    if (!el || !el.id) continue;
    if (el.type === "post") {
      if (!el.foot || !el.head) {
        elementInfo[el.id] = { ok: false, note: "incomplete" };
        continue;
      }
      const f = N(el.foot);
      const h = N(el.head);
      const len = Math.hypot(h[0] - f[0], h[1] - f[1]);
      const hm = (el.heightCm || 0) / 100;
      if (!(len > 1e-6) || !(hm > 0)) {
        elementInfo[el.id] = { ok: false, note: "zero height" };
        continue;
      }
      posts.push({ x: f[0], y: f[1], ratio: len / hm, weight: 1, id: el.id, eyeTest: !!el.eyeTest });
      groundPts.push(f);
      elementInfo[el.id] = { ok: true };
    } else if (el.type === "side") {
      const pts = [...(el.bottom || []), ...(el.top || [])];
      if (pts.length < 4 || pts.some((p) => !p)) {
        elementInfo[el.id] = { ok: false, note: "incomplete" };
        continue;
      }
      const [b0, b1] = el.bottom.map(N);
      const [t0, t1] = el.top.map(N);
      const hm = (el.heightCm || 0) / 100;
      if (Math.hypot(b1[0] - b0[0], b1[1] - b0[1]) < 1e-6 || Math.hypot(t1[0] - t0[0], t1[1] - t0[1]) < 1e-6 || !(hm > 0)) {
        elementInfo[el.id] = { ok: false, note: "points overlap" };
        continue;
      }
      const Lb = lineThrough(b0, b1);
      const Lt = lineThrough(t0, t1);
      addHPoint(cross(Lb, Lt), el.id);
      let added = 0;
      // Vertical gap between the lines at each marked point = known height.
      const gap = (foot, line, footOnLine) => {
        const vertical = [1, 0, -foot[0]];
        const q = cross(line, vertical);
        if (Math.abs(q[2]) < 1e-12) return;
        const qy = q[1] / q[2];
        const footY = footOnLine ? foot[1] : qy;
        const headY = footOnLine ? qy : foot[1];
        const h = footY - headY; // image y grows downwards
        if (h > 1e-6) {
          posts.push({ x: foot[0], y: footY, ratio: h / hm, weight: 0.5, id: el.id });
          groundPts.push([foot[0], footY]);
          added++;
        }
      };
      gap(b0, Lt, true);
      gap(b1, Lt, true);
      gap(t0, Lb, false);
      gap(t1, Lb, false);
      elementInfo[el.id] = added
        ? { ok: true }
        : { ok: false, note: "the top line must be above the bottom line" };
    } else if (el.type === "rect") {
      const c = el.corners || [];
      if (c.length < 4 || c.some((p) => !p)) {
        elementInfo[el.id] = { ok: false, note: "incomplete" };
        continue;
      }
      const n = c.map(N);
      const turns = n.map((a, i) => {
        const b = n[(i + 1) % 4];
        const c = n[(i + 2) % 4];
        return (b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]);
      });
      if (!(turns.every((v) => v > 1e-8) || turns.every((v) => v < -1e-8))) {
        elementInfo[el.id] = { ok: false, note: "Mark four distinct corners in order around the rectangle." };
        continue;
      }
      addHPoint(cross(lineThrough(n[0], n[1]), lineThrough(n[3], n[2])), el.id);
      addHPoint(cross(lineThrough(n[1], n[2]), lineThrough(n[0], n[3])), el.id);
      for (const p of n) groundPts.push(p);
      const wm = (el.widthCm || 0) / 100;
      const lm = (el.lengthCm || 0) / 100;
      if (wm > 0 && lm > 0) {
        const cam = rectanglePosts(n, wm, lm);
        if (cam) {
          for (const p of cam.posts) posts.push({ ...p, weight: 0.6, id: el.id });
          elementInfo[el.id] = { ok: true, note: `camera ≈ ${cam.cameraHeightM.toFixed(2)} m up` };
        } else {
          elementInfo[el.id] = { ok: true, note: "size ignored: camera could not be recovered from this view" };
        }
      } else {
        elementInfo[el.id] = { ok: true, note: "no size: relative scaling" };
      }
    }
  }

  const empty = !(elements || []).length;
  const base = {
    horizon: null,
    vanishing: vanishingFrame,
    rollAssumed: false,
    fit: { posts: posts.length, rms: null },
    references: [],
    elementInfo,
    pxPerMeter: () => 0,
  };
  if (empty) return { ...base, status: "empty", needs: "Add a guide to start." };

  // Normalised line X -> frame px line.
  const toFrameLine = (X) => [X[0], X[1], X[2] * S - X[0] * cx - X[1] * cy];
  const makePx = (X, k) => (x, y, relK) => {
    const xn = (x - cx) / S;
    const yn = (y - cy) / S;
    const scale = k == null ? relK : k;
    if (!(scale > 0)) return 0;
    return scale * (X[0] * xn + X[1] * yn + X[2]) * S;
  };

  if (posts.length) {
    // Weighted least squares on X = (A, B, C).
    const rows = [];
    for (const p of posts) rows.push({ a: [p.x, p.y, 1], b: p.ratio, w: p.weight });
    // Horizon rows (unit homogeneous points): their residual v·X has the same
    // magnitude as a post residual, so equal weights are balanced.
    for (const hp of hpoints) rows.push({ a: hp.v, b: 0, w: 1 });
    const solve = (extra) => {
      const all = extra ? [...rows, extra] : rows;
      const NtN = [
        [0, 0, 0],
        [0, 0, 0],
        [0, 0, 0],
      ];
      const Ntb = [0, 0, 0];
      for (const r of all) {
        const a = r.a;
        const w = r.w * r.w;
        for (let i = 0; i < 3; i++) {
          Ntb[i] += w * a[i] * r.b;
          for (let j = 0; j < 3; j++) NtN[i][j] += w * a[i] * a[j];
        }
      }
      const eig = eigenSym3(NtN);
      if (!(eig[0].value > 0) || eig[2].value / eig[0].value < 1e-9) return null;
      return solveLinear(NtN, Ntb);
    };
    let rollAssumed = false;
    let X = solve(null);
    if (!X) {
      // Not enough independent information: assume a level camera
      // (horizontal horizon, A = 0).
      rollAssumed = true;
      X = solve({ a: [1, 0, 0], b: 0, w: 1 });
    }
    if (!X) {
      return {
        ...base,
        status: "insufficient",
        needs:
          posts.length === 1 && !hpoints.length
            ? "One height reference is not enough: add a second one nearer or farther away, side lines or a ground rectangle."
            : "The references are all at the same distance: add one nearer or farther away.",
      };
    }
    // Residuals / reference agreement.
    let sq = 0;
    const references = [];
    for (const p of posts) {
      const pred = X[0] * p.x + X[1] * p.y + X[2];
      const err = (pred - p.ratio) / p.ratio;
      sq += err * err;
      if (p.eyeTest) references.push({ id: p.id, error: err });
    }
    const rms = Math.sqrt(sq / posts.length);
    const ab = Math.hypot(X[0], X[1]);
    const horizon = ab > 1e-9 ? toFrameLine(X) : null;
    const eyeTests = references.length;
    let needs = "";
    if (eyeTests === 1) needs = "Add a second eye-test reference somewhere nearer or farther away to check the first.";
    else if (!horizon) needs = "Height is calibrated, but the guides do not show a change with depth. Add a receding ground guide for perspective scaling.";
    else if (rollAssumed) needs = "The horizon was assumed horizontal. Add side lines or a ground rectangle if the camera is tilted sideways.";
    return {
      ...base,
      status: "absolute",
      needs,
      horizon,
      rollAssumed,
      fit: { posts: posts.length, rms },
      references,
      pxPerMeter: makePx(X, 1),
    };
  }

  // Relative: horizon from vanishing information only.
  if (!hpoints.length) {
    return { ...base, status: "insufficient", needs: "Check the guide points or add a guide at another depth." };
  }
  const NtN = [
    [0, 0, 0],
    [0, 0, 0],
    [0, 0, 0],
  ];
  for (const hp of hpoints) for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) NtN[i][j] += hp.v[i] * hp.v[j];
  const eig = eigenSym3(NtN);
  let X = null;
  let rollAssumed = false;
  if (eig[1].value / Math.max(eig[0].value, 1e-30) > 1e-6) {
    X = eig[2].vector; // two or more distinct horizon cues: line through them
  } else {
    // A single cue: a level camera passes a horizontal horizon through it.
    const v = eig[0].vector;
    if (Math.abs(v[2]) < 1e-6) {
      return { ...base, status: "insufficient", needs: "The guide's lines are parallel on screen: the horizon cannot be found. Add a height reference." };
    }
    rollAssumed = true;
    X = [0, 1, -v[1] / v[2]];
  }
  X = unit(X);
  if (Math.hypot(X[0], X[1]) < 1e-6) {
    return { ...base, status: "insufficient", needs: "No perspective found (the guide looks flat). Add height references instead." };
  }
  // Orient so the marked ground lies BELOW the horizon (positive values).
  const side = groundPts.reduce((s, p) => s + (X[0] * p[0] + X[1] * p[1] + X[2]), 0);
  if (side < 0) X = X.map((x) => -x);
  return {
    ...base,
    status: "relative",
    needs: "Relative sizes only: the first character you place sets the scale. Add an eye-test reference (a character of known height, sized by eye) for true heights.",
    horizon: toFrameLine(X),
    rollAssumed,
    pxPerMeter: makePx(X, null),
  };
}

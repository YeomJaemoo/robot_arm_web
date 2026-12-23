// Classic worker supports MediaPipe's WASM loader via importScripts.
let pose,
  hands,
  canvas,
  ctx,
  zoom = false;
// 작게 보이는 손은 손목 주변을 정사각형으로 잘라 좌우 한 칸씩 배치합니다.
function regions(body, w, h) {
  const ok = (p) =>
    p && p.visibility >= 0.6 && p.x >= 0 && p.y >= 0 && p.x <= 1 && p.y <= 1;
  const out = [];
  for (const i of [15, 16]) {
    const p = body?.[i];
    if (!ok(p)) continue;
    const fingers = [body[i + 2], body[i + 4], body[i + 6]].filter(ok);
    const tip = fingers.length
      ? fingers.reduce(
          (a, b) => ({
            x: a.x + b.x / fingers.length,
            y: a.y + b.y / fingers.length,
          }),
          { x: 0, y: 0 },
        )
      : p;
    const dx = (tip.x - p.x) * w,
      dy = (tip.y - p.y) * h;
    const size = Math.min(w, h);
    const side = Math.min(
      size,
      Math.max(0.38 * size, 3.6 * Math.hypot(dx, dy)),
    );
    const x = Math.min(w - side, Math.max(0, p.x * w + dx * 0.45 - side / 2));
    const y = Math.min(h - side, Math.max(0, p.y * h + dy * 0.45 - side / 2));
    out.push({ x, y, side });
  }
  return out;
}
function detect(frame, body, t) {
  const { width: w, height: h } = frame;
  const regionsNow = regions(body, w, h);
  const crop = zoom && regionsNow.length > 0;
  const width = crop ? regionsNow.length * 256 : w,
    height = crop ? 256 : h;
  if (!canvas || canvas.width !== width || canvas.height !== height) {
    canvas = new OffscreenCanvas(width, height);
    ctx = canvas.getContext("2d");
  }
  ctx.setTransform(-1, 0, 0, 1, width, 0);
  if (crop)
    regionsNow.forEach(({ x, y, side }, i) =>
      ctx.drawImage(
        frame,
        x,
        y,
        side,
        side,
        width - 256 * (i + 1),
        0,
        256,
        256,
      ),
    );
  else ctx.drawImage(frame, 0, 0);
  const result = hands.detectForVideo(canvas, t);
  const landmarks = [],
    handedness = [];
  result.landmarks.forEach((points, i) => {
    if (crop) {
      const tile = Math.floor(points[0].x * regionsNow.length);
      const box = regionsNow[tile];
      if (
        !box ||
        [0, 4, 8, 9].some(
          (j) =>
            Math.floor(points[j].x * regionsNow.length) !== tile ||
            points[j].y < 0 ||
            points[j].y > 1,
        )
      )
        return;
      points = points.map((p) => ({
        ...p,
        x: 1 - (box.x + (1 - (p.x * regionsNow.length - tile)) * box.side) / w,
        y: (box.y + p.y * box.side) / h,
      }));
    }
    landmarks.push(points);
    handedness.push((result.handedness ?? result.handednesses)?.[i] ?? []);
  });
  // 정상적으로 추적하는 동안에는 같은 확대율을 유지합니다.
  zoom =
    regionsNow.length > 0 &&
    (crop ? landmarks.length > 0 : landmarks.length < regionsNow.length);
  return { landmarks, handedness };
}
const root = new URL("../", self.location.href);
onmessage = async ({ data }) => {
  try {
    if (data.init) {
      const { FilesetResolver, PoseLandmarker, HandLandmarker } =
        await import("../vendor/vision.mjs");
      const files = await FilesetResolver.forVisionTasks(
        new URL("vendor/wasm", root).href,
      );
      const config = (name) => ({
        runningMode: "VIDEO",
        baseOptions: {
          modelAssetPath: new URL("models/" + name + ".task", root).href,
        },
        minTrackingConfidence: 0.7,
      });
      pose = await PoseLandmarker.createFromOptions(files, {
        ...config("pose"),
        numPoses: 1,
        minPoseDetectionConfidence: 0.7,
      });
      hands = await HandLandmarker.createFromOptions(files, {
        ...config("hand"),
        numHands: 2,
        minHandDetectionConfidence: 0.45,
        minHandPresenceConfidence: 0.45,
        minTrackingConfidence: 0.5,
      });
      postMessage({ ready: true });
      return;
    }
    const { frame, t } = data;
    const p = pose.detectForVideo(frame, t);
    const body = p.landmarks[0];
    postMessage({
      version: data.version,
      pose: body,
      hands: detect(frame, body, t),
      t,
    });
  } catch (e) {
    postMessage({ error: String(e) });
  } finally {
    data.frame?.close();
  }
};

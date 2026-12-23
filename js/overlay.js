import { clamp } from "./controller.js";
export function paint(canvas, o, mirror, ids, goal) {
  const { points, hands, w, h } = o,
    ctx = canvas.getContext("2d");
  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = w;
    canvas.height = h;
  }
  ctx.clearRect(0, 0, w, h);
  const pos = ([x, y]) => [mirror ? x : w - 1 - x, y];
  function line(a, b, color = "#7bffbe", size = 4) {
    if (!a || !b) return;
    ctx.strokeStyle = color;
    ctx.lineWidth = size;
    ctx.beginPath();
    ctx.moveTo(...pos(a));
    ctx.lineTo(...pos(b));
    ctx.stroke();
  }
  function dot(p, r, color, id) {
    if (!p) return;
    const [x, y] = pos(p);
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, 2 * Math.PI);
    ctx.fill();
    if (ids) {
      ctx.font = "bold 14px sans-serif";
      ctx.lineWidth = 3;
      ctx.strokeStyle = "#082238";
      ctx.strokeText(id, x + 5, y + 15);
      ctx.fillText(id, x + 5, y + 15);
    }
  }
  if (goal) {
    ctx.strokeStyle = "#ffcf58";
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(0.75 * w, 0.35 * h, 0.1 * h, 0, 2 * Math.PI);
    ctx.stroke();
  }
  points.forEach((p, i) => {
    if (i) line(points[i - 1], p);
    dot(p, 6, "#ffdc67", [24, 12, 14, 16, 9][i]);
  });
  const boxes = [];
  function tag(p, text, color) {
    if (!p) return;
    const [x, y] = pos(p);
    ctx.font =
      "bold " +
      clamp(Math.round(h / 30), 13, 22) +
      'px "Malgun Gothic",sans-serif';
    const len = ctx.measureText(text).width + 18,
      H = 34;
    let l, t;
    for (const [dx, dy] of [
      [-len / 2, -55],
      [-len / 2, 22],
      [17, -18],
      [-len - 17, -18],
      [-len / 2, -96],
      [-len / 2, 64],
    ]) {
      l = clamp(x + dx, 1, w - len - 1);
      t = clamp(y + dy, 2, h - H - 2);
      if (
        !boxes.some(
          ([a, b, c]) =>
            l < a + c + 4 && l + len > a - 4 && t < b + H + 4 && t + H > b - 4,
        )
      )
        break;
    }
    boxes.push([l, t, len]);
    line(
      p,
      mirror ? [l + len / 2, t + 17] : [w - 1 - l - len / 2, t + 17],
      color,
      1,
    );
    ctx.fillStyle = "#0d2439ea";
    ctx.beginPath();
    ctx.roundRect(l, t, len, H, 7);
    ctx.fill();
    ctx.fillStyle = color;
    ctx.fillText(text, l + 9, t + 23);
  }
  hands.forEach((hand, k) => {
    if (!hand) return;
    const p = hand.pts,
      color = k ? "#ffcf71" : "#8ee5ff";
    for (const chain of [
      [0, 1, 2, 3, 4],
      [0, 5, 6, 7, 8],
      [5, 9, 13, 17, 0],
      [9, 10, 11, 12],
      [13, 14, 15, 16],
      [17, 18, 19, 20],
    ]) {
      for (let i = 1; i < chain.length; i++)
        line(p[chain[i - 1]], p[chain[i]], color, 1);
    }
    line(p[4], p[8], color, 3);
    for (const i of ids ? p.keys() : [4, 8]) dot(p[i], 4, color, i);
    tag(
      [(p[4][0] + p[8][0]) / 2, Math.min(p[4][1], p[8][1])],
      (k ? "오른손 · 그리퍼 D8" : "왼손 · 회전 D4") +
        (hand.ratio == null ? " · 손끝 확인" : " · " + hand.ratio.toFixed(2)),
      color,
    );
  });
  ["어깨 D5", "팔꿈치 D6", "손목 D7"].forEach((t, i) =>
    tag(points[i + 1], t, "#91f4cc"),
  );
}

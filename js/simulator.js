const svg = document.querySelector("#sim");
const colors = {4:"#116fa7",5:"#315deb",6:"#7543ce",7:"#00816e",8:"#b65108"};
const link = (id, len) =>
  `<g id="${id}" stroke="#193460" stroke-width="3">
    <rect y="-23" width="${len}" height="52" rx="22" fill="#92acd9"/>
    <rect y="-25" width="${len}" height="46" rx="20" fill="url(#shell)"/>
    <rect x="30" y="-12" width="${len-60}" height="20" rx="10" fill="#274aa5"/>
    <path d="M46 -3h28" stroke="#86c9ff" stroke-width="5" stroke-linecap="round"/>
    <path d="M89 -7l-5 10m14-10-5 10" stroke="#fff" stroke-width="3"/>
  </g>`;
const joint = (i,r) =>
  `<g id="j${i}">
    <circle cy="3" r="${r}" fill="#193460" stroke="#193460" stroke-width="3"/>
    <circle r="${r}" fill="url(#shell)" stroke="#193460" stroke-width="3"/>
    <circle r="${r-7}" fill="${colors[i]}" stroke="#193460" stroke-width="2"/>
    <circle r="${r-14}" fill="#fff" stroke="#193460" stroke-width="2"/>
    <path d="M-7 0l3-6h8l3 6-3 6h-8Z" fill="#486087"/>
  </g>`;
const tag = (i,t) =>
  `<g class="tag" id="t${i}">
    <path id="line${i}" fill="none" stroke="${colors[i]}" stroke-width="1.8" stroke-dasharray="4 3"/>
    <rect x="-53" y="-16" width="106" height="35" rx="10" fill="#183875" opacity=".12"/>
    <rect x="-53" y="-17" width="106" height="34" rx="10" fill="white" stroke="${colors[i]}" stroke-width="1.5"/>
    <rect x="-49" y="-13" width="36" height="26" rx="7" fill="${colors[i]}"/>
    <g text-anchor="middle" y="5" font-size="15" font-weight="700">
      <text x="-31" y="5" fill="white">D${i}</text><text x="19" y="5" fill="#172846">${t}</text>
    </g>
  </g>`;
svg.innerHTML = `<svg viewBox="0 0 720 455" role="img" aria-label="다섯 서보의 목표 각도를 반영한 가상 로봇팔"><defs>
<linearGradient id="shell" x2="0" y2="1"><stop stop-color="white"/><stop offset=".55" stop-color="#eff6ff"/><stop offset="1" stop-color="#b6cbf2"/></linearGradient>
<linearGradient id="hub" x2="1" y2=".7"><stop stop-color="#446bef"/><stop offset="1" stop-color="#143487"/></linearGradient></defs>
<ellipse cx="280" cy="395" rx="138" ry="15" fill="#bed0ee"/>
<g stroke="#193460" stroke-width="3" stroke-linejoin="round">
  <path d="M185 390H375L367 366H193Z" fill="url(#shell)"/>
  <rect x="180" y="387" width="200" height="10" rx="5" fill="#243f79"/>
  <rect x="205" y="350" width="150" height="19" rx="7" fill="url(#hub)"/>
  <rect id="baseMarker" x="271" y="353" width="18" height="13" rx="4" fill="#ffbe33" stroke-width="2"/>
  <path d="M225 352L242 300H318L335 352Z" fill="url(#shell)"/>
  <path d="M208 378h23m97 0h23" stroke-linecap="round"/>
  <rect x="260" y="374" width="40" height="8" rx="4" fill="#ffbc31" stroke-width="2"/>
</g>
<path d="M157 355 Q160 395 280 404T402 355" fill="none" stroke="#116fa7" stroke-dasharray="5 6" stroke-width="2"/>
<g id="dial" transform="translate(570 337)">
  <ellipse rx="55" ry="29" stroke="#193460" fill="#ffffff" stroke-width="3"/>
  <ellipse rx="42" ry="20" fill="none" stroke="#6d98c9" stroke-dasharray="3 5" stroke-width="2"/>
  <g transform="scale(1 .53)"><path id="needle" d="M-7 8 L0 -51 L7 8Z" fill="#116fa7"/></g>
  <circle r="6" fill="#ffbc31" stroke="#193460" stroke-width="2"/>
</g>
<g id="armProjection">
${link("upper", 146)}${link("fore", 149)}
<g id="tool" stroke="#193460" stroke-width="3"><rect width="55" height="26" y="-13" rx="7" fill="url(#hub)"/><rect x="40" y="-32" width="19" height="64" rx="6" fill="url(#shell)"/>
${[-1, 1].map((s, i) => `<g transform="scale(1 ${s})"><g id="jaw${i}"><path d="M49 14L72 31H110" stroke="#193460" fill="none" stroke-width="19" stroke-linejoin="round"/><path d="M49 14L72 31H110" stroke="#ffb933" fill="none" stroke-width="12" stroke-linejoin="round"/><rect x="91" y="20" width="23" height="17" rx="4" fill="#38548c" stroke="#193460"/></g></g>`).join("")}</g>
${joint(5, 39)}${joint(6, 33)}${joint(7, 26)}
</g>
${["회전", "어깨", "팔꿈치", "손목", "그리퍼"].map((t, i) => tag(i + 4, t)).join("")}
</svg>`;
const move = (id, x, y, a = 0) =>
  document
    .getElementById(id)
    .setAttribute("transform", `translate(${x} ${y}) rotate(${a})`);
function end([x, y], a, len) {
  return [
    x + len * Math.cos((a * Math.PI) / 180),
    y + len * Math.sin((a * Math.PI) / 180),
  ];
}
export function simulate([s, e, w, r, g]) {
  const a = -124 + (s - 90) * 0.88,
    b = -34 + (e - 90) * 0.98 + (a + 104) * 0.45,
    c = b + (w - 105) * 1.45;
  const base = [280, 309],
    el = end(base, a, 146),
    wr = end(el, b, 149),
    tip = end(wr, c, 97);
  // 자동 축소로 관절이 화면을 벗어나지 않도록 합니다.
  const minY = Math.min(el[1], wr[1], tip[1]),
    maxY = Math.max(tip[1], wr[1]);
  const factor = Math.min(
    1,
    218 / (309 - minY),
    maxY > 309 ? 62 / (maxY - 309) : 1,
  );
  for (const id of ["upper", "fore", "tool", "j5", "j6", "j7"]) {
    const [pt, angle] = {
      upper: [base, a],
      fore: [el, b],
      tool: [wr, c],
      j5: [base, 0],
      j6: [el, 0],
      j7: [wr, 0],
    }[id];
    document
      .getElementById(id)
      .setAttribute(
        "transform",
        `translate(280 309) scale(${factor}) translate(${pt[0] - 280} ${pt[1] - 309}) rotate(${angle})`,
      );
  }
  // Project the side view onto a slightly elevated viewing plane as the base turns.
  const yaw = (r - 120) * Math.PI / 180;
  const horizontal = Math.cos(yaw), depth = 0.45 * Math.sin(yaw);
  document.getElementById("armProjection").setAttribute("transform",
    `translate(280 309) matrix(${horizontal} ${depth} 0 1 0 0) translate(-280 -309)`);
  move("baseMarker", 104 * Math.sin(yaw), 0);
  // Keep labels outside the moving links and point each one to its servo.
  function label(i, p, dx, dy) {
    const x = 280 + (p[0]-280)*factor*horizontal;
    const y = 309 + (p[1]-309 + depth*(p[0]-280))*factor;
    const tx = Math.min(659, Math.max(61, x+dx));
    const ty = Math.max(49, y+dy);
    move("t"+i, tx, ty);
    const gap = (i === 8 ? 12 : 46)*factor / Math.hypot(x-tx, y-ty);
    document.getElementById("line"+i).setAttribute("d",
      `M0 0 L${(x-tx)*(1-gap)} ${(y-ty)*(1-gap)}`);
  }
  const closure = (g - 5) / 170;
  move("jaw0", 0, -19 * closure);
  move("jaw1", 0, -19 * closure);
  move("needle", 0, 0, (r - 120) * 2.5);
  const low = tip[1] + depth*(tip[0]-280) > 255;
  move("dial", low ? 640 : 570, low ? 365 : 337);
  move("t4", low ? 640 : 570, low ? 418 : 390);
  label(5, base, -129, 0);
  label(6, el, -113, -20);
  label(7, wr, b > 0 ? 42 : -78, -68);
  label(8, tip, 110, low ? -61 : 0);
}

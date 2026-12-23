const $ = (id) => document.getElementById(id);
export const read = (key, init) => {
  try {
    return JSON.parse(localStorage.getItem("arm3-" + key)) ?? init;
  } catch {
    return init;
  }
};
export function save(key, x) {
  try {
    localStorage.setItem("arm3-" + key, JSON.stringify(x));
  } catch {
    $("message").textContent =
      "브라우저 저장 공간을 확인하세요. 현재 세션에서만 유지됩니다.";
  }
}
export function download(name, text) {
  const u = URL.createObjectURL(
      new Blob([text], { type: "text/plain;charset=utf-8" }),
    ),
    a = document.createElement("a");
  a.href = u;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(u), 1000);
}
const lessons = [
  [
    "다섯 서보 찾기",
    "오른팔은 D5, D6, D7을 움직입니다. 왼손은 받침대를 돌리고 오른손은 집게를 닫아요.",
    "pins = [5, 6, 7, 4, 8]",
    "제시한 핀의 역할을 모두 맞혀 보세요.",
  ],
  [
    "AI와 규칙 구별하기",
    "학습된 모델이 관절 위치를 예측하면 우리가 작성한 규칙으로 서보 각도를 계산합니다.",
    "pose.detectForVideo(frame, t)",
    "딥러닝 모델이 직접 예측하는 것은?",
  ],
  [
    "거울 속 좌표",
    "화면의 왼쪽 위가 원점입니다. 원본 x가 0.2라면 거울에서는 0.8입니다.",
    "x = (1 - x) * (width - 1)",
    "오른손 손목을 노란 원 안에 1초 동안 두세요.",
  ],
  [
    "그리퍼로 집기",
    "엄지와 검지 사이를 손바닥 길이와 폭 중 큰 값으로 나눕니다. 비율이 0.22 미만이면 닫고 0.28을 넘으면 엽니다.",
    "ratio = distance(4,8) / max(distance(0,9), distance(5,17))",
    "오른손을 편 뒤 닫았다 펴기를 3회 반복하세요.",
  ],
  [
    "팔꿈치 직각 만들기",
    "팔꿈치 굽힘을 0~135°에서 90~120°로 바꿉니다. 기본 설정으로 계산해 보세요.",
    "90 + 90 / 135 * 30",
    "팔꿈치 90°의 최종 목표각을 고른 뒤 80~100°를 2초간 유지하세요.",
  ],
  [
    "종합 도전",
    "위팔을 옆으로 들어 올리고 팔꿈치를 굽힌 다음 오른손을 집어 보세요.",
    "D5 → D6 → D8",
    "세 동작을 순서대로 각각 1초씩 유지하세요.",
  ],
];
let index = 0,
  done = read("progress", {}),
  step = 0,
  elapsed = 0,
  last = 0,
  armed = false;
export const goal = () => index === 2 && !done[2];
export function resetClock() {
  elapsed = last = 0;
  armed = false;
  if (index === 3 && step % 2) step--;
}
function note(t) {
  if ($("feedback").textContent !== t) $("feedback").textContent = t;
}
function finish() {
  done[index] = true;
  save("progress", done);
  choose(index);
}
function choice(words, answer) {
  const question = document.createElement("div");
  $("mission").append(question);
  words.forEach((s, i) => {
    const b = document.createElement("button");
    b.textContent = s;
    question.append(b);
    b.onclick = () => {
      if (i !== answer) {
        note("한 번 더 생각해 보세요. 위 설명에 힌트가 있어요.");
        return;
      }
      if (index === 0 && ++step < 5) {
        question.remove();
        quizPin();
        return;
      }
      if (index === 4) {
        question.remove();
        step = 1;
        note("정답! 이제 팔꿈치를 굽혀 보세요.");
        return;
      }
      finish();
    };
  });
}
function quizPin() {
  note("D" + [6, 8, 4, 7, 5][step] + "에 연결된 것은?");
  choice(["어깨", "팔꿈치", "손목", "회전", "그리퍼"], [1, 4, 3, 2, 0][step]);
}
export function choose(i) {
  index = i;
  step = 0;
  resetClock();
  $("steps").replaceChildren();
  lessons.forEach((l, k) => {
    let b = document.createElement("button");
    b.textContent = k + 1;
    b.title = l[0];
    b.className = (done[k] ? "done " : "") + (k === i ? "active" : "");
    b.onclick = () => choose(k);
    $("steps").append(b);
  });
  $("score").textContent =
    lessons.filter((_, k) => done[k]).length + " / 6 완료";
  const [title, text, code, task] = lessons[i];
  $("mission").innerHTML =
    `<h3>${title}</h3><p>${text}</p><code>${code}</code><h3>${task}</h3>`;
  $("next").textContent = i === 5 ? "처음으로" : "다음 미션 →";
  note("카메라를 켜고 따라 하기를 시작하세요. 가상 모드에서도 가능합니다.");
  if (done[i]) {
    note("✓ 성공! 다음 단계에 도전해 보세요.");
    return;
  }
  if (i === 0) quizPin();
  if (i === 1) {
    note("알맞은 답을 고르세요.");
    choice(["집게 열기 명령", "어깨와 손목의 위치", "시리얼 속도"], 1);
  }
  if (i === 4) {
    note("먼저 목표각을 계산하세요.");
    choice(["90°", "105°", "110°"], 2);
  }
}
$("next").onclick = () => choose((index + 1) % 6);
$("clear").onclick = () => {
  if (confirm("이 브라우저의 학습 기록을 지울까요?")) {
    done = {};
    save("progress", done);
    choose(0);
  }
};
$("csv").onclick = () =>
  download(
    "robot-lab.csv",
    "\uFEFF미션,완료 여부\n" +
      lessons
        .map(([title], i) => title + "," + (done[i] ? "완료" : "미완료"))
        .join("\n"),
  );
choose(0);
export function check(o, c, t) {
  if (done[index] || index < 2 || (index === 4 && !step)) return;
  const [s, e, , , g] = o.raw;
  if (last && t - last > 500) resetClock();
  const dt = last ? t - last : 0;
  last = t;
  if (index === 3) {
    if (g == null) {
      if (step % 2) step--;
      armed = false;
      note("오른손을 잘 보이게 펴세요.");
      return;
    }
    if (c.f[4] > 0.28) {
      if (armed && step % 2) step++;
      armed = true;
    } else if (armed && c.f[4] < 0.22 && step % 2 === 0) step++;
    if (step === 6) finish();
    else
      note(
        Math.floor(step / 2) +
          " / 3회 · " +
          (step % 2 || !armed ? "손을 펴세요" : "손가락을 붙이세요"),
      );
    return;
  }
  const p = o.points[3];
  const test =
    index === 2
      ? p && Math.hypot(p[0] - 0.75 * o.w, p[1] - 0.35 * o.h) < 0.1 * o.h
      : index === 4
        ? e != null && Math.abs(e - 90) <= 10
        : [
            s != null && s >= 65,
            e != null && e >= 75,
            g != null && c.f[4] < 0.22,
          ][step];
  const duration = index === 4 ? 2000 : 1000;
  elapsed = test ? elapsed + dt : 0;
  const prompt =
    index === 2
      ? "손목을 원 안으로"
      : index === 4
        ? "팔꿈치 " + (e == null ? "인식 대기" : Math.round(e) + "°")
        : ["어깨 65° 이상", "팔꿈치 75° 이상", "오른손 집기"][step];
  note(
    prompt +
      " · " +
      (elapsed / 1000).toFixed(1) +
      " / " +
      duration / 1000 +
      "초",
  );
  if (elapsed >= duration) {
    elapsed = 0;
    if (index !== 5 || ++step === 3) finish();
  }
}
let pdfBusy = false;
export async function book() {
  if ($("article").innerHTML) return;
  const { marked } = await import("../vendor/marked.js");
  const md = await (await fetch("lessons/robot_arm_lesson.md")).text();
  const parts = md.split("## 06 |");
  $("article").innerHTML = marked.parse(
    parts[0].replace(
      "](robot_arm_screen.png)",
      "](lessons/robot_arm_screen.png)",
    ) +
      "## 06 | 웹 실습\n\n단계별 학습에서 여섯 가지 미션을 풀어 보세요. 실물은 USB 연결 후 따라 하기를 눌러야 동작합니다.\n\n### Python과 브라우저 비교\n\n| 작업 | Python | JavaScript |\n|---|---|---|\n| 영상 입력 | camera.read() | getUserMedia() |\n| 좌우 반전 | cv.flip(image, 1) | ctx.scale(-1, 1) |\n| 관절 추론 | pose.process(rgb) | pose.detectForVideo(frame, t) |\n| 데이터 전송 | ser.write(data) | writer.write(data) |\n\n종이 교재의 터미널 명령은 Python 버전용입니다. 웹에서는 버튼을 사용하세요.\n\n" +
      parts[1].slice(
        parts[1].indexOf("### 두 명"),
        parts[1].indexOf("### 실물"),
      ) +
      parts[1].slice(parts[1].indexOf("> 마무리")),
  );
}
$("htmlView").onclick = () => {
  $("article").hidden = false;
  $("pages").hidden = true;
};
$("pdfView").onclick = async () => {
  const box = $("pages");
  box.hidden = false;
  $("article").hidden = true;
  if (pdfBusy) return;
  pdfBusy = true;
  box.textContent = "교재를 여는 중…";
  try {
    const pdf = await import("../vendor/pdf.min.mjs");
    pdf.GlobalWorkerOptions.workerSrc = new URL(
      "../vendor/pdf.worker.min.mjs",
      import.meta.url,
    ).href;
    const doc = await pdf.getDocument({
      url: "lessons/robot_arm_lesson.pdf",
      isEvalSupported: false,
    }).promise;
    box.replaceChildren();
    for (let i = 1; i <= doc.numPages; i++) {
      const page = await doc.getPage(i),
        viewport = page.getViewport({ scale: 1.65 }),
        canvas = document.createElement("canvas");
      canvas.width = viewport.width;
      canvas.height = viewport.height;
      box.append(canvas);
      await page.render({
        canvas,
        canvasContext: canvas.getContext("2d"),
        viewport,
      }).promise;
    }
  } catch {
    box.textContent = "PDF 저장 버튼으로 교재를 열어 주세요.";
    pdfBusy = false;
  }
};

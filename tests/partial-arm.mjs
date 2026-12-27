import assert from "node:assert/strict";
import { Control, observe } from "../js/controller.js";

const pose = (coords, hands = { landmarks: [] }) => {
  const points = [];
  for (const [i, x, y, visibility = 1] of coords)
    points[i] = { x, y, visibility };
  return observe(points, hands, 640, 480);
};
const idle = "-,-,-,-,-";
const shoulder = [12, .5, .5], elbow = [14, .3, .5], wrist = [16, .3, .25];
const upper = pose([shoulder, elbow, wrist]);
assert.deepEqual(upper.raw.slice(0, 2), [90, 90]);
assert.equal(pose([shoulder, elbow]).raw[0], 90);
assert.equal(pose([shoulder, elbow, [24, .5, .8]]).raw[0], 90);
assert.equal(pose([[12, .5, .5, .2], elbow]).raw[0], null);

for (const [axis, id] of [12, 14, 16].entries()) {
  const c = new Control();
  c.sync([105, 105, 105, 120, 5]);
  const frame = y => c.follow(pose([[id, .5, y]]));
  for (const y of [.5, .5, .51]) assert.equal(frame(y).line, idle);
  for (const y of [.44, .37, .31, .25]) {
    const { line, heightMode } = frame(y);
    assert.ok(heightMode);
    assert.ok(line.split(",").every((v, i) => i === axis || v === "-"));
  }
  assert.ok(c.v[axis] > 105);
  const lost = c.follow(pose([]));
  assert.equal(lost.visible, false);
  assert.equal(lost.line, idle);
  for (const y of [.8, .8, .8]) assert.equal(frame(y).line, idle);
  assert.equal(frame(.1).line, idle);
  assert.equal(c.follow(upper).heightMode, false);
}

const hand = {
  handedness: [[{ categoryName: "Right", score: .99 }]],
  landmarks: [Array.from({length: 21}, (_, i) => ({
    x: .7 + (i === 8 ? .005 : 0), y: i === 0 ? .25 : .15,
  }))],
};
const c = new Control();
const wristOnly = pose([elbow, wrist], hand);
assert.equal(wristOnly.raw[2], 0);
assert.match(c.follow(wristOnly).line, /^-,-,\d+,-,175$/);
const handOnly = pose([], hand);
assert.equal(c.follow(handOnly).visible, false);
assert.equal(c.follow(handOnly).visible, false);
assert.equal(c.follow(handOnly).visible, true);
hand.handedness[0][0].score = .7;
assert.equal(c.follow(pose([], hand)).line, idle);
console.log("Partial arm tracking passed");

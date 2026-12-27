import { expect, test } from "vite-plus/test";
import { CONSTELLATIONS, type Night, parseVideo, type VideoRequest } from "../../src/lib/video";
import { observe, STARS, type Vec3 } from "../../src/sky/observe";
import { skyAt, type Timeline, timeline } from "../../src/sky/timeline";

const NOW = new Date("2026-12-28T12:00:00Z");

const surabaya: Night = { moment: "lahir_kamu", date: "2002-03-09", time: "20:00", city: "Surabaya", glow: "auto" };
const medan: Night = { moment: "lahir_aku", date: "2003-07-21", time: "02:30", city: "Medan", glow: "auto" };
const jogja: Night = { moment: "jadian", date: "2025-02-14", time: "20:00", city: "Yogyakarta", glow: "auto" };
const jayapura: Night = { moment: "ketemu_lagi", date: "2027-06-12", time: "19:00", city: "Jayapura", glow: "auto" };
const request = (...nights: Night[]): VideoRequest => ({ template: "pasangan", names: "A & B", message: "x", nights });
const made = (video: VideoRequest) => timeline(video, NOW) as Timeline;

/** The largest distance between where a star is drawn and where astronomy puts it. */
function drift(line: Timeline, t: number, night: Pick<Night, "date" | "time" | "city">) {
  const drawn = skyAt(line, t).horizontal;
  const truth = observe(night)!.horizontal;
  return Math.max(...STARS.map(({ at }) => Math.hypot(...drawn(at).map((value, i) => value - truth(at)[i]!))));
}

test("one past night is the 14-second video", () => {
  const line = made(request(jogja));
  expect(line.opening).toBe(1.3);
  expect(line.duration).toBe(14);
  expect(line.stops.map(({ moment, start, end }) => [moment, start, end])).toEqual([["jadian", 9.3, 14]]);
});

test.each([
  [1, [jogja, jayapura], 14.8],
  [2, [surabaya, jogja], 19],
  [3, [surabaya, medan, jogja], 23.2],
  [3, [surabaya, medan, jogja, jayapura], 23.2],
])("%i past nights: %s", (_, nights, duration) => {
  const line = made(request(...nights));
  expect(line.duration).toBeCloseTo(duration, 9);
  // Each stop begins after the one before it has ended.
  line.stops.forEach((stop, i) => expect(stop.start).toBeGreaterThan(i ? line.stops[i - 1]!.end : line.opening));
});

test.each([
  ["ending tonight", [surabaya, medan, jogja], { date: "2026-12-28", time: "20:00", city: "Yogyakarta" } as const],
  ["ending on a night to come", [surabaya, medan, jogja, jayapura], jayapura],
])("every star is where astronomy says at every stop, %s", (_, nights, finale) => {
  const line = made(request(...nights));
  const expected = [...nights.slice(0, 3), finale];
  expect(line.stops).toHaveLength(expected.length);
  line.stops.forEach((stop, i) => {
    expect(drift(line, stop.start, expected[i]!)).toBeLessThan(1e-9);
    expect(drift(line, stop.end, expected[i]!)).toBeLessThan(1e-9);
  });
});

test("the sky never jumps, and turns forward after the rewind", () => {
  const line = made(request(surabaya, medan, jogja, jayapura));
  const pole: Vec3 = [0, 0, 1];
  const sirius = STARS.reduce((best, star) => (star.mag < best.mag ? star : best));
  const step = 1 / 3000;
  let widest = 0;
  for (let t = step; t <= line.duration; t += step) {
    const before = skyAt(line, t - step);
    const after = skyAt(line, t);
    for (const v of [sirius.at, pole]) {
      const move = Math.hypot(...after.horizontal(v).map((value, i) => value - before.horizontal(v)[i]!));
      widest = Math.max(widest, move);
    }
    // Time runs backward on the first leg and forward on every other one.
    const turned = after.remaining - before.remaining;
    if (after.moving && before.moving && after.index === before.index && Math.abs(turned) > 1e-9)
      expect(Math.sign(turned)).toBe(after.index === 0 ? -1 : 1);
  }
  // A thousand samples per frame at 30 fps would move far less than this unless something jumped.
  expect(widest).toBeLessThan(0.02);
});

test("auto lights a different constellation at each stop while another is up", () => {
  // The same night and place three times over, so the same ones are up at every stop.
  const same = (moment: Night["moment"]) => ({ ...jogja, moment });
  const line = made(request(same("jadian"), same("rasa"), same("nikah")));
  const picks = line.stops.map((stop) => stop.pick);
  expect(new Set(picks).size).toBe(picks.length);
  for (const pick of picks) expect(Object.keys(CONSTELLATIONS)).toContain(pick);
});

test("auto leaves alone a constellation the buyer chose for another stop", () => {
  const alone = made(request(jogja)).stops[0]!.pick!;
  const line = made(request({ ...jogja, moment: "rasa", date: "2025-02-13" }, { ...jogja, glow: alone }));
  expect(line.stops[1]!.pick).toBe(alone);
  expect(line.stops[0]!.pick).not.toBe(alone);
});

test("a stored order whose reunion has passed still ends on it", () => {
  const stored = parseVideo(request(jogja, { ...jayapura, date: "2026-01-02" }))!;
  expect(made(stored).stops.map((stop) => stop.moment)).toEqual(["jadian", "ketemu_lagi"]);
});

test("has no running order while a date is missing", () => {
  expect(timeline(request({ ...jogja, date: "" }), NOW)).toBeNull();
});

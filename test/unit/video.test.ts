import { expect, test } from "vite-plus/test";
import { parseVideo } from "../../src/lib/video";

const good = {
  names: "Rani & Dimas",
  message: "jauh dikit gak papa",
  occasion: "Jadian",
  date: "2025-02-14",
  time: "20:00",
  city: "Yogyakarta",
  glow: "auto",
};

test("keeps a good request and tidies its text", () => {
  expect(parseVideo({ ...good, names: "  Rani  &\nDimas ", extra: 1 })).toEqual(good);
});

test.each([
  ["no names", { names: " " }],
  ["names too long", { names: "a".repeat(33) }],
  ["a day that does not exist", { date: "2025-02-30" }],
  ["the future", { date: "2999-01-01" }],
  ["before 1920", { date: "1919-12-31" }],
  ["a time that does not exist", { time: "24:00" }],
  ["an unknown city", { city: "Atlantis" }],
  ["a built-in object key as a city", { city: "constructor" }],
  ["an unknown constellation", { glow: "Zzz" }],
])("refuses %s", (_, wrong) => {
  expect(parseVideo({ ...good, ...wrong })).toBeNull();
});

test("refuses things that are not an object", () => {
  expect([null, 1, "x", []].map(parseVideo)).toEqual([null, null, null, null]);
});

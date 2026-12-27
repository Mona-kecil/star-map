import { afterEach, beforeEach, expect, test, vi } from "vite-plus/test";
import { parseVideo } from "../../src/lib/video";

const NOW = "2026-12-28T12:00:00Z";
beforeEach(() => void vi.useFakeTimers({ now: new Date(NOW) }));
afterEach(() => void vi.useRealTimers());

const night = { moment: "jadian", date: "2025-02-14", time: "20:00", city: "Yogyakarta", glow: "auto" };
const good = {
  template: "pasangan",
  frame: "pink",
  names: "Rani & Dimas",
  message: "jauh dikit gak papa",
  nights: [night],
};
const born = { ...night, moment: "lahir_kamu", date: "2002-03-09" };
const me = { ...night, moment: "lahir_aku", date: "2003-07-21" };
const reunion = { ...night, moment: "ketemu_lagi", date: "2027-06-12" };

const withNights = (...nights: object[]) => ({ ...good, nights });
const moments = (input: unknown) => parseVideo(input)?.nights.map((one) => one.moment);

test("keeps a good request and tidies its text", () => {
  expect(parseVideo({ ...good, names: "  Rani  &\nDimas ", extra: 1, nights: [{ ...night, extra: 2 }] })).toEqual(good);
});

test.each([
  ["no names", { names: " " }],
  ["names too long", { names: "a".repeat(33) }],
  ["an unknown template", { template: "bapak" }],
  ["an unknown frame", { frame: "emas" }],
  ["a built-in object key as a frame", { frame: "constructor" }],
  ["a built-in object key as a template", { template: "constructor" }],
  ["nights that are not a list", { nights: night }],
  ["no nights", { nights: [] }],
  ["a night that is not an object", { nights: [null] }],
])("refuses %s", (_, wrong) => {
  expect(parseVideo({ ...good, ...wrong })).toBeNull();
});

test.each([
  ["a day that does not exist", { date: "2025-02-30" }],
  ["the future", { date: "2999-01-01" }],
  ["before 1920", { date: "1919-12-31" }],
  ["a time that does not exist", { time: "24:00" }],
  ["an unknown city", { city: "Atlantis" }],
  ["a built-in object key as a city", { city: "constructor" }],
  ["an unknown constellation", { glow: "Zzz" }],
  ["an unknown moment", { moment: "putus" }],
  ["a moment of the other template", { moment: "lahir_ibu" }],
])("refuses a night with %s", (_, wrong) => {
  expect(parseVideo(withNights({ ...night, ...wrong }))).toBeNull();
});

test("a date is in the past while it is today anywhere on Earth", () => {
  // At 12:00 UTC it is already 29 December in UTC+14.
  expect(parseVideo(withNights({ ...night, date: "2026-12-29" }))).not.toBeNull();
  expect(parseVideo(withNights({ ...night, date: "2026-12-30" }))).toBeNull();
});

test("takes one to three past nights, and one reunion on top", () => {
  const third = { ...night };
  const fourth = { ...night, moment: "favorit", date: "2026-02-14" };
  expect(parseVideo(withNights(born, me, third))?.nights).toHaveLength(3);
  expect(parseVideo(withNights(born, me, third, reunion))?.nights).toHaveLength(4);
  expect(parseVideo(withNights(born, me, third, fourth))).toBeNull();
});

test("refuses the same moment twice", () => {
  expect(parseVideo(withNights(night, { ...night, date: "2024-01-01" }))).toBeNull();
});

test("the reunion is never the only night", () => {
  expect(parseVideo(withNights(reunion), { fresh: true })).toBeNull();
});

test("a new order's reunion is later than now and at most two years ahead", () => {
  const fresh = (date: string, time = "20:00") =>
    parseVideo(withNights(night, { ...reunion, date, time }), { fresh: true }) !== null;
  // Now is 19:00 WIB on 28 December 2026.
  expect(fresh("2026-12-28", "19:01")).toBe(true);
  expect(fresh("2026-12-28", "19:00")).toBe(false);
  expect(fresh("2026-12-27")).toBe(false);
  expect(fresh("2028-12-28", "19:00")).toBe(true);
  expect(fresh("2028-12-28", "19:01")).toBe(false);
});

test("a stored order still opens after the reunion has passed", () => {
  const order = withNights(night, reunion);
  expect(parseVideo(order, { fresh: true })).toEqual(order);
  vi.setSystemTime(new Date("2029-08-01T00:00:00Z"));
  expect(parseVideo(order)).toEqual(order);
  expect(parseVideo(order, { fresh: true })).toBeNull();
});

test("sorts the nights oldest first", () => {
  expect(moments(withNights(reunion, night, me, born))).toEqual(["lahir_kamu", "lahir_aku", "jadian", "ketemu_lagi"]);
});

test("sorts by the real moment, not by the clock on the wall", () => {
  // 20:00 in Jayapura (UTC+9) comes two hours before 20:00 in Surabaya (UTC+7), and 21:00 WIB after 22:00 WIT.
  const wib = { ...night, moment: "lahir_kamu", city: "Surabaya" };
  const wit = { ...night, moment: "lahir_aku", city: "Jayapura" };
  expect(moments(withNights(wib, wit))).toEqual(["lahir_aku", "lahir_kamu"]);
  expect(moments(withNights({ ...wit, time: "22:00" }, { ...wib, time: "21:00" }))).toEqual([
    "lahir_aku",
    "lahir_kamu",
  ]);
});

test("nothing may come after the reunion", () => {
  const tonight = { ...night, date: "2026-12-28", time: "22:00" };
  expect(
    parseVideo(withNights(tonight, { ...reunion, date: "2026-12-28", time: "21:00" }), { fresh: true }),
  ).toBeNull();
});

test("the mother's template offers her nights", () => {
  const lahir = { ...night, moment: "lahir_ibu", date: "1975-05-05" };
  const jadi = { ...night, moment: "jadi_ibu", date: "2002-03-09" };
  expect(moments({ ...good, template: "ibu", nights: [jadi, lahir] })).toEqual(["lahir_ibu", "jadi_ibu"]);
  expect(parseVideo({ ...good, template: "ibu", nights: [night] })).toBeNull();
});

test("refuses things that are not an object", () => {
  expect([null, 1, "x", []].map((input) => parseVideo(input))).toEqual([null, null, null, null]);
});

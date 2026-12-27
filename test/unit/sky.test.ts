// Jakarta, 28 Nov 2004, 21:00 WIB. Expected altitude and azimuth come from Astropy.
import { expect, test } from "vite-plus/test";
import { constellationsUp, position, type Target } from "../../src/sky/observe";

const jakarta = { date: "2004-11-28", time: "21:00", city: "Jakarta" } as const;

test.each<[string, Target, number, number]>([
  ["Sirius", { ra: 101.287, dec: -16.716 }, 14.46, 105.71],
  ["Betelgeuse", { ra: 88.793, dec: 7.407 }, 24.49, 78.93],
  ["Canopus", { ra: 95.988, dec: -52.696 }, 16.15, 143.27],
  ["Moon", "Moon", 21.49, 56.77],
  ["Saturn", "Saturn", -6.27, 69.78],
])("puts %s where Astropy does", (_, target, altitude, azimuth) => {
  const at = position(jakarta, target);
  expect(at?.altitude).toBeCloseTo(altitude, 1);
  expect(at?.azimuth).toBeCloseTo(azimuth, 1);
});

test("offers only constellations that are fully above the horizon", () => {
  const up = constellationsUp(jakarta);
  expect(up).toContain("Ori");
  expect(up).not.toContain("Sgr");
});

test("has no sky for a date that is not filled in yet", () => {
  expect(position({ ...jakarta, date: "" }, "Moon")).toBeNull();
  expect(constellationsUp({ ...jakarta, date: "" })).toEqual([]);
});

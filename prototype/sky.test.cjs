// Jakarta, 28 Nov 2004, 21:00 WIB. Expected altitude and azimuth come from Astropy.
const test = require("node:test"),
  assert = require("node:assert"),
  A = require("../data/astronomy.js"),
  D = Math.PI / 180;
const t = A.MakeTime(new Date("2004-11-28T14:00:00Z")),
  obs = new A.Observer(-6.2, 106.82, 10),
  rot = A.Rotation_EQJ_HOR(t, obs);
const altAz = (ra, de) => {
  const v = A.RotateVector(
    rot,
    new A.Vector(
      Math.cos(de * D) * Math.cos(ra * D),
      Math.cos(de * D) * Math.sin(ra * D),
      Math.sin(de * D),
      t,
    ),
  );
  return [Math.asin(v.z) / D, (Math.atan2(-v.y, v.x) / D + 360) % 360];
};
const body = (b) => {
  const e = A.Equator(b, t, obs, false, true);
  return [e.ra * 15, e.dec];
};
for (const [name, pos, alt, az] of [
  ["Sirius", [101.287, -16.716], 14.46, 105.71],
  ["Betelgeuse", [88.793, 7.407], 24.49, 78.93],
  ["Canopus", [95.988, -52.696], 16.15, 143.27],
  ["Moon", body("Moon"), 21.49, 56.77],
  ["Saturn", body("Saturn"), -6.27, 69.78],
])
  test(name, () => {
    const [a, z] = altAz(...pos);
    assert.ok(Math.abs(a - alt) < 0.05 && Math.abs(z - az) < 0.05, `${a}, ${z}`);
  });

// The sky itself, over the lake: no map and no frame. Someone sits on a jetty and every night turns above them.
import { Body, EclipseKind, GeoVector, MakeTime, SearchLunarEclipse } from "astronomy-engine";
import { CONSTELLATIONS, type ConstellationId, type StoryRequest } from "../lib/video";
import { companion, type Companion } from "./companion";
import { createDome, createOrb, drawOrb, drawStar, light, lightsReady, type Orb } from "./lights";
import type { Score } from "./music";
import { FIGURES, figure, isNamed, STARS, type Vec3 } from "./observe";
import { sky as dusk, shore, shoreReady } from "./shore";
import { createStage, H, put as spot, W } from "./stage";
import { clamp, ease, GRID, nightOf, skyAt, type Stop, timeline } from "./timeline";

/** The sheet the sky is painted on. A spot on it lies OX, OY away from where it shows on screen. */
const SW = 1720;
const SH = 1820;
const OX = 320;
const OY = 200;
/** Pixels per radian where we look, how high we look, and where that lies on the sheet: the horizon ends up behind the hills. */
const ZOOM = 964;
const PITCH = (40 * Math.PI) / 180;
const MID = 1098;

const INK = "#fff7e9";
const SOFT = "#dcdde9";
const WARM = "#ffda9d";
const SERIF = '"Young Serif",Georgia,serif';
const SANS = '"Instrument Sans",system-ui,sans-serif';
const NAMES: Record<Orb["body"], string> = {
  Moon: "Bulan",
  Mercury: "Merkurius",
  Venus: "Venus",
  Mars: "Mars",
  Jupiter: "Jupiter",
  Saturn: "Saturnus",
};
const WINDS = ["utara", "timur laut", "timur", "tenggara", "selatan", "barat daya", "barat", "barat laut"];
/** How gladly a constellation is shown: how well it is known and how well it reads as a figure. */
const FAME: Partial<Record<string, number>> = {
  Ori: 3,
  Sco: 3,
  Cru: 2.4,
  Leo: 2,
  Tau: 1.7,
  Gem: 1.7,
  Peg: 1.4,
  Cyg: 1.8,
  UMa: 1.8,
  Sgr: 1.5,
  Cas: 1.4,
  Aql: 1.2,
  Lyr: 1,
  Cen: 1.2,
  CMa: 1.5,
  Vir: 1,
};

/** The last picture, in seconds from its start. The music lands on the same moments. */
export const STAR = { first: 0.5, every: 0.5, title: 3.9 };

type Span = readonly [number, number];
type Point = [number, number];
const fade = (t: number, at: number, [from, to]: Span) => ease(clamp((t - (at + from)) / (to - from)));
const mix = (a: number, b: number, p: number) => a + (b - a) * p;
const unitOf = (v: Vec3): Vec3 => {
  const l = Math.hypot(...v);
  return [v[0] / l, v[1] / l, v[2] / l];
};

/** Right, up and ahead for someone facing `way`, in radians from north through east. */
const eyes = (way: number) => {
  const [c, s, cp, sp] = [Math.cos(way), Math.sin(way), Math.cos(PITCH), Math.sin(PITCH)];
  return [-s, -c, 0, -sp * c, sp * s, cp, cp * c, -cp * s, sp] as const;
};
type Eyes = ReturnType<typeof eyes>;

/** Where a direction lies on the sheet. The third number is how far in front of us it is, -1 to 1. */
const look = (e: Eyes, h: Vec3): [number, number, number] => {
  const x = e[0] * h[0] + e[1] * h[1] + e[2] * h[2];
  const y = e[3] * h[0] + e[4] * h[1] + e[5] * h[2];
  const z = e[6] * h[0] + e[7] * h[1] + e[8] * h[2];
  const k = (2 * ZOOM) / (1 + Math.max(z, -0.98));
  return [SW / 2 + k * x, MID - k * y, z];
};

const sheet = (w: number, h: number) => {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return [c, c.getContext("2d")!] as const;
};

/** The glow of the evening swallows stars near the hills. */
const air = (y: number) => clamp((1590 - y) / 420);

const BODIES = ["Moon", "Jupiter", "Saturn", "Venus", "Mars", "Mercury"] as const;

/** Which way to face and what to light up: the Moon if it is up, a well-known figure, and as many planets as fit. */
function choose({ sky }: Stop, known: boolean, used: Map<string, number>, friend: Companion | null, closing: boolean) {
  const bodies = BODIES.filter((b) => b !== "Moon" || known)
    .map((body) => ({ body, at: sky.locate(body) }))
    .filter(({ at }) => at[2] > 0.09);
  let best = { score: -Infinity, way: 0, pick: null as ConstellationId | null };
  for (let deg = 0; deg < 360; deg += 4) {
    const way = (deg * Math.PI) / 180;
    const e = eyes(way);
    /** 1 in the calm middle of the picture, 0 at its edges. */
    const place = (h: Vec3, low = 1330) => {
      const [x, y, z] = look(e, h);
      return z < 0.2
        ? 0
        : clamp((400 - Math.abs(x - SW / 2)) / 190) * clamp((y - OY - 190) / 200) * clamp((low - y + OY) / 170);
    };
    let base = 0;
    // The star that keeps coming back should be in the picture whenever it is up, tonight above all.
    if (friend && sky.horizontal(friend.at)[2] > 0.05) {
      const [x, y, z] = look(e, sky.horizontal(friend.at));
      base +=
        (closing ? 4 : 1.6) * (z < 0.2 ? 0 : clamp((430 - Math.abs(x - SW / 2)) / 60) * clamp((y - OY - 60) / 80));
    }
    for (const { body, at } of bodies) {
      base +=
        place(at, body === "Moon" ? 1520 : 1330) *
        (body === "Moon" ? 3.4 : body === "Jupiter" || body === "Saturn" ? 0.7 : 0.4);
    }
    for (const id of Object.keys(CONSTELLATIONS) as ConstellationId[]) {
      const f = figure(id);
      if (!f) continue;
      const worst = Math.min(...f.points.map((p) => place(sky.horizontal(p))));
      const mid = place(unitOf(sky.horizontal(unitOf(f.mid))));
      if (worst <= 0.02) continue;
      const moon = bodies.find((b) => b.body === "Moon");
      const [mx, my] = moon ? look(e, moon.at) : [-999, -999];
      const covered =
        moon &&
        f.points.some((p) => {
          const [x, y] = look(e, sky.horizontal(p));
          return Math.hypot(x - mx, y - my) < 75;
        });
      const score = base + (FAME[id] ?? 0.6) * (0.4 + 0.6 * mid) - (used.get(id) ?? 0) * 2.2 - (covered ? 1.5 : 0);
      if (score > best.score) best = { score, way, pick: id };
    }
    if (base > best.score) best = { score: base, way, pick: null };
  }
  if (best.pick) used.set(best.pick, (used.get(best.pick) ?? 0) + 1);
  return best;
}

/** The Moon of every night in a stretch, as large as it is lit, north up. Sampled when the stretch is long. */
function moons(stop: Stop) {
  if (!stop.days) return [];
  const n = Math.min(31, stop.days + 1);
  return Array.from({ length: n }, (_, i) => {
    const day = Math.round((i / (n - 1)) * stop.days);
    const utc = new Date(+stop.sky.utc + day * 86_400_000);
    const time = MakeTime(utc);
    const toward = (body: Body): Vec3 => {
      const { x, y, z } = GeoVector(body, time, false);
      return unitOf([x, y, z]);
    };
    const at = toward(Body.Moon);
    const east = unitOf([-at[1], at[0], 0]);
    const north: Vec3 = [-at[2] * east[1], at[2] * east[0], at[0] * east[1] - at[1] * east[0]];
    const flat = (v: Vec3): Point => [
      -(v[0] * east[0] + v[1] * east[1]) * 500,
      -(v[0] * north[0] + v[1] * north[1] + v[2] * north[2]) * 500,
    ];
    return { day, utc, orb: createOrb("Moon", utc, at, toward(Body.Sun), (v) => v, flat) };
  });
}

const longDate = (utc: number, zone: number) =>
  new Intl.DateTimeFormat("id-ID", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(
    utc + zone * 3_600_000,
  );

/** Whether the Moon was wholly inside the Earth's shadow at that minute. */
function bloody(utc: Date) {
  const { kind, peak, sd_total } = SearchLunarEclipse(new Date(+utc - 2 * 86_400_000));
  return kind === EclipseKind.Total && Math.abs(+peak.date - +utc) < sd_total * 60_000;
}

/** The same Moon in the copper light that bends around the Earth. */
function redden(orb: Orb) {
  const c = document.createElement("canvas");
  const from = orb.picture;
  c.width = from.width;
  c.height = from.height;
  const g = c.getContext("2d")!;
  g.drawImage(from, 0, 0);
  g.globalCompositeOperation = "source-atop";
  g.globalAlpha = 0.5;
  g.fillStyle = "#6d2413";
  g.fillRect(0, 0, c.width, c.height);
  g.globalAlpha = 1;
  g.globalCompositeOperation = "multiply";
  const shade = g.createLinearGradient(0, 0, c.width, c.height);
  shade.addColorStop(0, "#ffb27a");
  shade.addColorStop(1, "#c4512f");
  g.fillStyle = shade;
  g.fillRect(0, 0, c.width, c.height);
  // Multiplying also paints the empty corners, so cut the disc back out.
  g.globalCompositeOperation = "destination-in";
  g.drawImage(from, 0, 0);
  orb.picture = c;
  orb.lit *= 0.35;
}

function dress(stop: Stop, used: Map<string, number>, friend: Companion | null) {
  const { sky, night, moment, start, end } = stop;
  const { way, pick } = choose(stop, !night.about && !stop.days, used, friend, !moment);
  const e = eyes(way);
  const project = (h: Vec3): Point => {
    const [x, y] = look(e, h);
    return [x, y];
  };
  const sun = sky.locate("Sun");
  const orbs: Orb[] = [];
  for (const body of BODIES) {
    const at = sky.locate(body);
    const [x, y, z] = look(e, at);
    if (at[2] < 0.03 || z < 0 || Math.abs(x - SW / 2) > 640 || night.about || (body === "Moon" && stop.days)) continue;
    const orb = createOrb(body, sky.utc, at, sun, (v) => sky.horizontal(v), project);
    orb.x = x;
    orb.y = y;
    orb.r *= body === "Moon" ? 1.45 : 1.15;
    for (const other of orbs) {
      const room = orb.r + other.r + 12;
      const d = Math.hypot(orb.x - other.x, orb.y - other.y) || 1;
      if (d < room) {
        orb.x = other.x + ((orb.x - other.x) / d) * room;
        orb.y = other.y + ((orb.y - other.y) / d) * room;
      }
    }
    if (body === "Moon" && bloody(sky.utc)) redden(orb);
    orbs.push(orb);
  }
  const joints = (figure(pick)?.points ?? []).map((p) => project(sky.horizontal(p)));
  // Words go where the sky is quiet: above the figure when it stands low, over the hills when it stands high.
  const weight = [
    ...joints.map((p) => p[1]),
    ...orbs
      .filter((o) => Math.abs(o.x - SW / 2) < 480)
      .flatMap((o) => (o.body === "Moon" ? Array<number>(12).fill(o.y) : [o.y])),
  ];
  const highest = Math.min(9999, ...joints.map((p) => p[1] - OY - 60), ...orbs.map((o) => o.y - OY - o.r - 20));
  const mean = weight.reduce((a, b) => a + b, 0) / (weight.length || 1) - OY;
  const closing = !moment;
  // Never lay the words over a planet or a figure when the other place is free.
  const crowd = (low: number, high: number) =>
    joints.filter(([x, y]) => Math.abs(x - SW / 2) < 430 && y - OY > low && y - OY < high).length +
    orbs
      .filter((o) => Math.abs(o.x - SW / 2) < 430 + o.r && o.y - OY > low - o.r && o.y - OY < high + o.r)
      .reduce((sum, o) => sum + (o.body === "Moon" ? 12 : 3), 0);
  const [above, below] = [crowd(150, 470), crowd(1060, 1350)];
  return {
    closing,
    start,
    end,
    days: stop.days,
    soft: Boolean(night.soft),
    zone: sky.offset,
    moons: moons(stop),
    way,
    pick,
    orbs,
    top:
      stop.days > 0 || closing || (above === below ? weight.length > 0 && highest > 430 && mean > 640 : above < below),
    horizontal: (v: Vec3) => sky.horizontal(v),
    caption: moment ?? "malam ini",
    note: night.note ?? "",
    date:
      night.about ??
      new Intl.DateTimeFormat("id-ID", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(
        Date.UTC(sky.year, sky.month - 1, sky.day),
      ),
    city: night.city,
    facing: WINDS[Math.round((way * 180) / Math.PI / 45) % 8]!,
    year: String(sky.year),
    utc: +sky.utc,
  };
}
type Dressed = ReturnType<typeof dress>;

export const openReady = () =>
  Promise.all([
    lightsReady(),
    shoreReady(),
    document.fonts.load('40px "Young Serif"'),
    document.fonts.load('40px "Instrument Sans"'),
  ]);

export function createOpen(canvas: HTMLCanvasElement) {
  canvas.width = W;
  canvas.height = H;
  const g = canvas.getContext("2d")!;
  const stage = createStage();
  const { cam } = stage;
  const dome = createDome(SW, SH, MID, ZOOM);
  const [skyC, s] = sheet(SW, SH);
  s.lineCap = s.lineJoin = "round";
  s.textAlign = "center";
  s.textBaseline = "middle";
  const picture = stage.picture(skyC, false);
  const scenery = shore(stage, picture);

  const segments = (e: Eyes, horizontal: (v: Vec3) => Vec3, line: Vec3[], gap: number) => {
    let from: Point | null = null;
    s.beginPath();
    for (const point of line) {
      const [x, y, z] = look(e, horizontal(point));
      const to: Point | null = z < 0.05 ? null : [x, y];
      if (from && to) {
        const dx = to[0] - from[0];
        const dy = to[1] - from[1];
        const d = Math.hypot(dx, dy) || 1;
        const cut = Math.min(gap, d * 0.28) / d;
        s.moveTo(from[0] + dx * cut, from[1] + dy * cut);
        s.lineTo(to[0] - dx * cut, to[1] - dy * cut);
      }
      from = to;
    }
  };

  function paint(
    e: Eyes,
    horizontal: (v: Vec3) => Vec3,
    past: ((v: Vec3) => Vec3)[] | null,
    trails: number,
    lines: number,
    lively: number,
    t: number,
    hush: number,
  ) {
    s.globalAlpha = 1;
    s.globalCompositeOperation = "source-over";
    s.drawImage(dusk, 0, 0);
    s.globalCompositeOperation = "lighter";
    s.drawImage(dome(horizontal, e, (0.92 - 0.6 * trails) * hush), 0, 0);
    if (lines > 0.01) {
      for (const c of FIGURES) {
        const strength = (isNamed(c.id) ? 0.3 : 0.1) * lines * hush;
        for (const line of c.lines) {
          const [, y, z] = look(e, horizontal(line[0]!));
          if (z < 0.05) continue;
          segments(e, horizontal, line, 15);
          s.strokeStyle = `rgba(172,192,250,${strength * air(y)})`;
          s.lineWidth = 1.7;
          s.stroke();
        }
      }
    }
    STARS.forEach((star, i) => {
      const h = horizontal(star.at);
      const [x, y, z] = look(e, h);
      const inside = z > -0.1 && x > -40 && x < SW + 40 && y > -40;
      if (past && trails > 0.01 && star.mag < 5.4 && z > -0.35) {
        const path = past.map((f) => look(e, f(star.at)));
        const seen = [[x, y, z] as const, ...path];
        if (seen.some((p) => p[0] > 0 && p[0] < SW && p[1] > 0 && p[1] < 1600)) {
          s.strokeStyle = light(star.bv).color;
          s.lineWidth = Math.max(0.9, star.radius * 1.25);
          for (let k = 1; k < seen.length; k++) {
            const a = seen[k - 1]!;
            const b = seen[k]!;
            if (a[2] < -0.3 || b[2] < -0.3) break;
            s.globalAlpha =
              trails *
              star.alpha *
              (star.mag < 2.8 ? 1 : 0.62) *
              (1 - k / seen.length) ** 1.3 *
              air((a[1] + b[1]) / 2) *
              hush;
            s.beginPath();
            s.moveTo(a[0], a[1]);
            s.lineTo(b[0], b[1]);
            s.stroke();
          }
        }
      }
      if (!inside || h[2] < 0) return;
      const seen = air(y) * (star.mag < 2.5 ? hush ** 2.5 : hush) * (star.mag < 5.4 ? 1 - trails : 1 - 0.8 * trails);
      if (seen < 0.01) return;
      const beat = star.mag < 4 ? 1 + lively * Math.sin(t * (3 + (i % 7) * 0.6) + i) * Math.sin(t * 1.7 + i * 2.3) : 1;
      drawStar(s, x, y, star.radius * 1.32 * beat, star.mag, star.bv, star.alpha * clamp(beat) * seen);
    });
    if (friend) {
      const h = horizontal(friend.at);
      const [x, y, z] = look(e, h);
      const seen = z > 0 && h[2] > 0 ? air(y) * hush * (1 - trails) : 0;
      if (seen > 0.01) {
        const r = 150 + 16 * Math.sin(t * 1.3);
        const halo = s.createRadialGradient(x, y, 0, x, y, r);
        halo.addColorStop(0, "rgba(255,214,140,.62)");
        halo.addColorStop(0.18, "rgba(255,196,112,.24)");
        halo.addColorStop(1, "rgba(255,180,90,0)");
        s.globalAlpha = seen;
        s.fillStyle = halo;
        s.fillRect(x - r, y - r, 2 * r, 2 * r);
      }
    }
    s.globalAlpha = 1;
    s.globalCompositeOperation = "source-over";
  }

  /** What glows on a night: its figure, the Moon and planets, and their names. */
  function glowing(m: Dressed, e: Eyes, on: number, named: number) {
    s.save();
    s.globalAlpha = on;
    for (const line of figure(m.pick)?.lines ?? []) {
      segments(e, m.horizontal, line, 15);
      s.shadowColor = WARM;
      s.shadowBlur = 30;
      s.strokeStyle = WARM;
      s.lineWidth = 3.6;
      s.stroke();
    }
    s.shadowBlur = 0;
    const joints = (figure(m.pick)?.points ?? []).map((p) => look(e, m.horizontal(p)));
    for (const [x, y] of joints) {
      s.globalAlpha = on * 0.95;
      s.drawImage(light(1.1).glow, x - 34, y - 34, 68, 68);
      s.globalAlpha = on;
      s.fillStyle = "#fff6e8";
      s.beginPath();
      s.arc(x, y, 5.4, 0, 7);
      s.fill();
    }
    for (const orb of m.orbs) drawOrb(s, orb, on);
    s.globalAlpha = named;
    s.shadowColor = "rgba(2,5,20,.95)";
    s.shadowBlur = 16;
    const say = (text: string, x: number, y: number, size: number, color: string) => {
      s.font = `${size}px ${SERIF}`;
      s.fillStyle = color;
      const w = s.measureText(text).width / 2;
      s.fillText(text, Math.max(OX + 90 + w, Math.min(OX + W - 90 - w, x)), y);
    };
    if (joints.length && m.pick && !(m.closing && friend)) {
      const ys = joints.map((p) => p[1]);
      const xs = joints.map((p) => p[0]);
      const mid = (Math.min(...xs) + Math.max(...xs)) / 2;
      const [under, over] = [Math.max(...ys) + 52, Math.min(...ys) - 52];
      const clear = (y: number) => !m.orbs.some((o) => Math.abs(o.x - mid) < 210 + o.r && Math.abs(o.y - y) < o.r + 34);
      say(
        CONSTELLATIONS[m.pick],
        mid,
        (clear(under) && under - OY < (m.top ? 1370 : 1050)) || !clear(over) ? under : over,
        38,
        WARM,
      );
    }
    for (const o of m.orbs) {
      // Low planets stand behind the hills, and so would their names.
      if (Math.abs(o.x - SW / 2) > 470 || o.y - OY > 1470) continue;
      const w = o.r * (o.body === "Saturn" ? 2.4 : 1) + 18;
      s.font = `${o.body === "Moon" ? 36 : 30}px ${SERIF}`;
      const half = s.measureText(NAMES[o.body]).width / 2;
      const right =
        o.x + w + half * 2 < OX + W - 90 &&
        !joints.some((p) => Math.abs(p[1] - o.y) < 30 && p[0] > o.x && p[0] < o.x + w + half * 2 + 10);
      say(NAMES[o.body], o.x + (right ? 1 : -1) * (w + half), o.y, o.body === "Moon" ? 36 : 30, "#fff1dc");
    }
    s.restore();
  }

  /** Every night of a stretch, returning how lit its Moon is: one large Moon that grows and fades, and a small one left behind in the arc for each night. */
  function months(m: Dressed, on: number, t: number) {
    const day = nightOf(m, t);
    const n = m.moons.length;
    const [cx, cy, r] = [OX + 540, OY + 1130, 408];
    const small = Math.min(21, ((Math.PI * r) / n) * 0.44);
    s.save();
    s.globalAlpha = on * 0.22;
    s.strokeStyle = WARM;
    s.lineWidth = 1.5;
    s.beginPath();
    s.arc(cx, cy, r, Math.PI, 0);
    s.stroke();
    m.moons.forEach(({ day: d, orb }, i) => {
      const a = Math.PI * (1 - (n > 1 ? i / (n - 1) : 0.5));
      const [x, y] = [cx + r * Math.cos(a), cy - r * Math.sin(a)];
      const come = clamp(day - d + 1);
      if (come <= 0) return;
      const now = clamp(1 - Math.abs(day - d) / 1.6);
      const size = small * (1 + 0.35 * now);
      s.globalAlpha = on * come * (0.55 + 0.45 * orb.lit);
      s.drawImage(orb.picture, x - size * orb.reach, y - size * orb.reach, 2 * size * orb.reach, 2 * size * orb.reach);
    });
    // Two neighbouring nights melt into each other, so the light creeps over the face.
    const index = m.moons.findLastIndex(({ day: d }) => d <= day + 1e-6);
    const here = m.moons[Math.max(0, index)]!;
    const next = m.moons[Math.min(n - 1, index + 1)]!;
    const p = next === here ? 0 : clamp((day - here.day) / (next.day - here.day));
    const big = { x: cx, y: cy - 128, r: 128 };
    const bright = mix(here.orb.lit, next.orb.lit, p);
    drawOrb(s, { ...here.orb, ...big, lit: bright }, on);
    if (p > 0) {
      s.globalAlpha = on * p;
      const w = big.r * next.orb.reach;
      s.drawImage(next.orb.picture, big.x - w, big.y - w, 2 * w, 2 * w);
    }
    s.restore();
    return bright;
  }

  /** Where the lanterns float: open water, clear of the jetty and the grass. */
  const LANTERNS: [number, number, number][] = [
    [742, 1668, 1],
    [612, 1640, 0.8],
    [318, 1650, 0.86],
    [838, 1640, 0.8],
    [770, 1738, 1.15],
    [690, 1622, 0.68],
  ];
  function lantern([x0, y0, size]: [number, number, number], i: number, t: number, come: number) {
    const x = x0 + 5 * Math.sin(t * 0.35 + i * 2) + (1 - come) * 26 * (x0 > 540 ? 1 : -1);
    const y = y0 + 1.6 * Math.sin(t * 1.1 + i * 1.3);
    const w = 15 * size;
    const h = 19 * size;
    const beat = 0.92 + 0.08 * Math.sin(t * 3.1 + i * 1.9);
    g.save();
    g.globalCompositeOperation = "lighter";
    const halo = g.createRadialGradient(x, y - h / 2, 0, x, y - h / 2, 74 * size);
    halo.addColorStop(0, "rgba(255,170,80,.5)");
    halo.addColorStop(1, "rgba(255,140,60,0)");
    g.globalAlpha = come * beat;
    g.fillStyle = halo;
    g.fillRect(x - 80, y - 90, 160, 170);
    // Its light on the ripples, broken into short dashes that slide about.
    for (let k = 0; k < 9; k++) {
      const wide = w * (0.95 - k * 0.05) * (0.7 + 0.3 * Math.sin(t * 2.3 + k * 1.7 + i));
      g.globalAlpha = come * beat * 0.5 * (1 - k / 9);
      g.fillStyle = "#ffb060";
      g.fillRect(x - wide / 2 + 2.4 * Math.sin(t * 1.9 + k * 2.1 + i), y + 4 + k * 5.4 * size, wide, 2.1 * size);
    }
    g.globalCompositeOperation = "source-over";
    g.globalAlpha = come;
    const paper = g.createLinearGradient(0, y - h, 0, y);
    paper.addColorStop(0, "#f59a4a");
    paper.addColorStop(0.62, "#ffe2a4");
    paper.addColorStop(1, "#ffb863");
    g.fillStyle = paper;
    g.beginPath();
    g.moveTo(x - w / 2, y - h);
    g.lineTo(x + w / 2, y - h);
    g.lineTo(x + w * 0.42, y);
    g.lineTo(x - w * 0.42, y);
    g.fill();
    g.fillStyle = "#4a2a1c";
    g.fillRect(x - w * 0.56, y - 1, w * 1.12, 2.6 * size);
    g.restore();
  }

  let friend: Companion | null = null;
  let scene: {
    line: NonNullable<ReturnType<typeof timeline>>;
    stops: Dressed[];
    first: number;
    names: string;
    message: string;
  } | null = null;

  const text = (
    words: string,
    x: number,
    y: number,
    size: number,
    family: string,
    color: string,
    alpha: number,
    width = 920,
    gap = 1.12,
  ) => {
    if (alpha <= 0.003 || !words) return 0;
    g.font = `${size}px ${family}`;
    let lines = [words];
    if (g.measureText(words).width > width) {
      const all = words.split(" ");
      let best = Infinity;
      for (let i = 1; i < all.length; i++) {
        const two = [all.slice(0, i).join(" "), all.slice(i).join(" ")];
        const wide = Math.max(...two.map((l) => g.measureText(l).width));
        if (wide < best) {
          best = wide;
          lines = two;
        }
      }
    }
    g.save();
    g.globalAlpha = alpha;
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.shadowColor = "rgba(3,5,24,.95)";
    g.shadowBlur = size * 0.42;
    g.shadowOffsetY = size * 0.07;
    g.fillStyle = color;
    lines.forEach((l, i) => g.fillText(l, x, y + i * size * gap));
    g.shadowBlur = size * 0.16;
    lines.forEach((l, i) => g.fillText(l, x, y + i * size * gap));
    g.restore();
    return lines.length;
  };

  /** Where each night hangs in the last picture: together they make a constellation of one's own. */
  const star = (i: number, n: number): Point => {
    const p = n > 1 ? i / (n - 1) : 0.5;
    // They climb from side to side, so every name has room on the outside.
    const side = i % 2 ? 1 : -1;
    return [540 + side * (188 + 52 * Math.sin(i * 2.4 + 1)), mix(1120, 330, p) + 14 * Math.sin(i * 1.7)];
  };

  function frame(t: number) {
    const m = scene;
    if (!m) return;
    const { line, stops } = m;
    const { opening, now, duration } = line;
    const { index, departure, progress, moving, remaining, horizontal } = skyAt(line, t);
    const stop = stops[index]!;
    const count = stops.length;
    const gather = t - (duration - GRID);

    const out = ease(clamp((t - 1.22) / 4.68));
    const push =
      t < stop.start ? (index ? 1 - ease(progress) : 0) : ease(clamp((t - stop.start) / (stop.end - stop.start)));
    const close = 130 * Math.sin(Math.PI * out);
    cam.z = close + 60 * push * (1 - ease(clamp(gather / 2)));
    cam.y = -0.1 * close;
    cam.lookX = 62 * Math.sin(0.5 * t - 0.7);
    cam.lookY = 16 * Math.sin(0.46 * t + 1);

    // We turn our heads while the sky turns, always the short way round.
    const from = index ? stops[index - 1]!.way : m.first;
    const swing = ((((stop.way - from) % 6.28319) + 9.42478) % 6.28319) - 3.14159;
    const e = eyes(from + swing * progress);

    const step = moving ? Math.abs(remaining - skyAt(line, t - 1 / 60).remaining) : 0;
    const trails = ease(clamp(step / 0.012));
    const past =
      step > 0.0002
        ? Array.from({ length: 11 }, (_, k) => skyAt(line, Math.max(departure, t - ((k + 1) * 1.7) / 60)).horizontal)
        : null;
    const on =
      fade(t, stop.start, [-0.1, 0.7]) *
      (index < count - 1 ? 1 - fade(t, stop.end, [-0.4, 0]) : 1 - fade(gather, 0, [0, 0.9]));
    const lines = Math.max(1 - fade(t, opening, [-0.6, 0.5]), on);
    const lively = moving ? 0 : 0.22;
    const hush = 1 - 0.66 * ease(clamp(gather / 1.6));
    paint(e, horizontal, past, trails, lines, lively, t, hush);
    // A stretch of nights belongs to its Moon, so its sky stays plain.
    if (on > 0 && !stop.days) glowing(stop, e, on, on);
    const gloom = on > 0 && stop.days ? on * (1 - months(stop, on, t)) : 0;
    if (on > 0 && stop.closing && friend) {
      const [x, y] = look(e, horizontal(friend.at));
      s.save();
      s.globalAlpha = on;
      s.font = `46px ${SERIF}`;
      s.fillStyle = WARM;
      s.shadowColor = "rgba(2,5,20,.95)";
      s.shadowBlur = 16;
      const half = s.measureText(friend.name).width / 2;
      const preferred = x - 118 - half < OX + 90 ? x + 118 : x - 118;
      const labelX = Math.max(OX + 90 + half, Math.min(OX + W - 90 - half, preferred));
      s.fillText(friend.name, labelX, y - 26);
      s.restore();
    }
    stage.update(picture, skyC);

    // ---- the place, the fireflies, and a path of light under a low Moon
    const moon = !stop.days ? stop.orbs.find((o) => o.body === "Moon") : undefined;
    const low = moon ? clamp((moon.y - OY - 780) / 540) : 0;
    const mx = moon ? stage.seen(spot(moon.x - OX, 1400, 6400).at)[0] : 540;
    scenery(t, mx, moon ? low * moon.lit * on : 0);
    g.globalAlpha = 1;
    g.drawImage(stage.canvas, 0, 0);
    // The lake darkens with the Moon of a stretch, and brightens as it returns.
    if (gloom > 0.004) {
      const night = g.createLinearGradient(0, 1080, 0, 1560);
      night.addColorStop(0, "rgba(4,6,26,0)");
      night.addColorStop(1, "rgba(4,6,26,.5)");
      g.globalAlpha = clamp(gloom);
      g.fillStyle = night;
      g.fillRect(0, 1080, 1080, 840);
      g.globalAlpha = 1;
    }
    // One lantern joins the lake for every night told. Nobody mentions it.
    stops.forEach((night, i) => {
      const come = fade(t, night.start, [0.2, 2.6]);
      if (come > 0) lantern(LANTERNS[i % LANTERNS.length]!, i, t, come);
    });

    // ---- words
    const target = stop.utc;
    const began = index ? stops[index - 1]!.utc + stops[index - 1]!.days * 86_400_000 : now;
    const when = new Date(began + (target - began) * progress);
    const label =
      Math.abs(target - began) < 9e10
        ? when.toLocaleDateString("id-ID", { month: "short", year: "numeric" })
        : String(when.getFullYear());
    text("malam ini", 540, 330, 108, SERIF, INK, 1 - fade(t, opening, [-0.5, 0.2]));
    text(
      label,
      540,
      330,
      label.length > 4 ? 128 : 190,
      SERIF,
      INK,
      fade(t, departure, index ? [0.1, 0.45] : [0.16, 0.61]) * (1 - fade(t, stop.start, [-0.4, 0])),
    );
    const said = (span: Span) => fade(t, stop.start, span) * (1 - fade(t, stop.end, [-0.36, -0.05]));
    const y = stop.top ? 196 : 1136;
    // A little shade behind the words, so a bright Milky Way never drowns them.
    const shade = g.createRadialGradient(540, 0, 0, 540, 0, 560);
    shade.addColorStop(0, "rgba(3,8,28,.62)");
    shade.addColorStop(0.55, "rgba(3,8,28,.36)");
    shade.addColorStop(1, "rgba(3,8,28,0)");
    g.save();
    g.globalAlpha = said([-0.1, 0.5]);
    g.translate(0, y + 125);
    g.scale(1, 0.52);
    g.fillStyle = shade;
    g.fillRect(-60, -600, 1200, 1200);
    g.restore();
    text(
      `${stop.days ? longDate(stop.utc + Math.round(nightOf(stop, t)) * 86_400_000, stop.zone) : stop.date}, ${stop.city}`,
      540,
      y,
      39,
      SANS,
      SOFT,
      said([0, 0.5]),
    );
    const rows = text(stop.caption, 540, y + 84, 76, SERIF, INK, said([0.05, 0.55]), 900);
    text(stop.note, 540, y + 84 + rows * 85 + 4, 43, SERIF, WARM, said([0.3, 0.8]), 900);
    text(
      stop.days ? "bulan tiap malam, dari hari ke hari" : `menghadap ${stop.facing}`,
      540,
      1855,
      28,
      SANS,
      SOFT,
      0.75 * said([0.6, 1.1]),
    );

    // ---- the last picture: the nights join into a constellation of their own
    if (gather > 0) {
      const spots = stops.map((_, i) => star(i, count));
      const lit = (i: number) => ease(clamp((gather - STAR.first - i * STAR.every) / 0.55));
      g.save();
      g.lineCap = "round";
      g.strokeStyle = WARM;
      g.shadowColor = WARM;
      g.shadowBlur = 26;
      g.lineWidth = 3.4;
      for (let i = 1; i < count; i++) {
        const p = ease(clamp((gather - STAR.first - 0.1 - (i - 1) * STAR.every) / 0.5));
        if (p <= 0) continue;
        const a = spots[i - 1]!;
        const b = spots[i]!;
        const d = Math.hypot(b[0] - a[0], b[1] - a[1]);
        const ux = (b[0] - a[0]) / d;
        const uy = (b[1] - a[1]) / d;
        g.globalAlpha = 0.85;
        g.beginPath();
        g.moveTo(a[0] + ux * 26, a[1] + uy * 26);
        g.lineTo(a[0] + ux * mix(26, d - 26, p), a[1] + uy * mix(26, d - 26, p));
        g.stroke();
      }
      g.restore();
      spots.forEach(([x, sy], i) => {
        const p = lit(i);
        if (p <= 0) return;
        const r = (7.2 + 0.7 * Math.sin(t * 2.1 + i * 1.7)) * (1 + 1.6 * Math.sin(Math.PI * p));
        drawStar(g, x, sy, r, 0.5, 0.9, p);
        const side = x < 540 ? Math.max(205, x - 62) : Math.min(875, x + 62);
        const told = ease(clamp((gather - STAR.first - 0.25 - i * STAR.every) / 0.6));
        text(stops[i]!.year, side, sy + 48, 25, SANS, SOFT, told);
        text(stops[i]!.caption, side, sy + 82, 33, SERIF, INK, told, 320);
      });
      g.globalAlpha = 1;
      text(m.names, 540, 170, 112, SERIF, INK, ease(clamp((gather - STAR.title) / 0.9)));
      text(m.message, 540, 1400, 54, SERIF, WARM, ease(clamp((gather - STAR.title - 1.1) / 0.9)));
    }
  }

  return {
    canvas,
    get duration() {
      return scene?.line.duration ?? 0;
    },
    /** What the music needs to know. */
    get score(): Score | null {
      if (!scene) return null;
      return {
        duration: scene.line.duration,
        grid: GRID,
        star: STAR,
        stops: scene.stops.map(({ start, end, days, soft, moons: stretch }) => ({
          start,
          end,
          days,
          soft,
          lit: stretch.map((item) => item.orb.lit),
        })),
      };
    },
    get stops() {
      return scene?.stops.map(({ caption, pick, way, top, orbs }) => ({
        caption,
        pick,
        way: Math.round((way * 180) / Math.PI),
        top,
        orbs: orbs.map((o) => `${o.body} ${Math.round(o.x - OX)},${Math.round(o.y - OY)}`),
      }));
    },
    set(request: StoryRequest, now = new Date()) {
      friend = companion(request.nights, request.born, now, request.who);
      const line = timeline(request, now, friend?.line);
      if (!line) return null;
      const used = new Map<string, number>();
      const stops = line.stops.map((stop) => dress(stop, used, friend));
      scene = { line, stops, first: stops.at(-1)!.way, names: request.names, message: request.message };
      return scene;
    },
    frame,
  };
}

// What shines: the Milky Way, starlight, and the Moon and planets as small lit globes.
import { Body, Illumination, Libration, MakeTime, RotationAxis } from "astronomy-engine";
import milkyUrl from "../assets/nasa/milky.jpg?url";
import moonUrl from "../assets/nasa/moon.jpg?url";
import { unit, type Vec3 } from "./observe";

const load = async (url: string) => {
  const image = new Image();
  image.src = url;
  await image.decode();
  return image;
};

let milky: HTMLImageElement;
let moonMap: ImageData;
let ready: Promise<void> | null = null;

export const lightsReady = () => {
  ready ??= (async () => {
    const [a, b] = await Promise.all([load(milkyUrl), load(moonUrl)]);
    milky = a;
    const c = document.createElement("canvas");
    c.width = b.width;
    c.height = b.height;
    const g = c.getContext("2d")!;
    g.drawImage(b, 0, 0);
    moonMap = g.getImageData(0, 0, b.width, b.height);
  })().catch((error: unknown) => {
    ready = null;
    throw error;
  });
  return ready;
};

// ---------- the night itself ----------
const VERTEX = `#version 300 es
in vec2 p; out vec2 q; uniform float over; void main(){ q=p*over; gl_Position=vec4(p,0.,1.); }`;

/** Undoes the map projection for every pixel, turns it back to the star catalogue's frame and looks up NASA's map. */
const FRAGMENT = `#version 300 es
precision highp float; in vec2 q; out vec4 o; uniform mat3 turn; uniform sampler2D map; uniform float gain;
void main(){
  float s=dot(q,q); vec3 h=vec3(2.*q.y,2.*q.x,1.-s)/(1.+s);
  vec3 e=h*turn;
  vec2 uv=vec2(.5-atan(e.y,e.x)/6.2831853,.5-asin(clamp(e.z,-1.,1.))/3.1415927);
  vec3 m=textureLod(map,uv,0.).rgb;
  float l=dot(m,vec3(.3,.5,.2));
  float glow=smoothstep(.12,.88,l);
  vec3 band=mix(vec3(.14,.38,.61),mix(vec3(.69,.50,.61),vec3(1.,.86,.66),smoothstep(.55,.9,l)),smoothstep(.3,.68,l));
  vec3 night=mix(vec3(.010,.029,.077),vec3(.034,.131,.217),pow(s,1.6));
  vec3 c=night+gain*band*(glow*.16+glow*glow*.50);
  float n=fract(sin(dot(gl_FragCoord.xy,vec2(12.9898,78.233)))*43758.5453);
  o=vec4(c+(n-.5)/180.,1.);
}`;

/** `over` draws that much past the horizon, for a window that is looked into from the side. */
export function createNight(size: number, over = 1) {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const gl = canvas.getContext("webgl2", { preserveDrawingBuffer: true })!;
  const program = gl.createProgram()!;
  for (const [kind, source] of [
    [gl.VERTEX_SHADER, VERTEX],
    [gl.FRAGMENT_SHADER, FRAGMENT],
  ] as const) {
    const shader = gl.createShader(kind)!;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS))
      throw new Error(gl.getShaderInfoLog(shader) ?? "shader error");
    gl.attachShader(program, shader);
  }
  gl.linkProgram(program);
  gl.useProgram(program);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const p = gl.getAttribLocation(program, "p");
  gl.enableVertexAttribArray(p);
  gl.vertexAttribPointer(p, 2, gl.FLOAT, false, 0, 0);
  gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, milky);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.uniform1f(gl.getUniformLocation(program, "over"), over);
  const turn = gl.getUniformLocation(program, "turn");
  const gain = gl.getUniformLocation(program, "gain");
  return (horizontal: (v: Vec3) => Vec3, strength: number) => {
    gl.uniformMatrix3fv(turn, false, [...horizontal([1, 0, 0]), ...horizontal([0, 1, 0]), ...horizontal([0, 0, 1])]);
    gl.uniform1f(gain, strength);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    return canvas;
  };
}

// ---------- starlight ----------
const clamp255 = (v: number) => Math.max(0, Math.min(255, v));

/** Colour of a glowing body, from the star's measured B-V. Pushed a little, as in a long exposure. */
function starColor(bv: number): [number, number, number] {
  const b = Math.max(-0.35, Math.min(1.9, bv));
  const k = (4600 * (1 / (0.92 * b + 1.7) + 1 / (0.92 * b + 0.62))) / 100;
  const r = k <= 66 ? 255 : 329.7 * (k - 60) ** -0.1332;
  const gr = k <= 66 ? 99.47 * Math.log(k) - 161.12 : 288.12 * (k - 60) ** -0.0755;
  const bl = k >= 66 ? 255 : 138.52 * Math.log(k - 10) - 305.04;
  const mean = (r + gr + bl) / 3;
  return [
    clamp255(mean + (r - mean) * 1.5 + 10),
    clamp255(mean + (gr - mean) * 1.5 + 10),
    clamp255(mean + (bl - mean) * 1.5 + 10),
  ];
}

const BINS = 14;
const binOf = (bv: number) => Math.round(((Math.max(-0.3, Math.min(1.8, bv)) + 0.3) / 2.1) * (BINS - 1));
const tint = (rgb: readonly number[], a = 1) => `rgba(${rgb.map(Math.round).join(",")},${a})`;

type Sprite = { glow: HTMLCanvasElement; color: string; core: string };
let sprites: Sprite[] | null = null;
function getSprites(): Sprite[] {
  sprites ??= Array.from({ length: BINS }, (_, i) => {
    const rgb = starColor(-0.3 + (i / (BINS - 1)) * 2.1);
    const c = document.createElement("canvas");
    c.width = c.height = 128;
    const g = c.getContext("2d")!;
    const fill = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    for (const [at, a] of [
      [0, 0.95],
      [0.1, 0.6],
      [0.2, 0.3],
      [0.4, 0.1],
      [0.7, 0.025],
      [1, 0],
    ] as const) {
      fill.addColorStop(at, tint(rgb, a));
    }
    g.fillStyle = fill;
    g.fillRect(0, 0, 128, 128);
    return { glow: c, color: tint(rgb), core: tint(rgb.map((v) => v * 0.45 + 255 * 0.55)) };
  });
  return sprites;
}

export const light = (bv: number) => getSprites()[binOf(bv)]!;

export function drawStar(
  g: CanvasRenderingContext2D,
  x: number,
  y: number,
  r: number,
  mag: number,
  bv: number,
  alpha: number,
) {
  const { glow, color, core } = light(bv);
  if (mag < 3.6) {
    const reach = r * (mag < 1.3 ? 6.4 : mag < 2.4 ? 5 : 3.8);
    g.globalAlpha = alpha * (mag < 1.3 ? 0.95 : 0.75);
    g.drawImage(glow, x - reach, y - reach, 2 * reach, 2 * reach);
    if (mag < 1.3) {
      const long = r * 6.5;
      g.fillStyle = color;
      g.globalAlpha = alpha * 0.55;
      g.beginPath();
      for (const [dx, dy] of [
        [1, 0],
        [0, 1],
        [-1, 0],
        [0, -1],
      ] as const) {
        const w = r * 0.2;
        g.moveTo(x + dy * w, y - dx * w);
        g.lineTo(x + dx * long, y + dy * long);
        g.lineTo(x - dy * w, y + dx * w);
      }
      g.fill();
    }
  }
  g.globalAlpha = alpha;
  g.fillStyle = mag < 3.6 ? core : color;
  g.beginPath();
  g.arc(x, y, mag < 3.6 ? r * 0.82 : r, 0, 7);
  g.fill();
}

// ---------- Moon and planets ----------
type RGB = readonly [number, number, number];
const lerp = (a: RGB, b: RGB, p: number): RGB => [
  a[0] + (b[0] - a[0]) * p,
  a[1] + (b[1] - a[1]) * p,
  a[2] + (b[2] - a[2]) * p,
];
const smooth = (a: number, b: number, v: number) => {
  const p = Math.max(0, Math.min(1, (v - a) / (b - a)));
  return p * p * (3 - 2 * p);
};

/** Cloudy noise on a sphere: a few waves with unrelated directions. */
const cloud = (lat: number, lon: number, k: number) =>
  Math.sin(k * lat * 2.1 + 1.7 * Math.sin(lon * 2 + k)) * 0.5 +
  Math.sin(k * 1.3 * lat - 3 * lon + 2) * 0.3 +
  Math.sin(5 * lon + k * 3 * lat) * 0.2;

const bands =
  (stops: readonly (readonly [number, RGB])[]) =>
  (deg: number): RGB => {
    const i = stops.findIndex(([d]) => d > deg);
    if (i <= 0) return stops[i === 0 ? 0 : stops.length - 1]![1];
    const [d0, a] = stops[i - 1]!;
    const [d1, b] = stops[i]!;
    return lerp(a, b, smooth(d0, d1, deg));
  };

const jupiter = bands([
  [-90, [150, 130, 118]],
  [-55, [186, 164, 145]],
  [-38, [226, 208, 184]],
  [-28, [214, 184, 152]],
  [-22, [168, 104, 70]],
  [-10, [184, 120, 82]],
  [-6, [246, 232, 208]],
  [6, [250, 238, 216]],
  [9, [176, 106, 70]],
  [18, [160, 96, 66]],
  [23, [238, 220, 192]],
  [36, [216, 190, 160]],
  [50, [188, 166, 148]],
  [90, [146, 130, 122]],
]);

const saturn = bands([
  [-90, [176, 156, 116]],
  [-45, [214, 188, 138]],
  [-20, [236, 212, 160]],
  [0, [250, 232, 186]],
  [20, [234, 206, 152]],
  [45, [212, 184, 132]],
  [70, [186, 166, 124]],
  [90, [160, 150, 126]],
]);

const deg = 180 / Math.PI;
type Look = { r: number; glow: RGB; ring?: boolean; meridian?: number; surface: (lat: number, lon: number) => RGB };
const MOON_TINT: RGB = [1.02, 0.98, 0.9];

const LOOKS = {
  Mercury: {
    r: 9,
    glow: [205, 190, 175],
    surface: (a, o) => lerp([150, 138, 128], [214, 200, 184], 0.5 + 0.5 * cloud(a, o, 5)),
  },
  Venus: {
    r: 14,
    glow: [255, 240, 205],
    surface: (a, o) => lerp([255, 228, 176], [255, 250, 232], 0.5 + 0.5 * cloud(a * 1.4, o * 0.4, 4)),
  },
  Mars: {
    r: 13,
    glow: [255, 130, 80],
    surface: (a, o) => {
      const land = lerp([232, 122, 72], [128, 58, 40], smooth(0.12, 0.6, cloud(a + 0.3, o, 3.2)));
      return lerp(land, [255, 246, 238], smooth(66, 74, Math.abs(a * deg)));
    },
  },
  Jupiter: {
    r: 21,
    glow: [255, 222, 180],
    surface: (a, o) => {
      const spot = Math.hypot((a * deg + 21) / 8, (o * deg - 22) / 13);
      return lerp([204, 82, 48], jupiter(a * deg + 2.4 * Math.sin(o * 6) * Math.cos(a * 9)), smooth(0.7, 1.12, spot));
    },
  },
  Saturn: { r: 14, glow: [255, 224, 160], ring: true, surface: (a) => saturn(a * deg) },
  Moon: {
    r: 51,
    glow: [255, 240, 212],
    surface: (a, o) => {
      const { width: w, height: h, data } = moonMap;
      const x = ((((o / (2 * Math.PI) + 0.5) % 1) + 1) % 1) * w;
      const y = Math.min(h - 1.001, Math.max(0, (0.5 - a / Math.PI) * h));
      const x0 = Math.floor(x);
      const y0 = Math.floor(y);
      const pick = (i: number, j: number, c: number) => data[(j * w + ((i + w) % w)) * 4 + c]!;
      const channel = (c: 0 | 1 | 2) => {
        const top = pick(x0, y0, c) * (1 - x + x0) + pick(x0 + 1, y0, c) * (x - x0);
        const low = pick(x0, y0 + 1, c) * (1 - x + x0) + pick(x0 + 1, y0 + 1, c) * (x - x0);
        // More contrast between the seas and the bright land.
        return clamp255(((top * (1 - y + y0) + low * (y - y0)) / 255) ** 1.5 * 400) * MOON_TINT[c];
      };
      return [channel(0), channel(1), channel(2)];
    },
  },
} satisfies Record<string, Look>;

export type Orb = {
  body: keyof typeof LOOKS;
  x: number;
  y: number;
  r: number;
  reach: number;
  picture: HTMLCanvasElement;
  glow: RGB;
  lit: number;
};

const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/** A body as a lit globe: its real phase, its pole the way it really leans, Saturn's rings as open as they were that night. */
export function createOrb(
  body: Orb["body"],
  utc: Date,
  at: Vec3,
  sun: Vec3,
  horizontal: (v: Vec3) => Vec3,
  project: (h: Vec3) => [number, number],
): Orb {
  const look: Look = LOOKS[body];
  const time = MakeTime(utc);
  const [x, y] = project(at);
  /** Which way something lies from here on the picture, y up. */
  const toward = (v: Vec3): [number, number] => {
    const d = dot(at, v);
    const step: Vec3 = [
      at[0] + 0.01 * (v[0] - d * at[0]),
      at[1] + 0.01 * (v[1] - d * at[1]),
      at[2] + 0.01 * (v[2] - d * at[2]),
    ];
    const [qx, qy] = project(step);
    const length = Math.hypot(qx - x, qy - y) || 1;
    return [(qx - x) / length, (y - qy) / length];
  };
  const axis = RotationAxis(Body[body], time);
  const pole = horizontal(unit(axis.ra * 15, axis.dec));
  const [nx, ny] = toward(pole);
  const tilt = Math.asin(-dot(pole, at));
  const N: Vec3 = [Math.cos(tilt) * nx, Math.cos(tilt) * ny, Math.sin(tilt)];
  const E: Vec3 = [ny, -nx, 0];
  const C: Vec3 = [E[1] * N[2] - E[2] * N[1], E[2] * N[0] - E[0] * N[2], E[0] * N[1] - E[1] * N[0]];
  const lit = Illumination(Body[body], time);
  const phase = lit.phase_angle / deg;
  const [sx, sy] = toward(sun);
  const L: Vec3 = [Math.sin(phase) * sx, Math.sin(phase) * sy, Math.cos(phase)];
  const meridian = body === "Moon" ? Libration(time).elon / deg : 0;
  const reach = look.ring ? 2.35 : 1.06;
  /** Pixels per radius: enough for the small maps too, which show these larger. */
  const fine = body === "Moon" ? 130 : 64;
  const size = Math.ceil(fine * reach) * 2;
  const picture = document.createElement("canvas");
  picture.width = picture.height = size;
  const g = picture.getContext("2d")!;
  const image = g.createImageData(size, size);
  for (let j = 0; j < size; j++) {
    for (let i = 0; i < size; i++) {
      const px = (i + 0.5 - size / 2) / fine;
      const py = (size / 2 - j - 0.5) / fine;
      const d = Math.hypot(px, py);
      let rgb: RGB = [0, 0, 0];
      let a = clamp255((1 - d) * fine * 255 + 128) / 255;
      const pz = Math.sqrt(Math.max(0, 1 - d * d));
      if (a > 0) {
        const n: Vec3 = [px, py, pz];
        const facing = dot(n, L);
        const surface = look.surface(
          Math.asin(Math.max(-1, Math.min(1, dot(n, N)))),
          Math.atan2(dot(n, E), dot(n, C)) + meridian,
        );
        // The Moon is bright right up to its edge. The planets darken toward theirs.
        const shine =
          body === "Moon"
            ? Math.min(1.15, (1.9 * Math.max(0, facing)) / (Math.max(0, facing) + pz * 0.75 + 0.12))
            : Math.max(0, facing) ** 0.6 * (0.5 + 0.5 * pz) * 1.12;
        const dark: RGB =
          body === "Moon" ? [surface[0] * 0.09 + 10, surface[1] * 0.11 + 15, surface[2] * 0.18 + 32] : [14, 18, 40];
        const dim = 1 - Math.min(1, shine);
        rgb = [
          clamp255(surface[0] * shine + dark[0] * dim),
          clamp255(surface[1] * shine + dark[1] * dim),
          clamp255(surface[2] * shine + dark[2] * dim),
        ];
      }
      if (look.ring) {
        // Edge-on rings would vanish, so they always stay open a sliver.
        const nz = Math.sign(N[2] || 1) * Math.max(0.07, Math.abs(N[2]));
        const z = -(px * N[0] + py * N[1]) / nz;
        const q = Math.hypot(px, py, z);
        if ((d > 1 || z > pz) && q > 1.22 && q < 2.29) {
          const gap = smooth(0, 0.03, Math.abs(q - 1.99) - 0.025);
          const b =
            smooth(1.22, 1.55, q) * (0.55 + 0.45 * gap) * (q > 2.03 ? 0.72 : 1) * (0.94 + 0.06 * Math.sin(q * 60));
          const ringA = smooth(1.22, 1.5, q) * (1 - smooth(2.25, 2.29, q)) * (0.15 + 0.85 * gap);
          rgb = lerp(rgb, [238 * b, 214 * b, 168 * b], ringA);
          a = Math.max(a, ringA);
        }
      }
      image.data.set([rgb[0], rgb[1], rgb[2], a * 255], (j * size + i) * 4);
    }
  }
  g.putImageData(image, 0, 0);
  return { body, x, y, r: look.r, reach: size / 2 / fine, picture, glow: look.glow, lit: lit.phase_fraction };
}

export function drawOrb(g: CanvasRenderingContext2D, { body, x, y, r, reach, picture, glow, lit }: Orb, alpha: number) {
  const moon = body === "Moon";
  const R = r;
  const wide = R * (moon ? 3.4 : 3.2);
  const halo = g.createRadialGradient(x, y, R * 0.8, x, y, wide);
  const strength = moon ? 0.12 + 0.36 * lit : body === "Venus" ? 0.6 : 0.34;
  for (const [at, a] of [
    [0, 1],
    [0.15, 0.55],
    [0.4, 0.2],
    [0.7, 0.05],
    [1, 0],
  ] as const) {
    halo.addColorStop(at, tint(glow, a * strength));
  }
  g.globalAlpha = alpha;
  g.fillStyle = halo;
  g.beginPath();
  g.arc(x, y, wide, 0, 7);
  g.fill();
  g.imageSmoothingQuality = "high";
  g.drawImage(picture, x - R * reach, y - R * reach, 2 * R * reach, 2 * R * reach);
  g.globalAlpha = 1;
}

/** The Milky Way as seen by someone looking at the sky, not on a map. `view` holds right, up and ahead. Black where there is none, to be added as light. */
const DOME = `#version 300 es
precision highp float; in vec2 q; out vec4 o; uniform mat3 turn,view; uniform sampler2D map; uniform float gain; uniform vec4 frame;
void main(){
  vec2 p=(vec2(q.x*.5+.5,.5-q.y*.5)*frame.xy-vec2(frame.x*.5,frame.z))/frame.w; p.y=-p.y;
  float s=dot(p,p); vec3 h=view*(vec3(2.*p,1.-s)/(1.+s));
  vec3 e=h*turn;
  vec2 uv=vec2(.5-atan(e.y,e.x)/6.2831853,.5-asin(clamp(e.z,-1.,1.))/3.1415927);
  vec3 m=(textureLod(map,uv,0.).rgb*2.+textureLod(map,uv+vec2(.0007,.0011),0.).rgb+textureLod(map,uv-vec2(.0008,.0009),0.).rgb)*.25;
  float l=dot(m,vec3(.3,.5,.2));
  float glow=smoothstep(.10,.86,l);
  vec3 band=mix(vec3(.16,.30,.62),mix(vec3(.66,.50,.70),vec3(1.,.86,.66),smoothstep(.55,.9,l)),smoothstep(.3,.68,l));
  float air=smoothstep(.10,.55,h.z);
  float n=fract(sin(dot(gl_FragCoord.xy,vec2(12.9898,78.233)))*43758.5453);
  o=vec4(max(vec3(0.),gain*air*band*(glow*.22+glow*glow*.62)+(n-.5)/200.),1.);
}`;

export function createDome(width: number, height: number, middle: number, zoom: number) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const gl = canvas.getContext("webgl2", { preserveDrawingBuffer: true })!;
  const program = gl.createProgram()!;
  for (const [kind, source] of [
    [gl.VERTEX_SHADER, VERTEX],
    [gl.FRAGMENT_SHADER, DOME],
  ] as const) {
    const shader = gl.createShader(kind)!;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS))
      throw new Error(gl.getShaderInfoLog(shader) ?? "shader error");
    gl.attachShader(program, shader);
  }
  gl.linkProgram(program);
  gl.useProgram(program);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const p = gl.getAttribLocation(program, "p");
  gl.enableVertexAttribArray(p);
  gl.vertexAttribPointer(p, 2, gl.FLOAT, false, 0, 0);
  gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, milky);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  const at = (n: string) => gl.getUniformLocation(program, n);
  const turn = at("turn");
  const view = at("view");
  const gain = at("gain");
  gl.uniform1f(at("over"), 1);
  gl.uniform4f(at("frame"), width, height, middle, 2 * zoom);
  return (horizontal: (v: Vec3) => Vec3, eyes: readonly number[], strength: number) => {
    gl.uniformMatrix3fv(turn, false, [...horizontal([1, 0, 0]), ...horizontal([0, 1, 0]), ...horizontal([0, 0, 1])]);
    gl.uniformMatrix3fv(view, false, eyes);
    gl.uniform1f(gain, strength);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    return canvas;
  };
}

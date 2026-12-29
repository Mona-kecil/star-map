// The soundtrack, written for one person's own nights and played by their own browser. Nothing here is a recording.
export type Score = {
  duration: number;
  grid: number;
  star: { first: number; every: number; title: number };
  stops: { start: number; end: number; days: number; soft: boolean; lit: number[] }[];
};

const RATE = 48000;
const hz = (m: number) => 440 * 2 ** ((m - 69) / 12);

export async function compose(S: Score): Promise<AudioBuffer> {
  const T = S.duration;
  const ctx = new OfflineAudioContext(2, Math.ceil(T * RATE), RATE);
  let seed = 7;
  const rnd = () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
  const wob = (a: number) => (rnd() - 0.5) * 2 * a;

  const out = ctx.createDynamicsCompressor();
  out.threshold.value = -9;
  out.ratio.value = 8;
  out.attack.value = 0.006;
  out.release.value = 0.2;
  out.knee.value = 6;

  const master = ctx.createGain();
  master.gain.setValueAtTime(0, 0);
  master.gain.linearRampToValueAtTime(1, 0.35);
  master.gain.setValueAtTime(1, T - 1.5);
  master.gain.linearRampToValueAtTime(0, T - 0.02);

  const dry = ctx.createGain();
  const send = ctx.createGain();
  const room = ctx.createConvolver();
  const wet = ctx.createGain();
  wet.gain.value = 0.5;
  const n = RATE * 3.4;
  const ir = ctx.createBuffer(2, n, RATE);
  for (let c = 0; c < 2; c++) {
    const d = ir.getChannelData(c);
    let low = 0;
    for (let i = 0; i < n; i++) {
      const x = i / RATE;
      low += (rnd() * 2 - 1 - low) * (0.42 - 0.09 * Math.min(x, 3));
      d[i] = low * Math.exp(-x * 1.8) * Math.min(1, x / 0.02);
    }
  }
  room.buffer = ir;
  send.connect(room).connect(wet).connect(out);
  dry.connect(out);
  out.connect(master).connect(ctx.destination);

  const wave = (a: number[]) => ctx.createPeriodicWave(new Float32Array(a.length + 1), new Float32Array([0, ...a]));
  const felt = wave([1, 0.42, 0.2, 0.09, 0.05, 0.02, 0.01]);
  const string = wave([1, 0.24, 0.1, 0.055, 0.034, 0.02]);
  const pan = (p: number, to: AudioNode[]) => {
    const x = ctx.createStereoPanner();
    x.pan.value = p;
    to.forEach((target) => x.connect(target));
    return x;
  };

  function key(t: number, m: number, v: number, long = 4.2) {
    const at = Math.max(0, t);
    const p = pan(Math.max(-0.5, Math.min(0.5, (m - 66) / 40)), [dry, send]);
    const g = ctx.createGain();
    const f = ctx.createBiquadFilter();
    const o = ctx.createOscillator();
    o.setPeriodicWave(felt);
    o.frequency.value = hz(m);
    f.type = "lowpass";
    f.frequency.setValueAtTime(Math.min(9000, hz(m) * (3 + 14 * v)), at);
    f.frequency.exponentialRampToValueAtTime(Math.max(180, hz(m) * 1.5), at + 1.6);
    g.gain.setValueAtTime(0, at);
    g.gain.linearRampToValueAtTime(v, at + 0.007);
    g.gain.setTargetAtTime(v * 0.42, at + 0.007, 0.16);
    g.gain.setTargetAtTime(0, at + 0.45, 0.85 - (m - 60) * 0.008);
    o.connect(f).connect(g).connect(p);
    o.start(at);
    o.stop(at + long);
  }

  function bell(t: number, m: number, v: number, p = 0) {
    const to = pan(p, [dry, send]);
    for (const [k, a, d] of [
      [1, 1, 0.9],
      [2, 0.3, 0.5],
      [3.01, 0.15, 0.3],
      [5.4, 0.05, 0.14],
    ] as const) {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.frequency.value = hz(m) * k;
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(v * a * 0.8, t + 0.004);
      g.gain.setTargetAtTime(0, t + 0.004, d);
      o.connect(g).connect(to);
      o.start(t);
      o.stop(t + 4.5);
    }
  }

  function strings(t0: number, t1: number, notes: number[], a: number, b: number, rise = 1.2, fall = 1.6) {
    const start = Math.max(0, t0);
    const g = ctx.createGain();
    const fadeIn = Math.min(rise, (t1 - start) * 0.6);
    g.gain.setValueAtTime(0, start);
    g.gain.linearRampToValueAtTime(a, start + fadeIn);
    g.gain.linearRampToValueAtTime(b, t1);
    g.gain.linearRampToValueAtTime(0, t1 + fall);
    g.connect(dry);
    g.connect(send);
    for (const m of notes) {
      for (const [cents, p] of [
        [-7, -0.7],
        [5, 0.6],
        [0, 0],
      ] as const) {
        const o = ctx.createOscillator();
        o.setPeriodicWave(string);
        o.frequency.value = hz(m);
        o.detune.value = cents;
        const q = pan(p, [g]);
        o.connect(q);
        o.start(start);
        o.stop(Math.min(T, t1 + fall));
      }
    }
  }

  const hiss = ctx.createBuffer(2, RATE * 6, RATE);
  for (let c = 0; c < 2; c++) {
    const d = hiss.getChannelData(c);
    for (let i = 0; i < d.length; i++) d[i] = rnd() * 2 - 1;
  }

  function air(t0: number, t1: number, from: number, to: number, q: number, shape: [number, number][]) {
    const start = Math.max(0, t0);
    const s = ctx.createBufferSource();
    const f = ctx.createBiquadFilter();
    const g = ctx.createGain();
    s.buffer = hiss;
    s.loop = true;
    f.type = "bandpass";
    f.Q.value = q;
    f.frequency.setValueAtTime(from, start);
    f.frequency.exponentialRampToValueAtTime(to, t1);
    g.gain.setValueAtTime(0, start);
    for (const [p, v] of shape) g.gain.linearRampToValueAtTime(v, start + (t1 - start) * p);
    s.connect(f).connect(g).connect(out);
    s.start(start);
    s.stop(Math.min(T, t1 + 0.05));
  }

  const sweep = (a: number, b: number) =>
    air(a - 0.15, b + 0.3, 420, 900, 0.6, [
      [0.5, 0.045],
      [1, 0],
    ]);

  // The lake at night: water that breathes, crickets far away.
  const breath: [number, number][] = [];
  for (let k = 1; k <= 20; k++) breath.push([k / 20, k === 20 ? 0 : 0.011 + 0.008 * Math.sin(k * 1.9)]);
  air(0, T, 380, 420, 0.5, breath);

  for (let c = 0; c < 4; c++) {
    for (let t = 0.4 + c * 0.77; t < T - 3; t += 1.4 + rnd() * 2.6) {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      const p = pan([-0.8, 0.7, -0.3, 0.4][c]!, [out]);
      o.frequency.value = 4100 + c * 230;
      g.gain.setValueAtTime(0, t);
      for (let k = 0; k < 7; k++) {
        g.gain.linearRampToValueAtTime(0.004 * Math.sin((Math.PI * (k + 1)) / 8), t + k * 0.06 + 0.02);
        g.gain.linearRampToValueAtTime(0, t + k * 0.06 + 0.045);
      }
      o.connect(g).connect(p);
      o.start(t);
      o.stop(t + 0.5);
    }
  }

  const ST = S.stops;
  const G = T - S.grid;
  const first = ST[0]!;
  strings(0.1, first.start - 0.2, [45, 57, 64], 0.012, 0.03);
  key(0.15, 81, 0.16);
  key(0.7, 76, 0.1);
  const walk = [76, 74, 72, 69, 67, 64, 62, 60, 57, 55];
  const a = 1.25;
  const b = first.start - 0.35;
  walk.forEach((m, k) => key(a + (b - a) * (k / (walk.length - 1)) ** 0.92, m, 0.17 + 0.05 * (k % 2)));
  sweep(1.2, first.start);

  const CH = {
    home: [48, 55, 64, 67],
    warm: [41, 57, 60, 64],
    up: [43, 59, 62, 67],
    soft: [40, 55, 59, 64],
  };
  const plan: [keyof typeof CH, keyof typeof CH, number[]][] = [
    ["home", "warm", [72, 76, 79, 76, 74, 72]],
    ["warm", "up", [69, 72, 76, 79, 77, 74]],
    ["home", "soft", [67, 72, 71, 67, 64, 62]],
    ["warm", "up", [69, 72, 74, 76, 79, 83]],
  ];

  ST.forEach((s, i) => {
    const t0 = s.start;
    const t1 = s.end;
    const L = t1 - t0;
    if (i) sweep(ST[i - 1]!.end, t0);
    if (s.soft) {
      // The hard night: almost everything stops, then comes back a little.
      strings(t0 - 0.3, t0 + L * 0.42, [45, 52], 0.034, 0.012);
      strings(t0 + L * 0.55, t1, [41, 48, 57], 0.008, 0.036);
      for (const [p, m, v] of [
        [0.02, 64, 0.2],
        [0.13, 60, 0.17],
        [0.26, 57, 0.14],
        [0.46, 52, 0.12],
        [0.64, 57, 0.13],
        [0.76, 60, 0.17],
        [0.87, 64, 0.21],
      ] as const) {
        key(t0 + L * p, m, v);
      }
      key(t0, 33, 0.16);
      key(t0 + L * 0.62, 41, 0.17);
    } else if (i === ST.length - 1) {
      strings(t0 - 0.2, t0 + L / 2, [41, 57, 60, 64], 0.026, 0.036);
      strings(t0 + L / 2 - 0.2, t1, [43, 55, 62, 67], 0.036, 0.052);
      for (let k = 0; k < 16; k++) {
        const seq = k < 8 ? [53, 60, 64, 67, 72, 67, 64, 60] : [55, 62, 67, 71, 74, 71, 67, 62];
        key(t0 + (L * k) / 16 + wob(0.008), seq[k % 8]!, 0.13 + 0.006 * k);
      }
      bell(t0 + 0.35, 88, 0.1, 0.3);
      bell(t0 + 0.95, 91, 0.07, -0.3);
      key(t0, 41, 0.2);
      key(t0 + L / 2, 43, 0.22);
    } else {
      const [A, B, tune] = plan[i % 4]!;
      strings(t0 - 0.25, t0 + L / 2, CH[A].slice(0, 3), 0.02, 0.028);
      strings(t0 + L / 2 - 0.2, t1, CH[B].slice(0, 3), 0.024, 0.02);
      key(t0, CH[A][0]!, 0.2);
      key(t0 + L / 2, CH[B][0]!, 0.18);
      for (let k = 0; k < 8; k++) {
        key(t0 + (L * k) / 8 + wob(0.009), (k < 4 ? CH[A] : CH[B])[[1, 2, 3, 2][k % 4]!]!, 0.11);
      }
      tune.forEach((m, k) =>
        key(t0 + 0.12 + L * [0, 0.17, 0.33, 0.5, 0.67, 0.8][k]! + wob(0.01), m, [0.25, 0.21, 0.26, 0.2, 0.2, 0.16][k]!),
      );
    }
  });

  // The last picture: a note for every star, then home.
  const land = G + S.star.title;
  air(G, land + 0.35, 1600, 5200, 0.5, [
    [0.5, 0.006],
    [0.88, 0.05],
    [1, 0],
  ]);
  strings(G - 0.2, land, [41, 48, 57, 60], 0.034, 0.06, 0.8, 0.7);
  strings(G + S.star.title / 2, land, [65, 69, 72], 0.008, 0.045, 0.8, 0.7);
  ST.forEach((_, i) => {
    const m = [60, 64, 67, 69, 72, 76, 79, 81, 84][Math.min(i, 8)]!;
    const t = G + S.star.first + i * S.star.every + 0.18;
    bell(t, m + 12, 0.13 + 0.012 * i, i % 2 ? -0.4 : 0.4);
    key(t, m, 0.2 + 0.015 * i);
  });
  key(G, 41, 0.24);
  key(G + S.star.title * 0.55, 43, 0.25);
  key(G + S.star.title * 0.78, 55, 0.2);
  strings(land - 0.12, T - 1.4, [36, 48, 55, 60, 64, 67, 72], 0.042, 0.016, 0.25, 1.3);
  (
    [
      [36, 0.24],
      [48, 0.19],
      [60, 0.18],
      [64, 0.17],
      [67, 0.17],
      [72, 0.2],
      [76, 0.17],
    ] as const
  ).forEach(([m, v]) => key(land + (m - 36) / 800, m, v, 5.4));
  bell(land, 84, 0.1);
  bell(land + 0.5, 91, 0.09, 0.4);
  for (const [d, m, v] of [
    [1.15, 79, 0.26],
    [1.75, 76, 0.21],
    [2.35, 74, 0.2],
    [3, 72, 0.24],
  ] as const) {
    key(land + d, m, v);
  }
  bell(land + 3.05, 96, 0.05, -0.3);

  const made = await ctx.startRendering();
  let peak = 0;
  let sum = 0;
  let len = 0;
  for (let c = 0; c < 2; c++) {
    for (const x of made.getChannelData(c)) {
      peak = Math.max(peak, Math.abs(x));
      sum += x * x;
      len++;
    }
  }
  // Loud enough for a phone speaker, never clipping.
  const rms = Math.sqrt(sum / Math.max(1, len));
  const gain = peak > 0 && rms > 0 ? Math.min(0.86 / peak, 0.13 / rms) : 1;
  for (let c = 0; c < 2; c++) {
    const d = made.getChannelData(c);
    for (let i = 0; i < d.length; i++) d[i]! *= gain;
  }
  return made;
}

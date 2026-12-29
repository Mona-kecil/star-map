type Graphics = CanvasRenderingContext2D;

function sheet(w: number, h: number) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return c.getContext("2d")!;
}

function gradient(g: Graphics, x: number, y: number, u: number, v: number, ...colors: string[]) {
  const fill = g.createLinearGradient(x, y, u, v);
  colors.forEach((c, i) => fill.addColorStop(i / (colors.length - 1), c));
  return fill;
}

/** One person alone, leaning back on their hands to look up. */
export function solo() {
  const g = sheet(660, 510);
  g.scale(3, 3);
  g.translate(110, 155);
  g.lineJoin = g.lineCap = "round";
  const path = (d: string, fill: string | CanvasGradient, rim?: string, w = 1) => {
    const p = new Path2D(d);
    g.fillStyle = fill;
    g.fill(p);
    if (rim) {
      g.lineWidth = w;
      g.strokeStyle = rim;
      g.stroke(p);
    }
  };
  const light = "#ffe2ab";
  const shade = "#060c1b";
  // Arms, straight down to the boards behind.
  path(
    "M-44 -78 Q-60 -70 -65 -44 L-80 -9 Q-91 -5 -90 1 L-66 1 Q-60 -4 -55 -22 L-42 -52Z",
    gradient(g, -80, -40, -48, -36, "#8a5648", "#1a1626", shade),
    "#c98a63",
    0.9,
  );
  path(
    "M14 -78 Q31 -70 36 -44 L51 -9 Q62 -5 61 1 L36 1 Q31 -4 26 -22 L12 -52Z",
    gradient(g, 12, -44, 48, -36, shade, "#3a2230", "#d98a52"),
    light,
    1.3,
  );
  // Bunched sleeves, fingertips on the lip of the dock.
  path("M-79 -13 L-68 -9 L-70 -3 L-82 -5 Z M36 -9 L49 -14 L52 -7 L38 -3Z", "#281d28", "#9a5f43", 0.75);
  path(
    "M-81 -6 L-85 -4 Q-94 -3 -97 1 L-92 1 L-90 0 L-91 2 L-78 2 L-72 -4 Z M42 -4 L46 2 L59 3 L58 1 L65 2 Q62 -2 56 -3 L51 -7Z",
    gradient(g, -35, 0, 64, -1, "#110e1e", "#513035", "#965240"),
    "#d79763",
    0.72,
  );
  path(
    "M24 -52 L35 -45 L29 -46 L36 -41 L26 -44 L32 -39 L24 -40 L27 -24 L18 -45Z M-63 -40 L-50 -48 L-57 -37 L-54 -38 L-63 -27 L-58 -37Z",
    "#0d0e1da8",
  );
  // The hoodie, with the light coming from the lake on the right.
  path(
    "M-53 1 Q-57 -26 -51 -52 Q-50 -76 -33 -83 L-15 -87 L4 -83 Q20 -76 22 -52 Q29 -26 25 1 Q-14 7 -53 1Z",
    gradient(g, -56, -40, 28, -48, "#2a1f30", "#0e1222", "#141527", "#33202c", "#b9683f"),
    "#e0a271",
    1.1,
  );
  path(
    "M-51 -54 Q-44 -20 -33 -12 L-43 -30 L-36 -24 L-32 -13 L-14 -7 L-50 -11 Q-58 -16 -50 -18 L-53 -21 L-47 -26Z M-22 -41 Q-14 -14 -9 -12 L-19 -20Z M-48 -53 Q-25 -33 6 -47 L16 -56 L4 -62Z",
    "#070d1bb7",
  );
  path(
    "M13 -54 Q13 -25 4 -13 L14 -22 L8 -12 L23 -21 L15 -19 L19 -28 L16 -27Z M-48 -17 L-26 -11 L-41 -12Z",
    "#995d45a0",
  );
  path("M-50 -9 Q-14 -2 24 -9 L25 1 Q-14 7 -53 1Z", "#0b0f1e", "#5a3640", 0.7);
  // The hood lies folded on the back.
  path(
    "M-41 -80 Q-45 -62 -28 -54 Q-14 -47 1 -54 Q16 -61 11 -80 Q2 -92 -15 -92 Q-33 -92 -41 -80Z",
    gradient(g, -42, -70, 14, -72, "#2b2030", "#10131f", "#2c1d2a", "#c0703f"),
    "#a8694c",
    0.9,
  );
  path("M-33 -78 Q-15 -62 4 -78 Q-2 -87 -15 -87 Q-28 -87 -33 -78Z", shade);
  // Head tilted up a little, with messy short hair.
  path("M-23 -96 L-23 -82 Q-15 -76 -7 -82 L-6 -97Z", gradient(g, -24, 0, -5, 0, "#1a1420", "#7d4a37"));
  path("M-39 -79 Q-44 -55 -21 -52 Q-4 -49 9 -64 C-8 -57 -30 -65 -33 -71 L-28 -64Z", "#2e212bee", "#c47e56", 0.52);
  path("M-37 -70 Q-30 -58 -3 -58 Q-18 -57 -25 -59Z M-6 -62 L10 -71 L6 -63Z", "#985d4391");
  g.save();
  g.translate(-14, -88);
  g.rotate(0.16);
  g.translate(14, 88);
  const hair = gradient(g, -38, -118, 10, -108, "#241a28", "#0d0e1b", "#14111e", "#5b3130");
  path("M-34 -108 Q-37 -101 -33 -99 L-30 -103Z M4 -108 Q8 -103 3 -98 L0 -103Z", "#a05f43", light, 0.6);
  path(
    "M-31 -96 Q-38 -106 -36 -118 Q-39 -124 -33 -126 Q-31 -135 -23 -135 Q-20 -140 -13 -137 Q-6 -141 -2 -134 Q6 -133 5 -125 Q10 -119 6 -112 Q8 -102 1 -95 Q-1 -89 -7 -91 Q-11 -86 -15 -90 Q-20 -86 -23 -91 Q-29 -90 -31 -96Z",
    hair,
    "#5d3d3a",
    0.8,
  );
  g.strokeStyle = light;
  g.lineWidth = 1.4;
  g.stroke(new Path2D("M-13 -137 Q-6 -141 -2 -134 Q6 -133 5 -125 Q10 -119 6 -112 Q8 -102 1 -95"));
  // A few loose strands, and light only where the lake reaches.
  g.lineWidth = 0.7;
  for (const [d, c] of [
    ["M-26 -131 Q-33 -118 -31 -104", "#3a2833"],
    ["M-19 -135 Q-25 -119 -22 -98", "#33232f"],
    ["M-10 -135 Q-9 -117 -13 -96", "#3a2630"],
    ["M-3 -132 Q2 -117 -4 -99", "#6b3f37"],
    ["M2 -127 Q6 -115 1 -101", "#a8654a"],
    ["M4 -122 Q8 -112 4 -104", "#e3a56a"],
    ["M-22 -136 Q-27 -142 -31 -139", "#8a5a48"],
    ["M-7 -138 Q-3 -144 3 -141", "#e3a56a"],
    ["M4 -130 Q11 -132 12 -127", "#ffe2ab"],
  ] as const) {
    g.strokeStyle = c;
    g.stroke(new Path2D(d));
  }
  path(
    "M-36 -108 Q-41 -114 -35 -126 L-36 -121 Q-33 -137 -24 -134 L-29 -131 Q-24 -138 -13 -138 Q-18 -143 -27 -142 Q-16 -147 -4 -135 Q-12 -145 -20 -145 Q-11 -146 0 -133 Q9 -131 10 -122 L6 -124 Q12 -111 3 -104 Q5 -116 -4 -124 L-6 -117 L-12 -129 Q-22 -128 -28 -121 L-26 -128Z",
    hair,
  );
  path("M-30 -96 Q-23 -89 -24 -84 L-20 -90 L-16 -86 L-16 -90 L-11 -85 L-12 -90 L-4 -88 L4 -101 L-15 -96Z", "#100e19");
  for (let i = 0; i < 12; i++) {
    const x = 7 - i * 3.4;
    const h = -128 - Math.sin(i * 0.3) * 10;
    g.lineWidth = 0.42 + 0.32 * Math.cos(i * 2.8);
    g.strokeStyle = i < 7 ? "#ffca84" : "#b37a5c94";
    g.beginPath();
    g.moveTo(x, h + 2);
    g.bezierCurveTo(x - 5, h - 4, x - 7, h - 4 - (i % 4), x - 14, h - 4 + (i % 5));
    g.stroke();
  }
  g.restore();
  path("M-43 1 Q-24 -2 8 0 L36 2 L35 4 L-56 4Z", shade);
  return g.canvas;
}

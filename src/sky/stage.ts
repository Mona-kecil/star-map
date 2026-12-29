// A small 3D stage: flat pictures standing at different depths in front of one camera, with haze, focus and soft shadows.
export const W = 1080;
export const H = 1920;
/** Distance from the camera to the plane where one unit is one pixel. */
export const F = 1600;

const VERTEX = `#version 300 es
in vec2 a; out vec2 v; uniform vec3 at,cam; uniform vec2 look; uniform vec2 size; uniform mat3 turn; uniform float lift;
void main(){ v=a; vec3 p=at+turn*vec3(a*size,lift); float d=p.z-cam.z+${F}.;
  gl_Position=vec4(((p.x-540.-cam.x-look.x)*${F}.+look.x*d)/540., -((p.y-960.-cam.y-look.y)*${F}.+look.y*d)/960., 0., d); }`;
const FRAGMENT = `#version 300 es
precision highp float; in vec2 v; out vec4 o;
uniform sampler2D tex; uniform int kind; uniform float alpha,soft,span,edge; uniform vec4 fog; uniform vec4 color; uniform vec3 hole;
float hash(vec2 p){
   vec3 p3=fract(vec3(p.xyx)*.1031);
   p3+=dot(p3,p3.yzx+33.33);
   return fract((p3.x+p3.y)*p3.z);
}
float noise(vec2 x){
   vec2 i=floor(x), f=fract(x);
   f=f*f*(3.-2.*f);
   return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1)),f.x),f.y);
}
void main(){
  vec4 c; float r=length(v);
  if(kind==0){
    vec2 uv=v*.5+.5;
    if(soft<=0.) c=texture(tex,uv);
    else { float lod=max(0.,log2(soft*span/2.2)); c=vec4(0.); float jitter=fract(sin(dot(gl_FragCoord.xy,vec2(12.98,78.23)))*43758.5)*6.28;
      for(int i=0;i<24;i++){ float k=float(i)+.5; float q=sqrt(k/24.)*soft; float t=k*2.399963+jitter; c+=textureLod(tex,uv+q*vec2(cos(t),sin(t)),lod); } c/=24.; }
  } else if(kind==1){ float g=max(0.,1.-r); c=vec4(color.rgb,1.)*(color.a*g*g*(.35+.65*g)); }
  else if(kind==3){
    vec2 uv=v*.5+.5;
    vec2 xy=uv*vec2(1080.,1920.);
    float d=max(0.,xy.y-1606.);
    float water=smoothstep(0.,12.,d);
    float t=edge;
    vec2 p=vec2(xy.x*.064,log(1.+d*.007)*148.);
    float n=noise(p+vec2(1.3*sin(t),1.8*cos(t))) - .5;
    float j=noise(p*2.17+vec2(1.17*sin(2.*t),1.3*cos(2.*t)))-.5;
    float w=n+.51*j+.19*(noise(p*5.1+vec2(cos(3.*t),sin(3.*t)))-.5);
    float a=d*.004+1.;
    vec2 delta=vec2(4.*w,1.42*n+.68*j)*a*water;
    c=texture(tex,uv+delta/vec2(1080.,1920.));
    c.rgb*=mix(vec3(.91,.975,1.11),vec3(.86,.925,1.16),water);
    float mist=exp(-pow(abs(xy.y-1593.)/28.,2.));
    float haze=exp(-pow(abs(xy.x-531.)/308.,2.));
    c.rgb+=vec3(.328,.185,.132)*mist*(.31+haze)*c.a;
    float sun=exp(-pow(abs(xy.x-498.)/209.,2.)-pow(abs(xy.y-1588.)/52.,2.));
    c.rgb+=vec3(.35,.162,.064)*sun*c.a;
    c.rgb+=vec3(.082,.059,.056)*smoothstep(0.,.5,sun)*c.a;
    float grain=noise(xy*vec2(.27,.42))-.5;
    c.rgb+=.018*c.a*grain;
    float glow=exp(-abs(xy.x-548.+w*a*71.)/132.);
    c.rgb+=vec3(.285,.14,.067)*water*glow*(1.16-w)*exp(-d*.006);
    float lane=abs(gl_FragCoord.x-color.x+54.*w*a);
    float band=exp(-lane/(30.+.14*d))*exp(-d*.0024);
    float flash=smoothstep(.2,.52,w)*.9+smoothstep(-.02,.07,w)*(1.-smoothstep(.08,.15,w))*.4;
    c.rgb+=color.y*water*band*(.18+flash*.83)*vec3(1.,.878,.708);
    c.rgb+=water*vec3(.114,.079,.08)*smoothstep(.11,.51,w)*(glow+.31);
  }
  else { float g=1.-smoothstep(1.-edge,1.,r); c=vec4(color.rgb,1.)*(color.a*g*(.72+.28*smoothstep(.3,.95,r))); }
  if(kind==0&&edge>0.) c*=1.-smoothstep(edge-2.2*soft-1.5*fwidth(r),edge,r);
  if(hole.z>0.){ float d=distance(gl_FragCoord.xy,hole.xy); c*=1.-smoothstep(hole.z-1.,hole.z+1.,d); }
  c.rgb=mix(c.rgb*color.rgb*(kind==0?1.:0.)+c.rgb*(kind==0?0.:1.),fog.rgb*c.a,fog.a);
  o=c*alpha;
}`;

export type Vec = readonly [number, number, number];
export type Picture = { texture: WebGLTexture; width: number; height: number; mips: boolean };
type Quad = {
  at: Vec;
  size: readonly [number, number];
  /** Turned around the upright axis, the level axis and in its own plane, in radians. */
  turn?: Vec;
  /** Moved along the way it faces, away from the camera. */
  lift?: number;
  alpha?: number;
  /** Blur radius as a share of the picture. */
  soft?: number;
  haze?: number;
  light?: Vec;
  round?: number;
  hole?: Vec;
  add?: boolean;
};

function sourceSize(source: TexImageSource): [number, number] {
  if ("naturalWidth" in source && source.naturalWidth) return [source.naturalWidth, source.naturalHeight];
  if ("videoWidth" in source) return [source.videoWidth, source.videoHeight];
  if ("displayWidth" in source) return [source.displayWidth, source.displayHeight];
  if ("width" in source && typeof source.width === "number" && typeof source.height === "number") {
    return [source.width, source.height];
  }
  return [1, 1];
}

export function createStage(transparent = false) {
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const gl = canvas.getContext("webgl2", {
    preserveDrawingBuffer: true,
    premultipliedAlpha: true,
    alpha: transparent,
    antialias: true,
  })!;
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
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
  const a = gl.getAttribLocation(program, "a");
  gl.enableVertexAttribArray(a);
  gl.vertexAttribPointer(a, 2, gl.FLOAT, false, 0, 0);
  gl.enable(gl.BLEND);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
  const uniform = (name: string) => gl.getUniformLocation(program, name);
  const u = {
    at: uniform("at"),
    cam: uniform("cam"),
    look: uniform("look"),
    size: uniform("size"),
    turn: uniform("turn"),
    lift: uniform("lift"),
    kind: uniform("kind"),
    alpha: uniform("alpha"),
    soft: uniform("soft"),
    span: uniform("span"),
    edge: uniform("edge"),
    fog: uniform("fog"),
    color: uniform("color"),
    hole: uniform("hole"),
  };
  /** Where the camera stands. `look` steps aside while it keeps facing the window, which is what makes depth visible. Read when things are placed and drawn. */
  const cam = { x: 0, y: 0, z: 0, lookX: 0, lookY: 0 };
  /** What far things fade into. */
  const HAZE: Vec = [0.33, 0.27, 0.47];

  const turned = ([ry, rx, rz]: Vec) => {
    const [cy, sy, cx, sx, cz, sz] = [
      Math.cos(ry),
      Math.sin(ry),
      Math.cos(rx),
      Math.sin(rx),
      Math.cos(rz),
      Math.sin(rz),
    ];
    // Columns of Ry * Rx * Rz.
    return [
      cy * cz + sy * sx * sz,
      cx * sz,
      -sy * cz + cy * sx * sz,
      -cy * sz + sy * sx * cz,
      cx * cz,
      sy * sz + cy * sx * cz,
      sy * cx,
      -sx,
      cy * cx,
    ];
  };
  const draw = (kind: number, color: readonly number[], picture: Picture | null, q: Quad, edge: number) => {
    if ((q.alpha ?? 1) <= 0.002 || q.at[2] - cam.z + F < 60) return;
    gl.blendFunc(gl.ONE, q.add ? gl.ONE : gl.ONE_MINUS_SRC_ALPHA);
    if (picture) gl.bindTexture(gl.TEXTURE_2D, picture.texture);
    gl.uniform3f(u.at, ...q.at);
    gl.uniform3f(u.cam, cam.x, cam.y, cam.z);
    gl.uniform2f(u.look, cam.lookX, cam.lookY);
    gl.uniform2f(u.size, ...q.size);
    gl.uniformMatrix3fv(u.turn, false, turned(q.turn ?? [0, 0, 0]));
    gl.uniform1f(u.lift, q.lift ?? 0);
    gl.uniform1i(u.kind, kind);
    gl.uniform1f(u.alpha, q.alpha ?? 1);
    gl.uniform1f(u.soft, picture?.mips ? (q.soft ?? 0) : 0);
    gl.uniform1f(u.span, picture?.width ?? 1);
    gl.uniform1f(u.edge, edge);
    gl.uniform4f(u.fog, ...HAZE, q.haze ?? 0);
    gl.uniform4f(u.color, color[0]!, color[1]!, color[2]!, color[3] ?? 1);
    const h = q.hole ?? [0, 0, 0];
    gl.uniform3f(u.hole, h[0], H - h[1], h[2]);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  };
  return {
    canvas,
    clear() {
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
    },
    water: (pic: Picture, q: Quad, t: number, mx: number, power: number) => draw(3, [mx, power, 1], pic, q, t),
    cam,
    /** Where a spot at some depth shows up on screen, and how large one unit is there. */
    seen([x, y, z]: Vec): Vec {
      const k = F / (z - cam.z + F);
      return [
        540 + (x - 540 - cam.x - cam.lookX) * k + cam.lookX,
        960 + (y - 960 - cam.y - cam.lookY) * k + cam.lookY,
        k,
      ];
    },
    picture(source: TexImageSource, mips = true): Picture {
      const texture = gl.createTexture()!;
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
      if (mips) gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, mips ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      const [width, height] = sourceSize(source);
      return { texture, width, height, mips };
    },
    update(picture: Picture, source: TexImageSource) {
      gl.bindTexture(gl.TEXTURE_2D, picture.texture);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
      if (picture.mips) gl.generateMipmap(gl.TEXTURE_2D);
    },
    show: (picture: Picture, q: Quad) => draw(0, q.light ?? [1, 1, 1], picture, q, q.round ?? 0),
    glow: (color: readonly [number, number, number, number], q: Quad) => draw(1, color, null, q, 0),
    /** A point of light that is out of focus: a soft-edged disc. */
    bokeh: (color: readonly [number, number, number, number], q: Quad, edge: number) => draw(2, color, null, q, edge),
  };
}

/** The spot at depth `z` that shows at a place on screen when the camera stands at `from`. Sizes there grow by the same factor. */
export const put = (sx: number, sy: number, z: number, from = { x: 0, y: 0, z: 0 }): { at: Vec; k: number } => {
  const k = (z - from.z + F) / F;
  return { at: [540 + from.x + (sx - 540) * k, 960 + from.y + (sy - 960) * k, z], k };
};

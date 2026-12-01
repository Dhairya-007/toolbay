import { useEffect, useRef, useState } from "react";
import { prefersReducedMotion, useIdle } from "../lib/motion.ts";
import { resolvedTheme } from "../lib/theme.ts";

/**
 * The hero's particle flow field.
 *
 * Forty thousand points streaming along invisible currents, simulated entirely
 * on the GPU with WebGL2 transform feedback: the vertex shader reads each
 * particle's position, advances it along the flow, writes the new position
 * back into a buffer, and rasterises it - all in one pass, with no data ever
 * crossing back to JavaScript. Doing this on the CPU would cap out around five
 * thousand particles; this runs forty thousand without touching the main
 * thread.
 *
 * The trails are not drawn. Each frame paints a nearly-transparent sheet of
 * the page colour over the previous one instead of clearing, so older
 * positions decay rather than vanish. That is what turns forty thousand dots
 * into forty thousand streaks.
 *
 * Colour comes from the page's own tokens, so the field inverts correctly with
 * the theme: luminous strokes on a dark ground, ink strokes on paper.
 *
 * It is never load-bearing. It mounts only after the browser is idle, so the
 * H1 stays the LCP element; it pauses off-screen and on a hidden tab; and it
 * is skipped entirely under reduced motion, on coarse pointers, on narrow
 * windows, and wherever WebGL2 is missing. The CSS gradient behind it is a
 * finished state, not a placeholder.
 */

const COUNT = 40000;

/* ----------------------------------------------------------- simulate+draw */

const SIM_VERT = `#version 300 es
precision highp float;

in vec4 aData;   // xyz position, w life
in vec2 aSeed;

out vec4 vData;  // captured by transform feedback

uniform float uTime;
uniform float uDelta;
uniform vec2  uMouse;
uniform float uScroll;
uniform float uAspect;
uniform float uDpr;

out float vSpeed;
out float vDepth;

mat2 rot(float a){ float c = cos(a), s = sin(a); return mat2(c, -s, s, c); }

float hash(vec2 p){
  return fract(sin(dot(p, vec2(41.37, 289.11))) * 43758.5453);
}

/**
 * The current.
 *
 * Two octaves of a trigonometric field rather than sampled curl noise. A true
 * curl needs six noise evaluations per particle per frame - 240,000 of them at
 * this count - and this reads the same at a fraction of the cost: each
 * component is driven by the *other* axes, which is what produces swirling
 * rather than a uniform drift.
 */
vec3 flow(vec3 p, float t){
  vec3 a = vec3(
    sin(p.y * 1.35 + t * 0.42) + cos(p.z * 0.92 - t * 0.31),
    sin(p.z * 1.12 - t * 0.37) + cos(p.x * 1.41 + t * 0.26),
    sin(p.x * 1.21 + t * 0.33) + cos(p.y * 1.04 - t * 0.44)
  );
  vec3 b = vec3(
    sin(p.z * 2.7 - t * 0.6),
    sin(p.x * 2.5 + t * 0.7),
    sin(p.y * 2.9 - t * 0.5)
  );
  return a + b * 0.28;
}

void main(){
  vec3 pos  = aData.xyz;
  float life = aData.w;

  float dt = min(uDelta, 0.05);

  vec3 vel = flow(pos, uTime) * 0.30;

  // The pointer pushes the field aside. Falls off sharply so it reads as a
  // local disturbance rather than dragging the whole scene around.
  vec3 m = vec3(uMouse * vec2(2.2, 1.4), 0.0);
  vec3 away = pos - m;
  float d2 = dot(away, away) + 0.08;
  vel += normalize(away + 1e-5) * (0.42 / d2) * smoothstep(2.4, 0.0, length(away));

  // A slow drift toward the viewer, nudged by scroll.
  vel.z -= 0.20 + uScroll * 0.9;

  pos  += vel * dt;
  life -= dt * (0.16 + hash(aSeed) * 0.14);

  // Respawn exhausted or escaped particles from their seed, so the field
  // stays evenly populated instead of draining into the attractors.
  bool gone = life <= 0.0 || pos.z < -2.2 || length(pos.xy) > 4.2;
  if (gone){
    float h1 = hash(aSeed + floor(uTime * 0.37));
    float h2 = hash(aSeed.yx + floor(uTime * 0.37) + 13.1);
    float h3 = hash(aSeed + floor(uTime * 0.37) + 71.7);
    pos  = vec3((h1 - 0.5) * 6.4, (h2 - 0.5) * 3.8, 1.6 + h3 * 2.6);
    life = 0.6 + h3 * 0.7;
  }

  vData = vec4(pos, life);

  // Project. A hand-rolled perspective divide: there is one object and no
  // camera to speak of, so a full matrix pipeline would be ceremony.
  vec3 q = pos;
  q.xz *= rot(uTime * 0.035);
  float z = q.z + 2.55;
  vec2 proj = q.xy * (1.75 / max(z, 0.12));
  proj.x /= uAspect;

  gl_Position  = vec4(proj, 0.0, 1.0);
  gl_PointSize = clamp((2.1 / max(z, 0.12)) * uDpr, 0.7, 4.5);

  vSpeed = clamp(length(vel) * 0.42, 0.0, 1.0);
  // Fade in on spawn and out on death, so nothing pops.
  vDepth = smoothstep(0.0, 0.25, life) * smoothstep(4.3, 1.2, z);
}`;

const SIM_FRAG = `#version 300 es
precision highp float;

in float vSpeed;
in float vDepth;
out vec4 outColor;

uniform vec3  uInk;
uniform vec3  uAccent;
uniform float uDark;

void main(){
  // Round the point sprite off; square particles read as pixels, not motion.
  vec2 d = gl_PointCoord - 0.5;
  float r = dot(d, d);
  if (r > 0.25) discard;
  float soft = smoothstep(0.25, 0.02, r);

  // Fast particles carry the accent, slow ones stay ink. Speed is the only
  // thing the eye can read in a field this dense, so it is what colour maps.
  vec3 col = mix(uInk, uAccent, smoothstep(0.25, 0.85, vSpeed));

  float a = soft * vDepth * (uDark > 0.5 ? 0.50 : 0.34);
  outColor = vec4(col, a);
}`;

/* ------------------------------------------------------------- trail fade */

const FADE_VERT = `#version 300 es
in vec2 p;
void main(){ gl_Position = vec4(p, 0.0, 1.0); }`;

const FADE_FRAG = `#version 300 es
precision highp float;
out vec4 outColor;
uniform vec3  uPaper;
uniform float uFade;
void main(){ outColor = vec4(uPaper, uFade); }`;

/* -------------------------------------------------------------- utilities */

function readToken(name: string, fallback: [number, number, number]): [number, number, number] {
  if (typeof window === "undefined") return fallback;
  const raw = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  const m = /^#?([0-9a-f]{6})$/i.exec(raw);
  if (!m) return fallback;
  const n = parseInt(m[1]!, 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

function compile(gl: WebGL2RenderingContext, type: number, src: string): WebGLShader | null {
  const sh = gl.createShader(type);
  if (!sh) return null;
  gl.shaderSource(sh, src);
  gl.compileShader(sh);
  if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
    // Warn rather than throw: a decoration that will not compile should cost
    // the visitor nothing beyond its own absence.
    console.warn("[hero] shader failed:", gl.getShaderInfoLog(sh));
    gl.deleteShader(sh);
    return null;
  }
  return sh;
}

function link(
  gl: WebGL2RenderingContext,
  vs: WebGLShader,
  fs: WebGLShader,
  feedback?: string[],
): WebGLProgram | null {
  const prog = gl.createProgram();
  if (!prog) return null;
  gl.attachShader(prog, vs);
  gl.attachShader(prog, fs);
  // Transform feedback varyings must be declared before linking.
  if (feedback) gl.transformFeedbackVaryings(prog, feedback, gl.INTERLEAVED_ATTRIBS);
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
    console.warn("[hero] link failed:", gl.getProgramInfoLog(prog));
    return null;
  }
  return prog;
}

/* ------------------------------------------------------------- component */

export function HeroCanvas() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [live, setLive] = useState(false);
  // Bumping this tears the scene down and builds it again. Used when the GPU
  // takes the context away from us, which the browser may do at any time.
  const [generation, setGeneration] = useState(0);
  const idle = useIdle(300);

  useEffect(() => {
    if (!idle) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    if (prefersReducedMotion()) return;
    if (!window.matchMedia("(hover: hover) and (pointer: fine)").matches) return;
    if (window.innerWidth < 860) return;

    const gl = canvas.getContext("webgl2", {
      antialias: false,
      alpha: false,
      depth: false,
      // The trail effect depends on the previous frame still being there.
      preserveDrawingBuffer: true,
      powerPreference: "low-power",
    });
    if (!gl) return;

    const simVs = compile(gl, gl.VERTEX_SHADER, SIM_VERT);
    const simFs = compile(gl, gl.FRAGMENT_SHADER, SIM_FRAG);
    const fadeVs = compile(gl, gl.VERTEX_SHADER, FADE_VERT);
    const fadeFs = compile(gl, gl.FRAGMENT_SHADER, FADE_FRAG);
    if (!simVs || !simFs || !fadeVs || !fadeFs) return;

    const sim = link(gl, simVs, simFs, ["vData"]);
    const fade = link(gl, fadeVs, fadeFs);
    if (!sim || !fade) return;

    /* ---- particle buffers, ping-ponged ---- */

    const initial = new Float32Array(COUNT * 4);
    const seeds = new Float32Array(COUNT * 2);
    for (let i = 0; i < COUNT; i++) {
      initial[i * 4 + 0] = (Math.random() - 0.5) * 6.4;
      initial[i * 4 + 1] = (Math.random() - 0.5) * 3.8;
      initial[i * 4 + 2] = Math.random() * 4.0 - 1.6;
      initial[i * 4 + 3] = Math.random() * 1.3;
      seeds[i * 2 + 0] = Math.random() * 100;
      seeds[i * 2 + 1] = Math.random() * 100;
    }

    const makeBuffer = (data: Float32Array) => {
      const b = gl.createBuffer()!;
      gl.bindBuffer(gl.ARRAY_BUFFER, b);
      gl.bufferData(gl.ARRAY_BUFFER, data, gl.DYNAMIC_COPY);
      return b;
    };

    const bufA = makeBuffer(initial);
    const bufB = makeBuffer(initial);
    const seedBuf = gl.createBuffer()!;
    gl.bindBuffer(gl.ARRAY_BUFFER, seedBuf);
    gl.bufferData(gl.ARRAY_BUFFER, seeds, gl.STATIC_DRAW);

    const aData = gl.getAttribLocation(sim, "aData");
    const aSeed = gl.getAttribLocation(sim, "aSeed");

    const makeVao = (dataBuf: WebGLBuffer) => {
      const vao = gl.createVertexArray()!;
      gl.bindVertexArray(vao);
      gl.bindBuffer(gl.ARRAY_BUFFER, dataBuf);
      gl.enableVertexAttribArray(aData);
      gl.vertexAttribPointer(aData, 4, gl.FLOAT, false, 16, 0);
      gl.bindBuffer(gl.ARRAY_BUFFER, seedBuf);
      gl.enableVertexAttribArray(aSeed);
      gl.vertexAttribPointer(aSeed, 2, gl.FLOAT, false, 8, 0);
      gl.bindVertexArray(null);
      return vao;
    };

    let readVao = makeVao(bufA);
    let writeVao = makeVao(bufB);
    let readBuf = bufA;
    let writeBuf = bufB;

    const tf = gl.createTransformFeedback();

    /* ---- fullscreen triangle for the trail fade ---- */

    const quad = gl.createBuffer()!;
    gl.bindBuffer(gl.ARRAY_BUFFER, quad);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const fadeVao = gl.createVertexArray()!;
    gl.bindVertexArray(fadeVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, quad);
    const fadeLoc = gl.getAttribLocation(fade, "p");
    gl.enableVertexAttribArray(fadeLoc);
    gl.vertexAttribPointer(fadeLoc, 2, gl.FLOAT, false, 0, 0);
    gl.bindVertexArray(null);

    const uSim = {
      time: gl.getUniformLocation(sim, "uTime"),
      delta: gl.getUniformLocation(sim, "uDelta"),
      mouse: gl.getUniformLocation(sim, "uMouse"),
      scroll: gl.getUniformLocation(sim, "uScroll"),
      aspect: gl.getUniformLocation(sim, "uAspect"),
      dpr: gl.getUniformLocation(sim, "uDpr"),
      ink: gl.getUniformLocation(sim, "uInk"),
      accent: gl.getUniformLocation(sim, "uAccent"),
      dark: gl.getUniformLocation(sim, "uDark"),
    };
    const uFade = {
      paper: gl.getUniformLocation(fade, "uPaper"),
      fade: gl.getUniformLocation(fade, "uFade"),
    };

    let paper: [number, number, number] = [1, 1, 1];
    const syncPalette = () => {
      const dark = resolvedTheme() === "dark";
      paper = readToken("--paper", dark ? [0.031, 0.031, 0.039] : [1, 1, 1]);
      gl.useProgram(sim);
      gl.uniform3fv(uSim.ink, readToken("--ink", dark ? [0.949, 0.949, 0.961] : [0.055, 0.055, 0.063]));
      gl.uniform3fv(uSim.accent, readToken("--accent", dark ? [1, 0.416, 0.208] : [0.886, 0.235, 0.09]));
      gl.uniform1f(uSim.dark, dark ? 1 : 0);
      gl.useProgram(fade);
      gl.uniform3fv(uFade.paper, paper);
      gl.clearColor(paper[0], paper[1], paper[2], 1);
      // Deliberately NOT clearing here. This runs on every theme change, and
      // clearing destroys the accumulated trail buffer; worse, if the hero is
      // off-screen the render loop is paused and nothing ever redraws it. The
      // existing trails fade into the new paper colour within a dozen frames
      // on their own.
    };
    syncPalette();
    // The one place a clear is right: the very first frame, so there is no
    // flash of an uninitialised buffer.
    gl.clear(gl.COLOR_BUFFER_BIT);

    const osTheme = window.matchMedia("(prefers-color-scheme: dark)");
    window.addEventListener("themechange", syncPalette);
    osTheme.addEventListener("change", syncPalette);

    let dpr = 1;
    const resize = () => {
      dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      const w = Math.max(1, Math.round(canvas.clientWidth * dpr));
      const h = Math.max(1, Math.round(canvas.clientHeight * dpr));
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
        gl.viewport(0, 0, w, h);
        gl.clearColor(paper[0], paper[1], paper[2], 1);
        gl.clear(gl.COLOR_BUFFER_BIT);
      }
    };
    resize();
    window.addEventListener("resize", resize);

    const mouse = { x: 0, y: 0, tx: 0, ty: 0 };
    const onMove = (e: PointerEvent) => {
      mouse.tx = (e.clientX / window.innerWidth) * 2 - 1;
      mouse.ty = -((e.clientY / window.innerHeight) * 2 - 1);
    };
    window.addEventListener("pointermove", onMove, { passive: true });

    let visible = true;
    const io = new IntersectionObserver((entries) => {
      visible = entries[0]?.isIntersecting ?? false;
    });
    io.observe(canvas);

    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);

    let raf = 0;
    const start = performance.now();
    let last = start;
    let shown = false;

    const frame = () => {
      raf = requestAnimationFrame(frame);
      if (!visible || document.hidden) {
        last = performance.now();
        return;
      }
      resize();

      const now = performance.now();
      const delta = Math.min((now - last) / 1000, 0.05);
      last = now;

      mouse.x += (mouse.tx - mouse.x) * 0.06;
      mouse.y += (mouse.ty - mouse.y) * 0.06;

      // 1. Decay the previous frame instead of clearing it. This is the trail.
      gl.useProgram(fade);
      gl.uniform1f(uFade.fade, 0.085);
      gl.bindVertexArray(fadeVao);
      gl.drawArrays(gl.TRIANGLES, 0, 3);

      // 2. Advance and draw the particles in one pass, capturing the new
      //    positions straight back into the other buffer.
      gl.useProgram(sim);
      gl.uniform1f(uSim.time, (now - start) / 1000);
      gl.uniform1f(uSim.delta, delta);
      gl.uniform2f(uSim.mouse, mouse.x, mouse.y);
      gl.uniform1f(uSim.scroll, Math.min(1, window.scrollY / Math.max(1, window.innerHeight)));
      gl.uniform1f(uSim.aspect, canvas.width / Math.max(1, canvas.height));
      gl.uniform1f(uSim.dpr, dpr);

      gl.bindVertexArray(readVao);
      gl.bindTransformFeedback(gl.TRANSFORM_FEEDBACK, tf);
      gl.bindBufferBase(gl.TRANSFORM_FEEDBACK_BUFFER, 0, writeBuf);
      gl.beginTransformFeedback(gl.POINTS);
      gl.drawArrays(gl.POINTS, 0, COUNT);
      gl.endTransformFeedback();
      gl.bindBufferBase(gl.TRANSFORM_FEEDBACK_BUFFER, 0, null);
      gl.bindTransformFeedback(gl.TRANSFORM_FEEDBACK, null);
      gl.bindVertexArray(null);

      // 3. Swap: this frame's output is next frame's input.
      [readVao, writeVao] = [writeVao, readVao];
      [readBuf, writeBuf] = [writeBuf, readBuf];

      if (!shown) {
        shown = true;
        setLive(true);
      }
    };
    raf = requestAnimationFrame(frame);

    // A lost context is recoverable, but only if we ask for it: calling
    // preventDefault is what makes the browser promise a "restored" event,
    // and every GPU object created above is invalid once it fires, so the
    // scene has to be built again from nothing.
    const onLost = (e: Event) => {
      e.preventDefault();
      cancelAnimationFrame(raf);
      setLive(false);
    };
    const onRestored = () => setGeneration((g) => g + 1);
    canvas.addEventListener("webglcontextlost", onLost);
    canvas.addEventListener("webglcontextrestored", onRestored);

    return () => {
      cancelAnimationFrame(raf);
      io.disconnect();
      window.removeEventListener("resize", resize);
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("themechange", syncPalette);
      osTheme.removeEventListener("change", syncPalette);
      canvas.removeEventListener("webglcontextlost", onLost);
      canvas.removeEventListener("webglcontextrestored", onRestored);
      gl.deleteProgram(sim);
      gl.deleteProgram(fade);
      gl.deleteShader(simVs);
      gl.deleteShader(simFs);
      gl.deleteShader(fadeVs);
      gl.deleteShader(fadeFs);
      gl.deleteBuffer(bufA);
      gl.deleteBuffer(bufB);
      gl.deleteBuffer(seedBuf);
      gl.deleteBuffer(quad);
      gl.deleteVertexArray(readVao);
      gl.deleteVertexArray(writeVao);
      gl.deleteVertexArray(fadeVao);
      if (tf) gl.deleteTransformFeedback(tf);
    };
  }, [idle, generation]);

  return (
    <div className="hero-stage" aria-hidden>
      <div className="hero-fallback" />
      <canvas ref={canvasRef} className="hero-canvas" style={{ opacity: live ? 1 : 0 }} />
    </div>
  );
}

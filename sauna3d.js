// サウナ室の気流解析（OpenFOAM）の結果を、ブラウザの中で動かす。外部ライブラリは使わない（WebGL2 と GLSL）。
(() => {
    'use strict';

    // ---------- 小さな行列の道具 ----------
    const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
    const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
    const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
    const norm = (a) => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
    const M = {
        persp(f, a, n, fa) { const t = 1 / Math.tan(f / 2); return [t / a, 0, 0, 0, 0, t, 0, 0, 0, 0, (fa + n) / (n - fa), -1, 0, 0, 2 * fa * n / (n - fa), 0]; },
        look(e, c, u) {
            const z = norm(sub(e, c)), x = norm(cross(u, z)), y = cross(z, x);
            return [x[0], y[0], z[0], 0, x[1], y[1], z[1], 0, x[2], y[2], z[2], 0, -dot(x, e), -dot(y, e), -dot(z, e), 1];
        },
        mul(a, b) { const o = new Array(16); for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) { let s = 0; for (let k = 0; k < 4; k++) s += a[k * 4 + j] * b[i * 4 + k]; o[i * 4 + j] = s; } return o; },
        inv(m) {
            const [a00, a01, a02, a03, a10, a11, a12, a13, a20, a21, a22, a23, a30, a31, a32, a33] = m;
            const b00 = a00 * a11 - a01 * a10, b01 = a00 * a12 - a02 * a10, b02 = a00 * a13 - a03 * a10, b03 = a01 * a12 - a02 * a11, b04 = a01 * a13 - a03 * a11, b05 = a02 * a13 - a03 * a12,
                b06 = a20 * a31 - a21 * a30, b07 = a20 * a32 - a22 * a30, b08 = a20 * a33 - a23 * a30, b09 = a21 * a32 - a22 * a31, b10 = a21 * a33 - a23 * a31, b11 = a22 * a33 - a23 * a32;
            const d = 1 / (b00 * b11 - b01 * b10 + b02 * b09 + b03 * b08 - b04 * b07 + b05 * b06);
            return [(a11 * b11 - a12 * b10 + a13 * b09) * d, (a02 * b10 - a01 * b11 - a03 * b09) * d, (a31 * b05 - a32 * b04 + a33 * b03) * d, (a22 * b04 - a21 * b05 - a23 * b03) * d,
                (a12 * b08 - a10 * b11 - a13 * b07) * d, (a00 * b11 - a02 * b08 + a03 * b07) * d, (a32 * b02 - a30 * b05 - a33 * b01) * d, (a20 * b05 - a22 * b02 + a23 * b01) * d,
                (a10 * b10 - a11 * b08 + a13 * b06) * d, (a01 * b08 - a00 * b10 - a03 * b06) * d, (a30 * b04 - a31 * b02 + a33 * b00) * d, (a21 * b02 - a20 * b04 - a23 * b00) * d,
                (a11 * b07 - a10 * b09 - a12 * b06) * d, (a00 * b09 - a01 * b07 + a02 * b06) * d, (a31 * b01 - a30 * b03 - a32 * b00) * d, (a20 * b03 - a21 * b01 + a22 * b00) * d];
        },
    };

    // ---------- シェーダ ----------
    const COMMON = `#version 300 es
precision highp float; precision highp sampler3D; precision highp sampler2D;
uniform sampler3D uVolA, uVolB, uMask;
uniform float uMix, uUmax, uTmin, uTmax, uLo, uHi;
uniform vec3 uB0, uB1, uDims;
vec3 tc(vec3 p) { return ((p - uB0) / (uB1 - uB0) * (uDims - 1.0) + 0.5) / uDims; }
vec4 vol(vec3 p) { vec3 t = tc(p); return mix(texture(uVolA, t), texture(uVolB, t), uMix); }
vec3 velAt(vec3 p) { return (vol(p).rgb * 255.0 - 128.0) / 127.0 * uUmax; }
float tempOf(float a) { return uTmin + a * (uTmax - uTmin); }
float maskAt(vec3 p) { return texture(uMask, tc(p)).r; }
vec3 turbo(float x) {
  x = clamp(x, 0.0, 1.0);
  const vec4 kR = vec4(0.13572138, 4.61539260, -42.66032258, 132.13108234);
  const vec4 kG = vec4(0.09140261, 2.19418839, 4.84296658, -14.18503333);
  const vec4 kB = vec4(0.10667330, 12.64194608, -60.58204836, 110.36276771);
  const vec2 kR2 = vec2(-152.94239396, 59.28637943);
  const vec2 kG2 = vec2(4.27729857, 2.82956604);
  const vec2 kB2 = vec2(-89.90310912, 27.34824973);
  vec4 v4 = vec4(1.0, x, x*x, x*x*x); vec2 v2 = v4.zw * v4.z;
  return vec3(dot(v4, kR) + dot(v2, kR2), dot(v4, kG) + dot(v2, kG2), dot(v4, kB) + dot(v2, kB2));
}
vec3 tcol(float T) { return turbo((T - uLo) / (uHi - uLo)); }
`;
    const VS_QUAD = `#version 300 es
out vec2 vUv; void main() { vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2); vUv = p; gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0); }`;
    const FS_UPDATE = COMMON + `
uniform sampler2D uPos; uniform float uDt, uLife, uSeed, uInletFrac; uniform vec3 uIn0, uIn1; uniform int uMode;
in vec2 vUv; out vec4 o;
float h(vec2 p) { p = fract(p * vec2(443.897, 441.423)); p += dot(p, p.yx + 19.19); return fract((p.x + p.y) * p.x); }
void main() {
  vec4 s = texelFetch(uPos, ivec2(gl_FragCoord.xy), 0);
  vec3 p = s.xyz; float age = s.w;
  vec3 v1 = velAt(p);
  vec3 v2 = velAt(p + v1 * uDt * 0.5);
  p += v2 * uDt; age += uDt;
  bool out_ = any(lessThan(p, uB0)) || any(greaterThan(p, uB1));
  if (age > uLife || out_ || maskAt(p) < 0.5) {
    vec2 q = vUv + uSeed;
    vec3 r = vec3(h(q), h(q + 1.7), h(q + 3.1));
    p = (uMode == 1 && h(q + 5.3) < uInletFrac) ? mix(uIn0, uIn1, r) : mix(uB0, uB1, r);
    age = (age > uLife) ? 0.0 : uLife * 0.6 * h(q + 7.7);
  }
  o = vec4(p, age);
}`;
    const VS_PART = COMMON + `
uniform sampler2D uPos; uniform mat4 uVP; uniform float uTrail, uLife; uniform int uSide;
out vec4 vC;
void main() {
  int pi = gl_VertexID >> 1, e = gl_VertexID & 1;
  vec4 s = texelFetch(uPos, ivec2(pi % uSide, pi / uSide), 0);
  vec4 d = vol(s.xyz); vec3 v = (d.rgb * 255.0 - 128.0) / 127.0 * uUmax;
  vec3 p = e == 0 ? s.xyz : s.xyz - v * uTrail;
  float sp = length(v);
  float a = smoothstep(0.0, 0.6, s.w) * (1.0 - smoothstep(uLife - 1.0, uLife, s.w));
  a *= (0.25 + 0.75 * smoothstep(0.02, 0.25, sp)) * (e == 0 ? 0.95 : 0.0);
  vC = vec4(tcol(tempOf(d.a)), a);
  gl_Position = uVP * vec4(p, 1.0);
}`;
    const FS_COLOR = `#version 300 es
precision highp float; in vec4 vC; out vec4 o; void main() { o = vC; }`;
    const VS_SURF = `#version 300 es
in vec3 aPos; in vec3 aN; in float aTA; in float aTB; in float aPid;
uniform mat4 uVP; out vec3 vP; out vec3 vN; out float vT; out float vPid; uniform float uMix;
void main() { vP = aPos; vN = aN; vT = mix(aTA, aTB, uMix); vPid = aPid; gl_Position = uVP * vec4(aPos, 1.0); }`;
    const FS_SURF = COMMON + `
in vec3 vP; in vec3 vN; in float vT; in float vPid; out vec4 o;
uniform vec3 uCam; uniform int uHide, uThermo; uniform float uInlet, uOutlet;
void main() {
  vec3 vd = normalize(uCam - vP);
  float f = dot(vN, vd);
  bool port = abs(vPid - uInlet) < 0.5 || abs(vPid - uOutlet) < 0.5;
  if (uHide == 1 && f > 0.0 && !port) discard;
  float sh = 0.55 + 0.45 * abs(f);
  vec3 c = uThermo == 1 ? tcol(tempOf(vT)) : vec3(0.62, 0.60, 0.57);
  if (abs(vPid - uInlet) < 0.5) c = vec3(0.25, 0.55, 1.0);
  if (abs(vPid - uOutlet) < 0.5) c = vec3(0.2, 0.85, 0.45);
  o = vec4(c * sh, 1.0);
}`;
    const VS_SLICE = `#version 300 es
in vec3 aPos; uniform mat4 uVP; out vec3 vP; void main() { vP = aPos; gl_Position = uVP * vec4(aPos, 1.0); }`;
    const FS_SLICE = COMMON + `
in vec3 vP; out vec4 o;
void main() { if (maskAt(vP) < 0.5) discard; o = vec4(tcol(tempOf(vol(vP).a)) * 0.95, 1.0); }`;
    const FS_FOG = COMMON + `
in vec2 vUv; out vec4 o; uniform mat4 uInvVP; uniform vec3 uCam;
void main() {
  vec4 a = uInvVP * vec4(vUv * 2.0 - 1.0, -1.0, 1.0), b = uInvVP * vec4(vUv * 2.0 - 1.0, 1.0, 1.0);
  vec3 ro = uCam, rd = normalize(b.xyz / b.w - a.xyz / a.w);
  vec3 t0 = (uB0 - ro) / rd, t1 = (uB1 - ro) / rd;
  vec3 tn = min(t0, t1), tf = max(t0, t1);
  float tN = max(max(tn.x, tn.y), max(tn.z, 0.0)), tF = min(min(tf.x, tf.y), tf.z);
  if (tF <= tN) discard;
  float st = (tF - tN) / 96.0; vec4 acc = vec4(0.0);
  for (int i = 0; i < 96; i++) {
    vec3 p = ro + rd * (tN + (float(i) + 0.5) * st);
    if (maskAt(p) < 0.5) continue;
    float T = tempOf(vol(p).a);
    float k = smoothstep(uLo + 0.55 * (uHi - uLo), uHi, T) * 2.2 * st;
    vec3 c = tcol(T);
    acc.rgb += (1.0 - acc.a) * c * k; acc.a += (1.0 - acc.a) * k;
    if (acc.a > 0.95) break;
  }
  o = vec4(acc.rgb, acc.a);
}`;

    async function gunzip(u8) { return new Uint8Array(await new Response(new Blob([u8]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()); }

    const SIDE = 256, NP = SIDE * SIDE;
    const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;

    class Viewer {
        constructor(root) {
            this.root = root;
            this.$ = (name) => root.querySelector(`[data-r="${name}"]`);
            this.base = root.dataset.base;
            this.lo = +root.dataset.tmin; this.hi = +root.dataset.tmax;
            this.canvas = this.$('gl');
            this.visible = true;
            this.S = { meta: null, frames: [], loaded: 0, tau: 0, playing: !calm, yaw: -0.9, pitch: 0.38, dist: 5.2, target: [1, 1, 1.1],
                texA: null, texB: null, mask: null, curA: -1, curB: -1, surf: null, life: 9 };
        }

        fail(msg) { const e = new Error(msg); e.shown = true; throw e; }

        async start() {
            const gl = this.gl = this.canvas.getContext('webgl2', { antialias: true, alpha: false });
            if (!gl || !gl.getExtension('EXT_color_buffer_float') || typeof DecompressionStream === 'undefined') this.fail('この端末では動かせないため、動画で表示しています');
            this.P = {
                update: this.prog(VS_QUAD, FS_UPDATE), part: this.prog(VS_PART, FS_COLOR), surf: this.prog(VS_SURF, FS_SURF),
                slice: this.prog(VS_SLICE, FS_SLICE), fog: this.prog(VS_QUAD, FS_FOG),
            };
            this.emptyVAO = gl.createVertexArray();
            this.seed = 0;
            await this.load();
        }

        prog(vs, fs) {
            const gl = this.gl, p = gl.createProgram();
            for (const [t, s] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
                const sh = gl.createShader(t); gl.shaderSource(sh, s); gl.compileShader(sh);
                if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) { console.error(gl.getShaderInfoLog(sh)); this.fail('表示の準備に失敗しました。'); }
                gl.attachShader(p, sh);
            }
            gl.linkProgram(p);
            if (!gl.getProgramParameter(p, gl.LINK_STATUS)) { console.error(gl.getProgramInfoLog(p)); this.fail('表示の準備に失敗しました。'); }
            const u = {}; const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
            for (let i = 0; i < n; i++) { const nm = gl.getActiveUniform(p, i).name; u[nm] = gl.getUniformLocation(p, nm); }
            return { p, u };
        }

        mkPosTex(data) {
            const gl = this.gl, t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t);
            gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, SIDE, SIDE, 0, gl.RGBA, gl.FLOAT, data);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
            const fb = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
            gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
            gl.bindFramebuffer(gl.FRAMEBUFFER, null);
            return { t, fb };
        }

        tex3D(w, h, d, fmt, ifmt, data) {
            const gl = this.gl, t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_3D, t);
            gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
            gl.texImage3D(gl.TEXTURE_3D, 0, ifmt, w, h, d, 0, fmt, gl.UNSIGNED_BYTE, data);
            for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR],
                [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_R, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_3D, k, v);
            return t;
        }

        async getBin(name) {
            const r = await fetch(this.base + name);
            if (!r.ok) throw new Error(name);
            return new Uint8Array(await r.arrayBuffer());
        }

        buildSurf(meta, u8) {
            const gl = this.gl, dv = new DataView(u8.buffer, u8.byteOffset);
            const npts = dv.getUint32(0, true), ntri = dv.getUint32(4, true);
            let o = 8;
            const Pt = new Float32Array(u8.slice(o, o + npts * 12).buffer); o += npts * 12;
            const I = new Uint32Array(u8.slice(o, o + ntri * 12).buffer); o += ntri * 12;
            const PID = u8.slice(o, o + ntri);
            const pos = new Float32Array(ntri * 9), nrm = new Float32Array(ntri * 9), pid = new Float32Array(ntri * 3);
            const iIn = meta.patches.indexOf('inlet'), iOut = meta.patches.indexOf('outlet');
            const in0 = [1e9, 1e9, 1e9], in1 = [-1e9, -1e9, -1e9];
            for (let t = 0; t < ntri; t++) {
                const v = [0, 1, 2].map((k) => [Pt[I[t * 3 + k] * 3], Pt[I[t * 3 + k] * 3 + 1], Pt[I[t * 3 + k] * 3 + 2]]);
                const n = norm(cross(sub(v[1], v[0]), sub(v[2], v[0])));
                for (let k = 0; k < 3; k++) { pos.set(v[k], t * 9 + k * 3); nrm.set(n, t * 9 + k * 3); pid[t * 3 + k] = PID[t]; }
                if (PID[t] === iIn) for (const p of v) for (let a = 0; a < 3; a++) { in0[a] = Math.min(in0[a], p[a]); in1[a] = Math.max(in1[a], p[a]); }
            }
            if (iIn >= 0) { // 給気口の面から 5〜15 cm 部屋の内側へずらした箱（「給気口から多めに」の粒の出どころ）
                const ext = sub(in1, in0); const ax = ext.indexOf(Math.min(...ext));
                const mid = (meta.bounds[ax * 2] + meta.bounds[ax * 2 + 1]) / 2;
                const dir = in0[ax] < mid ? 1 : -1;
                const a0 = in0[ax] + dir * 0.05, a1 = in0[ax] + dir * 0.15;
                in0[ax] = Math.min(a0, a1); in1[ax] = Math.max(a0, a1);
            }
            const vao = gl.createVertexArray(); gl.bindVertexArray(vao);
            const buf = (data, loc, size, type = gl.FLOAT, normd = false, usage = gl.STATIC_DRAW) => {
                const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, data, usage);
                gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, size, type, normd, 0, 0); return b;
            };
            const p = this.P.surf.p;
            buf(pos, gl.getAttribLocation(p, 'aPos'), 3); buf(nrm, gl.getAttribLocation(p, 'aN'), 3); buf(pid, gl.getAttribLocation(p, 'aPid'), 1);
            const z = new Uint8Array(ntri * 3);
            const tA = buf(z, gl.getAttribLocation(p, 'aTA'), 1, gl.UNSIGNED_BYTE, true, gl.DYNAMIC_DRAW);
            const tB = buf(z, gl.getAttribLocation(p, 'aTB'), 1, gl.UNSIGNED_BYTE, true, gl.DYNAMIC_DRAW);
            gl.bindVertexArray(null);
            return { vao, ntri, tA, tB, inlet: iIn, outlet: iOut, in0, in1, scratch: new Uint8Array(ntri * 3) };
        }

        // 固体の中のマス目に、まわりの空気の温度を染み込ませる（断面や霧の縁が黒くならないように）
        static fillSolid(vol, mask, d) {
            const [nx, ny, nz] = d, N = nx * ny * nz;
            const T = new Uint8Array(N), ok = new Uint8Array(mask);
            for (let i = 0; i < N; i++) T[i] = vol[i * 4 + 3];
            for (let pass = 0; pass < 3; pass++) {
                const nok = ok.slice();
                for (let z = 0; z < nz; z++) for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++) {
                    const i = x + nx * (y + ny * z); if (ok[i]) continue;
                    let s = 0, c = 0;
                    for (const [dx, dy, dz] of [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]]) {
                        const X = x + dx, Y = y + dy, Z = z + dz; if (X < 0 || Y < 0 || Z < 0 || X >= nx || Y >= ny || Z >= nz) continue;
                        const j = X + nx * (Y + ny * Z); if (ok[j]) { s += T[j]; c++; }
                    }
                    if (c) { T[i] = Math.round(s / c); nok[i] = 1; }
                }
                ok.set(nok);
            }
            const out = vol.slice(); for (let i = 0; i < N; i++) out[i * 4 + 3] = T[i];
            return out;
        }

        async load() {
            const gl = this.gl, S = this.S;
            const names = Array.from({ length: 12 }, (_, i) => `f${String(i).padStart(4, '0')}.bin.gz`);
            const jobs = names.map((n) => this.getBin(n)); jobs.forEach((j) => j.catch(() => {}));
            const [m8, s8] = await Promise.all([this.getBin('meta.json'), this.getBin('surf.bin')]);
            const meta = S.meta = JSON.parse(new TextDecoder().decode(m8));
            const [nx, ny, nz] = meta.dims, N = nx * ny * nz, b = meta.bounds;
            S.target = [(b[0] + b[1]) / 2, (b[2] + b[3]) / 2, (b[4] + b[5]) / 2];
            this.home();
            S.surf = this.buildSurf(meta, s8);
            const init = new Float32Array(NP * 4);
            for (let i = 0; i < NP; i++) { for (let a = 0; a < 3; a++) init[i * 4 + a] = b[a * 2] + Math.random() * (b[a * 2 + 1] - b[a * 2]); init[i * 4 + 3] = Math.random() * S.life; }
            this.pos = [this.mkPosTex(init), this.mkPosTex(null)]; this.ping = 0;
            S.texA = this.tex3D(nx, ny, nz, gl.RGBA, gl.RGBA8, null); S.texB = this.tex3D(nx, ny, nz, gl.RGBA, gl.RGBA8, null);
            for (const job of jobs) {
                const z = await job, raw = z[0] === 0x1f && z[1] === 0x8b ? await gunzip(z) : z; // 配信側で解凍済みのこともある
                const vol = raw.subarray(0, N * 4), st = raw.subarray(N * 4);
                if (!S.mask) {
                    const m = new Uint8Array(N); for (let k = 0; k < N; k++) m[k] = vol[k * 4 + 3] > 0 ? 255 : 0;
                    S.mask = this.tex3D(nx, ny, nz, gl.RED, gl.R8, m); S.maskArr = m.map((v) => (v ? 1 : 0));
                }
                S.frames.push({ vol: Viewer.fillSolid(vol, S.maskArr, meta.dims), st: st.slice() });
                S.loaded++;
            }
            S.tau = 2100; this.bindControls(); this.onready(); this.last = performance.now(); this.tick();
        }

        home() {
            const S = this.S, b = S.meta.bounds;
            S.yaw = -0.9; S.pitch = 0.38;
            S.dist = 2.4 * Math.max(b[1] - b[0], b[3] - b[2], b[5] - b[4]);
        }

        tick() { if (!this.raf && this.visible) this.raf = requestAnimationFrame((t) => { this.raf = 0; this.frame(t); this.tick(); }); }

        setFrames(i, j) {
            const gl = this.gl, S = this.S, d = S.meta.dims;
            if (S.curA !== i) { gl.bindTexture(gl.TEXTURE_3D, S.texA); gl.texSubImage3D(gl.TEXTURE_3D, 0, 0, 0, 0, d[0], d[1], d[2], gl.RGBA, gl.UNSIGNED_BYTE, S.frames[i].vol); this.upS(S.surf.tA, S.frames[i].st); S.curA = i; }
            if (S.curB !== j) { gl.bindTexture(gl.TEXTURE_3D, S.texB); gl.texSubImage3D(gl.TEXTURE_3D, 0, 0, 0, 0, d[0], d[1], d[2], gl.RGBA, gl.UNSIGNED_BYTE, S.frames[j].vol); this.upS(S.surf.tB, S.frames[j].st); S.curB = j; }
        }

        upS(buf, st) {
            const gl = this.gl, a = this.S.surf.scratch;
            for (let t = 0; t < st.length; t++) { a[t * 3] = a[t * 3 + 1] = a[t * 3 + 2] = st[t]; }
            gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.bufferSubData(gl.ARRAY_BUFFER, 0, a);
        }

        frameAt(tau) {
            const ts = this.S.meta.times, n = Math.min(this.S.loaded, ts.length);
            if (n === 0) return null;
            if (tau <= ts[0] || n === 1) return [0, 0, 0];
            for (let i = 0; i < n - 1; i++) if (tau < ts[i + 1]) return [i, i + 1, (tau - ts[i]) / (ts[i + 1] - ts[i])];
            return [n - 1, n - 1, 0];
        }

        setCommon(pr, f) {
            const gl = this.gl, S = this.S, u = pr.u, m = S.meta, b = m.bounds;
            gl.uniform3f(u.uB0, b[0], b[2], b[4]); gl.uniform3f(u.uB1, b[1], b[3], b[5]); gl.uniform3f(u.uDims, ...m.dims);
            gl.uniform1f(u.uMix, f); gl.uniform1f(u.uUmax, m.umax); gl.uniform1f(u.uTmin, m.tmin); gl.uniform1f(u.uTmax, m.tmax);
            gl.uniform1f(u.uLo, this.lo); gl.uniform1f(u.uHi, this.hi);
            gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_3D, S.texA); gl.uniform1i(u.uVolA, 0);
            gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_3D, S.texB); gl.uniform1i(u.uVolB, 1);
            gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_3D, S.mask); gl.uniform1i(u.uMask, 2);
        }

        frame(now) {
            const gl = this.gl, S = this.S, P = this.P, $ = this.$, canvas = this.canvas;
            const dt = Math.min(0.05, (now - this.last) / 1000); this.last = now;
            const W = canvas.clientWidth, H = canvas.clientHeight, dpr = Math.min(2, devicePixelRatio || 1);
            if (canvas.width !== Math.round(W * dpr) || canvas.height !== Math.round(H * dpr)) { canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr); }
            gl.clearColor(0.06, 0.065, 0.08, 1); gl.viewport(0, 0, canvas.width, canvas.height);
            gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
            if (!S.meta || S.loaded === 0 || !S.mask) return;
            const ts = S.meta.times, t0 = ts[0], t1 = ts[Math.max(0, S.loaded - 1)], tEnd = ts[ts.length - 1];
            if (S.playing) {
                S.tau += dt * 60;
                if (S.tau > tEnd) S.tau = t0;
                if (S.tau > t1) S.tau = t1; // まだ読み込んでいないところは待つ
                $('time').value = tEnd > t0 ? Math.round((S.tau - t0) / (tEnd - t0) * 1000) : 0;
            }
            S.tau = Math.max(t0, Math.min(S.tau, tEnd));
            const fa = this.frameAt(S.tau); if (!fa) return;
            this.setFrames(fa[0], fa[1]); const mix = fa[2];
            $('clock').textContent = `${Math.round(S.tau / 60)}分`;

            const ce = Math.cos(S.pitch), cam = [S.target[0] + S.dist * ce * Math.cos(S.yaw), S.target[1] + S.dist * ce * Math.sin(S.yaw), S.target[2] + S.dist * Math.sin(S.pitch)];
            const V = M.look(cam, S.target, [0, 0, 1]), Pm = M.persp(0.75, canvas.width / canvas.height, 0.05, 50), VP = M.mul(Pm, V);

            { // 粒を進める
                const pr = P.update; gl.useProgram(pr.p); this.setCommon(pr, mix);
                gl.bindFramebuffer(gl.FRAMEBUFFER, this.pos[1 - this.ping].fb); gl.viewport(0, 0, SIDE, SIDE);
                gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND);
                gl.activeTexture(gl.TEXTURE3); gl.bindTexture(gl.TEXTURE_2D, this.pos[this.ping].t); gl.uniform1i(pr.u.uPos, 3);
                gl.uniform1f(pr.u.uDt, dt * 1); gl.uniform1f(pr.u.uLife, S.life); gl.uniform1f(pr.u.uSeed, (this.seed = (this.seed + 0.618034) % 1));
                gl.uniform1i(pr.u.uMode, 0); gl.uniform1f(pr.u.uInletFrac, 0.45);
                gl.uniform3f(pr.u.uIn0, ...S.surf.in0); gl.uniform3f(pr.u.uIn1, ...S.surf.in1);
                gl.bindVertexArray(this.emptyVAO); gl.drawArrays(gl.TRIANGLES, 0, 3);
                gl.bindFramebuffer(gl.FRAMEBUFFER, null); this.ping = 1 - this.ping;
                gl.viewport(0, 0, canvas.width, canvas.height);
            }

            gl.enable(gl.DEPTH_TEST); gl.depthMask(true); gl.disable(gl.BLEND);
            { // 面
                const pr = P.surf; gl.useProgram(pr.p); this.setCommon(pr, mix);
                gl.uniformMatrix4fv(pr.u.uVP, false, VP); gl.uniform3f(pr.u.uCam, ...cam);
                gl.uniform1i(pr.u.uHide, 1); gl.uniform1i(pr.u.uThermo, 1);
                gl.uniform1f(pr.u.uInlet, S.surf.inlet); gl.uniform1f(pr.u.uOutlet, S.surf.outlet);
                gl.bindVertexArray(S.surf.vao); gl.drawArrays(gl.TRIANGLES, 0, S.surf.ntri * 3);
            }

            const ax = this.on('slice') ? 1 : -1;
            if (ax >= 0) { // 断面
                const b = S.meta.bounds, k = b[ax * 2] + (+$('sliceP').value) * (b[ax * 2 + 1] - b[ax * 2]);
                const lo = [b[0], b[2], b[4]], hi = [b[1], b[3], b[5]];
                const a1 = (ax + 1) % 3, a2 = (ax + 2) % 3, q = [];
                for (const [u, v] of [[0, 0], [1, 0], [1, 1], [0, 0], [1, 1], [0, 1]]) { const p = [0, 0, 0]; p[ax] = k; p[a1] = u ? hi[a1] : lo[a1]; p[a2] = v ? hi[a2] : lo[a2]; q.push(...p); }
                const pr = P.slice; gl.useProgram(pr.p); this.setCommon(pr, mix); gl.uniformMatrix4fv(pr.u.uVP, false, VP);
                if (!this.sliceVAO) {
                    this.sliceVAO = gl.createVertexArray(); gl.bindVertexArray(this.sliceVAO); this.sliceBuf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, this.sliceBuf);
                    const l = gl.getAttribLocation(pr.p, 'aPos'); gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, 3, gl.FLOAT, false, 0, 0);
                }
                gl.bindVertexArray(this.sliceVAO); gl.bindBuffer(gl.ARRAY_BUFFER, this.sliceBuf); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(q), gl.DYNAMIC_DRAW);
                gl.drawArrays(gl.TRIANGLES, 0, 6);
            }

            if (this.on('fog')) { // 霧
                const pr = P.fog; gl.useProgram(pr.p); this.setCommon(pr, mix);
                gl.uniformMatrix4fv(pr.u.uInvVP, false, M.inv(VP)); gl.uniform3f(pr.u.uCam, ...cam);
                gl.disable(gl.DEPTH_TEST); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
                gl.bindVertexArray(this.emptyVAO); gl.drawArrays(gl.TRIANGLES, 0, 3); gl.enable(gl.DEPTH_TEST);
            }

            { // 粒
                const pr = P.part; gl.useProgram(pr.p); this.setCommon(pr, mix);
                gl.uniformMatrix4fv(pr.u.uVP, false, VP); gl.uniform1f(pr.u.uTrail, 0.35); gl.uniform1f(pr.u.uLife, S.life); gl.uniform1i(pr.u.uSide, SIDE);
                gl.activeTexture(gl.TEXTURE3); gl.bindTexture(gl.TEXTURE_2D, this.pos[this.ping].t); gl.uniform1i(pr.u.uPos, 3);
                gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false);
                gl.bindVertexArray(this.emptyVAO); gl.drawArrays(gl.LINES, 0, NP * 2);
                gl.depthMask(true);
            }
        }

        on(name) { return this.$(name).getAttribute('aria-pressed') === 'true'; }

        bindControls() {
            const $ = this.$, S = this.S, canvas = this.canvas;
            const label = () => { $('play').textContent = S.playing ? '止める' : '進める'; }; label();
            $('play').onclick = () => { S.playing = !S.playing; label(); };
            $('time').oninput = (e) => { const ts = S.meta.times; S.tau = ts[0] + (+e.target.value / 1000) * (ts[ts.length - 1] - ts[0]); S.playing = false; label(); };
            for (const n of ['slice', 'fog']) $(n).onclick = () => { $(n).setAttribute('aria-pressed', String(!this.on(n))); $('sliceP').hidden = !this.on('slice'); };
            const zoom = (k) => { S.dist = Math.min(12, Math.max(1.5, S.dist * k)); };
            const turn = (x, y) => { S.yaw -= x; S.pitch = Math.min(1.45, Math.max(-0.3, S.pitch + y)); };
            $('in').onclick = () => zoom(0.8); $('out').onclick = () => zoom(1.25);
            const pts = new Map();
            canvas.addEventListener('pointerdown', (e) => { canvas.setPointerCapture(e.pointerId); pts.set(e.pointerId, [e.clientX, e.clientY]); });
            canvas.addEventListener('pointermove', (e) => {
                const prev = pts.get(e.pointerId); if (!prev) return;
                pts.set(e.pointerId, [e.clientX, e.clientY]);
                if (pts.size === 2) {
                    const o = [...pts.entries()].find(([k]) => k !== e.pointerId)[1];
                    const d0 = Math.hypot(prev[0] - o[0], prev[1] - o[1]), d1 = Math.hypot(e.clientX - o[0], e.clientY - o[1]);
                    if (d0 > 0 && d1 > 0) zoom(d0 / d1);
                } else turn((e.clientX - prev[0]) * 0.008, (e.clientY - prev[1]) * 0.006);
            });
            for (const n of ['pointerup', 'pointercancel', 'lostpointercapture']) canvas.addEventListener(n, (e) => pts.delete(e.pointerId));
            // ふつうのホイールはページを送る。Ctrl＋ホイール（トラックパッドのピンチ）だけ拡大に使う
            canvas.addEventListener('wheel', (e) => { if (!e.ctrlKey) return; e.preventDefault(); zoom(Math.exp(e.deltaY * 0.004)); }, { passive: false });
            canvas.addEventListener('dblclick', () => this.home());
            canvas.addEventListener('keydown', (e) => {
                const k = { ArrowLeft: [-0.12, 0], ArrowRight: [0.12, 0], ArrowUp: [0, 0.1], ArrowDown: [0, -0.1] }[e.key];
                if (k) turn(...k); else if (e.key === '+' || e.key === ';') zoom(0.85); else if (e.key === '-') zoom(1.18); else return;
                e.preventDefault();
            });
            new IntersectionObserver(([e]) => { this.visible = e.isIntersecting; this.last = performance.now(); this.tick(); }).observe(canvas);
        }
    }

    document.querySelectorAll('.reel').forEach((root) => {
        const go = root.querySelector('[data-r="go"]'), video = root.querySelector('video');
        go.hidden = false;
        go.addEventListener('click', async () => {
            go.disabled = true; go.textContent = '読み込み中';
            const v = root.viewer = new Viewer(root);
            // 動画は 10 秒で首を振って戻る。切り替わりがつながるように、同じ向きから始める
            v.onready = () => { v.S.yaw += 0.22 * Math.sin(video.currentTime / 10 * 2 * Math.PI); root.classList.add('live'); video.pause(); video.hidden = true; go.hidden = true; v.canvas.focus({ preventScroll: true }); };
            try { await v.start(); } catch (err) {
                console.error(err);
                if (!root.classList.contains('live')) go.textContent = err.shown ? err.message : '読み込めませんでした';
            }
        });
    });
})();

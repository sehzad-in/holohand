import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
// Seeded so every load (and every parallel film shard) gets the same sky.
let seedState = 0x9e3779b9;
const rand = () => {
  seedState = (seedState + 0x6d2b79f5) | 0;
  let t = Math.imul(seedState ^ (seedState >>> 15), 1 | seedState);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

// Holographic foil: thin-film colours shared by every shader.
const FOIL = /* glsl */ `
vec3 foil(float t) {
  t = fract(t);
  vec3 a = vec3(0.56, 0.96, 0.88), b = vec3(0.62, 0.70, 1.0), c = vec3(0.90, 0.61, 1.0), d = vec3(1.0, 0.79, 0.64);
  if (t < 0.25) return mix(a, b, t * 4.0);
  if (t < 0.5) return mix(b, c, (t - 0.25) * 4.0);
  if (t < 0.75) return mix(c, d, (t - 0.5) * 4.0);
  return mix(d, a, (t - 0.75) * 4.0);
}`;

const NOISE = /* glsl */ `
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), u.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), u.x), u.y);
}
float fbm(vec2 p) { float v = 0.0, a = 0.5; for (int i = 0; i < 5; i++) { v += a * noise(p); p = p * 2.03 + 7.1; a *= 0.5; } return v; }`;

/** The WebGL backdrop: an aurora that bends toward the hand, drifting dust, and the holographic core. */
export class Stage {
  renderer: THREE.WebGLRenderer;
  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(45, 1, 0.1, 100);
  composer: EffectComposer;
  bloom: UnrealBloomPass;
  core = new THREE.Group();
  coreTarget = { scale: 1, rotY: 0, rotX: 0 };
  coreVisible = 0;
  private coreShown = false;
  private pts: THREE.Points;
  private uni = {
    uTime: { value: 0 },
    uHand: { value: new THREE.Vector3(0, 0, -99) },
    uHand2: { value: new THREE.Vector2(0.5, 0.5) },
    uPress: { value: 0 },
    uPix: { value: 1 },
    uAspect: { value: 1 },
    uLit: { value: 0 },
  };
  private grain: ShaderPass;
  private last = performance.now();

  constructor(public canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance', preserveDrawingBuffer: true });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 1.75));
    this.renderer.setClearColor('#07060c');
    this.camera.position.set(0, 0, 9);

    // Aurora: a full-screen plane far back, drawn in clip space.
    const aurora = new THREE.Mesh(
      new THREE.PlaneGeometry(2, 2),
      new THREE.ShaderMaterial({
        uniforms: this.uni,
        depthWrite: false,
        depthTest: false,
        vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.999, 1.0); }`,
        fragmentShader: `
          uniform float uTime; uniform vec2 uHand2; uniform float uPress; uniform float uAspect; uniform float uLit;
          varying vec2 vUv;
          ${FOIL}
          ${NOISE}
          void main() {
            vec2 p = vUv; p.x *= uAspect;
            vec2 h = uHand2; h.x *= uAspect;
            float t = uTime * 0.035;
            vec2 q = vec2(fbm(p * 1.3 + t), fbm(p * 1.3 - t + 3.7));
            float n = fbm(p * 1.6 + q * 1.8 + vec2(t * 0.6, -t * 0.4));
            // Ribbons of light: bands of the warped field, strongest in the upper half.
            float band = smoothstep(0.25, 0.0, abs(n - 0.52)) * 0.75 + smoothstep(0.55, 0.0, abs(n - 0.5)) * 0.25;
            float shape = smoothstep(-0.1, 0.9, vUv.y) * (0.55 + 0.45 * smoothstep(0.0, 0.6, vUv.x));
            vec3 fc = foil(n * 1.4 + q.x * 0.6 + t);
            fc = max(fc - 0.45, 0.0) * 1.9; // saturate the pastel foil for light in the dark
            vec3 col = fc * band * shape * 0.17;
            // A pool of light under the hand.
            float d = length(p - h);
            col += foil(d * 0.8 - t * 3.0) * exp(-d * d * 7.0) * (0.05 + uPress * 0.1) * uLit;
            // Vignette into ink.
            float v = smoothstep(1.25, 0.25, length((vUv - vec2(0.55, 0.55)) * vec2(1.1, 1.3)));
            gl_FragColor = vec4(vec3(0.022, 0.019, 0.04) + col * v, 1.0);
          }`,
      }),
    );
    aurora.frustumCulled = false;
    aurora.renderOrder = -1;
    this.scene.add(aurora);

    // Dust: tiny points in foil colours, pushed away by the hand.
    const N = reduced ? 900 : 2200;
    const pos = new Float32Array(N * 3), seed = new Float32Array(N);
    for (let i = 0; i < N; i++) {
      pos[i * 3] = (rand() - 0.5) * 22;
      pos[i * 3 + 1] = (rand() - 0.5) * 13;
      pos[i * 3 + 2] = -rand() * 12 + 2;
      seed[i] = rand();
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('seed', new THREE.BufferAttribute(seed, 1));
    this.pts = new THREE.Points(g, new THREE.ShaderMaterial({
      uniforms: this.uni,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      vertexShader: `
        uniform float uTime; uniform vec3 uHand; uniform float uPress; uniform float uPix;
        attribute float seed; varying float vA; varying float vSeed; varying float vNear;
        void main() {
          vec3 p = position;
          p.y += sin(uTime * 0.2 + seed * 40.0) * 0.3;
          p.x += cos(uTime * 0.16 + seed * 30.0) * 0.3;
          vec3 d = p - uHand;
          float r = length(d.xy);
          float push = exp(-r * r * 0.8) * (0.7 + uPress * 1.8);
          p.xy += normalize(d.xy + 1e-4) * push;
          vNear = exp(-r * r * 0.6);
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          gl_Position = projectionMatrix * mv;
          gl_PointSize = (1.0 + seed * 2.2 + push * 2.5) * uPix * (9.0 / -mv.z);
          vA = (0.15 + 0.6 * seed) * (0.6 + 0.4 * sin(uTime * (0.6 + seed) + seed * 60.0)) + push * 0.6;
          vSeed = seed;
        }`,
      fragmentShader: `
        uniform float uTime; varying float vA; varying float vSeed; varying float vNear;
        ${FOIL}
        void main() {
          float d = length(gl_PointCoord - 0.5);
          float a = smoothstep(0.5, 0.0, d) * vA;
          vec3 c = mix(vec3(0.85, 0.84, 0.95), foil(vSeed + uTime * 0.05), 0.55 + vNear * 0.45);
          gl_FragColor = vec4(c, a * 0.75);
        }`,
    }));
    this.scene.add(this.pts);

    // Core: an iridescent thin-film shell around a faint lattice, with two foil orbits.
    const film = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: { uTime: this.uni.uTime },
      vertexShader: `
        uniform float uTime; varying vec3 vN; varying vec3 vV; varying vec3 vP;
        ${NOISE}
        void main() {
          vec3 p = position;
          float w = fbm(p.xy * 1.4 + uTime * 0.15) + fbm(p.yz * 1.4 - uTime * 0.12);
          p += normal * (w - 0.9) * 0.18;
          vN = normalize(normalMatrix * normal);
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          vV = normalize(-mv.xyz); vP = p;
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: `
        uniform float uTime; varying vec3 vN; varying vec3 vV; varying vec3 vP;
        ${FOIL}
        void main() {
          float ndv = max(dot(vN, vV), 0.0);
          float f = pow(1.0 - ndv, 2.4);
          vec3 c = foil(ndv * 1.3 + vP.y * 0.25 + uTime * 0.04);
          float lines = 0.75 + 0.25 * sin(vP.y * 26.0 + uTime * 1.2);
          gl_FragColor = vec4(c * (0.02 + f * 0.55) * lines, 0.05 + f * 0.8);
        }`,
    });
    const shell = new THREE.Mesh(new THREE.IcosahedronGeometry(1.55, 24), film);
    const lattice = new THREE.LineSegments(
      new THREE.EdgesGeometry(new THREE.IcosahedronGeometry(0.9, 1)),
      new THREE.LineBasicMaterial({ color: '#cfd6ff', transparent: true, opacity: 0.35, blending: THREE.AdditiveBlending }),
    );
    const heart = new THREE.Mesh(new THREE.SphereGeometry(0.12, 32, 16), new THREE.MeshBasicMaterial({ color: '#fff4ea' }));
    this.core.add(shell, lattice, heart);
    const orbit = (r: number, col: string, tilt: [number, number], spin: number) => {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(r, 0.006, 6, 200), new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.75, blending: THREE.AdditiveBlending }));
      ring.rotation.set(tilt[0], tilt[1], 0);
      ring.userData.spin = spin;
      this.core.add(ring);
    };
    orbit(2.15, '#8ff5e1', [Math.PI / 2.3, 0.3], 0.18);
    orbit(2.45, '#e59cff', [Math.PI / 1.8, -0.5], -0.12);
    this.core.position.set(1.8, 0.15, 0);
    this.core.scale.setScalar(0.001);
    this.scene.add(this.core);

    this.composer = new EffectComposer(this.renderer);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.7, 0.5, 0.25);
    this.composer.addPass(this.bloom);
    // Film grain keeps the gradients from banding and gives the frame some tooth.
    this.grain = new ShaderPass({
      uniforms: { tDiffuse: { value: null }, uTime: { value: 0 } },
      vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: `uniform sampler2D tDiffuse; uniform float uTime; varying vec2 vUv;
        float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
        void main(){ vec4 c = texture2D(tDiffuse, vUv); float g = h(vUv * 1000.0 + fract(uTime) * 100.0) - 0.5; c.rgb += g * 0.028; gl_FragColor = c; }`,
    });
    this.composer.addPass(this.grain);
    this.composer.addPass(new OutputPass());
    this.resize();
    addEventListener('resize', () => this.resize());
  }

  /** Render scale (1 = full). Lower frees the GPU for hand tracking on integrated graphics. */
  setQuality(q: number) {

    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 1.75) * q);
    this.composer.setPixelRatio?.(this.renderer.getPixelRatio());
    this.resize();
  }

  resize() {
    const w = innerWidth, h = innerHeight;
    this.renderer.setSize(w, h, false);
    this.composer.setSize(w, h);
    this.bloom.resolution.set(w / 2, h / 2);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.uni.uPix.value = this.renderer.getPixelRatio() * Math.min(1.4, h / 800);
    this.uni.uAspect.value = w / h;
    this.core.position.x = w < 900 ? 0 : 1.8;
  }

  /** Hand (or mouse) position in client pixels; press 0..1 heats the field. */
  setHand(x: number | null, y: number | null, press = 0) {
    if (x == null || y == null) { this.uni.uHand.value.set(0, 0, -99); this.lit = 0; return; }
    const v = new THREE.Vector3((x / innerWidth) * 2 - 1, -(y / innerHeight) * 2 + 1, 0.5).unproject(this.camera);
    const dir = v.sub(this.camera.position).normalize();
    const p = this.camera.position.clone().add(dir.multiplyScalar(this.camera.position.z / -dir.z));
    this.uni.uHand.value.lerp(p, 0.5);
    this.uni.uHand2.value.lerp(new THREE.Vector2(x / innerWidth, 1 - y / innerHeight), 0.5);
    this.uni.uPress.value += (press - this.uni.uPress.value) * 0.2;
    this.lit = 1;
  }
  private lit = 0;

  showCore(on: boolean) { this.coreShown = on; }

  frame(now: number) {
    const dt = Math.min(0.05, Math.max(0, (now - this.last) / 1000));
    this.last = now;
    if (!reduced) this.uni.uTime.value += dt;
    this.uni.uLit.value += (this.lit - this.uni.uLit.value) * Math.min(1, dt * 4);
    this.coreVisible += ((this.coreShown ? 1 : 0) - this.coreVisible) * Math.min(1, dt * (this.coreShown ? 4 : 9));
    const c = this.core, t = this.coreTarget;
    const s = Math.max(0.001, this.coreVisible * t.scale);
    c.scale.setScalar(c.scale.x + (s - c.scale.x) * Math.min(1, dt * 10));
    c.rotation.y += (t.rotY - c.rotation.y) * Math.min(1, dt * 8);
    c.rotation.x += (t.rotX - c.rotation.x) * Math.min(1, dt * 8);
    if (!reduced) {
      t.rotY += dt * 0.1;
      for (const ch of c.children) if (ch.userData.spin) ch.rotation.z += ch.userData.spin * dt;
      c.children[1].rotation.y -= dt * 0.35;
      c.children[1].rotation.x += dt * 0.2;
    }
    c.visible = c.scale.x > 0.03;
    this.pts.rotation.y = Math.sin(this.uni.uTime.value * 0.05) * 0.08;
    (this.grain.uniforms.uTime as { value: number }).value = this.uni.uTime.value;
    // tools/make-film.mjs sets __filmSkip while fast-forwarding to its shard: state advances, pixels are skipped.
    if (!(window as unknown as { __filmSkip?: boolean }).__filmSkip) this.composer.render();
  }
}

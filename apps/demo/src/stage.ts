import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;

/** The WebGL backdrop: a particle field that reacts to the hand, plus the holographic core object. */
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
  private uni = { uTime: { value: 0 }, uHand: { value: new THREE.Vector3(0, 0, -99) }, uPress: { value: 0 }, uPix: { value: 1 } };
  private last = performance.now();

  constructor(public canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', preserveDrawingBuffer: true });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 1.75));
    this.renderer.setClearColor('#040914');
    this.camera.position.set(0, 0, 9);
    this.scene.fog = new THREE.FogExp2('#040914', 0.06);

    // Particle field.
    const N = reduced ? 1200 : 2600;
    const pos = new Float32Array(N * 3), seed = new Float32Array(N);
    for (let i = 0; i < N; i++) {
      pos[i * 3] = (Math.random() - 0.5) * 22;
      pos[i * 3 + 1] = (Math.random() - 0.5) * 13;
      pos[i * 3 + 2] = -Math.random() * 12 + 2;
      seed[i] = Math.random();
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('seed', new THREE.BufferAttribute(seed, 1));
    const m = new THREE.ShaderMaterial({
      uniforms: this.uni,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      vertexShader: `
        uniform float uTime; uniform vec3 uHand; uniform float uPress; uniform float uPix;
        attribute float seed; varying float vA; varying float vWarm;
        void main() {
          vec3 p = position;
          p.y += sin(uTime * 0.25 + seed * 40.0) * 0.25;
          p.x += cos(uTime * 0.2 + seed * 30.0) * 0.25;
          vec3 d = p - uHand; d.z *= 0.4;
          float r = length(d.xy);
          float push = exp(-r * r * 0.9) * (0.9 + uPress * 1.6);
          p.xy += normalize(d.xy + 1e-4) * push;
          vWarm = exp(-r * r * 1.2) * uPress;
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          gl_Position = projectionMatrix * mv;
          gl_PointSize = (1.4 + seed * 2.6 + push * 3.0) * uPix * (9.0 / -mv.z);
          vA = 0.25 + 0.75 * seed + push * 0.8;
        }`,
      fragmentShader: `
        varying float vA; varying float vWarm;
        void main() {
          float d = length(gl_PointCoord - 0.5);
          float a = smoothstep(0.5, 0.0, d) * vA;
          vec3 c = mix(vec3(0.37, 0.95, 1.0), vec3(1.0, 0.72, 0.42), clamp(vWarm, 0.0, 1.0));
          gl_FragColor = vec4(c, a * 0.8);
        }`,
    });
    this.pts = new THREE.Points(g, m);
    this.scene.add(this.pts);

    // Holographic core: wire shell, fresnel heart, orbit rings.
    const holo = new THREE.Color('#5ef2ff'), lilac = new THREE.Color('#b98cff');
    const shell = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.IcosahedronGeometry(1.5, 1)), new THREE.LineBasicMaterial({ color: holo, transparent: true, opacity: 0.85 }));
    const inner = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.IcosahedronGeometry(0.95, 0)), new THREE.LineBasicMaterial({ color: lilac, transparent: true, opacity: 0.9 }));
    const heart = new THREE.Mesh(
      new THREE.SphereGeometry(0.62, 48, 32),
      new THREE.ShaderMaterial({
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        uniforms: { uTime: this.uni.uTime },
        vertexShader: `varying vec3 vN; varying vec3 vV; varying vec3 vP; void main(){ vN = normalize(normalMatrix * normal); vec4 mv = modelViewMatrix * vec4(position,1.0); vV = normalize(-mv.xyz); vP = position; gl_Position = projectionMatrix * mv; }`,
        fragmentShader: `uniform float uTime; varying vec3 vN; varying vec3 vV; varying vec3 vP; void main(){ float f = pow(1.0 - max(dot(vN, vV), 0.0), 2.2); float scan = 0.55 + 0.45 * sin(vP.y * 40.0 - uTime * 3.0); vec3 c = mix(vec3(0.36,0.95,1.0), vec3(0.73,0.55,1.0), f); gl_FragColor = vec4(c * (0.25 + f * 1.4) * scan, 0.25 + f); }`,
      }),
    );
    this.core.add(shell, inner, heart);
    for (let i = 0; i < 3; i++) {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(2.1 + i * 0.32, 0.008, 8, 160), new THREE.MeshBasicMaterial({ color: i === 1 ? lilac : holo, transparent: true, opacity: 0.7 }));
      ring.rotation.set(Math.PI / 2 + i * 0.5, i * 0.7, 0);
      ring.userData.spin = (i + 1) * 0.15 * (i % 2 ? -1 : 1);
      this.core.add(ring);
    }
    this.core.position.set(1.6, 0.1, 0);
    this.core.scale.setScalar(0.001);
    this.scene.add(this.core);

    this.composer = new EffectComposer(this.renderer);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.95, 0.4, 0.32);
    this.composer.addPass(this.bloom);
    this.composer.addPass(new OutputPass());
    this.resize();
    addEventListener('resize', () => this.resize());
  }

  resize() {
    const w = innerWidth, h = innerHeight;
    this.renderer.setSize(w, h, false);
    this.composer.setSize(w, h);
    this.bloom.resolution.set(w / 2, h / 2);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.uni.uPix.value = this.renderer.getPixelRatio() * Math.min(1.4, h / 800);
    this.core.position.x = w < 900 ? 0 : 1.6;
  }

  /** Hand (or mouse) position in client pixels; press 0..1 heats the field. */
  setHand(x: number | null, y: number | null, press = 0) {
    if (x == null || y == null) { this.uni.uHand.value.set(0, 0, -99); return; }
    const v = new THREE.Vector3((x / innerWidth) * 2 - 1, -(y / innerHeight) * 2 + 1, 0.5).unproject(this.camera);
    const dir = v.sub(this.camera.position).normalize();
    const p = this.camera.position.clone().add(dir.multiplyScalar(this.camera.position.z / -dir.z));
    this.uni.uHand.value.lerp(p, 0.5);
    this.uni.uPress.value += (press - this.uni.uPress.value) * 0.2;
  }

  showCore(on: boolean) { this.coreShown = on; }

  frame(now: number) {
    const dt = Math.min(0.05, (now - this.last) / 1000);
    this.last = now;
    if (!reduced) this.uni.uTime.value += dt;
    this.coreVisible += ((this.coreShown ? 1 : 0) - this.coreVisible) * Math.min(1, dt * (this.coreShown ? 5 : 9));
    const c = this.core, t = this.coreTarget;
    const s = Math.max(0.001, this.coreVisible * t.scale);
    c.scale.setScalar(c.scale.x + (s - c.scale.x) * Math.min(1, dt * 10));
    c.rotation.y += (t.rotY - c.rotation.y) * Math.min(1, dt * 8);
    c.rotation.x += (t.rotX - c.rotation.x) * Math.min(1, dt * 8);
    if (!reduced) {
      t.rotY += dt * 0.12;
      for (const ch of c.children) if (ch.userData.spin) ch.rotation.z += ch.userData.spin * dt;
      c.children[1].rotation.y -= dt * 0.5;
    }
    c.visible = c.scale.x > 0.03;
    this.pts.rotation.y = Math.sin(this.uni.uTime.value * 0.05) * 0.08;
    this.composer.render();
  }
}

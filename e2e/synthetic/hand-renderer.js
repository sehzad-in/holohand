// Procedural CG hand used to generate fake-webcam videos for e2e tests.
// Real MediaPipe HandLandmarker detects it, so tests exercise the full camera -> model -> gesture pipeline.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

export const W = 640, H = 480;
const V = (x, y, z) => new THREE.Vector3(x, y, z);

export function makeRenderer(canvas) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
  renderer.setSize(W, H, false);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#6b6f78');
  const cam = new THREE.PerspectiveCamera(50, W / H, 1, 500);
  cam.position.set(0, 0, 46);
  scene.add(new THREE.HemisphereLight('#fff6ee', '#4a4040', 1.6));
  const key = new THREE.DirectionalLight('#ffffff', 2.2);
  key.position.set(20, 30, 50);
  scene.add(key);
  const skin = new THREE.MeshStandardMaterial({ color: '#d9a07e', roughness: 0.65, metalness: 0, side: THREE.DoubleSide });
  const sph = new THREE.SphereGeometry(1, 24, 16);
  const palmGeo = new RoundedBoxGeometry(9.0, 9.6, 2.8, 5, 1.3);
  const root = new THREE.Group();
  scene.add(root);
  const temp = [];

  function capsule(g, a, b, ra, rb = ra) {
    for (const [p, r] of [[a, ra], [b, rb]]) {
      const s = new THREE.Mesh(sph, skin);
      s.position.copy(p);
      s.scale.setScalar(r);
      g.add(s);
    }
    const geo = new THREE.CylinderGeometry(rb, ra, 1, 24, 1, true);
    temp.push(geo);
    const c = new THREE.Mesh(geo, skin);
    c.position.copy(a.clone().add(b).multiplyScalar(0.5));
    c.scale.set(1, a.distanceTo(b), 1);
    c.quaternion.setFromUnitVectors(V(0, 1, 0), b.clone().sub(a).normalize());
    g.add(c);
  }

  function hand(pose) {
    const g = new THREE.Group();
    const palm = new THREE.Mesh(palmGeo, skin);
    palm.position.set(0, 0.2, 0);
    g.add(palm);
    const heel = new THREE.Mesh(sph, skin);
    heel.scale.set(4.2, 2.6, 1.6);
    heel.position.set(0.4, -3.6, 0.3);
    g.add(heel);
    capsule(g, V(0, -4.5, -0.3), V(0, -30, -2), 3.4, 3.9);
    const fingers = [
      { bx: -3.2, by: 4.4, L: [4.4, 2.6, 2.1], r: 1.0, splay: 8, curl: pose.index ?? 0 },
      { bx: -1.05, by: 4.8, L: [4.8, 3.0, 2.3], r: 1.05, splay: 2, curl: pose.middle ?? 0 },
      { bx: 1.15, by: 4.6, L: [4.5, 2.8, 2.2], r: 1.0, splay: -4, curl: pose.ring ?? 0 },
      { bx: 3.25, by: 3.9, L: [3.6, 2.2, 1.9], r: 0.88, splay: -11, curl: pose.pinky ?? 0 },
    ];
    const chains = [];
    for (const f of fingers) {
      let p = V(f.bx, f.by, 0.3);
      const sp = THREE.MathUtils.degToRad(f.splay);
      let ang = 0;
      const pts = [p.clone()];
      const flex = [f.curl * 85, f.curl * 100, f.curl * 70];
      for (let i = 0; i < 3; i++) {
        ang += THREE.MathUtils.degToRad(flex[i]);
        p = p.clone().add(V(-Math.sin(sp) * Math.cos(ang), Math.cos(sp) * Math.cos(ang), Math.sin(ang)).multiplyScalar(f.L[i]));
        pts.push(p.clone());
      }
      for (let i = 0; i < 3; i++) capsule(g, pts[i], pts[i + 1], f.r * (1 - i * 0.08), f.r * (1 - (i + 1) * 0.08));
      chains.push(pts);
    }
    const tb = V(-3.8, -2.2, 0.6);
    let tp;
    const pinch = pose.pinch ?? 0;
    if (pinch > 0) {
      // pinchTo: 0 index (click), 1 middle (right click), 3 pinky (zoom). The thumb crosses the palm to meet it.
      const to = Math.round(pose.pinchTo ?? 0);
      const idxTip = chains[to][3];
      const tip = V(-9.5, 3.0, 2.0).lerp(idxTip.clone().add(V(-0.25, -0.2, 0.5)), pinch);
      const mcp = V(-6.0, -0.8, 1.4).lerp(V(-5.4 + to * 1.1, 0.6, 2.6 + to * 0.3), pinch);
      const ip = mcp.clone().lerp(tip, 0.55).add(V(-0.8, -0.3, 0.6));
      tp = [tb, mcp, ip, tip];
    } else {
      const k = pose.thumbFold ?? 0;
      tp = [tb, V(-6.2, -0.8, 1.2).lerp(V(-4.0, 0.0, 2.5), k), V(-8.0, 1.2, 1.8).lerp(V(-2.0, 1.0, 3.2), k), V(-9.5, 3.0, 2.0).lerp(V(-0.3, 1.6, 3.4), k)];
    }
    for (let i = 0; i < 3; i++) capsule(g, tp[i], tp[i + 1], 1.25 - i * 0.12, 1.25 - (i + 1) * 0.12);
    g.position.set(pose.x ?? 0, pose.y ?? 0, pose.z ?? 0);
    g.rotation.set(pose.tilt ?? 0, 0, pose.roll ?? 0);
    const s = pose.scale ?? 1;
    g.scale.set(pose.side === 'left' ? -s : s, s, s);
    return g;
  }

  function render(poses) {
    root.clear();
    temp.splice(0).forEach((g) => g.dispose());
    for (const p of poses) root.add(hand(p));
    renderer.render(scene, cam);
  }
  return { render };
}

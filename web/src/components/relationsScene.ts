import * as THREE from 'three';
import { STATUS_COLOR, type RGraph } from '../relations';

/**
 * The WebGL side of Relations 3D: features as instanced spheres, families as rings and content as
 * squares (sprites, so they face the camera as in the design), edges in one line buffer, and an
 * eased orbit camera. React keeps the state; this draws it.
 */

const BG = new THREE.Color('#0B0E13');
const ACCENT = new THREE.Color('#5EE0C1');
const EDGE: Record<string, { color: THREE.Color; mix: number }> = {
  // Every feature has one: kept faint, or a family becomes a starburst of lines. Lit when in focus.
  belongs: { color: new THREE.Color('#4A5266'), mix: 0.9 },
  similar: { color: new THREE.Color('#8891A5'), mix: 0.3 },
  documents: { color: new THREE.Color('#8891A5'), mix: 0.2 },
};
/** Nodes beyond the neighbourhood fade to 13% (blended into the background). */
const FADE = 0.87;

export const SIZE = { family: 54, feature: 8, content: 8 };
const DIST_BASE = { overview: 1500, family: 700, feature: 240, content: 160, min: 50, max: 3200 };
const PITCH_MAX = 1.35;

function canvasTexture(draw: (g: CanvasRenderingContext2D, s: number) => void, size = 128) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  draw(c.getContext('2d')!, size);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

const ring = (width: number) =>
  canvasTexture((g, s) => {
    g.strokeStyle = '#fff';
    g.lineWidth = width;
    g.beginPath();
    g.arc(s / 2, s / 2, s / 2 - width, 0, Math.PI * 2);
    g.stroke();
    g.fillStyle = 'rgba(255,255,255,0.06)';
    g.fill();
  });

const square = (filled: boolean) =>
  canvasTexture((g, s) => {
    const p = s * 0.12;
    g.beginPath();
    g.roundRect(p, p, s - 2 * p, s - 2 * p, s * 0.1);
    if (filled) {
      g.fillStyle = '#C8CEDA';
      g.fill();
    } else {
      g.fillStyle = 'rgba(11,14,19,0.7)';
      g.fill();
      g.strokeStyle = '#C8CEDA';
      g.lineWidth = s * 0.12;
      g.stroke();
    }
  });

export interface Style {
  focus: number | null;
  hover: number | null;
  /** Steps from the focus; nodes missing from it fade. Null: nothing fades. */
  hop: Map<number, number> | null;
}

export interface Projected {
  x: number;
  y: number;
  /** On-screen radius in pixels. */
  r: number;
  /** In front of the camera. */
  visible: boolean;
}

export interface RelationsScene {
  setGraph(g: RGraph): void;
  setStyle(s: Style): void;
  flyTo(i: number | null): void;
  orbit(d: number): void;
  tilt(d: number): void;
  zoom(f: number): void;
  setAuto(on: boolean): void;
  /** Auto-orbit pauses while the pointer is over the map. */
  setPointerOver(on: boolean): void;
  project(i: number): Projected;
  /** The node under a point (canvas pixels), if any. */
  pick(x: number, y: number): number | null;
  onFrame(cb: () => void): void;
  dispose(): void;
}

export function createRelationsScene(host: HTMLElement): RelationsScene {
  const DIST = { ...DIST_BASE };
  /** Showing the whole map (no focus): a new graph refits the camera. */
  let overview = true;
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(2, window.devicePixelRatio));
  renderer.setClearColor(0x000000, 0);
  host.appendChild(renderer.domElement);
  renderer.domElement.setAttribute('aria-hidden', 'true');

  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog(BG, 800, 3000);
  const camera = new THREE.PerspectiveCamera(50, 1, 5, 9000);
  scene.add(camera);
  scene.add(new THREE.AmbientLight(0xffffff, 1.1));
  const light = new THREE.DirectionalLight(0xffffff, 2.2);
  light.position.set(-1, 1.2, 1);
  camera.add(light);

  const textures = { ring: ring(6), focus: ring(10), msq: square(true), csq: square(false) };
  const sphere = new THREE.SphereGeometry(1, 16, 10);
  const sphereMat = new THREE.MeshStandardMaterial({ roughness: 0.35, metalness: 0.05 });
  let features: THREE.InstancedMesh | undefined;
  let sprites: THREE.Sprite[] = [];
  let lines: THREE.LineSegments | undefined;
  const focusRing = new THREE.Sprite(
    new THREE.SpriteMaterial({ map: textures.focus, color: ACCENT, depthTest: false, transparent: true }),
  );
  const hoverRing = new THREE.Sprite(
    new THREE.SpriteMaterial({ map: textures.ring, color: 0xe7eaf0, depthTest: false, transparent: true }),
  );
  focusRing.renderOrder = hoverRing.renderOrder = 10;
  focusRing.visible = hoverRing.visible = false;
  scene.add(focusRing, hoverRing);

  let graph: RGraph | undefined;
  /** Node index → its instance (features) or sprite. */
  let slot: number[] = [];
  const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
  const cam = { yaw: 0.7, pitch: 0.38, dist: 2600, target: new THREE.Vector3() };
  const goal = { yaw: 0.7, pitch: 0.38, dist: 2600, target: new THREE.Vector3() };
  let auto = !reduced;
  let over = false;
  let frameCb: (() => void) | undefined;
  let width = 1;
  let height = 1;

  const sizeOf = (i: number) => {
    const n = graph!.nodes[i]!;
    return SIZE[n.kind];
  };

  function clearGraph() {
    if (features) {
      scene.remove(features);
      features.dispose();
    }
    for (const s of sprites) {
      scene.remove(s);
      s.material.dispose();
    }
    if (lines) {
      scene.remove(lines);
      lines.geometry.dispose();
      (lines.material as THREE.Material).dispose();
    }
    sprites = [];
  }

  /** The ring of families lies flat, so its width is what has to fit: the horizontal field of view. */
  let extent = 900;
  function fitOverview() {
    const halfH = Math.tan((camera.fov * Math.PI) / 360) * Math.min(Math.max(camera.aspect, 0.6), 1.8);
    DIST.overview = Math.min(6000, (extent / halfH) * 1.08);
    DIST.max = Math.max(3200, DIST.overview * 1.5);
    if (overview) goal.dist = DIST.overview;
  }

  function setGraph(g: RGraph) {
    clearGraph();
    graph = g;
    slot = new Array(g.nodes.length).fill(-1);
    // The overview fits most of the graph (90% of its nodes), not its outliers: the ring of families
    // fills the view instead of floating small in the middle.
    const radii = g.nodes.map((n) => Math.hypot(...n.pos)).sort((a, b) => a - b);
    extent = Math.max(300, radii[Math.floor(radii.length * 0.9)] ?? 300);
    fitOverview();
    const featureNodes = g.nodes.map((n, i) => [n, i] as const).filter(([n]) => n.kind === 'feature');
    features = new THREE.InstancedMesh(sphere, sphereMat, Math.max(1, featureNodes.length));
    features.count = featureNodes.length;
    const m = new THREE.Matrix4();
    featureNodes.forEach(([n, i], k) => {
      slot[i] = k;
      m.makeScale(SIZE.feature / 2, SIZE.feature / 2, SIZE.feature / 2).setPosition(...n.pos);
      features!.setMatrixAt(k, m);
      features!.setColorAt(k, new THREE.Color(STATUS_COLOR[n.item!.stage]));
    });
    features.instanceMatrix.needsUpdate = true;
    features.computeBoundingSphere();
    scene.add(features);

    g.nodes.forEach((n, i) => {
      if (n.kind === 'feature') return;
      const map =
        n.kind === 'family' ? textures.ring : n.link?.origin === 'microsoft' ? textures.msq : textures.csq;
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map, transparent: true, depthWrite: false }));
      s.position.set(...n.pos);
      s.scale.setScalar(SIZE[n.kind]);
      if (n.kind === 'family') s.material.color.set('#E7EAF0');
      slot[i] = sprites.length;
      sprites.push(s);
      scene.add(s);
    });

    const pos = new Float32Array(g.edges.length * 6);
    g.edges.forEach((e, k) => {
      pos.set(g.nodes[e.a]!.pos, k * 6);
      pos.set(g.nodes[e.b]!.pos, k * 6 + 3);
    });
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(g.edges.length * 6), 3));
    lines = new THREE.LineSegments(geo, new THREE.LineBasicMaterial({ vertexColors: true }));
    scene.add(lines);
    setStyle({ focus: null, hover: null, hop: null });
  }

  function setStyle({ focus, hover, hop }: Style) {
    if (!graph || !features) return;
    const g = graph;
    const c = new THREE.Color();
    const faded = (i: number) => hop !== null && !hop.has(i);
    g.nodes.forEach((n, i) => {
      const k = slot[i]!;
      if (n.kind === 'feature') {
        c.set(STATUS_COLOR[n.item!.stage]);
        if (faded(i)) c.lerp(BG, FADE);
        features!.setColorAt(k, c);
      } else {
        sprites[k]!.material.opacity = faded(i) ? 1 - FADE : 1;
      }
    });
    if (features.instanceColor) features.instanceColor.needsUpdate = true;

    const col = lines!.geometry.getAttribute('color') as THREE.BufferAttribute;
    g.edges.forEach((e, k) => {
      const touches = focus !== null && (e.a === focus || e.b === focus);
      // A focused family touches every one of its features: those lines show, but quietly.
      const quiet = touches && g.nodes[focus]!.kind === 'family';
      const hot = touches && !quiet;
      const style = EDGE[e.kind]!;
      c.copy(hot ? ACCENT : style.color);
      if (!hot) c.lerp(BG, quiet ? 0.45 : style.mix);
      if (faded(e.a) || faded(e.b)) c.lerp(BG, FADE);
      col.setXYZ(k * 2, c.r, c.g, c.b);
      col.setXYZ(k * 2 + 1, c.r, c.g, c.b);
    });
    col.needsUpdate = true;

    const place = (ring: THREE.Sprite, i: number | null, scale: number) => {
      ring.visible = i !== null && i < g.nodes.length;
      if (i === null || !ring.visible) return;
      ring.position.set(...g.nodes[i]!.pos);
      ring.scale.setScalar(sizeOf(i) * scale);
    };
    place(focusRing, focus, 1.9);
    place(hoverRing, hover !== focus ? hover : null, 1.6);
  }

  function flyTo(i: number | null) {
    overview = i === null || !graph;
    if (i === null || !graph) {
      goal.target.set(0, 0, 0);
      goal.dist = DIST.overview;
      goal.pitch = 0.42;
      return;
    }
    const n = graph.nodes[i]!;
    goal.target.set(...n.pos);
    goal.dist = DIST[n.kind];
  }

  const clampPitch = (p: number) => Math.max(-PITCH_MAX, Math.min(PITCH_MAX, p));
  const clampDist = (d: number) => Math.max(DIST.min, Math.min(DIST.max, d));

  function place() {
    const cp = Math.cos(cam.pitch);
    camera.position.set(
      cam.target.x + cam.dist * cp * Math.sin(cam.yaw),
      cam.target.y + cam.dist * Math.sin(cam.pitch),
      cam.target.z + cam.dist * cp * Math.cos(cam.yaw),
    );
    camera.lookAt(cam.target);
    const fog = scene.fog as THREE.Fog;
    fog.near = cam.dist * 0.55;
    fog.far = cam.dist * 2.4;
  }

  const v = new THREE.Vector3();
  const toCam = new THREE.Vector3();
  function project(i: number): Projected {
    if (!graph?.nodes[i]) return { x: 0, y: 0, r: 0, visible: false };
    v.set(...graph.nodes[i]!.pos);
    camera.getWorldDirection(toCam);
    const depth = v.clone().sub(camera.position).dot(toCam);
    v.project(camera);
    const focal = height / 2 / Math.tan((camera.fov * Math.PI) / 360);
    return {
      x: ((v.x + 1) / 2) * width,
      y: ((1 - v.y) / 2) * height,
      r: depth > 0 ? ((sizeOf(i) / 2) * focal) / depth : 0,
      visible: depth > 0 && v.z < 1,
    };
  }

  function pick(x: number, y: number): number | null {
    if (!graph) return null;
    let best: number | null = null;
    let bestD = Infinity;
    for (let i = 0; i < graph.nodes.length; i++) {
      const p = project(i);
      if (!p.visible) continue;
      const d = Math.hypot(p.x - x, p.y - y);
      // Generous: small, far-away points are still easy to hit.
      const reach = Math.max(14, p.r + 6);
      // Prefer the nearest node to the camera among close hits: a smaller distance relative to reach.
      if (d <= reach && d / reach < bestD) {
        bestD = d / reach;
        best = i;
      }
    }
    return best;
  }

  const resize = () => {
    width = Math.max(1, host.clientWidth);
    height = Math.max(1, host.clientHeight);
    renderer.setSize(width, height, false);
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    fitOverview();
  };
  const ro = new ResizeObserver(resize);
  ro.observe(host);
  resize();

  let raf = 0;
  const step = () => {
    if (auto && !over) goal.yaw += 0.0018;
    const ease = reduced ? 1 : 0.1;
    cam.yaw += (goal.yaw - cam.yaw) * ease;
    cam.pitch += (goal.pitch - cam.pitch) * ease;
    cam.dist += (goal.dist - cam.dist) * ease;
    cam.target.lerp(goal.target, ease);
    place();
    renderer.render(scene, camera);
    frameCb?.();
    raf = requestAnimationFrame(step);
  };
  raf = requestAnimationFrame(step);

  return {
    setGraph,
    setStyle,
    flyTo,
    orbit: (d) => {
      goal.yaw += d;
    },
    tilt: (d) => {
      goal.pitch = clampPitch(goal.pitch + d);
    },
    zoom: (f) => {
      goal.dist = clampDist(goal.dist * f);
    },
    setAuto: (on) => {
      auto = on;
    },
    setPointerOver: (on) => {
      over = on;
    },
    project,
    pick,
    onFrame: (cb) => {
      frameCb = cb;
    },
    dispose: () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      clearGraph();
      sphere.dispose();
      sphereMat.dispose();
      Object.values(textures).forEach((t) => t.dispose());
      focusRing.material.dispose();
      hoverRing.material.dispose();
      renderer.dispose();
      renderer.domElement.remove();
    },
  };
}

/** Drag-orbit sensitivity, shared with the component's pointer handling. */
export const DRAG = { yaw: 0.006, pitch: 0.005 };

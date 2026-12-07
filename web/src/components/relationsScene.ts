// Copyright (c) 2026 Alexander Meijers. All rights reserved. See LICENSE.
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
/** With a focus, what isn't connected to it all but disappears, so the neighbourhood stands out. */
const FADE_FOCUS = 0.92;
/** Node sizes by steps from the focus (0 is the focus); anything further away, or faded, shrinks. */
const GROW = [2, 1.5, 1.1];
const SHRINK = 0.6;

export const SIZE = { family: 54, feature: 8, content: 8 };
const DIST_BASE = { overview: 1500, family: 700, feature: 240, content: 160, min: 50, max: 3200 };
const PITCH_MAX = 1.35;
const OVERVIEW_PITCH = 0.42;
/** Auto-orbit, radians per second (a full turn in about a minute). */
const AUTO_SPEED = 0.1;
/** How quickly the camera eases to where it is going (per second). */
const EASE_RATE = 6;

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
  /** Moves the hover ring only: cheap, called on pointer moves. */
  setHover(i: number | null): void;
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
  /** Draws the next frame even if nothing moved (e.g. new labels to place). */
  /**
   * Bands at the top and bottom of the canvas (pixels) covered by the path, help, camera controls and
   * legend: the overview is framed in what's left.
   */
  setInsets(top: number, bottom: number): void;
  redraw(): void;
  /** Where the drawn map sits in the canvas, 0–1 (for tests): the box around 96% of the nodes. */
  frame(): { x0: number; y0: number; x1: number; y1: number };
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
  let first = true;
  let dirty = true;
  /** Node index → its instance (features) or sprite. */
  let slot: number[] = [];
  const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
  const cam = { yaw: 0.7, pitch: OVERVIEW_PITCH, dist: 2600, target: new THREE.Vector3() };
  const goal = { yaw: 0.7, pitch: OVERVIEW_PITCH, dist: 2600, target: new THREE.Vector3() };
  let auto = !reduced;
  let over = false;
  let frameCb: (() => void) | undefined;
  let width = 1;
  let height = 1;

  /** Each node's size factor from the current style (1 when nothing is focused). */
  let grow: Float32Array = new Float32Array(0);
  const sizeOf = (i: number) => {
    const n = graph!.nodes[i]!;
    return SIZE[n.kind] * (grow[i] ?? 1);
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

  /**
   * The overview frames the map. The camera turns around the middle of the nodes (not the world origin:
   * big families pull the mass to one side), raised or lowered so that, seen from above at an angle,
   * the near side doesn't sink to the bottom of the view. The distance is fitted to the box around
   * 96% of the nodes as they appear on screen, a few rounds, for this canvas shape.
   */
  const home = { target: new THREE.Vector3(), dist: DIST_BASE.overview };
  const probe = new THREE.PerspectiveCamera();
  const pv = new THREE.Vector3();
  function boxFrom(cam: THREE.PerspectiveCamera) {
    const g = graph!;
    const xs: number[] = [];
    const ys: number[] = [];
    for (const n of g.nodes) {
      pv.set(...n.pos).project(cam);
      if (pv.z < 1) {
        xs.push(pv.x);
        ys.push(pv.y);
      }
    }
    xs.sort((a, b) => a - b);
    ys.sort((a, b) => a - b);
    const at = (a: number[], q: number) => a[Math.min(a.length - 1, Math.floor(a.length * q))] ?? 0;
    return { x0: at(xs, 0.02), x1: at(xs, 0.98), y0: at(ys, 0.02), y1: at(ys, 0.98) };
  }
  function aim(c: THREE.PerspectiveCamera, target: THREE.Vector3, yaw: number, pitch: number, dist: number) {
    const cp = Math.cos(pitch);
    c.position.set(
      target.x + dist * cp * Math.sin(yaw),
      target.y + dist * Math.sin(pitch),
      target.z + dist * cp * Math.cos(yaw),
    );
    c.lookAt(target);
    c.updateMatrixWorld();
  }
  let insetTop = 0;
  let insetBottom = 0;
  function fitOverview() {
    if (!graph || graph.nodes.length === 0) return;
    // The free band between the overlays, in normalised device coordinates (-1 bottom, 1 top).
    const free = Math.max(0.3, 1 - (insetTop + insetBottom) / height);
    const freeMid = (insetBottom - insetTop) / height;
    const nodes = graph.nodes;
    // The middle of the map as a shape (the box around 96% of the nodes, seen from above), so turning
    // keeps it in place; the mean would sit inside the biggest families.
    const q = (d: number) => {
      const v = nodes.map((n) => n.pos[d]!).sort((x, y) => x - y);
      return (v[Math.floor(v.length * 0.02)]! + v[Math.min(v.length - 1, Math.floor(v.length * 0.98))]!) / 2;
    };
    const mid = new THREE.Vector3(q(0), q(1), q(2));
    probe.fov = camera.fov;
    probe.aspect = camera.aspect;
    probe.near = camera.near;
    probe.far = camera.far;
    probe.updateProjectionMatrix();
    const target = mid.clone();
    let dist = home.dist;
    const halfTan = Math.tan((camera.fov * Math.PI) / 360);
    // Seen from eight sides, so the fit holds while the map turns.
    const yaws = Array.from({ length: 8 }, (_, k) => goal.yaw + (k * Math.PI) / 4);
    for (let round = 0; round < 6; round++) {
      let span = 0;
      let cy = 0;
      for (const yaw of yaws) {
        aim(probe, target, yaw, OVERVIEW_PITCH, dist);
        const b = boxFrom(probe);
        span = Math.max(span, (b.x1 - b.x0) / 2 / 0.86, (b.y1 - b.y0) / 2 / (0.9 * free));
        cy += (b.y0 + b.y1) / 2 / yaws.length;
      }
      // Lift or lower the aim so the box sits in the middle of the free band.
      target.y += ((cy - freeMid) * dist * halfTan) / Math.cos(OVERVIEW_PITCH);
      dist = Math.min(6000, Math.max(300, dist * span));
    }
    home.target.copy(target);
    home.dist = dist;
    DIST.overview = dist;
    DIST.max = Math.max(3200, dist * 1.6);
    if (overview) {
      goal.target.copy(home.target);
      goal.dist = home.dist;
    }
  }

  function setGraph(g: RGraph) {
    clearGraph();
    graph = g;
    slot = new Array(g.nodes.length).fill(-1);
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
    setStyle({ focus: null, hop: null });
    if (first && overview) {
      first = false;
      cam.target.copy(goal.target);
      cam.dist = goal.dist;
    }
    dirty = true;
  }

  function setStyle({ focus, hop }: Style) {
    if (!graph || !features) return;
    const g = graph;
    const c = new THREE.Color();
    const faded = (i: number) => hop !== null && !hop.has(i);
    // A focus with a neighbourhood: fade the rest further, and size nodes by their distance to it.
    const fade = focus !== null && hop !== null ? FADE_FOCUS : FADE;
    grow = new Float32Array(g.nodes.length).fill(1);
    if (focus !== null && hop !== null)
      g.nodes.forEach((n, i) => {
        const d = hop.get(i);
        // Families keep their size: they are the landmarks.
        if (n.kind !== 'family') grow[i] = d === undefined ? SHRINK : (GROW[d] ?? 1);
      });
    const m = new THREE.Matrix4();
    g.nodes.forEach((n, i) => {
      const k = slot[i]!;
      if (n.kind === 'feature') {
        c.set(STATUS_COLOR[n.item!.stage]);
        if (faded(i)) c.lerp(BG, fade);
        features!.setColorAt(k, c);
        const r = (SIZE.feature / 2) * grow[i]!;
        features!.setMatrixAt(k, m.makeScale(r, r, r).setPosition(...n.pos));
      } else {
        sprites[k]!.material.opacity = faded(i) ? 1 - fade : 1;
        sprites[k]!.scale.setScalar(SIZE[n.kind] * grow[i]!);
      }
    });
    if (features.instanceColor) features.instanceColor.needsUpdate = true;
    features.instanceMatrix.needsUpdate = true;
    features.computeBoundingSphere();

    const col = lines!.geometry.getAttribute('color') as THREE.BufferAttribute;
    g.edges.forEach((e, k) => {
      const touches = focus !== null && (e.a === focus || e.b === focus);
      // A focused family touches every one of its features: those lines show, but quietly.
      const quiet = touches && g.nodes[focus]!.kind === 'family';
      const hot = touches && !quiet;
      const style = EDGE[e.kind]!;
      c.copy(hot ? ACCENT : style.color);
      if (!hot) c.lerp(BG, quiet ? 0.45 : style.mix);
      if (faded(e.a) || faded(e.b)) c.lerp(BG, fade);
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
    focusAt = focus;
    setHover(hoverAt);
    dirty = true;
  }

  let focusAt: number | null = null;
  let hoverAt: number | null = null;
  function setHover(i: number | null) {
    hoverAt = i;
    const show = i !== null && i !== focusAt && !!graph && i < graph.nodes.length;
    hoverRing.visible = show;
    if (show) {
      hoverRing.position.set(...graph!.nodes[i]!.pos);
      hoverRing.scale.setScalar(sizeOf(i) * 1.6);
    }
    dirty = true;
  }

  function flyTo(i: number | null) {
    overview = i === null || !graph;
    if (i === null || !graph) {
      goal.target.copy(home.target);
      goal.dist = home.dist;
      goal.pitch = OVERVIEW_PITCH;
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
    camera.updateMatrixWorld();
    camera.getWorldDirection(toCam);
    const fog = scene.fog as THREE.Fog;
    fog.near = cam.dist * 0.55;
    fog.far = cam.dist * 2.4;
  }

  const v = new THREE.Vector3();
  const w = new THREE.Vector3();
  const toCam = new THREE.Vector3();
  let focal = 1;
  function project(i: number): Projected {
    if (!graph?.nodes[i]) return { x: 0, y: 0, r: 0, visible: false };
    v.set(...graph.nodes[i]!.pos);
    const depth = w.copy(v).sub(camera.position).dot(toCam);
    v.project(camera);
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
    focal = height / 2 / Math.tan((camera.fov * Math.PI) / 360);
    fitOverview();
    dirty = true;
  };
  const ro = new ResizeObserver(resize);
  ro.observe(host);
  resize();

  let raf = 0;
  let last = performance.now();
  const settled = () =>
    Math.abs(goal.yaw - cam.yaw) < 1e-4 &&
    Math.abs(goal.pitch - cam.pitch) < 1e-4 &&
    Math.abs(goal.dist - cam.dist) < 0.05 &&
    cam.target.distanceToSquared(goal.target) < 0.01;
  const step = (now: number) => {
    // Steps scale with the time since the last frame, so speed is the same at 30, 60 or 144 Hz.
    const dt = Math.min(0.1, Math.max(0, (now - last) / 1000));
    last = now;
    if (auto && !over) goal.yaw += AUTO_SPEED * dt;
    const moving = !settled();
    if (moving || dirty) {
      const ease = reduced ? 1 : 1 - Math.exp(-EASE_RATE * dt);
      cam.yaw += (goal.yaw - cam.yaw) * ease;
      cam.pitch += (goal.pitch - cam.pitch) * ease;
      cam.dist += (goal.dist - cam.dist) * ease;
      cam.target.lerp(goal.target, ease);
      place();
      renderer.render(scene, camera);
      frameCb?.();
      dirty = false;
    }
    raf = requestAnimationFrame(step);
  };
  raf = requestAnimationFrame(step);

  return {
    setGraph,
    setStyle,
    setHover,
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
    frame: () => {
      if (!graph) return { x0: 0, y0: 0, x1: 0, y1: 0 };
      const b = boxFrom(camera);
      return { x0: (b.x0 + 1) / 2, x1: (b.x1 + 1) / 2, y0: (1 - b.y1) / 2, y1: (1 - b.y0) / 2 };
    },
    setAuto: (on) => {
      auto = on;
      dirty = true;
    },
    setPointerOver: (on) => {
      over = on;
    },
    project,
    pick,
    redraw: () => {
      dirty = true;
    },
    setInsets: (top, bottom) => {
      if (Math.abs(top - insetTop) < 2 && Math.abs(bottom - insetBottom) < 2) return;
      insetTop = top;
      insetBottom = bottom;
      fitOverview();
      dirty = true;
    },
    onFrame: (cb) => {
      frameCb = cb;
      dirty = true;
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

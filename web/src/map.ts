// Copyright (c) 2026 Alexander Meijers. All rights reserved. See LICENSE.
import {
  NO_PRODUCT,
  PRODUCT_FAMILIES,
  productKey,
  productsOf,
  type ItemSummary,
  type ProductFamily,
  type RelationsGraph,
  type Stage,
} from '@radar/shared';

/**
 * The 3D map is a data landscape: items stand as pins on a plane, a terrain shows where they are
 * dense, and the height of a pin shows how far along the item is.
 *
 * `meaning`: the plane is the embedding map flattened onto its two strongest directions (similar texts
 * stay close, whatever their source or product).
 * `galaxies`: one island per family, products spiralled around it; inside a product, items keep their
 * relative meaning positions (shrunk), so similar items still sit together.
 */
export type MapLayout = 'meaning' | 'galaxies';

/** Radius the layout is scaled to. */
export const MAP_RADIUS = 120;
/** Highest terrain peak. */
const TERRAIN_HEIGHT = 24;
const TERRAIN_CELLS = 128;

/** Pin length per stage: further along stands taller. */
export const STAGE_LIFT: Record<Stage, number> = {
  cancelled: 8,
  unknown: 12,
  planned: 14,
  'private-preview': 21,
  'public-preview': 28,
  'rolling-out': 35,
  ga: 42,
  retiring: 30,
};

export interface MapPoint {
  item: ItemSummary;
  /** Index in the graph (for neighbours). */
  node: number;
  /** The product this item is drawn under (its first product). */
  productKey: string;
  /** Position on the plane. */
  x: number;
  z: number;
  /** Terrain height under the pin. */
  base: number;
  /** Top of the pin, where the item is drawn. */
  y: number;
}

export interface MapAnchor {
  key: string;
  label: string;
  family: ProductFamily;
  count: number;
  /** Centre on the plane, and the height its label floats at. */
  x: number;
  y: number;
  z: number;
  /** Terrain height at the centre (where the family glow sits). */
  ground: number;
}

export interface MapLink {
  a: string;
  b: string;
  /** Number of items that list both products. */
  weight: number;
}

/** A square height field centred on the origin. */
export interface Terrain {
  cells: number;
  half: number;
  heights: Float32Array;
}

export interface MapModel {
  points: MapPoint[];
  families: MapAnchor[];
  products: MapAnchor[];
  /** Product ↔ product, from items that list several products. */
  productLinks: MapLink[];
  /** Graph node index → point index (−1 when the item isn't shown). */
  pointOfNode: Int32Array;
  /** Items that passed the filters but aren't in the map yet (embedded on the next run). */
  missing: number;
  terrain: Terrain;
}

type V3 = [number, number, number];

/** Principal axes of a 3D point set, strongest first (power iteration with deflation). */
export function principalAxes(pts: V3[]): V3[] {
  const n = pts.length || 1;
  const mean: V3 = [0, 0, 0];
  for (const p of pts) for (let c = 0; c < 3; c++) mean[c]! += p[c]! / n;
  const cov = [0, 0, 0, 0, 0, 0, 0, 0, 0];
  for (const p of pts)
    for (let i = 0; i < 3; i++)
      for (let j = 0; j < 3; j++) cov[i * 3 + j]! += ((p[i]! - mean[i]!) * (p[j]! - mean[j]!)) / n;
  const axes: V3[] = [];
  for (let k = 0; k < 3; k++) {
    let v: V3 = k === 0 ? [1, 0.5, 0.25] : k === 1 ? [0.25, 1, 0.5] : [0.5, 0.25, 1];
    for (let it = 0; it < 60; it++) {
      let w: V3 = [0, 1, 2].map(
        (i) => cov[i * 3]! * v[0] + cov[i * 3 + 1]! * v[1] + cov[i * 3 + 2]! * v[2],
      ) as V3;
      // Stay orthogonal to the axes already found.
      for (const a of axes) {
        const d = w[0] * a[0] + w[1] * a[1] + w[2] * a[2];
        w = [w[0] - d * a[0], w[1] - d * a[1], w[2] - d * a[2]];
      }
      const len = Math.hypot(...w);
      if (len < 1e-9) break;
      v = [w[0] / len, w[1] / len, w[2] / len];
    }
    for (const a of axes) {
      const d = v[0] * a[0] + v[1] * a[1] + v[2] * a[2];
      v = [v[0] - d * a[0], v[1] - d * a[1], v[2] - d * a[2]];
    }
    const len = Math.hypot(...v) || 1;
    axes.push([v[0] / len, v[1] / len, v[2] / len]);
  }
  return axes;
}

/** Terrain height at a point on the plane (bilinear). */
export function heightAt(t: Terrain, x: number, z: number): number {
  const step = (t.half * 2) / (t.cells - 1);
  const fx = Math.min(t.cells - 1.001, Math.max(0, (x + t.half) / step));
  const fz = Math.min(t.cells - 1.001, Math.max(0, (z + t.half) / step));
  const i = Math.floor(fx);
  const j = Math.floor(fz);
  const u = fx - i;
  const w = fz - j;
  const h = (a: number, b: number) => t.heights[b * t.cells + a]!;
  return (
    h(i, j) * (1 - u) * (1 - w) +
    h(i + 1, j) * u * (1 - w) +
    h(i, j + 1) * (1 - u) * w +
    h(i + 1, j + 1) * u * w
  );
}

/** A gentle swell everywhere, so empty ground still reads as a surface. */
const swell = (x: number, z: number) =>
  1.4 * Math.sin(x * 0.045) * Math.cos(z * 0.05) + Math.sin((x + z) * 0.028);

/** Smoothed item density, softened (square root) so one big cluster doesn't flatten the rest. */
export function buildTerrain(points: { x: number; z: number }[], radius = MAP_RADIUS): Terrain {
  const cells = TERRAIN_CELLS;
  const half = radius * 1.3;
  const step = (half * 2) / (cells - 1);
  const sigma = radius / 14;
  const reach = Math.ceil((3 * sigma) / step);
  const density = new Float32Array(cells * cells);
  for (const p of points) {
    const ci = Math.round((p.x + half) / step);
    const cj = Math.round((p.z + half) / step);
    for (let j = Math.max(0, cj - reach); j <= Math.min(cells - 1, cj + reach); j++)
      for (let i = Math.max(0, ci - reach); i <= Math.min(cells - 1, ci + reach); i++) {
        const dx = -half + i * step - p.x;
        const dz = -half + j * step - p.z;
        density[j * cells + i]! += Math.exp(-(dx * dx + dz * dz) / (2 * sigma * sigma));
      }
  }
  let max = 0;
  for (const d of density) max = Math.max(max, d);
  const heights = new Float32Array(cells * cells);
  for (let j = 0; j < cells; j++)
    for (let i = 0; i < cells; i++) {
      const x = -half + i * step;
      const z = -half + j * step;
      const d = max > 0 ? Math.sqrt(density[j * cells + i]! / max) : 0;
      heights[j * cells + i] = d * TERRAIN_HEIGHT + swell(x, z);
    }
  return { cells, half, heights };
}

/** Value at fraction q of a sorted copy. */
const quantile = (values: number[], q: number) => {
  const s = [...values].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.floor(q * s.length))] ?? 0;
};

/** Vogel's sunflower spiral: n evenly spread spots in a disc. */
function sunflower(i: number, n: number, r: number) {
  if (n === 1) return { x: 0, z: 0 };
  const rr = r * Math.sqrt((i + 0.5) / n);
  const a = i * Math.PI * (3 - Math.sqrt(5));
  return { x: Math.cos(a) * rr, z: Math.sin(a) * rr };
}

export function buildMapModel(items: ItemSummary[], graph: RelationsGraph, layout: MapLayout): MapModel {
  const nodeOf = new Map(graph.ids.map((id, i) => [id, i]));
  const pointOfNode = new Int32Array(graph.ids.length).fill(-1);
  const shown: { item: ItemSummary; node: number }[] = [];
  let missing = 0;
  for (const item of items) {
    const node = nodeOf.get(item.id);
    if (node === undefined) missing++;
    else shown.push({ item, node });
  }

  // Flatten the embedding map onto its two strongest directions; the third gives a little height jitter.
  const raw: V3[] = shown.map(({ node }) => [
    graph.positions[node * 3]!,
    graph.positions[node * 3 + 1]!,
    graph.positions[node * 3 + 2]!,
  ]);
  const [a1, a2, a3] = principalAxes(raw) as [V3, V3, V3];
  const mean = raw.reduce<V3>(
    (m, p) => [m[0] + p[0] / raw.length, m[1] + p[1] / raw.length, m[2] + p[2] / raw.length],
    [0, 0, 0],
  );
  const dot = (p: V3, a: V3) => (p[0] - mean[0]) * a[0] + (p[1] - mean[1]) * a[1] + (p[2] - mean[2]) * a[2];
  const plane = raw.map((p) => ({ u: dot(p, a1), v: dot(p, a2), w: dot(p, a3) }));
  const wMax = Math.max(1e-6, ...plane.map((p) => Math.abs(p.w)));

  const points: MapPoint[] = shown.map(({ item, node }, i) => {
    pointOfNode[node] = i;
    return {
      item,
      node,
      productKey: productKey(item.productFamily, productsOf(item)[0]!),
      x: plane[i]!.u,
      z: plane[i]!.v,
      base: 0,
      y: 0,
    };
  });

  const byProduct = new Map<string, MapPoint[]>();
  const byFamily = new Map<ProductFamily, MapPoint[]>();
  for (const p of points) {
    (byProduct.get(p.productKey) ?? byProduct.set(p.productKey, []).get(p.productKey)!).push(p);
    const f = p.item.productFamily;
    (byFamily.get(f) ?? byFamily.set(f, []).get(f)!).push(p);
  }

  if (layout === 'galaxies') {
    const families = PRODUCT_FAMILIES.filter((f) => byFamily.has(f));
    families.forEach((family, fi) => {
      const angle = (fi / families.length) * Math.PI * 2 - Math.PI / 2;
      const ring = families.length > 1 ? 100 : 0;
      const fc = { x: Math.cos(angle) * ring, z: Math.sin(angle) * ring };
      const keys = [...byProduct.keys()].filter((k) => byProduct.get(k)![0]!.item.productFamily === family);
      keys.sort((a, b) => byProduct.get(b)!.length - byProduct.get(a)!.length);
      const disc = 8 + Math.sqrt(keys.length) * 6;
      keys.forEach((key, ki) => {
        const members = byProduct.get(key)!;
        const spot = sunflower(ki, keys.length, disc);
        const cx = members.reduce((s, p) => s + p.x, 0) / members.length;
        const cz = members.reduce((s, p) => s + p.z, 0) / members.length;
        const spread = 0.04 + Math.min(0.08, Math.sqrt(members.length) / 300);
        for (const p of members) {
          p.x = fc.x + spot.x + (p.x - cx) * spread;
          p.z = fc.z + spot.z + (p.z - cz) * spread;
        }
      });
    });
  }

  // Scale so nearly everything fits the radius (a few far outliers may stick out).
  const r = quantile(
    points.map((p) => Math.hypot(p.x, p.z)),
    0.98,
  );
  const scale = r > 0 ? MAP_RADIUS / r : 1;
  for (const p of points) {
    p.x *= scale;
    p.z *= scale;
  }

  const terrain = buildTerrain(points);
  points.forEach((p, i) => {
    p.base = heightAt(terrain, p.x, p.z);
    p.y = p.base + STAGE_LIFT[p.item.stage] + (plane[i]!.w / wMax) * 3;
  });

  const anchor = (
    key: string,
    label: string,
    family: ProductFamily,
    members: MapPoint[],
    lift: number,
  ): MapAnchor => {
    const x = members.reduce((s, p) => s + p.x, 0) / members.length;
    const z = members.reduce((s, p) => s + p.z, 0) / members.length;
    const top = members.reduce((s, p) => s + p.y, 0) / members.length;
    return {
      key,
      label,
      family,
      count: members.length,
      x,
      z,
      y: top + lift,
      ground: heightAt(terrain, x, z),
    };
  };
  const families = PRODUCT_FAMILIES.filter((f) => byFamily.has(f)).map((f) =>
    anchor(f, f, f, byFamily.get(f)!, 22),
  );
  const products = [...byProduct.entries()].map(([key, members]) => {
    const family = members[0]!.item.productFamily;
    const name = key.slice(family.length + 2);
    return anchor(key, name === NO_PRODUCT ? `${family} (general)` : name, family, members, 8);
  });

  const links = new Map<string, number>();
  for (const p of points) {
    const keys = [...new Set(productsOf(p.item).map((name) => productKey(p.item.productFamily, name)))];
    for (let i = 0; i < keys.length; i++)
      for (let j = i + 1; j < keys.length; j++) {
        const [a, b] = [keys[i]!, keys[j]!].sort();
        const k = `${a}\n${b}`;
        links.set(k, (links.get(k) ?? 0) + 1);
      }
  }
  const productLinks = [...links.entries()].map(([k, weight]) => {
    const [a, b] = k.split('\n') as [string, string];
    return { a, b, weight };
  });

  return { points, families, products, productLinks, pointOfNode, missing, terrain };
}

/** A point's neighbours that are shown, as [point index, score 0–1], best first. */
export function neighborsOf(
  model: MapModel,
  graph: RelationsGraph,
  point: number,
  minScore: number,
): [number, number][] {
  const pairs = graph.neighbors[model.points[point]!.node] ?? [];
  const out: [number, number][] = [];
  for (let i = 0; i < pairs.length; i += 2) {
    const target = model.pointOfNode[pairs[i]!]!;
    const score = pairs[i + 1]! / 1000;
    if (target >= 0 && score >= minScore) out.push([target, score]);
  }
  return out;
}

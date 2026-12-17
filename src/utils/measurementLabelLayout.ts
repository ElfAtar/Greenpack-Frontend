import { Box3, Mesh, Vector3 } from 'three';
import type { Camera, Object3D } from 'three';
import type { CameraBounds, Point3 } from './perspectiveCamera';

export interface ScreenPoint { x: number; y: number }
export interface LabelRect { left: number; top: number; width: number; height: number }
export interface ScreenSize { width: number; height: number }
export type ScreenEdge = [ScreenPoint, ScreenPoint];
export interface LabelProjection {
  polygons: ScreenPoint[][];
  edges: ScreenEdge[][]; // Width/depth use lower edges; height can use either side.
  center: ScreenPoint;
}

function hull(points: ScreenPoint[]) {
  const sorted = [...points].sort((a, b) => a.x - b.x || a.y - b.y);
  const cross = (a: ScreenPoint, b: ScreenPoint, c: ScreenPoint) =>
    (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
  const half = (items: ScreenPoint[]) => {
    const result: ScreenPoint[] = [];
    for (const point of items) {
      while (result.length > 1 && cross(result.at(-2)!, result.at(-1)!, point) <= 0) result.pop();
      result.push(point);
    }
    result.pop();
    return result;
  };
  return [...half(sorted), ...half(sorted.reverse())];
}

/** Read the rendered meshes, including rotated carton flaps and scaled preview items. */
export function projectMeasurementScene(scene: Object3D, camera: Camera, viewport: ScreenSize, measurementBounds?: CameraBounds): LabelProjection {
  const project = (point: Vector3): ScreenPoint => {
    const result = point.clone().project(camera);
    return { x: (result.x + 1) * viewport.width / 2, y: (1 - result.y) * viewport.height / 2 };
  };
  const polygons: ScreenPoint[][] = [];
  const worldBounds = new Box3();
  scene.traverseVisible(object => {
    if (!(object instanceof Mesh)) return;
    const geometry = object.geometry;
    // Keep geometry caches untouched: the pallet camera also reads these bounds.
    const position = geometry.attributes.position;
    const localBounds = geometry.boundingBox ?? (position ? new Box3().setFromBufferAttribute(position) : null);
    if (!localBounds || localBounds.isEmpty()) return;
    const { min, max } = localBounds;
    const points: ScreenPoint[] = [];
    for (const x of [min.x, max.x]) for (const y of [min.y, max.y]) for (const z of [min.z, max.z]) {
      const world = new Vector3(x, y, z).applyMatrix4(object.matrixWorld);
      worldBounds.expandByPoint(world);
      points.push(project(world));
    }
    const polygon = hull(points);
    if (polygon.length >= 3) polygons.push(polygon);
  });
  const bounds = measurementBounds ?? { min: worldBounds.min.toArray(), max: worldBounds.max.toArray() };
  const [xmin, ymin, zmin] = bounds.min;
  const [xmax, ymax, zmax] = bounds.max;
  const center3 = new Vector3((xmin + xmax) / 2, (ymin + ymax) / 2, (zmin + zmax) / 2);
  const nearX = camera.position.x >= center3.x ? xmax : xmin;
  const nearZ = camera.position.z >= center3.z ? zmax : zmin;
  const bottomCorners: Point3[] = [[xmin, ymin, zmin], [xmin, ymin, zmax], [xmax, ymin, zmin], [xmax, ymin, zmax]];
  bottomCorners.sort((a, b) => project(new Vector3(...a)).x - project(new Vector3(...b)).x);
  const edge = (start: Point3, end: Point3): ScreenEdge => [project(new Vector3(...start)), project(new Vector3(...end))];
  return {
    polygons, center: project(center3),
    edges: [
      [edge([xmin, ymin, nearZ], [xmax, ymin, nearZ])],
      [bottomCorners[0], bottomCorners[3]].map(corner => edge(corner, [corner[0], ymax, corner[2]])),
      [edge([nearX, ymin, zmin], [nearX, ymin, zmax])],
    ],
  };
}

export function rectanglesOverlap(a: LabelRect, b: LabelRect, gap = 0) {
  return a.left < b.left + b.width + gap && a.left + a.width + gap > b.left &&
    a.top < b.top + b.height + gap && a.top + a.height + gap > b.top;
}

/** Separating-axis check against the actual projected silhouette, not its large outer rectangle. */
export function labelOverlapsShape(rect: LabelRect, polygon: ScreenPoint[], gap = 4) {
  const corners = [
    { x: rect.left - gap, y: rect.top - gap }, { x: rect.left + rect.width + gap, y: rect.top - gap },
    { x: rect.left + rect.width + gap, y: rect.top + rect.height + gap }, { x: rect.left - gap, y: rect.top + rect.height + gap },
  ];
  const axes = [{ x: 1, y: 0 }, { x: 0, y: 1 }, ...polygon.map((point, index) => {
    const next = polygon[(index + 1) % polygon.length];
    return { x: -(next.y - point.y), y: next.x - point.x };
  })];
  return axes.every(axis => {
    const shape = polygon.map(point => point.x * axis.x + point.y * axis.y);
    const label = corners.map(point => point.x * axis.x + point.y * axis.y);
    return Math.max(...shape) >= Math.min(...label) && Math.max(...label) >= Math.min(...shape);
  });
}

/** Find nearby, non-overlapping places for all three labels without moving the camera. */
export function layoutMeasurementLabels(projection: LabelProjection, sizes: ScreenSize[], viewport: ScreenSize): LabelRect[] | null {
  const modelTop = Math.min(...projection.polygons.flatMap(polygon => polygon.map(point => point.y)));
  const obstacles = projection.polygons.map(polygon => ({ polygon, rect: {
    left: Math.min(...polygon.map(point => point.x)), top: Math.min(...polygon.map(point => point.y)),
    width: Math.max(...polygon.map(point => point.x)) - Math.min(...polygon.map(point => point.x)),
    height: Math.max(...polygon.map(point => point.y)) - Math.min(...polygon.map(point => point.y)),
  } }));
  const free = (rect: LabelRect) => obstacles.every(obstacle =>
    !rectanglesOverlap(rect, obstacle.rect, 4) || !labelOverlapsShape(rect, obstacle.polygon));
  const candidates = sizes.map((size, index) => {
    const result: (LabelRect & { score: number })[] = [];
    const seen = new Set<string>();
    const anchors = projection.edges[index].map(([a, b]) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }));
    const add = (left: number, top: number, penalty = 0) => {
      const rect = { ...size,
        left: Math.max(4, Math.min(viewport.width - size.width - 4, left)),
        top: Math.max(4, Math.min(viewport.height - size.height - 4, top)),
      };
      if (rect.left + size.width > viewport.width - 3 || rect.top + size.height > viewport.height - 3) return;
      if (rect.top < modelTop + 4) return;
      if (index !== 1 && rect.top + size.height / 2 < anchors[0].y - 8) return;
      const key = `${Math.round(rect.left)},${Math.round(rect.top)}`;
      if (seen.has(key)) return;
      seen.add(key);
      if (!free(rect)) return;
      const score = Math.min(...anchors.map((point, edgeIndex) => Math.hypot(
        rect.left + size.width / 2 - point.x, rect.top + size.height / 2 - point.y,
      ) + edgeIndex * 10)) + penalty;
      result.push({ ...rect, score });
    };
    projection.edges[index].forEach(([start, end]) => {
      const midpoint = { x: (start.x + end.x) / 2, y: (start.y + end.y) / 2 };
      let nx = -(end.y - start.y);
      let ny = end.x - start.x;
      const length = Math.hypot(nx, ny);
      if (length < 1e-6) return;
      nx /= length; ny /= length;
      if (nx * (midpoint.x - projection.center.x) + ny * (midpoint.y - projection.center.y) < 0) { nx = -nx; ny = -ny; }
      const halfSize = Math.abs(nx) * size.width / 2 + Math.abs(ny) * size.height / 2;
      for (const t of [0.5, 0.3, 0.7, 0.1, 0.9]) for (const gap of [8, 16, 28, 44, 64, 96]) {
        add(start.x + (end.x - start.x) * t + nx * (halfSize + gap) - size.width / 2,
          start.y + (end.y - start.y) * t + ny * (halfSize + gap) - size.height / 2);
      }
    });
    // Corner spaces remain useful when a flap or another label blocks the preferred edge.
    for (let x = 4; x <= viewport.width - size.width - 3; x += 16) {
      add(x, 4, 12); add(x, viewport.height - size.height - 4, 12);
    }
    for (let y = 4; y <= viewport.height - size.height - 3; y += 12) {
      add(4, y, 12); add(viewport.width - size.width - 4, y, 12);
    }
    if (result.length < 8) {
      for (let y = 4; y <= viewport.height - size.height - 3; y += 12)
        for (let x = 4; x <= viewport.width - size.width - 3; x += 12) add(x, y, 20);
    }
    return result.sort((a, b) => a.score - b.score).slice(0, 36);
  });
  let best: LabelRect[] | null = null;
  let bestScore = Infinity;
  const choose = (index: number, placed: LabelRect[], score: number) => {
    if (score >= bestScore) return;
    if (index === sizes.length) { best = [...placed]; bestScore = score; return; }
    for (const candidate of candidates[index]) {
      if (placed.some(other => rectanglesOverlap(candidate, other, 6))) continue;
      choose(index + 1, [...placed, candidate], score + candidate.score);
    }
  };
  choose(0, [], 0);
  return best;
}

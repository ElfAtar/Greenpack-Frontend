import assert from 'node:assert/strict';
import test from 'node:test';
import { PerspectiveCamera, Vector3 } from 'three';
import { getPalletCamera } from '../src/utils/palletCamera.ts';
import { getCartonCamera, getCartonPreviewBounds } from '../src/utils/cartonCamera.ts';
import { getCartonLayout } from '../src/utils/cartonLayout.ts';
import { fitPerspectiveCamera } from '../src/utils/perspectiveCamera.ts';

function project(bounds, fit, aspect) {
  const camera = new PerspectiveCamera(fit.fov, aspect, fit.near, fit.far);
  camera.position.fromArray(fit.position);
  camera.lookAt(...fit.target);
  camera.updateMatrixWorld(true);
  const points = [];
  for (const x of [bounds.min[0], bounds.max[0]]) {
    for (const y of [bounds.min[1], bounds.max[1]]) {
      for (const z of [bounds.min[2], bounds.max[2]]) {
        points.push(new Vector3(x, y, z).project(camera));
      }
    }
  }
  return { points, camera };
}

function assertFraming(bounds, fit, aspect, margin) {
  const { points, camera } = project(bounds, fit, aspect);
  for (const point of points) {
    assert.ok(Math.abs(point.x) <= 1 / margin + 1e-6, 'horizontal clearance');
    assert.ok(Math.abs(point.y) <= 1 / margin + 1e-6, 'vertical clearance');
    assert.ok(point.z > -1 && point.z < 1, 'inside clipping planes');
  }
  const center = new Vector3(...bounds.min).add(new Vector3(...bounds.max)).multiplyScalar(0.5);
  const projectedCenter = center.project(camera);
  assert.ok(Math.abs(projectedCenter.x) < 1e-10 && Math.abs(projectedCenter.y) < 1e-10, 'center of geometry is at panel center');
}

const palletCases = [
  { name: 'standard 100 x 120 pallet', min: [-60, 0, -50], max: [60, 138, 50], aspect: 772 / 350 },
  { name: '80 x 120 pallet with a taller load', min: [-60, 0, -40], max: [60, 188, 40], aspect: 772 / 350 },
  { name: 'empty pallet base', min: [-60, 0, -50], max: [60, 8, 50], aspect: 772 / 350 },
  { name: 'single carton layer', min: [-60, 0, -50], max: [60, 38, 50], aspect: 772 / 350 },
  { name: '240 cm tall stack', min: [-60, 0, -50], max: [60, 248, 50], aspect: 772 / 350 },
  { name: 'portrait panel', min: [-60, 0, -50], max: [60, 138, 50], aspect: 0.5 },
  { name: 'very wide panel', min: [-60, 0, -50], max: [60, 138, 50], aspect: 4 },
  { name: 'square panel', min: [-60, 0, -50], max: [60, 138, 50], aspect: 1 },
  { name: 'asymmetric rendered load bounds', min: [-60, 0, -50], max: [90, 168, 70], aspect: 1.6 },
  { name: 'top arrows included above the highest cartons', min: [-60, 0, -50], max: [60, 138.1, 50], aspect: 1.25 },
];

for (const { name, min, max, aspect } of palletCases) {
  test(`pallet framing: ${name}`, () => {
    const bounds = { min, max };
    assertFraming(bounds, getPalletCamera(bounds, aspect), aspect, 1.25);
  });
}

function cartonLayout(outer, box, counts, mapping) {
  return getCartonLayout({
    width: outer[0] - 4, thickness: outer[1] - 4, height: outer[2] - 4,
    cartonWidth: outer[0], cartonThickness: outer[1], cartonHeight: outer[2],
    numBundleOrBoxX: counts[0], numBundleOrBoxY: counts[1], numBundleOrBoxZ: counts[2],
    bundleCartonMapping: mapping,
  }, box, { enabled: false });
}

const cartonCases = [
  { name: '304 x 410 x 304 screenshot', outer: [304, 410, 304], box: { width: 295, thickness: 98, height: 100 }, counts: [1, 4, 3], mapping: { 1: 1, 2: 3, 3: 2 }, aspect: 772 / 350 },
  { name: '214 x 584 x 304 shallow carton', outer: [304, 584, 214], box: { width: 200, thickness: 153, height: 145 }, counts: [2, 3, 1], mapping: { 1: 3, 2: 2, 3: 1 }, aspect: 772 / 350 },
  { name: '319 x 299 x 264 upright stack', outer: [264, 299, 319], box: { width: 76, thickness: 127, height: 68 }, counts: [2, 4, 4], mapping: { 1: 2, 2: 3, 3: 1 }, aspect: 772 / 350 },
  { name: 'upright stack after portrait resize', outer: [264, 299, 319], box: { width: 76, thickness: 127, height: 68 }, counts: [2, 4, 4], mapping: { 1: 2, 2: 3, 3: 1 }, aspect: 0.65 },
];

for (const { name, outer, box, counts, mapping, aspect } of cartonCases) {
  test(`enlarged carton framing: ${name}`, () => {
    const layout = cartonLayout(outer, box, counts, mapping);
    assert.equal(layout.fits, true);
    assertFraming(getCartonPreviewBounds(layout), getCartonCamera(layout, aspect), aspect, 1.1);
  });
}

function screenArea(points) {
  const width = Math.max(...points.map(p => p.x)) - Math.min(...points.map(p => p.x));
  const height = Math.max(...points.map(p => p.y)) - Math.min(...points.map(p => p.y));
  return width * height;
}

test('carton preview occupies more panel area than the previous 1.25 margin', () => {
  const fixture = cartonCases[0];
  const layout = cartonLayout(fixture.outer, fixture.box, fixture.counts, fixture.mapping);
  const bounds = getCartonPreviewBounds(layout);
  const aspect = fixture.aspect;
  const previous = fitPerspectiveCamera(bounds, [1, Math.SQRT2 * Math.tan(Math.PI / 6), 1], aspect, 25, 1.25);
  const before = screenArea(project(bounds, previous, aspect).points);
  const after = screenArea(project(bounds, getCartonCamera(layout, aspect), aspect).points);
  assert.ok(after > before * 1.1);
});

test('pallet is larger and centered compared with the previous camera aimed at ground level', () => {
  const bounds = { min: [-60, 0, -50], max: [60, 138, 50] };
  const aspect = 772 / 350;
  const previous = { position: [650, 597, 650], target: [0, 0, 0], fov: 20, near: 1, far: 10000 };
  const before = project(bounds, previous, aspect);
  const after = project(bounds, getPalletCamera(bounds, aspect), aspect);
  assert.ok(screenArea(after.points) > screenArea(before.points) * 1.1);
  const center = new Vector3(0, 69, 0);
  assert.ok(center.clone().project(before.camera).y > 0.1);
  assert.ok(Math.abs(center.project(after.camera).y) < 1e-10);
});

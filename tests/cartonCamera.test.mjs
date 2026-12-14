import assert from 'node:assert/strict';
import test from 'node:test';
import { PerspectiveCamera, Vector3 } from 'three';
import { getCartonLayout } from '../src/utils/cartonLayout.ts';
import { getCartonCamera, getCartonPreviewBounds } from '../src/utils/cartonCamera.ts';

const box = { width: 76, thickness: 127, height: 68 };
const layout = getCartonLayout({
  width: 260, thickness: 295, height: 315,
  cartonWidth: 264, cartonThickness: 299, cartonHeight: 319,
  numBundleOrBoxX: 2, numBundleOrBoxY: 4, numBundleOrBoxZ: 4,
  bundleCartonMapping: { 1: 2, 2: 3, 3: 1 },
}, box, { enabled: false });

test('319 x 299 x 264 carton includes the entire 304 mm upper stack and flaps in view', () => {
  assert.deepEqual(layout.total, [254, 272, 304]);
  const bounds = getCartonPreviewBounds(layout);
  assert.ok(bounds.max[1] >= 319 / 2 + 10 + 304 * 0.9);
  for (const aspect of [0.5, 1, 772 / 350, 4]) {
    const fit = getCartonCamera(layout, aspect);
    const camera = new PerspectiveCamera(fit.fov, aspect, fit.near, fit.far);
    camera.position.fromArray(fit.position);
    camera.lookAt(...fit.target);
    camera.updateMatrixWorld(true);
    for (const x of [bounds.min[0], bounds.max[0]]) {
      for (const y of [bounds.min[1], bounds.max[1]]) {
        for (const z of [bounds.min[2], bounds.max[2]]) {
          const point = new Vector3(x, y, z).project(camera);
          assert.ok(Math.abs(point.x) <= 1 / 1.1 + 1e-6 && Math.abs(point.y) <= 1 / 1.1 + 1e-6);
          assert.ok(point.z > -1 && point.z < 1);
        }
      }
    }
  }
});

test('camera looks down at 30 degrees for both tall and shallow cartons', () => {
  const shallowLayout = getCartonLayout({
    width: 300, thickness: 580, height: 210,
    cartonWidth: 304, cartonThickness: 584, cartonHeight: 214,
    numBundleOrBoxX: 2, numBundleOrBoxY: 3, numBundleOrBoxZ: 1,
    bundleCartonMapping: { 1: 3, 2: 2, 3: 1 },
  }, { width: 200, thickness: 153, height: 145 }, { enabled: false });
  for (const input of [layout, shallowLayout]) {
    const fit = getCartonCamera(input, 2.2);
    const bounds = getCartonPreviewBounds(input);
    assert.ok(fit.target[1] > 0);
    assert.equal(fit.target[1], (bounds.min[1] + bounds.max[1]) / 2);
    const actual = new Vector3(...fit.position).sub(new Vector3(...fit.target)).normalize();
    const elevation = Math.atan2(actual.y, Math.hypot(actual.x, actual.z)) * 180 / Math.PI;
    assert.ok(Math.abs(elevation - 30) < 1e-10);
    assert.ok(Math.abs(actual.x - actual.z) < 1e-10);
  }
});

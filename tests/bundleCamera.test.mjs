import assert from 'node:assert/strict';
import test from 'node:test';
import { PerspectiveCamera, Vector3 } from 'three';
import { getBundleCamera } from '../src/utils/bundleCamera.ts';

function projectedCorners(width, height, thickness, aspect) {
  const fit = getBundleCamera(width, height, thickness, aspect);
  const camera = new PerspectiveCamera(fit.fov, aspect, fit.near, fit.far);
  camera.position.fromArray(fit.position);
  camera.lookAt(0, 0, 0);
  camera.updateMatrixWorld(true);
  const points = [];
  for (const x of [-width / 2, width / 2]) {
    for (const y of [-height / 2, height / 2]) {
      for (const z of [-thickness / 2, thickness / 2]) {
        points.push(new Vector3(x, y, z).project(camera));
      }
    }
  }
  return points;
}

test('200 x 153 x 145 bundle fits the screenshot panel with clearance on every edge', () => {
  // Include the existing 0.1 mm gaps between the five boxes on X and Y.
  for (const point of projectedCorners(200.4, 145.4, 153, 772 / 338)) {
    assert.ok(Math.abs(point.x) <= 1 / 1.2 + 1e-6);
    assert.ok(Math.abs(point.y) <= 1 / 1.2 + 1e-6);
    assert.ok(point.z > -1 && point.z < 1);
  }
});

test('all corners remain visible across panel aspect ratios and bundle shapes', () => {
  const shapes = [[200.4, 145.4, 153], [295, 120, 132], [200, 200, 200], [600, 10, 20], [10, 600, 20], [10, 20, 600]];
  for (const aspect of [0.4, 0.75, 1, 2.3, 4]) {
    for (const shape of shapes) {
      for (const point of projectedCorners(...shape, aspect)) {
        assert.ok(Math.abs(point.x) < 1 && Math.abs(point.y) < 1, `${shape} at aspect ${aspect}`);
        assert.ok(point.z > -1 && point.z < 1);
      }
    }
  }
});

test('resizing the panel recomputes camera distance for the same bundle', () => {
  const landscape = getBundleCamera(200.4, 145.4, 153, 2.3);
  const portrait = getBundleCamera(200.4, 145.4, 153, 0.4);
  assert.ok(new Vector3(...portrait.position).length() > new Vector3(...landscape.position).length());
});

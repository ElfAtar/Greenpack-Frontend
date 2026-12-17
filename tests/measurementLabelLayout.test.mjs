import assert from 'node:assert/strict';
import test from 'node:test';
import { Box3, BoxGeometry, Group, Mesh, PerspectiveCamera } from 'three';
import { getBundleCamera } from '../src/utils/bundleCamera.ts';
import { getCartonCamera } from '../src/utils/cartonCamera.ts';
import { getCartonLayout } from '../src/utils/cartonLayout.ts';
import { getPalletCamera } from '../src/utils/palletCamera.ts';
import { labelOverlapsShape, layoutMeasurementLabels, projectMeasurementScene, rectanglesOverlap } from '../src/utils/measurementLabelLayout.ts';

function block(width, height, depth, position = [0, 0, 0]) {
  const mesh = new Mesh(new BoxGeometry(width, height, depth));
  mesh.position.fromArray(position);
  return mesh;
}

function makeCamera(fit, aspect) {
  const camera = new PerspectiveCamera(fit.fov, aspect, fit.near ?? 0.1, fit.far ?? 10000);
  camera.position.fromArray(fit.position);
  camera.lookAt(...(fit.target ?? [0, 0, 0]));
  camera.updateMatrixWorld(true);
  return camera;
}

test('projecting measurements does not alter geometry caches used by camera fitting', () => {
  const scene = block(80, 35, 96);
  scene.updateMatrixWorld(true);
  const camera = makeCamera(getBundleCamera(80, 35, 96, 2), 2);
  assert.equal(scene.geometry.boundingBox, null);
  projectMeasurementScene(scene, camera, { width: 700, height: 350 });
  assert.equal(scene.geometry.boundingBox, null);
});

function cartonFixture(width, depth, height, grid) {
  const scene = new Group();
  scene.add(block(width, height, depth));
  for (const sign of [-1, 1]) {
    const front = new Group();
    front.position.set(0, height / 1.8, sign * depth / 2);
    const flap = block(width, 1, depth / 4, [0, 0.5, sign * depth / 8]);
    flap.rotation.x = -sign * Math.PI / 6;
    front.add(flap); scene.add(front);
    const side = new Group();
    side.position.set(sign * width / 2, height / 1.8, 0);
    const sideFlap = block(width / 4, 1, depth, [sign * width / 8, 0.5, 0]);
    sideFlap.rotation.z = sign * Math.PI / 6;
    side.add(sideFlap); scene.add(side);
  }
  const bottom = height / 2 + 10;
  scene.add(block(grid[0] * 0.9, grid[2] * 0.9, grid[1] * 0.9, [0, bottom + grid[2] * 0.45, 0]));
  return { scene, bounds: {
    min: [-grid[0] * 0.45, bottom, -grid[1] * 0.45],
    max: [grid[0] * 0.45, bottom + grid[2] * 0.9, grid[1] * 0.45],
  } };
}

const uprightLayout = getCartonLayout({ width: 300, thickness: 406, height: 300,
  cartonWidth: 304, cartonThickness: 410, cartonHeight: 304,
  numBundleOrBoxX: 3, numBundleOrBoxY: 4, numBundleOrBoxZ: 1,
  bundleCartonMapping: { 1: 2, 2: 3, 3: 1 },
}, { width: 295, thickness: 98, height: 100 }, { enabled: false });
const shallowLayout = getCartonLayout({ width: 235, thickness: 470, height: 250,
  cartonWidth: 239, cartonThickness: 474, cartonHeight: 254,
  numBundleOrBoxX: 2, numBundleOrBoxY: 5, numBundleOrBoxZ: 1,
  bundleCartonMapping: { 1: 3, 2: 2, 3: 1 },
}, { width: 246, thickness: 92, height: 105 }, { enabled: false });

const fixtures = [
  { name: 'box', scene: block(69, 35, 135), bounds: { min: [-34.5, -17.5, -67.5], max: [34.5, 17.5, 67.5] },
    sizes: Array.from({ length: 3 }, () => ({ width: 60, height: 18 })),
    camera: aspect => {
      const distance = 135 / 2 / Math.tan(Math.PI / 9) * 1.3;
      return makeCamera({ fov: 40, position: [distance * Math.sin(Math.PI / 3) * Math.cos(5 * Math.PI / 6), distance / 2, distance * Math.sin(Math.PI / 3) * Math.sin(5 * Math.PI / 6)] }, aspect);
    } },
  { name: 'bundle', scene: block(240.2, 140.3, 96), bounds: { min: [-120.1, -70.15, -48], max: [120.1, 70.15, 48] },
    sizes: Array.from({ length: 3 }, () => ({ width: 140, height: 18 })),
    camera: aspect => makeCamera(getBundleCamera(240.2, 140.3, 96, aspect), aspect) },
  ...[uprightLayout, shallowLayout].map((layout, index) => ({
    name: index ? 'shallow carton with flaps' : 'upright carton with flaps',
    ...cartonFixture(layout.outer[1], layout.outer[2], layout.outer[3], layout.total),
    sizes: Array.from({ length: 3 }, () => ({ width: 140, height: 18 })),
    camera: aspect => makeCamera(getCartonCamera(layout, aspect), aspect),
  })),
];
const pallet = new Group();
pallet.add(block(120, 8, 100, [0, 4, 0]));
for (let x = 0; x < 3; x++) for (let z = 0; z < 2; z++) for (let layer = 0; layer < 4; layer++) {
  pallet.add(block(40, 25, 40, [-40 + x * 40, 20.5 + layer * 25, -30 + z * 40]));
}
pallet.updateMatrixWorld(true);
const palletBounds = new Box3().setFromObject(pallet);
fixtures.push({ name: 'partially loaded pallet', scene: pallet,
  sizes: Array.from({ length: 3 }, () => ({ width: 60, height: 18 })),
  camera: aspect => makeCamera(getPalletCamera({ min: palletBounds.min.toArray(), max: palletBounds.max.toArray() }, aspect), aspect),
});

for (const fixture of fixtures) {
  for (const [width, height] of [[772, 350], [480, 350], [350, 350], [240, 350]]) {
    test(`${fixture.name}: all labels stay clear of geometry and each other at ${width}x${height}`, () => {
      fixture.scene.updateMatrixWorld(true);
      const camera = fixture.camera(width / height);
      const originalCamera = [...camera.matrixWorld.elements, ...camera.projectionMatrix.elements];
      const originalBounds = new Box3().setFromObject(fixture.scene).clone();
      const projection = projectMeasurementScene(fixture.scene, camera, { width, height }, fixture.bounds);
      let sizes = fixture.sizes;
      let positions = layoutMeasurementLabels(projection, sizes, { width, height });
      if (!positions) {
        sizes = sizes.map(size => ({ width: Math.min(size.width, 90), height: size.width > 90 ? 32 : size.height }));
        positions = layoutMeasurementLabels(projection, sizes, { width, height });
      }
      assert.ok(positions, 'label layout exists without reducing the model');
      positions.forEach((rect, index) => {
        assert.ok(rect.left >= 3 && rect.top >= 3 && rect.left + rect.width <= width - 3 && rect.top + rect.height <= height - 3);
        assert.ok(projection.polygons.every(polygon => !labelOverlapsShape(rect, polygon)), 'label is outside every mesh, including flaps');
        assert.ok(positions.slice(0, index).every(other => !rectanglesOverlap(rect, other, 6)), 'calculation labels do not overlap');
        const modelTop = Math.min(...projection.polygons.flatMap(polygon => polygon.map(point => point.y)));
        assert.ok(rect.top >= modelTop + 4, 'measurements are beside or below the model, never above it');
        if (index !== 1) {
          const [from, to] = projection.edges[index][0];
          assert.ok(rect.top + rect.height / 2 >= (from.y + to.y) / 2 - 8, 'horizontal measurements align with lower edges');
        }
      });
      assert.deepEqual([...camera.matrixWorld.elements, ...camera.projectionMatrix.elements], originalCamera, 'camera distance and field of view are unchanged');
      assert.ok(new Box3().setFromObject(fixture.scene).equals(originalBounds), 'model bounds are unchanged');
    });
  }
}

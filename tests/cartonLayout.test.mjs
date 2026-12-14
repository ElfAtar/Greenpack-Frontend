import assert from 'node:assert/strict';
import test from 'node:test';
import { getCartonItemPosition, getCartonLayout } from '../src/utils/cartonLayout.ts';

const box = { width: 59, thickness: 132, height: 30 };
const bundle = {
  enabled: true, bundleWidth: 295, bundleThickness: 132, bundleHeight: 120,
  numBoxX: 5, numBoxY: 4, numBoxZ: 1,
};
const carton = {
  cartonKey: 'example', width: 275, thickness: 485, height: 300,
  cartonWidth: 279, cartonThickness: 489, cartonHeight: 304,
  numBundleOrBoxX: 2, numBundleOrBoxY: 1, numBundleOrBoxZ: 4,
  bundleCartonMapping: { 1: 2, 2: 1, 3: 3 },
  boxesOrBundlesPerCarton: 160, utilization: 90,
};

test('screenshot arrangement rotates intact to 264 x 480 x 295 mm', () => {
  const layout = getCartonLayout(carton, box, bundle);
  assert.equal(layout.fits, true);
  assert.deepEqual(layout.total, [264, 480, 295]);
  assert.deepEqual(layout.axes.map(axis => axis.count), [2, 4, 1]);
  assert.deepEqual(layout.axes.map(axis => axis.label), ['T', 'H', 'W']);
  assert.equal(layout.axes.reduce((count, axis) => count * axis.count, 1), 8);
});

test('all eight preview items stay within the carton footprint and do not overlap', () => {
  const layout = getCartonLayout(carton, box, bundle);
  const [width, depth, height] = layout.axes;
  const halfSizes = [width.dim / 2, height.dim / 2, depth.dim / 2];
  const minimum = [-layout.inner[1] / 2, 0, -layout.inner[2] / 2];
  const maximum = [layout.inner[1] / 2, layout.total[2], layout.inner[2] / 2];
  const positions = [];
  for (let x = 0; x < width.count; x++) {
    for (let z = 0; z < depth.count; z++) {
      for (let y = 0; y < height.count; y++) {
        const position = getCartonItemPosition(layout, x, z, y);
        position.forEach((value, axis) => {
          assert.ok(value - halfSizes[axis] >= minimum[axis] - 1e-6);
          assert.ok(value + halfSizes[axis] <= maximum[axis] + 1e-6);
        });
        if (y === 0) assert.equal(position[1] - halfSizes[1], 0);
        // The view places the scaled preview ten millimetres above the shell.
        assert.ok(layout.outer[3] / 2 + 10 + 0.9 * (position[1] - halfSizes[1]) > layout.outer[3] / 2);
        for (const previous of positions) {
          assert.ok(position.some((value, axis) => Math.abs(value - previous[axis]) >= halfSizes[axis] * 2 - 1e-6));
        }
        positions.push(position);
      }
    }
  }
  assert.equal(positions.length, 8);
});

test('all six valid API orientations keep their mapping and axis counts', () => {
  const orders = [[1, 2, 3], [1, 3, 2], [2, 1, 3], [2, 3, 1], [3, 1, 2], [3, 2, 1]];
  const source = { 1: 295, 2: 132, 3: 120 };
  for (const order of orders) {
    const sizes = order.map((axis, index) => source[axis] * (index + 1) + 10);
    const input = {
      ...carton, width: sizes[0], cartonWidth: sizes[0],
      thickness: sizes[1], cartonThickness: sizes[1], height: sizes[2], cartonHeight: sizes[2],
      numBundleOrBoxX: 1, numBundleOrBoxY: 2, numBundleOrBoxZ: 3,
      bundleCartonMapping: { 1: order[0], 2: order[1], 3: order[2] },
    };
    const layout = getCartonLayout(input, box, bundle);
    assert.equal(layout.fits, true);
    assert.deepEqual(layout.axes.map(axis => axis.dim), order.map(axis => source[axis]));
    assert.deepEqual(layout.axes.map(axis => axis.count), [1, 2, 3]);
  }
});

test('multiple preview layers grow upward using the mapped item height', () => {
  const input = {
    ...carton, width: 610, cartonWidth: 614, thickness: 410, cartonThickness: 414,
    height: 490, cartonHeight: 494, numBundleOrBoxX: 2, numBundleOrBoxY: 3, numBundleOrBoxZ: 4,
    bundleCartonMapping: { 1: 1, 2: 2, 3: 3 },
  };
  const layout = getCartonLayout(input, box, bundle);
  assert.equal(layout.fits, true);
  for (let layer = 0; layer < 4; layer++) {
    const position = getCartonItemPosition(layout, 0, 0, layer);
    assert.equal(position[1] - 60, layer * 120);
    assert.ok(position[1] + 60 <= 480);
  }
});

test('disabled bundles use a single box regardless of stale bundle counts and dimensions', () => {
  const layout = getCartonLayout({ ...carton, numBundleOrBoxX: 1, numBundleOrBoxY: 1, numBundleOrBoxZ: 1 }, box, { ...bundle, enabled: false });
  assert.equal(layout.fits, true);
  assert.deepEqual(layout.axes.map(axis => axis.dim), [132, 59, 30]);
});

test('missing bundle dimensions are derived from box counts', () => {
  const { bundleWidth, bundleHeight, bundleThickness, ...withoutDimensions } = bundle;
  assert.deepEqual(getCartonLayout(carton, box, withoutDimensions).total, [264, 480, 295]);
});

test('missing mapping can be inferred without changing the reported item count', () => {
  const layout = getCartonLayout({ ...carton, bundleCartonMapping: undefined, numBundleOrBoxY: 4, numBundleOrBoxZ: 1 }, box, bundle);
  assert.equal(layout.fits, true);
  assert.deepEqual(layout.total, [264, 480, 295]);
});

test('a packing that cannot fit is reported without shrinking or removing items', () => {
  const layout = getCartonLayout({ ...carton, width: 100, thickness: 100, height: 100 }, box, bundle);
  assert.equal(layout.valid, true);
  assert.equal(layout.fits, false);
  assert.deepEqual(layout.axes.map(axis => axis.dim), [132, 295, 120]);
  assert.equal(layout.axes.reduce((count, axis) => count * axis.count, 1), 8);
});

test('zero, fractional and nonfinite layout data are rejected', () => {
  for (const value of [0, -1, 1.5, NaN, Infinity]) {
    assert.equal(getCartonLayout({ ...carton, numBundleOrBoxX: value }, box, bundle).valid, false);
  }
  assert.equal(getCartonLayout(carton, box, { ...bundle, bundleWidth: 0 }).valid, false);
});

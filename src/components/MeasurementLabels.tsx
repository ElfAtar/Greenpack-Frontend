import { useRef } from 'react';
import type { RefObject } from 'react';
import { useFrame } from '@react-three/fiber';
import { Mesh } from 'three';
import type { CameraBounds } from '../utils/perspectiveCamera';
import { layoutMeasurementLabels, projectMeasurementScene } from '../utils/measurementLabelLayout';

export interface MeasurementLabel { text: string; color: string }
type LabelRefs = RefObject<(HTMLDivElement | null)[]>;

export function MeasurementLabelOverlay({ labels, elements }: { labels: MeasurementLabel[]; elements: LabelRefs }) {
  return (
    <div style={{ position: 'absolute', inset: 0, pointerEvents: 'none', zIndex: 10 }}>
      {labels.map((label, index) => (
        <div key={index} ref={element => { elements.current[index] = element; }} data-measurement-label={index} style={{
          position: 'absolute', visibility: 'hidden', left: 0, top: 0,
          backgroundColor: 'rgba(255, 255, 255, 0.95)', padding: '2px 4px', borderRadius: '2px',
          fontSize: '10px', fontWeight: 'bold', color: label.color, border: `1px solid ${label.color}`,
          boxShadow: '0 1px 2px rgba(0,0,0,0.2)', whiteSpace: 'nowrap',
        }}>{label.text}</div>
      ))}
    </div>
  );
}

export default function MeasurementLabels({ elements, bounds }: { elements: LabelRefs; bounds?: CameraBounds }) {
  const previous = useRef('');
  const viewport = useRef('');
  const renderedOnce = useRef(false);
  useFrame(({ camera, scene, size }) => {
    if (elements.current.some(element => !element)) return;
    // Read matrices from the completed render; never change camera or scene transforms.
    if (!renderedOnce.current) { renderedOnce.current = true; return; }
    const viewportKey = `${size.width},${size.height}`;
    if (viewport.current !== viewportKey) {
      viewport.current = viewportKey;
      elements.current.forEach(element => { element!.style.maxWidth = 'none'; element!.style.whiteSpace = 'nowrap'; });
    }
    const sizes = elements.current.map(element => ({ width: element!.offsetWidth, height: element!.offsetHeight }));
    const meshState: string[] = [];
    scene.traverseVisible(object => {
      if (object instanceof Mesh) meshState.push(object.uuid, object.geometry.uuid,
        String(object.geometry.attributes.position?.version), object.matrixWorld.elements.join(','));
    });
    const key = [viewportKey, camera.matrixWorld.elements.join(','), camera.projectionMatrix.elements.join(','),
      JSON.stringify(bounds), JSON.stringify(sizes), ...meshState].join('|');
    if (previous.current === key) return;
    previous.current = key;
    if (meshState.length === 0) return;
    const projection = projectMeasurementScene(scene, camera, size, bounds);
    const positions = layoutMeasurementLabels(projection, sizes, size);
    if (!positions) {
      // Wrap long calculations on narrow panels rather than reducing the model size.
      elements.current.forEach(element => {
        element!.style.maxWidth = '80px'; element!.style.whiteSpace = 'normal'; element!.style.visibility = 'hidden';
      });
      return;
    }
    positions.forEach((position, index) => {
      const element = elements.current[index]!;
      element.style.left = `${position.left}px`;
      element.style.top = `${position.top}px`;
      element.style.visibility = 'visible';
    });
  });
  return null;
}

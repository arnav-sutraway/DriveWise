import { createContext, Suspense, useContext, useEffect, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { Environment, Html, Lightformer, useGLTF } from '@react-three/drei';
import { KTX2Loader } from 'three/addons/loaders/KTX2Loader.js';
import { Box3, Color, Quaternion, Vector3 } from 'three';

const MODEL_PATH = '/models/car-concept/CarConcept.gltf';
const DRACO_PATH = '/models/car-concept/draco/';
const BASIS_PATH = '/models/car-concept/basis/';
const WHEEL_NAMES = ['WheelFrontL', 'WheelFrontR', 'WheelRearL', 'WheelRearR'];
const VehicleLoaderContext = createContext(null);
const footprintCache = new WeakMap();

// Exact vertex bounds of the body, leaving out the side mirrors. The quick
// Box3.setFromObject bounds are inflated by the rotated front-wheel boxes, so
// fitting to them draws the car far smaller than its collision footprint.
function measureBodyBounds(scene) {
  if (footprintCache.has(scene)) return footprintCache.get(scene);
  const bounds = new Box3();
  const vertex = new Vector3();
  scene.updateMatrixWorld(true);
  scene.traverse((node) => {
    if (!node.isMesh || /mirror/i.test(node.name)) return;
    const position = node.geometry.attributes.position;
    for (let index = 0; index < position.count; index += 1) {
      bounds.expandByPoint(vertex.fromBufferAttribute(position, index).applyMatrix4(node.matrixWorld));
    }
  });
  footprintCache.set(scene, bounds);
  return bounds;
}

export function VehicleAssetProvider({ children }) {
  const renderer = useThree((state) => state.gl);
  const ktx2Loader = useMemo(
    () => new KTX2Loader().setTranscoderPath(BASIS_PATH).setWorkerLimit(2).detectSupport(renderer),
    [renderer],
  );
  const extendLoader = useMemo(
    () => (loader) => loader.setKTX2Loader(ktx2Loader),
    [ktx2Loader],
  );
  const pendingDisposal = useRef(null);

  useEffect(() => {
    if (pendingDisposal.current) {
      window.clearTimeout(pendingDisposal.current);
      pendingDisposal.current = null;
    }
    return () => {
      pendingDisposal.current = window.setTimeout(() => {
        ktx2Loader.dispose();
        pendingDisposal.current = null;
      }, 0);
    };
  }, [ktx2Loader]);

  return <VehicleLoaderContext.Provider value={extendLoader}>{children}</VehicleLoaderContext.Provider>;
}

function VehicleAsset({
  color,
  width,
  length,
  fit = 'contain',
  highlight = false,
  wheelRotation = 0,
  steeringAngle = 0,
}) {
  const extendLoader = useContext(VehicleLoaderContext);
  const { scene } = useGLTF(MODEL_PATH, DRACO_PATH, false, extendLoader);
  const vehicle = useMemo(() => {
    const clone = scene.clone(true);
    const materialClones = new Map();
    const paint = new Color(color);

    clone.traverse((node) => {
      if (!node.isMesh) return;
      node.castShadow = true;
      node.receiveShadow = true;
      if (node.name === 'License Plate' || node.name === 'InteriorSteeringEmblem') {
        node.visible = false;
      }

      const replaceMaterial = (material) => {
        if (!materialClones.has(material)) {
          const copy = material.clone();
          if (copy.name.toLowerCase().includes('paint')) {
            copy.color.copy(paint);
            copy.metalness = Math.max(copy.metalness, 0.45);
            copy.roughness = Math.min(copy.roughness, 0.3);
            if ('clearcoat' in copy) {
              copy.clearcoat = Math.max(copy.clearcoat, 0.7);
              copy.clearcoatRoughness = Math.min(copy.clearcoatRoughness, 0.16);
            }
          }
          materialClones.set(material, copy);
        }
        return materialClones.get(material);
      };

      node.material = Array.isArray(node.material)
        ? node.material.map(replaceMaterial)
        : replaceMaterial(node.material);
    });

    // 'footprint' stretches the body to exactly width × length so the drawn car
    // matches a collision box of that size. Height follows the length scale so
    // the wheels stay round.
    const bounds = fit === 'footprint' ? measureBodyBounds(scene) : new Box3().setFromObject(clone);
    const size = bounds.getSize(new Vector3());
    const center = bounds.getCenter(new Vector3());
    if (fit === 'footprint') {
      const lengthScale = length / size.z;
      clone.scale.set(width / size.x, lengthScale, lengthScale);
    } else {
      clone.scale.setScalar(Math.min(width / size.x, length / size.z));
    }
    clone.position.set(
      -center.x * clone.scale.x,
      -bounds.min.y * clone.scale.y,
      -center.z * clone.scale.z,
    );

    const wheels = WHEEL_NAMES
      .map((name) => clone.getObjectByName(name))
      .filter(Boolean)
      .map((wheel) => ({ wheel, base: wheel.quaternion.clone() }));

    return { clone, wheels };
  }, [scene, color, width, length, fit]);

  const pendingMaterialDisposal = useRef(null);
  useEffect(() => {
    const pending = pendingMaterialDisposal.current;
    if (pending?.vehicle === vehicle) {
      window.clearTimeout(pending.timer);
      pendingMaterialDisposal.current = null;
    }
    return () => {
      const timer = window.setTimeout(() => {
        const disposed = new Set();
        vehicle.clone.traverse((node) => {
          if (!node.isMesh) return;
          const materials = Array.isArray(node.material) ? node.material : [node.material];
          materials.forEach((material) => {
            if (disposed.has(material)) return;
            material.dispose();
            disposed.add(material);
          });
        });
        if (pendingMaterialDisposal.current?.vehicle === vehicle) {
          pendingMaterialDisposal.current = null;
        }
      }, 0);
      pendingMaterialDisposal.current = { vehicle, timer };
    };
  }, [vehicle]);

  useEffect(() => {
    vehicle.clone.traverse((node) => {
      if (!node.isMesh) return;
      const materials = Array.isArray(node.material) ? node.material : [node.material];
      materials.forEach((material) => {
        if (material.emissive && material.name.toLowerCase().includes('paint')) {
          material.emissive.set(highlight ? '#6b4818' : '#000000');
          material.emissiveIntensity = highlight ? 0.32 : 0;
        }
      });
    });
  }, [highlight, vehicle]);

  const wheelPose = useMemo(() => ({
    up: new Vector3(0, 1, 0),
    axle: new Vector3(1, 0, 0),
    steering: new Quaternion(),
    spin: new Quaternion(),
  }), []);
  const displayedSteering = useRef(steeringAngle);
  useFrame((_, delta) => {
    // Ease the wheels toward the target so a countersteer reads as the wheel
    // being turned rather than snapping in a single frame.
    displayedSteering.current += (steeringAngle - displayedSteering.current)
      * (1 - Math.exp(-delta * 14));
    const steerQuaternion = wheelPose.steering.setFromAxisAngle(wheelPose.up, displayedSteering.current);
    const spinQuaternion = wheelPose.spin.setFromAxisAngle(wheelPose.axle, wheelRotation);
    vehicle.wheels.forEach(({ wheel, base }) => {
      wheel.quaternion.copy(base);
      if (wheel.name.startsWith('WheelFront')) wheel.quaternion.multiply(steerQuaternion);
      wheel.quaternion.multiply(spinQuaternion);
    });
  });

  return (
    <group position={[0, 0.025, 0]}>
      <primitive object={vehicle.clone} />
      {highlight && (
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.035, 0]}>
          <ringGeometry args={[width * 0.7, width * 0.92, 48]} />
          <meshBasicMaterial color="#e5b35d" transparent opacity={0.7} depthWrite={false} />
        </mesh>
      )}
    </group>
  );
}

export function VehicleSceneEnvironment() {
  return (
    <>
      <Environment resolution={128} frames={1}>
        <Lightformer form="rect" intensity={3} position={[0, 7, -8]} scale={[14, 8, 1]} />
        <Lightformer form="rect" intensity={2} position={[-8, 3, 0]} rotation={[0, Math.PI / 2, 0]} scale={[10, 5, 1]} />
        <Lightformer form="rect" intensity={1.4} position={[8, 2, 1]} rotation={[0, -Math.PI / 2, 0]} scale={[8, 4, 1]} />
      </Environment>
      <hemisphereLight args={['#d7e0e0', '#48504c', 1.65]} />
      <ambientLight intensity={0.38} />
      <directionalLight
        position={[-9, 15, 11]}
        intensity={2.7}
        color="#fff0d4"
        castShadow
        shadow-mapSize-width={1024}
        shadow-mapSize-height={1024}
        shadow-camera-left={-15}
        shadow-camera-right={15}
        shadow-camera-top={15}
        shadow-camera-bottom={-15}
        shadow-bias={-0.00025}
      />
    </>
  );
}

export function VehicleLoading() {
  return (
    <Html center>
      <span className="simulation-loading">Loading vehicle model…</span>
    </Html>
  );
}

export default function VehicleModel(props) {
  return (
    <Suspense fallback={<VehicleLoading />}>
      <VehicleAsset {...props} />
    </Suspense>
  );
}

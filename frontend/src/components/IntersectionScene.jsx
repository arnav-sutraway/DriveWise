import { useEffect, useRef, useState } from 'react';
import { Canvas } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import {
  INTERSECTION_APPROACHES,
  INTERSECTION_CYCLE_DURATION,
  describeIntersectionPhase,
  getApproachSignal,
  getIntersectionPhase,
  getIntersectionVehiclePose,
  getPedestrianSignal,
  getPedestrianState,
} from '../logic/signalizedIntersection.js';
import VehicleModel, { VehicleAssetProvider, VehicleSceneEnvironment } from './VehicleModel.jsx';
import AsphaltMaterial from './SimulationEnvironment.jsx';

const ROAD_WIDTH = 3.5;
const ROAD_LENGTH = 40;
const STOP_DISTANCE = 4.75;
const STOP_LINE = 2.65;
const CROSSWALK_OFFSET = 7.6;
const LANE_OFFSET = ROAD_WIDTH / 4;

function Road({ elapsed }) {
  const sidewalkCenters = [-3.6, 3.6];
  const crosswalkStripes = Array.from({ length: 7 }, (_, index) => -1.11 + index * 0.37);
  const crosswalks = [
    { axis: 'ew', horizontal: true, coordinate: -CROSSWALK_OFFSET },
    { axis: 'ew', horizontal: true, coordinate: CROSSWALK_OFFSET },
    { axis: 'ns', horizontal: false, coordinate: -CROSSWALK_OFFSET },
    { axis: 'ns', horizontal: false, coordinate: CROSSWALK_OFFSET },
  ];
  const pedestrianStates = {
    ew: getPedestrianState('ew', elapsed),
    ns: getPedestrianState('ns', elapsed),
  };
  const centerLineLength = ROAD_LENGTH / 2 - ROAD_WIDTH / 2;
  const centerLineMid = ROAD_WIDTH / 2 + centerLineLength / 2;
  const centerLines = [
    [0, -centerLineMid, 0.07, centerLineLength],
    [0, centerLineMid, 0.07, centerLineLength],
    [-centerLineMid, 0, centerLineLength, 0.07],
    [centerLineMid, 0, centerLineLength, 0.07],
  ];

  return (
    <group>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.12, 0]} receiveShadow>
        <planeGeometry args={[ROAD_LENGTH, ROAD_LENGTH]} />
        <meshStandardMaterial color="#747b75" roughness={1} />
      </mesh>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.015, 0]}>
        <planeGeometry args={[ROAD_WIDTH, ROAD_LENGTH]} />
        <AsphaltMaterial color="#3a4144" />
      </mesh>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.01, 0]}>
        <planeGeometry args={[ROAD_LENGTH, ROAD_WIDTH]} />
        <AsphaltMaterial color="#3a4144" />
      </mesh>
      {sidewalkCenters.map((offset) => (
        <group key={offset}>
          <mesh position={[0, -0.005, offset]} receiveShadow>
            <boxGeometry args={[ROAD_LENGTH, 0.13, 0.62]} />
            <meshStandardMaterial color="#aeb4ad" roughness={0.88} />
          </mesh>
          <mesh position={[offset, -0.005, 0]} receiveShadow>
            <boxGeometry args={[0.62, 0.13, ROAD_LENGTH]} />
            <meshStandardMaterial color="#aeb4ad" roughness={0.88} />
          </mesh>
          <mesh position={[0, 0.09, offset - Math.sign(offset) * 0.34]} receiveShadow>
            <boxGeometry args={[ROAD_LENGTH, 0.18, 0.12]} />
            <meshStandardMaterial color="#d3d5d0" roughness={0.82} />
          </mesh>
          <mesh position={[offset - Math.sign(offset) * 0.34, 0.09, 0]} receiveShadow>
            <boxGeometry args={[0.12, 0.18, ROAD_LENGTH]} />
            <meshStandardMaterial color="#d3d5d0" roughness={0.82} />
          </mesh>
        </group>
      ))}
      {[-1.88, 1.88].flatMap((x) => [-1.88, 1.88].map((z) => (
        <mesh key={`corner-${x}-${z}`} rotation={[-Math.PI / 2, 0, 0]} position={[x, 0.012, z]}>
          <planeGeometry args={[0.7, 0.08]} />
          <meshStandardMaterial color="#f4f2e9" />
        </mesh>
      )))}
      {INTERSECTION_APPROACHES.map((approach) => {
        const x = -approach.direction[0] * STOP_LINE + approach.right[0] * LANE_OFFSET;
        const z = -approach.direction[1] * STOP_LINE + approach.right[1] * LANE_OFFSET;
        const horizontalTravel = approach.direction[0] !== 0;
        return (
          <mesh
            key={`stop-${approach.id}`}
            rotation={[-Math.PI / 2, 0, 0]}
            position={[x, 0.025, z]}
          >
            <planeGeometry args={horizontalTravel ? [0.08, 1.6] : [1.6, 0.08]} />
            <meshStandardMaterial color="#f8fafc" />
          </mesh>
        );
      })}
      {centerLines.map(([x, z, width, depth], index) => (
        <mesh key={`center-${index}`} rotation={[-Math.PI / 2, 0, 0]} position={[x, 0.02, z]}>
          <planeGeometry args={[width, depth]} />
          <meshStandardMaterial color="#dfb657" />
        </mesh>
      ))}
      {crosswalks.flatMap(({ axis, horizontal, coordinate }) => crosswalkStripes.map((stripe) => {
        const active = pedestrianStates[axis].signal === 'WALK';
        return (
          <mesh
            key={`${axis}-${horizontal}-${coordinate}-${stripe}`}
            rotation={[-Math.PI / 2, 0, 0]}
            position={horizontal ? [stripe, 0.028, coordinate] : [coordinate, 0.028, stripe]}
          >
            <planeGeometry args={horizontal ? [0.2, 0.82] : [0.82, 0.2]} />
            <meshStandardMaterial
              color={active ? '#f5f0d7' : '#c8c9c1'}
              roughness={0.82}
              emissive={active ? '#b49a4b' : '#000000'}
              emissiveIntensity={active ? 0.22 : 0}
            />
          </mesh>
        );
      }))}
      {[
        [-8.4, -8.4, '#aeb8b3'], [8.4, -8.4, '#b8b2a7'], [-8.4, 8.4, '#a9b2ad'], [8.4, 8.4, '#b9b3a9'],
      ].map(([x, z, color]) => (
        <group key={`building-${x}-${z}`} position={[x, 0, z]}>
          <mesh position={[0, 0.75, 0]} castShadow receiveShadow>
            <boxGeometry args={[3.2, 1.5, 3.1]} />
            <meshStandardMaterial color={color} roughness={0.92} />
          </mesh>
          <mesh position={[0, 1.68, 0]}>
            <coneGeometry args={[2.2, 0.5, 4]} />
            <meshStandardMaterial color="#4b5553" roughness={0.9} />
          </mesh>
          {[-1, 0, 1].map((window) => (
            <mesh key={window} position={[window * 0.85, 0.9, 1.57]}>
              <planeGeometry args={[0.56, 0.53]} />
              <meshStandardMaterial color="#36464a" roughness={0.38} metalness={0.14} />
            </mesh>
          ))}
        </group>
      ))}
      {[
        [-6.1, 3.05], [6.1, 3.05], [-6.1, -3.05], [6.1, -3.05],
      ].map(([x, z]) => (
        <group key={`tree-${x}-${z}`} position={[x, 0, z]}>
          <mesh position={[0, 0.32, 0]} castShadow>
            <cylinderGeometry args={[0.08, 0.12, 0.64, 8]} />
            <meshStandardMaterial color="#766252" roughness={0.9} />
          </mesh>
          <mesh position={[0, 1.05, 0]} castShadow>
            <coneGeometry args={[0.62, 1.05, 8]} />
            <meshStandardMaterial color="#4d7156" roughness={0.98} />
          </mesh>
          <mesh position={[0, 1.72, 0]} castShadow>
            <coneGeometry args={[0.44, 0.86, 8]} />
            <meshStandardMaterial color="#66856a" roughness={0.98} />
          </mesh>
        </group>
      ))}
      {INTERSECTION_APPROACHES.map((approach) => (
        <TrafficSignal key={`signal-${approach.id}`} approach={approach} elapsed={elapsed} />
      ))}
      {['ew', 'ns'].flatMap((axis) => {
        const state = pedestrianStates[axis];
        if (!state.active) return [];
        return (axis === 'ew' ? [-1, 1] : [-1, 1]).map((side) => (
          <Pedestrian key={`ped-${axis}-${side}`} axis={axis} side={side} progress={state.progress} />
        ));
      })}
      {[-1, 1].flatMap((side) => [-1, 1].map((end) => (
        <PedestrianSignal
          key={`ped-ew-${side}-${end}`}
          axis="ew"
          position={[end * 2.05, 0, side * CROSSWALK_OFFSET]}
          elapsed={elapsed}
        />
      )))}
      {[-1, 1].flatMap((side) => [-1, 1].map((end) => (
        <PedestrianSignal
          key={`ped-ns-${side}-${end}`}
          axis="ns"
          position={[side * CROSSWALK_OFFSET, 0, end * 2.05]}
          elapsed={elapsed}
        />
      )))}
    </group>
  );
}

function TrafficSignal({ approach, elapsed }) {
  const signal = getApproachSignal(approach.id, getIntersectionPhase(elapsed));
  const x = -approach.direction[0] * STOP_DISTANCE
    + approach.right[0] * (LANE_OFFSET + 1.85)
    + approach.direction[0] * 1.25;
  const z = -approach.direction[1] * STOP_DISTANCE
    + approach.right[1] * (LANE_OFFSET + 1.85)
    + approach.direction[1] * 1.25;
  const colors = {
    red: { light: '#e65e52', dark: '#542723' },
    yellow: { light: '#f0c05b', dark: '#55441f' },
    green: { light: '#73b982', dark: '#263f2e' },
  };
  const arrowColor = colors[signal.leftArrow];

  return (
    <group position={[x, 0, z]}>
      <mesh position={[0, 1.65, 0]} castShadow>
        <cylinderGeometry args={[0.055, 0.065, 3.3, 10]} />
        <meshStandardMaterial color="#343c3e" metalness={0.52} roughness={0.48} />
      </mesh>
      <group position={[0, 3.15, 0]} rotation={[0, approach.rotation + Math.PI, 0]}>
        <mesh castShadow>
          <boxGeometry args={[0.38, 1.05, 0.3]} />
          <meshStandardMaterial color="#252c2e" metalness={0.28} roughness={0.45} />
        </mesh>
        {['red', 'yellow', 'green'].map((color, index) => {
          const active = signal.circle === color;
          return (
            <mesh key={color} position={[0, 0.3 - index * 0.3, 0.158]}>
              <circleGeometry args={[0.09, 20]} />
              <meshStandardMaterial
                color={active ? colors[color].light : colors[color].dark}
                emissive={active ? colors[color].light : '#000000'}
                emissiveIntensity={active ? 0.75 : 0}
                roughness={0.45}
              />
            </mesh>
          );
        })}
        <group position={[0, -0.72, 0.16]}>
          <mesh>
            <circleGeometry args={[0.09, 20]} />
            <meshStandardMaterial
              color={signal.leftArrow === 'red' ? '#302d25' : arrowColor.light}
              emissive={signal.leftArrow === 'red' ? '#000000' : arrowColor.light}
              emissiveIntensity={signal.leftArrow === 'red' ? 0 : 0.75}
            />
          </mesh>
          {signal.leftArrow !== 'red' && (
            <group position={[0, 0, 0.025]}>
              <mesh position={[0.005, 0, 0]}>
                <boxGeometry args={[0.075, 0.025, 0.012]} />
                <meshBasicMaterial color={arrowColor.light} />
              </mesh>
              <mesh position={[-0.025, 0.025, 0]} rotation={[0, 0, -Math.PI / 4]}>
                <boxGeometry args={[0.045, 0.018, 0.012]} />
                <meshBasicMaterial color={arrowColor.light} />
              </mesh>
              <mesh position={[-0.025, -0.025, 0]} rotation={[0, 0, Math.PI / 4]}>
                <boxGeometry args={[0.045, 0.018, 0.012]} />
                <meshBasicMaterial color={arrowColor.light} />
              </mesh>
            </group>
          )}
        </group>
      </group>
    </group>
  );
}

function PedestrianSignal({ axis, position, elapsed }) {
  const signal = getPedestrianSignal(axis, getIntersectionPhase(elapsed));
  const color = signal === 'WALK' ? '#77b884' : signal === 'CLEAR' ? '#e5b857' : '#bb6b61';

  return (
    <group position={position}>
      <mesh position={[0, 0.65, 0]} castShadow>
        <cylinderGeometry args={[0.035, 0.045, 1.3, 8]} />
        <meshStandardMaterial color="#42484a" metalness={0.4} roughness={0.55} />
      </mesh>
      <mesh position={[0, 1.43, 0]} castShadow>
        <boxGeometry args={[0.29, 0.38, 0.18]} />
        <meshStandardMaterial color="#252c2e" roughness={0.45} />
      </mesh>
      <mesh position={[0, 1.45, 0.1]}>
        <circleGeometry args={[0.075, 16]} />
        <meshStandardMaterial color={color} emissive={color} emissiveIntensity={signal === 'STOP' ? 0.12 : 0.5} />
      </mesh>
    </group>
  );
}

function Pedestrian({ axis, side, progress }) {
  const along = -1.65 + progress * 3.3;
  const position = axis === 'ew'
    ? [along, 0, side * CROSSWALK_OFFSET]
    : [side * CROSSWALK_OFFSET, 0, along];

  return (
    <group position={position} rotation={[0, axis === 'ew' ? Math.PI / 2 : 0, 0]}>
      <mesh position={[0, 0.83, 0]} castShadow>
        <sphereGeometry args={[0.13, 12, 10]} />
        <meshStandardMaterial color="#d8c7a6" roughness={0.82} />
      </mesh>
      <mesh position={[0, 0.49, 0]} castShadow>
        <capsuleGeometry args={[0.12, 0.4, 4, 8]} />
        <meshStandardMaterial color="#526c73" roughness={0.8} />
      </mesh>
      <mesh position={[-0.08, 0.13, 0]} rotation={[0, 0, -0.08]} castShadow>
        <cylinderGeometry args={[0.045, 0.045, 0.3, 8]} />
        <meshStandardMaterial color="#30383b" roughness={0.85} />
      </mesh>
      <mesh position={[0.08, 0.13, 0]} rotation={[0, 0, 0.08]} castShadow>
        <cylinderGeometry args={[0.045, 0.045, 0.3, 8]} />
        <meshStandardMaterial color="#30383b" roughness={0.85} />
      </mesh>
    </group>
  );
}

function TrafficVehicle({ approach, elapsed }) {
  const pose = getIntersectionVehiclePose(approach.id, elapsed);
  return (
    <group
      position={[pose.position[0], 0.025, pose.position[1]]}
      rotation={[0, pose.yaw, 0]}
      visible={pose.visible}
    >
      <VehicleModel
        color={approach.color}
        width={1.82}
        length={4.25}
        steeringAngle={pose.steeringAngle}
        wheelRotation={pose.wheelRotation}
      />
    </group>
  );
}

function Scene({ elapsed }) {
  return (
    <>
      <color attach="background" args={['#7c898a']} />
      <fog attach="fog" args={['#7c898a', 24, 42]} />
      <VehicleSceneEnvironment />
      <Road elapsed={elapsed} />
      {INTERSECTION_APPROACHES.map((approach) => (
        <TrafficVehicle key={approach.id} approach={approach} elapsed={elapsed} />
      ))}
      <OrbitControls enablePan={false} minDistance={8} maxDistance={28} maxPolarAngle={Math.PI / 2.15} />
    </>
  );
}

export default function IntersectionScene({ scenarioId, autoPlayKey = 0 }) {
  const [elapsed, setElapsed] = useState(0);
  const [running, setRunning] = useState(true);
  const [speed, setSpeed] = useState(1);
  const lastAutoPlayKey = useRef(autoPlayKey);
  const phase = getIntersectionPhase(elapsed);
  const explanation = describeIntersectionPhase(phase);
  const statusColor = phase.kind === 'through'
    ? '#78b884'
    : phase.kind === 'protected-left'
      ? '#e6bd64'
      : phase.kind === 'ped-walk'
        ? '#79aab8'
        : '#bd766e';

  useEffect(() => {
    if (!running) return undefined;
    let previousTime = performance.now();
    let frameId;
    const advance = (now) => {
      const deltaSeconds = Math.min((now - previousTime) / 1000, 0.1);
      previousTime = now;
      setElapsed((current) => (current + deltaSeconds * speed) % INTERSECTION_CYCLE_DURATION);
      frameId = window.requestAnimationFrame(advance);
    };
    frameId = window.requestAnimationFrame(advance);
    return () => window.cancelAnimationFrame(frameId);
  }, [running, speed]);

  useEffect(() => {
    setElapsed(0);
    setRunning(true);
  }, [scenarioId]);

  useEffect(() => {
    if (lastAutoPlayKey.current === autoPlayKey) return;
    lastAutoPlayKey.current = autoPlayKey;
    setElapsed(0);
    setRunning(true);
  }, [autoPlayKey]);

  const restart = () => {
    setElapsed(0);
    setRunning(true);
  };
  const cycleSpeed = () => {
    setSpeed((current) => (current === 0.5 ? 1 : current === 1 ? 2 : 0.5));
  };

  return (
    <section className="panel scene-panel" id="scene" aria-labelledby="scene-heading">
      <div className="panel-heading scene-heading">
        <div>
          <h2 id="scene-heading">Signalized four-way intersection</h2>
          <p>Complete signal cycle <span className="separator">·</span> Protected turns and pedestrian phases</p>
        </div>
        <span className="scene-live"><span />Signal demo</span>
      </div>
      <div className="scene-canvas" aria-label="Animated 3D signalized intersection">
        <Canvas
          camera={{ position: [11.5, 15.5, 12.5], fov: 42 }}
          dpr={[1, 1.35]}
          gl={{ antialias: true, powerPreference: 'high-performance' }}
          shadows
        >
          <VehicleAssetProvider>
            <Scene elapsed={elapsed} />
          </VehicleAssetProvider>
        </Canvas>
        <div className="compass north" aria-hidden="true">N</div>
        <div className="scene-caption">SIGNALIZED INTERSECTION <span>·</span> {phase.label.toUpperCase()}</div>
      </div>
      <div className="scene-controls intersection-controls">
        <div className="intersection-phase-copy" aria-live="polite">
          <div className="status-line">
            <span className="status-dot" style={{ backgroundColor: statusColor }} />
            {phase.label}
          </div>
          <p>{explanation}</p>
        </div>
        <div className="intersection-playback-controls" aria-label="Intersection playback controls">
          <button className="action-button" type="button" onClick={() => setRunning((current) => !current)}>
            {running ? 'Pause' : 'Play'}
          </button>
          <button className="intersection-secondary-button" type="button" onClick={restart}>Restart</button>
          <button className="intersection-secondary-button" type="button" onClick={cycleSpeed}>
            {speed}× speed
          </button>
        </div>
      </div>
      <div className="vehicle-key" aria-label="Intersection approaches">
        {INTERSECTION_APPROACHES.map((approach) => (
          <span key={approach.id}>
            <i style={{ backgroundColor: approach.color }} />
            {approach.name}
            <b>{approach.id}</b>
          </span>
        ))}
      </div>
    </section>
  );
}

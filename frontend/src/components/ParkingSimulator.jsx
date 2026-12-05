import { useEffect, useRef, useState } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import { Line, OrbitControls } from '@react-three/drei';
import { getParkingScenario, parkingScenarios } from '../data/parkingScenarios.js';
import {
  getParkingDuration,
  getParkingFrame,
  getParkingStepIndex,
  getParkingStepStart,
  sampleParkingPath,
} from '../logic/parkingAnimation.js';
import {
  INITIAL_PARKING_POSE,
  PARALLEL_PARKING_LIMITS,
  evaluateParallelParkingAttempt,
  getAngleFromCurb,
  getParallelParkingCoaching,
  inspectParallelParkingPose,
  stepParallelParkingVehicle,
} from '../logic/parallelParkingPractice.js';
import { wheelRotationFromDistance } from '../logic/vehicleDynamics.js';
import VehicleModel, { VehicleAssetProvider, VehicleSceneEnvironment } from './VehicleModel.jsx';
import AsphaltMaterial from './SimulationEnvironment.jsx';

const VEHICLE_WIDTH = 1.82;
const VEHICLE_LENGTH = 4.25;
const BAY_WIDTH = 2.5;
const BAY_DEPTH = 5.2;
const BAY_CENTER_Z = 2.1;
const BAY_OFFSETS = [-2.85, 0, 2.85];

function ParkingLine({ position, size, color = '#f3f5ed' }) {
  return (
    <mesh position={position} receiveShadow>
      <boxGeometry args={size} />
      <meshStandardMaterial color={color} roughness={0.9} />
    </mesh>
  );
}

function StaticVehicle({ vehicle }) {
  return (
    <group position={[vehicle.position[0], 0, vehicle.position[1]]} rotation={[0, vehicle.rotation, 0]}>
      <VehicleModel
        color={vehicle.color}
        width={VEHICLE_WIDTH}
        length={VEHICLE_LENGTH}
        fit="footprint"
      />
    </group>
  );
}

function ParkingLot({ scenario }) {
  const { layout } = scenario;
  const bayAngle = layout.bayAngle ?? 0;
  const isParallel = layout.kind === 'parallel';
  const groundSize = isParallel ? [24, 28] : [24, 16];
  const groundPosition = isParallel ? [0, -0.08, -2] : [0, -0.08, 0];
  const targetFill = (
    <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.012, 0]}>
      <planeGeometry args={[BAY_WIDTH - 0.12, BAY_DEPTH - 0.12]} />
      <meshBasicMaterial color="#dcae59" transparent opacity={0.17} depthWrite={false} />
    </mesh>
  );
  const parallelBayLength = layout.bayLength ?? BAY_DEPTH;
  const parallelTargetFill = (
    <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.012, 0]}>
      <planeGeometry args={[parallelBayLength - 0.12, BAY_WIDTH - 0.12]} />
      <meshBasicMaterial color="#dcae59" transparent opacity={0.17} depthWrite={false} />
    </mesh>
  );

  return (
    <>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={groundPosition} receiveShadow>
        <planeGeometry args={groundSize} />
        <AsphaltMaterial color="#727877" />
      </mesh>
      <mesh position={[0, -0.025, isParallel ? -5.3 : -3.1]} receiveShadow>
        <boxGeometry args={[24, 0.03, isParallel ? 5.4 : 5.8]} />
        <meshStandardMaterial color="#4b585c" roughness={0.94} />
      </mesh>
      {layout.kind === 'parallel' ? (
        <>
          <ParkingLine position={[0, 0.055, layout.curbZ]} size={[22, 0.1, 0.16]} color="#bbc5c4" />
          <ParkingLine position={[0, 0.025, -4.9]} size={[22, 0.035, 0.07]} color="#e2e8e4" />
          <ParkingLine position={[0, 0.025, -6.55]} size={[22, 0.035, 0.06]} color="#d8dfdd" />
          <group position={[0, 0, layout.targetCenter[1]]}>
            {parallelTargetFill}
            {[-parallelBayLength / 2, parallelBayLength / 2].map((x) => (
              <ParkingLine key={x} position={[x, 0.028, 0]} size={[0.07, 0.035, 2.45]} />
            ))}
            {[-1.22, 1.22].map((z) => (
              <ParkingLine key={z} position={[0, 0.028, z]} size={[parallelBayLength, 0.035, 0.07]} />
            ))}
          </group>
          {layout.parkedCars.map((vehicle) => (
            <StaticVehicle key={vehicle.position[0]} vehicle={vehicle} />
          ))}
        </>
      ) : (
        <group rotation={[0, bayAngle, 0]}>
          {BAY_OFFSETS.map((offset) => (
            <group key={offset} position={[offset, 0, BAY_CENTER_Z]}>
              {offset === 0 && targetFill}
              {[-BAY_WIDTH / 2, BAY_WIDTH / 2].map((x) => (
                <ParkingLine
                  key={x}
                  position={[x, 0.028, 0]}
                  size={[0.07, 0.035, BAY_DEPTH]}
                />
              ))}
              <ParkingLine
                position={[0, 0.028, BAY_DEPTH / 2]}
                size={[BAY_WIDTH, 0.035, 0.07]}
              />
            </group>
          ))}
          {layout.parkedCars.map((vehicle) => (
            <StaticVehicle key={vehicle.position[0]} vehicle={vehicle} />
          ))}
        </group>
      )}
    </>
  );
}

function ParkingPath({ scenario }) {
  return scenario.steps.map((step, index) => {
    if (!step.motion) return null;
    const samples = sampleParkingPath(step.motion);
    const points = samples.map(([x, z]) => [x, 0.075, z]);
    const arrowIndex = Math.floor(samples.length * 0.68);
    const point = samples[arrowIndex];
    const nextPoint = samples[arrowIndex + 1];
    const arrowYaw = Math.atan2(nextPoint[0] - point[0], nextPoint[1] - point[1]);
    const color = step.motion.direction === 'reverse' ? '#e79b53' : '#8cc7b1';

    return (
      <group key={`${scenario.id}-${index}`}>
        <Line points={points} color={color} lineWidth={2.2} transparent opacity={0.82} />
        <mesh
          position={[point[0], 0.105, point[1]]}
          rotation={[Math.PI / 2, arrowYaw, 0]}
        >
          <coneGeometry args={[0.12, 0.3, 8]} />
          <meshBasicMaterial color={color} />
        </mesh>
      </group>
    );
  });
}

function MovingVehicle({ scenario, elapsed }) {
  const ref = useRef(null);
  const frame = getParkingFrame(scenario.id, elapsed);

  useFrame((_, delta) => {
    if (!ref.current) return;
    const amount = 1 - Math.exp(-delta * 18);
    ref.current.position.x += (frame.position[0] - ref.current.position.x) * amount;
    ref.current.position.z += (frame.position[1] - ref.current.position.z) * amount;
    let angle = frame.yaw - ref.current.rotation.y;
    angle = ((angle + Math.PI) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2) - Math.PI;
    ref.current.rotation.y += angle * amount;
  });

  return (
    <group
      ref={ref}
      position={[frame.position[0], 0.025, frame.position[1]]}
      rotation={[0, frame.yaw, 0]}
    >
      <VehicleModel
        color="#e9a23b"
        width={VEHICLE_WIDTH}
        length={VEHICLE_LENGTH}
        fit="footprint"
        steeringAngle={frame.steeringAngle}
        wheelRotation={frame.wheelRotation}
      />
    </group>
  );
}

function ParkingScene({ scenario, elapsed }) {
  return (
    <>
      <color attach="background" args={['#262d32']} />
      <VehicleSceneEnvironment />
      <ParkingLot scenario={scenario} />
      <ParkingPath scenario={scenario} />
      <MovingVehicle scenario={scenario} elapsed={elapsed} />
      <OrbitControls
        enablePan={false}
        minDistance={8}
        maxDistance={21}
        maxPolarAngle={Math.PI / 2.12}
        target={scenario.layout.kind === 'parallel' ? [0, 0, scenario.layout.targetCenter[1]] : [0, 0, 0]}
      />
    </>
  );
}

function PracticeVehicle({
  scenario,
  input,
  paused,
  gear,
  parkingBrake,
  resetToken,
  onTelemetry,
  onManeuverStarted,
  onReverseStarted,
}) {
  const ref = useRef(null);
  const poseRef = useRef({ ...INITIAL_PARKING_POSE });
  const distanceRef = useRef(0);
  const telemetryClock = useRef(0);
  const movementStarted = useRef(false);
  const reverseStarted = useRef(false);
  const cars = scenario.layout.parkedCars;
  const curbZ = scenario.layout.curbZ;

  useEffect(() => {
    poseRef.current = { ...INITIAL_PARKING_POSE, gear, parkingBrake };
    distanceRef.current = 0;
    telemetryClock.current = 0;
    movementStarted.current = false;
    reverseStarted.current = false;
  }, [resetToken]);

  useFrame((_, delta) => {
    if (!ref.current) return;

    const previous = poseRef.current;
    if (!paused) {
      const current = stepParallelParkingVehicle(
        { ...previous, gear, parkingBrake },
        input,
        delta,
        cars,
        curbZ,
      );
      const travelled = Math.hypot(current.x - previous.x, current.z - previous.z);
      distanceRef.current += Math.sign(current.speed || previous.speed) * travelled;
      poseRef.current = current;

      if (travelled > 0.002 && !movementStarted.current) {
        movementStarted.current = true;
        onManeuverStarted();
      }
      if (travelled > 0.002 && gear === 'R' && !reverseStarted.current) {
        reverseStarted.current = true;
        onReverseStarted();
      }
    }

    const pose = poseRef.current;
    ref.current.position.set(pose.x, 0.025, pose.z);
    ref.current.rotation.y = pose.yaw;
    telemetryClock.current += delta;
    if (telemetryClock.current >= 0.12) {
      telemetryClock.current = 0;
      onTelemetry({
        pose: { ...pose },
        inspection: inspectParallelParkingPose(pose, cars, curbZ),
      });
    }
  });

  return (
    <group
      ref={ref}
      position={[INITIAL_PARKING_POSE.x, 0.025, INITIAL_PARKING_POSE.z]}
      rotation={[0, INITIAL_PARKING_POSE.yaw, 0]}
    >
      <VehicleModel
        color="#e9a23b"
        width={VEHICLE_WIDTH}
        length={VEHICLE_LENGTH}
        fit="footprint"
        steeringAngle={poseRef.current.steeringAngle ?? 0}
        wheelRotation={wheelRotationFromDistance(distanceRef.current)}
      />
    </group>
  );
}

function ParallelPracticeScene({
  scenario,
  input,
  paused,
  gear,
  parkingBrake,
  resetToken,
  onTelemetry,
  onManeuverStarted,
  onReverseStarted,
}) {
  return (
    <>
      <color attach="background" args={['#262d32']} />
      <VehicleSceneEnvironment />
      <ParkingLot scenario={scenario} />
      <PracticeVehicle
        scenario={scenario}
        input={input}
        paused={paused}
        gear={gear}
        parkingBrake={parkingBrake}
        resetToken={resetToken}
        onTelemetry={onTelemetry}
        onManeuverStarted={onManeuverStarted}
        onReverseStarted={onReverseStarted}
      />
      <OrbitControls
        enablePan={false}
        minDistance={8}
        maxDistance={21}
        maxPolarAngle={Math.PI / 2.12}
        target={[0, 0, scenario.layout.targetCenter[1]]}
      />
    </>
  );
}

function HoldControl({ label, className = '', onPress, onRelease }) {
  const press = (event) => {
    event.preventDefault();
    onPress();
  };
  const release = (event) => {
    event.preventDefault();
    onRelease();
  };

  return (
    <button
      type="button"
      className={`practice-control ${className}`}
      onPointerDown={press}
      onPointerUp={release}
      onPointerCancel={release}
      onPointerLeave={release}
      onContextMenu={(event) => event.preventDefault()}
    >
      {label}
    </button>
  );
}

const EMPTY_INPUT = Object.freeze({ steering: 0, throttle: false, brake: false });

function ParallelModeSwitch({ mode, onModeChange, onRestart, restartPractice, setPracticePaused }) {
  return (
    <div className="parallel-mode-switch" role="tablist" aria-label="Parallel parking lesson mode">
      <button
        type="button"
        role="tab"
        aria-selected={mode === 'guided'}
        className={mode === 'guided' ? 'parallel-mode-active' : ''}
        onClick={() => {
          onRestart();
          setPracticePaused(true);
          onModeChange('guided');
        }}
      >
        Guided lesson
      </button>
      <button
        type="button"
        role="tab"
        aria-selected={mode === 'practice'}
        className={mode === 'practice' ? 'parallel-mode-active' : ''}
        onClick={() => {
          restartPractice();
          onModeChange('practice');
        }}
      >
        Free practice
      </button>
    </div>
  );
}

function ParallelParkingLesson({
  scenario,
  mode,
  onModeChange,
  onScenarioChange,
  onBackToSelector,
  elapsed,
  playing,
  duration,
  currentStepIndex,
  onSeek,
  onTogglePlayback,
  onRestart,
  onPreviousStep,
  onNextStep,
}) {
  const [input, setInput] = useState({ ...EMPTY_INPUT });
  const [practicePaused, setPracticePaused] = useState(false);
  const [gear, setGear] = useState('D');
  const [parkingBrake, setParkingBrake] = useState(false);
  const [checks, setChecks] = useState({
    signal: false,
    mirrors: false,
    blindSpot: false,
    exitSignal: false,
  });
  const [signalUsed, setSignalUsed] = useState(false);
  const [checksBeforeReverse, setChecksBeforeReverse] = useState({ mirrors: false, blindSpot: false });
  const [resetToken, setResetToken] = useState(0);
  const [telemetry, setTelemetry] = useState(() => ({
    pose: { ...INITIAL_PARKING_POSE },
    inspection: inspectParallelParkingPose(
      INITIAL_PARKING_POSE,
      scenario.layout.parkedCars,
      scenario.layout.curbZ,
    ),
  }));
  const [attemptResult, setAttemptResult] = useState(null);
  const [notice, setNotice] = useState('');
  const activeStep = scenario.steps[currentStepIndex];
  const progress = (elapsed / duration) * 100;
  const curbDistance = Math.max(0, telemetry.inspection.curbDistance);
  const feedback = getParallelParkingCoaching({
    offsetFromCenter: Math.abs(telemetry.pose.x),
    angleFromCurb: getAngleFromCurb(telemetry.pose.yaw),
    collisionFree: telemetry.pose.collisionCount === 0 && !telemetry.inspection.collision,
    curbUntouched: !telemetry.pose.curbContact && !telemetry.inspection.curbContact,
    curbDistance,
    vehicleClearance: telemetry.inspection.vehicleClearance,
    checks: {
      signal: signalUsed,
      mirrors: checksBeforeReverse.mirrors,
      blindSpot: checksBeforeReverse.blindSpot,
      exitSignal: checks.exitSignal,
    },
    secured: telemetry.pose.gear === 'P' && telemetry.pose.parkingBrake,
  });

  useEffect(() => {
    const down = (event) => {
      if (mode !== 'practice') return;
      const target = event.target;
      if (target instanceof HTMLElement && target.closest('input, textarea, select, [contenteditable="true"]')) return;
      const key = event.key.toLowerCase();
      const control = {
        arrowleft: { steering: -1 },
        a: { steering: -1 },
        arrowright: { steering: 1 },
        d: { steering: 1 },
        arrowup: { throttle: true },
        w: { throttle: true },
        arrowdown: { brake: true },
        s: { brake: true },
      }[key];
      if (control) {
        event.preventDefault();
        setInput((current) => ({ ...current, ...control }));
      } else if (!event.repeat && key === 'r') {
        event.preventDefault();
        requestGear('R');
      } else if (!event.repeat && key === 'f') {
        event.preventDefault();
        requestGear('D');
      } else if (!event.repeat && key === 'p') {
        event.preventDefault();
        requestGear('P');
      } else if (key === ' ') {
        event.preventDefault();
        requestParkingBrake(true);
      }
    };
    const up = (event) => {
      if (mode !== 'practice') return;
      const key = event.key.toLowerCase();
      const control = {
        arrowleft: { steering: 0 },
        a: { steering: 0 },
        arrowright: { steering: 0 },
        d: { steering: 0 },
        arrowup: { throttle: false },
        w: { throttle: false },
        arrowdown: { brake: false },
        s: { brake: false },
      }[key];
      if (control) setInput((current) => ({ ...current, ...control }));
      if (key === ' ') requestParkingBrake(false);
    };
    const clearControls = () => setInput({ ...EMPTY_INPUT });
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    window.addEventListener('blur', clearControls);
    return () => {
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
      window.removeEventListener('blur', clearControls);
    };
  });

  const onTelemetry = (next) => setTelemetry(next);
  const onManeuverStarted = () => {
    setAttemptResult(null);
    setSignalUsed(checks.signal);
  };
  const onReverseStarted = () => {
    setChecksBeforeReverse({
      mirrors: checks.mirrors,
      blindSpot: checks.blindSpot,
    });
  };

  const requestGear = (nextGear) => {
    if (Math.abs(telemetry.pose.speed) > 0.08) {
      setNotice('Stop before changing gears.');
      return;
    }
    setNotice('');
    setInput({ ...EMPTY_INPUT });
    setGear(nextGear);
    setAttemptResult(null);
  };

  const requestParkingBrake = (engaged) => {
    if (engaged && Math.abs(telemetry.pose.speed) > 0.08) {
      setNotice('Stop before setting the parking brake.');
      return;
    }
    setNotice('');
    setParkingBrake(engaged);
    setAttemptResult(null);
  };

  const setControl = (key, value) => {
    setAttemptResult(null);
    setInput((current) => ({ ...current, [key]: value }));
  };

  const setCheck = (key) => {
    setChecks((current) => ({ ...current, [key]: !current[key] }));
    setAttemptResult(null);
  };

  const restartPractice = () => {
    setInput({ ...EMPTY_INPUT });
    setPracticePaused(false);
    setGear('D');
    setParkingBrake(false);
    setChecks({ signal: false, mirrors: false, blindSpot: false, exitSignal: false });
    setSignalUsed(false);
    setChecksBeforeReverse({ mirrors: false, blindSpot: false });
    setTelemetry({
      pose: { ...INITIAL_PARKING_POSE },
      inspection: inspectParallelParkingPose(
        INITIAL_PARKING_POSE,
        scenario.layout.parkedCars,
        scenario.layout.curbZ,
      ),
    });
    setAttemptResult(null);
    setNotice('');
    setResetToken((token) => token + 1);
  };

  const finishAttempt = () => {
    const result = evaluateParallelParkingAttempt(
      { ...telemetry.pose, gear, parkingBrake },
      {
        signal: signalUsed,
        mirrors: checksBeforeReverse.mirrors,
        blindSpot: checksBeforeReverse.blindSpot,
        exitSignal: checks.exitSignal,
      },
      scenario.layout.parkedCars,
      scenario.layout.curbZ,
    );
    setAttemptResult(result);
    setPracticePaused(true);
  };

  return (
    <section className="panel parking-panel parallel-lesson-panel" id="parking-simulator" aria-labelledby="parking-heading">
      <div className="panel-heading parking-heading">
        <div>
          <span className="section-kicker">PARKING / PARALLEL PARKING LESSON</span>
          <h2 id="parking-heading">Parallel parking, step by step</h2>
        </div>
        <div className="parking-heading-actions">
          <span className="scene-live"><span />3D lesson</span>
          <button type="button" className="parking-selector-button" onClick={onBackToSelector}>
            Choose another exercise
          </button>
        </div>
      </div>

      <div className="parking-techniques" role="tablist" aria-label="Parking techniques">
        {parkingScenarios.map((option) => (
          <button
            key={option.id}
            type="button"
            className={`parking-technique${option.id === scenario.id ? ' parking-technique-active' : ''}`}
            role="tab"
            aria-selected={option.id === scenario.id}
            onClick={() => onScenarioChange?.(option.id)}
          >
            <strong>{option.title}</strong>
            <span>{option.subtitle}</span>
          </button>
        ))}
      </div>

      {mode === 'guided' ? (
        <div className="parking-layout">
          <div className="parking-visual-column">
            <div className="parking-scene-canvas parallel-scene-canvas">
              <Canvas camera={{ position: [0, 16, 13], fov: 45 }} shadows>
                <VehicleAssetProvider>
                  <ParkingScene scenario={scenario} elapsed={elapsed} />
                </VehicleAssetProvider>
              </Canvas>
              <ParallelModeSwitch
                mode={mode}
                onModeChange={onModeChange}
                onRestart={onRestart}
                restartPractice={restartPractice}
                setPracticePaused={setPracticePaused}
              />
              <div className="parking-scene-label">
                <span>Georgia parallel parking</span>
                <b>{activeStep.direction}</b>
              </div>
              <div className="parking-scene-hint">Drag to orbit · Scroll to zoom</div>
            </div>
            <div className="parking-playback parallel-guided-playback">
              <div className="parking-status" aria-live="polite">
                <span className="parking-status-dot" />
                <strong>Step {currentStepIndex + 1} of {scenario.steps.length}</strong>
                <span>{activeStep.title}</span>
              </div>
              <p className="parallel-current-instruction">{activeStep.instruction}</p>
              <div
                className="parking-progress"
                role="progressbar"
                aria-label="Guided lesson progress"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={Math.round(progress)}
              >
                <span style={{ width: `${progress}%` }} />
              </div>
              <div className="parking-controls">
                <button type="button" className="action-button" onClick={onTogglePlayback}>
                  {playing ? 'Pause' : elapsed >= duration ? 'Replay' : '▶  Play'}
                </button>
                <button type="button" className="parking-secondary-button" onClick={onRestart}>Restart</button>
                <div className="parking-step-controls">
                  <button
                    type="button"
                    className="parking-secondary-button"
                    onClick={onPreviousStep}
                    disabled={currentStepIndex === 0 && elapsed === 0}
                  >
                    Previous
                  </button>
                  <button
                    type="button"
                    className="parking-secondary-button"
                    onClick={onNextStep}
                    disabled={currentStepIndex >= scenario.steps.length - 1}
                  >
                    Next
                  </button>
                </div>
              </div>
            </div>
          </div>
          <aside className="parallel-lesson-aside parking-instructions" aria-label="Parallel parking lesson details">
            <div className="parallel-instruction-heading">
              <span className="section-kicker">THE MANEUVER</span>
              <h3>Seven careful steps</h3>
            </div>
            <ol className="parking-step-list">
              {scenario.steps.map((step, index) => (
                <li key={step.title}>
                  <button
                    type="button"
                    className={`parking-step${index === currentStepIndex ? ' parking-step-active' : ''}`}
                    aria-current={index === currentStepIndex ? 'step' : undefined}
                    onClick={() => onSeek(getParkingStepStart(scenario.id, index))}
                  >
                    <span className="parking-step-number">{String(index + 1).padStart(2, '0')}</span>
                    <span className="parking-step-copy">
                      <strong>{step.title}</strong>
                      <span>{step.instruction}</span>
                    </span>
                  </button>
                </li>
              ))}
            </ol>
            <div className="parking-guidance">
              <h4>Common mistakes</h4>
              <ul>{scenario.mistakes.map((mistake) => <li key={mistake}>{mistake}</li>)}</ul>
            </div>
            <div className="parking-guidance parallel-law-note">
              <h4>Georgia: law, test, and practice</h4>
              <p><strong>Parking law:</strong> On a two-way roadway, right wheels must generally be within 12 inches of the right curb or as close as practicable.</p>
              <p><strong>DDS road test:</strong> Park midway between the standards and no more than 18 inches from the curb.</p>
              <p><strong>DDS checklist:</strong> Centers the vehicle 6–12 inches from the curb. This lesson targets that range; it is not the statute.</p>
              <p>Rules vary by state and municipality. Follow posted restrictions; never block a driveway or crosswalk or create a hazard.</p>
            </div>
            <div className="parking-source parallel-source-links">
              <strong>Primary sources</strong>
              <a href="https://dds.georgia.gov/drivers-manual" target="_blank" rel="noreferrer">Georgia DDS Drivers’ Manual</a>
              <a href="https://dds.georgia.gov/section-5-turning-signals-parallel-parking" target="_blank" rel="noreferrer">DDS parallel parking instructions</a>
              <a href="https://georgiacommons.org/code/40-6-200" target="_blank" rel="noreferrer">O.C.G.A. § 40-6-200</a>
              <a href="https://dds.georgia.gov/sessions-14-16-checklist" target="_blank" rel="noreferrer">DDS Sessions 14–16 checklist</a>
            </div>
          </aside>
        </div>
      ) : (
        <div className="parking-layout">
          <div className="parking-visual-column">
            <div className="parking-scene-canvas parallel-practice-scene">
              <Canvas camera={{ position: [0, 16, 13], fov: 45 }} shadows>
                <VehicleAssetProvider>
                  <ParallelPracticeScene
                    scenario={scenario}
                    input={input}
                    paused={practicePaused}
                    gear={gear}
                    parkingBrake={parkingBrake}
                    resetToken={resetToken}
                    onTelemetry={onTelemetry}
                    onManeuverStarted={onManeuverStarted}
                    onReverseStarted={onReverseStarted}
                  />
                </VehicleAssetProvider>
              </Canvas>
              <ParallelModeSwitch
                mode={mode}
                onModeChange={onModeChange}
                onRestart={onRestart}
                restartPractice={restartPractice}
                setPracticePaused={setPracticePaused}
              />
              <div className="practice-scene-badges">
                <span>{practicePaused ? 'PAUSED' : 'FREE PRACTICE'}</span>
                <strong>{Math.abs(telemetry.pose.speed * 2.23694).toFixed(1)} mph</strong>
                <span>{checks.signal ? 'Right signal on' : 'Right signal off'}</span>
                <span>Gear {gear}{parkingBrake ? ' · Parking brake on' : ''}</span>
              </div>
              <div className={`practice-feedback${telemetry.inspection.collision || telemetry.inspection.curbContact ? ' practice-feedback-danger' : ''}`} role="status" aria-live="polite">
                {notice || feedback}
              </div>
            </div>
          </div>

          <div className="parallel-practice-tools parking-instructions">
            <section className="practice-checks">
              <h3>Before you move</h3>
              {[
                ['signal', 'Right signal'],
                ['mirrors', 'Mirrors checked'],
                ['blindSpot', 'Blind spot checked'],
                ['exitSignal', 'Left signal before exiting'],
              ].map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  className={`practice-check${checks[key] ? ' practice-check-done' : ''}`}
                  aria-pressed={checks[key]}
                  onClick={() => setCheck(key)}
                >
                  <span>{checks[key] ? '✓' : ''}</span>{label}
                </button>
              ))}
            </section>

            <section className="practice-driving-controls" aria-label="Driving controls">
              <div className="practice-gear-controls" aria-label="Transmission">
                {['D', 'R', 'P'].map((option) => (
                  <button
                    key={option}
                    type="button"
                    className={gear === option ? 'practice-gear-active' : ''}
                    aria-pressed={gear === option}
                    onClick={() => requestGear(option)}
                  >
                    {option === 'D' ? 'Drive' : option === 'R' ? 'Reverse' : 'Park'}
                  </button>
                ))}
              </div>
              <div className="practice-steering-controls">
                <HoldControl
                  label="Steer left"
                  className={input.steering < 0 ? 'practice-control-active' : ''}
                  onPress={() => setControl('steering', -1)}
                  onRelease={() => setControl('steering', 0)}
                />
                <HoldControl
                  label="Steer right"
                  className={input.steering > 0 ? 'practice-control-active' : ''}
                  onPress={() => setControl('steering', 1)}
                  onRelease={() => setControl('steering', 0)}
                />
              </div>
              <div className="practice-pedal-controls">
                <HoldControl
                  label="Accelerate"
                  className="practice-accelerator"
                  onPress={() => setControl('throttle', true)}
                  onRelease={() => setControl('throttle', false)}
                />
                <HoldControl
                  label="Brake"
                  className="practice-brake"
                  onPress={() => setControl('brake', true)}
                  onRelease={() => setControl('brake', false)}
                />
              </div>
              <button
                type="button"
                className={`practice-control practice-handbrake${parkingBrake ? ' practice-control-active' : ''}`}
                aria-pressed={parkingBrake}
                onClick={() => requestParkingBrake(!parkingBrake)}
              >
                {parkingBrake ? 'Release parking brake' : 'Set parking brake'}
              </button>
              <p className="practice-key-hint">Keyboard: W/↑ accelerate · S/↓ brake · A/D or ←/→ steer · R reverse · F drive · P park · Space parking brake</p>
            </section>

            <section className="practice-score-panel">
              <div className="practice-metrics">
                <span>Wheel-to-curb <strong>{(curbDistance * 100).toFixed(0)} cm</strong></span>
                <span>Vehicle clearance <strong>{(telemetry.inspection.vehicleClearance * 100).toFixed(0)} cm</strong></span>
                <span>Contact events <strong>{telemetry.pose.collisionCount + (telemetry.pose.curbContactCount ?? 0)}</strong></span>
              </div>
              <div className="practice-action-row">
                <button type="button" className="parking-secondary-button" onClick={() => setPracticePaused(!practicePaused)}>
                  {practicePaused ? 'Resume' : 'Pause'}
                </button>
                <button type="button" className="parking-secondary-button" onClick={restartPractice}>Restart</button>
                <button type="button" className="action-button" onClick={finishAttempt}>Finish &amp; evaluate</button>
              </div>
              {attemptResult && (
                <div className={`practice-result${attemptResult.passed ? ' practice-result-pass' : ''}`} role="status" aria-live="polite">
                  <strong>{attemptResult.passed ? 'Well parked' : 'Keep practicing'}</strong>
                  <p>{attemptResult.coaching}</p>
                  <ul>
                    <li>{attemptResult.midpoint ? '✓' : '•'} Centered between the vehicles</li>
                    <li>{attemptResult.aligned ? '✓' : '•'} Aligned parallel to the curb</li>
                    <li>{attemptResult.collisionFree && attemptResult.curbUntouched ? '✓' : '•'} No vehicle or curb contact</li>
                    <li>{attemptResult.withinTestDistance ? '✓' : '•'} DDS test distance (18 inches max)</li>
                    <li>{attemptResult.withinLegalDistance ? '✓' : '•'} Georgia curb-parking distance (12 inches max when practicable)</li>
                    <li>{attemptResult.withinPracticeTarget ? '✓' : '•'} DDS checklist target (6–12 inches)</li>
                    <li>{attemptResult.safetyChecksComplete ? '✓' : '•'} Entry/exit signals and checks before reversing</li>
                    <li>{attemptResult.secured ? '✓' : '•'} Park and parking brake set</li>
                  </ul>
                </div>
              )}
            </section>
          </div>
        </div>
      )}
    </section>
  );
}

export default function ParkingSimulator({
  scenarioId = 'parallel',
  onScenarioChange,
  showSelector = false,
  onSelectScenario,
  onBackToSelector,
  autoPlayRequest = false,
  onAutoPlayRequestConsumed,
}) {
  const scenario = getParkingScenario(scenarioId);
  const duration = getParkingDuration(scenarioId);
  const [elapsed, setElapsed] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [parallelMode, setParallelMode] = useState('guided');
  const elapsedRef = useRef(0);
  const autoPlayStarted = useRef(false);
  const currentStepIndex = getParkingStepIndex(scenarioId, elapsed);
  const currentStep = scenario.steps[currentStepIndex];

  const seek = (time) => {
    const nextTime = Math.max(0, Math.min(time, duration));
    elapsedRef.current = nextTime;
    setElapsed(nextTime);
  };

  useEffect(() => {
    setPlaying(false);
    seek(0);
    setParallelMode('guided');
  }, [scenarioId]);

  useEffect(() => {
    if (showSelector) setPlaying(false);
  }, [showSelector]);

  useEffect(() => {
    if (!autoPlayRequest) {
      autoPlayStarted.current = false;
      return;
    }
    if (autoPlayStarted.current) return;
    autoPlayStarted.current = true;
    setPlaying(false);
    seek(0);
    setPlaying(true);
    onAutoPlayRequestConsumed?.();
  }, [autoPlayRequest, scenarioId]);

  useEffect(() => {
    if (!playing) return undefined;

    const startedAt = performance.now() - elapsedRef.current;
    let frameId;
    const advance = (now) => {
      const nextTime = Math.min(now - startedAt, duration);
      elapsedRef.current = nextTime;
      setElapsed(nextTime);
      if (nextTime >= duration) {
        setPlaying(false);
        return;
      }
      frameId = window.requestAnimationFrame(advance);
    };

    frameId = window.requestAnimationFrame(advance);
    return () => window.cancelAnimationFrame(frameId);
  }, [playing, duration]);

  const restart = () => {
    setPlaying(false);
    seek(0);
  };

  const togglePlayback = () => {
    if (playing) {
      setPlaying(false);
      return;
    }
    if (elapsed >= duration) seek(0);
    setPlaying(true);
  };

  const advanceStep = () => {
    setPlaying(false);
    const nextStart = getParkingStepStart(scenarioId, currentStepIndex + 1);
    seek(nextStart);
  };

  const previousStep = () => {
    setPlaying(false);
    seek(getParkingStepStart(scenarioId, Math.max(0, currentStepIndex - 1)));
  };

  if (showSelector) {
    return (
      <section className="panel parking-panel parking-picker" aria-labelledby="parking-picker-heading">
        <div className="parking-picker-heading">
          <div>
            <span className="section-kicker">PARKING / CHOOSE A MANEUVER</span>
            <h2 id="parking-picker-heading">What would you like to practice?</h2>
            <p>Choose an exercise to open its dedicated 3D walkthrough and step-by-step coaching.</p>
          </div>
        </div>
        <div className="parking-choice-grid">
          {parkingScenarios.map((option, index) => (
            <button
              key={option.id}
              type="button"
              className={`parking-choice parking-choice-${option.id}${option.id === scenarioId ? ' parking-choice-selected' : ''}`}
              aria-pressed={option.id === scenarioId}
              onClick={() => {
                setPlaying(false);
                seek(0);
                onScenarioChange?.(option.id);
                onSelectScenario?.(option.id);
              }}
            >
              <span className="parking-choice-meta">
                <span>EXERCISE {String(index + 1).padStart(2, '0')}</span>
                <span>{option.steps.length} steps</span>
              </span>
              <strong>{option.title}</strong>
              <span className="parking-choice-subtitle">{option.subtitle}</span>
              <span className="parking-choice-description">{option.description}</span>
              <span className="parking-choice-action">Choose exercise <span aria-hidden="true">↗</span></span>
            </button>
          ))}
        </div>
        <p className="parking-picker-note">Practice at low speed in a clear, controlled area. Follow local laws and instructor guidance.</p>
      </section>
    );
  }

  if (scenarioId === 'parallel') {
    return (
      <ParallelParkingLesson
        scenario={scenario}
        mode={parallelMode}
        onModeChange={setParallelMode}
        onScenarioChange={onScenarioChange}
        onBackToSelector={onBackToSelector}
        elapsed={elapsed}
        playing={playing}
        duration={duration}
        currentStepIndex={currentStepIndex}
        onSeek={(time) => {
          setPlaying(false);
          seek(time);
        }}
        onTogglePlayback={togglePlayback}
        onRestart={restart}
        onPreviousStep={previousStep}
        onNextStep={advanceStep}
      />
    );
  }

  return (
    <section className="panel parking-panel" id="parking-simulator" aria-labelledby="parking-heading">
      <div className="panel-heading parking-heading">
        <div>
          <span className="section-kicker">PARKING / INTERACTIVE LESSON</span>
          <h2 id="parking-heading">Parking techniques</h2>
        </div>
        <div className="parking-heading-actions">
          <span className="scene-live"><span />3D walkthrough</span>
          <button type="button" className="parking-selector-button" onClick={onBackToSelector}>
            Choose another exercise
          </button>
        </div>
      </div>

      <div className="parking-techniques" role="tablist" aria-label="Parking techniques">
        {parkingScenarios.map((option) => (
          <button
            key={option.id}
            type="button"
            className={`parking-technique${option.id === scenarioId ? ' parking-technique-active' : ''}`}
            role="tab"
            aria-selected={option.id === scenarioId}
            onClick={() => onScenarioChange?.(option.id)}
          >
            <strong>{option.title}</strong>
            <span>{option.subtitle}</span>
          </button>
        ))}
      </div>

      <p className="parking-summary">{scenario.description}</p>

      <div className="parking-layout">
        <div className="parking-visual-column">
          <div className="parking-scene-canvas" aria-label={`${scenario.title} 3D demonstration`}>
            <Canvas camera={{ position: [0, 16, 13], fov: 45 }} shadows>
              <VehicleAssetProvider>
                <ParkingScene scenario={scenario} elapsed={elapsed} />
              </VehicleAssetProvider>
            </Canvas>
            <div className="parking-scene-label">
              <span>{scenario.title}</span>
              <b>{currentStep.direction}</b>
            </div>
            <div className="parking-scene-hint">Drag to orbit · Scroll to zoom</div>
          </div>
          <div className="parking-playback">
            <div className="parking-status" aria-live="polite">
              <span className="parking-status-dot" />
              <strong>Step {currentStepIndex + 1} of {scenario.steps.length}</strong>
              <span>{currentStep.title}</span>
            </div>
            <div className="parking-cue-row">
              <span className="parking-cue">{currentStep.direction === 'Reverse' ? '↶' : '↗'} {currentStep.direction}</span>
              <span className="parking-cue">Steering: {currentStep.steering}</span>
            </div>
            <div
              className="parking-progress"
              role="progressbar"
              aria-label="Demonstration progress"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={Math.round((elapsed / duration) * 100)}
            >
              <span style={{ width: `${(elapsed / duration) * 100}%` }} />
            </div>
            <div className="parking-controls">
              <button type="button" className="action-button" onClick={togglePlayback}>
                {playing ? 'Pause' : elapsed >= duration ? 'Replay' : '▶  Play'}
              </button>
              <button type="button" className="parking-secondary-button" onClick={restart}>Restart</button>
              <div className="parking-step-controls">
                <button
                  type="button"
                  className="parking-secondary-button"
                  onClick={previousStep}
                  disabled={currentStepIndex === 0 && elapsed === 0}
                >
                  Previous step
                </button>
                <button
                  type="button"
                  className="parking-secondary-button"
                  onClick={advanceStep}
                  disabled={currentStepIndex >= scenario.steps.length - 1}
                >
                  Next step
                </button>
              </div>
            </div>
          </div>
        </div>

        <aside className="parking-instructions" aria-label={`${scenario.title} instructions`}>
          <div className="parking-instruction-heading">
            <span className="section-kicker">THE MANEUVER</span>
            <h3>{scenario.title}</h3>
          </div>
          <ol className="parking-step-list">
            {scenario.steps.map((step, index) => (
              <li key={step.title}>
                <button
                  type="button"
                  className={`parking-step${index === currentStepIndex ? ' parking-step-active' : ''}`}
                  aria-current={index === currentStepIndex ? 'step' : undefined}
                  onClick={() => {
                    setPlaying(false);
                    seek(getParkingStepStart(scenarioId, index));
                  }}
                >
                  <span className="parking-step-number">{String(index + 1).padStart(2, '0')}</span>
                  <span className="parking-step-copy">
                    <strong>{step.title}</strong>
                    <span>{step.instruction}</span>
                  </span>
                </button>
              </li>
            ))}
          </ol>
          <div className="parking-guidance">
            <h4>Safety checks</h4>
            <p>{scenario.safety}</p>
          </div>
          <div className="parking-guidance">
            <h4>Common mistakes</h4>
            <ul>{scenario.mistakes.map((mistake) => <li key={mistake}>{mistake}</li>)}</ul>
          </div>
          <div className="parking-guidance parking-recognition">
            <h4>How to recognize a good finish</h4>
            <p>{scenario.recognition}</p>
          </div>
          <p className="parking-source">
            <strong>Georgia DDS source:</strong> {scenario.source}
            <span>{scenario.sourceNote}</span>
          </p>
        </aside>
      </div>
    </section>
  );
}

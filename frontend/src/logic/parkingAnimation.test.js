import { describe, expect, it } from 'vitest';
import { getParkingScenario, parkingScenarios } from '../data/parkingScenarios.js';
import {
  getParkingDuration,
  getParkingFrame,
  getParkingStepIndex,
  getParkingStepStart,
  sampleParkingPath,
} from './parkingAnimation.js';
import { VEHICLE_DYNAMICS } from './vehicleDynamics.js';
import {
  INITIAL_PARKING_POSE,
  PARALLEL_PARKING_LIMITS,
  evaluateParallelParkingAttempt,
  getCurbDistances,
  stepParallelParkingVehicle,
} from './parallelParkingPractice.js';

function angleDifference(first, second) {
  return ((first - second + Math.PI / 2) % Math.PI + Math.PI) % Math.PI - Math.PI / 2;
}

function rectangleAxes(yaw) {
  return [
    [Math.cos(yaw), -Math.sin(yaw)],
    [Math.sin(yaw), Math.cos(yaw)],
  ];
}

function projectedRadius(axis, yaw) {
  const [widthAxis, lengthAxis] = rectangleAxes(yaw);
  return (1.82 / 2) * Math.abs(axis[0] * widthAxis[0] + axis[1] * widthAxis[1])
    + (4.25 / 2) * Math.abs(axis[0] * lengthAxis[0] + axis[1] * lengthAxis[1]);
}

function vehiclesOverlap(first, second) {
  const dx = second.position[0] - first.position[0];
  const dz = second.position[1] - first.position[1];
  const axes = [...rectangleAxes(first.yaw), ...rectangleAxes(second.yaw)];
  return axes.every((axis) => (
    Math.abs(dx * axis[0] + dz * axis[1])
      < projectedRadius(axis, first.yaw) + projectedRadius(axis, second.yaw) - 0.015
  ));
}

function worldPosition(position, angle) {
  return [
    Math.cos(angle) * position[0] + Math.sin(angle) * position[1],
    -Math.sin(angle) * position[0] + Math.cos(angle) * position[1],
  ];
}

describe('parking lesson paths', () => {
  it('defines all four lessons with steps, safety checks, mistakes, and sourced finish criteria', () => {
    expect(parkingScenarios.map(({ id }) => id)).toEqual([
      'parallel',
      'perpendicular',
      'reverse',
      'angle',
    ]);

    for (const scenario of parkingScenarios) {
      expect(scenario.steps.length).toBeGreaterThanOrEqual(3);
      expect(scenario.steps.every((step) => step.title && step.instruction)).toBe(true);
      expect(scenario.safety).toBeTruthy();
      expect(scenario.mistakes.length).toBeGreaterThan(0);
      expect(scenario.recognition).toBeTruthy();
      expect(scenario.source).toContain('Georgia DDS');
    }

    expect(getParkingScenario('reverse').sourceNote).toContain('does not prescribe');
    expect(() => getParkingScenario('unlisted')).toThrow(RangeError);
  });

  it.each(['parallel', 'perpendicular', 'reverse', 'angle'])(
    'keeps the %s path continuous and ends aligned inside its marked bay',
    (scenarioId) => {
      const scenario = getParkingScenario(scenarioId);
      const motions = scenario.steps.filter((step) => step.motion).map((step) => step.motion);
      let previousEnd = motions[0].from;

      for (const motion of motions) {
        expect(motion.from).toEqual(previousEnd);
        const samples = sampleParkingPath(motion, 40);
        expect(samples).toHaveLength(41);
        expect(samples[0]).toEqual(motion.from);
        expect(samples[samples.length - 1]).toEqual(motion.to);
        expect(samples.flat().every(Number.isFinite)).toBe(true);
        previousEnd = motion.to;
      }

      const frame = getParkingFrame(scenarioId, getParkingDuration(scenarioId));
      expect(frame.position[0]).toBeCloseTo(scenario.layout.targetCenter[0], 5);
      expect(frame.position[1]).toBeCloseTo(scenario.layout.targetCenter[1], 5);
      expect(Math.abs(angleDifference(frame.yaw, scenario.layout.targetYaw))).toBeLessThan(0.02);
    },
  );

  it.each(['parallel', 'perpendicular', 'reverse', 'angle'])(
    'keeps the %s animated vehicle clear of surrounding parked vehicles',
    (scenarioId) => {
      const scenario = getParkingScenario(scenarioId);
      const duration = getParkingDuration(scenarioId);
      const bayAngle = scenario.layout.bayAngle ?? 0;
      const parked = scenario.layout.parkedCars.map((vehicle) => ({
        position: worldPosition(vehicle.position, bayAngle),
        yaw: vehicle.rotation + bayAngle,
      }));

      for (let elapsed = 0; elapsed <= duration; elapsed += 80) {
        const frame = getParkingFrame(scenarioId, elapsed);
        const moving = { position: frame.position, yaw: frame.yaw };
        const collision = parked.find((vehicle) => vehiclesOverlap(moving, vehicle));
        expect(collision, `${scenarioId} at ${elapsed}ms: ${JSON.stringify(moving)}`).toBeUndefined();
      }
    },
  );

  it.each(['parallel', 'perpendicular', 'reverse', 'angle'])(
    'moves the %s vehicle smoothly without spinning or teleporting',
    (scenarioId) => {
      const duration = getParkingDuration(scenarioId);
      let previous = getParkingFrame(scenarioId, 0);
      for (let elapsed = 20; elapsed <= duration; elapsed += 20) {
        const frame = getParkingFrame(scenarioId, elapsed);
        const turn = Math.abs(Math.atan2(
          Math.sin(frame.yaw - previous.yaw),
          Math.cos(frame.yaw - previous.yaw),
        ));
        const moved = Math.hypot(
          frame.position[0] - previous.position[0],
          frame.position[1] - previous.position[1],
        );
        expect(turn, `${scenarioId} heading jump at ${elapsed}ms`).toBeLessThan(0.05);
        expect(moved, `${scenarioId} position jump at ${elapsed}ms`).toBeLessThan(0.15);
        previous = frame;
      }
    },
  );

  it('keeps the parallel demo off the curb and within the practice car’s steering lock', () => {
    const scenario = getParkingScenario('parallel');
    const duration = getParkingDuration('parallel');
    for (let elapsed = 0; elapsed <= duration; elapsed += 40) {
      const frame = getParkingFrame('parallel', elapsed);
      const curb = getCurbDistances(
        { x: frame.position[0], z: frame.position[1], yaw: frame.yaw },
        scenario.layout.curbZ,
      );
      expect(curb.bodyDistance, `curb contact at ${elapsed}ms`).toBeGreaterThan(0);
      expect(Math.abs(frame.steeringAngle))
        .toBeLessThanOrEqual(PARALLEL_PARKING_LIMITS.maximumSteeringAngle);
    }

    const finish = getParkingFrame('parallel', duration);
    const finalCurb = getCurbDistances(
      { x: finish.position[0], z: finish.position[1], yaw: finish.yaw },
      scenario.layout.curbZ,
    );
    expect(finalCurb.wheelDistance).toBeGreaterThanOrEqual(PARALLEL_PARKING_LIMITS.practiceMinDistance);
    expect(finalCurb.wheelDistance).toBeLessThanOrEqual(PARALLEL_PARKING_LIMITS.practiceMaxDistance);
  });

  it('supports direct step selection and a stable reverse-parking starting pose', () => {
    expect(getParkingStepIndex('parallel', 0)).toBe(0);
    expect(getParkingStepIndex('parallel', getParkingStepStart('parallel', 1))).toBe(1);
    expect(getParkingStepIndex('parallel', getParkingDuration('parallel'))).toBe(6);
    expect(getParkingStepStart('parallel', 1)).toBe(1200);

    const reverse = getParkingScenario('reverse');
    const start = getParkingFrame('reverse', 0);
    expect(start.position).toEqual(reverse.layout.startPosition);
    expect(start.yaw).toBe(reverse.layout.startYaw);
    expect(start.direction).toBe('stopped');
  });

  it.each(['parallel', 'perpendicular', 'reverse', 'angle'])(
    'reports bounded steering and rolling wheel motion for %s',
    (scenarioId) => {
      const scenario = getParkingScenario(scenarioId);
      const movingStep = scenario.steps.find((step) => step.motion);
      const movingStepIndex = scenario.steps.indexOf(movingStep);
      const elapsed = getParkingStepStart(scenarioId, movingStepIndex)
        + movingStep.durationMs / 2;
      const frame = getParkingFrame(scenarioId, elapsed);

      expect(Number.isFinite(frame.steeringAngle)).toBe(true);
      expect(Math.abs(frame.steeringAngle)).toBeLessThanOrEqual(VEHICLE_DYNAMICS.maximumSteeringAngle);
      expect(Number.isFinite(frame.wheelRotation)).toBe(true);
      expect(Math.abs(frame.wheelRotation)).toBeGreaterThan(0);
    },
  );

  it('reverses wheel rotation when the vehicle backs up', () => {
    const reverse = getParkingScenario('reverse');
    const reverseMotionIndex = reverse.steps.findIndex((step) => step.motion);
    const reverseElapsed = getParkingStepStart('reverse', reverseMotionIndex)
      + reverse.steps[reverseMotionIndex].durationMs / 2;
    const forward = getParkingScenario('parallel');
    const forwardMotionIndex = forward.steps.findIndex((step) => step.motion);
    const forwardElapsed = getParkingStepStart('parallel', forwardMotionIndex)
      + forward.steps[forwardMotionIndex].durationMs / 2;

    expect(getParkingFrame('reverse', reverseElapsed).wheelRotation).toBeLessThan(0);
    expect(getParkingFrame('parallel', forwardElapsed).wheelRotation).toBeGreaterThan(0);
  });

  it('teaches seven sourced parallel-parking steps and keeps the legal, test, and practice limits distinct', () => {
    const parallel = getParkingScenario('parallel');
    expect(parallel.steps).toHaveLength(7);
    expect(parallel.steps.map(({ title }) => title)).toEqual([
      'Find a safe, legal space',
      'Signal and position',
      'Prepare to reverse',
      'Back in with the first turn',
      'Countersteer',
      'Straighten and center',
      'Secure the vehicle',
    ]);
    expect(parallel.recognition).toContain('18 inches');
    expect(parallel.sourceNote).toContain('within 12 inches');
    expect(PARALLEL_PARKING_LIMITS.roadTestDistance).toBe(0.4572);
    expect(PARALLEL_PARKING_LIMITS.legalWheelDistance).toBe(0.3048);
    expect(PARALLEL_PARKING_LIMITS.practiceMinDistance).toBe(0.1524);
  });

  it('measures wheel-to-curb clearance from the vehicle on the curb side', () => {
    const curb = getCurbDistances(
      { x: 0, z: -3.62, yaw: -Math.PI / 2 },
      -2.65,
    );
    expect(curb.wheelDistance).toBeCloseTo(0.23, 2);
    expect(curb.bodyDistance).toBeGreaterThan(0);
  });

  it('allows low-speed reverse steering and stops/counts a vehicle collision', () => {
    const reversing = stepParallelParkingVehicle(
      INITIAL_PARKING_POSE,
      { throttle: true, brake: false, steering: 1 },
      0.05,
      [],
      -2.65,
    );
    expect(reversing.gear).toBe('D');

    // Yaw grows as the nose swings left. Steering right turns the nose right
    // going forward; in reverse the rear goes right and the nose swings left.
    const forwardPose = { ...INITIAL_PARKING_POSE, speed: 1 };
    const forwardRight = stepParallelParkingVehicle(
      forwardPose,
      { throttle: true, brake: false, steering: 1 },
      0.05,
      [],
      -2.65,
    );
    expect(forwardRight.yaw).toBeLessThan(forwardPose.yaw);
    expect(forwardRight.steeringAngle).toBeLessThan(0);

    const reversePose = { ...INITIAL_PARKING_POSE, gear: 'R' };
    const reversingRight = stepParallelParkingVehicle(
      reversePose,
      { throttle: true, brake: false, steering: 1 },
      0.05,
      [],
      -2.65,
    );
    expect(reversingRight.speed).toBeLessThan(0);
    expect(reversingRight.yaw).toBeGreaterThan(reversePose.yaw);

    const collision = stepParallelParkingVehicle(
      INITIAL_PARKING_POSE,
      { throttle: true, brake: false, steering: 0 },
      0.05,
      [{ position: [INITIAL_PARKING_POSE.x, INITIAL_PARKING_POSE.z], rotation: INITIAL_PARKING_POSE.yaw }],
      -2.65,
    );
    expect(collision.speed).toBe(0);
    expect(collision.collisionCount).toBe(1);
  });

  it('reports the road-test threshold separately from the tighter Georgia curb-parking rule', () => {
    const pose = {
      ...INITIAL_PARKING_POSE,
      x: 0,
      z: -3.77,
      yaw: Math.PI / 2,
      gear: 'P',
      parkingBrake: true,
    };
    const result = evaluateParallelParkingAttempt(
      pose,
      { signal: true, mirrors: true, blindSpot: true },
      getParkingScenario('parallel').layout.parkedCars,
      -2.65,
    );
    expect(result.withinTestDistance).toBe(true);
    expect(result.withinLegalDistance).toBe(false);
    expect(result.passed).toBe(false);
  });
});

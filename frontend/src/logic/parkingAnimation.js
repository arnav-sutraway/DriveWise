import { getParkingScenario } from '../data/parkingScenarios.js';
import {
  VEHICLE_DYNAMICS,
  steeringAngleFromCurvature,
  wheelRotationFromDistance,
} from './vehicleDynamics.js';

const REAR_AXLE_OFFSET = VEHICLE_DYNAMICS.wheelbase / 2;

// A scenario whose layout sets pathReference: 'rearAxle' traces the rear axle,
// the point a real car pivots around. The body centre then sits half a
// wheelbase ahead of the path along the heading.
function pathOffset(scenario) {
  return scenario.layout.pathReference === 'rearAxle' ? REAR_AXLE_OFFSET : 0;
}

function toVehiclePose(pose, offset) {
  if (!offset) return pose;
  return {
    ...pose,
    position: [
      pose.position[0] + Math.sin(pose.yaw) * offset,
      pose.position[1] + Math.cos(pose.yaw) * offset,
    ],
  };
}

export function getParkingDuration(scenarioId) {
  const scenario = getParkingScenario(scenarioId);
  return scenario.steps.reduce((total, step) => total + step.durationMs, 0);
}

export function getParkingStepIndex(scenarioId, elapsedMs) {
  const scenario = getParkingScenario(scenarioId);
  let end = 0;
  for (let index = 0; index < scenario.steps.length; index += 1) {
    end += scenario.steps[index].durationMs;
    if (elapsedMs < end || index === scenario.steps.length - 1) return index;
  }
  return scenario.steps.length - 1;
}

export function getParkingStepStart(scenarioId, stepIndex) {
  const scenario = getParkingScenario(scenarioId);
  return scenario.steps
    .slice(0, Math.max(0, Math.min(stepIndex, scenario.steps.length)))
    .reduce((total, step) => total + step.durationMs, 0);
}

function cubicBezier(motion, progress) {
  const t = Math.max(0, Math.min(1, progress));
  const inverse = 1 - t;
  const weights = [inverse ** 3, 3 * inverse ** 2 * t, 3 * inverse * t ** 2, t ** 3];
  const points = [motion.from, motion.control1, motion.control2, motion.to];
  const position = [0, 0];
  for (let index = 0; index < points.length; index += 1) {
    position[0] += points[index][0] * weights[index];
    position[1] += points[index][1] * weights[index];
  }

  const derivative = [
    3 * inverse ** 2 * (points[1][0] - points[0][0])
      + 6 * inverse * t * (points[2][0] - points[1][0])
      + 3 * t ** 2 * (points[3][0] - points[2][0]),
    3 * inverse ** 2 * (points[1][1] - points[0][1])
      + 6 * inverse * t * (points[2][1] - points[1][1])
      + 3 * t ** 2 * (points[3][1] - points[2][1]),
  ];
  const secondDerivative = [
    6 * inverse * (points[2][0] - 2 * points[1][0] + points[0][0])
      + 6 * t * (points[3][0] - 2 * points[2][0] + points[1][0]),
    6 * inverse * (points[2][1] - 2 * points[1][1] + points[0][1])
      + 6 * t * (points[3][1] - 2 * points[2][1] + points[1][1]),
  ];

  const movementYaw = Math.atan2(derivative[0], derivative[1]);
  const yaw = motion.direction === 'reverse' ? movementYaw + Math.PI : movementYaw;
  const speedSquared = derivative[0] ** 2 + derivative[1] ** 2;
  const curvature = speedSquared > 1e-8
    ? (derivative[1] * secondDerivative[0] - derivative[0] * secondDerivative[1])
      / (speedSquared ** 1.5)
    : 0;
  return {
    position,
    yaw,
    direction: motion.direction,
    steeringAngle: steeringAngleFromCurvature(
      curvature,
      2.45,
      motion.direction,
    ),
  };
}

function motionDistance(motion, progress, sampleCount = 24) {
  const end = Math.max(0, Math.min(1, progress));
  const positionAt = (time) => cubicBezier(motion, time).position;
  let distance = 0;
  let previous = positionAt(0);

  for (let index = 1; index <= sampleCount; index += 1) {
    const time = end * (index / sampleCount);
    const current = positionAt(time);
    distance += Math.hypot(current[0] - previous[0], current[1] - previous[1]);
    previous = current;
  }
  return distance;
}

export function getParkingFrame(scenarioId, elapsedMs) {
  const scenario = getParkingScenario(scenarioId);
  const offset = pathOffset(scenario);
  let cursor = 0;
  const startYaw = scenario.layout.startYaw ?? 0;
  let pose = scenario.layout.startPosition
    ? { position: scenario.layout.startPosition, yaw: startYaw }
    : toVehiclePose({
      position: scenario.steps.find((step) => step.motion)?.motion.from,
      yaw: startYaw,
    }, offset);
  pose = { ...pose, direction: 'stopped', steeringAngle: 0 };
  let travelledDistance = 0;

  for (const step of scenario.steps) {
    const end = cursor + step.durationMs;
    if (elapsedMs < end) {
      if (!step.motion) {
        return {
          ...pose,
          wheelRotation: wheelRotationFromDistance(travelledDistance, 'forward'),
          step,
        };
      }
      const progress = (elapsedMs - cursor) / step.durationMs;
      const currentDistance = motionDistance(step.motion, progress);
      const signedCurrentDistance = step.motion.direction === 'reverse'
        ? -currentDistance
        : currentDistance;
      return {
        ...toVehiclePose(cubicBezier(step.motion, progress), offset),
        wheelRotation: wheelRotationFromDistance(
          travelledDistance + signedCurrentDistance,
        ),
        step,
      };
    }
    if (step.motion) {
      pose = toVehiclePose(cubicBezier(step.motion, 1), offset);
      const directionSign = step.motion.direction === 'reverse' ? -1 : 1;
      travelledDistance += directionSign * motionDistance(step.motion, 1);
    }
    cursor = end;
  }

  return {
    ...pose,
    wheelRotation: wheelRotationFromDistance(travelledDistance, 'forward'),
    step: scenario.steps[scenario.steps.length - 1],
  };
}

export function sampleParkingPath(motion, sampleCount = 24) {
  return Array.from({ length: sampleCount + 1 }, (_, index) => (
    cubicBezier(motion, index / sampleCount).position
  ));
}

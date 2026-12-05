export const PARALLEL_PARKING_LIMITS = Object.freeze({
  legalWheelDistance: 0.3048,
  roadTestDistance: 0.4572,
  practiceMinDistance: 0.1524,
  practiceMaxDistance: 0.3048,
  vehicleWidth: 1.82,
  vehicleLength: 4.25,
  wheelTrack: 1.48,
  wheelBase: 2.45,
  maximumSteeringAngle: 0.52,
});

export const INITIAL_PARKING_POSE = Object.freeze({
  x: -6.5,
  z: -5.8,
  yaw: Math.PI / 2,
  speed: 0,
  gear: 'D',
  parkingBrake: false,
  collisionCount: 0,
  curbContact: false,
});

const clamp = (value, minimum, maximum) => Math.max(minimum, Math.min(maximum, value));

// Angle between the car and the curb, measured against the direction of
// traffic (the way the car enters the street).
export function getAngleFromCurb(yaw) {
  const difference = yaw - INITIAL_PARKING_POSE.yaw;
  return Math.abs(Math.atan2(Math.sin(difference), Math.cos(difference)));
}

function dot(first, second) {
  return first[0] * second[0] + first[1] * second[1];
}

function rectangleAxes(yaw) {
  return [
    [Math.cos(yaw), -Math.sin(yaw)],
    [Math.sin(yaw), Math.cos(yaw)],
  ];
}

function projectedRadius(axis, yaw) {
  const [widthAxis, lengthAxis] = rectangleAxes(yaw);
  return (PARALLEL_PARKING_LIMITS.vehicleWidth / 2)
      * Math.abs(dot(axis, widthAxis))
    + (PARALLEL_PARKING_LIMITS.vehicleLength / 2)
      * Math.abs(dot(axis, lengthAxis));
}

export function getVehicleSeparation(first, second) {
  const offset = [second.position[0] - first.x, second.position[1] - first.z];
  const axes = [...rectangleAxes(first.yaw), ...rectangleAxes(second.rotation)];
  const gaps = axes.map((axis) => (
    Math.abs(dot(offset, axis))
      - projectedRadius(axis, first.yaw)
      - projectedRadius(axis, second.rotation)
  ));
  const separation = Math.max(...gaps);

  return {
    collision: separation <= 0,
    distance: Math.max(0, separation),
  };
}

export function getCurbDistances(pose, curbZ) {
  const halfTrack = PARALLEL_PARKING_LIMITS.wheelTrack / 2;
  const wheelbaseHalf = PARALLEL_PARKING_LIMITS.wheelBase / 2;
  const wheelPositions = [-1, 1].flatMap((side) => [-1, 1].map((axle) => {
    const localX = side * halfTrack;
    const localZ = axle * wheelbaseHalf;
    return pose.z - Math.sin(pose.yaw) * localX + Math.cos(pose.yaw) * localZ;
  }));
  const bodyHalfWidth = PARALLEL_PARKING_LIMITS.vehicleWidth / 2;
  const bodyHalfLength = PARALLEL_PARKING_LIMITS.vehicleLength / 2;
  const bodyZExtent = bodyHalfWidth * Math.abs(Math.sin(pose.yaw))
    + bodyHalfLength * Math.abs(Math.cos(pose.yaw));
  const bodyCurbEdge = pose.z + bodyZExtent;

  return {
    wheelDistance: curbZ - Math.max(...wheelPositions),
    bodyDistance: curbZ - bodyCurbEdge,
  };
}

export function inspectParallelParkingPose(pose, parkedCars, curbZ) {
  const clearances = parkedCars.map((vehicle) => getVehicleSeparation(pose, vehicle));
  const curb = getCurbDistances(pose, curbZ);
  return {
    collision: clearances.some(({ collision }) => collision),
    vehicleClearance: clearances.length
      ? Math.min(...clearances.map(({ distance }) => distance))
      : Number.POSITIVE_INFINITY,
    curbDistance: curb.wheelDistance,
    bodyCurbDistance: curb.bodyDistance,
    curbContact: curb.bodyDistance <= 0,
  };
}

export function stepParallelParkingVehicle(pose, input, deltaSeconds, parkedCars, curbZ) {
  const dt = clamp(deltaSeconds, 0, 0.05);
  const next = { ...pose };
  const canMove = pose.gear !== 'P' && !pose.parkingBrake;
  const forward = pose.gear === 'R' ? -1 : 1;
  let speed = pose.speed;

  if (!canMove || input.brake) {
    const braking = input.brake ? 5 : 6;
    speed = Math.sign(speed) * Math.max(0, Math.abs(speed) - braking * dt);
  } else if (input.throttle) {
    speed += forward * 2.1 * dt;
    speed = clamp(speed, pose.gear === 'R' ? -2.2 : 0, pose.gear === 'R' ? 0 : 4.2);
  } else {
    speed = Math.sign(speed) * Math.max(0, Math.abs(speed) - 0.38 * dt);
  }

  // input.steering is -1 (left) to 1 (right). Wheel angles are positive to the
  // left, matching the model's +y rotation and VehicleModel's front wheels.
  const steeringAngle = -clamp(input.steering, -1, 1)
    * PARALLEL_PARKING_LIMITS.maximumSteeringAngle;
  const { wheelBase } = PARALLEL_PARKING_LIMITS;
  const yaw = pose.yaw + (speed / wheelBase) * Math.tan(steeringAngle) * dt;
  // Bicycle model: the rear axle rolls along the heading and the body swings
  // around it. Moving the centre directly would swing the rear out wide.
  const halfWheelBase = wheelBase / 2;
  const rearX = pose.x - Math.sin(pose.yaw) * halfWheelBase + Math.sin(yaw) * speed * dt;
  const rearZ = pose.z - Math.cos(pose.yaw) * halfWheelBase + Math.cos(yaw) * speed * dt;
  const candidate = {
    ...next,
    x: rearX + Math.sin(yaw) * halfWheelBase,
    z: rearZ + Math.cos(yaw) * halfWheelBase,
    yaw,
    speed,
  };
  const inspection = inspectParallelParkingPose(candidate, parkedCars, curbZ);
  const collisionStarted = inspection.collision && !pose.collisionContact;
  const curbContactStarted = inspection.curbContact && !pose.curbContact;

  if (inspection.collision || inspection.curbContact) {
    return {
      ...pose,
      speed: 0,
      collisionCount: pose.collisionCount + (collisionStarted ? 1 : 0),
      curbContactCount: (pose.curbContactCount ?? 0) + (curbContactStarted ? 1 : 0),
      curbContact: inspection.curbContact,
      collisionContact: inspection.collision,
      steeringAngle,
    };
  }

  return {
    ...candidate,
    collisionCount: pose.collisionCount,
    curbContact: false,
    collisionContact: false,
    curbContactCount: (pose.curbContactCount ?? 0) + (curbContactStarted ? 1 : 0),
    steeringAngle,
  };
}

export function evaluateParallelParkingAttempt(pose, checks, parkedCars, curbZ) {
  const inspection = inspectParallelParkingPose(pose, parkedCars, curbZ);
  const curbDistance = Math.max(0, inspection.curbDistance);
  const offsetFromCenter = Math.abs(pose.x);
  const angleFromCurb = getAngleFromCurb(pose.yaw);
  const midpoint = offsetFromCenter <= 0.35;
  const aligned = angleFromCurb <= (7 * Math.PI) / 180;
  const collisionFree = pose.collisionCount === 0 && !inspection.collision;
  const curbUntouched = !pose.curbContact && !inspection.curbContact;
  const withinTestDistance = curbDistance <= PARALLEL_PARKING_LIMITS.roadTestDistance;
  const withinLegalDistance = curbDistance <= PARALLEL_PARKING_LIMITS.legalWheelDistance;
  const withinPracticeTarget = curbDistance >= PARALLEL_PARKING_LIMITS.practiceMinDistance
    && curbDistance <= PARALLEL_PARKING_LIMITS.practiceMaxDistance;
  const secured = pose.gear === 'P' && pose.parkingBrake;
  const safetyChecksComplete = checks.signal && checks.mirrors
    && checks.blindSpot && checks.exitSignal;
  const passed = midpoint && aligned && collisionFree && curbUntouched
    && withinTestDistance && withinLegalDistance && withinPracticeTarget
    && safetyChecksComplete && secured;

  return {
    passed,
    curbDistance,
    midpoint,
    aligned,
    collisionFree,
    curbUntouched,
    withinTestDistance,
    withinLegalDistance,
    withinPracticeTarget,
    secured,
    safetyChecksComplete,
    coaching: getParallelParkingCoaching({
      offsetFromCenter,
      angleFromCurb,
      collisionFree,
      curbUntouched,
      curbDistance,
      vehicleClearance: inspection.vehicleClearance,
      checks,
      secured,
    }),
  };
}

export function getParallelParkingCoaching({
  offsetFromCenter,
  angleFromCurb,
  collisionFree,
  curbUntouched,
  curbDistance,
  vehicleClearance,
  checks,
  secured,
}) {
  if (!checks.signal) return 'Signal before moving, then restart the attempt.';
  if (!checks.mirrors || !checks.blindSpot) {
    return 'Pause before reversing to check mirrors and the blind spot; then continue slowly.';
  }
  if (!collisionFree) return 'Stop, reset, and give both parked vehicles more clearance before correcting.';
  if (vehicleClearance < 0.35) return 'You are very close to a parked vehicle. Stop and make a small clearance correction.';
  if (!curbUntouched) return 'The body reached the curb. Move away slightly and use smaller steering corrections.';
  if (offsetFromCenter > 0.35) {
    return offsetFromCenter > 0.8
      ? 'The car is off-center. Make a small forward or reverse adjustment inside the clear space.'
      : 'Nearly centered. Use a short, straight correction rather than another large steering input.';
  }
  if (angleFromCurb > (7 * Math.PI) / 180) {
    return 'The car is angled. Roll slowly with the wheels nearly straight to align it with the curb.';
  }
  if (curbDistance > PARALLEL_PARKING_LIMITS.roadTestDistance) {
    return 'You are too far from the curb for the DDS road-test criterion. Reverse gently toward it.';
  }
  if (curbDistance > PARALLEL_PARKING_LIMITS.legalWheelDistance) {
    return 'You meet the DDS 18-inch test limit, but Georgia’s two-way-road parking rule is 12 inches or closer when practicable.';
  }
  if (curbDistance < PARALLEL_PARKING_LIMITS.practiceMinDistance) {
    return 'You are very close to the curb. Ease forward with less steering to increase wheel clearance.';
  }
  if (curbDistance > PARALLEL_PARKING_LIMITS.practiceMaxDistance) {
    return 'Move slightly closer to reach the DDS checklist’s 6–12 inch practice target.';
  }
  if (!checks.exitSignal) return 'Signal left before pulling out of the space; check traffic again.';
  if (!secured) return 'Shift to Park and set the parking brake to finish safely.';
  return 'Good alignment. The car is centered, clear, and secured.';
}

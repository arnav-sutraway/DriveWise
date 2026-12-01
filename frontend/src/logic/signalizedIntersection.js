export const INTERSECTION_APPROACHES = Object.freeze([
  { id: 'N', name: 'North', direction: [0, 1], right: [-1, 0], rotation: 0, color: '#5d9bb8' },
  { id: 'E', name: 'East', direction: [-1, 0], right: [0, -1], rotation: -Math.PI / 2, color: '#b9834a' },
  { id: 'S', name: 'South', direction: [0, -1], right: [1, 0], rotation: Math.PI, color: '#668d73' },
  { id: 'W', name: 'West', direction: [1, 0], right: [0, 1], rotation: Math.PI / 2, color: '#899196' },
]);

export const INTERSECTION_PHASES = Object.freeze([
  { id: 'ns-green', label: 'North–south green', kind: 'through', axis: 'ns', duration: 6 },
  { id: 'ns-yellow', label: 'North–south yellow', kind: 'yellow', axis: 'ns', duration: 1.5 },
  { id: 'all-red-ns-left', label: 'All-red clearance', kind: 'all-red', duration: 1 },
  { id: 'n-left-green', label: 'North protected left turn', kind: 'protected-left', approach: 'N', duration: 2.5 },
  { id: 'n-left-yellow', label: 'North left arrow yellow', kind: 'left-yellow', approach: 'N', duration: 1 },
  { id: 'all-red-s-left', label: 'All-red clearance', kind: 'all-red', duration: 1 },
  { id: 's-left-green', label: 'South protected left turn', kind: 'protected-left', approach: 'S', duration: 2.5 },
  { id: 's-left-yellow', label: 'South left arrow yellow', kind: 'left-yellow', approach: 'S', duration: 1 },
  { id: 'all-red-ew', label: 'All-red clearance', kind: 'all-red', duration: 1 },
  { id: 'ew-green', label: 'East–west green', kind: 'through', axis: 'ew', duration: 6 },
  { id: 'ew-yellow', label: 'East–west yellow', kind: 'yellow', axis: 'ew', duration: 1.5 },
  { id: 'all-red-e-left', label: 'All-red clearance', kind: 'all-red', duration: 1 },
  { id: 'e-left-green', label: 'East protected left turn', kind: 'protected-left', approach: 'E', duration: 2.5 },
  { id: 'e-left-yellow', label: 'East left arrow yellow', kind: 'left-yellow', approach: 'E', duration: 1 },
  { id: 'all-red-w-left', label: 'All-red clearance', kind: 'all-red', duration: 1 },
  { id: 'w-left-green', label: 'West protected left turn', kind: 'protected-left', approach: 'W', duration: 2.5 },
  { id: 'w-left-yellow', label: 'West left arrow yellow', kind: 'left-yellow', approach: 'W', duration: 1 },
  { id: 'all-red-ped-ew', label: 'All-red pedestrian clearance', kind: 'all-red', duration: 1 },
  { id: 'ped-ew-walk', label: 'East–west pedestrian walk', kind: 'ped-walk', axis: 'ew', duration: 5 },
  { id: 'ped-ew-clear', label: 'East–west pedestrian clearance', kind: 'ped-clear', axis: 'ew', duration: 3 },
  { id: 'all-red-ped-ns', label: 'All-red pedestrian clearance', kind: 'all-red', duration: 1 },
  { id: 'ped-ns-walk', label: 'North–south pedestrian walk', kind: 'ped-walk', axis: 'ns', duration: 5 },
  { id: 'ped-ns-clear', label: 'North–south pedestrian clearance', kind: 'ped-clear', axis: 'ns', duration: 3 },
  { id: 'all-red-cycle', label: 'All-red cycle clearance', kind: 'all-red', duration: 1 },
]);

export const INTERSECTION_CYCLE_DURATION = INTERSECTION_PHASES
  .reduce((total, phase) => total + phase.duration, 0);

const approachById = new Map(INTERSECTION_APPROACHES.map((approach) => [approach.id, approach]));
const movementCycle = ['straight', 'right', 'left'];
const STOP_DISTANCE = 4.75;
const APPROACH_DISTANCE = 17;
const EXIT_DISTANCE = 14.5;
const LANE_OFFSET = 0.875;

function phaseStartAt(index) {
  return INTERSECTION_PHASES.slice(0, index)
    .reduce((total, phase) => total + phase.duration, 0);
}

export function getIntersectionPhase(elapsedSeconds) {
  const elapsed = Number.isFinite(elapsedSeconds) ? Math.max(0, elapsedSeconds) : 0;
  const cycleCount = Math.floor(elapsed / INTERSECTION_CYCLE_DURATION);
  const cycleTime = elapsed - cycleCount * INTERSECTION_CYCLE_DURATION;
  let phaseStart = 0;

  for (let index = 0; index < INTERSECTION_PHASES.length; index += 1) {
    const phase = INTERSECTION_PHASES[index];
    const end = phaseStart + phase.duration;
    if (cycleTime < end) {
      return {
        ...phase,
        index,
        phaseStart,
        phaseElapsed: cycleTime - phaseStart,
        cycleTime,
        cycleCount,
      };
    }
    phaseStart = end;
  }

  return {
    ...INTERSECTION_PHASES[0],
    index: 0,
    phaseStart: 0,
    phaseElapsed: 0,
    cycleTime: 0,
    cycleCount: cycleCount + 1,
  };
}

export function getApproachSignal(approachId, phase) {
  const signal = { circle: 'red', leftArrow: 'red' };
  const approach = approachById.get(approachId);
  if (!approach) throw new RangeError(`Unknown intersection approach: ${approachId}`);

  if (phase.kind === 'through' && phase.axis === (approachId === 'N' || approachId === 'S' ? 'ns' : 'ew')) {
    signal.circle = 'green';
  } else if (phase.kind === 'yellow' && phase.axis === (approachId === 'N' || approachId === 'S' ? 'ns' : 'ew')) {
    signal.circle = 'yellow';
  } else if (phase.kind === 'protected-left' && phase.approach === approachId) {
    signal.leftArrow = 'green';
  } else if (phase.kind === 'left-yellow' && phase.approach === approachId) {
    signal.leftArrow = 'yellow';
  }
  return signal;
}

export function getPedestrianSignal(axis, phase) {
  if (phase.axis !== axis) return 'STOP';
  if (phase.kind === 'ped-walk') return 'WALK';
  if (phase.kind === 'ped-clear') return 'CLEAR';
  return 'STOP';
}

export function getPermittedVehicleMovements(phase) {
  if (phase.kind === 'through') {
    const approaches = phase.axis === 'ns' ? ['N', 'S'] : ['E', 'W'];
    return approaches.flatMap((approach) => [
      { approach, movement: 'straight' },
      { approach, movement: 'right' },
    ]);
  }
  if (phase.kind === 'protected-left') {
    return [{ approach: phase.approach, movement: 'left' }];
  }
  return [];
}

export function isVehicleMovementPermitted(approach, movement, phase) {
  return getPermittedVehicleMovements(phase).some((permitted) => (
    permitted.approach === approach && permitted.movement === movement
  ));
}

export function describeIntersectionPhase(phase) {
  switch (phase.kind) {
    case 'through':
      return `${phase.axis === 'ns' ? 'Northbound and southbound' : 'Eastbound and westbound'} through and right-turn traffic has green. Left turns wait for a protected arrow.`;
    case 'yellow':
      return `${phase.axis === 'ns' ? 'North–south' : 'East–west'} green is ending. Do not enter on yellow; traffic already in the intersection clears.`;
    case 'protected-left':
      return `${phase.approach} approach has the only green left arrow. Conflicting vehicle and pedestrian movements are held red.`;
    case 'left-yellow':
      return `${phase.approach} left arrow is ending. No new left turn enters; the intersection clears before the next phase.`;
    case 'ped-walk':
      return `${phase.axis === 'ew' ? 'East–west' : 'North–south'} crosswalks have WALK. All vehicle signals are red.`;
    case 'ped-clear':
      return `${phase.axis === 'ew' ? 'East–west' : 'North–south'} pedestrian signals show CLEAR. No vehicles enter until the crosswalk clears.`;
    default:
      return 'All approaches are red during the clearance interval.';
  }
}

function smoothstep(progress) {
  const value = Math.max(0, Math.min(1, progress));
  return value * value * (3 - 2 * value);
}

function addScaled(position, vector, amount) {
  return [position[0] + vector[0] * amount, position[1] + vector[1] * amount];
}

function getStopPosition(approach) {
  return [
    -approach.direction[0] * STOP_DISTANCE + approach.right[0] * LANE_OFFSET,
    -approach.direction[1] * STOP_DISTANCE + approach.right[1] * LANE_OFFSET,
  ];
}

function getSpawnPosition(approach) {
  return [
    -approach.direction[0] * APPROACH_DISTANCE + approach.right[0] * LANE_OFFSET,
    -approach.direction[1] * APPROACH_DISTANCE + approach.right[1] * LANE_OFFSET,
  ];
}

function getRoute(approach, movement) {
  const direction = approach.direction;
  let outgoing;
  if (movement === 'right') outgoing = approach.right;
  else if (movement === 'left') outgoing = [-approach.right[0], -approach.right[1]];
  else outgoing = direction;

  const outgoingRight = [-outgoing[1], outgoing[0]];
  const start = getStopPosition(approach);
  const end = [
    outgoing[0] * EXIT_DISTANCE + outgoingRight[0] * LANE_OFFSET,
    outgoing[1] * EXIT_DISTANCE + outgoingRight[1] * LANE_OFFSET,
  ];
  return [
    start,
    addScaled(start, direction, 4.2),
    addScaled(end, outgoing, -4.2),
    end,
  ];
}

function sampleRoute(route, progress) {
  const t = smoothstep(progress);
  const inverse = 1 - t;
  const points = [route[0], route[1], route[2], route[3]];
  const position = [0, 0];
  for (let index = 0; index < points.length; index += 1) {
    const weight = [inverse ** 3, 3 * inverse ** 2 * t, 3 * inverse * t ** 2, t ** 3][index];
    position[0] += points[index][0] * weight;
    position[1] += points[index][1] * weight;
  }
  const derivative = [
    3 * inverse ** 2 * (points[1][0] - points[0][0])
      + 6 * inverse * t * (points[2][0] - points[1][0])
      + 3 * t ** 2 * (points[3][0] - points[2][0]),
    3 * inverse ** 2 * (points[1][1] - points[0][1])
      + 6 * inverse * t * (points[2][1] - points[1][1])
      + 3 * t ** 2 * (points[3][1] - points[2][1]),
  ];
  return {
    position,
    yaw: Math.atan2(derivative[0], derivative[1]),
  };
}

function getMovementPhase(approachId, movement) {
  return INTERSECTION_PHASES.find((phase) => (
    isVehicleMovementPermitted(approachId, movement, phase)
  ));
}

export function getIntersectionVehiclePose(approachId, elapsedSeconds) {
  const approach = approachById.get(approachId);
  if (!approach) throw new RangeError(`Unknown intersection approach: ${approachId}`);

  const phase = getIntersectionPhase(elapsedSeconds);
  const movement = movementCycle[phase.cycleCount % movementCycle.length];
  const stop = getStopPosition(approach);
  const spawn = getSpawnPosition(approach);
  const approachDuration = 4;
  let position = stop;
  let yaw = approach.rotation;
  let steeringAngle = 0;
  let wheelRotation = 0;
  let moving = false;

  if (phase.cycleTime < approachDuration) {
    const progress = smoothstep(phase.cycleTime / approachDuration);
    position = [
      spawn[0] + (stop[0] - spawn[0]) * progress,
      spawn[1] + (stop[1] - spawn[1]) * progress,
    ];
    wheelRotation = (APPROACH_DISTANCE - STOP_DISTANCE) * progress / 0.34;
    moving = progress > 0 && progress < 1;
  } else {
    const movementPhase = getMovementPhase(approachId, movement);
    const movementPhaseIndex = INTERSECTION_PHASES.indexOf(movementPhase);
    const movementStart = Math.max(
      approachDuration,
      phaseStartAt(movementPhaseIndex) + 0.25,
    );
    const movementDuration = movement === 'straight' ? 3.8 : 3.2;
    const route = getRoute(approach, movement);
    if (phase.cycleTime >= movementStart) {
      const progress = Math.min(1, (phase.cycleTime - movementStart) / movementDuration);
      const routePose = sampleRoute(route, progress);
      position = routePose.position;
      yaw = routePose.yaw;
      steeringAngle = movement === 'left' ? -0.32 : movement === 'right' ? 0.32 : 0;
      wheelRotation = ((APPROACH_DISTANCE - STOP_DISTANCE) + progress * 16) / 0.34;
      moving = progress < 1;
    }
  }

  return {
    position,
    yaw,
    steeringAngle: movement === 'left' || movement === 'right' ? steeringAngle : 0,
    wheelRotation,
    movement,
    moving,
    visible: Math.hypot(position[0], position[1]) < 15.5,
    phase,
  };
}

export function getPedestrianState(axis, elapsedSeconds) {
  const phase = getIntersectionPhase(elapsedSeconds);
  const signal = getPedestrianSignal(axis, phase);
  const active = signal === 'WALK' || signal === 'CLEAR';
  const walkProgress = signal === 'WALK'
    ? phase.phaseElapsed / 5
    : signal === 'CLEAR'
      ? 1
      : 0;
  return {
    signal,
    active,
    progress: Math.max(0, Math.min(1, walkProgress)),
    phase,
  };
}

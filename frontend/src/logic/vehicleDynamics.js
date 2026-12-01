export const VEHICLE_DYNAMICS = Object.freeze({
  wheelbase: 2.45,
  wheelRadius: 0.34,
  maximumSteeringAngle: 0.62,
});

export function steeringAngleFromCurvature(
  curvature,
  wheelbase = VEHICLE_DYNAMICS.wheelbase,
  direction = 'forward',
) {
  const reverseSign = direction === 'reverse' ? -1 : 1;
  const angle = Math.atan(curvature * wheelbase * reverseSign);
  return Math.max(
    -VEHICLE_DYNAMICS.maximumSteeringAngle,
    Math.min(VEHICLE_DYNAMICS.maximumSteeringAngle, angle),
  );
}

export function wheelRotationFromDistance(distance, direction = 'forward') {
  const reverseSign = direction === 'reverse' ? -1 : 1;
  return (distance * reverseSign) / VEHICLE_DYNAMICS.wheelRadius;
}

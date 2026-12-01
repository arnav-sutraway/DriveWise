import { describe, expect, it } from 'vitest';
import {
  INTERSECTION_APPROACHES,
  INTERSECTION_CYCLE_DURATION,
  INTERSECTION_PHASES,
  describeIntersectionPhase,
  getApproachSignal,
  getIntersectionPhase,
  getIntersectionVehiclePose,
  getPedestrianSignal,
  getPedestrianState,
  getPermittedVehicleMovements,
  isVehicleMovementPermitted,
} from './signalizedIntersection.js';

describe('signalized intersection cycle', () => {
  it('repeats a complete cycle in deterministic order', () => {
    expect(INTERSECTION_CYCLE_DURATION).toBeGreaterThan(40);
    expect(getIntersectionPhase(0).id).toBe('ns-green');
    expect(getIntersectionPhase(INTERSECTION_CYCLE_DURATION).cycleCount).toBe(1);
    expect(getIntersectionPhase(INTERSECTION_CYCLE_DURATION + 2).id).toBe('ns-green');
    expect(getIntersectionPhase(INTERSECTION_CYCLE_DURATION + 2).phaseElapsed).toBeCloseTo(2);
  });

  it('never grants conflicting movement groups at the same time', () => {
    for (const phase of INTERSECTION_PHASES) {
      const permitted = getPermittedVehicleMovements(phase);
      const approaches = new Set(permitted.map(({ approach }) => approach));
      const hasNorthSouth = [...approaches].some((approach) => ['N', 'S'].includes(approach));
      const hasEastWest = [...approaches].some((approach) => ['E', 'W'].includes(approach));
      expect(hasNorthSouth && hasEastWest, phase.id).toBe(false);

      if (phase.kind === 'through') {
        expect(permitted.every(({ movement }) => movement === 'straight' || movement === 'right')).toBe(true);
      } else if (phase.kind === 'protected-left') {
        expect(permitted).toEqual([{ approach: phase.approach, movement: 'left' }]);
      } else {
        expect(permitted, phase.id).toEqual([]);
      }
    }
  });

  it('shows yellow transitions and all-red clearance before a conflicting phase', () => {
    const northYellow = getIntersectionPhase(6.5);
    expect(getApproachSignal('N', northYellow).circle).toBe('yellow');
    expect(getApproachSignal('E', northYellow).circle).toBe('red');
    expect(getIntersectionPhase(8).kind).toBe('all-red');
    expect(getIntersectionPhase(8.5).id).toBe('n-left-green');
    expect(getApproachSignal('N', getIntersectionPhase(8.6)).leftArrow).toBe('green');
    expect(getApproachSignal('S', getIntersectionPhase(8.6)).leftArrow).toBe('red');
    expect(getIntersectionPhase(11).kind).toBe('left-yellow');
    expect(getIntersectionPhase(12).kind).toBe('all-red');
  });

  it('holds all vehicles red during walking and pedestrian-clearance phases', () => {
    const walk = getIntersectionPhase(36.5);
    expect(getPedestrianSignal('ew', walk)).toBe('WALK');
    expect(getPedestrianSignal('ns', walk)).toBe('STOP');
    expect(getPermittedVehicleMovements(walk)).toEqual([]);
    expect(describeIntersectionPhase(walk)).toContain('All vehicle signals are red');

    const clearance = getIntersectionPhase(41.5);
    expect(getPedestrianSignal('ew', clearance)).toBe('CLEAR');
    expect(getPermittedVehicleMovements(clearance)).toEqual([]);
    expect(getIntersectionPhase(45).id).toBe('ped-ns-walk');
    expect(getPedestrianState('ew', 37).progress).toBeGreaterThan(0);
    expect(getPedestrianState('ew', 42.9).progress).toBeCloseTo(1);
  });

  it('brings red-light traffic to the stop line and moves it only in its permitted phase', () => {
    const eastWaiting = getIntersectionVehiclePose('E', 6);
    expect(eastWaiting.moving).toBe(false);
    expect(eastWaiting.position[0]).toBeCloseTo(4.75);
    expect(isVehicleMovementPermitted('E', eastWaiting.movement, getIntersectionPhase(6))).toBe(false);

    const eastGreen = getIntersectionPhase(18.5);
    expect(eastGreen.id).toBe('ew-green');
    expect(isVehicleMovementPermitted('E', 'straight', eastGreen)).toBe(true);
    expect(getIntersectionVehiclePose('E', 19).moving).toBe(true);
    expect(getIntersectionVehiclePose('N', 19).moving).toBe(false);
  });

  it('assigns deterministic straight, right, and protected-left movements to each approach', () => {
    expect(INTERSECTION_APPROACHES.map(({ id }) => id)).toEqual(['N', 'E', 'S', 'W']);
    expect(getIntersectionVehiclePose('N', 4.5).movement).toBe('straight');
    expect(getIntersectionVehiclePose('N', INTERSECTION_CYCLE_DURATION + 4.5).movement).toBe('right');
    expect(getIntersectionVehiclePose('N', 2 * INTERSECTION_CYCLE_DURATION + 9).movement).toBe('left');
    expect(getIntersectionVehiclePose('N', 2 * INTERSECTION_CYCLE_DURATION + 9).moving).toBe(true);

    const straightExit = getIntersectionVehiclePose('N', 7.8);
    const rightExit = getIntersectionVehiclePose('N', INTERSECTION_CYCLE_DURATION + 7.2);
    const leftExit = getIntersectionVehiclePose('N', 2 * INTERSECTION_CYCLE_DURATION + 11.95);
    expect(straightExit.position[0]).toBeCloseTo(-0.875);
    expect(straightExit.position[1]).toBeCloseTo(14.5);
    expect(rightExit.position[0]).toBeCloseTo(-14.5);
    expect(rightExit.position[1]).toBeCloseTo(-0.875);
    expect(leftExit.position[0]).toBeCloseTo(14.5);
    expect(leftExit.position[1]).toBeCloseTo(0.875);
  });
});

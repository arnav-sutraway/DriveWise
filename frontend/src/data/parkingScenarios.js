const parallel = {
  id: 'parallel',
  title: 'Parallel parking',
  subtitle: 'Reverse into a curbside space',
  description: 'Ease into a space between two vehicles, then finish parallel to the curb.',
  layout: {
    kind: 'parallel',
    // Paths trace the rear axle so the body swings the way a real car does.
    // The car drives toward +x, which puts the curb on its right.
    pathReference: 'rearAxle',
    targetCenter: [0, -3.66],
    targetYaw: Math.PI / 2,
    startPosition: [-6.5, -5.8],
    startYaw: Math.PI / 2,
    curbZ: -2.65,
    // About 22 ft of marked curb; the parked cars leave a ~24 ft gap.
    bayLength: 6.8,
    parkedCars: [
      { position: [5.8, -3.62], rotation: Math.PI / 2, color: '#728d98' },
      { position: [-5.8, -3.62], rotation: Math.PI / 2, color: '#b77954' },
    ],
  },
  steps: [
    {
      title: 'Find a safe, legal space',
      instruction: 'Look for enough room between parked vehicles. Check signs, markings, driveways, crosswalks, pedestrians, cyclists, and approaching traffic before committing.',
      direction: 'Stopped',
      steering: 'Wheels straight',
      durationMs: 1200,
    },
    {
      title: 'Signal and position',
      instruction: 'Signal right. Pull alongside the vehicle ahead, about 2–3 feet door-to-door, and stop approximately even with it. This gives room for the rear of your car to swing into the space.',
      direction: 'Forward',
      steering: 'Wheels straight',
      durationMs: 3400,
      motion: {
        from: [-7.725, -5.8], control1: [-3.844, -5.8], control2: [0.036, -5.8], to: [3.917, -5.8],
        direction: 'forward',
      },
    },
    {
      title: 'Prepare to reverse',
      instruction: 'Stop. Check mirrors, look over your shoulder, and scan the full path and blind spots for traffic, people, and cyclists. Shift to reverse only when clear.',
      direction: 'Stopped',
      steering: 'Wheels straight',
      durationMs: 1200,
    },
    {
      title: 'Back in with the first turn',
      instruction: 'Reverse at walking speed and steer sharply toward the curb. The rear enters the space while the front swings out; watch both ends and traffic.',
      direction: 'Reverse',
      steering: 'Turn toward the curb',
      durationMs: 2600,
      // Two tangent arcs: a 4.3 m-radius turn toward the curb, then a gentler
      // 5.8 m countersteer. Both stay inside free practice's steering lock.
      motion: {
        from: [3.917, -5.8], control1: [2.958, -5.8], control2: [2.026, -5.479], to: [1.27, -4.889],
        direction: 'reverse',
      },
    },
    {
      title: 'Countersteer',
      instruction: 'When the rear is in and your front clears the vehicle ahead, steer away from the curb. This brings the nose back toward the lane while the rear continues into the space.',
      direction: 'Reverse',
      steering: 'Turn away from the curb',
      durationMs: 3000,
      motion: {
        from: [1.27, -4.889], control1: [0.25, -4.093], control2: [-1.006, -3.66], to: [-2.3, -3.66],
        direction: 'reverse',
      },
    },
    {
      title: 'Straighten and center',
      instruction: 'Unwind the steering as the car aligns with the curb. Use a short forward or reverse correction to center it without touching either vehicle or the curb.',
      direction: 'Forward',
      steering: 'Straighten the wheels',
      durationMs: 1400,
      motion: {
        from: [-2.3, -3.66], control1: [-1.942, -3.66], control2: [-1.583, -3.66], to: [-1.225, -3.66],
        direction: 'forward',
      },
    },
    {
      title: 'Secure the vehicle',
      instruction: 'Stop, shift to Park, and set the parking brake. Check that you are centered, aligned, clear of the curb, and not blocking a driveway or crosswalk.',
      direction: 'Stopped',
      steering: 'Wheels straight',
      durationMs: 900,
    },
  ],
  safety: 'Practice in a level, clear area. Signal before the maneuver and again when exiting. Stop before shifting, check mirrors and blind spots, look over your shoulder while reversing, and keep the speed slow enough to stop immediately.',
  mistakes: [
    'Starting too close or too far from the vehicle ahead; reset to about 2–3 feet door-to-door.',
    'Turning too early or too late; use the parked vehicle’s rear bumper and your side mirror as references.',
    'Reversing too quickly or failing to check mirrors, blind spots, and the full path.',
    'Failing to countersteer, hitting the curb or another vehicle, or finishing at an angle.',
    'Stopping too far from the curb or blocking a driveway, crosswalk, or traffic lane.',
  ],
  recognition: 'Finish midway between the standards, parallel to the curb, clear of nearby vehicles, and within 18 inches for the Georgia DDS road test. The DDS lesson checklist gives a tighter 6–12 inch practice target.',
  source: 'Georgia DDS Drivers’ Manual, “Road Test for Class C or D” and “Steps to Parallel Parking”; Sessions 14–16 Checklist; O.C.G.A. § 40-6-200.',
  sourceNote: 'The road-test limit is not the parking statute: on a two-way roadway, Georgia law generally requires the right wheels to be within 12 inches of the right curb or as close as practicable. The checklist’s 6–12 inches is a training target. Requirements differ by location.',
};

const perpendicular = {
  id: 'perpendicular',
  title: 'Straight / 90° parking',
  subtitle: 'Pull forward into a standard space',
  description: 'Approach a marked 90-degree space, turn in at low speed, and center the vehicle.',
  layout: {
    kind: 'perpendicular',
    targetCenter: [0, 2.45],
    targetYaw: 0,
    parkedCars: [
      { position: [-2.85, 2.3], rotation: 0, color: '#728d98' },
      { position: [2.85, 2.3], rotation: 0, color: '#b77954' },
    ],
  },
  steps: [
    {
      title: 'Signal and set up',
      instruction: 'Signal and establish the guide’s 5–6 foot approach distance. Use a vehicle reference point to judge when to begin the turn.',
      direction: 'Forward',
      steering: 'Wheels straight',
      durationMs: 1900,
      motion: {
        from: [-1.65, -5.2], control1: [-1.4, -3.8], control2: [-0.7, -2.3], to: [-0.7, -1.2],
        direction: 'forward',
      },
    },
    {
      title: 'Turn toward the center',
      instruction: 'Check traffic and your path, then turn at a controlled speed toward the center of the space. Straighten the wheels as the car aligns.',
      direction: 'Forward',
      steering: 'Turn into the space, then straighten',
      durationMs: 2800,
      motion: {
        from: [-0.7, -1.2], control1: [-0.7, 0.3], control2: [0, 1.15], to: [0, 2.45],
        direction: 'forward',
      },
    },
    {
      title: 'Stop centered',
      instruction: 'Finish centered between the lines. The guide places the front bumper 3–6 inches from the curb or end of the space.',
      direction: 'Stopped',
      steering: 'Wheels straight',
      durationMs: 900,
    },
  ],
  safety: 'Signal before turning, check traffic and the full path of travel, watch all four corners, and steer at a controlled speed.',
  mistakes: [
    'Starting the turn before judging the space and approach reference.',
    'Turning too fast or focusing on only one corner of the vehicle.',
    'Finishing crooked, off-center, or too close to the end of the space.',
  ],
  recognition: 'The car sits centered between the parallel lines, faces straight into the bay, and has the guide’s 3–6 inch front-bumper clearance.',
  source: 'Georgia DDS 2024–2025 Parent/Teen Driving Guide, “Perpendicular Parking,” PDF pp. 21–22.',
  sourceNote: 'The guide describes a forward entry into a 90-degree space and recommends practice in a large, level lot free of obstacles.',
};

const reverse = {
  id: 'reverse',
  title: 'Reverse parking',
  subtitle: 'Back into a perpendicular space',
  description: 'Start in a clear aisle with the rear aimed toward the bay, then back slowly into the marked space.',
  layout: {
    kind: 'perpendicular',
    targetCenter: [0, 2.45],
    targetYaw: 0,
    startPosition: [2, -3.5],
    startYaw: Math.PI,
    parkedCars: [
      { position: [-2.85, 2.3], rotation: 0, color: '#728d98' },
      { position: [2.85, 2.3], rotation: 0, color: '#b77954' },
    ],
  },
  steps: [
    {
      title: 'Start in the clear aisle',
      instruction: 'Begin with the nose facing away from the bay and the rear aimed toward it. Check the aisle, traffic, and full path behind you before shifting to reverse.',
      direction: 'Stopped',
      steering: 'Wheels straight',
      durationMs: 1200,
    },
    {
      title: 'Reverse into the space',
      instruction: 'Shift to reverse only after stopping. Back slowly while steering toward the center; keep checking behind and along the full path.',
      direction: 'Reverse',
      steering: 'Steer toward the space, then unwind',
      durationMs: 3000,
      motion: {
        from: [2, -3.5], control1: [2, -1.8], control2: [0, 1.15], to: [0, 2.45],
        direction: 'reverse',
      },
    },
    {
      title: 'Stop centered',
      instruction: 'Stop when aligned within the lines. This reverse-in path is a practice variation; the Georgia DDS guide’s perpendicular-entry steps describe pulling forward into the space.',
      direction: 'Stopped',
      steering: 'Wheels straight',
      durationMs: 900,
    },
  ],
  safety: 'This is a low-speed spatial-awareness demonstration, not an official Georgia reverse-in sequence. Practice only in a clear, level lot with an instructor; check traffic and the entire path before every movement.',
  mistakes: [
    'Reversing before checking behind and along the full path.',
    'Beginning the maneuver without enough clear aisle around the vehicle.',
    'Assuming the forward-entry reference points in the DDS guide are interchangeable with a reverse-in setup.',
  ],
  recognition: 'The vehicle is fully inside the bay, centered between both lines, aligned with the space, and stopped with the path clear.',
  source: 'Georgia DDS 2024–2025 Parent/Teen Driving Guide, “Perpendicular Parking,” PDF pp. 21–22 (forward-entry guidance).',
  sourceNote: 'The guide does not prescribe this reverse-in setup; the animation is labeled as a practice variation rather than an official DDS procedure.',
};

const angle = {
  id: 'angle',
  title: 'Angle parking',
  subtitle: 'Pull forward into a diagonal space',
  description: 'Signal, approach the diagonal bay, and turn toward its center at a slow controlled speed.',
  layout: {
    kind: 'angle',
    targetCenter: [-1.13, 2.17],
    targetYaw: -0.48,
    bayAngle: -0.48,
    parkedCars: [
      { position: [-2.85, 2.3], rotation: 0, color: '#728d98' },
      { position: [2.85, 2.3], rotation: 0, color: '#b77954' },
    ],
  },
  steps: [
    {
      title: 'Signal and approach',
      instruction: 'Signal and approach about 3–4 feet from the space. Move slowly until the steering wheel reaches the first pavement line.',
      direction: 'Forward',
      steering: 'Wheels straight',
      durationMs: 1800,
      motion: {
        from: [0, -5.2], control1: [0, -3.9], control2: [0, -2.4], to: [0, -1.2],
        direction: 'forward',
      },
    },
    {
      title: 'Turn toward the target',
      instruction: 'Locate the center of the space, check traffic and the path, then steer toward that target at a slow controlled speed.',
      direction: 'Forward',
      steering: 'Turn into the diagonal space',
      durationMs: 2700,
      motion: {
        from: [0, -1.2], control1: [0, -0.1],                 control2: [-0.761, 1.461], to: [-1.13, 2.17],
        direction: 'forward',
      },
    },
    {
      title: 'Straighten and finish',
      instruction: 'Steer toward the center to straighten the wheels. Stop with the front bumper 3–6 inches from the curb or end of the bay.',
      direction: 'Stopped',
      steering: 'Wheels straight',
      durationMs: 900,
    },
  ],
  safety: 'Signal, check traffic and the full path before turning, scan all four corners, and keep the vehicle at a slow controlled speed.',
  mistakes: [
    'Approaching too close to the space or turning before checking the path.',
    'Aiming at a line instead of the center target.',
    'Failing to straighten the wheels or stopping too close to the end.',
  ],
  recognition: 'The car follows the diagonal lines, sits centered within them, and stops with the guide’s 3–6 inch front-bumper clearance.',
  source: 'Georgia DDS 2024–2025 Parent/Teen Driving Guide, “Angle Parking,” PDF pp. 21–22.',
  sourceNote: 'The guide’s sequence uses a reference point, a center target, slow controlled steering, and a 3–6 inch front-bumper clearance.',
};

export const parkingScenarios = [parallel, perpendicular, reverse, angle];

export function getParkingScenario(scenarioId) {
  const scenario = parkingScenarios.find(({ id }) => id === scenarioId);
  if (!scenario) throw new RangeError(`Unknown parking scenario: ${scenarioId}`);
  return scenario;
}

/** What the persona studies, in syllabus order. */
export interface TopicPlan {
  name: string;
  /** How many of the four checkpoints are done, in their usual order. 0: never studied. */
  done: 0 | 1 | 2 | 3 | 4;
  note?: string;
  /** Notes for single sessions on this topic. */
  sessionNotes: readonly string[];
}

export interface SubjectPlan {
  name: 'Physics' | 'Chemistry' | 'Mathematics';
  topics: readonly TopicPlan[];
}

export const SYLLABUS: readonly SubjectPlan[] = [
  {
    name: 'Physics',
    topics: [
      {
        name: 'Kinematics',
        done: 4,
        sessionNotes: ['Relative motion: river and boat problems are fine now.'],
      },
      {
        name: 'Laws of Motion',
        done: 4,
        sessionNotes: ['Drew every free body diagram first. Far fewer mistakes.'],
      },
      {
        name: 'Work, Energy and Power',
        done: 3,
        note: 'Vertical circle: speed at the lowest point must be at least √(5gr).',
        sessionNotes: ['Redo the two spring questions I got wrong.'],
      },
      {
        name: 'Rotational Motion',
        done: 2,
        note: 'Rolling without slipping: friction does no work. Learn the moments of inertia by heart.',
        sessionNotes: [
          'Angular momentum about a moving point is still confusing.',
          '14 of 20 right. Slow on the rolling problems.',
        ],
      },
      {
        name: 'Electrostatics',
        done: 2,
        sessionNotes: ['Gauss law done, capacitors with dielectrics next.'],
      },
      {
        name: 'Current Electricity',
        done: 1,
        note: 'Check the sign convention before using Kirchhoff’s loop rule.',
        sessionNotes: ['Finished the theory. Start with past questions tomorrow.'],
      },
      { name: 'Ray Optics', done: 0, sessionNotes: [] },
    ],
  },
  {
    name: 'Chemistry',
    topics: [
      {
        name: 'Mole Concept',
        done: 4,
        sessionNotes: ['Limiting reagent questions in under two minutes each.'],
      },
      {
        name: 'Atomic Structure',
        done: 4,
        sessionNotes: ['Quantum numbers revised with flashcards.'],
      },
      {
        name: 'Chemical Bonding',
        done: 3,
        note: 'Molecular orbital order changes after N₂. O₂ is paramagnetic.',
        sessionNotes: ['Hybridisation chart copied to the wall.'],
      },
      {
        name: 'Thermodynamics',
        done: 3,
        sessionNotes: ['Work done by the gas: watch the minus sign.'],
      },
      {
        name: 'Equilibrium',
        done: 2,
        note: 'Buffer questions: write the reaction first, then use Henderson’s equation.',
        sessionNotes: ['Buffers are clear now, solubility product is not.'],
      },
      {
        name: 'Electrochemistry',
        done: 1,
        sessionNotes: ['Nernst equation: practise five more numericals.'],
      },
      { name: 'Coordination Compounds', done: 0, sessionNotes: [] },
    ],
  },
  {
    name: 'Mathematics',
    topics: [
      {
        name: 'Quadratic Equations',
        done: 4,
        sessionNotes: ['Location of roots finally makes sense with graphs.'],
      },
      {
        name: 'Sequences and Series',
        done: 4,
        sessionNotes: ['Telescoping sums: look for the difference first.'],
      },
      {
        name: 'Trigonometric Functions',
        done: 3,
        sessionNotes: ['General solutions: check every answer in the range.'],
      },
      {
        name: 'Limits and Continuity',
        done: 2,
        note: 'Try the standard limits first, L’Hôpital only when they do not fit.',
        sessionNotes: ['18 of 25 right, mostly careless mistakes.'],
      },
      {
        name: 'Applications of Derivatives',
        done: 1,
        sessionNotes: ['Maxima and minima word problems take too long.'],
      },
      { name: 'Definite Integrals', done: 0, sessionNotes: [] },
      { name: 'Vectors and 3D Geometry', done: 0, sessionNotes: [] },
    ],
  },
];

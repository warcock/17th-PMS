// ─── Practice test seed · Field Operations Reference ─────────────────────────
// Mirrors supabase_v6_field_reference_test.sql. In demo mode PracticeTests
// seeds these rows into localStorage on first load; in production the SQL
// migration inserts them. Keep the two in sync.

export const FIELD_TEST_ID = '44444444-4444-4444-8444-444444444444'

export interface SeedQuestion {
  position: number
  question: string
  options: string[]
  correct_index: number
  explanation: string
}

export const FIELD_TEST = {
  id: FIELD_TEST_ID,
  title: 'Field Operations Reference',
  category: 'Field Operations',
  description: 'Case law, penal codes, 10-codes, Miranda, speed limits, and the five levels of use of force.',
}

export const FIELD_QUESTIONS: SeedQuestion[] = [
  {
    position: 1,
    question: 'Under Tennessee v. Garner (1985), deadly force against a fleeing suspect is justified only when the officer has…',
    options: [
      'Reason to believe the suspect committed a felony',
      'Probable cause to believe the suspect poses a significant threat of death or serious bodily injury',
      'Reasonable suspicion the suspect is armed',
      'Supervisory authorization to fire',
    ],
    correct_index: 1,
    explanation: 'Garner: deadly force requires probable cause of a significant threat of death or serious bodily injury — a bare felony is not enough.',
  },
  {
    position: 2,
    question: 'Terry v. Ohio (1968) established which standard?',
    options: [
      'Probable cause for a warrantless arrest',
      'The automobile exception for vehicle searches',
      'Brief detention and a pat-down on reasonable suspicion that the person is armed and dangerous',
      'The exclusionary rule for illegally obtained evidence',
    ],
    correct_index: 2,
    explanation: 'Terry: reasonable suspicion + reason to believe the person is armed and dangerous justifies a stop and frisk.',
  },
  {
    position: 3,
    question: 'Pennsylvania v. Mimms (1977) held that during a lawful traffic stop an officer may…',
    options: [
      'Search the passenger compartment without cause',
      'Order the driver out of the vehicle as a matter of course',
      'Impose a fine on the spot',
      'Seize the vehicle without a warrant',
    ],
    correct_index: 1,
    explanation: 'Mimms: ordering the driver out during a lawful stop is a minimal additional intrusion and is permitted.',
  },
  {
    position: 4,
    question: 'Carroll v. United States (1925) created which doctrine?',
    options: [
      'The good-faith exception',
      'The automobile exception — warrantless vehicle search on probable cause',
      'Qualified immunity',
      'The plain view doctrine',
    ],
    correct_index: 1,
    explanation: 'Carroll: a vehicle\'s inherent mobility is an exigent circumstance, so probable cause allows a warrantless search.',
  },
  {
    position: 5,
    question: 'Maryland v. Wilson (1997) allows officers during a lawful traffic stop to…',
    options: [
      'Arrest every passenger automatically',
      'Order passengers out and frisk them for weapons on reasonable suspicion they are armed and dangerous',
      'Search the trunk without cause',
      'Impose penalties without a citation',
    ],
    correct_index: 1,
    explanation: 'Wilson extends Terry to passengers: they may be ordered out and frisked on reasonable suspicion of being armed and dangerous.',
  },
  {
    position: 6,
    question: 'Wyoming v. Houghton (2001) held that a vehicle search may extend to…',
    options: [
      'The driver\'s home',
      'Passengers\' belongings inside the vehicle',
      'Nearby parked cars',
      'The passenger\'s digital devices only',
    ],
    correct_index: 1,
    explanation: 'Houghton: the automobile exception covers passengers\' containers and belongings inside the vehicle.',
  },
  {
    position: 7,
    question: 'Miranda v. Arizona (1966) requires warnings before custodial interrogation. Which is NOT a required warning?',
    options: [
      'You have the right to remain silent',
      'Anything you say can be used against you',
      'You have the right to an attorney, appointed if you cannot afford one',
      'You have the right to a phone call',
    ],
    correct_index: 3,
    explanation: 'The Miranda warnings cover silence, use of statements, counsel, and appointed counsel — a phone call is not part of them.',
  },
  {
    position: 8,
    question: 'Arrange the suspicion standards from lowest to highest:',
    options: [
      'Probable cause → reasonable suspicion → beyond a reasonable doubt',
      'Reasonable suspicion → probable cause → beyond a reasonable doubt',
      'Beyond a reasonable doubt → probable cause → reasonable suspicion',
      'Reasonable suspicion → beyond a reasonable doubt → probable cause',
    ],
    correct_index: 1,
    explanation: 'RS justifies a stop/frisk, PC justifies arrest and searches, BRD is the trial conviction standard.',
  },
  {
    position: 9,
    question: 'What are the department speed limits?',
    options: [
      '65 city / 100 freeway',
      '80 city / 120 freeway',
      '55 city / 85 freeway',
      '70 city / 110 freeway',
    ],
    correct_index: 1,
    explanation: 'Department standard: 80 MPH in the city, 120 MPH on the freeway.',
  },
  {
    position: 10,
    question: 'What does 10-99 mean?',
    options: [
      'Officer in distress — highest priority call',
      'End of watch',
      'Suspect in custody',
      'Request backup',
    ],
    correct_index: 0,
    explanation: '10-99 is officer-in-distress and is treated as the highest priority call.',
  },
  {
    position: 11,
    question: 'What does 10-23 mean?',
    options: [
      'Leaving the scene',
      'Arrived on scene',
      'Update location',
      'Disregard last transmission',
    ],
    correct_index: 1,
    explanation: '10-23 = arrived on scene; 10-22 = disregard; 10-21 = update location.',
  },
  {
    position: 12,
    question: 'Which is the correct order of the five levels of use of force?',
    options: [
      'Verbal commands → officer presence → empty hand control → less-than-lethal → lethal',
      'Officer presence → verbal commands → empty hand control → less-than-lethal → lethal',
      'Empty hand control → verbal commands → officer presence → lethal → less-than-lethal',
      'Officer presence → empty hand control → verbal commands → lethal → less-than-lethal',
    ],
    correct_index: 1,
    explanation: 'Escalation runs presence → verbal → empty hand → less-than-lethal → lethal, and de-escalation runs in reverse.',
  },
  {
    position: 13,
    question: 'Empty hand control is which level of use of force?',
    options: ['Level 1', 'Level 2', 'Level 3', 'Level 4'],
    correct_index: 2,
    explanation: 'Level 3 — physical restraint and compliance techniques without weapons or tools.',
  },
  {
    position: 14,
    question: 'What does PIT stand for?',
    options: [
      'Primary Intervention Technique',
      'Precision Immobilization Technique',
      'Pursuit Interception Tactic',
      'Perimeter Isolation Team',
    ],
    correct_index: 1,
    explanation: 'PIT = Precision Immobilization Technique — the controlled turn that spins out a fleeing vehicle.',
  },
  {
    position: 15,
    question: '"Beyond a reasonable doubt" is the standard required for…',
    options: [
      'A traffic citation',
      'An arrest',
      'A conviction at trial',
      'A vehicle search',
    ],
    correct_index: 2,
    explanation: 'BRD is the highest standard — proof sufficient to exclude every reasonable doubt, required for conviction.',
  },
]

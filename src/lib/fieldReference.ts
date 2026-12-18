// ─── Field resource guide · case law, codes & use-of-force reference ─────────
// Static reference content for the Practice Tests "Resource Guide" tab.
// Mirrored questions live in practiceSeed.ts / supabase_v6_field_reference_test.sql.

export interface CaseLawEntry {
  name: string
  year: string
  topic: string
  holding: string
}

export const CASE_LAW: CaseLawEntry[] = [
  {
    name: 'Tennessee v. Garner',
    year: '1985',
    topic: 'Use of deadly force',
    holding: 'Deadly force may not be used against a fleeing suspect unless the officer has probable cause to believe the suspect poses a significant threat of death or serious bodily injury to the officer or others.',
  },
  {
    name: 'Miranda v. Arizona',
    year: '1966',
    topic: 'Custodial interrogation',
    holding: 'Statements obtained during custodial interrogation are inadmissible unless the suspect is first warned of the right to remain silent, that statements may be used against them, the right to an attorney, and that an attorney will be appointed if they cannot afford one.',
  },
  {
    name: 'Pennsylvania v. Mimms',
    year: '1977',
    topic: 'Traffic stops',
    holding: 'During a lawful traffic stop, an officer may order the driver out of the vehicle as a matter of course.',
  },
  {
    name: 'Carroll v. United States',
    year: '1925',
    topic: 'Vehicle searches',
    holding: 'The automobile exception: a vehicle may be searched without a warrant when officers have probable cause to believe it contains evidence or contraband, because a vehicle\'s mobility creates an exigent circumstance.',
  },
  {
    name: 'Maryland v. Wilson',
    year: '1997',
    topic: 'Traffic stop passengers',
    holding: 'During a lawful traffic stop, officers may order passengers out of the vehicle and frisk them for weapons when they have reasonable suspicion the passenger is armed and dangerous.',
  },
  {
    name: 'Terry v. Ohio',
    year: '1968',
    topic: 'Stop & frisk',
    holding: 'Officers may briefly detain a person and pat them down for weapons on reasonable suspicion of criminal activity where they reasonably believe the person is armed and dangerous.',
  },
  {
    name: 'Wyoming v. Houghton',
    year: '2001',
    topic: 'Vehicle searches',
    holding: 'The automobile exception extends to passengers\' belongings inside the vehicle — a passenger\'s purse, bag, or container may be searched when there is probable cause.',
  },
]

export interface CodeEntry {
  code: string
  term: string
  meaning: string
}

/** The suspicion continuum — lowest to highest legal standard. */
export const SUSPICION_CODES: CodeEntry[] = [
  {
    code: 'RS',
    term: 'Reasonable Suspicion',
    meaning: 'Specific, articulable facts that would lead a reasonable officer to suspect criminal activity. Justifies a Terry stop and frisk — it does not justify an arrest or a full search.',
  },
  {
    code: 'PC',
    term: 'Probable Cause',
    meaning: 'Facts and circumstances sufficient to warrant a reasonable person\'s belief that a crime has been committed and that the person or property is connected to it. Required for arrests, warrants, and vehicle searches.',
  },
  {
    code: 'BRD',
    term: 'Beyond a Reasonable Doubt',
    meaning: 'The highest standard — proof at trial sufficient to exclude every reasonable doubt. Required for a conviction; far above probable cause.',
  },
]

export const SPEED_LIMITS: CodeEntry[] = [
  { code: 'CITY', term: 'City streets', meaning: 'Maximum speed limit: 80 MPH.' },
  { code: 'Fwy', term: 'Freeway', meaning: 'Maximum speed limit: 120 MPH.' },
]

export const TEN_CODES: CodeEntry[] = [
  { code: '10-2', term: 'Radio check', meaning: 'Checking that a unit is receiving transmissions.' },
  { code: '10-3', term: 'Stop transmitting', meaning: 'Cease radio traffic on the current channel.' },
  { code: '10-4', term: 'Affirmative', meaning: 'Message received and understood.' },
  { code: '10-5', term: 'Meal break', meaning: 'Unit is on a meal break.' },
  { code: '10-6', term: 'Busy', meaning: 'Unit is occupied and cannot respond.' },
  { code: '10-7', term: 'Out of service', meaning: 'Unit is out of service.' },
  { code: '10-8', term: 'In service', meaning: 'Unit is back in service and available.' },
  { code: '10-9', term: 'Repeat', meaning: 'Repeat your last transmission.' },
  { code: '10-11', term: 'Traffic stop', meaning: 'Officer has initiated a traffic stop.' },
  { code: '10-12', term: 'Ride along', meaning: 'A ride-along is in the vehicle.' },
  { code: '10-13', term: 'Shots fired', meaning: 'Shots have been fired — officer needs assistance.' },
  { code: '10-20', term: 'Location', meaning: 'What is your location?' },
  { code: '10-21', term: 'Update location', meaning: 'Provide an updated location.' },
  { code: '10-22', term: 'Disregard', meaning: 'Disregard the last transmission or call.' },
  { code: '10-23', term: 'Arrived on scene', meaning: 'Unit has arrived at the scene.' },
  { code: '10-32', term: 'Request backup', meaning: 'Request backup — code 1-2-3.' },
  { code: '10-41', term: 'Start duty', meaning: 'Beginning tour of duty.' },
  { code: '10-42', term: 'End duty', meaning: 'Ending tour of duty.' },
  { code: '10-50', term: 'Vehicle accident', meaning: 'Reporting a vehicle accident.' },
  { code: '10-70', term: 'Foot chase', meaning: 'Officer is in a foot pursuit.' },
  { code: '10-80', term: 'Vehicle chase', meaning: 'Officer is in a vehicle pursuit.' },
  { code: '10-81', term: 'Advise PIT', meaning: 'Advise a Precision Immobilization Technique is available/authorized.' },
  { code: '10-95', term: 'Suspect in custody', meaning: 'Suspect is in custody.' },
  { code: '10-97', term: 'In route', meaning: 'Unit is en route to the call.' },
  { code: '10-99', term: 'Officer in distress', meaning: 'Officer needs immediate assistance — highest priority call.' },
]

export const MIRANDA_RIGHTS: string[] = [
  'You have the right to remain silent.',
  'Anything you say can and will be used against you in a court of law.',
  'You have the right to an attorney.',
  'If you cannot afford an attorney, one will be appointed for you.',
  'You may have an attorney present during questioning.',
]

export interface UseOfForceLevel {
  level: number
  name: string
  meaning: string
}

/** Department use-of-force continuum · least to most severe. */
export const USE_OF_FORCE_LEVELS: UseOfForceLevel[] = [
  { level: 1, name: 'Officer Presence', meaning: 'Professional appearance, identification, and command presence. The first and least intrusive level.' },
  { level: 2, name: 'Verbal Commands', meaning: 'Clear, calm verbal directives. Most contacts are resolved here.' },
  { level: 3, name: 'Empty Hand Control', meaning: 'Physical restraint and compliance techniques — holds, joint manipulation, takedowns — without weapons or tools.' },
  { level: 4, name: 'Less-Than-Lethal', meaning: 'Tools and devices intended to subdue without lethal force — baton, OC spray, TASER.' },
  { level: 5, name: 'Lethal Force', meaning: 'Force likely to cause death or great bodily harm — firearm use. Only when an officer reasonably believes the target poses an immediate threat of death or serious bodily injury (Tennessee v. Garner). Warning shots are prohibited.' },
]

export const FIELD_ACRONYMS: CodeEntry[] = [
  { code: 'VCB', term: 'Visual Contact Broken', meaning: 'The suspect is no longer visible — broadcast immediately.' },
  { code: 'UTL', term: 'Unable To Locate', meaning: 'The subject or vehicle cannot be found.' },
  { code: 'TVI', term: 'Tactical Vehicle Intervention', meaning: 'Coordinated vehicle contact to stop a fleeing suspect\'s vehicle.' },
  { code: 'PIT', term: 'Precision Immobilization Technique', meaning: 'A controlled turning maneuver that causes a fleeing vehicle to spin out and stop.' },
]

/** Code 0 response status — lights/siren state and scene status. */
export const CODE_ZERO: CodeEntry[] = [
  { code: '0-0', term: 'Disconnected', meaning: 'Unit is not responding to calls.' },
  { code: '0-1', term: 'No lights, no siren', meaning: 'Responding quietly — no emergency equipment.' },
  { code: '0-2', term: 'Lights only', meaning: 'Responding with lights, no siren.' },
  { code: '0-3', term: 'Lights and sirens', meaning: 'Full emergency response.' },
  { code: '0-4', term: 'Scene under control', meaning: 'Situation is stabilized.' },
  { code: '0-5', term: 'Felony stop', meaning: 'A felony stop is in progress.' },
  { code: '0-6', term: 'Search area', meaning: 'Unit is searching the area.' },
]

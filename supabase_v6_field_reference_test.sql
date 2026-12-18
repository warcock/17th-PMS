-- ═══════════════════════════════════════════════════════════════════════════
-- SASP Personnel Management System — Field Operations Reference test
-- Adds the officers' field-reference exam: case law, penal codes, 10-codes,
-- Miranda, speed limits, use-of-force levels. Mirrors src/lib/practiceSeed.ts
-- (which seeds the same rows in demo mode). Safe to re-run.
-- Apply AFTER supabase_v2_practice_tests.sql.
-- ═══════════════════════════════════════════════════════════════════════════

insert into public.practice_tests (id, title, category, description) values
  ('44444444-4444-4444-8444-444444444444', 'Field Operations Reference', 'Field Operations',
   'Case law, penal codes, 10-codes, Miranda, speed limits, and the five levels of use of force.')
on conflict (id) do update set
  title = excluded.title,
  category = excluded.category,
  description = excluded.description;

insert into public.practice_questions
  (test_id, position, question, options, correct_index, explanation)
values
  ('44444444-4444-4444-8444-444444444444', 1,
   'Under Tennessee v. Garner (1985), deadly force against a fleeing suspect is justified only when the officer has…',
   '["Reason to believe the suspect committed a felony","Probable cause to believe the suspect poses a significant threat of death or serious bodily injury","Reasonable suspicion the suspect is armed","Supervisory authorization to fire"]'::jsonb,
   1, 'Garner: deadly force requires probable cause of a significant threat of death or serious bodily injury — a bare felony is not enough.'),
  ('44444444-4444-4444-8444-444444444444', 2,
   'Terry v. Ohio (1968) established which standard?',
   '["Probable cause for a warrantless arrest","The automobile exception for vehicle searches","Brief detention and a pat-down on reasonable suspicion that the person is armed and dangerous","The exclusionary rule for illegally obtained evidence"]'::jsonb,
   2, 'Terry: reasonable suspicion + reason to believe the person is armed and dangerous justifies a stop and frisk.'),
  ('44444444-4444-4444-8444-444444444444', 3,
   'Pennsylvania v. Mimms (1977) held that during a lawful traffic stop an officer may…',
   '["Search the passenger compartment without cause","Order the driver out of the vehicle as a matter of course","Impose a fine on the spot","Seize the vehicle without a warrant"]'::jsonb,
   1, 'Mimms: ordering the driver out during a lawful stop is a minimal additional intrusion and is permitted.'),
  ('44444444-4444-4444-8444-444444444444', 4,
   'Carroll v. United States (1925) created which doctrine?',
   '["The good-faith exception","The automobile exception — warrantless vehicle search on probable cause","Qualified immunity","The plain view doctrine"]'::jsonb,
   1, 'Carroll: a vehicle''s inherent mobility is an exigent circumstance, so probable cause allows a warrantless search.'),
  ('44444444-4444-4444-8444-444444444444', 5,
   'Maryland v. Wilson (1997) allows officers during a lawful traffic stop to…',
   '["Arrest every passenger automatically","Order passengers out and frisk them for weapons on reasonable suspicion they are armed and dangerous","Search the trunk without cause","Impose penalties without a citation"]'::jsonb,
   1, 'Wilson extends Terry to passengers: they may be ordered out and frisked on reasonable suspicion of being armed and dangerous.'),
  ('44444444-4444-4444-8444-444444444444', 6,
   'Wyoming v. Houghton (2001) held that a vehicle search may extend to…',
   '["The driver''s home","Passengers'' belongings inside the vehicle","Nearby parked cars","The passenger''s digital devices only"]'::jsonb,
   1, 'Houghton: the automobile exception covers passengers'' containers and belongings inside the vehicle.'),
  ('44444444-4444-4444-8444-444444444444', 7,
   'Miranda v. Arizona (1966) requires warnings before custodial interrogation. Which is NOT a required warning?',
   '["You have the right to remain silent","Anything you say can be used against you","You have the right to an attorney, appointed if you cannot afford one","You have the right to a phone call"]'::jsonb,
   3, 'The Miranda warnings cover silence, use of statements, counsel, and appointed counsel — a phone call is not part of them.'),
  ('44444444-4444-4444-8444-444444444444', 8,
   'Arrange the suspicion standards from lowest to highest:',
   '["Probable cause → reasonable suspicion → beyond a reasonable doubt","Reasonable suspicion → probable cause → beyond a reasonable doubt","Beyond a reasonable doubt → probable cause → reasonable suspicion","Reasonable suspicion → beyond a reasonable doubt → probable cause"]'::jsonb,
   1, 'RS justifies a stop/frisk, PC justifies arrest and searches, BRD is the trial conviction standard.'),
  ('44444444-4444-4444-8444-444444444444', 9,
   'What are the department speed limits?',
   '["65 city / 100 freeway","80 city / 120 freeway","55 city / 85 freeway","70 city / 110 freeway"]'::jsonb,
   1, 'Department standard: 80 MPH in the city, 120 MPH on the freeway.'),
  ('44444444-4444-4444-8444-444444444444', 10,
   'What does 10-99 mean?',
   '["Officer in distress — highest priority call","End of watch","Suspect in custody","Request backup"]'::jsonb,
   0, '10-99 is officer-in-distress and is treated as the highest priority call.'),
  ('44444444-4444-4444-8444-444444444444', 11,
   'What does 10-23 mean?',
   '["Leaving the scene","Arrived on scene","Update location","Disregard last transmission"]'::jsonb,
   1, '10-23 = arrived on scene; 10-22 = disregard; 10-21 = update location.'),
  ('44444444-4444-4444-8444-444444444444', 12,
   'Which is the correct order of the five levels of use of force?',
   '["Verbal commands → officer presence → empty hand control → less-than-lethal → lethal","Officer presence → verbal commands → empty hand control → less-than-lethal → lethal","Empty hand control → verbal commands → officer presence → lethal → less-than-lethal","Officer presence → empty hand control → verbal commands → lethal → less-than-lethal"]'::jsonb,
   1, 'Escalation runs presence → verbal → empty hand → less-than-lethal → lethal, and de-escalation runs in reverse.'),
  ('44444444-4444-4444-8444-444444444444', 13,
   'Empty hand control is which level of use of force?',
   '["Level 1","Level 2","Level 3","Level 4"]'::jsonb,
   2, 'Level 3 — physical restraint and compliance techniques without weapons or tools.'),
  ('44444444-4444-4444-8444-444444444444', 14,
   'What does PIT stand for?',
   '["Primary Intervention Technique","Precision Immobilization Technique","Pursuit Interception Tactic","Perimeter Isolation Team"]'::jsonb,
   1, 'PIT = Precision Immobilization Technique — the controlled turn that spins out a fleeing vehicle.'),
  ('44444444-4444-4444-8444-444444444444', 15,
   '"Beyond a reasonable doubt" is the standard required for…',
   '["A traffic citation","An arrest","A conviction at trial","A vehicle search"]'::jsonb,
   2, 'BRD is the highest standard — proof sufficient to exclude every reasonable doubt, required for conviction.')
on conflict (test_id, position) do update set
  question = excluded.question,
  options = excluded.options,
  correct_index = excluded.correct_index,
  explanation = excluded.explanation;

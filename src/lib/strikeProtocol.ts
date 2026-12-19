// Strike Protocol classification table · transcribed from the department's
// "17th Street LEO Roster - Strike Protocol" sheet. Codes and strike values
// are fixed by protocol — supervisors and high command may issue strikes,
// termination requires High Command approval.

export interface StrikeClassification {
  code: string
  name: string
  violation: string
  description: string
  strikes: string
}

export const STRIKE_CLASSIFICATIONS: StrikeClassification[] = [
  { code: 'A',  name: 'SOP Violation',                    violation: 'Violating Department Standard Operation Procedure(s)',                                              description: '',                                                                                                   strikes: '1 STRIKE' },
  { code: 'B',  name: 'Roster Violations',                violation: 'Incorrect usage of uniform or vehicle, or improper representation of roster rank.',                     description: '',                                                                                                   strikes: '1 STRIKE' },
  { code: 'C',  name: 'Disobeying Higher Ranks',          violation: 'Failure to follow orders from a superior officer',                                                  description: '',                                                                                                   strikes: '1 STRIKE' },
  { code: 'D',  name: 'Violation of Civil Rights',        violation: "Failure to comply with a given civil right, such as violating a civilian's 5th amendment right.",       description: '',                                                                                                   strikes: '1 STRIKE' },
  { code: 'E',  name: 'Endangerment of Life',             violation: 'Any actions that may endanger lives unnecessarily',                                                     description: '',                                                                                                   strikes: '1 STRIKE' },
  { code: 'F',  name: 'Excessive Force',                  violation: 'Exceeding the minimum required force to diffuse a situation',                                        description: '',                                                                                                   strikes: '2 STRIKES' },
  { code: 'G',  name: 'Reckless Driving',                 violation: 'Driving recklessly, unrealistically, or driving with disregard of human life and safety',              description: '',                                                                                                   strikes: '1 STRIKE' },
  { code: 'H',  name: 'Unprofessional Driving',           violation: 'Driving unprofessionally in any way (speeding, unsafe turns / lane changes, using police lights for no lawful reason)', description: '',                        strikes: '1 STRIKE' },
  { code: 'I',  name: 'Failure to Clear Scene',           violation: 'Failing to successfully clear a scene after it is declared code-4 (leaving abandoned vehicles, spike strips, etc)', description: '', strikes: '1 STRIKE' },
  { code: 'J',  name: 'Unprofessionalism',                violation: 'General unprofessional or disrespectful conduct',                                                    description: '',                                                                                                   strikes: '1 - 2 STRIKES' },
  { code: 'K',  name: 'Distributing Police Gear',         violation: 'Distributing police equipment to unauthorized personnel',                                             description: '',                                                                                                   strikes: 'TERMINATION' },
  { code: 'L',  name: 'Chain of Command (COC)',           violation: 'Failure to follow chain of command',                                                                   description: '',                                                                                                   strikes: '1 STRIKE' },
  { code: 'M',  name: 'Improper Use of Radio',            violation: 'Breaking RTO guidelines',                                                                             description: '',                                                                                                   strikes: '1 STRIKE' },
  { code: 'N',  name: 'Inactive While on Duty',           violation: 'Going inactive while on duty for more than 60+ minutes',                                              description: '',                                                                                                   strikes: '1 STRIKE' },
  { code: 'O',  name: 'Improper Equipment',               violation: 'Utilizing non-issued weapons or equipment to perform Law Enforcement duties',                        description: '',                                                                                                   strikes: '2 STRIKES' },
  { code: 'P',  name: 'Abuse of Power',                   violation: 'Purposefully abusing rank abilities for ones benefit',                                              description: '',                                                                                                   strikes: '2 STRIKES' },
  { code: 'Q',  name: 'Failure to Act',                   violation: 'Failure to report a crime committed by a fellow officer or civilian',                                description: '',                                                                                                   strikes: '1 - 4 STRIKES' },
  { code: 'R',  name: 'Interfering with SWAT/CID',        violation: 'Interfering with S.W.A.T / CID operations',                                                         description: '',                                                                                                   strikes: '1 STRIKE' },
  { code: 'S',  name: 'Failure to Apply Aid',             violation: 'Failing to render aid to injured or distressed officers or civilians',                               description: '',                                                                                                   strikes: '1 STRIKE' },
  { code: 'T',  name: 'Releasing Classified Documents',   violation: 'Releasing links / information from documents that have been categorized as classified',               description: '',                                                                                                   strikes: 'TERMINATION' },
  { code: 'U',  name: 'Communication Channel Violation',  violation: 'Unprofessional contact with any Law Enforcement agency',                                               description: '',                                                                                                   strikes: '1 STRIKE' },
  { code: 'V',  name: 'Department Disrespect',            violation: 'Publicly disrespectful behaviour towards another department',                                         description: '',                                                                                                   strikes: '1 STRIKE' },
  { code: 'W',  name: 'Sub-Division Violations',          violation: 'Unacceptable conduct while activated in a subdivision. May also result in termination of the sub-division certification', description: '', strikes: '1 STRIKE' },
  { code: 'X',  name: 'Misrepresentation of the Law',     violation: 'Purposefully or unknowingly representing the law in a wrongful manner',                                 description: '',                                                                                                   strikes: '1 STRIKE' },
  { code: 'Z',  name: 'Other Criminal Actions',           violation: 'Any other unlisted criminal actions performed on duty. Instant termination for any felony actions.',   description: '',                                                                                                   strikes: 'TERMINATION' },
  { code: 'ZZ', name: 'Inactive',                         violation: 'No activity for an unreasonable amount of time without supervisor notice',                            description: '',                                                                                                   strikes: 'TERMINATION' },
]

export const classificationByCode = (code: string) =>
  STRIKE_CLASSIFICATIONS.find((c) => c.code === code)

// ─── penalty suggestion · sums the protocol strike values of the selected
// classifications (range values use their lower bound) and maps the total
// onto the punishment ladder. TERMINATION-level violations suggest
// Termination outright. This is only a suggestion — the issuer confirms.
const strikeValue = (s: string): number => {
  if (/termination/i.test(s)) return Infinity
  const m = s.match(/(\d+)/)
  return m ? parseInt(m[1], 10) : 0
}

export function suggestedPenalty(codes: string[]): string | null {
  let total = 0
  for (const code of codes) {
    const c = classificationByCode(code)
    if (!c) continue
    const v = strikeValue(c.strikes)
    if (v === Infinity) return 'Termination'
    total += v
  }
  if (total >= 4) return 'Termination'
  if (total === 3) return '3x Strikes'
  if (total === 2) return '2x Strikes'
  if (total === 1) return '1x Strike'
  return null
}

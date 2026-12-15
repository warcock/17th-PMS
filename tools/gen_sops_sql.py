#!/usr/bin/env python3
"""Generates supabase_v2_sops.sql — sop_sections table + seeded content from
the 17th LEO SOP PDF (updated 11/24/2026). Re-run after editing SECTIONS:
    python tools/gen_sops_sql.py
"""
import io, os

DOC_VERSION = '11/24/2026'

# (item_num, item_title, content) — content uses \n for line breaks,
# "- " prefix for bullet lines.
SECTIONS = [
    (1, 'Introduction', [
        ('1.1', 'Mission Statement',
         "The mission of the Law Enforcement Officer, also known as LEO, is to safeguard the lives, property, and rights of all residents and visitors within the State of San Andreas. The Department is committed to delivering professional, fair, and impartial law enforcement services while working in partnership with the community and allied emergency service agencies.\n\n"
         "Both departments fulfill their mission through the following objectives:\n"
         "- Prevent and reduce crime, violence, and disorder throughout the State of San Andreas.\n"
         "- Enforce local, state, and federal laws while protecting the constitutional rights of all individuals.\n"
         "- Provide high-quality law enforcement services with integrity, accountability, and transparency.\n"
         "- Create one unified department standard for patrol, training, investigations, pursuits, reports, and professional conduct.\n"
         "- Foster a professional work environment that promotes leadership development, officer wellness, training, and operational excellence.\n\n"
         "Every member of Law Enforcement, whether patrol, command, civilian support, or specialized unit, is essential to the success of the department. Members are expected to uphold the highest standards of professionalism, integrity, discipline, and accountability while carrying out their duties."),
        ('1.2', 'Core Values',
         "Professionalism: Members of Law Enforcement shall conduct themselves in a manner consistent with the highest professional standards, both on and off duty. Professionalism requires accountability, ethical conduct, discipline, and respect for the public and fellow officers.\n\n"
         "Integrity: Honesty and ethical behavior are fundamental expectations. Members shall act with transparency, fairness, and good judgment in all situations.\n\n"
         "Dedication: Members are committed to serving the community, supporting fellow officers, and fulfilling their duties with diligence and pride.\n\n"
         "Excellence: The Department continuously strives for improvement through training, evaluation, leadership, and innovation in policing practices.\n\n"
         "Unity: Law Enforcement operates under two departments, one standard, and one SOP. All members are expected to work together regardless of former department, assignment, or rank history."),
        ('1.3', 'Document Statutes',
         "LEO Standard Operating Procedures are classified as follows:\n"
         "- Public: Documents available for public access.\n"
         "- Restricted: Documents available only to sworn and civilian members of the San Andreas State Police and Blaine County Sheriff's Office.\n"
         "- Private: Documents available only to Department Command Staff."),
    ]),
    (2, 'Administration', [
        ('2.1', 'Chain of Command',
         "All members shall respect and follow the established chain of command. Ranks are listed below from highest to lowest, with their respective SASP and BCSO equivalents.\n\n"
         "Lead Command (LC)\n"
         "Responsible for departmental leadership, strategic oversight, policy development, disciplinary review, and overall administration.\n"
         "- Chief of Police / Sheriff\n"
         "- Assistant Chief / Undersheriff\n"
         "- Deputy Chief / Colonel\n"
         "- Commander / Major\n\n"
         "High Command (HC)\n"
         "Responsible for operational oversight, departmental management, and supervision of personnel.\n"
         "- Captain: Manages divisions, subdivisions, patrol operations, and departmental personnel.\n"
         "- Lieutenant: Oversees daily operations, acts as watch commander, and assists with departmental leadership.\n\n"
         "Department Supervisors\n"
         "Responsible for frontline supervision, scene management, officer development, and enforcement of departmental standards.\n"
         "- Sergeant: Supervises patrol units, manages scenes, assists with training, and addresses officer misconduct.\n"
         "- Corporal: Provides frontline leadership, assists higher-ranking supervisors, and serves as a link between line officers and Command.\n\n"
         "Line Officers\n"
         "Responsible for general law enforcement duties, patrol operations, investigations, traffic enforcement, arrests, and reporting.\n"
         "- Senior Trooper / Master Deputy: Experienced officers expected to assist supervisors, support newer officers, and demonstrate strong departmental knowledge.\n"
         "- Trooper II / Senior Deputy: Officers who have demonstrated competency and may assume additional departmental responsibilities.\n"
         "- Trooper / Deputy: Sworn officers responsible for general law enforcement duties.\n"
         "- Cadet / Probie: Personnel undergoing the Field Training Program. Trainees must ride with an approved FTO or authorized officer and may not patrol independently unless specifically authorized by Command."),
        ('2.1.1', 'Supervisory Authorization',
         "Whenever supervisory authorization is required, approval must be obtained from an available supervisor. If no supervisor is available, that responsibility shall fall to the next highest-ranking available officer.\n\n"
         "This does not override requirements specifically reserved for High Command or Lead Command.\n\n"
         "Supervisors may provide operational direction to personnel from either department during joint operations. However, supervisors may only issue formal disciplinary action against members of their respective department.\n\n"
         "Any misconduct involving personnel from another department shall be referred to that department's supervisory personnel, Command Staff, or Internal Affairs."),
        ('2.2.1', 'Vehicle Guidelines — Policy',
         "Department vehicles are issued to support law enforcement operations safely and effectively. Patrol vehicles are assigned based on rank, assignment, subdivision, certification, and operational need.\n\n"
         "Members are responsible for the care, condition, and proper use of any assigned or department-issued vehicle."),
        ('2.2.2', 'Vehicle Roster Policy',
         "Vehicle assignments and authorized variants are maintained on the official LEO Vehicle Roster.\n\n"
         "Command Staff may authorize unmarked vehicles, specialty vehicles, pursuit vehicles, or subdivision vehicles.\n\n"
         "Misuse of department vehicles may result in revocation of vehicle privileges, disciplinary action, suspension from subdivision duties, or demotion.\n\n"
         "High Command and approved subdivision personnel may patrol in unmarked vehicles when authorized."),
        ('2.3', 'Uniform Guidelines',
         "While on patrol or conducting law enforcement duties, officers must wear an approved SASP/BCSO uniform at all times unless assigned to a specific division or approved by a Lead Command member.\n\n"
         "Duty belts shall be worn with standard patrol uniforms.\n\n"
         "Plainclothes officers must carry departmental identification and shall not operate marked patrol vehicles unless approved.\n\n"
         "Subdivision uniforms must be approved for the applicable specialized assignment.\n\n"
         "Command members may authorize specific uniform colors or variations based on rank, subdivision, or operational need."),
        ('2.4.1', 'Equipment Guidelines — Policy',
         "All Law Enforcement members shall use department-issued weapons responsibly and only within their authorized rank, certification, and assignment.\n\n"
         "Long guns, specialty weapons, and tactical equipment may only be carried or deployed when approved by SASP/BCSO policy, supervisor direction, or active scene necessity.\n\n"
         "Officers are responsible for every weapon they carry, every round discharged, and every use-of-force decision made while on duty.\n\n"
         "Misuse of SASP/BCSO weapons, unauthorized possession of restricted weapons, or careless deployment of firearms may result in disciplinary action, removal from specialty units, demotion, or termination.\n\n"
         "Standard Issue Equipment\n"
         "Weapons and Ammunition: 1x Duty Handgun · 1x Patrol Rifle or Shotgun (when authorized) · 1x Taser · 1x Baton · 100x 9mm Ammunition · 150x Rifle Ammunition\n"
         "Duty Equipment: 3x Handcuffs · 1x Handcuff Keys · 1x Radio · 1x Body-Worn Camera (BWC) · 5x Spike Strips\n"
         "Medical and Protective Equipment: 15x Bandages · 2x Bulletproof Vests"),
        ('2.4.2', 'Off-Duty Equipment and Body Cameras',
         "Officers are strictly prohibited from possessing, carrying, or utilizing any department-issued weapons, equipment, or vehicles while off duty. All department-issued equipment must be properly stored before going off duty.\n\n"
         "Failure to comply with this policy may result in disciplinary action, up to and including termination, depending on the severity of the violation.\n\n"
         "All officers must maintain an active and operational body-worn camera (BWC) at all times while on duty. Officers are responsible for preserving relevant footage and providing it upon request by authorized supervisory personnel, Command Staff, or Internal Affairs.\n\n"
         "Failure to maintain an active body-worn camera or intentionally withholding, deleting, or tampering with footage may result in disciplinary action."),
        ('2.5.1', 'Call Sign Guidelines — Policy',
         "All officers shall utilize department-assigned call signs and unit identifiers when operating on departmental radio frequencies.\n\n"
         "Call signs shall be used during patrol, traffic stops, pursuits, dispatch operations, scene command, and official reports when required."),
        ('2.6.1', 'Removal, Termination, and Resignation — Policy',
         "Members seeking resignation, separation, or extended leave from the San Andreas State Police or Blaine County Sheriff's Office shall notify their immediate supervisor and a member of Command Staff."),
        ('2.6.2', 'Removal, Termination, and Resignation — Prohibitions',
         "Members shall not misuse departmental resources, leak restricted information, or improperly abandon assigned duties during resignation or separation from the department.\n\n"
         "Improper resignation procedures may result in blacklisting from future employment within the department."),
        ('2.6.3', 'Removal, Termination, and Resignation — Exceptions',
         "Exceptions may be granted by Lead Command for reserve status, temporary inactive status, or department-approved leave situations."),
        ('2.6.4', 'Leave of Absence (LOA) Requests',
         "Members needing time away from the department or the city must submit a Leave of Absence (LOA) request to ensure the roster remains accurate and Command Staff can properly monitor staffing and activity.\n\n"
         "LOA requests shall be submitted through the appropriate departmental ticket or communication system as directed by Command Staff.\n\n"
         "Cadets are not eligible for LOA status unless approved by Lead Command, as trainees are expected to remain active and complete their training process.\n\n"
         "Standard officers may request an LOA for up to three (3) weeks. Due to ongoing departmental changes and operational needs, members inactive beyond three weeks may be removed from the active roster.\n\n"
         "Returning Members\n"
         "- Members returning within one (1) month may return up to two ranks below their previous rank at Command discretion.\n"
         "- Members inactive longer than one (1) month must complete a Trooper/Deputy evaluation or re-entry test and will return at the rank of Trooper II/Senior Deputy unless otherwise approved by Lead Command.\n"
         "- Any member returning after an absence exceeding one (1) month must complete departmental re-entry training and successfully complete three (3) ride-alongs.\n"
         "- Final approval to return to active duty status must be granted by the Chief of Police or Sheriff.\n\n"
         "Approved and Unauthorized Leave\n"
         "Members on an approved LOA are exempt from activity requirements and are not eligible for promotion until returning to active duty.\n\n"
         "Unauthorized inactivity may result in disciplinary action, demotion, or termination."),
        ('2.6.5', 'Weekly Activity Requirements',
         "Members are expected to maintain an active presence within their respective departments.\n\n"
         "Rank Classification | Weekly Requirement\n"
         "Non-Supervisory Personnel | 4 Hours\n"
         "Department Supervisors | 7 Hours\n"
         "High Command | 7 Hours\n"
         "Lead Command | 7 Hours\n"
         "Approved LOA | Exempt\n\n"
         "Activity requirements shall be checked every Friday.\n\n"
         "Supervisors who fail to meet the minimum activity requirement for two (2) consecutive weeks without prior approval from Lead Command shall be removed from their supervisory position.\n\n"
         "Lead Command will determine the appropriate rank assignment based on the needs of the department.\n\n"
         "Lead Command may waive or modify these requirements due to approved leave, real-life obligations, departmental assignments, or other extraordinary circumstances."),
        ('2.7', 'Promotion Requirements',
         "Members of either department must meet all of the following minimum requirements to be eligible for promotion:\n"
         "- Have no active departmental strikes.\n"
         "- Meet applicable weekly activity requirements and remain active within the department.\n"
         "- Not be on an approved Leave of Absence (LOA).\n"
         "- Meet the minimum time-in-rank requirement since their last promotion.\n\n"
         "Minimum Time-in-Rank Requirements\n"
         "Trooper → Trooper II | 7 Days\n"
         "Deputy → Senior Deputy | 7 Days\n"
         "All Other Rank Promotions | 14 Days\n\n"
         "Meeting these minimum requirements does not guarantee a promotion. All promotions remain at the discretion of authorized Command Staff."),
    ]),
    (3, 'Field Operations', [
        ('3.1', 'Radio Operations',
         "Members shall maintain professionalism, clarity, and discipline while using departmental radio systems.\n\n"
         "SASP/BCSO primary frequencies shall be designated by Command Staff. Officers are expected to remain on assigned frequencies unless directed otherwise.\n\n"
         "Radio traffic shall remain tactical and professional at all times. Excessive chatter, arguing, talking over active scenes, interrupting priority traffic, or personal conversations over official frequencies are prohibited.\n\n"
         "Officers shall listen before transmitting and keep communications clear and concise.\n\n"
         "Active scenes, pursuits, officer emergencies, and priority calls take precedence over non-essential radio traffic. Plain speak is permitted; however, approved 10-codes and radio terminology are encouraged to reduce unnecessary traffic.\n\n"
         "Failure to maintain proper radio discipline may result in disciplinary action."),
        ('3.2', 'Use of Force — Non-Lethal',
         "3.2.1 Purpose\n"
         "To establish guidelines for the lawful and reasonable use of non-lethal force.\n\n"
         "3.2.2 Policy\n"
         "Force shall only be used to the extent reasonably necessary to achieve lawful objectives.\n\n"
         "Officers should attempt communication, de-escalation, positioning, and backup coordination whenever feasible before escalating force.\n\n"
         "Officers are prohibited from:\n"
         "- Tackling an individual who is holding a firearm.\n"
         "- Using excessive force against compliant or restrained individuals."),
        ('3.3', 'Use of Force — Lethal',
         "3.3.1 Policy\n"
         "Deadly force may only be used when an officer reasonably believes a suspect poses an immediate threat of death or serious bodily injury to officers or civilians.\n\n"
         "SASP/BCSO values and preserves human life. Officers are responsible for every round discharged from their service weapon.\n\n"
         "3.3.2 Definitions\n"
         "Objective Reasonableness: Whether another reasonable officer under similar circumstances would believe the force used was justified.\n\n"
         "Reasonable Suspicion: Specific and articulable facts leading an officer to believe criminal activity may be occurring.\n\n"
         "Probable Cause: Facts and circumstances that would lead a reasonable person to believe a crime has been committed, is being committed, or is about to occur.\n\n"
         "3.3.3 Authorized Use of Force\n"
         "Officers may escalate to lethal force when a suspect presents or aims a deadly weapon toward officers or civilians.\n\n"
         "If a suspect displays a firearm but has not aimed it, officers should provide lawful verbal commands whenever reasonable before escalating force.\n\n"
         "Supervisors or Command Staff may authorize increased force levels during critical incidents. However, such authorization does not override the established deadly-force standard.\n\n"
         "3.3.4 Specific Prohibitions\n"
         "- Warning shots are prohibited.\n"
         "- Officers must identify their target before firing.\n"
         "- Officers should avoid crossfire situations whenever practical."),
        ('3.4', 'De-escalation Tactics',
         "Officers shall utilize communication, distance, cover, patience, and tactical repositioning whenever feasible to reduce the need for force."),
        ('3.5', 'First Aid Procedures',
         "Officers are encouraged to provide first aid to injured individuals until relieved by EMS personnel, provided the scene is secure."),
        ('3.6', 'Response Protocol',
         "When responding to calls, officers shall operate departmental vehicles with due regard for public safety at all times."),
        ('3.7', 'Ride Along Protocol',
         "Ride-alongs require approval from High Command or authorized supervisors.\n\n"
         "All ride-along participants must:\n"
         "- Pass a background review.\n"
         "- Be searched prior to participation.\n"
         "- Follow officer instructions at all times.\n\n"
         "Ride-alongs may be terminated at any time by Command Staff or the hosting officer."),
        ('3.8', 'Pursuit Protocol',
         "When involved in a pursuit, officers shall exercise extreme caution and prioritize public safety at all times.\n\n"
         "Upon initiating a pursuit, the primary unit must notify responding units of the following:\n"
         "- Vehicle description.\n"
         "- Occupant count.\n"
         "- Current location.\n"
         "- Direction of travel.\n\n"
         "Secondary units are responsible for radio communications whenever practical.\n\n"
         "All units involved in an active pursuit shall operate Code 3 and maintain safe spacing and formation. Pursuits are not races, and officers shall not perform reckless maneuvers to gain position.\n\n"
         "PIT maneuvers require a five (5) minute timer and supervisory authorization. Spike strips and other pursuit interventions also require supervisory authorization.\n\n"
         "If no supervisor is available, authorization responsibility shall fall to the next highest-ranking available officer, in accordance with Section 2.1.1.\n\n"
         "Officers shall not conduct pursuit interventions when doing so would create an unreasonable danger to the public.\n\n"
         "If an officer crashes during a pursuit, they must safely stop and allow pursuing units to pass before rejoining.\n\n"
         "Supervisors may terminate pursuits when the danger to the public outweighs the need for immediate apprehension.\n\n"
         "Suspects may only be handcuffed when compliant, detained, incapacitated, or otherwise safely under officer control."),
        ('3.8.1', 'Radio Pursuit Protocol',
         "Radio communications during pursuits must remain clear and concise."),
        ('3.8.2', 'Spike Strip Protocol',
         "Spike strips may only be deployed by trained personnel under safe conditions and with supervisory authorization.\n\n"
         "The following requirements apply:\n"
         "- Spike strips shall not be deployed beneath or beside stationary vehicles.\n"
         "- Spike strip deployment must be verbally announced.\n"
         "- Spike strips must be removed after the pursuit concludes when safe to do so."),
        ('3.8.3', 'Pursuit Intervention Technique (PIT)',
         "PIT maneuvers may only be performed when all of the following requirements have been met:\n"
         "- Public safety conditions reasonably allow.\n"
         "- Vehicle speed under 80 MPH.\n"
         "- The five (5) minute timer has elapsed.\n"
         "- Supervisory authorization has been granted."),
        ('3.9', 'Traffic Stops',
         "Officers may only conduct traffic stops when reasonable suspicion or probable cause exists.\n\n"
         "Traffic stops shall not last longer than reasonably necessary to complete the investigation.\n\n"
         "If conflicting statements, suspicious behavior, visible evidence, odors, or other articulable concerns arise during the stop, officers may detain occupants for further investigation and conduct a lawful frisk when appropriate.\n\n"
         "Vehicle searches require one of the following:\n"
         "- Consent.\n"
         "- Probable cause.\n"
         "- Another lawful exception."),
        ('3.10', 'Jurisdiction',
         "3.10.1 Statewide Authority\n\n"
         "Both the San Andreas State Police (SASP) and Blaine County Sheriff's Office (BCSO) maintain statewide law enforcement jurisdiction.\n\n"
         "The department responsible for the geographical area in which an incident originates shall take primary responsibility for the case.\n\n"
         "San Andreas State Police (SASP)\n"
         "Primary responsibility within Los Santos and surrounding areas.\n\n"
         "Blaine County Sheriff's Office (BCSO)\n"
         "Primary responsibility within Blaine County, including:\n"
         "- Sandy Shores\n"
         "- Grapeseed\n"
         "- Paleto Bay\n\n"
         "Both departments may operate throughout the State of San Andreas, assist one another, and conduct joint operations."),
        ('3.11', 'Professional Conduct',
         "Officers shall uphold ethical conduct, accountability, and professionalism both on and off duty.\n\n"
         "All members shall:\n"
         "- Respect the chain of command.\n"
         "- Treat civilians and fellow officers professionally.\n"
         "- Avoid abuse of authority.\n"
         "- Maintain departmental confidentiality.\n"
         "- Uphold departmental standards.\n"
         "- Avoid retaliation, favoritism, or misuse of rank.\n\n"
         "Higher rank does not authorize disrespect toward subordinates."),
        ('3.12', 'Moving Violation Exemptions',
         "Officers may be exempt from certain traffic laws while conducting official law enforcement duties, provided due regard for public safety is maintained."),
        ('3.13', 'Hostage Negotiations',
         "The preservation of life is the highest priority during hostage situations.\n\n"
         "The following requirements apply:\n"
         "- One reasonable demand per hostage.\n"
         "- No exchanges for money or weapons."),
        ('3.14', 'Reasonable Demands',
         "Acceptable Demands\n"
         "- Free passage in a getaway vehicle.\n"
         "- No spike strips.\n"
         "- No AIR 1.\n"
         "- No HEAT units.\n\n"
         "All agreed-upon reasonable demands shall be honored.\n\n"
         "Prohibited Demands\n"
         "Officers shall not exchange or provide any of the following:\n"
         "- Money.\n"
         "- Weapons.\n"
         "- Law enforcement equipment.\n"
         "- Evidence.\n"
         "- Helicopters.\n"
         "- Department-issued vehicles."),
        ('3.15', 'Authorized Personnel',
         "Only authorized personnel are permitted inside secure law enforcement areas, including jails, holding cells, training facilities, briefing rooms, and other restricted spaces.\n\n"
         "Authorized Personnel\n"
         "- Sworn law enforcement officers.\n"
         "- Supervised cadets and probies.\n"
         "- Command Staff.\n\n"
         "Emergency Medical Services (EMS)\n"
         "EMS personnel are only permitted access to restricted areas when actively treating an injured individual and only for the duration of that treatment.\n\n"
         "Attorneys and Department of Justice (DOJ)\n"
         "Attorneys and DOJ personnel may only access the following areas for official legal purposes:\n"
         "- Designated interrogation rooms.\n"
         "- Designated lobby areas adjacent to holding cells.\n\n"
         "Attorneys and DOJ personnel are strictly prohibited from entering holding cells at any time."),
        ('3.16', 'Officer Conduct During Scenes',
         "Officers shall maintain professionalism, scene control, and realistic law enforcement behavior during all interactions.\n\n"
         "Members are expected to prioritize communication, de-escalation, officer safety, and quality roleplay during active scenes.\n\n"
         "Only one officer should lead communication with suspects unless assistance is necessary.\n\n"
         "Officers shall avoid yelling over one another, arguing on scene, or creating unnecessary confusion during incidents.\n\n"
         "Out-of-character (OOC) arguments, rule discussions, and administrative debates during active scenes are prohibited.\n\n"
         "If a member believes a rule violation has occurred, the scene shall continue professionally, and the matter may be addressed afterward through the appropriate reporting procedures.\n\n"
         "Members shall not use out-of-character information to influence investigations, enforcement actions, or roleplay outcomes.\n\n"
         "Failure to maintain scene professionalism may result in disciplinary action."),
    ]),
    (4, 'Investigation', [
        ('4.1', 'Crime Scene Protection and Processing',
         "Officers shall properly secure and preserve crime scenes to maintain the integrity of investigations and evidence.\n\n"
         "Officers responding to a crime scene are responsible for:\n"
         "- Establishing and maintaining scene control.\n"
         "- Preventing unauthorized access and evidence contamination.\n"
         "- Identifying, documenting, and collecting relevant evidence.\n"
         "- Identifying witnesses and obtaining statements when appropriate.\n"
         "- Requesting additional officers or specialized investigative personnel when necessary.\n\n"
         "All officers shall cooperate with the primary investigating officer and follow instructions provided by authorized investigative personnel."),
        ('4.2', 'Evidence Handling',
         "All sworn officers are responsible for properly identifying, collecting, documenting, and submitting evidence obtained during law enforcement operations.\n\n"
         "Evidence shall not be removed from an evidence locker without authorization from Lead Command."),
        ('4.2.1', 'Chain of Custody',
         "Officers shall maintain the integrity and security of all collected evidence.\n"
         "- Evidence shall never be left unsecured or unattended.\n"
         "- All collected evidence must be submitted into the corresponding report's evidence locker.\n"
         "- Officers shall accurately document evidence within the associated incident or arrest report.\n"
         "- Officers are responsible for all evidence in their possession until it has been properly secured."),
        ('4.2.2', 'Domestic Incidents',
         "Domestic incidents shall be handled with professionalism, appropriate urgency, and consideration for the safety of all involved individuals.\n\n"
         "Officers shall prioritize victim protection, scene security, and the proper documentation of relevant statements and evidence."),
        ('4.2.3', 'Traffic Incidents',
         "Officers responding to traffic incidents shall prioritize public safety, secure the scene, and request additional emergency services when necessary.\n\n"
         "Traffic collisions shall be properly documented and reported in accordance with departmental procedures."),
        ('4.3', 'Failure to Secure Evidence',
         "All evidence collected by an officer must be properly secured in the corresponding evidence locker as soon as the suspect has been processed.\n\n"
         "Failure to properly secure evidence requires the completion of a Lost or Compromised Evidence Report.\n\n"
         "This includes, but is not limited to, situations where evidence is:\n"
         "- Lost or unaccounted for.\n"
         "- Stolen due to officer error.\n"
         "- Left unsecured within an officer's personal inventory.\n"
         "- Lost as a result of an officer being flatbacked or otherwise incapacitated.\n\n"
         "The involved officer must immediately notify a supervisor upon discovering that evidence has been lost or compromised.\n\n"
         "A supervisor shall review the circumstances and determine whether corrective or disciplinary action is necessary."),
        ('4.4', 'Active Investigations',
         "Officers shall not knowingly interfere with another officer's, department's, or subdivision's active investigation.\n\n"
         "Before conducting independent actions that may affect an existing investigation, officers shall communicate with the primary investigating officer or assigned subdivision.\n\n"
         "Officers shall not take unauthorized actions that may compromise:\n"
         "- Active investigations.\n"
         "- Undercover operations.\n"
         "- Pending or active warrants.\n"
         "- Confidential information.\n"
         "- Collected evidence.\n\n"
         "Both SASP and BCSO personnel are expected to cooperate and maintain professional communication throughout joint investigations.\n\n"
         "Disputes regarding investigative responsibility or jurisdiction shall be referred to the appropriate supervisory personnel or Command Staff.\n\n"
         "Unauthorized interference with an active investigation may result in disciplinary action."),
    ]),
    (5, 'Processing', [
        ('5.1.1', 'Booking and Processing — Policy',
         "All officers shall follow proper booking, searching, charging, and documentation procedures when processing individuals in custody.\n\n"
         "Officers shall inform suspects of their charges and ensure they are properly searched before being placed into holding cells.\n\n"
         "All charges, fines, and jail sentences shall be determined in accordance with the official State Law Book.\n\n"
         "Officers shall maintain professionalism throughout the entire processing procedure and respect the rights of individuals in their custody."),
        ('5.1.2', 'Miranda Rights',
         "Officers shall advise individuals in custody of their Miranda Rights before conducting custodial questioning, preferably during the initial stages of processing.\n\n"
         "Miranda Rights Statement:\n"
         "\"You have the right to remain silent. Anything you say can and will be used against you in a court of law. You have the right to an attorney. If you cannot afford one, one may be appointed to you by the State if available. Do you understand the rights as they have been read to you?\"\n\n"
         "Failure to advise a suspect of their Miranda Rights does not automatically invalidate an arrest. However, it may result in statements being deemed inadmissible in court and may expose the officer or department to civil liability."),
        ('5.1.3', 'Suspect Welfare and Transportation',
         "All individuals being processed must be offered the following:\n"
         "- Food.\n"
         "- Water.\n"
         "- Medical assistance.\n\n"
         "Officers must document whether each offer was accepted or declined within the corresponding arrest report.\n\n"
         "Requests for medical assistance and legal representation shall be handled appropriately and in accordance with applicable state law.\n\n"
         "Officers are responsible for the safety and welfare of individuals in their custody. All suspects must be properly secured and seatbelted before transportation.\n\n"
         "Officers shall operate transportation vehicles with due regard for the safety of their passengers and the public."),
        ('5.2.1', 'Report Writing — Policy',
         "All officers shall complete departmental reports accurately, professionally, and promptly.\n\n"
         "Reports are official departmental records and may be reviewed by authorized supervisory personnel, Command Staff, Internal Affairs, and the Department of Justice.\n\n"
         "Falsifying reports, intentionally withholding relevant information, or misrepresenting incidents is prohibited and may result in disciplinary action."),
        ('5.2.2', 'Report Writing — Procedures',
         "All arrest reports must be completed and submitted within twenty-four (24) hours of the arrest.\n\n"
         "Arrest reports shall include the following, where applicable:\n"
         "- Date and details of the incident.\n"
         "- Names and call signs of involved officers.\n"
         "- Identification of involved suspects and individuals.\n"
         "- Description of the incident and supporting evidence.\n"
         "- Charges applied to the suspect.\n"
         "- Total fine amount and jail sentence.\n"
         "- Any reductions applied to fines or sentences and the reasoning behind them.\n"
         "- When Miranda Rights were read.\n"
         "- Whether food, water, medical assistance, and an attorney were offered, accepted, or declined.\n"
         "- Confirmation that the suspect was properly secured and seatbelted before transportation.\n"
         "- Any additional relevant information.\n\n"
         "All evidence shall be submitted into the corresponding report's evidence locker in accordance with Section 4 of this SOP."),
        ('5.2.3', 'Reviewing and Editing Reports',
         "Supervisors shall review departmental reports to ensure accuracy, completeness, professionalism, and compliance with departmental policies.\n\n"
         "Any necessary corrections shall be communicated to the reporting officer."),
        ('5.2.4', 'Supervisory Responsibilities',
         "Supervisors are responsible for maintaining departmental reporting standards and ensuring that officers complete all required documentation.\n\n"
         "Supervisory responsibilities include:\n"
         "- Reviewing and approving reports.\n"
         "- Identifying missing or inaccurate information.\n"
         "- Requesting necessary corrections.\n"
         "- Providing guidance to officers when needed.\n"
         "- Addressing repeated failures to meet reporting standards."),
        ('5.2.5', 'Rejections and Corrections of Reports',
         "Reports that fail to meet departmental standards shall be returned to the reporting officer for correction.\n\n"
         "Officers are responsible for completing requested corrections promptly.\n\n"
         "Repeated failure to complete reports properly or within the required timeframe may result in corrective counseling, mandatory retraining, or disciplinary action."),
        ('5.2.6', 'Responsibility for Prisoner Processing',
         "The primary arresting officer is responsible for ensuring that the suspect is properly processed unless formally relieved of that responsibility by a supervisor or another officer.\n\n"
         "Proper processing includes:\n"
         "- Conducting a lawful search of the suspect.\n"
         "- Informing the suspect of their charges.\n"
         "- Reading Miranda Rights when required.\n"
         "- Offering food, water, medical assistance, and an attorney.\n"
         "- Applying the correct charges, fines, and jail sentences.\n"
         "- Properly securing all seized evidence in accordance with Section 4.\n"
         "- Completing all required reports and documentation.\n\n"
         "Officers shall not abandon or transfer responsibility for processing a prisoner without notifying the officer assuming responsibility.\n\n"
         "When another officer assumes processing duties, both officers must clearly communicate and acknowledge the transfer of responsibility.\n\n"
         "The primary arresting officer must ensure the suspect is fully processed before responding to another call or ending their shift unless properly relieved by a supervisor or another officer who has accepted responsibility.\n\n"
         "Failure to properly process a suspect or abandoning processing responsibilities may result in disciplinary action.\n\n"
         "Repeated violations may result in corrective counseling, mandatory retraining, or departmental strikes."),
    ]),
    (6, 'Discipline and Internal Affairs', [
        ('6.1', 'Administrative Action',
         "All members of SASP and BCSO are subject to departmental disciplinary procedures regardless of rank, assignment, or subdivision.\n\n"
         "Disciplinary action shall be determined based on the severity of the violation, available evidence, applicable departmental policies, and the established Strike Protocol.\n\n"
         "Disciplinary measures may include:\n"
         "- Verbal warnings.\n"
         "- Written warnings.\n"
         "- Departmental strikes.\n"
         "- Mandatory retraining.\n"
         "- Suspension.\n"
         "- Removal from subdivisions.\n"
         "- Demotion.\n"
         "- Termination.\n\n"
         "Disciplinary Authority\n"
         "Department Supervisors, High Command, and Lead Command are authorized to issue departmental strikes.\n\n"
         "Before issuing formal disciplinary action, the issuing member must obtain approval from a member at least one rank above their own.\n\n"
         "All terminations must be approved by High Command or Lead Command.\n\n"
         "Members may only issue disciplinary action against personnel within their respective department. Misconduct involving personnel from another department must be referred to that department's supervisory personnel, Command Staff, or Internal Affairs.\n\n"
         "All disciplinary actions and case judgments must be properly documented and logged."),
        ('6.2', 'Strike System',
         "The departmental Strike System is established to maintain accountability, professionalism, and consistent disciplinary standards across both departments.\n\n"
         "One (1) Strike: Verbal warning.\n"
         "Two (2) Strikes: Written warning. Possible suspension of one (1) to three (3) days.\n"
         "Three (3) Strikes: Demotion. Mandatory retraining. Suspension of one (1) day to one (1) week.\n"
         "Four (4) Strikes: Termination from the department.\n\n"
         "Strike Regulations\n"
         "- Active strikes carry over between SASP and BCSO when a member transfers departments.\n"
         "- Strikes are issued per individual violation, not per overall disciplinary case.\n"
         "- Multiple separate violations may result in multiple strikes within a single case.\n"
         "- Members with active strikes are not eligible for promotion.\n"
         "- All disciplinary decisions must be properly documented.\n"
         "- Members may appeal disciplinary action through Internal Affairs.\n\n"
         "All strikes shall remain active for a minimum of 14 days and a maximum of 30 days. The duration of each strike shall be determined on a case-by-case basis, considering the severity of the violation, the officer's disciplinary history, and any mitigating circumstances.\n\n"
         "The strike duration must be approved by a supervisor at least one rank above the issuing supervisor and documented when issued. Officers with active strikes shall remain ineligible for promotion until all active strikes have expired."),
        ('6.3', 'Violation Classifications',
         "A — SOP Violation | 1 Strike\n"
         "Failure to comply with established departmental Standard Operating Procedures.\n\n"
         "B — Roster Violations | 1 Strike\n"
         "Incorrect use of authorized uniforms or vehicles, or improper representation of an assigned rank.\n\n"
         "C — Disobeying Higher Ranks | 1 Strike\n"
         "Failure to follow lawful orders or instructions issued by authorized superior officers.\n\n"
         "D — Violation of Civil Rights | 1 Strike\n"
         "Failure to respect or comply with an individual's established civil rights.\n\n"
         "E — Endangerment of Life | 1 Strike\n"
         "Conduct that unnecessarily endangers the lives of officers or civilians.\n\n"
         "F — Excessive Force | 2 Strikes\n"
         "Using more force than reasonably necessary to resolve a situation.\n\n"
         "G — Reckless Driving | 1 Strike\n"
         "Operating a vehicle recklessly or without reasonable regard for public safety.\n\n"
         "H — Unprofessional Driving | 1 Strike\n"
         "Operating a department vehicle in an unprofessional manner or failing to maintain appropriate driving standards.\n\n"
         "I — Failure to Clear Scene | 1 Strike\n"
         "Failure to properly clear a concluded scene, including leaving departmental vehicles, spike strips, or other equipment behind.\n\n"
         "J — Unprofessionalism | 1–2 Strikes\n"
         "Engaging in inappropriate, disrespectful, or otherwise unprofessional conduct.\n\n"
         "K — Distributing Police Gear | Termination\n"
         "Providing department-issued weapons, equipment, or other restricted resources to unauthorized personnel.\n\n"
         "L — Chain of Command Violation | 1 Strike\n"
         "Failure to follow the established departmental chain of command.\n\n"
         "M — Improper Use of Radio | 1 Strike\n"
         "Failure to follow established radio procedures or maintain proper radio discipline.\n\n"
         "N — Inactive While on Duty | 1 Strike\n"
         "Remaining inactive while clocked on duty for sixty (60) minutes or longer.\n\n"
         "O — Improper Equipment | 2 Strikes\n"
         "Utilizing unauthorized or non-issued weapons or equipment while conducting law enforcement duties.\n\n"
         "P — Abuse of Power | 2 Strikes\n"
         "Misusing departmental authority, rank, privileges, or resources for personal benefit or improper purposes.\n\n"
         "Q — Failure to Act | 1–4 Strikes\n"
         "Failure to report a crime committed by a fellow officer or civilian when required.\n\n"
         "R — Interfering with SWAT/CID | 1 Strike\n"
         "Unauthorized interference with specialized subdivision operations or active investigations.\n\n"
         "S — Failure to Apply Aid | 1 Strike\n"
         "Failure to provide reasonable medical assistance to injured officers or civilians when appropriate.\n\n"
         "T — Releasing Classified Documents | Termination\n"
         "Unauthorized distribution or disclosure of restricted or classified departmental documents.\n\n"
         "U — Communication Channel Violation | 1 Strike\n"
         "Engaging in unprofessional or inappropriate communication with members of any law enforcement agency through official communication channels.\n\n"
         "V — Department Disrespect | 1 Strike\n"
         "Engaging in disrespectful conduct toward either law enforcement department or its personnel.\n\n"
         "W — Subdivision Violations | 1 Strike\n"
         "Failure to comply with established subdivision policies or standards. Violations may also result in the removal of subdivision certifications.\n\n"
         "X — Misrepresentation of the Law | 1 Strike\n"
         "Incorrectly representing, interpreting, or applying established laws.\n\n"
         "Z — Other Criminal Actions | Termination\n"
         "Engaging in criminal conduct that violates departmental standards and warrants termination.\n\n"
         "ZZ — Prolonged Unauthorized Inactivity | Termination\n"
         "Remaining inactive for a prolonged period without an approved Leave of Absence or appropriate notification to supervisory personnel."),
        ('6.4', 'Internal Affairs and Appeals',
         "Internal Affairs Investigations\n\n"
         "Internal Affairs (IA) is responsible for investigating allegations of misconduct, corruption, abuse of authority, and other violations of departmental standards.\n\n"
         "All Internal Affairs investigations shall be conducted professionally, impartially, and confidentially.\n\n"
         "Members are required to cooperate with authorized Internal Affairs investigations and provide relevant evidence, statements, reports, and body-worn camera footage when requested.\n\n"
         "Members shall not:\n"
         "- Interfere with an active Internal Affairs investigation.\n"
         "- Intentionally withhold, destroy, or falsify evidence.\n"
         "- Disclose confidential investigation details without authorization.\n"
         "- Retaliate against individuals who submit complaints or participate in investigations.\n"
         "- Misuse rank or authority to influence an investigation.\n\n"
         "Disciplinary Appeals\n\n"
         "Any member who receives formal disciplinary action may submit an appeal through Internal Affairs.\n\n"
         "Appeals should include the disciplinary action being appealed, the reason for the appeal, and any relevant supporting evidence.\n\n"
         "Internal Affairs shall review the available evidence, applicable departmental policies, and circumstances surrounding the disciplinary action.\n\n"
         "Members shall not be retaliated against for submitting a legitimate appeal or complaint."),
        ('6.5', 'Public Communications',
         "All members shall maintain professionalism when communicating through official departmental channels, social media, or other public platforms while representing SASP or BCSO.\n\n"
         "Members shall not publicly disclose restricted departmental information, confidential investigations, Internal Affairs matters, or other classified materials without proper authorization.\n\n"
         "Official departmental statements, announcements, and communications with news media shall only be issued by authorized personnel.\n\n"
         "Misuse of departmental communication channels or unauthorized disclosure of confidential information may result in disciplinary action."),
    ]),
    (7, 'Field Training', [
        ('7.1', 'Department-Specific Training',
         "The Field Training Officer (FTO) Program is designed to ensure all incoming personnel receive proper training, demonstrate competency, and meet departmental standards before being authorized to patrol independently.\n\n"
         "The following requirements apply:\n"
         "- SASP FTOs shall only conduct individual field training for SASP cadets.\n"
         "- BCSO FTOs shall only conduct individual field training for BCSO probies.\n"
         "- FTOs shall not complete or sign off individual training requirements for trainees belonging to another department.\n"
         "- If no FTO is available, cadets and probies may ride along with non-FTO officers from their respective department. However, no activities completed during these ride-alongs shall count toward their official FTO checklist or training requirements.\n"
         "- Non-FTO officers are not authorized to sign off any training requirements.\n"
         "- Joint academy sessions may be conducted when both departments have trainees requiring academy instruction.\n"
         "- All training shall be conducted in accordance with the official FTO documents and Academy Guide.\n\n"
         "Field Training Officers are expected to maintain professionalism, provide constructive feedback, and ensure trainees develop the necessary knowledge, skills, and confidence to perform their duties independently."),
        ('7.2', 'Training and Final Evaluations',
         "All cadets and probies must successfully complete the official Field Training Program before being promoted to Trooper or Deputy.\n\n"
         "The following requirements apply:\n"
         "- Trainees must successfully complete the academy and practical training session.\n"
         "- Trainees must complete all requirements outlined in the official FTO checklist.\n"
         "- All training activities must be properly documented within the trainee's assigned training records.\n"
         "- Trainees shall not patrol independently before successfully completing the Field Training Program unless specifically authorized by Command.\n"
         "- Final ride-alongs and officer tests may only be conducted by High Command or Lead Command within the trainee's respective department.\n\n"
         "Field Training Officers shall only sign off requirements that have been successfully completed and demonstrated by the trainee.\n\n"
         "Falsifying training records, improperly signing off requirements, or intentionally bypassing established training procedures may result in disciplinary action and removal of FTO certification.\n\n"
         "All members participating in the Field Training Program must follow the most current version of the official FTO documents. Training requirements may be modified by authorized Command Staff based on departmental needs."),
    ]),
]


def q(s: str) -> str:
    return "'" + s.replace("'", "''") + "'"


def main():
    out = io.StringIO()
    out.write("""-- ═══════════════════════════════════════════════════════════════════════════
-- SASP Personnel Management System — Trooper SOPs module
-- sop_sections: searchable SOP document browser. Content seeded from the
-- "17th LEO SOP" PDF (Department SOPs, updated 11/24/2026).
-- Re-running is safe: seeds upsert on item_num.
-- ═══════════════════════════════════════════════════════════════════════════

create table if not exists public.sop_sections (
  id uuid primary key default gen_random_uuid(),
  section_num int not null,
  section_title text not null,
  item_num text not null,            -- e.g. '3.8.3'
  item_title text not null,
  content text not null,             -- plain text, \\n line breaks, '- ' bullets
  sort_order int not null,
  updated_at timestamptz not null default now(),
  unique (item_num)
);
create index if not exists sop_sections_order_idx on public.sop_sections(sort_order);

alter table public.sop_sections enable row level security;

-- Read: anyone with sops.view (granted to all signed-in users by default).
drop policy if exists sop_sections_select on public.sop_sections;
create policy sop_sections_select on public.sop_sections
  for select to authenticated
  using (public.has_permission('sops.view'));

-- Write: administrators only (SOP edits go through SQL/seed updates).
drop policy if exists sop_sections_write on public.sop_sections;
create policy sop_sections_write on public.sop_sections
  for all to authenticated
  using (public.current_role() = 'admin')
  with check (public.current_role() = 'admin');

-- Realtime so open browsers refresh when the SOP is updated.
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and tablename = 'sop_sections'
  ) then
    alter publication supabase_realtime add table public.sop_sections;
  end if;
end $$;

-- ─── Seed content ────────────────────────────────────────────────────────────
insert into public.sop_sections
  (section_num, section_title, item_num, item_title, content, sort_order)
values
""")
    order = 0
    rows = []
    for sec_num, sec_title, items in SECTIONS:
        for item_num, item_title, content in items:
            order += 1
            rows.append(
                f"  ({sec_num}, {q(sec_title)}, {q(item_num)}, {q(item_title)}, {q(content)}, {order})"
            )
    out.write(',\n'.join(rows))
    out.write("""
on conflict (item_num) do update set
  section_num = excluded.section_num,
  section_title = excluded.section_title,
  item_title = excluded.item_title,
  content = excluded.content,
  sort_order = excluded.sort_order,
  updated_at = now();
""")

    dest = os.path.join(os.path.dirname(__file__), '..', 'supabase_v2_sops.sql')
    with open(dest, 'w', encoding='utf-8', newline='\n') as f:
        f.write(out.getvalue())
    print(f'wrote {dest} ({order} sections)')


if __name__ == '__main__':
    main()

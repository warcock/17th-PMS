#!/usr/bin/env python3
"""
Build supabase_roster_import.sql from the 17th Street LEO roster CSVs.

Reads the CSVs in ~/Downloads, deduplicates people across files, and emits a
single SQL script that creates:
  - subdivisions + subdivision_memberships
  - personnel + personnel_private (discord/notes live there post-v2)
  - career_events (appointment + last promotion)
  - cadet_records for cadets
  - vacant_positions for empty callsign slots
  - auth.users + auth.identities + user_profiles for officers/cadets

Credentials rule (per user request):
  email    = <firstnamelastname>@sasp17th.com  (lowercase, letters only)
  password = digits(join date M/D/YYYY) + digits(last promo M/D/YYYY)
             e.g. join 4/19/2026 + promo 11/13/2026 -> 419202611132026
  Cadets have no promo date -> training date is used for both halves.
  Officers missing a promo date fall back to join date for the second half
  (flagged in the report).

Run:  python scripts/build_roster_import.py
Output: supabase_roster_import.sql + scripts/import_report.txt (same dir root)
"""

import csv
import json
import os
import re
import uuid
from datetime import datetime

DOWNLOADS = os.path.expanduser(r"~\Downloads")
OUT_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

MAIN_ROSTER = "17th Street LEO Roster_ - SASP Roster.csv"
CADETS_CSV = "17th Street LEO Roster_ - SASP CADETS.csv"
UNIT_FILES = {
    "17th Street LEO Roster_ -  Fish and Game.csv": "Fish and Game",
    "17th Street LEO Roster_ - IA.csv": "IA",
    "17th Street LEO Roster_ - HR.csv": "HR",
    "17th Street LEO Roster_ - HSIU.csv": "HSIU",
    "17th Street LEO Roster_ - FTO.csv": "FTO",
    "17th Street LEO Roster_ - AIR-1.csv": "AIR-1",
    "17th Street LEO Roster_ - K-9.csv": "K-9",
    "17th Street LEO Roster_ - MCD.csv": "MCD",
}

EMAIL_DOMAIN = "sasp17th.com"

# ─── helpers ─────────────────────────────────────────────────────────────────

def norm_name(s: str) -> str:
    return re.sub(r"[^a-z0-9]", "", (s or "").lower())

def slug(s: str) -> str:
    return re.sub(r"[^a-z0-9]+", "-", (s or "").lower()).strip("-") or "unknown"

def sql_str(s) -> str:
    return "'" + str(s or "").replace("'", "''") + "'"

def sql_arr(items) -> str:
    return "array[" + ",".join(sql_str(i) for i in items) + "]::text[]"

def parse_date(s: str):
    """M/D/YYYY or MM/DD/YY or YYYY-MM-DD -> 'YYYY-MM-DD' or None."""
    s = (s or "").strip()
    if not s or s.upper() in ("N/A", "NA", "VACANT", "#REF!"):
        return None
    m = re.match(r"^(\d{1,2})/(\d{1,2})/(\d{2,4})$", s)
    if m:
        mo, d, y = int(m.group(1)), int(m.group(2)), int(m.group(3))
        if y < 100:
            y += 2000
        try:
            return datetime(y, mo, d).strftime("%Y-%m-%d")
        except ValueError:
            return None
    m = re.match(r"^(\d{4})-(\d{2})-(\d{2})", s)
    if m:
        return f"{m.group(1)}-{m.group(2)}-{m.group(3)}"
    return None

def date_digits(iso: str) -> str:
    """'2026-04-19' -> '4192026' (M/D/YYYY with no separators)."""
    if not iso:
        return ""
    y, m, d = iso.split("-")
    return f"{int(m)}{int(d)}{y}"

def map_status(activity: str, kind: str) -> str:
    v = (activity or "").strip().lower()
    if v == "loa":
        return "LOA"
    if v in ("inactive", "former", "vacant"):
        return "Inactive"
    if v == "suspended":
        return "Suspended"
    if v == "active":
        return "Active"
    return "Unknown"

def read_csv(path):
    with open(path, newline="", encoding="utf-8-sig") as f:
        return list(csv.reader(f))

def find_header(rows, needle="Name"):
    for i, row in enumerate(rows):
        cells = [c.strip() for c in row]
        if any(c.lower() == needle.lower() for c in cells):
            return i, cells
    return None, None

def cell(row, idx):
    if idx is None or idx >= len(row):
        return ""
    return row[idx].strip()

# ─── data model ──────────────────────────────────────────────────────────────

people = {}          # norm_name -> record
subdivisions = {}    # name -> None (ordered set)
vacancies = []       # {callsign, rank, subdivision, kind}
credentials = []     # {name, email, password, personnel_id}
warnings = []
_excluded_warned = set()

# People to never import (removed from the unit sheets but still listed).
EXCLUDE_NAMES = {
    "alangarner", "conormitchell", "braydenking", "savtaylor", "cuevon",
    "jeffwatkins",  # duplicate of Jeff Watkinss (106) — MCD/IA listed as 205
}

# Personnel ids that were imported by earlier runs but are no longer produced
# (excluded/renamed). Added to the reset script so stale rows get purged.
EXTRA_RESET_PIDS = ["off-205"]

def add_person(rec):
    key = norm_name(rec["name"])
    if not key:
        return None
    if key in EXCLUDE_NAMES:
        if key not in _excluded_warned:
            _excluded_warned.add(key)
            warnings.append(f"Excluded by rule: {rec['name']}")
        return None
    if key in people:
        existing = people[key]
        # merge: fill blanks from the new record, union subdivisions
        for f in ("callsign", "rank", "position", "joinDate", "promoDate", "discord", "notes", "source"):
            if not existing.get(f) and rec.get(f):
                existing[f] = rec[f]
        existing["subdivisions"] = sorted(set(existing["subdivisions"]) | set(rec["subdivisions"]))
        if not existing.get("kind") == "cadet" and rec.get("kind") == "cadet":
            pass  # keep officer kind; cadets are separate namespace anyway
        return existing
    rec["subdivisions"] = sorted(set(rec["subdivisions"]))
    people[key] = rec
    return rec

def base_rec(name, kind, source):
    return {
        "name": name.strip(), "kind": kind, "callsign": "", "rank": "",
        "position": "", "joinDate": None, "promoDate": None, "discord": "",
        "activity": "", "notes": "", "department": "", "source": source,
        "subdivisions": [],
    }

# ─── 1. Main SASP roster ─────────────────────────────────────────────────────

rows = read_csv(os.path.join(DOWNLOADS, MAIN_ROSTER))
hdr_i, hdr = find_header(rows, "Callsign")
if hdr_i is None:
    raise SystemExit("Could not find header row in SASP Roster CSV")
# column map by header name
col = {}
for i, h in enumerate(hdr):
    h = h.strip().lower()
    if h == "callsign": col["callsign"] = i
    elif h == "name": col["name"] = i
    elif h == "rank": col["rank"] = i
    elif h == "join date": col["join"] = i
    elif "promo" in h: col["promo"] = i
    elif h == "discord": col["discord"] = i
    elif "activity" in h: col["activity"] = i
    elif "division" in h or "lead" in h: col["lead"] = i
    elif h == "notes": col["notes"] = i
# unlabeled col between rank and join = command detail -> position
def unlabeled_position_idx():
    for i, h in enumerate(hdr):
        if not h.strip() and i > col.get("rank", 0) and i < col.get("join", 99):
            return i
    return None
pos_idx = unlabeled_position_idx()

for row in rows[hdr_i + 1:]:
    callsign = cell(row, col.get("callsign"))
    name = cell(row, col.get("name"))
    rank = cell(row, col.get("rank"))
    join = parse_date(cell(row, col.get("join")))
    promo = parse_date(cell(row, col.get("promo")))
    discord = cell(row, col.get("discord"))
    activity = cell(row, col.get("activity"))
    lead = cell(row, col.get("lead"))
    # The 'Notes' label sits on the row above the header and data occasionally
    # spills one column right — take every non-empty cell from idx 12 onward.
    notes = " | ".join(c.strip() for c in row[12:] if c.strip())
    position = cell(row, pos_idx) if pos_idx is not None else ""
    if not any([callsign, name, rank, join, discord, activity, lead, notes]):
        continue
    subs = [s.strip() for s in re.split(r"[,;]", lead) if s.strip() and s.strip().lower() not in ("vacant", "n/a")]
    for s in subs:
        subdivisions[s] = None

    if not name or name.lower() == "vacant":
        if callsign:
            vacancies.append({
                "callsign": callsign, "rank": rank,
                "subdivision": ", ".join(subs), "kind": "officer",
            })
        continue

    if not callsign:
        warnings.append(f"Skipped (no callsign): {name} [{rank}]")
        continue
    rec = base_rec(name, "officer", "SASP Roster")
    rec.update({
        "callsign": callsign, "rank": rank, "position": position,
        "joinDate": join, "promoDate": promo, "discord": discord,
        "activity": activity, "notes": notes, "subdivisions": subs,
    })
    add_person(rec)

# ─── 2. Cadets roster ────────────────────────────────────────────────────────

rows = read_csv(os.path.join(DOWNLOADS, CADETS_CSV))
hdr_i, hdr = find_header(rows, "Callsign")
col = {}
for i, h in enumerate(hdr):
    h = h.strip().lower()
    if h == "callsign": col["callsign"] = i
    elif h == "name": col["name"] = i
    elif h == "rank": col["rank"] = i
    elif "training" in h and "date" in h: col["join"] = i
    elif h == "discord": col["discord"] = i
    elif h == "department": col["dept"] = i
    elif "activity" in h: col["activity"] = i
    elif h == "notes": col["notes"] = i

for row in rows[hdr_i + 1:]:
    callsign = cell(row, col.get("callsign"))
    name = cell(row, col.get("name"))
    rank = cell(row, col.get("rank"))
    join = parse_date(cell(row, col.get("join")))
    discord = cell(row, col.get("discord"))
    dept = cell(row, col.get("dept"))
    activity = cell(row, col.get("activity"))
    notes = " | ".join(c.strip() for c in row[10:] if c.strip())
    if not any([callsign, name, rank, join, discord, dept, activity, notes]):
        continue
    dept_clean = dept if dept and dept.lower() not in ("vacant", "n/a", "sasp") else ""
    subs = []  # cadets carry no subdivision memberships
    if not name or name.lower() == "vacant":
        if callsign:
            vacancies.append({"callsign": callsign, "rank": rank or "Cadet",
                              "subdivision": "Cadets", "kind": "cadet"})
        continue
    if not callsign:
        warnings.append(f"Skipped cadet (no callsign): {name} [{rank}]")
        continue
    rec = base_rec(name, "cadet", "SASP Cadets")
    rec.update({
        "callsign": callsign, "rank": rank or "Cadet", "position": dept,
        "joinDate": join, "discord": discord, "activity": activity,
        "notes": notes, "subdivisions": subs,
    })
    add_person(rec)

# ─── 3. Unit rosters ─────────────────────────────────────────────────────────
# Each unit CSV has a different column layout; we locate the header row by the
# 'Name' column and pull name / join date / rank / activity where present.

# Unit-sheet "Rank" columns are really role labels (Game Warden, Supervisor,
# BCSO Officer, AIR-1 LEAD…). Only these count as actual ranks — anything else
# is moved into the notes as a role tag instead of polluting the rank field.
KNOWN_RANKS = {
    "cadet", "trooper", "trooper ii", "senior trooper", "corporal",
    "sergeant", "lieutenant", "captain", "commander", "chief",
    "deputy chief", "assistant chief", "detective", "officer",
}

# Pre-scan: some unit sheets (e.g. MCD) embed badges as "Name (106)".
# A person listed without a badge in one sheet may have one in another,
# so collect every name that carries a badge anywhere before merging —
# otherwise early files would skip people later files identify.
badge_names = set()
for fname in UNIT_FILES:
    path = os.path.join(DOWNLOADS, fname)
    if not os.path.exists(path):
        continue
    rows = read_csv(path)
    hdr_i, hdr = find_header(rows, "Name")
    if hdr_i is None:
        continue
    name_i = next((i for i, h in enumerate(hdr) if h.strip().lower() == "name"), None)
    for row in rows[hdr_i + 1:]:
        raw = cell(row, name_i)
        m = re.search(r"\(([^()]+)\)\s*$", raw)
        if m:
            badge_names.add(norm_name(raw[:m.start()].strip()))

for fname, unit in UNIT_FILES.items():
    path = os.path.join(DOWNLOADS, fname)
    if not os.path.exists(path):
        warnings.append(f"Missing file: {fname}")
        continue
    subdivisions[unit] = None
    rows = read_csv(path)
    hdr_i, hdr = find_header(rows, "Name")
    if hdr_i is None:
        warnings.append(f"{fname}: no header row found — skipped")
        continue
    hmap = {}
    for i, h in enumerate(hdr):
        hl = h.strip().lower()
        if hl == "name": hmap["name"] = i
        elif hl == "join date": hmap["join"] = i
        elif hl == "rank": hmap.setdefault("rank", i)  # first Rank col
        elif "activity" in hl: hmap["activity"] = i
        elif hl == "department": hmap["dept"] = i
        elif hl == "notes": hmap["notes"] = i
        elif "certification date" in hl: hmap.setdefault("join", i)

    for row in rows[hdr_i + 1:]:
        name = cell(row, hmap.get("name"))
        if not name or name.lower() in ("vacant", "name"):
            continue
        # stop at fully empty trailing rows handled by name check above
        join = parse_date(cell(row, hmap.get("join")))
        rank = cell(row, hmap.get("rank"))
        activity = cell(row, hmap.get("activity"))
        dept = cell(row, hmap.get("dept"))
        notes = cell(row, hmap.get("notes"))
        # unit "Rank" columns hold role labels, not ranks — keep only real ranks
        if rank and rank.strip().lower() not in KNOWN_RANKS:
            notes = (notes + " | Role: " + rank.strip()).strip(" |") if notes else f"Role: {rank.strip()}"
            rank = ""
        # unit sheets embed the badge as "Name (106)" — extract it as callsign
        callsign = ""
        m = re.search(r"\(([^()]+)\)\s*$", name)
        if m:
            callsign = m.group(1).strip()
            name = name[:m.start()].strip()
        rec = base_rec(name, "officer", fname)
        rec.update({
            "callsign": callsign, "rank": rank, "joinDate": join,
            "activity": activity, "notes": notes, "department": dept,
            "subdivisions": [unit],
        })
        existed = norm_name(name) in people
        has_badge_somewhere = norm_name(name) in badge_names
        if not existed and not callsign and not has_badge_somewhere:
            warnings.append(f"Skipped (no callsign): {name} [{unit}]")
            continue
        p = add_person(rec)
        if p and not existed:
            p["_stub"] = True  # not in main roster -> file only, no login

# ─── 3b. Excluded subdivisions ───────────────────────────────────────────────
# Subdivisions that should never be created from the CSVs.
SKIP_SUBDIVISIONS = {"swa"}
for name in list(subdivisions):
    if name.strip().lower() in SKIP_SUBDIVISIONS:
        subdivisions.pop(name)
for p in people.values():
    p["subdivisions"] = [s for s in p.get("subdivisions", [])
                         if s.strip().lower() not in SKIP_SUBDIVISIONS]
for v in vacancies:
    v["subdivision"] = ", ".join(
        s.strip() for s in v["subdivision"].split(",")
        if s.strip() and s.strip().lower() not in SKIP_SUBDIVISIONS
    )
# cadets never hold subdivision memberships
for p in people.values():
    if p["kind"] == "cadet":
        p["subdivisions"] = []
# drop subdivisions left empty (e.g. "Cadets" once cadets stopped joining)
membered = {s for p in people.values() for s in p.get("subdivisions", [])}
for name in list(subdivisions):
    if name not in membered:
        subdivisions.pop(name)

# People with neither a join date nor a last-promotion date are not active
# personnel — drop them entirely (checked after all merges so a date filled
# in by a unit sheet still counts).
for key in [k for k, p in people.items() if not p.get("joinDate") and not p.get("promoDate")]:
    warnings.append(f"Dropped (no join/promo date): {people[key]['name']}")
    people.pop(key)

# ─── 4. Credentials & roles ──────────────────────────────────────────────────

def account_role(p):
    """Map roster rank/position to a user_profiles role.
    Chief -> admin; 'High Command' -> high_command (all except
    applications/blacklist); Lead Command track -> command (everything)."""
    rank = (p.get("rank") or "").strip().lower()
    pos = (p.get("position") or "").strip().lower()
    dept = (p.get("department") or "").strip().lower()
    if rank == "chief":
        return "admin"
    if "high command" in pos or "high command" in dept:
        return "high_command"
    if (rank in ("assistant chief", "deputy chief", "commander")
            or "lead command" in pos or "command" in pos or "command" in dept):
        return "command"
    # NCOs and above supervise — corporals can review PARs, log hours, etc.
    if rank in ("corporal", "sergeant", "lieutenant", "captain",
                "game warden", "undersherrif", "undersheriff"):
        return "supervisor"
    return "viewer"

used_emails = {}
for p in people.values():
    if p.get("_stub"):
        continue  # subdivision-only people get files, not logins
    name_parts = [w for w in re.split(r"\s+", p["name"]) if w]
    if len(name_parts) < 2:
        warnings.append(f"Single-name record skipped for login: {p['name']}")
        continue
    local = re.sub(r"[^a-z]", "", (name_parts[0] + name_parts[-1]).lower())
    email = f"{local}@{EMAIL_DOMAIN}"
    if email in used_emails:
        i = 2
        while f"{local}{i}@{EMAIL_DOMAIN}" in used_emails:
            i += 1
        local = f"{local}{i}"
        email = f"{local}@{EMAIL_DOMAIN}"
        warnings.append(f"Duplicate email resolved: {p['name']} -> {email}")
    used_emails[email] = p["name"]

    join_iso = p.get("joinDate")
    promo_iso = p.get("promoDate")
    if not join_iso:
        warnings.append(f"No join/training date for {p['name']} — login skipped")
        continue
    if not promo_iso:
        promo_iso = join_iso
        warnings.append(f"{p['name']}: no promo date — password uses join date twice")
    password = date_digits(join_iso) + date_digits(promo_iso)
    p["_uid"] = str(uuid.uuid4())
    p["_email"] = email
    p["_password"] = password
    p["_role"] = account_role(p)
    credentials.append({"name": p["name"], "email": email, "password": password, "role": p["_role"]})

# ─── 5. Emit SQL ─────────────────────────────────────────────────────────────

lines = []
A = lines.append
A("-- ═══════════════════════════════════════════════════════════════════════════")
A("-- SASP roster import — generated by scripts/build_roster_import.py")
A(f"-- Generated {datetime.now().strftime('%Y-%m-%d %H:%M')}")
A("-- Creates subdivisions, personnel, private fields, career events, cadet")
A("-- records, vacancies, and auth accounts (email + initial password).")
A("-- Safe to re-run: inserts use ON CONFLICT DO NOTHING / upserts.")
A("-- ═══════════════════════════════════════════════════════════════════════════")
A("")
A("begin;")
A("")

# subdivisions
A("-- ─── Subdivisions ───")
for name in subdivisions:
    sid = "sub-" + slug(name)
    A(f"insert into public.subdivisions (id, name, status) values ({sql_str(sid)}, {sql_str(name)}, 'Active') on conflict (id) do nothing;")
A("")

# personnel + private
A("-- ─── Personnel ───")
ALL_PIDS = []
ordered = sorted(people.values(), key=lambda p: (p["kind"] != "cadet", p["name"]))
for p in ordered:
    pid = ("cad-" if p["kind"] == "cadet" else "off-") + slug(p["callsign"] or p["name"])
    # ensure id uniqueness
    base = pid
    n = 2
    while any(q is not p and (("cad-" if q["kind"] == "cadet" else "off-") + slug(q["callsign"] or q["name"])) == pid for q in people.values()):
        pid = f"{base}-{n}"
        n += 1
    p["_pid"] = pid
    ALL_PIDS.append(pid)
    status = map_status(p.get("activity"), p["kind"])
    position = p.get("position") or p.get("department") or ""
    A(f"insert into public.personnel (id, kind, callsign, full_name, rank, position, join_date, status, supervisor_id, created_at, updated_at) values (")
    A(f"  {sql_str(pid)}, {sql_str(p['kind'])}, {sql_str(p['callsign'])}, {sql_str(p['name'])},")
    A(f"  {sql_str(p['rank'])}, {sql_str(position)}, {sql_str(p['joinDate']) if p['joinDate'] else 'null'},")
    A(f"  {sql_str(status)}, null, now(), now()")
    A(f") on conflict (id) do update set full_name = excluded.full_name, rank = excluded.rank, position = excluded.position, join_date = excluded.join_date, status = excluded.status, updated_at = now();")
    src = p.get("source") or ""
    extra = f"{p.get('department','')}".strip()
    notes = p.get("notes") or ""
    if extra and extra.upper() not in ("SASP",):
        notes = (f"Dept: {extra}\n" + notes).strip()
    A(f"insert into public.personnel_private (personnel_id, email, phone, discord_username, notes, source_notes, updated_at) values (")
    A(f"  {sql_str(pid)}, '', '', {sql_str(p['discord'])}, {sql_str(notes)}, {sql_str(src)}, now()")
    A(f") on conflict (personnel_id) do update set discord_username = excluded.discord_username, notes = excluded.notes, source_notes = excluded.source_notes, updated_at = now();")
A("")

# memberships
A("-- ─── Subdivision memberships ───")
for p in ordered:
    pid = p["_pid"]
    for sname in p["subdivisions"]:
        sid = "sub-" + slug(sname)
        mid = "mem-" + slug(pid + "-" + sname)
        started = p["joinDate"] or "current_date"
        A(f"insert into public.subdivision_memberships (id, subdivision_id, personnel_id, role, started_on, ended_on, notes) values (")
        A(f"  {sql_str(mid)}, {sql_str(sid)}, {sql_str(pid)}, 'Member', {sql_str(started) if p['joinDate'] else 'current_date'}, null, ''")
        A(f") on conflict (id) do nothing;")
A("")

# career events
A("-- ─── Career events ───")
for p in ordered:
    pid = p["_pid"]
    if p["joinDate"]:
        title = "Cadet appointment" if p["kind"] == "cadet" else "Commissioned / appointed"
        A(f"insert into public.career_events (id, personnel_id, type, event_date, title, description, authority, created_by, created_at) values (")
        A(f"  {sql_str('evt-' + pid + '-appt')}, {sql_str(pid)}, 'appointment', {sql_str(p['joinDate'])},")
        A(f"  {sql_str(title)}, {sql_str('Initial record created from ' + (p.get('source') or 'roster import') + '.')}, 'Roster import', null, now()")
        A(f") on conflict (id) do nothing;")
    if p["promoDate"]:
        A(f"insert into public.career_events (id, personnel_id, type, event_date, title, description, new_detail, authority, created_by, created_at) values (")
        A(f"  {sql_str('evt-' + pid + '-promo')}, {sql_str(pid)}, 'promotion', {sql_str(p['promoDate'])},")
        A(f"  {sql_str('Promoted to ' + (p['rank'] or 'current rank'))}, '', {sql_str(p['rank'])}, 'Roster import', null, now()")
        A(f") on conflict (id) do nothing;")
A("")

# cadet records
A("-- ─── Cadet records ───")
for p in ordered:
    if p["kind"] != "cadet":
        continue
    pid = p["_pid"]
    A(f"insert into public.cadet_records (id, personnel_id, fto_id, started_on, progress, graduation_date, graduated) values (")
    A(f"  {sql_str('cr-' + pid)}, {sql_str(pid)}, null, {sql_str(p['joinDate']) if p['joinDate'] else 'null'}, null, null, false")
    A(f") on conflict (id) do nothing;")
A("")

# vacancies
A("-- ─── Vacant positions ───")
for v in vacancies:
    vid = "vac-" + slug(v["kind"] + "-" + v["callsign"])
    A(f"insert into public.vacant_positions (id, callsign, rank, subdivision, status, notes) values (")
    A(f"  {sql_str(vid)}, {sql_str(v['callsign'])}, {sql_str(v['rank'])}, {sql_str(v['subdivision'])}, 'Vacant', {sql_str(v['kind'])}")
    A(f") on conflict (id) do nothing;")
A("")

# auth users + profiles
A("-- ─── Auth accounts & profiles ───")
A("-- Passwords are the documented initial credentials; users can change them")
A("-- after first login. See scripts/import_report.txt for the full list.")
for p in ordered:
    if "_uid" not in p:
        continue
    uid = p["_uid"]
    email = p["_email"]
    pw = p["_password"]
    A(f"insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,")
    A(f"  raw_app_meta_data, raw_user_meta_data, created_at, updated_at,")
    A(f"  confirmation_token, email_change, email_change_token_new, recovery_token)")
    A(f"values ('00000000-0000-0000-0000-000000000000', '{uid}', 'authenticated', 'authenticated',")
    A(f"  {sql_str(email)}, crypt({sql_str(pw)}, gen_salt('bf')), now(),")
    A(f"  '{{\"provider\":\"email\",\"providers\":[\"email\"]}}'::jsonb, '{{}}'::jsonb, now(), now(), '', '', '', '')")
    A(f"on conflict (id) do nothing;")
    A(f"insert into auth.identities (id, user_id, provider_id, identity_data, provider, last_sign_in_at, created_at, updated_at)")
    A(f"values (gen_random_uuid(), '{uid}', '{uid}',")
    A(f"  jsonb_build_object('sub', '{uid}', 'email', {sql_str(email)}), 'email', now(), now(), now())")
    A(f"on conflict do nothing;")
    A(f"insert into public.user_profiles (user_id, display_name, role, personnel_id, created_at) values (")
    A(f"  '{uid}', {sql_str(p['name'])}, {sql_str(p.get('_role', 'viewer'))}, {sql_str(p['_pid'])}, now()")
    A(f") on conflict (user_id) do update set display_name = excluded.display_name, role = excluded.role, personnel_id = excluded.personnel_id;")
A("")
A("commit;")

sql_path = os.path.join(OUT_DIR, "supabase_roster_import.sql")
with open(sql_path, "w", encoding="utf-8") as f:
    f.write("\n".join(lines))

# ─── reset script: wipe imported roster + no-callsign stubs, then re-run import ───
# Single self-contained DO block — no helper table (the SQL editor does not
# preserve temp tables between statements, and a permanent helper table can be
# left behind or missing if a previous run failed partway). Module tables are
# touched via to_regclass-guarded dynamic SQL so missing v2 tables can't abort
# the whole reset.
R = []
R.append("-- supabase_reset_roster.sql")
R.append("-- Removes every personnel record created by supabase_roster_import.sql,")
R.append("-- any personnel record with no callsign, their auth accounts, and")
R.append("-- imported vacant slots. Re-run supabase_roster_import.sql afterwards")
R.append("-- to rebuild the roster fresh from the CSVs. Manually created records")
R.append("-- (non off-/cad- import ids) are NOT touched.")
R.append("-- Self-contained: one DO block, no helper tables, safe to paste whole.")
R.append("")
pid_list = ALL_PIDS + [p for p in EXTRA_RESET_PIDS if p not in ALL_PIDS]
arr = ",\n    ".join(sql_str(pid) for pid in pid_list)
R.append("do $$")
R.append("declare")
R.append("  pids text[] := array[")
R.append(f"    {arr}")
R.append("  ];")
R.append("begin")
R.append("  -- also catch roster personnel with no callsign (stub records)")
R.append("  pids := pids || coalesce((")
R.append("    select array_agg(id) from public.personnel")
R.append("    where callsign = '' and kind = 'officer'), '{}'::text[]);")
R.append("")
R.append("  -- null out non-cascading references first")
R.append("  update public.personnel set supervisor_id = null")
R.append("  where supervisor_id = any(pids);")
R.append("")
R.append("  if to_regclass('public.training_records') is not null then")
R.append("    execute 'update public.training_records set instructor_id = null where instructor_id = any($1)' using pids;")
R.append("  end if;")
R.append("  if to_regclass('public.cadet_records') is not null then")
R.append("    execute 'update public.cadet_records set fto_id = null where fto_id = any($1)' using pids;")
R.append("  end if;")
R.append("  if to_regclass('public.disciplinary_records') is not null then")
R.append("    execute 'delete from public.disciplinary_records where personnel_id = any($1)' using pids;")
R.append("  end if;")
R.append("  if to_regclass('public.personnel_action_requests') is not null then")
R.append("    execute 'delete from public.personnel_action_requests where subject_id = any($1)' using pids;")
R.append("  end if;")
R.append("")
R.append("  -- personnel delete cascades: private fields, memberships, career events,")
R.append("  -- cadet records, documents, training, PAR-linked module rows, FTO,")
R.append("  -- trainee queue, separation events, certifications, performance,")
R.append("  -- LOA history, HR notes, access grants")
R.append("  delete from public.personnel where id = any(pids);")
R.append("end $$;")
R.append("")
R.append("-- vacant slots created by the importer")
R.append("delete from public.vacant_positions")
R.append("where id like 'vac-officer-%' or id like 'vac-cadet-%';")
R.append("")
R.append("-- auth accounts + profiles for @sasp17th.com roster logins")
R.append("delete from auth.users where email like '%@sasp17th.com';")
R.append("")
R.append("-- Next step: re-run supabase_roster_import.sql to rebuild from the CSVs.")

reset_path = os.path.join(OUT_DIR, "supabase_reset_roster.sql")
with open(reset_path, "w", encoding="utf-8") as f:
    f.write("\n".join(R))

# report
rep = ["# Roster import report", "",
       f"People imported: {len(ordered)} ({sum(1 for p in ordered if p['kind']=='cadet')} cadets, {sum(1 for p in ordered if p['kind']=='officer')} officers)",
       f"Subdivision-only records (file, no login): {sum(1 for p in ordered if p.get('_stub'))}",
       f"Vacant slots: {len(vacancies)}",
       f"Login accounts: {len(credentials)}", "",
       "## Credentials (email : password)", ""]
for c in sorted(credentials, key=lambda x: x["name"].lower()):
    rep.append(f"{c['name']}  ->  {c['email']} : {c['password']}   (role: {c['role']})")
rep += ["", "## Warnings", ""]
rep += [f"- {w}" for w in warnings] or ["- none"]

rep_path = os.path.join(OUT_DIR, "scripts", "import_report.txt")
with open(rep_path, "w", encoding="utf-8") as f:
    f.write("\n".join(rep))

print(f"Wrote {sql_path}")
print(f"Wrote {rep_path}")
print(f"people={len(ordered)} vacancies={len(vacancies)} accounts={len(credentials)} warnings={len(warnings)}")

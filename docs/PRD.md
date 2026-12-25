# AttendWise — Product Requirements Document (PRD)

## 1. Purpose
AttendWise is an open-source, multi-college attendance tracker for students.
Students configure their own college, rules, working days and timetable; the
app marks daily attendance in seconds and computes **duration-weighted**
attendance, subject-wise stats, status (safe / warning / defaulter), recovery
requirements and projections.

## 2. Non-goals (MVP)
- No official college integration; AttendWise is student-maintained and says so.
- No cloud accounts/sync yet (local-first; sync path documented).
- No Android Play Store packaging yet (architecture keeps the engine reusable).

## 3. Users
College/university students from any institution, any department, any grading
policy. Mobile-first (phones), desktop-friendly.

## 4. Core Requirements (mapped to spec sections)
| ID | Requirement | Spec | Priority |
|---|---|---|---|
| R1 | Guided onboarding: profile, rules, working days, timings | §4 | P0 |
| R2 | Subject CRUD with type/color/duration; archive-safe delete | §4.5 | P0 |
| R3 | Weekly timetable with effective dates + overlap validation | §4.6 | P0 |
| R4 | Fast daily marking: present/absent/unmarked, drafts, confirmations | §5 | P0 |
| R5 | Duration-weighted engine; hours/periods/sessions modes; partial | §5.3–5.4 | P0 |
| R6 | Working days, special working days, holidays, cancellations | §6 | P0 |
| R7 | Centralized calc service; per-subject + overall; configurable status | §7 | P0 |
| R8 | Recovery calculator (session-aware) + projections | §7.5–7.6 | P0 |
| R9 | Dashboard, subject pages, history calendar, analytics, settings | §8 | P0 |
| R10 | CSV/JSON export, backup/restore, drafts | §10 | P1 |
| R11 | Local profiles with data isolation; delete with confirm | §11 | P1 |
| R12 | Open-source repo hygiene, tests, PWA, prod build | §12,18,19 | P0 |

## 5. Key Business Rules
1. Attended % = attendedUnits / conductedUnits × 100, never a naive session count.
2. Cancelled/unconducted sessions are excluded from the denominator.
3. Unmarked sessions are *pending* — excluded from % and surfaced as warnings.
4. Status: ≥ min ⇒ Safe; ≥ defaulter ⇒ Warning; < defaulter ⇒ Defaulter
   (thresholds configurable per student).
5. Timetable edits never mutate stored attendance records (snapshots).
6. A special working day affects exactly one date.
7. Recovery: smallest integer/sequence of future units achieving target;
   reports feasibility within remaining scheduled sessions.

## 6. Acceptance Criteria
See spec §21/§22; verified by `npm test` (Scenarios A–L) and manual workflow
checks documented in TASKS.md.

## 7. Risks
- IndexedDB unavailable (private mode) → detect and warn; export often.
- Students misconfiguring thresholds → defaults 75/75/65 with explanation.
- Time zones/DST → all dates stored as local `YYYY-MM-DD`, minutes-of-day for
  times; no Date arithmetic across DST boundaries in the engine.

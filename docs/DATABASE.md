# AttendWise — Database Design (IndexedDB / Dexie)

Logical schema (physical store: IndexedDB via Dexie, one DB per browser).
Every tenant-owned table carries `profileId`; all queries are scoped by the
active profile (data isolation, Test L).

```
profiles            id (uuid, PK), name, college, university, course,
                    department, semester, academicYear, section, createdAt

policies            id, profileId (idx), unitMode: hours|periods|sessions,
                    minPercent, warningPercent, defaulterPercent,
                    periodLengthMinutes, overallMethod: total_units|avg_subjects,
                    allowPartial

subjects            id, profileId (idx), name, code?, type: lecture|practical|
                    tutorial|seminar|other, color, defaultDurationMinutes,
                    teacher?, archived: bool, createdAt

timetable_entries   id, profileId (idx), dayOfWeek: 0..6 (Mon=0), startMin,
                    endMin, subjectId (idx), effectiveFrom: 'YYYY-MM-DD',
                    effectiveTo?: 'YYYY-MM-DD', label?
                    -- template only; effective dates support semester changes

calendar_events     id, profileId (idx), date: 'YYYY-MM-DD' (idx),
                    kind: weekly_holiday|special_working_day|public_holiday|
                    college_holiday|exam|vacation|note, note?,
                    timetableId?  -- for special days with custom timetable

session_cancellations id, profileId (idx), date (idx), subjectId?, startMin,
                    endMin, reason?  -- excludes one session, not the whole day

attendance_records  id, profileId (idx), date (idx), subjectId (idx),
                    subjectNameSnapshot, startMin, endMin, durationMinutes,
                    attendedMinutes, status: present|absent|partial|unmarked,
                    cancelled: bool, updatedAt, editedCount, auditLog: [{at, from, to}]
                    -- UNIQUE-ish guard: (profileId, date, subjectId, startMin)

settings            key (PK), value  -- theme, notifications prefs, app meta
```

## Integrity rules enforced
1. Records snapshot date/subject/duration ⇒ timetable edits don't change
   history (Test K).
2. Cancelled sessions are stored with `cancelled = true` and excluded from
   conducted units (Test F).
3. Unmarked = no record (or `unmarked`) ⇒ pending, never counted (Test G).
4. Special working days are single-date rows; the weekly pattern is untouched
   (Test E).
5. Duplicate marking prevented by the unique composite key + upsert semantics.
6. Migrations are forward-only Dexie `version().stores()` steps (reproducible).

## Backup / restore
JSON export of all profile-scoped tables (versioned envelope); import replaces
or merges with explicit user confirmation. CSV export for reports.

## Future cloud schema
Same entities as Postgres tables with `profile_id` → `users.id`, row-level
security per user, `updated_at` for sync conflicts.

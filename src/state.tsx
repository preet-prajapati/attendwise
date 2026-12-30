/**
 * Global app state: active profile + all its data, plus mutation helpers that
 * persist via Dexie and refresh state. Single source of truth for pages.
 */
import React, { createContext, useContext, useCallback, useEffect, useState } from 'react';
import {
  db, loadProfileData, getActiveProfileId, setActiveProfileId,
  saveRecord, createProfile, deleteProfileCascade,
  type ProfileData, type AppConfig,
} from './core/db';
import type {
  AttendanceRecord, CalendarEvent, Policy, Profile, SessionCancellation,
  StatusLevel, Subject, TimetableEntry, Weekday,
} from './core/types';
import { uid } from './core/types';
import { overallAttendance, statusFor, subjectBreakdown } from './core/engine';

export interface DraftEntry {
  status: AttendanceRecord['status'];
  attendedMinutes: number;
  cancelled?: boolean;
}

interface AppState {
  ready: boolean;
  data: ProfileData | null;
  profiles: Profile[];
  calendar: CalendarConfigShape | null;
  reload: () => Promise<void>;
  switchProfile: (id: string) => void;
  // mutations
  addSubject: (s: Omit<Subject, 'id' | 'profileId' | 'createdAt' | 'archived'>) => Promise<string>; // resolves to the new id (v0.3: CSV import needs it)
  updateSubject: (id: string, patch: Partial<Subject>) => Promise<void>;
  deleteSubject: (id: string) => Promise<void>; // archives; records untouched
  addTimetableEntry: (e: Omit<TimetableEntry, 'id' | 'profileId'>) => Promise<void>;
  updateTimetableEntry: (id: string, patch: Partial<TimetableEntry>) => Promise<void>;
  deleteTimetableEntry: (id: string) => Promise<void>;
  addEvent: (e: Omit<CalendarEvent, 'id' | 'profileId'>) => Promise<void>;
  deleteEvent: (id: string) => Promise<void>;
  addCancellation: (c: Omit<SessionCancellation, 'id' | 'profileId'>) => Promise<void>;
  deleteCancellation: (id: string) => Promise<void>;
  updatePolicy: (patch: Partial<Policy>) => Promise<void>;
  updateProfile: (patch: Partial<Profile>) => Promise<void>;
  updateConfig: (patch: Partial<AppConfig>) => Promise<void>;
  markSession: (input: MarkInput, recordId?: string) => Promise<void>;
  deleteProfile: () => Promise<void>;
  // draft (localStorage) per date
  draft: Record<string, Record<string, DraftEntry>>;
  setDraft: (date: string, key: string, entry: DraftEntry) => void;
  clearDraft: (date: string) => void;
  // theme
  theme: 'light' | 'dark' | 'amoled';
  setTheme: (t: 'light' | 'dark' | 'amoled') => void;
}

export interface MarkInput {
  date: string;
  subjectId: string;
  subjectNameSnapshot: string;
  startMin: number;
  endMin: number;
  durationMinutes: number;
  attendedMinutes: number;
  status: AttendanceRecord['status'];
  cancelled: boolean;
}

interface CalendarConfigShape {
  termEnd?: string;
  workingDays: Weekday[];
  timetable: TimetableEntry[];
  events: CalendarEvent[];
  cancellations: SessionCancellation[];
  subjects: Subject[];
  collegeOpenMin: number;
  collegeCloseMin: number;
}

const Ctx = createContext<AppState | null>(null);

export function useApp(): AppState {
  const v = useContext(Ctx);
  if (!v) throw new Error('useApp outside provider');
  return v;
}

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [ready, setReady] = useState(false);
  const [profiles, setProfiles] = useState<Profile[]>([]);
  const [data, setData] = useState<ProfileData | null>(null);
  const [draft, setDraftState] = useState<Record<string, Record<string, Record<string, DraftEntry>>>>({});
  const [theme, setThemeState] = useState<'light' | 'dark' | 'amoled'>(() => {
    const saved = localStorage.getItem('attendwise.theme');
    if (saved === 'amoled' || saved === 'light' || saved === 'dark') return saved;
    return matchMedia?.('(prefers-color-scheme: dark)')?.matches ? 'dark' : 'light';
  });

  useEffect(() => {
    document.documentElement.dataset.theme = theme==='amoled'?'dark':theme;
    document.documentElement.dataset.amoled = String(theme==='amoled');
    localStorage.setItem('attendwise.theme', theme);
  }, [theme]);

  const reload = useCallback(async () => {
    if (!db) { setReady(true); return; }
    const all = await db.profiles.toArray();
    setProfiles(all);
    const activeId = getActiveProfileId();
    if (activeId && all.some((p) => p.id === activeId)) {
      const d = await loadProfileData(activeId);
      setData(d);
      const key = `attendwise.drafts.${activeId}`;
      try { setDraftState(JSON.parse(localStorage.getItem(key) ?? '{}')); } catch { setDraftState({}); }
    } else {
      setData(null);
    }
    setReady(true);
  }, []);

  useEffect(() => { void reload(); }, [reload]);

  const requireData = (): ProfileData => {
    if (!data) throw new Error('No active profile');
    return data;
  };

  const mutate = useCallback(async (fn: () => Promise<void>) => {
    await fn();
    await reload();
  }, [reload]);

  const saveDrafts = (next: Record<string, Record<string, Record<string, DraftEntry>>>) => {
    setDraftState(next);
    if (data) {
      localStorage.setItem(`attendwise.drafts.${data.profile.id}`, JSON.stringify(next));
    }
  };

  const state: AppState = {
    ready,
    data,
    profiles,
    calendar: data ? {
      termEnd: data.config.termEnd,
      workingDays: data.config.workingDays,
      timetable: data.timetable,
      events: data.events,
      cancellations: data.cancellations,
      subjects: data.subjects,
      collegeOpenMin: data.config.collegeOpenMin,
      collegeCloseMin: data.config.collegeCloseMin,
    } : null,
    reload,
    switchProfile: (id) => { setActiveProfileId(id); void reload(); },
    addSubject: async (s) => {
      const id = uid();
      await mutate(async () => {
        await db.subjects.add({
          ...s,
          id,
          profileId: requireData().profile.id,
          archived: false,
          createdAt: new Date().toISOString(),
        } as Subject);
      });
      return id;
    },
    updateSubject: (id, patch) => mutate(async () => {
      await db.subjects.update(id, patch);
      // keep snapshot names in sync for future sessions only (history keeps its own snapshot)
    }),
    deleteSubject: (id) => mutate(async () => {
      // SAFE delete: archive instead of removing; history records are snapshots
      await db.subjects.update(id, { archived: true });
    }),
    addTimetableEntry: (e) => mutate(async () => {
      await db.timetable.add({ ...e, id: uid(), profileId: requireData().profile.id } as TimetableEntry);
    }),
    updateTimetableEntry: (id, patch) => mutate(async () => {
      await db.timetable.update(id, patch);
    }),
    deleteTimetableEntry: (id) => mutate(async () => {
      await db.timetable.delete(id);
    }),
    addEvent: (e) => mutate(async () => {
      await db.events.add({ ...e, id: uid(), profileId: requireData().profile.id } as CalendarEvent);
    }),
    deleteEvent: (id) => mutate(async () => {
      await db.events.delete(id);
    }),
    addCancellation: (c) => mutate(async () => {
      await db.cancellations.add({ ...c, id: uid(), profileId: requireData().profile.id } as SessionCancellation);
    }),
    deleteCancellation: (id) => mutate(async () => {
      await db.cancellations.delete(id);
    }),
    updatePolicy: (patch) => mutate(async () => {
      const d = requireData();
      await db.policies.where('profileId').equals(d.profile.id).modify(patch);
    }),
    updateProfile: (patch) => mutate(async () => {
      await db.profiles.update(requireData().profile.id, patch);
    }),
    updateConfig: (patch) => mutate(async () => {
      const d = requireData();
      await db.configs.update(d.config.profileId, patch);
    }),
    markSession: (input, recordId) => mutate(async () => {
      await saveRecord(
        requireData().profile.id,
        { ...input, id: recordId } as Omit<AttendanceRecord, 'id' | 'updatedAt' | 'editedCount' | 'audit'> & { id?: string },
      );
    }),
    deleteProfile: async () => {
      const d = requireData();
      await deleteProfileCascade(d.profile.id);
      localStorage.removeItem('attendwise.drafts.'+d.profile.id);
      localStorage.removeItem('attendwise.group.'+d.profile.id);
      setActiveProfileId(null);
      await reload();
    },
    draft: data ? (draft[data.profile.id] ?? {}) : {},
    setDraft: (date, key, entry) => {
      if (!data) return;
      const pid = data.profile.id;
      const next = { ...(draft[pid] ?? {}) };
      next[date] = { ...(next[date] ?? {}), [key]: entry };
      saveDrafts({ ...draft, [pid]: next });
    },
    clearDraft: (date) => {
      if (!data) return;
      const pid = data.profile.id;
      const next = { ...(draft[pid] ?? {}) };
      delete next[date];
      saveDrafts({ ...draft, [pid]: next });
    },
    theme,
    setTheme: setThemeState,
  };

  return <Ctx.Provider value={state}>{children}</Ctx.Provider>;
}

/** Derived helpers shared by pages. */
export function useDerived() {
  const { data } = useApp();
  if (!data) return null;
  const totals = overallAttendance(data.records, data.policy, data.subjects);
  const status: StatusLevel = statusFor(totals.percent, data.policy);
  const subjectTotals = subjectBreakdown(data.records, data.policy, data.subjects);
  return { totals, status, subjectTotals, data };
}

export { createProfile, uid };
export type { ProfileData };

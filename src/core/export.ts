/** Data export / import / backup. JSON = full backup, CSV = flat report. */
import { Capacitor } from '@capacitor/core';
import type {
  AttendanceRecord, CalendarConfig, Policy, Profile, Subject,
  TimetableEntry, CalendarEvent, SessionCancellation,
} from './types';
import type { AppConfig } from './db';
import type { ProfileData } from './db';

export interface BackupFile {
  app: 'attendwise';
  version: 1;
  exportedAt: string;
  profile: Profile;
  policy: Policy;
  config: AppConfig;
  subjects: Subject[];
  timetable: TimetableEntry[];
  events: CalendarEvent[];
  cancellations: SessionCancellation[];
  records: AttendanceRecord[];
}

export function buildBackup(d: ProfileData): BackupFile {
  return {
    app: 'attendwise',
    version: 1,
    exportedAt: new Date().toISOString(),
    profile: d.profile,
    policy: d.policy,
    config: d.config,
    subjects: d.subjects,
    timetable: d.timetable,
    events: d.events,
    cancellations: d.cancellations,
    records: d.rawRecords ?? d.records,
  };
}

export function download(filename: string, content: string, mime = 'application/json'): void {
  if(Capacitor.isNativePlatform()){
    void (async()=>{
      const { Filesystem, Directory, Encoding } = await import('@capacitor/filesystem');
      const { Share } = await import('@capacitor/share');
      const path = filename.replace(/[^a-z0-9_.-]/gi,'_');
      const {uri} = await Filesystem.writeFile({path,directory:Directory.Cache,data:content,encoding:Encoding.UTF8});
      await Share.share({title:'Export '+path,files:[uri],dialogTitle:'Save or share this file'});
    })().catch(()=>window.alert('Export was cancelled or unavailable.'));
    return;
  }
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export function exportJSON(d: ProfileData): void {
  download(`attendwise-backup-${d.profile.id}.json`, JSON.stringify(buildBackup(d), null, 2));
}

const csvCell = (v: unknown): string => {
  const s = String(v ?? '');
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

/** Flat per-record CSV: one row per marked session (spec §8.3 report). */
export function exportCSV(records: AttendanceRecord[]): void {
  const header = ['date', 'subject', 'start_min', 'end_min', 'duration_min',
    'status', 'attended_min', 'cancelled', 'edited_count'];
  const lines = [header.join(',')];
  for (const r of [...records].sort((a, b) => a.date.localeCompare(b.date) || a.startMin - b.startMin)) {
    lines.push([
      r.date, csvCell(r.subjectNameSnapshot), r.startMin, r.endMin, r.durationMinutes,
      r.balance ? 'opening '+r.balance.attended+'/'+r.balance.conducted : r.status, r.attendedMinutes, r.cancelled ? 'yes' : 'no', r.editedCount,
    ].join(','));
  }
  download('attendwise-attendance.csv', lines.join('\n'), 'text/csv');
}

export interface ImportResult {
  ok: boolean;
  error?: string;
  summary?: string;
}

/** Validate + restore a backup into the database under a NEW profile id. */
export async function importBackup(
  json: string,
  save: (backup: BackupFile) => Promise<void>,
): Promise<ImportResult> {
  let data: BackupFile;
  try {
    data = JSON.parse(json);
  } catch {
    return { ok: false, error: 'File is not valid JSON.' };
  }
  if (data.app !== 'attendwise' || data.version !== 1 || !data.profile || !data.policy) {
    return { ok: false, error: 'Not an AttendWise backup file (or unsupported version).' };
  }
  if (!Array.isArray(data.records) || !Array.isArray(data.subjects) ||
      !Array.isArray(data.timetable) || !Array.isArray(data.events) ||
      !Array.isArray(data.cancellations)) {
    return { ok: false, error: 'Backup file is missing required sections.' };
  }
  try {
    await save(data);
  } catch (error) {
    return { ok: false, error: 'Restore failed. ' + (error as Error).message };
  }
  return { ok: true, summary: `Restored ${data.records.length} attendance records, ${data.subjects.length} subjects.` };
}

/** Printable report text (used by window.print in History). */
export function reportText(d: ProfileData, totalsPercent: number | null): string {
  const p = d.profile;
  return [
    `AttendWise Attendance Report`,
    `Student: ${p.name}${p.college ? ` — ${p.college}` : ''}`,
    `Generated: ${new Date().toLocaleString()}`,
    `Overall: ${totalsPercent === null ? 'no data' : totalsPercent.toFixed(2) + '%'}`,
    ``,
    ...d.records.map((r) =>
      `${r.date}  ${r.subjectNameSnapshot}  ${r.status}${r.cancelled ? ' (cancelled)' : ''}  ${r.attendedMinutes}/${r.durationMinutes} min`),
  ].join('\n');
}

export type { CalendarConfig };

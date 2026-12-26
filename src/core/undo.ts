/**
 * Tiny session-scoped undo stack for attendance edits (v0.5). Entries capture
 * enough state to restore the previous record (or delete one that didn't
 * exist before). In-memory only by design: undo is a safety net for fat
 * fingers, not a history system — the audit fields on each record are that.
 */
export interface UndoEntry {
  label: string;
  restore: () => Promise<void> | void;
}

export class UndoStack {
  private stack: UndoEntry[] = [];

  constructor(private readonly limit = 20) {}

  push(label: string, restore: () => Promise<void> | void): void {
    this.stack.push({ label, restore });
    if (this.stack.length > this.limit) this.stack.shift();
  }

  peek(): UndoEntry | undefined {
    return this.stack[this.stack.length - 1];
  }

  async pop(): Promise<UndoEntry | undefined> {
    const entry = this.stack.pop();
    if (entry) await entry.restore();
    return entry;
  }

  clear(): void {
    this.stack.length = 0;
  }

  get size(): number {
    return this.stack.length;
  }
}

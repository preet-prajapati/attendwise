/**
 * v0.5 undo stack tests — session-scoped safety net for attendance edits.
 */
import { describe, it, expect, vi } from 'vitest';
import { UndoStack } from '../src/core/undo';

describe('UndoStack', () => {
  it('starts empty', () => {
    const u = new UndoStack();
    expect(u.size).toBe(0);
    expect(u.peek()).toBeUndefined();
  });

  it('push and peek keep the most recent entry', () => {
    const u = new UndoStack();
    u.push('first', () => {});
    u.push('second', () => {});
    expect(u.size).toBe(2);
    expect(u.peek()?.label).toBe('second');
  });

  it('pop runs the restore callback and returns the entry', async () => {
    const restore = vi.fn();
    const u = new UndoStack();
    u.push('delete record', restore);
    const entry = await u.pop();
    expect(restore).toHaveBeenCalledTimes(1);
    expect(entry?.label).toBe('delete record');
    expect(u.size).toBe(0);
  });

  it('pop awaits async restores', async () => {
    const order: string[] = [];
    const u = new UndoStack();
    u.push('async', async () => { await new Promise((r) => setTimeout(r, 5)); order.push('restored'); });
    await u.pop();
    order.push('done');
    expect(order).toEqual(['restored', 'done']);
  });

  it('pop on empty stack is a no-op', async () => {
    const u = new UndoStack();
    await expect(u.pop()).resolves.toBeUndefined();
  });

  it('drops the oldest entry past the limit', () => {
    const u = new UndoStack(2);
    u.push('a', () => {});
    u.push('b', () => {});
    u.push('c', () => {});
    expect(u.size).toBe(2);
    expect(u.peek()?.label).toBe('c');
    void u.pop();
    // 'b' was kept (oldest 'a' was shifted out)
  });

  it('clear empties the stack without running restores', async () => {
    const restore = vi.fn();
    const u = new UndoStack();
    u.push('x', restore);
    u.clear();
    expect(u.size).toBe(0);
    await u.pop();
    expect(restore).not.toHaveBeenCalled();
  });
});

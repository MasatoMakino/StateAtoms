import type { Atom } from "./Atom.js";

/**
 * Changes from one history state to the next, as flat
 * `atom, valueFrom, value` triples to keep memory per entry small.
 */
type HistoryEntry = readonly unknown[];

const EMPTY_HISTORY_ENTRY: HistoryEntry = [];

/**
 * The undo and redo stack of one container.
 */
export class History {
  /**
   * Entry i holds the changes from history state i - 1 to state i. Entry 0
   * is never read, because undo cannot move before state 0.
   */
  private _entries: HistoryEntry[] = [];

  private _index = -1;

  private _isStarted = false;

  /**
   * Values at the current history state of the atoms written since then.
   */
  private readonly _pendingChanges = new Map<Atom<unknown>, unknown>();

  /**
   * Nesting depth of running history operations.
   * Only the outermost operation calls onMove.
   */
  private _operationDepth = 0;

  private readonly _maxHistory: number;
  private readonly _onMove: () => void;

  /**
   * @param onMove - Called after the history index or the history length
   * changes
   */
  constructor(maxHistory: number, onMove: () => void) {
    this._maxHistory = maxHistory;
    this._onMove = onMove;
  }

  // The index cannot answer this: reset() sets it to -1 while listeners run.
  get isStarted(): boolean {
    return this._isStarted;
  }

  get canUndo(): boolean {
    return this._index > 0;
  }

  get canRedo(): boolean {
    return this._index < this._entries.length - 1;
  }

  /**
   * Records the first entry. Later calls do nothing.
   */
  start(): void {
    if (this._isStarted) {
      return;
    }
    this._isStarted = true;
    this.add();
  }

  record(atom: Atom<unknown>, valueFrom: unknown): void {
    if (!this._pendingChanges.has(atom)) {
      this._pendingChanges.set(atom, valueFrom);
    }
  }

  add(): void {
    this.track(() => {
      this._index++;
      this._entries.length = this._index;
      this._entries.push(this._index === 0 ? EMPTY_HISTORY_ENTRY : this.collectPendingChanges());
      this._pendingChanges.clear();
      if (this._entries.length > this._maxHistory) {
        this._entries.shift();
        this._index--;
        this._entries[0] = EMPTY_HISTORY_ENTRY;
      }
    });
  }

  undo(): void {
    if (!this.canUndo) {
      return;
    }
    this.track(() => {
      const changes = this._entries[this._index];
      this._index--;
      this.restore(changes, "valueFrom");
    });
  }

  redo(): void {
    if (!this.canRedo) {
      return;
    }
    this.track(() => {
      this._index++;
      this.restore(this._entries[this._index], "value");
    });
  }

  /**
   * Clears the history, runs `apply`, and records the result as the first
   * entry.
   */
  reset(apply: () => void): void {
    this.track(() => {
      this._entries = [];
      this._index = -1;
      apply();
      this.add();
    });
  }

  /**
   * Runs a history operation and calls onMove once when the history index or
   * the history length differs after the outermost operation.
   */
  private track(operation: () => void): void {
    const index = this._index;
    const length = this._entries.length;
    this._operationDepth++;
    try {
      operation();
    } finally {
      // Restore the depth when a change listener throws, so later operations
      // still call onMove. The exception propagates to the caller.
      this._operationDepth--;
    }
    if (this._operationDepth === 0 && (index !== this._index || length !== this._entries.length)) {
      this._onMove();
    }
  }

  private collectPendingChanges(): HistoryEntry {
    if (this._pendingChanges.size === 0) {
      return EMPTY_HISTORY_ENTRY;
    }
    const changes: unknown[] = [];
    for (const [atom, valueFrom] of this._pendingChanges) {
      const value = atom.value;
      if (value !== valueFrom) {
        changes.push(atom, valueFrom, value);
      }
    }
    // An array that push() fills retains spare capacity.
    return changes.slice();
  }

  /**
   * Reverts the pending changes, then applies one history entry.
   *
   * @param changes - The history entry to apply
   * @param side - `valueFrom` to undo the entry, `value` to redo it
   */
  private restore(changes: HistoryEntry, side: "valueFrom" | "value"): void {
    // Merge into one target per atom, so each atom emits at most one change.
    const pending = this._pendingChanges;
    const offset = side === "valueFrom" ? 1 : 2;
    for (let i = 0; i < changes.length; i += 3) {
      pending.set(changes[i] as Atom<unknown>, changes[i + offset]);
    }
    // Listeners can add or clear pending changes during the writes.
    const atoms = [...pending.keys()];
    const targets = [...pending.values()];
    for (let i = 0; i < atoms.length; i++) {
      atoms[i].value = targets[i];
    }
    // Keep only the atoms that a listener changed. Otherwise, each further undo
    // writes the atoms of every earlier undo again.
    // forEach() allocates no array per entry.
    pending.forEach((value, atom) => {
      if (atom.value === value) {
        pending.delete(atom);
      }
    });
  }
}

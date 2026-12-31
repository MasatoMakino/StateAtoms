import type EventEmitter from "eventemitter3";
import { Atom } from "./Atom.js";
import type { AtomEventArgs } from "./AtomEventArgs.js";
import type { AtomEvents } from "./AtomEvents.js";
import { AtomNode } from "./AtomNode.js";
import { History } from "./History.js";
import { InitValidationHelper } from "./utils/InitValidationHelper.js";

/**
 * Configuration options for AtomContainer instances.
 *
 * @since 0.1.0
 */
export type AtomContainerOptionsModern = {
  /**
   * Whether to exclude this container from `toObject()` and `toJson()` output.
   *
   * A parent container restores this container through `fromObject()`,
   * `fromJson()`, and `load()`, and records it in history for `undo()`
   * and `redo()`. Use this for temporary state that the server does not need,
   * such as screen transition state. This option is not a security feature.
   *
   * @default false
   */
  skipSerialization?: boolean;

  /**
   * Whether to enable undo and redo with manual history management.
   *
   * To limit memory use, set `{ maxHistory }`. The container keeps at most
   * `maxHistory` history snapshots, including the initial state. `true` sets
   * no limit.
   * When a new snapshot exceeds the limit, the container discards the oldest
   * snapshot. The history index and length keep their values. In that case,
   * the container does not emit `historyChange`.
   *
   * @default false
   */
  useHistory?: boolean | { maxHistory: number };
};

/**
 * Legacy configuration options for AtomContainer instances.
 *
 * @deprecated Use `AtomContainerOptionsModern` instead.
 * @since 0.1.0
 */
export type AtomContainerOptionsLegacy = {
  /**
   * Whether to exclude this container from serialization operations.
   *
   * @deprecated Use `skipSerialization` instead.
   * @default false
   */
  isSkipSerialization?: boolean;

  /**
   * Whether to enable undo and redo with manual history management.
   *
   * @default false
   */
  useHistory?: boolean;
};

/**
 * Configuration options for AtomContainer instances. Accepts
 * `AtomContainerOptionsModern` and the deprecated `AtomContainerOptionsLegacy`.
 *
 * @since 0.1.0
 */
export type AtomContainerOptions = AtomContainerOptionsModern | AtomContainerOptionsLegacy;

/**
 * Holds Atoms and AtomContainers as members and re-emits their
 * `beforeChange`, `change`, and `addHistory` events unchanged. It serializes
 * and restores member values, and provides undo and redo when history is
 * enabled.
 *
 * A subclass must call `connectMemberAtoms()` in its constructor after it
 * initializes every member. Members can come from class fields or from
 * constructor parameters, so the base class cannot detect when they are
 * ready. Before that call, operations such as `fromObject()` warn once
 * through `console.warn`.
 *
 * Public methods such as `fromObject()` are operations for callers. Do not
 * override them to change their behavior. To normalize input, normalize it
 * before you call the method.
 *
 * @template DataType - The type of data this container holds when serialized
 * @template EventTypes - The type of events this container can emit. The
 *   default is `AtomEvents<unknown>`, because members emit events with
 *   different value types. For type safety, annotate the handler argument,
 *   such as `AtomEventArgs<string>`, or pass a custom `EventTypes`.
 *
 * @example
 * ```typescript
 * class UserContainer extends AtomContainer<{name: string, age: number}> {
 *   name = new Atom("John");
 *   age = new Atom(30);
 *
 *   constructor() {
 *     super();
 *     this.connectMemberAtoms(); // Required after adding member atoms
 *
 *     this.on("change", (args: AtomEventArgs<string>) => {
 *       if (args.from === this.name) {
 *         console.log(`Name changed: ${args.value.toUpperCase()}`);
 *       }
 *     });
 *   }
 * }
 * ```
 *
 * @example
 * ```typescript
 * // Constructor parameter pattern
 * class ParamContainer extends AtomContainer<{name: string}> {
 *   private name: Atom<string>;
 *   constructor(initialName: string) {
 *     super();
 *     this.name = new Atom(initialName);
 *     this.connectMemberAtoms(); // Required after member initialization
 *   }
 * }
 * ```
 *
 * @since 0.1.0
 * @see {@link AtomContainerOptions} for configuration options
 */
export class AtomContainer<
  DataType = unknown,
  EventTypes extends AtomEvents<unknown> = AtomEvents<unknown>,
> extends AtomNode<EventTypes | AtomEvents<unknown>> {
  /**
   * Determines whether a parent container excludes this container from
   * `toObject()` and `toJson()` output. Restore and history include it.
   *
   * @default false
   * @see {@link AtomContainerOptionsModern.skipSerialization}
   */
  readonly skipSerialization: boolean;

  private readonly _history: History | undefined;

  private readonly _initValidator = new InitValidationHelper(this.constructor.name);

  private _childContainerKeys: string[] | undefined;

  /**
   * @throws {RangeError} If `maxHistory` is not a positive integer or
   * `Infinity`
   */
  constructor(options?: AtomContainerOptionsModern);

  /**
   * @deprecated Use the constructor with `AtomContainerOptionsModern` instead.
   */
  constructor(options?: AtomContainerOptionsLegacy);

  constructor(options?: AtomContainerOptions) {
    super();
    this.skipSerialization =
      (options as AtomContainerOptionsModern)?.skipSerialization ??
      (options as AtomContainerOptionsLegacy)?.isSkipSerialization ??
      false;
    const useHistory = options?.useHistory ?? false;
    const maxHistory = typeof useHistory === "object" ? useHistory.maxHistory : Infinity;
    if (maxHistory !== Infinity && !(Number.isInteger(maxHistory) && maxHistory >= 1)) {
      throw new RangeError(`maxHistory must be a positive integer or Infinity: ${maxHistory}`);
    }
    this._history =
      useHistory === false
        ? undefined
        : new History(maxHistory, () => {
            this.emit("historyChange");
          });
  }

  /**
   * @deprecated Use `skipSerialization` instead.
   */
  get isSkipSerialization(): boolean {
    return this.skipSerialization;
  }

  /**
   * Registers every Atom and AtomContainer member so that the container
   * re-emits their events, then records the initial history entry if history
   * is enabled. Call it in the constructor after you initialize every member.
   * Later calls do not register a member twice or add another initial entry.
   *
   * Without this call, member events do not reach the container, so history
   * records no member changes. Operations such as `fromObject()` warn once.
   *
   * @since 0.2.0
   *
   * @example
   * ```typescript
   * class MyContainer extends AtomContainer {
   *   myAtom = new Atom("initial");
   *
   *   constructor() {
   *     super();
   *     this.connectMemberAtoms(); // Required - must be called after member atoms are added
   *   }
   * }
   * ```
   */
  public connectMemberAtoms(): void {
    this._initValidator.markInitialized();
    this.addMembers();
    this._childContainerKeys = this.findChildContainerKeys();
    this.initHistory();
  }

  private findChildContainerKeys(): string[] {
    return Object.keys(this).filter(
      (key) => (this as Record<string, unknown>)[key] instanceof AtomContainer,
    );
  }

  /**
   * @deprecated Use `connectMemberAtoms()` instead.
   */
  protected init() {
    this.connectMemberAtoms();
  }

  /**
   * Links every Atom and AtomContainer member to this container, so that the
   * container re-emits their events.
   */
  protected addMembers() {
    this.linkMembers(
      Object.values(this).filter(
        (value) => value instanceof Atom || value instanceof AtomContainer,
      ),
    );
  }

  /**
   * Records the initial history entry if history is enabled. Later calls do
   * nothing.
   */
  protected initHistory() {
    this._history?.start();
  }

  override emit<T extends EventEmitter.EventNames<EventTypes | AtomEvents<unknown>>>(
    event: T,
    ...args: EventEmitter.EventArgs<EventTypes | AtomEvents<unknown>, T>
  ): boolean {
    if (event === "addHistory" && this._history?.isStarted) {
      this.addHistory();
    }
    return super.emit(event, ...args);
  }

  protected override dispatchChange<T>(
    event: "beforeChange" | "change",
    from: Atom<T>,
    value: T,
    valueFrom: T,
    args?: AtomEventArgs<T>,
  ): AtomEventArgs<T> | undefined {
    if (event === "beforeChange") {
      // Record before the write, so a listener that throws or writes again
      // cannot hide a change from history.
      this._history?.record(from as Atom<unknown>, valueFrom);
    }
    return super.dispatchChange(event, from, value, valueFrom, args);
  }

  /**
   * Adds the current state to the history stack. The container calls this
   * method when it receives `addHistory`.
   *
   * The snapshot records the atoms written since the last `addHistory()`,
   * `undo()`, or `redo()` call, including members marked with
   * skipSerialization at every nesting level. Its memory use and time grow
   * with the number of written atoms, not with the number of members. A call
   * without changes still adds a snapshot. The snapshot holds references to
   * atom values, not copies.
   * When the history exceeds `maxHistory`, this method discards the oldest
   * snapshot.
   */
  public addHistory() {
    this._initValidator.validateInitialized("addHistory");
    this._history?.add();
  }

  /**
   * Returns whether `undo()` can restore a previous state. It reads the
   * history position on each call.
   *
   * @returns `false` when history tracking is disabled or no previous state exists
   *
   * @since 0.2.3
   */
  public canUndo(): boolean {
    return this._history?.canUndo ?? false;
  }

  /**
   * Returns whether `redo()` can restore a next state. It reads the history
   * position on each call.
   *
   * @returns `false` when history tracking is disabled or no next state exists
   *
   * @since 0.2.3
   */
  public canRedo(): boolean {
    return this._history?.canRedo ?? false;
  }

  /**
   * Restores the previous history state. Does nothing when `canUndo()`
   * returns `false`.
   * It also reverts changes that `addHistory()` has not recorded. The restore
   * includes atoms and containers marked with skipSerialization.
   * It sets atom values directly and does not call `fromObject()`. Each
   * restored atom emits at most one `change`.
   */
  public undo() {
    this._initValidator.validateInitialized("undo");
    this._history?.undo();
  }

  /**
   * Restores the next history state. Does nothing when `canRedo()` returns
   * `false`.
   * It also reverts changes that `addHistory()` has not recorded. The restore
   * includes atoms and containers marked with skipSerialization.
   * It sets atom values directly and does not call `fromObject()`. Each
   * restored atom emits at most one `change`.
   */
  public redo() {
    this._initValidator.validateInitialized("redo");
    this._history?.redo();
  }

  /**
   * Copies the values of the Atom and AtomContainer members to a plain
   * object. It excludes members marked with skipSerialization.
   * History snapshots do not use this method.
   */
  toObject(): DataType {
    const obj = {} as Record<string, unknown>;
    for (const key of Object.keys(this)) {
      const member = (this as Record<string, unknown>)[key];
      if (member instanceof Atom) {
        if (!member.skipSerialization) {
          obj[key] = member.value;
        }
      } else if (member instanceof AtomContainer && !member.skipSerialization) {
        obj[key] = member.toObject();
      }
    }
    return obj as DataType;
  }

  /**
   * Returns the result of `toObject()` as a JSON string.
   */
  toJson(): string {
    const obj = this.toObject();
    return JSON.stringify(obj);
  }

  /**
   * Restores the values of Atoms and AtomContainers from a plain object.
   * It updates only existing atoms and containers, and ignores unknown keys.
   * It does not check value types at run time.
   * Keys absent from obj leave their atoms unchanged, at every nesting level.
   * A key that holds undefined assigns undefined to its atom. The parameter
   * type rejects `undefined` for an atom or a nested container whose type
   * excludes it only when your tsconfig enables `exactOptionalPropertyTypes`.
   * An atom, including ObjectAtom, receives the whole value for its key.
   * It also restores members marked with skipSerialization.
   * It never writes class fields that are not Atoms or AtomContainers.
   *
   * @throws {TypeError} If obj is `undefined` or `null`, or if a key of a
   * nested container holds `undefined` or `null`. It runs this check on the
   * whole input before it writes any atom. This error leaves every atom
   * unchanged.
   */
  fromObject(obj: Partial<DataType>): void {
    this._initValidator.validateInitialized("fromObject");
    this.assertRestorable(obj, []);
    this.applyObject(obj as object);
  }

  private assertRestorable(obj: unknown, path: string[]): void {
    if (obj === undefined || obj === null) {
      const target = path.length === 0 ? "The input" : `The value for "${path.join(".")}"`;
      throw new TypeError(`${target} is ${obj}. A container needs an object.`);
    }
    const keys = this._childContainerKeys ?? this.findChildContainerKeys();
    for (const key of keys) {
      const value = (obj as Record<string, unknown>)[key];
      // Only an undefined value needs the own-property check, which allocates.
      if (value === undefined && Object.getOwnPropertyDescriptor(obj, key) === undefined) {
        continue;
      }
      const member = (this as Record<string, unknown>)[key];
      if (member instanceof AtomContainer) {
        path.push(key);
        member.assertRestorable(value, path);
        path.pop();
      }
    }
  }

  private applyObject(obj: object): void {
    // A listener can change obj during the writes.
    const keys = Object.keys(obj);
    const values = Object.values(obj);
    for (let i = 0; i < keys.length; i++) {
      const member = (this as Record<string, unknown>)[keys[i]];
      if (member instanceof Atom) {
        member.value = values[i];
      } else if (member instanceof AtomContainer) {
        member._initValidator.validateInitialized("fromObject");
        member.applyObject(values[i]);
      }
    }
  }

  /**
   * Parses `json` and restores it with the same rules as `fromObject()`.
   *
   * @throws {SyntaxError} If the JSON string is invalid
   */
  fromJson(json: string): void {
    this._initValidator.validateInitialized("fromJson");
    const jsonObj = JSON.parse(json);
    this.fromObject(jsonObj);
  }

  /**
   * Restores obj with the same rules as `fromObject()`. If history tracking
   * is enabled, it clears the history and records the loaded state as the
   * first history entry.
   * Emits historyChange once when the history index or length differs from
   * the state before the call.
   *
   * @throws {TypeError} On the same input as `fromObject()`. This error leaves
   * every atom and the history unchanged.
   */
  load(obj: Partial<DataType>) {
    this._initValidator.validateInitialized("load");
    this.assertRestorable(obj, []);
    if (this._history === undefined) {
      this.applyObject(obj as object);
      return;
    }
    this._history.reset(() => this.applyObject(obj as object));
  }

  /**
   * Disposes this container and its members at every nesting level to
   * prevent memory leaks. Discard the container after `dispose()`.
   *
   * The container owns its members. `dispose()` also disposes each member
   * `Atom` and `AtomContainer`, including members marked with
   * `skipSerialization`. It removes every listener on this container,
   * and the link to a parent container.
   *
   * A shared member loses the links to its other containers and the listeners
   * of UI code.
   * This is the designed behavior.
   *
   * `dispose()` reaches only the members that the container holds when you
   * call it. The container does not support replacing a member atom. If you
   * replace one, call `dispose()` on the old atom before the assignment and
   * `connectMemberAtoms()` after it.
   *
   * @since 0.3.1
   */
  override dispose(): void {
    for (const value of Object.values(this)) {
      if (value instanceof Atom || value instanceof AtomContainer) {
        value.dispose();
      }
    }
    super.dispose();
  }
}

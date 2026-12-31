import EventEmitter from "eventemitter3";
import type { Atom } from "./Atom.js";
import type { AtomEventArgs } from "./AtomEventArgs.js";

type Names<E extends EventEmitter.ValidEventTypes> = EventEmitter.EventNames<E>;
type Args<E extends EventEmitter.ValidEventTypes> = EventEmitter.EventArgs<E, Names<E>>;

const NO_OWNERS: readonly AtomNode[] = [];

/**
 * Shared base of Atom and AtomContainer. It links a member to the containers
 * that hold it, and passes the events of the member to them.
 */
export abstract class AtomNode<
  EventTypes extends EventEmitter.ValidEventTypes = EventEmitter.ValidEventTypes,
> extends EventEmitter<EventTypes> {
  // A link costs one reference per member. A listener for each event costs
  // three listener objects per member.
  private _owners: readonly AtomNode[] = NO_OWNERS;

  /**
   * Links the members to this container. A member that has the link keeps it.
   */
  protected linkMembers(members: readonly AtomNode[]): void {
    // Members that have one owner share this array.
    const owners = [this as unknown as AtomNode];
    for (const member of members) {
      if (member._owners.length === 0) {
        member._owners = owners;
      } else if (!member._owners.includes(owners[0])) {
        member._owners = [...member._owners, owners[0]];
      }
    }
  }

  /**
   * Emits an event. For `beforeChange`, `change`, and `addHistory`, the
   * containers that hold this member emit the event first.
   */
  override emit<T extends EventEmitter.EventNames<EventTypes>>(
    event: T,
    ...args: EventEmitter.EventArgs<EventTypes, T>
  ): boolean {
    let isHandled = false;
    if (event === "beforeChange" || event === "change" || event === "addHistory") {
      for (const owner of this._owners) {
        isHandled = owner.emit(event, ...args) || isHandled;
      }
    }
    return super.emit(event, ...args) || isHandled;
  }

  /**
   * Emits `beforeChange` or `change` of an atom, first on the containers that
   * hold this member, and then on this member.
   *
   * @param args - The event arguments, if a container created them
   * @returns The event arguments, or `undefined` if no listener needed them
   */
  protected dispatchChange<T>(
    event: "beforeChange" | "change",
    from: Atom<T>,
    value: T,
    valueFrom: T,
    args?: AtomEventArgs<T>,
  ): AtomEventArgs<T> | undefined {
    const owners = this._owners;
    for (let i = 0; i < owners.length; i++) {
      args = owners[i].dispatchChange(event, from, value, valueFrom, args);
    }
    if (args === undefined && this.listenerCount(event as Names<EventTypes>) > 0) {
      args = { from, value, valueFrom };
    }
    if (args !== undefined) {
      super.emit(event as Names<EventTypes>, ...([args] as Args<EventTypes>));
    }
    return args;
  }

  /**
   * Removes every listener on this member and every link to the containers
   * that hold it, to prevent memory leaks.
   *
   * Listeners of UI code are removed too, and other containers that share this
   * member stop receiving its events. This is the designed behavior. Discard
   * the member after `dispose()`.
   *
   * @since 0.3.1
   */
  dispose(): void {
    this.removeAllListeners();
    this._owners = NO_OWNERS;
  }
}

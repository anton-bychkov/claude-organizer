import type { MementoLike } from "./types";
import { KeyedStore } from "./keyedStore";
import { SetStore } from "./setStore";
import { NameStore } from "./nameStore";
import { PinStore } from "./pinStore";

export class EmojiStore extends KeyedStore {
  constructor(memento: MementoLike) { super(memento, "sessionEmojis"); }
}
export class ColorStore extends KeyedStore {
  constructor(memento: MementoLike) { super(memento, "sessionColors"); }
}
export class GroupStore extends KeyedStore {
  constructor(memento: MementoLike) { super(memento, "sessionGroups"); }
}
export class ArchiveStore extends SetStore {
  constructor(memento: MementoLike) { super(memento, "archivedSessions"); }
}
/** Group names created explicitly (New Group), so they show even while empty. */
export class GroupListStore extends SetStore {
  constructor(memento: MementoLike) { super(memento, "customGroups"); }
}

/** All per-session stores, passed together to the tree and commands. */
export interface SessionStores {
  pins: PinStore;
  names: NameStore;
  emojis: EmojiStore;
  colors: ColorStore;
  groups: GroupStore;
  groupList: GroupListStore;
  archive: ArchiveStore;
}

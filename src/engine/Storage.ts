/**
 * localStorage wrapper that never throws: private browsing, disabled storage, quota errors and
 * sandboxed iframes all fall back to an in-memory map for the session.
 */
const PREFIX = 'frostdrift.v1.';
const memory = new Map<string, string>();
let usable: boolean | null = null;

const canUse = (): boolean => {
  if (usable !== null) return usable;
  try {
    const k = `${PREFIX}__probe`;
    window.localStorage.setItem(k, '1');
    window.localStorage.removeItem(k);
    usable = true;
  } catch {
    usable = false;
  }
  return usable;
};

export const Storage = {
  getRaw(key: string): string | null {
    const k = PREFIX + key;
    if (canUse()) {
      try {
        return window.localStorage.getItem(k);
      } catch {
        /* fall through */
      }
    }
    return memory.get(k) ?? null;
  },

  setRaw(key: string, value: string): boolean {
    const k = PREFIX + key;
    memory.set(k, value);
    if (!canUse()) return false;
    try {
      window.localStorage.setItem(k, value);
      return true;
    } catch {
      return false; // quota exceeded etc. — the in-memory copy still works this session
    }
  },

  get<T>(key: string, fallback: T): T {
    const raw = this.getRaw(key);
    if (raw === null) return fallback;
    try {
      return JSON.parse(raw) as T;
    } catch {
      return fallback;
    }
  },

  set(key: string, value: unknown): boolean {
    try {
      return this.setRaw(key, JSON.stringify(value));
    } catch {
      return false;
    }
  },

  remove(key: string): void {
    const k = PREFIX + key;
    memory.delete(k);
    if (canUse()) {
      try {
        window.localStorage.removeItem(k);
      } catch {
        /* ignore */
      }
    }
  },
};

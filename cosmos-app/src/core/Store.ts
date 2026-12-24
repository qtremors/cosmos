export interface Store<T> {
    get: () => T;
    set: (value: T) => void;
    subscribe: (listener: () => void) => () => void;
}

const same = (a: unknown, b: unknown): boolean => {
    if (Object.is(a, b)) return true;
    if (typeof a !== 'object' || typeof b !== 'object' || !a || !b) return false;
    const left = Object.entries(a), right = b as Record<string, unknown>;
    return left.length === Object.keys(right).length && left.every(([key, value]) => Object.is(value, right[key]));
};

/**
 * A value that changes many times a second. Only the parts of the interface that show it are drawn again, and only when
 * it has really changed, so that readings do not take time from the 3D view.
 */
export function createStore<T>(initial: T): Store<T> {
    let current = initial;
    const listeners = new Set<() => void>();
    return {
        get: () => current,
        set: value => {
            if (same(current, value)) return;
            current = value;
            for (const listener of listeners) listener();
        },
        subscribe: listener => { listeners.add(listener); return () => { listeners.delete(listener); }; },
    };
}

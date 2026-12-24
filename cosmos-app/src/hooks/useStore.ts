import { useSyncExternalStore } from 'react';
import type { Store } from '../core/Store';

/** Follow a store. The component is drawn again when its value changes. */
export const useStore = <T,>(store: Store<T>): T => useSyncExternalStore(store.subscribe, store.get);

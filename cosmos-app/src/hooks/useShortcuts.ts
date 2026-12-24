import { useEffect, useRef } from 'react';

/**
 * Keys that work wherever the focus is, except while typing. Keys that fly the camera belong to the scene.
 * Names are those of `KeyboardEvent.key`, in lower case.
 */
export function useShortcuts(actions: Record<string, () => void>): void {
    const latest = useRef(actions);
    useEffect(() => { latest.current = actions; });
    useEffect(() => {
        const press = (event: KeyboardEvent) => {
            const { target, key, repeat } = event;
            if (event.defaultPrevented || repeat || event.altKey || event.metaKey || event.ctrlKey) return;
            if (target instanceof HTMLElement && target.closest('input, textarea, select, [contenteditable="true"]')) return;
            // A focused button keeps the keys that press it.
            if (key === ' ' && target instanceof HTMLElement && target.closest('button, a, summary')) return;
            const action = latest.current[key.toLowerCase()];
            if (!action) return;
            event.preventDefault();
            action();
        };
        window.addEventListener('keydown', press);
        return () => window.removeEventListener('keydown', press);
    }, []);
}

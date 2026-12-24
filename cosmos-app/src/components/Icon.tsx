const PATHS = {
    explore: 'M10.5 4a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13ZM15.3 15.3 20 20',
    moments: 'M5 6h14v13H5zM5 10h14M9 4v4M15 4v4',
    jet: 'M12 3c2 2.5 2.5 5 2.5 8l6 4v2l-6-1.5L14 19l2 1.5V22l-4-1-4 1v-1.5L10 19l-.5-3.5L3.5 17v-2l6-4c0-3 .5-5.5 2.5-8Z',
    settings: 'M4 7h9M17 7h3M4 17h3M11 17h9M13 4.500v5M7 14.500v5',
    help: 'M9.3 9.200a2.8 2.8 0 1 1 4 2.600c-.9.4-1.3 1-1.3 2M12 16.700v.2M12 3.500a8.5 8.5 0 1 0 0 17 8.5 8.5 0 0 0 0-17Z',
    close: 'M6 6l12 12M18 6 6 18',
    play: 'M8 5.500v13l11-6.500z',
    pause: 'M8 5.500v13M16 5.500v13',
    slower: 'M12 6.500v11L4.5 12zM20 6.500v11L12.5 12z',
    faster: 'M12 6.500v11l7.5-5.500zM4 6.500v11l7.5-5.500z',
    chevron: 'M7 10l5 5 5-5',
    skip: 'M6 6.500v11l8.5-5.500zM17.5 6.500v11',
    leave: 'M10 5H5v14h5M10 12h10M16 8l4 4-4 4',
} as const;
export type IconName = keyof typeof PATHS;

/** Drawn with the colour of the text around it. Always decorative: buttons carry their own names. */
export const Icon = ({ name, filled = false }: { name: IconName; filled?: boolean }) => (
    <svg className={`icon${filled ? ' is-filled' : ''}`} viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d={PATHS[name]} /></svg>
);

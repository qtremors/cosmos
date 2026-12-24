export const TIME_PRESETS = {
    REALTIME: 1,
    MIN_1: 60,
    MIN_30: 1800,
    HOUR_1: 3600,
    HOUR_6: 21600,
    HOUR_12: 43200,
    DAY_1: 86400,
    WEEK_1: 604800,
    MONTH_1: 2629800,
    YEAR_1: 31557600,
    MAX_SPEED: 130406400, // Pluto (slowest) completes orbit in 1 min
};

/** Speeds of time from slowest to fastest, with the names they go by. */
export const SPEEDS: readonly { label: string; value: number }[] = [
    { label: 'Real time', value: TIME_PRESETS.REALTIME },
    { label: '1 min/s', value: TIME_PRESETS.MIN_1 },
    { label: '30 min/s', value: TIME_PRESETS.MIN_30 },
    { label: '1 hour/s', value: TIME_PRESETS.HOUR_1 },
    { label: '6 hours/s', value: TIME_PRESETS.HOUR_6 },
    { label: '12 hours/s', value: TIME_PRESETS.HOUR_12 },
    { label: '1 day/s', value: TIME_PRESETS.DAY_1 },
    { label: '1 week/s', value: TIME_PRESETS.WEEK_1 },
    { label: '1 month/s', value: TIME_PRESETS.MONTH_1 },
    { label: '1 year/s', value: TIME_PRESETS.YEAR_1 },
    { label: '4 years/s', value: TIME_PRESETS.MAX_SPEED },
];

/** The next speed in a direction, keeping the direction of time. */
export function stepSpeed(scale: number, by: 1 | -1): number {
    const size = Math.abs(scale), index = SPEEDS.findIndex(({ value }) => value === size);
    const next = SPEEDS[Math.min(SPEEDS.length - 1, Math.max(0, (index < 0 ? 0 : index) + by))].value;
    return scale < 0 ? -next : next;
}

export const isSpeed = (scale: number): boolean => SPEEDS.some(({ value }) => value === Math.abs(scale));

/** What a speed is called, such as "1 day/s back". */
export function speedName(scale: number): string {
    const name = SPEEDS.find(({ value }) => value === Math.abs(scale))?.label ?? `${Math.abs(scale).toLocaleString('en')}×`;
    return scale < 0 ? `${name} back` : name;
}

/** Default simulation speed. */
export const DEFAULT_TIME_SCALE = 1;
export const MIN_DATE = '1900-01-01';
export const MAX_DATE = '2100-01-01';

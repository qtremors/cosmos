const number = (value: number, digits = 0) => value.toLocaleString('en', { maximumFractionDigits: digits });
const LIGHT_KM_S = 299792.458;

/** A distance a person can read at a glance: "384,400 km", "1.41 billion km". */
export function formatDistance(km: number): string {
    if (!Number.isFinite(km)) return '–';
    if (km >= 9.4607e12 / 2) return `${number(km / 9.4607e12, 2)} light-years`;
    if (km >= 1e9) return `${number(km / 1e9, 2)} billion km`;
    if (km >= 1e6) return `${number(km / 1e6, km < 1e7 ? 2 : 1)} million km`;
    return `${number(km, km < 10 ? 2 : 0)} km`;
}

/** How long light takes over a distance: "8 min 19 s". */
export function formatLightTime(km: number): string {
    const seconds = km / LIGHT_KM_S;
    if (seconds < 1) return `${number(seconds, 2)} s`;
    if (seconds < 60) return `${number(seconds, 1)} s`;
    if (seconds < 3600) return `${Math.floor(seconds / 60)} min ${Math.round(seconds % 60)} s`;
    return `${Math.floor(seconds / 3600)} h ${Math.floor(seconds % 3600 / 60)} min`;
}

/** Days for short periods and years for long ones: "27.3 days", "29.5 years". */
export function formatPeriod(days: number): string {
    if (days < 2) return `${number(days * 24, 1)} hours`;
    if (days < 800) return `${number(days, 1)} days`;
    return `${number(days / 365.25, 1)} years`;
}

export function formatSpeed(kmS: number): string {
    if (kmS >= LIGHT_KM_S * 0.01) return `${number(kmS / LIGHT_KM_S, 2)}× light speed`;
    return `${number(kmS, kmS < 100 ? 2 : 0)} km/s`;
}

const DATE = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
const LONG_DATE = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
export const formatDate = (date: string | number, long = false): string => (long ? LONG_DATE : DATE).format(new Date(date));
/** Hours, minutes and seconds in UTC. */
export const formatTime = (date: string): string => date.slice(11, 19);

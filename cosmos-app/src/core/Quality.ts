export const QUALITY_PRESETS = {
    low: { label: 'Low', shadowSize: 512, shadows: false, asteroids: 1500, stars: 5000, skySize: 512, raySteps: 48, bloom: false, fineDetail: false, mapWidth: 2048, anisotropy: 1, pixelRatio: 1 },
    medium: { label: 'Medium', shadowSize: 512, shadows: true, asteroids: 4000, stars: 14000, skySize: 1024, raySteps: 96, bloom: true, fineDetail: true, mapWidth: 4096, anisotropy: 4, pixelRatio: 1 },
    high: { label: 'High', shadowSize: 1024, shadows: true, asteroids: 8000, stars: 24000, skySize: 1024, raySteps: 150, bloom: true, fineDetail: true, mapWidth: 4096, anisotropy: 8, pixelRatio: 1.5 },
} as const;

export type QualityLevel = keyof typeof QUALITY_PRESETS;

export function getSavedQuality(): QualityLevel {
    try {
        const saved = localStorage.getItem('cosmos-quality');
        if (saved === 'low' || saved === 'medium' || saved === 'high') return saved;
    } catch { /* Storage can be unavailable in private/restricted contexts. */ }
    return 'medium';
}

export function saveQuality(quality: QualityLevel): void {
    try { localStorage.setItem('cosmos-quality', quality); } catch { /* Session settings still work. */ }
}

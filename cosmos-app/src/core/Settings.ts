import type { SceneSettings } from './SceneController';

/** What the settings panel changes. Time and the jet have controls of their own. */
export type Settings = Pick<SceneSettings, 'quality' | 'adaptive' | 'autoExposure' | 'darkSideFill' | 'showOrbits' | 'showLabels' | 'fiction' | 'diagnostics'>;

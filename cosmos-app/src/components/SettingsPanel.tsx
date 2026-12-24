import type { Settings } from '../core/Settings';
import { QUALITY_PRESETS, type QualityLevel } from '../core/Quality';
import { Panel } from './Panel';
import { Switch } from './Switch';

interface Props {
    settings: Settings;
    onChange: (settings: Partial<Settings>) => void;
    onClose: () => void;
}

/** What the picture looks like. Time has its own bar, and keys their own panel. */
export function SettingsPanel({ settings, onChange, onClose }: Props) {
    const { quality, adaptive, autoExposure, darkSideFill, showOrbits, showLabels, fiction, diagnostics } = settings;
    return <Panel id="settings-panel" title="Settings" onClose={onClose}>
        <section className="group" aria-label="Picture"><h3>Picture</h3>
            <div className="row"><span>Quality</span>
                <div className="segments" role="group" aria-label="Graphics quality">{(Object.keys(QUALITY_PRESETS) as QualityLevel[]).map(level => (
                    <button type="button" key={level} aria-pressed={quality === level} onClick={() => onChange({ quality: level })}>{QUALITY_PRESETS[level].label}</button>
                ))}</div>
            </div>
            <Switch name="Adaptive resolution" note="Draws fewer pixels when motion would be uneven, and all of them again when there is time." on={adaptive} onChange={value => onChange({ adaptive: value })} />
            <Switch name="Automatic exposure" note="Brightens worlds far from the Sun, as eyes would." on={autoExposure} onChange={value => onChange({ autoExposure: value })} />
            <label className="row"><span>Light on night sides <output>{Math.round(darkSideFill * 100)}%</output></span>
                <input type="range" min="0" max="1" step="0.05" value={darkSideFill} aria-label="Dark-side fill light" onChange={event => onChange({ darkSideFill: Number(event.target.value) })} />
            </label>
        </section>
        <section className="group" aria-label="Scene"><h3>Scene</h3>
            <Switch name="Names" note="Of worlds in view. Press L to switch." on={showLabels} onChange={value => onChange({ showLabels: value })} />
            <Switch name="Orbit guides" note="The paths of planets and moons." on={showOrbits} onChange={value => onChange({ showOrbits: value })} />
            <Switch name="Fictional extras" note="Quantumania, Arishem, Explorer, The Kyln, Alien X and the Black Hole. Without them the view is purely astronomical." on={fiction} onChange={value => onChange({ fiction: value })} />
        </section>
        <section className="group" aria-label="For developers"><h3>For developers</h3>
            <Switch name="Performance measurements" note="Frame times and memory on this device, with a report to download." on={diagnostics} onChange={value => onChange({ diagnostics: value })} />
        </section>
    </Panel>;
}

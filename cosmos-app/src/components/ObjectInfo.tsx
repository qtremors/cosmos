import { BODY_DATA } from '../core/BodyData';
import { EntityCategory, type EntityInfo } from '../core/Entity';
import { useState } from 'react';
import { PanelToggle } from './PanelToggle';

export function ObjectInfo({ entity, onClose, onView }: { entity: EntityInfo; onClose: () => void; onView: (wide: boolean) => void }) {
    const [collapsed, setCollapsed] = useState(false);
    const data = BODY_DATA[entity.label];
    const precise = ['Sun', 'Mercury', 'Venus', 'Earth', 'Mars', 'Jupiter', 'Saturn', 'Uranus', 'Neptune', 'Pluto', 'Moon', 'Io', 'Europa', 'Ganymede', 'Callisto'].includes(entity.label);
    return <section className={`object-info${collapsed ? ' is-collapsed' : ''}`} data-ui aria-labelledby="object-info-title">
        <div className="panel-header"><h2 id="object-info-title">{entity.label}</h2><div className="panel-actions"><PanelToggle name="object information" collapsed={collapsed} controls="object-info-content" onToggle={() => setCollapsed(value => !value)} /><button type="button" className="close-btn" aria-label="Close object information" onClick={onClose}>×</button></div></div>
        <div className="info-content" id="object-info-content" hidden={collapsed}>
            <p>{data?.fact ?? (entity.label.includes('Belt') ? 'A representative population of small bodies at physical sizes and orbital distances.' : entity.label === 'Black Hole' ? 'A black hole the size of Sagittarius A*, with 4.3 million times the Sun’s mass. Light bends around it, so the far side of its glowing disk appears above and below the shadow.' : entity.isSystemProxy ? 'A navigation destination for exploring this system.' : 'A stylized or fictional object included for exploration. Its appearance and scale are artistic choices.')}</p>
            {entity.wide && <div className="view-buttons">
                <button type="button" className="preset-button" onClick={() => onView(false)}>Close-up</button>
                <button type="button" className="preset-button" onClick={() => onView(true)}>{entity.wide.label}</button>
            </div>}
            {entity.category === EntityCategory.COMET && <p className="setting-description">Its head and tails grow near the Sun and fade beyond the asteroid belt. Their shape follows sunlight, the solar wind and the comet’s motion; their brightness is a viewing aid.</p>}
            {entity.label === 'Black Hole' && <p className="setting-description">Light paths, Doppler brightening and redshift follow general relativity for a non-spinning black hole. Its location, disk colour and sped-up rotation are artistic choices.</p>}
            {entity.label.includes('Belt') && <p className="setting-description">Small markers make the rocks visible in wide views; marker size is a viewing aid. These rocks are not individually catalogued asteroids. Ceres and the named dwarf planets use sourced orbital elements.</p>}
            {data && <dl>
                <dt>Mean diameter</dt><dd>{(data.radiusKm * 2).toLocaleString()} km</dd>
                {data.periodDays && <><dt>Orbit around {data.parent}</dt><dd>{data.periodDays.toLocaleString()} Earth days</dd></>}
                {data.axisKm && <><dt>Orbital semi-major axis</dt><dd>{data.axisKm.toLocaleString()} km</dd></>}
            </dl>}
            {data && <p className="setting-description">True physical scale. {entity.category === EntityCategory.COMET ? 'Two-body orbits from JPL Horizons elements, one set for each of several returns to the Sun.' : precise ? 'Dated geometric positions from Astronomy Engine. Planet and lunar poles and spin use IAU models.' : 'Two-body orbit from JPL Horizons elements at 8 Oct 2026 TDB. Positions become less accurate away from that epoch as precession and perturbations accumulate.'} Orbit lines show instantaneous osculating ellipses.</p>}
            {(['Ceres', 'Eris', 'Haumea', 'Makemake'].includes(entity.label) || entity.category === EntityCategory.COMET) && <p className="setting-description">Surface appearance is illustrative. Small-body shape and rotation periods are approximate; pole orientation and texture meridians are illustrative.</p>}
            {data && <p className="setting-description">Textures are static illustrations, not current weather or an authoritative map of the prime meridian. Background stars are real, catalogued positions.</p>}
            {data && <p><a href={precise ? 'https://github.com/cosinekitty/astronomy' : 'https://ssd.jpl.nasa.gov/horizons/'} target="_blank" rel="noreferrer">Orbit model: {precise ? 'Astronomy Engine' : 'JPL Horizons elements'}</a></p>}
            {data && <a href={data.source} target="_blank" rel="noreferrer">Source: NASA Science</a>}
        </div>
    </section>;
}

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ExplorePanel } from './components/ExplorePanel';
import { FlightCard } from './components/FlightCard';
import { HelpPanel } from './components/HelpPanel';
import { MomentsPanel } from './components/MomentsPanel';
import { PerformancePanel } from './components/PerformancePanel';
import { SettingsPanel } from './components/SettingsPanel';
import { TimeBar } from './components/TimeBar';
import { Toolbar, type PanelName } from './components/Toolbar';
import { TouchControls } from './components/TouchControls';
import { TripBanner } from './components/TripBanner';
import { WorldCard } from './components/WorldCard';
import { EMPTY_ASSET_STATUS } from './core/AssetStatus';
import type { EntityInfo } from './core/Entity';
import type { JetStatus } from './core/JetConfig';
import type { Moment } from './core/Moments';
import { readPreferences, savePreferences } from './core/Preferences';
import { getSavedQuality, saveQuality } from './core/Quality';
import type { SceneController, View } from './core/SceneController';
import type { Settings } from './core/Settings';
import { SystemId } from './core/SystemId';
import { createTelemetry } from './core/Telemetry';
import { DEFAULT_TIME_SCALE, stepSpeed } from './core/TimeConfig';
import { NARROW, TOUCH, useMedia } from './hooks/useMedia';
import { useShortcuts } from './hooks/useShortcuts';

const SYSTEMS: Record<string, SystemId> = { 'Solar System': SystemId.SOLAR_SYSTEM, Quantumania: SystemId.QUANTUMANIA };
/** How long a notice stays, in milliseconds. */
const NOTICE = 3200;
/** Milliseconds from the clock on the wall that still count as now. */
const PRESENT = 5000;

export default function App() {
    const [saved] = useState(readPreferences);
    const [telemetry] = useState(createTelemetry);
    const mountRef = useRef<HTMLDivElement>(null);
    const controllerRef = useRef<SceneController | null>(null);
    const narrow = useMedia(NARROW), touch = useMedia(TOUCH);

    const [settings, setSettings] = useState<Settings>(() => {
        const { adaptive, autoExposure, darkSideFill, showOrbits, showLabels, fiction, diagnostics } = saved;
        return { quality: getSavedQuality(), adaptive, autoExposure, darkSideFill, showOrbits, showLabels, fiction, diagnostics: diagnostics || new URLSearchParams(location.search).get('profile') === '1' };
    });
    const [timeScale, setTimeScale] = useState(saved.timeScale);
    const [paused, setPaused] = useState(saved.paused);
    /** A date that was chosen, or null to follow the present. */
    const [customEpoch, setCustomEpoch] = useState(saved.epoch);
    const [epoch, setEpoch] = useState(() => saved.epoch ?? Date.now() / 1000);
    const [jetEnabled, setJetEnabled] = useState(false);
    const [jetStatus, setJetStatus] = useState<JetStatus>('idle');

    const [entities, setEntities] = useState<EntityInfo[]>([]);
    const [system, setSystem] = useState<SystemId>(SystemId.SOLAR_SYSTEM);
    const [selected, setSelected] = useState<EntityInfo | null>(null);
    const [assetStatus, setAssetStatus] = useState(EMPTY_ASSET_STATUS);
    const [sceneError, setSceneError] = useState<string | null>(null);
    const [starting, setStarting] = useState(true);

    const [showTitle, setShowTitle] = useState(true);
    const [showUI, setShowUI] = useState(saved.showUI);
    const [open, setOpen] = useState<PanelName | null>(null);
    const [notice, setNotice] = useState('');
    /** Whether to show details of a world: as chosen, or as fits the screen. */
    const [detailsWanted, setDetailsWanted] = useState(saved.showInfo);
    const expanded = detailsWanted ?? !narrow;

    const change = useCallback((changed: Partial<Settings>) => setSettings(current => ({ ...current, ...changed })), []);
    const openRef = useRef(open);
    useLayoutEffect(() => { openRef.current = open; }, [open]);
    /** Close whatever is open, and return to the button that opened it. Tells whether there was anything. */
    const closePanels = useCallback(() => {
        const panel = openRef.current;
        if (!panel) return false;
        openRef.current = null;
        setOpen(null);
        document.querySelector<HTMLElement>(panel === 'time' ? '.time-readout' : `[data-open="${panel}"]`)?.focus();
        return true;
    }, []);
    const toggle = useCallback((panel: PanelName) => { if (openRef.current === panel) closePanels(); else setOpen(panel); }, [closePanels]);

    const visit = useCallback((entity: EntityInfo, view?: View) => controllerRef.current?.lock(entity, view), []);
    const prepare = useCallback((entity: EntityInfo) => controllerRef.current?.prepare(entity), []);
    const changeEpoch = (value: number) => { setCustomEpoch(value); setEpoch(value); };
    const returnToNow = () => { setCustomEpoch(null); setEpoch(Date.now() / 1000); setTimeScale(DEFAULT_TIME_SCALE); setPaused(false); };
    const visitMoment = ({ target, date, speed = DEFAULT_TIME_SCALE, wide, noon, from }: Moment) => {
        const entity = entities.find(({ label }) => label === target);
        if (!entity) return;
        const seconds = Date.parse(date) / 1000;
        changeEpoch(seconds); setTimeScale(speed); setPaused(false);
        // The scene moves to the new date first, and then sets off.
        controllerRef.current?.visit(entity, seconds, { wide, noon, from });
    };
    const touchKey = useCallback((code: string, pressed: boolean) => controllerRef.current?.key(code, pressed), []);

    useShortcuts({
        ' ': () => setPaused(value => !value),
        ',': () => setTimeScale(value => stepSpeed(value, -1)),
        '.': () => setTimeScale(value => stepSpeed(value, 1)),
        '/': () => { setShowUI(true); setOpen('explore'); },
        m: () => { setShowUI(true); toggle('moments'); },
        '?': () => { setShowUI(true); toggle('help'); },
    });

    useEffect(() => {
        if (!notice) return;
        const timer = setTimeout(() => setNotice(''), NOTICE);
        return () => clearTimeout(timer);
    }, [notice]);

    // The title gives way to the first action, or to the view after a while.
    useEffect(() => {
        if (!showTitle || starting) return;
        const hide = () => setShowTitle(false);
        const timer = setTimeout(hide, 12_000);
        window.addEventListener('pointerdown', hide); window.addEventListener('keydown', hide); window.addEventListener('wheel', hide, { passive: true });
        return () => {
            clearTimeout(timer);
            window.removeEventListener('pointerdown', hide); window.removeEventListener('keydown', hide); window.removeEventListener('wheel', hide);
        };
    }, [showTitle, starting]);

    const sceneSettings = { ...settings, timeScale, paused, epoch, jetEnabled };
    const settingsRef = useRef(sceneSettings);
    useEffect(() => {
        let cancelled = false;
        import('./core/SceneController').then(async ({ createRenderer, createSceneController }) => {
            const renderer = await createRenderer().catch(() => null);
            if (cancelled || !mountRef.current) { void renderer?.dispose(); return; }
            if (!renderer) { setSceneError('Your browser could not start the 3D view. Try enabling hardware acceleration or using another browser.'); return; }
            controllerRef.current = createSceneController(mountRef.current, {
                ...settingsRef.current,
                onAssets: setAssetStatus, onError: setSceneError, onEntities: setEntities,
                onSpeed: telemetry.speed.set, onLockedInfo: telemetry.selected.set, onNearest: telemetry.nearest.set,
                onJetFlight: telemetry.jet.set, onTravel: telemetry.trip.set, onPerformance: telemetry.performance.set,
                onDate: date => { telemetry.date.set(date); telemetry.present.set(Math.abs(Date.parse(date) - Date.now()) < PRESENT); },
                onSystem: name => setSystem(SYSTEMS[name] ?? SystemId.INTERSTELLAR), onLock: setSelected, onClosePanels: closePanels,
                onToggleLabels: () => setSettings(current => {
                    setNotice(current.showLabels ? 'Names hidden. Press L to show them.' : 'Names shown.');
                    return { ...current, showLabels: !current.showLabels };
                }),
                onToggleHUD: () => setShowUI(value => { setNotice(value ? 'Press H to bring the interface back.' : ''); return !value; }),
                onJetEnabled: setJetEnabled, onJetStatus: setJetStatus,
            }, renderer);
            setStarting(false);
        }).catch(() => { if (!cancelled) setSceneError('The exploration view could not start. Reload to try again.'); });
        return () => {
            cancelled = true;
            controllerRef.current?.dispose();
            controllerRef.current = null;
        };
    }, [closePanels, telemetry]);
    // Apply with the interface update: entering the jet clears held keys, so a delay could drop a new one.
    useLayoutEffect(() => {
        const latest = { ...settings, timeScale, paused, epoch, jetEnabled };
        settingsRef.current = latest;
        controllerRef.current?.configure(latest);
        saveQuality(settings.quality);
    }, [settings, timeScale, paused, epoch, jetEnabled]);
    useEffect(() => {
        const { adaptive, autoExposure, darkSideFill, showOrbits, showLabels, fiction, diagnostics } = settings;
        savePreferences({ showLabels, showUI, showOrbits, autoExposure, fiction, adaptive, timeScale, paused, darkSideFill, diagnostics, showInfo: detailsWanted, epoch: customEpoch });
    }, [settings, showUI, timeScale, paused, detailsWanted, customEpoch]);

    const covered = narrow && open !== null;
    const drawer = { explore: () => <ExplorePanel entities={entities} system={selected?.system ?? system} selected={selected} onVisit={entity => visit(entity)} onPrepare={prepare} onMoment={visitMoment} onClose={closePanels} />,
        moments: () => <MomentsPanel now={epoch * 1000} onVisit={visitMoment} onClose={closePanels} />,
        settings: () => <SettingsPanel settings={settings} onChange={change} onClose={closePanels} />,
        help: () => <HelpPanel touch={touch} onOverview={() => controllerRef.current?.resetView()} onClose={closePanels} />,
        time: () => null };
    return (
        <div className={`container${showTitle && !starting ? ' is-opening' : ''}`}>
            <div ref={mountRef} className="canvas-container" />

            <header className={`opening-title${showTitle && !starting && !sceneError ? '' : ' is-hidden'}`}>
                <h1>Cosmos</h1>
                <p>The Solar System at true scale{customEpoch === null ? ', as it is right now' : ''}.</p>
                <p className="opening-hint">{touch ? 'Tap' : 'Click'} a world to visit it, or find one in Explore.</p>
            </header>

            <div className="hud" hidden={!showUI}>
                <Toolbar open={open} jet={jetEnabled} onOpen={toggle} onJet={() => { closePanels(); setJetEnabled(value => !value); }} />
                {open && drawer[open]()}
                <button type="button" id="radar-container" className="radar" aria-label="Radar" title="Worlds around you. Click for the list." onClick={() => toggle('explore')} data-ui>
                    <span className="radar-viewport" aria-hidden="true"><span className="radar-center" /></span>
                </button>
                <aside className="side" aria-label="Where you are" hidden={covered}>
                    {selected
                        ? <WorldCard key={selected.id} entity={selected} entities={entities} telemetry={telemetry} expanded={expanded} onExpand={setDetailsWanted} onVisit={entity => visit(entity)}
                            onView={wide => visit(selected, { wide })} onLeave={() => { controllerRef.current?.unlock(); mountRef.current?.querySelector('canvas')?.focus(); }} />
                        : <FlightCard jet={jetEnabled} status={jetStatus} entities={entities} telemetry={telemetry} onVisit={entity => visit(entity)} />}
                    {settings.diagnostics && <PerformancePanel measurements={telemetry.performance} onClose={() => change({ diagnostics: false })} />}
                </aside>
                <div className="bottom">
                    {(assetStatus.loading || assetStatus.failed.length > 0) && <div className="panel asset-status" role="status" data-ui>
                        {assetStatus.loading ? `Loading scenery… ${assetStatus.loaded}/${assetStatus.total}` : 'Some scenery could not load.'}
                        {assetStatus.failed.length > 0 && <button type="button" className="button small" onClick={() => controllerRef.current?.retry()}>Retry loading</button>}
                    </div>}
                    <TripBanner trip={telemetry.trip} onSkip={() => controllerRef.current?.skipTrip()} />
                    <TouchControls onKey={touchKey} jet={jetEnabled} hidden={!showUI || covered || selected !== null || sceneError !== null || starting} />
                    <TimeBar telemetry={telemetry} timeScale={timeScale} onTimeScaleChange={setTimeScale} paused={paused} onPauseToggle={() => setPaused(value => !value)}
                        epoch={epoch} onEpochChange={changeEpoch} onNow={returnToNow} open={open === 'time'} onOpen={() => toggle('time')} />
                </div>
            </div>
            <p className={`panel notice${notice ? '' : ' is-hidden'}`} role="status">{notice}</p>
            {starting && !sceneError && <div className="panel starting" role="status">Starting exploration…</div>}
            {sceneError && (
                <div className="scene-error" role="alert" data-ui>
                    <h1>Unable to display the cosmos</h1>
                    <p>{sceneError}</p>
                    <button type="button" className="button" onClick={() => window.location.reload()}>Reload</button>
                </div>
            )}
        </div>
    );
}

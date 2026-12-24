import { useEffect, useRef } from 'react';
import { formatDate, formatTime } from '../core/Format';
import type { Telemetry } from '../core/Telemetry';
import { MAX_DATE, MIN_DATE, SPEEDS, speedName, stepSpeed } from '../core/TimeConfig';
import { useStore } from '../hooks/useStore';
import { Icon } from './Icon';
import { Switch } from './Switch';

interface Props {
    telemetry: Telemetry;
    timeScale: number; onTimeScaleChange: (value: number) => void;
    paused: boolean; onPauseToggle: () => void;
    epoch: number; onEpochChange: (value: number) => void;
    /** Back to the present, at its own speed. */
    onNow: () => void;
    open: boolean; onOpen: (open: boolean) => void;
}

const EARLIEST = Date.parse(MIN_DATE) / 1000, LATEST = Date.parse(MAX_DATE) / 1000;

/** The date in the scene and how fast it passes, always at hand. */
export function TimeBar({ telemetry, timeScale, onTimeScaleChange, paused, onPauseToggle, epoch, onEpochChange, onNow, open, onOpen }: Props) {
    const date = useStore(telemetry.date), present = useStore(telemetry.present), slowest = Math.abs(timeScale) === SPEEDS[0].value, fastest = Math.abs(timeScale) === SPEEDS[SPEEDS.length - 1].value;
    const live = present && !paused && timeScale === 1;
    return <section className="time" aria-label="Time" data-ui>
        {open && <TimePanel {...{ timeScale, onTimeScaleChange, epoch, onEpochChange }} onClose={() => onOpen(false)} />}
        <div className="panel time-bar">
            <button type="button" className="icon-button" aria-label="Slower" title="Slower ( , )" disabled={slowest} onClick={() => onTimeScaleChange(stepSpeed(timeScale, -1))}><Icon name="slower" filled /></button>
            <button type="button" className="icon-button play" aria-label={paused ? 'Play' : 'Pause'} title={`${paused ? 'Play' : 'Pause'} (Space)`} onClick={onPauseToggle}><Icon name={paused ? 'play' : 'pause'} filled={paused} /></button>
            <button type="button" className="icon-button" aria-label="Faster" title="Faster ( . )" disabled={fastest} onClick={() => onTimeScaleChange(stepSpeed(timeScale, 1))}><Icon name="faster" filled /></button>
            <button type="button" className="time-readout" aria-label="Date and speed" aria-expanded={open} aria-controls="time-panel" title="Set the date and speed" onClick={() => onOpen(!open)}>
                <time className="simulation-date" dateTime={date}><span>{formatDate(date)}</span> <span className="clock">{formatTime(date)}<span className="zone"> UTC</span></span></time>
                <span className="time-speed">{paused ? 'Paused' : speedName(timeScale)}</span>
            </button>
            {live ? <span className="live"><span className="live-dot" aria-hidden="true" />Live</span>
                : <button type="button" className="button small" title="Back to the present, in real time" onClick={onNow}>Now</button>}
        </div>
    </section>;
}

function TimePanel({ timeScale, onTimeScaleChange, epoch, onEpochChange, onClose }: Pick<Props, 'timeScale' | 'onTimeScaleChange' | 'epoch' | 'onEpochChange'> & { onClose: () => void }) {
    const ref = useRef<HTMLDivElement>(null);
    useEffect(() => { ref.current?.focus({ preventScroll: true }); }, []);
    return <div className="panel time-panel" id="time-panel" ref={ref} tabIndex={-1} role="group" aria-label="Date and speed"
        onKeyDown={event => { if (event.key === 'Escape') { event.preventDefault(); onClose(); } }}>
        <label className="row">Date and time (UTC)
            <input type="datetime-local" className="field" aria-label="Simulation date UTC" min={`${MIN_DATE}T00:00`} max={`${MAX_DATE}T00:00`} value={new Date(epoch * 1000).toISOString().slice(0, 16)} onChange={event => {
                const value = Date.parse(`${event.target.value}Z`) / 1000;
                if (value >= EARLIEST && value <= LATEST) onEpochChange(value);
            }} />
        </label>
        <div className="row"><span>Speed</span>
            <div className="chips" role="group" aria-label="Speed of time">{SPEEDS.map(({ label, value }) => (
                <button type="button" key={value} className="chip" aria-pressed={Math.abs(timeScale) === value} onClick={() => onTimeScaleChange(timeScale < 0 ? -value : value)}>{label}</button>
            ))}</div>
        </div>
        <Switch name="Run time backwards" on={timeScale < 0} onChange={backwards => onTimeScaleChange(Math.abs(timeScale) * (backwards ? -1 : 1))} />
        <p className="note">From 1900 to 2100. Moons and small bodies are most accurate near 2026.</p>
    </div>;
}

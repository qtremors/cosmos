import { useId } from 'react';

interface Props { name: string; note?: string; on: boolean; onChange: (on: boolean) => void }

/** A setting that is on or off, with a line about what it does. */
export function Switch({ name, note, on, onChange }: Props) {
    const id = useId();
    return <button type="button" className="switch" aria-pressed={on} aria-label={name} aria-describedby={note && id} onClick={() => onChange(!on)}>
        <span className="switch-text"><span className="switch-name">{name}</span>{note && <span className="note" id={id}>{note}</span>}</span>
        <span className="switch-track" aria-hidden="true"><span className="switch-thumb" /></span>
    </button>;
}

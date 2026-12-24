import { Icon, type IconName } from './Icon';

export type PanelName = 'explore' | 'moments' | 'settings' | 'help' | 'time';

interface Props {
    open: PanelName | null;
    jet: boolean;
    onOpen: (panel: PanelName) => void;
    onJet: () => void;
}

const PANELS: { panel: PanelName; icon: IconName; label: string; hint: string }[] = [
    { panel: 'explore', icon: 'explore', label: 'Explore', hint: 'Find a world to visit (/)' },
    { panel: 'moments', icon: 'moments', label: 'Moments', hint: 'Eclipses, comets and missions (M)' },
    { panel: 'settings', icon: 'settings', label: 'Settings', hint: 'Picture and scenery' },
    { panel: 'help', icon: 'help', label: 'Help', hint: 'Keys and gestures (?)' },
];

/** Everything there is to open, in one place. */
export function Toolbar({ open, jet, onOpen, onJet }: Props) {
    const buttons = PANELS.map(({ panel, icon, label, hint }) => (
        <button type="button" key={panel} className="tool" data-open={panel} title={hint} aria-expanded={open === panel} aria-controls={`${panel}-panel`} onClick={() => onOpen(panel)}>
            <Icon name={icon} /><span>{label}</span>
        </button>
    ));
    buttons.splice(2, 0, <button type="button" key="jet" className="tool" title={`${jet ? 'Leave' : 'Pilot'} the jet (J)`} aria-pressed={jet} onClick={onJet}>
        <Icon name="jet" /><span>{jet ? 'Exit jet' : 'Fly jet'}</span>
    </button>);
    return <nav className="panel toolbar" aria-label="Tools" data-ui>{buttons}</nav>;
}

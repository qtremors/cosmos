import { Panel } from './Panel';

type Keys = readonly (readonly [keys: readonly string[], action: string])[];

const LOOK: Keys = [[['Drag'], 'Look around, or circle a world'], [['Scroll'], 'Move closer or away'], [['Click'], 'Visit a world or its name'], [['N'], 'Next world'], [['T'], 'View from above'], [['Home'], 'The whole Solar System'], [['Esc'], 'Leave a world, or close a panel']];
const FLY: Keys = [[['W', 'A', 'S', 'D'], 'Fly'], [['R', 'F'], 'Up and down'], [['Q', 'E'], 'Roll'], [['Shift'], 'Add speed, kept on release'], [['S'], 'Slow down again'], [['J'], 'Pilot the jet, or leave it']];
const TIME: Keys = [[['Space'], 'Pause or play'], [[',', '.'], 'Slower and faster']];
const SHOW: Keys = [[['/'], 'Find a world'], [['M'], 'Moments'], [['L'], 'Names'], [['H'], 'Hide or show everything but the view'], [['?'], 'This help']];
const TOUCH: Keys = [[['Drag'], 'Look around, or circle a world'], [['Pinch'], 'Move closer or away'], [['Tap'], 'Visit a world or its name'], [['Buttons'], 'Hold to fly, when no world is selected']];

const Table = ({ title, keys }: { title: string; keys: Keys }) => <section className="group" aria-label={title}><h3>{title}</h3>
    <dl className="keys">{keys.map(([names, action]) => <div key={action}><dt>{names.map(name => <kbd key={name}>{name}</kbd>)}</dt><dd>{action}</dd></div>)}</dl>
</section>;

export function HelpPanel({ touch, onOverview, onClose }: { touch: boolean; onOverview: () => void; onClose: () => void }) {
    return <Panel id="help-panel" title="Help" onClose={onClose}>
        <p>Pick a world in Explore, or simply {touch ? 'tap' : 'click'} one in the view. Everything is at its true size and distance, where it is at the date in the time bar.</p>
        <button type="button" className="button" onClick={onOverview}>See the whole Solar System</button>
        {touch && <Table title="Touch" keys={TOUCH} />}
        <Table title="Look" keys={LOOK} />
        <Table title="Fly" keys={FLY} />
        <Table title="Time" keys={TIME} />
        <Table title="Show" keys={SHOW} />
        <p className="note">Speed near a surface falls by itself. With a gamepad, the left stick flies, the right one looks, and boost works like Shift.</p>
    </Panel>;
}

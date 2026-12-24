/** Frames whose middle one tells the usual pace, so that up to four stalls in a row pass unnoticed. */
const MEMORY = 9;
/** Longest step in seconds that never looks like a jump. */
const SMOOTH = 1 / 30;
/** Slow displays may take steps this much longer than usual. */
const TOLERANCE = 1.5;
const LONGEST = 0.25;

/** Seconds that stalls may cost before the time is made up, and seconds after which most of that is forgotten. */
const PATIENCE = 0.6, MEMORY_OF_STALLS = 5;
/** Frames over which the time of a stall is made up. */
const SPREAD = 12;

/**
 * Time for motion on rails. When a frame takes far longer than the ones before it, the camera moves on as if it had
 * not, so a stall makes a trip last a moment longer instead of making the picture jump. Where stalls are the rule,
 * as on a graphics card that cannot keep up, their time is spread over the frames that follow, or trips would crawl.
 */
export class Pace {
    private readonly recent: number[] = [];
    private readonly sorted: number[] = [];
    private next = 0;
    /** Seconds lost to stalls of late, seconds still to make up, and how many of those to add to each frame. */
    private lost = 0;
    private owed = 0;
    private share = 0;

    /** Start afresh, for example when a trip begins. */
    reset(): void { this.lost = this.owed = 0; }

    /** Report the seconds since the last frame, every frame. Returns the seconds to move on by. */
    step(delta: number): number {
        const { recent, sorted } = this;
        recent[this.next] = delta;
        this.next = (this.next + 1) % MEMORY;
        sorted.length = 0;
        for (const frame of recent) sorted.push(frame);
        const usual = sorted.sort((a, b) => a - b)[sorted.length >> 1];
        const step = Math.min(delta, Math.max(SMOOTH, usual * TOLERANCE), LONGEST), late = delta - step;
        this.lost *= Math.exp(-delta / MEMORY_OF_STALLS);
        if (late > 0) {
            if (this.lost > PATIENCE) { this.owed += late; this.share = this.owed / SPREAD; }
            this.lost += late;
        }
        const extra = Math.min(this.owed, this.share, LONGEST - step);
        this.owed -= extra;
        return step + extra;
    }
}

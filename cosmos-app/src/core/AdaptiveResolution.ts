/** Shares of the full drawing resolution, in each direction. */
export const RESOLUTION_STEPS = [1, 0.87, 0.75, 0.66, 0.58] as const;

/** Milliseconds per frame: slower than this looks uneven, and this fast leaves room for more pixels. */
const TOO_SLOW = 22, COMFORTABLE = 17.6;
/** Frames judged together. The middle one counts, so hiccups do not. */
const WINDOW = 24;
/** Fewer pixels must save at least this share of the time to be worth it. */
const WORTHWHILE = 0.07;
const FIRST_PATIENCE = 6, LONGEST_PATIENCE = 240;
/** Seconds to leave alone what fewer pixels did not help. */
const GIVE_UP_FOR = 45;
/** A longer gap than this is an interruption, not a frame. */
const INTERRUPTION = 1500;

/**
 * Trades sharpness for smooth motion on slow graphics hardware. It lowers the resolution one step at a time while that
 * helps, takes a step back when it does not (the time then goes elsewhere, or the display itself is slow), and
 * carefully tries more pixels again once motion is smooth.
 */
export class AdaptiveResolution {
    private step = 0;
    private readonly frames: number[] = [];
    /** Time per frame before the last step down, while its effect is being judged. */
    private before: number | null = null;
    private smoothFor = 0;
    private patience = FIRST_PATIENCE;
    private resting = 0;
    private trying = false;

    get scale(): number { return RESOLUTION_STEPS[this.step]; }

    /** Back to full resolution, for example after the quality changed. */
    reset(): void {
        this.step = this.smoothFor = this.resting = this.frames.length = 0;
        this.before = null; this.patience = FIRST_PATIENCE; this.trying = false;
    }

    /** Forget a view that has just been left, but keep the resolution. */
    interrupt(): void { this.frames.length = 0; this.before = null; }

    /** Report how long the last frame took. Returns whether the scale changed. */
    record(milliseconds: number): boolean {
        if (milliseconds > INTERRUPTION) { this.interrupt(); return false; }
        this.resting = Math.max(0, this.resting - milliseconds / 1000);
        this.frames.push(milliseconds);
        if (this.frames.length < WINDOW) return false;
        const typical = this.frames.sort((a, b) => a - b)[WINDOW >> 1], lasted = this.frames.reduce((sum, frame) => sum + frame, 0) / 1000;
        this.frames.length = 0;
        return this.judge(typical, lasted);
    }

    private judge(typical: number, lasted: number): boolean {
        if (this.before !== null) {
            const saved = 1 - typical / this.before;
            this.before = null;
            if (saved < WORTHWHILE) { this.resting = GIVE_UP_FOR; return this.move(-1); }
        }
        if (typical > TOO_SLOW) {
            this.smoothFor = 0;
            // The last attempt at more pixels was too much. Wait longer before the next.
            if (this.trying) { this.patience = Math.min(this.patience * 2, LONGEST_PATIENCE); this.trying = false; }
            if (this.resting > 0 || this.step === RESOLUTION_STEPS.length - 1) return false;
            this.before = typical;
            return this.move(1);
        }
        if (typical > COMFORTABLE || this.step === 0) { this.trying = false; return false; }
        this.smoothFor += lasted;
        if (this.smoothFor < this.patience) return false;
        this.smoothFor = 0; this.trying = true;
        return this.move(-1);
    }

    private move(by: number): boolean { this.step += by; return true; }
}

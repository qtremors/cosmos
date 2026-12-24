import * as THREE from 'three';

const NORTH = new THREE.Vector3(0, 1, 0);
/** Bodies in the way are passed at this many of their radii from the centre. */
const CLEARANCE = 1.5;
/** Shares of a trip spent getting up to speed and slowing down. */
const SPEEDING_UP = 0.3, SLOWING_DOWN = 0.42;
/** Share of the turn towards the destination after which the camera sets off. */
const SET_OFF = 0.55;
/** Longest wait, in seconds, for a destination that is still being prepared. */
export const LONGEST_WAIT = 1.5;

export interface Obstacle { mesh: THREE.Object3D; radius: number; solid: boolean }
export interface Destination {
    /** The world being visited, or null for an open view of the scene's origin. */
    mesh: THREE.Object3D | null;
    /** Current place of arrival, relative to the destination's centre. */
    offset(out: THREE.Vector3): THREE.Vector3;
}

const aim = new THREE.Quaternion();
const clamp01 = (value: number) => THREE.MathUtils.clamp(value, 0, 1);
const smooth = (value: number) => { const t = clamp01(value); return t * t * (3 - 2 * t); };

/** Distance covered from a standing start while speed rises smoothly from 0 to 1. */
const ramp = (share: number) => share * share * share * (1 - share / 2);
/**
 * Progress over time that speeds up, holds a steady pace and slows down for longer than it sped up. Without a steady
 * stretch the middle of a trip would rush past at nearly twice the average speed.
 */
export function pacing(share: number): number {
    const t = clamp01(share), total = 1 - (SPEEDING_UP + SLOWING_DOWN) / 2;
    if (t < SPEEDING_UP) return SPEEDING_UP * ramp(t / SPEEDING_UP) / total;
    if (t > 1 - SLOWING_DOWN) return 1 - SLOWING_DOWN * ramp((1 - t) / SLOWING_DOWN) / total;
    return (t - SPEEDING_UP / 2) / total;
}

/**
 * Distance covered after a share of a trip. Speed follows the scale of the surroundings at either
 * end, so a trip of a billion kilometres still leaves and arrives gently.
 */
export function distanceCovered(length: number, leaving: number, arriving: number, share: number): number {
    if (share <= 0) return 0;
    if (share >= 1) return length;
    const goal = THREE.MathUtils.lerp(-Math.asinh(length / arriving), Math.asinh(length / leaving), share);
    let low = 0, high = length;
    for (let step = 0; step < 60; step++) {
        const middle = (low + high) / 2;
        if (Math.asinh(middle / leaving) - Math.asinh((length - middle) / arriving) < goal) low = middle; else high = middle;
    }
    return (low + high) / 2;
}

const azimuth = (direction: THREE.Vector3) => Math.atan2(direction.x, direction.z);
const elevation = (direction: THREE.Vector3) => Math.asin(THREE.MathUtils.clamp(direction.y / direction.length(), -1, 1));

/**
 * A flight from wherever the camera is to a destination that may itself be moving. The camera first turns to face
 * the destination, which gives its pictures and shaders time to get ready, and then sets off.
 */
export class Journey {
    /** Seconds since the start, on the way, and spent waiting for the destination. */
    private turned = 0;
    private travelled = 0;
    private waited = 0;
    private readonly turning: number;
    private readonly lead: number;
    private readonly travel: number;
    /** Whether the camera is close to the destination already, and only goes round it. */
    private readonly beside: boolean;
    private anchor: THREE.Object3D | null = null;
    private readonly start = new THREE.Vector3();
    private leaving = Infinity;
    private readonly facing: THREE.Quaternion;
    private swing = NaN;
    private openness = 0;

    // Reused every frame, since memory to clean up would interrupt the motion sooner or later.
    private readonly look = new THREE.Matrix4();
    private readonly place = new THREE.Vector3();
    private readonly centre = new THREE.Vector3();
    private readonly from = new THREE.Vector3();
    private readonly origin = new THREE.Vector3();
    private readonly arrival = new THREE.Vector3();
    private readonly position = new THREE.Vector3();
    private readonly end = new THREE.Vector3();
    private readonly along = new THREE.Vector3();
    private readonly offset = new THREE.Vector3();
    private readonly side = new THREE.Vector3();
    private readonly push = new THREE.Vector3();

    constructor(private readonly camera: THREE.PerspectiveCamera, private readonly destination: Destination, private readonly obstacles: Obstacle[], readonly exposure = 1) {
        this.facing = camera.quaternion.clone();
        const { place } = this;
        for (const { mesh, radius } of obstacles) {
            const clearance = Math.max(camera.position.distanceTo(mesh.getWorldPosition(place)) - radius, radius * 0.1);
            if (clearance < this.leaving) { this.leaving = clearance; this.anchor = mesh; }
        }
        // The start moves along with the world being left.
        this.start.copy(camera.position);
        if (this.anchor) this.start.sub(this.anchor.getWorldPosition(place));
        const near = destination.offset(this.arrival).length(), centre = this.findCentre();
        const length = place.copy(centre).add(this.arrival).distanceTo(camera.position), far = camera.position.distanceTo(centre);
        this.leaving = Math.min(this.leaving, Math.max(length, 1e-9));
        this.beside = destination.mesh !== null && far <= near * 2;
        const angle = far > 0 ? this.facing.angleTo(aim.setFromRotationMatrix(this.look.lookAt(camera.position, centre, camera.up))) : 0;
        this.turning = 0.45 + 0.6 * angle / Math.PI;
        this.lead = this.beside ? 0 : this.turning * SET_OFF;
        this.travel = THREE.MathUtils.clamp(1.1 + 0.14 * (Math.asinh(length / this.leaving) + Math.asinh(length / near)), 1.4, 4.8);
    }

    /** Seconds from start to arrival, unless the destination keeps the camera waiting. */
    get duration(): number { return this.lead + this.travel; }
    /** Share of the way covered, as the eye judges it. */
    get progress(): number { return pacing(this.travelled / this.travel); }
    get done(): boolean { return this.travelled >= this.travel; }
    /** Whether the camera is still only turning. */
    get departing(): boolean { return this.travelled === 0; }
    /** How empty the surroundings are, from 0 beside a world to 1 far from everything, where motion would not show. */
    get emptiness(): number { return this.openness; }
    finish(): void { this.turned = this.turning; this.travelled = this.travel; }

    private findCentre(): THREE.Vector3 {
        return this.destination.mesh ? this.destination.mesh.getWorldPosition(this.centre) : this.centre.set(0, 0, 0);
    }

    /** Let time pass: first for the turn, then for a destination that is not ready, and then for the trip. */
    private advance(delta: number, ready: boolean): void {
        const moving = delta - Math.max(0, this.lead - this.turned);
        this.turned += delta;
        if (moving <= 0) return;
        if (this.departing && !ready && !this.beside && this.waited < LONGEST_WAIT) this.waited += moving;
        else this.travelled = Math.min(this.travel, this.travelled + moving);
    }

    /** Move the camera on. Its up vector decides which way is up on arrival. The camera sets off once the destination is ready. */
    update(delta: number, ready = true): void {
        this.advance(delta, ready);
        const { camera, position, origin, from, arrival } = this, share = this.progress;
        const centre = this.findCentre();
        origin.copy(this.start);
        if (this.anchor) origin.add(this.anchor.getWorldPosition(this.place));
        const near = this.destination.offset(arrival).length();
        const far = from.copy(origin).sub(centre).length();

        let covered: number, remaining: number;
        if (this.destination.mesh && far > near * 2) {
            // Close in on the world, swinging round to the side of arrival only once near it.
            const length = far - near;
            covered = distanceCovered(length, this.leaving, near, share);
            remaining = length - covered;
            const distance = near + remaining;
            const swing = (Math.sqrt(near / distance) - Math.sqrt(near / far)) / (1 - Math.sqrt(near / far));
            this.turn(from, arrival, swing, position).multiplyScalar(distance);
        } else if (this.destination.mesh && far > 0) {
            // Already beside it: go round.
            covered = share * near; remaining = near - covered;
            this.turn(from, arrival, share, position).multiplyScalar(far * (near / far) ** share);
        } else {
            const length = from.distanceTo(arrival);
            covered = distanceCovered(length, this.leaving, near, share);
            remaining = length - covered;
            position.copy(from).lerp(arrival, length > 0 ? covered / length : 1);
        }
        this.openness = this.beside ? 0 : THREE.MathUtils.smoothstep(Math.log10(Math.max(Math.min(covered / this.leaving, remaining / near), 1e-9)), 0.7, 2.2);
        position.add(centre);
        this.end.copy(centre);
        if (!this.destination.mesh) this.end.add(arrival);
        this.avoid(position, origin, covered, remaining, near);
        camera.position.copy(position);

        this.look.lookAt(position, centre, camera.up);
        camera.quaternion.setFromRotationMatrix(this.look).slerp(this.facing, 1 - smooth(this.turned / this.turning));
    }

    /** Turn from one direction to another round the vertical, never over a pole, where the view would spin. */
    private turn(from: THREE.Vector3, to: THREE.Vector3, share: number, out: THREE.Vector3): THREE.Vector3 {
        const circle = Math.PI * 2;
        let angle = azimuth(to) - azimuth(from);
        // Take the short way at first, then keep to it even if the destination moves.
        const nearest = Number.isNaN(this.swing) ? 0 : this.swing;
        angle -= circle * Math.round((angle - nearest) / circle);
        this.swing = angle;
        const theta = azimuth(from) + angle * share, phi = THREE.MathUtils.lerp(elevation(from), elevation(to), share);
        return out.set(Math.cos(phi) * Math.sin(theta), Math.sin(phi), Math.cos(phi) * Math.cos(theta));
    }

    /** Bend the path around worlds in the way, without moving either end. */
    private avoid(position: THREE.Vector3, start: THREE.Vector3, covered: number, remaining: number, near: number): void {
        const { along, offset, side, push } = this;
        const length = along.copy(this.end).sub(start).length();
        if (length === 0) return;
        along.divideScalar(length);
        push.set(0, 0, 0);
        for (const { mesh, radius, solid } of this.obstacles) {
            if (!solid || mesh === this.destination.mesh) continue;
            offset.copy(position).sub(mesh.getWorldPosition(this.place));
            const ahead = offset.dot(along);
            if (Math.abs(ahead) > radius * 6) continue;
            // Only what lies between the two ends is in the way.
            const place = position.dot(along) - start.dot(along) - ahead;
            const between = THREE.MathUtils.smoothstep(place, 0, radius * 0.5) * THREE.MathUtils.smoothstep(length - place, 0, radius * 0.5);
            side.copy(offset).addScaledVector(along, -ahead);
            const miss = side.length();
            if (miss >= radius * CLEARANCE) continue;
            if (miss < radius * 1e-4) side.crossVectors(along, NORTH).cross(along); else side.divideScalar(miss);
            if (side.lengthSq() < 1e-8) side.set(1, 0, 0);
            const ends = THREE.MathUtils.smoothstep(covered, 0, this.leaving * 0.3) * THREE.MathUtils.smoothstep(remaining, 0, near * 0.3);
            push.addScaledVector(side.normalize(), (radius * CLEARANCE - miss) * Math.exp(-((ahead / (1.2 * radius)) ** 2)) * ends * between);
        }
        position.add(push);
    }
}


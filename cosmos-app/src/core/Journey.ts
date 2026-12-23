import * as THREE from 'three';

const NORTH = new THREE.Vector3(0, 1, 0);
/** Bodies in the way are passed at this many of their radii from the centre. */
const CLEARANCE = 1.5;

export interface Obstacle { mesh: THREE.Object3D; radius: number; solid: boolean }
export interface Destination {
    /** The world being visited, or null for an open view of the scene's origin. */
    mesh: THREE.Object3D | null;
    /** Current place of arrival, relative to the destination's centre. */
    offset(out: THREE.Vector3): THREE.Vector3;
}

const smooth = (value: number) => { const t = THREE.MathUtils.clamp(value, 0, 1); return t * t * t * (t * (t * 6 - 15) + 10); };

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

/** A flight from wherever the camera is to a destination that may itself be moving. */
export class Journey {
    /** Share of the time that has passed. */
    private elapsed = 0;
    readonly duration: number;
    private anchor: THREE.Object3D | null = null;
    private start = new THREE.Vector3();
    private leaving = Infinity;
    private facing: THREE.Quaternion;
    private look = new THREE.Matrix4();
    private turning = NaN;

    constructor(private camera: THREE.PerspectiveCamera, private destination: Destination, private obstacles: Obstacle[], readonly exposure = 1) {
        this.facing = camera.quaternion.clone();
        const place = new THREE.Vector3();
        for (const { mesh, radius } of obstacles) {
            const clearance = Math.max(camera.position.distanceTo(mesh.getWorldPosition(place)) - radius, radius * 0.1);
            if (clearance < this.leaving) { this.leaving = clearance; this.anchor = mesh; }
        }
        // The start moves along with the world being left.
        this.start.copy(camera.position);
        if (this.anchor) this.start.sub(this.anchor.getWorldPosition(place));
        const arrival = destination.offset(new THREE.Vector3());
        const length = this.centre(place).add(arrival).distanceTo(camera.position);
        this.leaving = Math.min(this.leaving, Math.max(length, 1e-9));
        this.duration = THREE.MathUtils.clamp(1.4 + 0.16 * (Math.asinh(length / this.leaving) + Math.asinh(length / arrival.length())), 1.6, 5.5);
    }

    get progress(): number { return smooth(this.elapsed / this.duration); }
    get done(): boolean { return this.elapsed >= this.duration; }
    finish(): void { this.elapsed = this.duration; }

    private centre(out: THREE.Vector3): THREE.Vector3 {
        return this.destination.mesh ? this.destination.mesh.getWorldPosition(out) : out.set(0, 0, 0);
    }

    /** Move the camera on. Its up vector decides which way is up on arrival. */
    update(delta: number): void {
        this.elapsed = Math.min(this.duration, this.elapsed + delta);
        const { camera } = this, share = this.progress;
        const centre = this.centre(new THREE.Vector3());
        const start = this.start.clone();
        if (this.anchor) start.add(this.anchor.getWorldPosition(new THREE.Vector3()));
        const arrival = this.destination.offset(new THREE.Vector3()), near = arrival.length();
        const from = start.clone().sub(centre), far = from.length();

        const position = new THREE.Vector3();
        let covered: number, remaining: number;
        if (this.destination.mesh && far > near * 2) {
            // Close in on the world, swinging round to the side of arrival only once near it.
            const length = far - near;
            covered = distanceCovered(length, this.leaving, near, share);
            remaining = length - covered;
            const distance = near + remaining;
            const swing = (Math.sqrt(near / distance) - Math.sqrt(near / far)) / (1 - Math.sqrt(near / far));
            position.copy(this.turn(from, arrival, swing)).multiplyScalar(distance);
        } else if (this.destination.mesh && far > 0) {
            // Already beside it: go round.
            covered = share * near; remaining = near - covered;
            position.copy(this.turn(from, arrival, share)).multiplyScalar(far * (near / far) ** share);
        } else {
            const length = from.distanceTo(arrival);
            covered = distanceCovered(length, this.leaving, near, share);
            remaining = length - covered;
            position.copy(from).lerp(arrival, length > 0 ? covered / length : 1);
        }
        position.add(centre);
        this.avoid(position, start, this.destination.mesh ? centre : centre.clone().add(arrival), covered, remaining, near);
        camera.position.copy(position);

        this.look.lookAt(position, centre, camera.up);
        camera.quaternion.setFromRotationMatrix(this.look).slerp(this.facing, 1 - smooth(this.elapsed / this.duration / 0.45));
    }

    /** Turn from one direction to another round the vertical, never over a pole, where the view would spin. */
    private turn(from: THREE.Vector3, to: THREE.Vector3, share: number): THREE.Vector3 {
        const circle = Math.PI * 2;
        let angle = azimuth(to) - azimuth(from);
        // Take the short way at first, then keep to it even if the destination moves.
        const nearest = Number.isNaN(this.turning) ? 0 : this.turning;
        angle -= circle * Math.round((angle - nearest) / circle);
        this.turning = angle;
        const theta = azimuth(from) + angle * share, phi = THREE.MathUtils.lerp(elevation(from), elevation(to), share);
        return new THREE.Vector3(Math.cos(phi) * Math.sin(theta), Math.sin(phi), Math.cos(phi) * Math.cos(theta));
    }

    /** Bend the path around worlds in the way, without moving either end. */
    private avoid(position: THREE.Vector3, start: THREE.Vector3, end: THREE.Vector3, covered: number, remaining: number, near: number): void {
        const along = end.clone().sub(start);
        const length = along.length();
        if (length === 0) return;
        along.divideScalar(length);
        const offset = new THREE.Vector3(), side = new THREE.Vector3(), push = new THREE.Vector3();
        for (const { mesh, radius, solid } of this.obstacles) {
            if (!solid || mesh === this.destination.mesh) continue;
            offset.copy(position).sub(mesh.getWorldPosition(offset));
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

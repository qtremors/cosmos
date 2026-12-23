import * as THREE from 'three';

const NORTH = new THREE.Vector3(0, 1, 0);
const DURATION = 16;
const DISTANCE = 2.75;
// Angles, in degrees, between Earth's centre and the Sun: hidden behind the limb, then well clear of it.
const SUN_FROM = 18.5;
const SUN_TO = 37;
/** How far from Earth's centre the camera looks towards the Sun. */
const LOOK = 23;
/** Slant of the line from Earth to the Sun across the screen. */
const SLANT = THREE.MathUtils.degToRad(28);

/** Place the camera on Earth's night side. Progress runs from 0, before sunrise, to 1. */
export function frameSunrise(camera: THREE.PerspectiveCamera, earth: THREE.Vector3, radius: number, progress: number): void {
    const eased = 1 - (1 - THREE.MathUtils.clamp(progress, 0, 1)) ** 3;
    const separation = THREE.MathUtils.degToRad(THREE.MathUtils.lerp(SUN_FROM, SUN_TO, eased));
    const sun = earth.clone().negate().normalize();
    const right = new THREE.Vector3().crossVectors(sun, NORTH).normalize();
    const across = right.clone().multiplyScalar(Math.cos(SLANT)).addScaledVector(new THREE.Vector3().crossVectors(right, sun), Math.sin(SLANT));
    const toEarth = sun.clone().multiplyScalar(Math.cos(separation)).addScaledVector(across, -Math.sin(separation));
    const towardsSun = sun.clone().addScaledVector(toEarth, -sun.dot(toEarth)).normalize();
    const look = THREE.MathUtils.degToRad(LOOK);
    camera.position.copy(earth).addScaledVector(toEarth, -radius * DISTANCE);
    camera.up.copy(NORTH);
    camera.lookAt(camera.position.clone().addScaledVector(toEarth, Math.cos(look)).addScaledVector(towardsSun, Math.sin(look)));
}

/** Sunrise over Earth, staying beside the planet until the explorer sets off. */
export class OpeningView {
    private elapsed: number;
    private staying = true;
    private last = new THREE.Vector3();

    constructor(private camera: THREE.PerspectiveCamera, private earth: THREE.Object3D, private radius: number, still: boolean) {
        this.elapsed = still ? DURATION : 0;
        frameSunrise(camera, this.earth.getWorldPosition(this.last), radius, this.elapsed / DURATION);
    }

    /** Whether the camera has reached its resting place. */
    get settled(): boolean { return this.elapsed >= DURATION; }
    /** Stop the sunrise, for example to look around, but stay beside Earth. */
    hold(): void { this.elapsed = DURATION; }
    leave(): void { this.staying = false; }

    /** Returns how far the camera was carried, which is not motion of its own. */
    update(delta: number, moved: THREE.Vector3): THREE.Vector3 {
        moved.set(0, 0, 0);
        if (!this.staying) return moved;
        const before = moved.copy(this.camera.position).negate();
        const earth = this.earth.getWorldPosition(new THREE.Vector3());
        if (this.elapsed < DURATION) {
            this.elapsed += delta;
            frameSunrise(this.camera, earth, this.radius, this.elapsed / DURATION);
        } else this.camera.position.add(earth).sub(this.last);
        this.last.copy(earth);
        return before.add(this.camera.position);
    }
}

import * as THREE from 'three';
import { uniform } from 'three/tsl';
import { displayUniforms } from '../../core/DisplayReferred';
import { CustomMaterial } from '../../materials/CustomMaterial';
import { streaks } from '../../shaders/streaks';
import { squareGeometry } from './ScreenPoints';

const COUNT = 220;
/** Lengths of the field of dust passed per second at full speed. */
const SPEED = 0.55;

/** Numbers that spread evenly however few are drawn, so that no two lines clump together. */
const spread = (index: number, base: number): number => {
    let result = 0, share = 1;
    for (let rest = index; rest > 0; rest = Math.floor(rest / base)) { share /= base; result += share * (rest % base); }
    return result;
};

/** Light drawn out by speed. Between worlds nothing else tells that the camera is moving. */
export class Streaks extends THREE.Mesh<THREE.InstancedBufferGeometry, CustomMaterial> {
    private readonly travelled: { value: number };
    private readonly strength: { value: number };

    constructor() {
        const geometry = squareGeometry(), seeds = new Float32Array(COUNT * 4);
        for (let index = 0; index < COUNT; index++) seeds.set([2, 3, 5, 7].map(base => spread(index + 1, base)), index * 4);
        geometry.setAttribute('seed', new THREE.InstancedBufferAttribute(seeds, 4));
        geometry.instanceCount = COUNT;
        const travelled = uniform(0), strength = uniform(0);
        super(geometry, new CustomMaterial({}, streaks({ travelled, strength, inverseExposure: displayUniforms.uInverseExposure }),
            { transparent: true, blending: THREE.AdditiveBlending, depthTest: false, depthWrite: false }));
        this.travelled = travelled; this.strength = strength;
        this.name = 'streaks';
        this.frustumCulled = false;
        this.visible = false;
    }

    get shown(): number { return this.strength.value; }

    /** Ease towards a strength from 0, which costs nothing, to 1. */
    update(goal: number, delta: number): void {
        this.strength.value += (goal - this.strength.value) * (1 - Math.exp(-delta * 7));
        if (goal === 0 && this.strength.value < 0.005) this.strength.value = 0;
        this.visible = this.strength.value > 0;
        this.travelled.value = (this.travelled.value + this.strength.value * SPEED * delta) % 1;
    }
}

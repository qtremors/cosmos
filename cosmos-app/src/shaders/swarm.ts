import { attribute, cameraProjectionMatrix, cos, materialOpacity, modelViewMatrix, sin, varying, vec3, vec4 } from 'three/tsl';
import { displayAlpha } from '../core/DisplayReferred';
import type { UniformNode } from 'three/webgpu';
import type { Float } from './functions';
import { pixelQuad } from './points';

export interface SwarmUniforms { uElapsed: Float; uTurn: Float; uSize: Float; uColor: UniformNode<'vec3'>; uInverseExposure: Float }

/**
 * Dots that each follow their own orbit, worked out here so that nothing is sent to the graphics card while they move.
 * This must agree with `placeOnOrbit` in OrbitSwarm.ts.
 */
export const swarm = ({ uElapsed, uTurn, uSize, uColor, uInverseExposure }: SwarmUniforms) => {
    // Mean anomaly now, its rate, and the longitudes of perihelion (from the node) and of the node.
    const motion = attribute<'vec4'>('motion', 'vec4'), shape = attribute<'vec4'>('shape', 'vec4');
    const axis = shape.x, eccentricity = shape.y, tilt = shape.z, brightness = shape.w;
    const anomaly = motion.x.add(motion.y.mul(uElapsed));
    // To first order in eccentricity, which is plenty for dots.
    const along = anomaly.add(motion.z).add(sin(anomaly).mul(eccentricity).mul(2)), radius = axis.mul(cos(anomaly).mul(eccentricity).oneMinus());
    const node = motion.w.add(uTurn);
    const x = cos(along), y = sin(along).mul(cos(tilt)), z = sin(along).mul(sin(tilt));
    const place = vec3(cos(node).mul(x).sub(sin(node).mul(y)), z, sin(node).mul(x).add(cos(node).mul(y)).negate()).mul(radius);
    const shade = varying(brightness);
    return {
        vertex: pixelQuad(cameraProjectionMatrix.mul(modelViewMatrix.mul(vec4(place, 1))), uSize.mul(brightness.mul(0.5).add(0.7))),
        fragment: vec4(uColor.mul(shade).mul(uInverseExposure), displayAlpha(materialOpacity.mul(shade))),
    };
};

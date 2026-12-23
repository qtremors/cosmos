import { LinearSRGBColorSpace, PCFShadowMap } from 'three';
import { WebGPURenderer } from 'three/webgpu';

/**
 * Starts WebGPU, or WebGL 2 where the browser has no WebGPU. Add ?renderer=webgl to the address to choose
 * the latter. Rejects when neither is available.
 */
export async function createRenderer(): Promise<WebGPURenderer> {
    const renderer = new WebGPURenderer({
        // Frames are drawn and smoothed in PostProcessing; the canvas only receives the finished picture.
        antialias: false, depth: false, alpha: false,
        // Keeps centimetres and light hours apart in one depth buffer, without a cost in the shaders.
        reversedDepthBuffer: true,
        forceWebGL: new URLSearchParams(window.location.search).get('renderer') === 'webgl',
    });
    // Combine positions on the CPU: single precision is far too coarse at the distance of the planets.
    renderer.highPrecision = true;
    // PostProcessing writes display colours itself.
    renderer.outputColorSpace = LinearSRGBColorSpace;
    renderer.shadowMap.type = PCFShadowMap;
    await renderer.init();
    // Older graphics drivers cannot reverse the depth buffer. A logarithmic one has the same range.
    if (!renderer.reversedDepthBuffer) Object.assign(renderer, { logarithmicDepthBuffer: true });
    return renderer;
}

/** The graphics interface in use, and the hardware behind it where the browser says. */
export function describeGraphics({ backend }: Pick<WebGPURenderer, 'backend'>): string {
    const { device, gl } = backend as { device?: { adapterInfo?: { vendor: string; architecture: string } } | null; gl?: WebGL2RenderingContext | null };
    if (device) return ['WebGPU', device.adapterInfo?.vendor, device.adapterInfo?.architecture].filter(Boolean).join(' · ');
    const debug = gl?.getExtension('WEBGL_debug_renderer_info');
    return ['WebGL 2', debug && gl?.getParameter(debug.UNMASKED_RENDERER_WEBGL)].filter(Boolean).join(' · ');
}

import { CubeTexture } from 'three';
import { cubeTexture } from 'three/tsl';

/** An input for a cube map that is drawn later. WebGL 2 mirrors drawn maps, and shaders decide that before the map exists. */
export function drawnCube() {
    return cubeTexture(Object.assign(new CubeTexture(), { isRenderTargetTexture: true }));
}

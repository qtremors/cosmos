import { alienXSkin } from './AlienXBody';

// Working out the skin takes a fraction of a second, which would be a visible stall anywhere else.
const { positions, normals, indices } = alienXSkin();
postMessage({ positions, normals, indices }, { transfer: [positions.buffer, normals.buffer, indices.buffer] });

import { uniform } from 'three/tsl';

/** 1 for full procedural detail, 0 to leave out the finest layers on Low quality. Shared by custom shaders. */
export const detailUniform = uniform(1);
/** Whether the finest layers are being drawn. */
export const fineDetail = detailUniform.greaterThan(0.5);

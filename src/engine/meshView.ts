import { reactive } from 'vue';

/** Polygon view: shows how objects are built – corner points and softened edges; the triangles of every face only on request (for debugging). */
export const meshView = reactive({ on: false, points: true, triangles: false, soft: true });

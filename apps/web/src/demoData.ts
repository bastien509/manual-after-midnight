/**
 * Demo content imported at build time via Vite's `?raw` and `?url` loaders.
 * No network requests at runtime — everything is bundled.
 */

import lanternManual from '../../../demo/docs/lantern-manual.md?raw';
import v1Raw from '../../../demo/manifests/lantern-v1.json?raw';
import v2Raw from '../../../demo/manifests/lantern-v2.json?raw';
import v3Raw from '../../../demo/manifests/lantern-v3.json?raw';

export const DEMO_DOC = lanternManual as string;

export const DEMO_MANIFEST_RAWS: { name: string; raw: string }[] = [
  { name: 'lantern-v1.json', raw: v1Raw as string },
  { name: 'lantern-v2.json', raw: v2Raw as string },
  { name: 'lantern-v3.json', raw: v3Raw as string },
];

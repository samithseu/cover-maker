import frame1 from '../../../img/frame-1.svg?url';
import frame2 from '../../../img/frame-2.png?url';
import frame3 from '../../../img/frame-3.png?url';
import frame4 from '../../../img/frame-4.png?url';
import frame5 from '../../../img/frame-5.png?url';
import frame6 from '../../../img/frame-6.png?url';
import frame7 from '../../../img/frame-7.png?url';
import frame8 from '../../../img/frame-8.png?url';
import frame9 from '../../../img/frame-9.png?url';
import frame10 from '../../../img/frame-10.png?url';
import { DEFAULT_FRAME_ID } from '../../domain/cover/defaults';
import { FRAME_CATALOG } from '../../domain/cover/frames';
import type { FrameId } from '../../domain/cover/types';

export { DEFAULT_FRAME_ID };

export interface FrameManifestEntry {
  readonly id: FrameId;
  readonly label: string;
  readonly url: string;
  readonly virtualPath: string;
  readonly mime: 'image/svg+xml' | 'image/png';
}

const FRAME_URLS: Readonly<Record<FrameId, string>> = Object.freeze({
  'frame-1': frame1,
  'frame-2': frame2,
  'frame-3': frame3,
  'frame-4': frame4,
  'frame-5': frame5,
  'frame-6': frame6,
  'frame-7': frame7,
  'frame-8': frame8,
  'frame-9': frame9,
  'frame-10': frame10,
});

export const FRAME_MANIFEST: readonly FrameManifestEntry[] = Object.freeze(
  FRAME_CATALOG.map((entry) => ({
    id: entry.id,
    label: entry.label,
    url: FRAME_URLS[entry.id],
    virtualPath: entry.virtualPath,
    mime: entry.mime,
  })),
);

const FRAME_BY_ID = new Map<string, FrameManifestEntry>(
  FRAME_MANIFEST.map((entry) => [entry.id, entry]),
);

export function getFrameAsset(id: FrameId): FrameManifestEntry {
  const entry = FRAME_BY_ID.get(id);
  if (!entry) {
    throw new Error(`Unknown frame id: ${String(id)}`);
  }
  return entry;
}

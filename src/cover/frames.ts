import frame1 from '../../img/frame-1.svg?url';
import frame2 from '../../img/frame-2.png?url';
import frame3 from '../../img/frame-3.png?url';
import frame4 from '../../img/frame-4.png?url';
import frame5 from '../../img/frame-5.png?url';
import frame6 from '../../img/frame-6.png?url';
import frame7 from '../../img/frame-7.png?url';
import frame8 from '../../img/frame-8.png?url';
import frame9 from '../../img/frame-9.png?url';
import frame10 from '../../img/frame-10.png?url';
import type { CustomFrameMime, FrameId } from './types';

export const CUSTOM_FRAME_ID = 'custom' as const;
export const FRAME_MAX_BYTES = 2 * 1024 * 1024;

export const CUSTOM_FRAME_VIRTUAL_PATHS: Readonly<Record<CustomFrameMime, string>> = Object.freeze({
  'image/png': '/assets/frames/custom-frame.png',
  'image/jpeg': '/assets/frames/custom-frame.jpg',
});

export function getCustomFrameVirtualPath(mime: CustomFrameMime): string {
  if (mime === 'image/png' || mime === 'image/jpeg') {
    return CUSTOM_FRAME_VIRTUAL_PATHS[mime];
  }
  throw new Error(`Unsupported custom frame mime: ${String(mime)}`);
}

export interface FrameManifestEntry {
  readonly id: FrameId;
  readonly label: string;
  readonly url: string;
  readonly virtualPath: string;
  readonly mime: 'image/svg+xml' | 'image/png';
}

export const FRAME_MANIFEST: readonly FrameManifestEntry[] = Object.freeze([
  {
    id: 'frame-1',
    label: 'ប្រភេទ 1',
    url: frame1,
    virtualPath: '/assets/frames/frame-1.svg',
    mime: 'image/svg+xml',
  },
  {
    id: 'frame-2',
    label: 'ប្រភេទ 2',
    url: frame2,
    virtualPath: '/assets/frames/frame-2.png',
    mime: 'image/png',
  },
  {
    id: 'frame-3',
    label: 'ប្រភេទ 3',
    url: frame3,
    virtualPath: '/assets/frames/frame-3.png',
    mime: 'image/png',
  },
  {
    id: 'frame-4',
    label: 'ប្រភេទ 4',
    url: frame4,
    virtualPath: '/assets/frames/frame-4.png',
    mime: 'image/png',
  },
  {
    id: 'frame-5',
    label: 'ប្រភេទ 5',
    url: frame5,
    virtualPath: '/assets/frames/frame-5.png',
    mime: 'image/png',
  },
  {
    id: 'frame-6',
    label: 'ប្រភេទ 6',
    url: frame6,
    virtualPath: '/assets/frames/frame-6.png',
    mime: 'image/png',
  },
  {
    id: 'frame-7',
    label: 'ប្រភេទ 7',
    url: frame7,
    virtualPath: '/assets/frames/frame-7.png',
    mime: 'image/png',
  },
  {
    id: 'frame-8',
    label: 'ប្រភេទ 8',
    url: frame8,
    virtualPath: '/assets/frames/frame-8.png',
    mime: 'image/png',
  },
  {
    id: 'frame-9',
    label: 'ប្រភេទ 9',
    url: frame9,
    virtualPath: '/assets/frames/frame-9.png',
    mime: 'image/png',
  },
  {
    id: 'frame-10',
    label: 'ប្រភេទ 10',
    url: frame10,
    virtualPath: '/assets/frames/frame-10.png',
    mime: 'image/png',
  },
] satisfies FrameManifestEntry[] as readonly FrameManifestEntry[]);

export const DEFAULT_FRAME_ID: FrameId = 'frame-1';

const FRAME_BY_ID = new Map<string, FrameManifestEntry>(
  FRAME_MANIFEST.map((entry) => [entry.id, entry]),
);

export function isFrameId(value: unknown): value is FrameId {
  return typeof value === 'string' && FRAME_BY_ID.has(value);
}

export function getFrameAsset(id: FrameId): FrameManifestEntry {
  const entry = FRAME_BY_ID.get(id);
  if (!entry) {
    throw new Error(`Unknown frame id: ${String(id)}`);
  }
  return entry;
}

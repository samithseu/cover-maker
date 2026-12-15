import type { CustomFrameAsset, CustomFrameMime, FrameChoice, FrameId } from './types';

export const CUSTOM_FRAME_ID = 'custom' as const;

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

export interface FrameDescriptor {
  readonly id: FrameId;
  readonly label: string;
  readonly virtualPath: string;
  readonly mime: 'image/svg+xml' | 'image/png';
}

export const FRAME_CATALOG: readonly FrameDescriptor[] = Object.freeze([
  {
    id: 'frame-1',
    label: 'ប្រភេទ 1',
    virtualPath: '/assets/frames/frame-1.svg',
    mime: 'image/svg+xml',
  },
  {
    id: 'frame-2',
    label: 'ប្រភេទ 2',
    virtualPath: '/assets/frames/frame-2.png',
    mime: 'image/png',
  },
  {
    id: 'frame-3',
    label: 'ប្រភេទ 3',
    virtualPath: '/assets/frames/frame-3.png',
    mime: 'image/png',
  },
  {
    id: 'frame-4',
    label: 'ប្រភេទ 4',
    virtualPath: '/assets/frames/frame-4.png',
    mime: 'image/png',
  },
  {
    id: 'frame-5',
    label: 'ប្រភេទ 5',
    virtualPath: '/assets/frames/frame-5.png',
    mime: 'image/png',
  },
  {
    id: 'frame-6',
    label: 'ប្រភេទ 6',
    virtualPath: '/assets/frames/frame-6.png',
    mime: 'image/png',
  },
  {
    id: 'frame-7',
    label: 'ប្រភេទ 7',
    virtualPath: '/assets/frames/frame-7.png',
    mime: 'image/png',
  },
  {
    id: 'frame-8',
    label: 'ប្រភេទ 8',
    virtualPath: '/assets/frames/frame-8.png',
    mime: 'image/png',
  },
  {
    id: 'frame-9',
    label: 'ប្រភេទ 9',
    virtualPath: '/assets/frames/frame-9.png',
    mime: 'image/png',
  },
  {
    id: 'frame-10',
    label: 'ប្រភេទ 10',
    virtualPath: '/assets/frames/frame-10.png',
    mime: 'image/png',
  },
] satisfies FrameDescriptor[] as readonly FrameDescriptor[]);

const FRAME_BY_ID = new Map<string, FrameDescriptor>(
  FRAME_CATALOG.map((entry) => [entry.id, entry]),
);

export function isFrameId(value: unknown): value is FrameId {
  return typeof value === 'string' && FRAME_BY_ID.has(value);
}

export function getFrameDescriptor(id: FrameId): FrameDescriptor {
  const entry = FRAME_BY_ID.get(id);
  if (!entry) {
    throw new Error(`Unknown frame id: ${String(id)}`);
  }
  return entry;
}

export function resolveFrameVirtualPath(
  frameId: FrameChoice,
  customFrame: CustomFrameAsset | null,
): string {
  if (frameId === CUSTOM_FRAME_ID) {
    if (!customFrame) {
      throw new Error('Custom frame asset is missing.');
    }
    return getCustomFrameVirtualPath(customFrame.mime);
  }
  return getFrameDescriptor(frameId).virtualPath;
}

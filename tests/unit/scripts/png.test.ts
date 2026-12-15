import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vite-plus/test';
import { listFiles, walk } from '../../../scripts/lib/files';
import { gzipSize } from '../../../scripts/lib/gzip';
import { isPngSignature, parsePng } from '../../../scripts/lib/png';

function pngHeader(width: number, height: number): Uint8Array {
  const bytes = new Uint8Array(24);
  bytes.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], 0);
  bytes.set([0x49, 0x48, 0x44, 0x52], 12);
  const view = new DataView(bytes.buffer);
  view.setUint32(16, width, false);
  view.setUint32(20, height, false);
  return bytes;
}

const tempDirs: string[] = [];
afterEach(async () => {
  await Promise.all(tempDirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
});

describe('PNG parser and gzip helpers', () => {
  it('parses PNG signature and IHDR dimensions', () => {
    const header = pngHeader(1200, 630);
    expect(isPngSignature(header)).toBe(true);
    expect(parsePng(header)).toEqual({ width: 1200, height: 630, bytes: 24 });
  });

  it('rejects non-PNG, truncated, missing-IHDR, and zero-size inputs', () => {
    expect(() => parsePng(new Uint8Array(23))).toThrow('not a PNG file');
    expect(() => parsePng(new TextEncoder().encode('not a png at all 123456'))).toThrow(
      'not a PNG file',
    );
    const noIhdr = pngHeader(10, 10);
    noIhdr[12] = 0;
    expect(() => parsePng(noIhdr)).toThrow('missing PNG IHDR chunk');
    expect(() => parsePng(pngHeader(0, 10))).toThrow('invalid PNG dimensions');
  });

  it('measures deterministic gzip bytes', () => {
    const bytes = new TextEncoder().encode('cover-maker '.repeat(100));
    expect(gzipSize(bytes)).toBe(gzipSize(bytes));
    expect(gzipSize(bytes)).toBeLessThan(bytes.byteLength);
  });

  it('lists and walks files deterministically', async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), 'cover-maker-files-'));
    tempDirs.push(dir);
    await writeFile(path.join(dir, 'b.txt'), 'b');
    await writeFile(path.join(dir, 'a.txt'), 'a');
    await writeFile(path.join(dir, 'c.txt'), 'c');
    expect(await listFiles(dir)).toEqual(['a.txt', 'b.txt', 'c.txt']);
    expect(await walk(dir)).toEqual([
      path.join(dir, 'a.txt'),
      path.join(dir, 'b.txt'),
      path.join(dir, 'c.txt'),
    ]);
  });
});

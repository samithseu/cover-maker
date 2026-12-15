import { readFile } from 'node:fs/promises';
import path from 'node:path';
import {
  downloadPdf,
  expect,
  fillValidForm,
  gotoApp,
  test,
  trackPage,
  waitForPreview,
  waitForPreviewUpdate,
} from './fixtures';

test.describe('privacy and request hygiene', () => {
  test('uses GET-only requests without bodies and keeps custom frame data out of all persistent storage', async ({
    page,
  }) => {
    const tracker = trackPage(page);
    const requests: Array<{ url: string; method: string; postData: string | null }> = [];
    page.on('request', (request) => {
      requests.push({
        url: request.url(),
        method: request.method(),
        postData: request.postData(),
      });
    });

    await gotoApp(page);
    await fillValidForm(page);
    const image = await waitForPreview(page);
    const initialSrc = await image.getAttribute('src');
    const sampleBytes = await readFile(path.resolve('sample-image.jpg'));
    const frameName = `privacy-secret-${Date.now()}.jpg`;

    await page.locator('#custom-frame-file').setInputFiles({
      name: frameName,
      mimeType: 'image/jpeg',
      buffer: sampleBytes,
    });
    await expect(page.locator('#border-type')).toHaveValue('custom');
    await expect(page.locator('#border-type option[value="custom"]')).toContainText(frameName);
    await waitForPreviewUpdate(page, initialSrc);
    await expect
      .poll(async () => page.evaluate(() => localStorage.getItem('cover-maker:form-draft:v1')))
      .not.toBeNull();
    await downloadPdf(page);

    expect(requests.length).toBeGreaterThan(10);
    for (const request of requests) {
      expect(request.method, `${request.method} ${request.url}`).toBe('GET');
      expect(request.postData, `request body for ${request.url}`).toBeNull();
    }
    expect(tracker.externalRequests).toEqual([]);
    expect(tracker.failedRequests).toEqual([]);
    expect(tracker.consoleErrors).toEqual([]);

    const prefix = Array.from(sampleBytes.subarray(0, 64));
    const suffix = Array.from(sampleBytes.subarray(sampleBytes.length - 64));
    const hits = await page.evaluate(
      async ({ prefixBytes, suffixBytes, secretName }) => {
        const found: string[] = [];
        const nameBytes = Array.from(new TextEncoder().encode(secretName));
        const findBytes = (haystack: Uint8Array, needle: number[]): boolean => {
          if (needle.length === 0 || haystack.length < needle.length) {
            return false;
          }
          const first = needle[0] ?? 0;
          const last = haystack.length - needle.length;
          let position = 0;
          while (position <= last) {
            const foundAt = haystack.indexOf(first, position);
            if (foundAt === -1 || foundAt > last) {
              return false;
            }
            let matches = true;
            for (let index = 1; index < needle.length; index += 1) {
              if (haystack[foundAt + index] !== needle[index]) {
                matches = false;
                break;
              }
            }
            if (matches) {
              return true;
            }
            position = foundAt + 1;
          }
          return false;
        };
        const scanBytes = (bytes: Uint8Array, where: string): void => {
          if (
            findBytes(bytes, prefixBytes) ||
            findBytes(bytes, suffixBytes) ||
            findBytes(bytes, nameBytes)
          ) {
            found.push(where);
          }
        };
        const scanText = (text: string, where: string): void => {
          if (
            text.includes(secretName) ||
            text.includes('customFrame') ||
            text.includes('"frameId":"custom"')
          ) {
            found.push(where);
          }
          scanBytes(new TextEncoder().encode(text), where);
        };
        const scanValue = async (value: unknown, where: string): Promise<void> => {
          if (typeof value === 'string') {
            scanText(value, where);
            return;
          }
          if (value instanceof ArrayBuffer) {
            scanBytes(new Uint8Array(value), where);
            return;
          }
          if (ArrayBuffer.isView(value)) {
            scanBytes(new Uint8Array(value.buffer, value.byteOffset, value.byteLength), where);
            return;
          }
          if (typeof Blob !== 'undefined' && value instanceof Blob) {
            scanBytes(new Uint8Array(await value.arrayBuffer()), where);
            return;
          }
          if (Array.isArray(value)) {
            for (const entry of value) {
              await scanValue(entry, where);
            }
            return;
          }
          if (value && typeof value === 'object') {
            for (const entry of Object.values(value as Record<string, unknown>)) {
              await scanValue(entry, where);
            }
          }
        };

        for (let index = 0; index < localStorage.length; index += 1) {
          const key = localStorage.key(index);
          if (key) {
            scanText(localStorage.getItem(key) ?? '', `localStorage:${key}`);
          }
        }
        for (let index = 0; index < sessionStorage.length; index += 1) {
          const key = sessionStorage.key(index);
          if (key) {
            scanText(sessionStorage.getItem(key) ?? '', `sessionStorage:${key}`);
          }
        }

        const databases =
          typeof indexedDB.databases === 'function' ? await indexedDB.databases() : [];
        for (const info of databases) {
          if (!info.name) {
            continue;
          }
          const db = await new Promise<IDBDatabase>((resolve, reject) => {
            const request = indexedDB.open(info.name as string);
            request.onsuccess = () => resolve(request.result);
            request.onerror = () => reject(request.error);
          });
          try {
            for (const storeName of Array.from(db.objectStoreNames)) {
              const transaction = db.transaction(storeName, 'readonly');
              const store = transaction.objectStore(storeName);
              const values = await new Promise<unknown[]>((resolve, reject) => {
                const request = store.getAll();
                request.onsuccess = () => resolve(request.result as unknown[]);
                request.onerror = () => reject(request.error);
              });
              await scanValue(values, `indexedDB:${info.name}/${storeName}`);
            }
          } finally {
            db.close();
          }
        }

        if (navigator.storage && typeof navigator.storage.getDirectory === 'function') {
          const root = await navigator.storage.getDirectory();
          const walkDirectory = async (
            dir: FileSystemDirectoryHandle,
            prefixPath: string,
          ): Promise<void> => {
            const entries = dir as unknown as {
              entries(): AsyncIterableIterator<[string, FileSystemHandle]>;
            };
            for await (const [entryName, handle] of entries.entries()) {
              const entryPath = `${prefixPath}/${entryName}`;
              if (handle.kind === 'file') {
                const file = await (handle as FileSystemFileHandle).getFile();
                scanBytes(new Uint8Array(await file.arrayBuffer()), `opfs:${entryPath}`);
                scanText(entryName, `opfs-name:${entryPath}`);
              } else if (handle.kind === 'directory') {
                await walkDirectory(handle as FileSystemDirectoryHandle, entryPath);
              }
            }
          };
          await walkDirectory(root, 'opfs:/');
        }

        for (const cacheName of await caches.keys()) {
          const cache = await caches.open(cacheName);
          for (const request of await cache.keys()) {
            if (request.url.includes(secretName) || request.url.includes('custom-frame')) {
              found.push(`cache-url:${cacheName}:${request.url}`);
            }
            const response = await cache.match(request);
            if (response) {
              scanBytes(
                new Uint8Array(await response.arrayBuffer()),
                `cache-body:${cacheName}:${request.url}`,
              );
            }
          }
        }
        return found;
      },
      { prefixBytes: prefix, suffixBytes: suffix, secretName: frameName },
    );
    expect(hits).toEqual([]);
  });
});

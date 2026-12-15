import type { TypstRenderer } from '@myriaddreamin/typst.ts/renderer';
import { loadRendererWasm } from '../assets/loaders';

let rendererPromise: Promise<TypstRenderer> | undefined;
let rendererGeneration = 0;

function getRenderer(): Promise<TypstRenderer> {
  if (!rendererPromise) {
    const generation = rendererGeneration;
    rendererPromise = import('@myriaddreamin/typst.ts/renderer')
      .then(async ({ createTypstRenderer }) => {
        const renderer = createTypstRenderer();
        await renderer.init({
          getModule: () => loadRendererWasm(),
        });
        return renderer;
      })
      .catch((error: unknown) => {
        if (generation === rendererGeneration) {
          rendererPromise = undefined;
        }
        throw error;
      });
  }
  return rendererPromise;
}

export function warmRenderer(): Promise<void> {
  return getRenderer().then(() => undefined);
}

export async function renderVectorToSvg(vector: Uint8Array): Promise<string> {
  const renderer = await getRenderer();
  const artifact = new Uint8Array(vector.byteLength);
  artifact.set(vector);
  return renderer.runWithSession(async (session) => {
    renderer.manipulateData({
      renderSession: session,
      action: 'reset',
      data: artifact,
    });
    return renderer.renderSvg({
      renderSession: session,
      data_selection: {
        body: true,
        defs: true,
        css: true,
        js: false,
      },
    });
  });
}

export function disposeRenderer(): void {
  rendererGeneration += 1;
  rendererPromise = undefined;
}

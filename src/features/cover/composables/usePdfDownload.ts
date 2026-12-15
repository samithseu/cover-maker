import type { CoverInput } from '../../../domain/cover/types';

export const PDF_FILENAME = 'cover-maker.pdf';

export function usePdfDownload(exportPdf: (input: CoverInput) => Promise<Blob>) {
  async function downloadPdf(input: CoverInput): Promise<void> {
    const blob = await exportPdf(input);
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = PDF_FILENAME;
    link.rel = 'noopener';
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => {
      URL.revokeObjectURL(url);
    }, 1000);
  }

  return { downloadPdf };
}

// A page of a PDF (a plan, a sketch, a data sheet) drawn as a picture, to come in like any picture – at the size of its
// paper. pdf.js is loaded only when a PDF is imported; it reads the file in a worker of its own.
import { IMAGE_LIMIT } from '../../utils/imageFile';

/** metres per PDF point (1/72 inch) */
const POINT = 0.0254 / 72;

export interface PdfPicture {
  /** the page as a PNG file */
  file: File;
  /** the paper's size in metres */
  width: number;
  height: number;
}

const loadPdfJs = async () => {
  const [pdfjs, worker] = await Promise.all([import('pdfjs-dist'), import('pdfjs-dist/build/pdf.worker.min.mjs?url')]);
  pdfjs.GlobalWorkerOptions.workerSrc = worker.default;
  return pdfjs;
};

/**
 * Opens the PDF and lets `choose` pick the page (1 … pages) – it is not asked for a file of one page. Null when the
 * choice is cancelled.
 */
export const pdfPicture = async (file: File, choose: (pages: number) => Promise<number | null>): Promise<PdfPicture | null> => {
  const pdfjs = await loadPdfJs();
  const pdf = await pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise;
  try {
    const number = pdf.numPages > 1 ? await choose(pdf.numPages) : 1;
    if (number === null) {
      return null;
    }
    const page = await pdf.getPage(number);
    const paper = page.getViewport({ scale: 1 });
    // as sharp as a picture in a model may be: its longer side IMAGE_LIMIT pixels
    const viewport = page.getViewport({ scale: IMAGE_LIMIT / Math.max(paper.width, paper.height) });
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(viewport.width);
    canvas.height = Math.round(viewport.height);
    // white paper under the drawing – a PDF page is see-through where nothing is drawn
    await page.render({ canvas, canvasContext: canvas.getContext('2d')!, viewport, background: '#ffffff' }).promise;
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
    if (!blob) {
      throw new Error('page not drawn'); // i18n-ignore – the caller shows its own message
    }
    const base = file.name.replace(/\.[^.]+$/, '');
    const name = pdf.numPages > 1 ? `${base} ${number}.png` : `${base}.png`; // i18n-ignore – file name
    return { file: new File([blob], name, { type: 'image/png' }), width: paper.width * POINT, height: paper.height * POINT };
  } finally {
    void pdf.loadingTask.destroy();
  }
};

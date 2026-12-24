/** Unpacks a strip of square pictures into raw pixels, away from the thread that draws. */
addEventListener('message', async ({ data: { url, px, count } }: MessageEvent<{ url: string; px: number; count: number }>) => {
  try {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`${url} answered ${res.status}`);
    const image = await createImageBitmap(await res.blob(), { colorSpaceConversion: 'none' });
    const data = new Uint8Array(px * px * 4 * count);
    const c = new OffscreenCanvas(px, px).getContext('2d', { willReadFrequently: true })!;
    for (let i = 0; i < count; i++) {
      c.drawImage(image, 0, i * px, px, px, 0, 0, px, px);
      data.set(c.getImageData(0, 0, px, px).data, i * px * px * 4);
    }
    image.close();
    postMessage({ data }, { transfer: [data.buffer] });
  } catch (e) {
    postMessage({ error: String(e) });
  }
});

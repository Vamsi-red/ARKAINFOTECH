// Browser-only: turn a photo into a WebP no wider/taller than `max` px before upload.
// SVG (vector logos) and non-images are returned unchanged. If the browser can't encode WebP
// (older Safari), the original file is uploaded instead of a worse fallback.
export async function toWebp(file: File, max = 1920, quality = 0.85): Promise<File> {
  if (!file.type.startsWith("image/") || file.type === "image/svg+xml") return file;
  try {
    const bmp = await createImageBitmap(file);
    const scale = Math.min(1, max / Math.max(bmp.width, bmp.height));
    const w = Math.round(bmp.width * scale), h = Math.round(bmp.height * scale);
    const canvas = document.createElement("canvas");
    canvas.width = w; canvas.height = h;
    canvas.getContext("2d")!.drawImage(bmp, 0, 0, w, h);
    bmp.close();
    const blob = await new Promise<Blob | null>((ok) => canvas.toBlob(ok, "image/webp", quality));
    if (!blob || blob.type !== "image/webp") return file;
    if (file.type === "image/webp" && blob.size >= file.size && scale === 1) return file; // already a small WebP
    return new File([blob], file.name.replace(/\.[a-z0-9]+$/i, "") + ".webp", { type: "image/webp" });
  } catch {
    return file;
  }
}

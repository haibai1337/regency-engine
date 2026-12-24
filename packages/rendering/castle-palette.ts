/** Reversible HD masonry grade. Never used by the indexed Sierra renderer.
 * Low-chroma stone receives a charcoal glaze; gold, foliage and warm earth
 * retain their color. Alpha and spatial detail are unchanged.
 */
export function charcoalMasonry(pixels: Uint8ClampedArray, strength = 1) {
  const amount = Math.max(0, Math.min(1, strength));
  for (let i = 0; i < pixels.length; i += 4) {
    if (!pixels[i + 3]) continue;
    const r = pixels[i]!,
      g = pixels[i + 1]!,
      b = pixels[i + 2]!;
    const high = Math.max(r, g, b),
      low = Math.min(r, g, b);
    // Saturated banners, flames, roofs and vegetation keep their identity.
    const chroma = (high - low) / Math.max(1, high);
    const t = Math.max(0, Math.min(1, (0.36 - chroma) / 0.18));
    const mask = t * t * (3 - 2 * t) * amount;
    const glaze = 0.72 - (0.14 * high) / 255;
    pixels[i] = Math.round(r + (r * glaze - r) * mask);
    pixels[i + 1] = Math.round(g + (g * glaze - g) * mask);
    pixels[i + 2] = Math.round(b + (b * glaze - b) * mask);
  }
}

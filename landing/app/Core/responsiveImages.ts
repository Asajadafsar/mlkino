export type ImageVariants = Record<string, {url: string; width: number; height: number; mime: string}[]>;

const DEFAULTS: Record<string, readonly [string, number, number]> = {
  "/images/properties/apartment.webp": ["/images/properties/apartment-small.webp", 480, 1536],
  "/images/properties/interior.webp": ["/images/properties/interior-small.webp", 480, 1536],
  "/images/properties/hero.webp": ["/images/properties/hero-small.webp", 768, 1600],
};

function sources(src: string, variants?: ImageVariants) {
  const available = variants?.[src];
  if (Array.isArray(available)) {
    const byWidth = new Map<number, string>();
    for (const variant of available) {
      if (variant?.mime === "image/webp" && Number.isInteger(variant.width) && variant.width > 0 &&
          typeof variant.url === "string" && /^(https?:\/\/|\/(?!\/))[^\s,]+$/.test(variant.url)) {
        byWidth.set(variant.width, variant.url);
      }
    }
    if (byWidth.size) return Array.from(byWidth).sort(([a], [b]) => a - b);
  }
  const fallback = DEFAULTS[src];
  return fallback ? [[fallback[1], fallback[0]], [fallback[2], src]] as [number, string][] : [];
}

export function responsiveImage(src: string, sizes: string, variants?: ImageVariants) {
  const widths = sources(src, variants);
  return widths.length > 1
    ? {src: widths[0][1], srcSet: widths.map(([width, url]) => `${url} ${width}w`).join(", "), sizes}
    : {src};
}

export function thumbnailImage(src: string, variants?: ImageVariants) {
  return sources(src, variants)[0]?.[1] || src;
}

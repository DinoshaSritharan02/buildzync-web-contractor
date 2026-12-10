const PROJECT_FALLBACK_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 200" preserveAspectRatio="xMidYMid slice">
  <defs>
    <linearGradient id="bzBg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#F8FAFC"/>
      <stop offset="100%" stop-color="#E2E8F0"/>
    </linearGradient>
    <pattern id="bzGrid" width="24" height="24" patternUnits="userSpaceOnUse">
      <path d="M 24 0 L 0 0 0 24" fill="none" stroke="#CBD5E1" stroke-width="0.7" stroke-opacity="0.45"/>
    </pattern>
  </defs>
  <rect width="320" height="200" fill="url(#bzBg)"/>
  <rect width="320" height="200" fill="url(#bzGrid)"/>
  <g transform="translate(160 100)">
    <rect x="-34" y="-34" width="68" height="68" rx="16" fill="#FFFFFF" fill-opacity="0.9" stroke="#CBD5E1" stroke-width="1.5"/>
    <path d="M-16 14 L-16 -8 L-2 -15 L-2 14 M-2 14 L-2 -3 L14 -3 L14 14 M-20 14 L20 14" fill="none" stroke="#475569" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>
    <path d="M-11 -3 H-7 M-11 3 H-7 M4 3 H9 M4 8 H9" stroke="#64748B" stroke-width="2" stroke-linecap="round"/>
    <circle cx="20" cy="-20" r="4.5" fill="#EA580C"/>
  </g>
</svg>`;

const AVATAR_FALLBACK_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120" preserveAspectRatio="xMidYMid slice">
  <defs>
    <linearGradient id="bzAvBg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#F1F5F9"/>
      <stop offset="100%" stop-color="#CBD5E1"/>
    </linearGradient>
  </defs>
  <rect width="120" height="120" fill="url(#bzAvBg)"/>
  <circle cx="60" cy="44" r="18" fill="#64748B"/>
  <path d="M26 104 C26 82 41 70 60 70 C79 70 94 82 94 104" fill="#64748B"/>
</svg>`;

export const BUILDZYNC_IMAGE_FALLBACK_SRC =
  `data:image/svg+xml;charset=UTF-8,${encodeURIComponent(PROJECT_FALLBACK_SVG)}`;

export const BUILDZYNC_AVATAR_FALLBACK_SRC =
  `data:image/svg+xml;charset=UTF-8,${encodeURIComponent(AVATAR_FALLBACK_SVG)}`;

const installedDocuments = new WeakSet<Document>();

export function isFallbackImageSrc(src: string | null | undefined): boolean {
  return src === BUILDZYNC_IMAGE_FALLBACK_SRC || src === BUILDZYNC_AVATAR_FALLBACK_SRC;
}

function resolveFallbackSrc(img: HTMLImageElement): string {
  const hint = `${img.className} ${img.alt}`.toLowerCase();
  const isAvatar = /\b(avatar|portrait|profile|staff|member)\b/.test(hint);
  return isAvatar ? BUILDZYNC_AVATAR_FALLBACK_SRC : BUILDZYNC_IMAGE_FALLBACK_SRC;
}

export function applyImageFallback(img: HTMLImageElement): void {
  const currentSrc = img.getAttribute('src') ?? img.src;
  if (isFallbackImageSrc(currentSrc)) {
    return;
  }
  img.dataset['bzFallbackApplied'] = '1';
  img.classList.add('bz-img-fallback');
  img.src = resolveFallbackSrc(img);
}

/**
 * Installs capture-phase listeners on `document` so any failed <img> anywhere
 * in the application automatically displays a crisp BuildZync architectural or
 * avatar placeholder instead of the browser's broken-image glyph, while still
 * allowing dynamically bound [src] changes to recover cleanly.
 */
export function installGlobalImageFallback(doc: Document): void {
  if (installedDocuments.has(doc)) {
    return;
  }
  installedDocuments.add(doc);

  doc.addEventListener(
    'error',
    (event: Event) => {
      const target = event.target;
      if (target instanceof HTMLImageElement) {
        applyImageFallback(target);
      }
    },
    true,
  );

  doc.addEventListener(
    'load',
    (event: Event) => {
      const target = event.target;
      if (target instanceof HTMLImageElement && !isFallbackImageSrc(target.getAttribute('src') ?? target.src)) {
        delete target.dataset['bzFallbackApplied'];
        target.classList.remove('bz-img-fallback');
      }
    },
    true,
  );
}

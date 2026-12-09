import {
  BUILDZYNC_AVATAR_FALLBACK_SRC,
  BUILDZYNC_IMAGE_FALLBACK_SRC,
  installGlobalImageFallback,
} from './image-fallback';

describe('installGlobalImageFallback', () => {
  it('replaces broken project/site image src with the architectural placeholder and prevents loops', () => {
    const doc = document.implementation.createHTMLDocument('test');
    installGlobalImageFallback(doc);

    const img = doc.createElement('img');
    img.src = '/missing/lotus-tower.jpg';
    img.alt = 'Lotus tower';
    img.className = 'cover-img';
    doc.body.appendChild(img);

    img.dispatchEvent(new Event('error', { bubbles: false }));

    expect(img.dataset['bzFallbackApplied']).toBe('1');
    expect(img.classList.contains('bz-img-fallback')).toBe(true);
    expect(img.src).toBe(BUILDZYNC_IMAGE_FALLBACK_SRC);

    // Subsequent error event on the placeholder itself must be ignored
    img.dispatchEvent(new Event('error', { bubbles: false }));
    expect(img.src).toBe(BUILDZYNC_IMAGE_FALLBACK_SRC);
  });

  it('uses the avatar placeholder when the failing image is an avatar', () => {
    const doc = document.implementation.createHTMLDocument('avatar-test');
    installGlobalImageFallback(doc);

    const img = doc.createElement('img');
    img.src = '/missing/staff.jpg';
    img.className = 'assignee-chip-avatar';
    doc.body.appendChild(img);

    img.dispatchEvent(new Event('error', { bubbles: false }));

    expect(img.dataset['bzFallbackApplied']).toBe('1');
    expect(img.src).toBe(BUILDZYNC_AVATAR_FALLBACK_SRC);
  });

  it('clears fallback marker when a valid new src loads on the same img element', () => {
    const doc = document.implementation.createHTMLDocument('recover-test');
    installGlobalImageFallback(doc);

    const img = doc.createElement('img');
    img.src = '/missing/photo-1.jpg';
    doc.body.appendChild(img);

    img.dispatchEvent(new Event('error', { bubbles: false }));
    expect(img.src).toBe(BUILDZYNC_IMAGE_FALLBACK_SRC);

    img.src = 'data:image/png;base64,iVBORw0KGgo=';
    img.dispatchEvent(new Event('load', { bubbles: false }));

    expect(img.dataset['bzFallbackApplied']).toBeUndefined();
    expect(img.classList.contains('bz-img-fallback')).toBe(false);
  });
});

// A lazy image may finish selecting its source after pushState changes the
// document directory. Bind every catalog candidate to the site root.
const root = new URL('../', import.meta.url);
export const assetURL = name => new URL(name, root).href;

// Set sizes and srcset first to avoid starting an unnecessary full-size fetch.
export function picture(image, item, sizes) {
    if (item.sources?.length) {
        image.sizes = sizes;
        image.srcset = item.sources.map(([name, width]) =>
            assetURL(name) + ' ' + width + 'w').join(', ');
    } else {
        image.removeAttribute('srcset');
        image.removeAttribute('sizes');
    }
    image.src = assetURL(item.preview || item['data-src'] || item.src);
    waitForImage(image);
}

// Native lazy loading still decides when to request the file. Keep the
// placeholder on the image itself so it follows drags, crops and zoom.
export function waitForImage(image) {
    if (image.complete || image.hasAttribute('aria-busy')) return;
    image.setAttribute('aria-busy', 'true');
    const delay = setTimeout(() => {
        if (!image.complete) image.classList.add('waiting-image');
    }, 160);
    function finish() {
        if (!image.complete) return;
        clearTimeout(delay);
        image.removeEventListener('load', finish);
        image.removeEventListener('error', retry);
        image.removeAttribute('aria-busy');
        if (!image.classList.contains('waiting-image')) return;
        image.classList.remove('waiting-image');
        if (image.naturalWidth && image.isConnected && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
            image.animate({opacity:[0,1]}, {duration:290, easing:'ease-out'});
        }
    }
    // Cover and project readers may select an alternate source on error.
    function retry() { setTimeout(finish, 0); }
    image.addEventListener('load', finish);
    image.addEventListener('error', retry);
}

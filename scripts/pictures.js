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
}

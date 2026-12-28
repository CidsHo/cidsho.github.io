import {icon} from './icons.js';

export function mount({signal, position, page = document.getElementById('page')}) {
    // Images keep a fixed aspect ratio while the browser swaps between resolutions.
    const reader = document.querySelector('.project-pages');
    const container = reader.closest('.photo-container');
    const bands = [...reader.querySelectorAll('img')];
    const fittedSizes = bands[0].sizes;
    const desktop = matchMedia('(min-width: 900px)');
    const zoomable = () => desktop.matches || document.body.classList.contains('reading');

    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'project-zoom reader-zoom sheet-action';
    (page.querySelector('.sheet-tools') || page).append(button);

    function changeWidth(expand, anchor = innerHeight / 2, x = innerWidth / 2) {
        const before = reader.getBoundingClientRect();
        const position = Math.max(0, Math.min(1, (anchor - before.top) / before.height));
        container.classList.toggle('expanded', expand);
        label();
        if (!expand) reader.scrollLeft = 0;
        const after = reader.getBoundingClientRect();
        if (expand && reader.scrollWidth > reader.clientWidth) {
            const ratio = (x - before.left) / before.width;
            reader.scrollLeft = ratio * reader.scrollWidth - (x - after.left);
        }
        for (const band of bands) band.sizes = expand
            ? '(max-width: 899px) max(170vw, 760px), (max-width: 1200px) and (pointer: coarse) 150vw, (min-width: 2000px) 1920px, calc(100vw - 80px)' : fittedSizes;
        const shift = after.top - before.top + position * (after.height - before.height);
        window.scrollBy({ top: shift, behavior: 'instant' });
    }

    function label() {
        const active = container.classList.contains('expanded');
        const en = document.documentElement.lang === 'en';
        button.setAttribute('aria-pressed', String(active));
        button.title = active ? (en ? 'Fit to page' : '还原大小') : (en ? 'Enlarge project' : '放大作品');
        button.setAttribute('aria-label', button.title);
        button.replaceChildren(icon(active ? 'shrink' : 'zoom'));
    }
    function enableZoom() {
        button.hidden = !zoomable();
        if (button.hidden && container.classList.contains('expanded')) changeWidth(false);
        label();
    }
    button.addEventListener('click', () => changeWidth(!container.classList.contains('expanded')));
    page.addEventListener('work-language',label,{signal});
    if (!document.body.classList.contains('reading')) document.addEventListener('keydown', event => {
        if (event.key === 'Escape' && container.classList.contains('expanded')) changeWidth(false);
    },{signal});
    desktop.addEventListener('change', enableZoom, {signal});
    enableZoom();

    // If one rendition fails, try just the other one. Never fetch the giant original.
    for (const band of bands) {
        function retry() {
            band.removeEventListener('error', retry);
            const alternative = band.srcset.split(', ').map(item => item.split(' ')[0])
                .find(url => new URL(url, document.baseURI).href !== band.currentSrc);
            if (!alternative) return;
            band.removeAttribute('srcset');
            band.src = alternative;
        }
        if (band.complete && !band.naturalWidth) retry();
        else band.addEventListener('error', retry);
    }

    if (position.expanded && zoomable()) {
        changeWidth(true);
        if (position.left != null) reader.scrollLeft = position.left;
    }
    return {snapshot: () => ({expanded: container.classList.contains('expanded'), left:reader.scrollLeft})};
}

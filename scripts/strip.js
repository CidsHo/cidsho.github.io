import {assetURL, waitForImage} from './pictures.js';

// An inert first screen for each neighbour, with no embedded players,
// controllers, extra album pages or hidden copies of a long document.
function leadImage(source, base) {
    const image = new Image();
    image.alt = '';
    image.decoding = 'async';
    image.fetchPriority = 'low';
    for (const key of ['width','height']) {
        if (source.hasAttribute(key)) image.setAttribute(key, source.getAttribute(key));
    }
    if (source.srcset) {
        image.sizes = source.matches('.photo-image') ? '(max-width: 900px) 96vw, 1050px' : source.sizes;
        image.srcset = source.srcset.split(', ').map(candidate => {
            const [file, size] = candidate.split(' ');
            return new URL(file, base).href + ' ' + size;
        }).join(', ');
    }
    image.src = new URL(source.getAttribute('src'), base);
    waitForImage(image);
    return image;
}

const translate = distance => 'translate3d(' + distance + 'px,0,0)';

export function strip({page, surface, signal, templateFor, reduced, decorate}) {
    const peers = new Map();
    let active, span, settling = [], locked = false;
    let offset = 0;

    function load(direction, link) {
        if (!link || peers.has(direction) || reduced.matches) return;
        const url = new URL(assetURL(link));
        // Private readers always go through the router's fresh session check.
        if (url.pathname.includes('/private/')) return;
        const frame = document.createElement('div');
        frame.className = 'peer-frame';
        frame.inert = true;
        frame.setAttribute('aria-hidden', 'true');
        const card = document.createElement('div');
        card.className = 'peer';
        frame.append(card);
        peers.set(direction, frame);
        page.append(frame);
        Promise.resolve(templateFor(url)).then(({page:source}) => {
            if (signal.aborted) return;
            const kind = source.dataset.page;
            frame.dataset.kind = kind;
            const images = source.querySelectorAll('img.photo-image,.project-sheet img,.blog-banner img,.long-image');
            const first = images[0];
            const heading = source.querySelector('.photo-title,.blog-title');
            if (first) {
                if (kind === 'photo' && images.length === 1 && first.width && first.height) {
                    frame.style.setProperty('--natural', 75 * first.width / first.height + 'svh');
                }
                for (const image of [...images].slice(0,kind === 'project' ? 2 : 1)) {
                    card.append(leadImage(image,url));
                }
            }
            if ((kind === 'photo' || kind === 'blog') && heading) {
                const caption = document.createElement('div');
                caption.className = 'peer-caption';
                const name = document.createElement('h2');
                name.textContent = heading.textContent;
                if (heading.dataset.en) name.dataset.en = heading.dataset.en;
                caption.append(name);
                for (const row of heading.parentElement.querySelectorAll('.work-meta,.photo-tags')) {
                    caption.append(row.cloneNode(true));
                }
                decorate(caption);
                card.append(caption);
            }
            // A gesture can start before a cold template has arrived. Recheck
            // spacing once its measured aspect ratio becomes available.
            if (active === frame && !locked && offset && !settling.length) {
                span = undefined;
                drag(offset);
            }
        }).catch(() => {
            peers.delete(direction);
            frame.remove();
        });
    }
    function stop() {
        for (const motion of settling) motion.cancel();
        settling = [];
    }
    function select(direction) {
        const frame = peers.get(direction);
        if (active === frame && span) return;
        if (active) active.style.visibility = '';
        active = frame;
        const width = surface.offsetWidth;
        span = (width + (frame?.firstElementChild.offsetWidth || width)) / 2 + 16;
        if (frame?.isConnected) {
            frame.style.transform = translate(direction * span);
            frame.style.opacity = '0';
            frame.style.visibility = 'visible';
        }
    }
    function drag(dx) {
        if (locked || reduced.matches) return;
        stop();
        offset = dx;
        const direction = dx > 0 ? -1 : 1;
        select(direction);
        const distance = Math.min(Math.abs(dx), span);
        surface.style.transform = translate(-direction * distance);
        surface.style.opacity = String(Math.min(1, 3 * (1 - distance / span)));
        if (active) {
            active.style.transform = translate(direction * (span - distance));
            active.style.opacity = String(Math.min(1, distance / 50));
        }
        return distance/span;
    }
    async function settle(direction = 0) {
        if (locked || reduced.matches) return;
        stop();
        locked = !!direction;
        if (direction) select(direction);
        else if (!span) return;
        const side = direction || (active === peers.get(-1) ? -1 : 1);
        function animate(node, x, opacity) {
            const current = getComputedStyle(node);
            const motion = node.animate([
                {transform:current.transform, opacity:current.opacity}, {transform:translate(x), opacity}
            ], {duration:direction ? 270 : 190, easing:'cubic-bezier(.2,.72,.24,1)',fill:'forwards'});
            settling.push(motion);
        }
        animate(surface, -direction * span, direction ? 0 : 1);
        if (active) animate(active, direction ? 0 : side * span, direction ? 1 : 0);
        const pending = settling;
        await Promise.allSettled(pending.map(a => a.finished));
        if (!direction && pending === settling) {
            stop();
            surface.style.removeProperty('transform');
            surface.style.removeProperty('opacity');
            if (active) active.style.visibility = '';
            active = span = undefined;
        }
    }
    signal.addEventListener('abort', stop);
    return {load, drag, settle};
}

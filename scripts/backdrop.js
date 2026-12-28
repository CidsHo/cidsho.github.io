import {assetURL} from './pictures.js';

// The live gallery is parked during reading. Keep its coordinates and paint
// only thumbnails around the current and incoming positions. Never mount a
// second copy of the page, navigation, focus targets or private controls.
export function galleryBackdrop(grid, opener, node) {
    const start = scrollY;
    const viewport = innerHeight;
    const bar = document.querySelector('.work-bar');
    const inset = document.querySelector('.site-header').offsetHeight +
        (getComputedStyle(bar).position === 'sticky' ? bar.offsetHeight : 0);
    const maximum = Math.max(0,document.documentElement.scrollHeight - viewport);
    const cards = new Map();
    for (const anchor of grid.querySelectorAll('.work-link,.list-link')) {
        const rect = anchor.getBoundingClientRect();
        const image = anchor.querySelector('.portfolio-image');
        const box = image?.parentElement.getBoundingClientRect() || rect;
        const center = rect.top + Math.min(rect.height,viewport-inset-32)/2;
        const target = Math.round(start + center - (viewport+inset)/2);
        cards.set(assetURL(anchor.getAttribute('href')), {
            anchor, rect, image, box, top:box.top+start,
            y:anchor === opener ? start : Math.max(0,Math.min(maximum,target))
        });
    }
    const track = document.createElement('div');
    track.className = 'gallery-track';
    node.append(track);
    let y = start, next, travel = 0, motion;
    function paint(destination) {
        const distance = destination-y;
        // Wraparound uses just the two end screens, without fetching every
        // cover in between or scrolling through a blank stretch.
        travel = Math.sign(distance)*Math.min(Math.abs(distance),viewport);
        const tiles = [];
        for (const card of cards.values()) {
            const {anchor,box,image,top} = card;
            const here = top < y+viewport && top+box.height > y;
            if (!here && (top >= destination+viewport || top+box.height <= destination)) continue;
            if (!card.tile) {
                const tile = card.tile = document.createElement(image ? 'img' : 'span');
                if (image) {
                    tile.alt = '';
                    if (!image.currentSrc && image.srcset) {
                        tile.sizes = image.sizes;
                        tile.srcset = image.srcset;
                    }
                    tile.src = image.currentSrc || image.src;
                } else tile.textContent = anchor.textContent;
                Object.assign(tile.style,{left:box.left+'px',width:box.width+'px',height:box.height+'px'});
            }
            card.tile.style.top = (here ? top-y : top-destination+travel)+'px';
            tiles.push(card.tile);
        }
        track.replaceChildren(...tiles);
    }
    const shift = fraction => 'translate3d(0,'+(-travel*fraction)+'px,0)';
    function move(link, fraction, duration = 0) {
        if (link && next !== link) {
            next = link;
            paint(cards.get(assetURL(link))?.y ?? y);
        }
        const from = duration && getComputedStyle(track).transform;
        motion?.cancel();
        const transform = shift(fraction);
        track.style.transform = transform;
        if (duration && travel) {
            motion = track.animate([{transform:from},{transform}],{
                duration,easing:'cubic-bezier(.2,.72,.24,1)'
            });
        }
    }
    function commit(url) {
        const card = cards.get(url.href);
        if (!card) return;
        y = card.y;
        next = null;
        motion?.cancel();
        track.style.transform = '';
        paint(y);
        const {rect,anchor} = card;
        return {anchor,y,rect:new DOMRect(rect.x,rect.y+start-y,rect.width,rect.height)};
    }
    paint(start);
    return {node,move,commit};
}

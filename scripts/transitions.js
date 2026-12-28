// Normal tab switches stay live. A sheet transition captures only the viewport,
// so even a multi-screen project folds from the part currently being read.
let entering = [];
let sheetMotion;
const reduced = () => document.hidden || matchMedia('(prefers-reduced-motion: reduce)').matches;
export function changePage(update, {animate, returning, opening} = {}) {
    sheetMotion?.skipTransition();
    for (const motion of entering) motion.cancel();
    entering = [];
    if (returning || opening) {
        if (animate && !reduced()) return fold(update, returning || opening, !!opening);
        update();
        return;
    }
    const moved = update();
    if (!animate || moved || reduced()) return;
    // Leave the shared header and floating controls in their fixed coordinate
    // space. The incoming content is interactive throughout the transition.
    const parts = document.querySelectorAll('#page :is(#stage,.screen-text,.contact-section,.about-left,.about-right,.title-ink,.portfolio-container)');
    for (const [index, part] of parts.entries()) {
        const frames = {opacity:[0,1]};
        if (!part.matches('.portfolio-container,.about-right')) frames.translate = ['0 13px','0 0'];
        entering.push(part.animate(frames,{
            duration:400, delay:index*42, fill:'backwards', easing:'cubic-bezier(.22,.65,.22,1)'
        }));
    }
}

function clipped(box, top = 0) {
    const x = Math.max(0,box.left), y = Math.max(top,box.top);
    const w = Math.min(innerWidth,box.right)-x, h = Math.min(innerHeight,box.bottom)-y;
    return w > 1 && h > 1 ? {x:x+w/2, y:y+h/2, w, h} : null;
}

// Both directions use one crop and one transform. The paper always
// scales uniformly, even when a portrait opens from a landscape cover.
async function fold(update, {anchor,rect}, opening) {
    const header = document.querySelector('.site-header').getBoundingClientRect().bottom;
    const html = document.documentElement;
    const readPaper = () => document.querySelector('.work-surface');
    let paper = !opening && readPaper();
    let from = paper && clipped(paper.getBoundingClientRect(),header);
    let to = opening && clipped(rect,header);
    if (!(opening ? to : from)) return update();

    if (!document.startViewTransition) {
        if (opening) {
            update();
            paper = readPaper();
            from = paper && clipped(paper.getBoundingClientRect(),header);
        } else to = clipped(rect,header);
        if (from && to) {
            const scale = Math.min(1,to.w/from.w,to.h/from.h);
            const box = paper.getBoundingClientRect();
            const motion = paper.animate([
                {transform:getComputedStyle(paper).transform, opacity:1},
                {transform:'translate('+(to.x-from.x)+'px,'+(to.y-box.top-scale*(from.y-box.top))+'px) scale('+scale+')',opacity:0}
            ],{direction:opening?'reverse':'normal',duration:310,easing:'ease-in-out',fill:'both'});
            entering.push(motion);
            await motion.finished.catch(()=>{});
            motion.cancel();
        }
        if (!opening) update();
        return;
    }
    const mask = (w,h,r) => 'inset(' + [from.y-h/2,innerWidth-from.x-w/2,
        innerHeight-from.y-h/2,from.x-w/2].join('px ') + 'px round '+r+'px)';
    const transition = document.startViewTransition(() => {
        update();
        if (opening) {
            paper = readPaper();
            from = paper && clipped(paper.getBoundingClientRect(),header);
        } else {
            to = anchor.isConnected && clipped(anchor.getBoundingClientRect(),header);
        }
        if (!to || !from) return transition.skipTransition();
        const scale = Math.max(to.w/from.w,to.h/from.h);
        html.style.setProperty('--fold-pivot',from.x+'px '+from.y+'px');
        html.style.setProperty('--fold-start',mask(from.w,from.h,18));
        html.style.setProperty('--fold-end',mask(to.w/scale,to.h/scale,12/scale));
        html.style.setProperty('--fold-move','translate('+(to.x-from.x)+'px,'+(to.y-from.y)+'px) scale('+scale+')');
        if (!opening) anchor.classList.add('fold-target');
        html.classList.add(opening ? 'opening-work' : 'folding-work');
    });
    sheetMotion = transition;
    transition.ready.catch(()=>{});
    transition.finished.catch(()=>{}).then(() => {
        anchor.classList.remove('fold-target');
        if (sheetMotion !== transition) return;
        sheetMotion = null;
        html.classList.remove('folding-work','opening-work');
        for (const key of ['pivot','start','end','move']) html.style.removeProperty('--fold-'+key);
    });
    await transition.updateCallbackDone;
}

// Use the same path for a sort and for a work moving between two collections.
// Read all positions before cancelling animations so a reversal starts mid-flight.
const moving = new WeakMap();
const visible = r => r.width && r.top < innerHeight && r.bottom > 0;
const offset = (x, y, s = 1) => 'translate(' + x + 'px,' + y + 'px) scale(' + s + ')';
const selector = '.portfolio-item, .work-list > li';
const key = card => (card.matches('a') ? card : card.querySelector('a'))?.getAttribute('href');

function capture(root) {
    const before = new Map();
    const cards = root.querySelectorAll(selector);
    for (const card of cards) before.set(key(card), card.getBoundingClientRect());
    for (const card of cards) moving.get(card)?.cancel();
    return before;
}

function play(card, frames, delay = 0) {
    moving.get(card)?.cancel();
    const motion = card.animate(frames, {
        duration: 420, delay, fill:'backwards', easing:'cubic-bezier(.22,.75,.2,1)'
    });
    moving.set(card, motion);
    motion.onfinish = motion.oncancel = () => {
        if (moving.get(card) === motion) moving.delete(card);
    };
}

function arc(x, y, scale, width) {
    const bend = Math.min(.32, width * .56 / Math.hypot(x, y));
    const frames = [];
    for (let step = 1; step < 8; step++) {
        const t = step / 8;
        const curve = Math.sin(t * Math.PI) * bend;
        frames.push({transform:offset(x * (1 - t) - y * curve,
            y * (1 - t) + x * curve, scale + (1 - scale) * t)});
    }
    return frames;
}

function path(card, from, to) {
    const x = from.left - to.left;
    const y = from.top - to.top;
    if (!x && !y && from.width === to.width) return play(card, [{opacity:.2}, {opacity:1}]);
    const scale = from.width / to.width;
    const travel = Math.sign(y) * Math.min(Math.abs(y), innerHeight * .2);
    const frames = [visible(from)
        ? {transform:offset(x, y, scale), opacity:1}
        : {transform:offset(x * .25, travel, .97), opacity:0}];
    if (visible(from) && visible(to) && card.classList.contains('portfolio-item')) {
        frames.push(...arc(x, y, scale, to.width));
    }
    frames.push(visible(to)
        ? {transform:'none', opacity:1}
        : {transform:offset(x * .75, y - travel, scale * .97), opacity:0});
    play(card, frames);
}

export function reorder(grid, update) {
    if (reduced()) return update();
    const before = capture(grid);
    update();
    for (const card of grid.querySelectorAll(selector)) {
        const from = before.get(key(card));
        const to = card.getBoundingClientRect();
        if (from?.width && to.width && (visible(from) || visible(to))) path(card, from, to);
    }
}

// The caller restores each tab's scroll position before running this second
// pass. Never touch hidden panes or copy images into temporary DOM nodes.
export function switchCollection(root, direction, changedView) {
    if (reduced() || !root) return;
    const before = capture(root);
    return target => {
        const cards = [...target.querySelectorAll(selector)].map(card => ({
            card, from:before.get(key(card)), to:card.getBoundingClientRect()
        }));
        // The title and timeline controls are not cards, but should enter
        // with the first row when their collection changes.
        const extras = changedView ? '.title-ink, #subviews, #year-filter, #portfolio-grid .timeline-year > h3'
            : '#portfolio-grid .timeline-year > h3';
        for (const item of document.querySelectorAll(extras)) {
            if (visible(item.getBoundingClientRect())) play(item, [{opacity:0},{opacity:1}]);
        }
        const slots = [...before.values()].filter(visible);
        let index = 0;
        for (const {card, from, to} of cards) {
            if (!visible(to)) continue;
            if (from && visible(from) && Math.abs(Math.log(from.width / to.width)) < .8) {
                path(card, from, to);
            } else {
                // Unrelated works can still follow the old rows. Bound the
                // travel when a timeline turns into a multi-column grid.
                const slot = slots[index];
                const shift = slot ? Math.max(-120, Math.min(120, slot.top - to.top)) : 0;
                const dx = card.matches('li') ? 0 : direction * Math.min(84, to.width * .24);
                const dy = Math.abs(shift) > 32 ? shift : Math.min(to.height * .38, 44 + (index % 3) * 13);
                play(card, [
                    {transform:offset(dx, dy, .96), opacity:0},
                    ...(dx ? arc(dx, dy, .96, to.width) : []),
                    {transform:'none', opacity:1}
                ], Math.min(index * 13, 78));
            }
            index++;
        }
    };
}

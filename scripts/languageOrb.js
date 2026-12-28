import {orbit} from './orbit.js';

// The saved position is relative to the viewport, shared between live tabs.
let spot;
const clamp = (v, min, max) => Math.max(min, Math.min(v,max));

export function markLanguage(button, code, action) {
    const glyph = document.createElement('span');
    glyph.textContent = code;
    glyph.setAttribute('aria-hidden','true');
    const previous = button.querySelector('span');
    if (previous) previous.replaceWith(glyph);
    else button.replaceChildren(glyph,...button.querySelectorAll('.satellite'));
    button.title = action;
    button.setAttribute('aria-label',action);
}

// The invisible counterpart contributes its intrinsic size, never its text
// to the accessibility tree. The real label is the only animated element.
export function translated(zh, en, english) {
    if (!en || zh === en) return document.createTextNode(zh);
    const pair = document.createElement('span');
    pair.className = 'translation';
    const label = document.createElement('span');
    label.textContent = english ? en : zh;
    pair.dataset.other = english ? zh : en;
    pair.dataset.textLang = english ? 'en' : 'zh';
    pair.append(label);
    return pair;
}

export function syncText(root, english) {
    const lang = english ? 'en' : 'zh';
    for (const pair of root.querySelectorAll('.translation')) {
        if (pair.dataset.textLang === lang) continue;
        const label = pair.firstElementChild;
        const other = pair.dataset.other;
        pair.dataset.other = label.textContent;
        pair.dataset.textLang = lang;
        label.textContent = other;
    }
}

function scatter(page, out) {
    // Never fade a whole card or toolbar. Dates share a row with titles.
    const elements = page.querySelectorAll(
        '.translation > span, #view-name, .year-readout.all, [data-changing], ' +
        '.work-place [lang]:not([hidden]), .edition span[lang]'
    );
    const visible = Array.from(elements).filter(node => {
        if (node.closest('[aria-hidden=true], [hidden], .peer-frame, dialog:not([open])')) return false;
        if (node.checkVisibility && !node.checkVisibility({opacityProperty:true,visibilityProperty:true})) return false;
        if (node.closest('.edition, .work-place')) {
            const siblings = [...node.parentNode.querySelectorAll(':scope > span[lang]')];
            if (!siblings.some(el => el.textContent !== node.textContent)) return false;
        }
        const r = node.getBoundingClientRect();
        return r.width && r.top < innerHeight && r.bottom > 0 && r.right > 0 && r.left < innerWidth;
    });
    return visible.map(node => node.animate(
        [{filter:'blur(0px)',opacity:1},{filter:'blur(5px)',opacity:0}], {
            duration:out ? 190 : 300, direction:out ? 'normal' : 'reverse',
            easing:'ease-in', fill:out ? 'forwards' : 'none'
        }));
}

export function languageOrb(page, signal, change, menu) {
    const button = page.querySelector('#languageToggle');
    const holder = button.closest('.language-switcher') || button;
    const opts = {signal};
    const reduced = matchMedia('(prefers-reduced-motion: reduce)');
    const spin = orbit(button,signal);
    // The button follows the pointer exactly. Only the label and ring
    // lag behind, with a few pixels of travel even during a quick flick.
    let returnFrame;
    function drift(dx,dy) {
        if (reduced.matches) return;
        const scale = Math.min(.48, 3/Math.max(1,Math.hypot(dx,dy)));
        button.style.setProperty('--lag-x', -dx*scale+'px');
        button.style.setProperty('--lag-y', -dy*scale+'px');
        cancelAnimationFrame(returnFrame);
        returnFrame = requestAnimationFrame(() => {
            returnFrame = requestAnimationFrame(center);
        });
    }
    function center() {
        button.style.removeProperty('--lag-x');
        button.style.removeProperty('--lag-y');
    }
    button.addEventListener('pointerenter',e => { if (e.pointerType === 'mouse') spin(); },opts);
    let drag, suppress, timer, busy = false;
    const gap = 12;

    function limits() {
        const size = button.offsetWidth;
        const pad = Math.max(16,parseFloat(getComputedStyle(holder).getPropertyValue('--bottom-pad')) || 0);
        return {size, x:innerWidth-size-16, y:innerHeight-size-pad};
    }
    function place(x, y, settle) {
        const bounds = limits();
        x = clamp(x,gap,bounds.x);
        y = clamp(y,gap,bounds.y);
        const dock = page.querySelector('#dock-toggle');
        if (dock && settle) {
            const r = (dock.offsetWidth ? dock : page.querySelector('.work-controls')).getBoundingClientRect();
            if (x < r.right+8 && x+bounds.size+8 > r.left && y < r.bottom+8 && y+bounds.size+8 > r.top) {
                x = r.left - bounds.size - 10;
            }
        }
        holder.style.left = x + 'px';
        holder.style.top = y + 'px';
        if (menu) {
            holder.classList.toggle('near-left', x < bounds.x/2);
            holder.classList.toggle('near-top', y < bounds.y/2);
        }
        return {x:x/bounds.x,y:y/bounds.y};
    }
    function restore() {
        if (!holder.isConnected) return;
        const bounds = limits();
        place(bounds.x*(spot?.x ?? 1), bounds.y*(spot?.y ?? 1), true);
    }
    restore();
    window.addEventListener('resize',restore,opts);
    const resize = new ResizeObserver(restore);
    resize.observe(button);
    signal.addEventListener('abort', () => {
        cancelAnimationFrame(returnFrame);
        resize.disconnect();
        clearTimeout(timer);
    });

    button.addEventListener('pointerdown', event => {
        if (!event.isPrimary || event.button) return;
        suppress = false;
        const {clientX:x,clientY:y} = event;
        drag = {id:event.pointerId,x,y,lastX:x,lastY:y,left:holder.offsetLeft,top:holder.offsetTop};
        button.setPointerCapture(drag.id);
        if (menu) timer = setTimeout(() => {
            suppress = true;
            menu();
        }, 510);
    }, opts);
    button.addEventListener('pointermove', event => {
        if (event.pointerId !== drag?.id) return;
        const {clientX:x,clientY:y} = event;
        if (!drag.moved && Math.hypot(x-drag.x,y-drag.y)<6) return;
        clearTimeout(timer);
        drag.moved = suppress = true;
        place(drag.left+x-drag.x,drag.top+y-drag.y,false);
        drift(x-drag.lastX,y-drag.lastY);
        button.classList.add('flow');
        drag.lastX = x;
        drag.lastY = y;
    }, opts);
    function release(event) {
        if (drag?.id !== event.pointerId) return;
        clearTimeout(timer);
        if (drag.moved) {
            spot = place(holder.offsetLeft,holder.offsetTop,true);
            button.classList.remove('flow');
        }
        center();
        drag = null;
    }
    for (const type of ['pointerup','pointercancel','lostpointercapture']) button.addEventListener(type,release,opts);
    if (menu) {
        button.addEventListener('contextmenu',e => { e.preventDefault(); clearTimeout(timer); menu(); },opts);
        button.addEventListener('keydown', e => {
            if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
                e.preventDefault();
                menu();
            }
        },opts);
    }
    async function switchText(apply) {
        if (busy || !page.isConnected) return;
        busy = true;
        const motion = !reduced.matches;
        try {
            if (motion) {
                spin();
                const out = scatter(page,true);
                button.classList.remove('wipe');
                void button.offsetWidth;
                button.classList.add('wipe');
                const wipe = button.firstElementChild.animate(
                    [{clipPath:'inset(0)'},{clipPath:'inset(0 0 0 100%)'}],{duration:230});
                await wipe.finished.catch(() => {});
                out.forEach(a=>a.cancel());
            }
            if (signal.aborted || !page.isConnected) return;
            apply();
            if (motion) scatter(page,false);
        } finally {
            busy = false;
        }
    }
    button.addEventListener('click', e => {
        if (e.detail && suppress) { suppress = false; return; }
        if (!busy) change();
    },opts);
    return {switchText,restore};
}

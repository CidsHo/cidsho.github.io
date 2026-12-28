import {translated} from './languageOrb.js';
import { picture } from './pictures.js';

export function element(type, className, value) {
    const node = document.createElement(type);
    if (className) node.className = className;
    if (value) node.textContent = value;
    return node;
}

function turn(element, change, signal) {
    let start;
    let dragged = false;
    element.addEventListener('pointerdown', event => {
        dragged = false;
        if (!event.isPrimary || event.button !== 0) return;
        start = {id:event.pointerId, x:event.clientX, y:event.clientY};
    }, {signal});
    element.addEventListener('pointermove', event => {
        if (start?.id !== event.pointerId) return;
        const dx = event.clientX - start.x;
        const dy = event.clientY - start.y;
        if (!dragged && Math.abs(dy) > Math.abs(dx) && Math.abs(dy) > 8) {
            start = null;
            return;
        }
        if (Math.abs(dx) > 9) {
            if (!dragged) element.setPointerCapture(event.pointerId);
            dragged = true;
        }
    }, {signal});
    // A horizontal flick can leave an inertial scroll active in Chromium.
    // Cancel only that gesture so the next tap works, even on the dock.
    element.addEventListener('touchmove', event => {
        if (dragged && event.cancelable && event.touches.length === 1) event.preventDefault();
    }, {passive: false, signal});
    function release(event) {
        if (event.type === 'lostpointercapture' && event.target !== element) return;
        if (start?.id !== event.pointerId) return;
        const distance = event.clientX - start.x;
        start = null;
        if (dragged && event.type === 'pointerup' && Math.abs(distance) > 36) change(distance < 0 ? 1 : -1);
    }
    for (const name of ['pointerup', 'pointercancel','lostpointercapture']) element.addEventListener(name, release, {signal});
    element.addEventListener('click', event => {
        if (dragged && event.detail) {
            event.preventDefault();
            event.stopPropagation();
            dragged = false;
        }
    }, {capture:true,signal});
    element.addEventListener('dragstart', event => event.preventDefault(), {signal});
    element.addEventListener('keydown', event => {
        if (!['ArrowLeft','ArrowRight'].includes(event.key)) return;
        event.preventDefault();
        change(event.key === 'ArrowRight' ? 1 : -1, event.target);
    }, {signal});
}

const nameOf = item => item.caption?.[0] || item.title;

let openCover;

export function showFields(root, fields, translations, signal) {
    const isEnglish = () => document.documentElement.lang === 'en';
    const strip = element('div', 'field-strip');
    let index = -1;
    function select(next, focus = false, pointer) {
        if (next === index) return;
        // Pin a hovered photograph only as far as necessary to keep the
        // pointer inside it. Keyboard, wheel and touch keep the centered layout.
        strip.classList.toggle('anchored', !!pointer);
        if (pointer) {
            const rect = root.getBoundingClientRect();
            const x = pointer.clientX - rect.left - rect.width/2;
            const column = next - (fields.length-1)/2;
            const neighbors = x < 0 ? next : fields.length-next-1;
            const clearance = rect.width/2 - Math.abs(x);
            strip.style.setProperty('--edge-step', neighbors ? (clearance-20)/neighbors+'px' : '100cqw');
            strip.style.setProperty('--cursor-x', x+'px');
            strip.style.setProperty('--outside', x*Math.sign(column)+'px');
            strip.style.setProperty('--column', column);
        }
        index = next;
        openCover = fields[index]?.cover.link;
        const cover = fields[index]?.cover;
        root.style.setProperty('--ratio', cover ? cover.width / cover.height : 21/9);
        strip.classList.toggle('open', index >= 0);
        panels.forEach((panel, i) => {
            panel.classList.toggle('expanded', i === index);
            panel.style.setProperty('--rank', i > index ? i - 1 : i);
        });
        if (focus && index >= 0) panels[index].focus({preventScroll:true});
    }

    const panels = fields.map(({view, cover}, i) => {
        const link = element('a', 'field work-link');
        link.href = cover.link;
        const en = translations.find(item => item.link === cover.link) || cover;
        const label = element('span','film-label');
        label.append(translated(nameOf(cover),nameOf(en),isEnglish()));
        link.append(label);
        link.dataset.view = view;
        link.style.setProperty('--i', i);
        const image = element('img', 'feature-image');
        image.alt = '';
        image.draggable = false;
        // One image is revealed by the moving edges. Keep the focal point
        // of the old cropped strip without scaling a second picture over it.
        if (cover.stageCrop) {
            const [left,top,width,height] = cover.stageCrop;
            const ratio = cover.width/cover.height;
            const x = ((left+width/2)*ratio - 10.35)/(ratio-.207);
            link.style.setProperty('--focus', Math.max(0,Math.min(100,x)) + '% ' + (top+height/2) + '%');
        }
        if (cover.openFocus) link.style.setProperty('--open-focus', cover.openFocus.join('% ') + '%');
        if (!i) image.fetchPriority = 'high';
        picture(image, cover, '(max-width: 700px) 90vw, min(76vw, 1200px)');
        link.append(image);
        link.addEventListener('pointermove', e => {
            if (e.pointerType === 'mouse' && !e.buttons && innerWidth > 700 &&
                performance.now() > wheelUntil) select(i,false,e);
        });
        link.addEventListener('focus', () => {
            if (link.matches(':focus-visible')) select(i);
        });
        link.addEventListener('click', e => {
            if (e.detail && index !== i && !e.ctrlKey && !e.metaKey && !e.shiftKey && !e.altKey) {
                e.preventDefault();
                select(i);
            }
        });
        return link;
    });

    root.style.setProperty('--count', panels.length);
    strip.addEventListener('pointerleave', () => strip.classList.remove('anchored'), {signal});
    strip.append(...panels);
    root.replaceChildren(strip);
    function step(direction, origin) {
        const current = origin ? panels.indexOf(origin) : index < 0 ? (direction === 1 ? -1 : 0) : index;
        select((current + direction + panels.length) % panels.length, strip.contains(document.activeElement));
    }
    turn(strip,step,signal);
    // A single trackpad flick can emit a long tail of tiny wheel events.
    let amount = 0, last = -Infinity, direction, wheelUntil = 0;
    root.addEventListener('wheel', e => {
        if (e.ctrlKey || e.metaKey || panels.length < 2) return;
        const delta = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
        if (!delta) return;
        const now = performance.now();
        const next = Math.sign(delta);
        // Let the page continue vertically when a short screen needs to scroll.
        if (Math.abs(e.deltaY) > Math.abs(e.deltaX) &&
            ((next > 0 && index === panels.length-1 && scrollY + innerHeight < document.documentElement.scrollHeight-1) ||
             (next < 0 && index === 0 && scrollY > 0))) return;
        e.preventDefault();
        if (now-last > 150 || direction !== next) {
            amount = 0;
            wheelUntil = 0;
        }
        last = now;
        direction = next;
        if (now < wheelUntil && !e.deltaMode && Math.abs(delta)<50) return;
        amount += Math.abs(delta) * (e.deltaMode === 1 ? 18 : e.deltaMode === 2 ? 100 : 1);
        if (amount < 38) return;
        amount = 0;
        wheelUntil = now+340;
        if (index < 0) select(next > 0 ? 0 : panels.length-1);
        else step(next);
    },{passive:false,signal});
    // Keep the last open still when leaving the strip or returning from a work.
    select(fields.findIndex(({cover}) => cover.link === openCover));
    document.addEventListener('keydown', e => {
        if (root.isConnected && e.key === 'Escape' && !document.querySelector('dialog[open]')) select(-1);
    }, {signal});
}

import {languageOrb, markLanguage, syncText, translated} from './languageOrb.js';
import {icon} from './icons.js';
import {assetURL, waitForImage} from './pictures.js';
import {publicData} from './publicData.js';
import {strip} from './strip.js';
import {galleryBackdrop} from './backdrop.js';
import {results} from './catalog.js';
import {gestures, neighbour} from './browse.js';

const reduce = matchMedia('(prefers-reduced-motion: reduce)');
const el = (tag, cls, text) => {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text) node.textContent = text;
    return node;
};
function control(iconName, title, action, cls = '') {
    const button = el('button', 'sheet-action ' + cls);
    button.type = 'button';
    button.title = title;
    button.setAttribute('aria-label', title);
    button.append(icon(iconName));
    if (action) button.addEventListener('click', event => { event.preventDefault(); action(); });
    return button;
}

// The original public tab is parked by the router. Retain just the images in
// its viewport as a dim background. Never snapshot a session or a private view.
export function contextFor(page, opener) {
    const previous = page.querySelector('.sheet-backdrop');
    if (previous) return {node:previous.cloneNode(true)};
    const backdrop = el('div', 'sheet-backdrop');
    const grid = page.querySelector('#portfolio-grid');
    if (grid && opener) return galleryBackdrop(grid,opener,backdrop);
    for (const image of page.querySelectorAll('.feature-image')) {
        if (!image.complete || !image.naturalWidth || image.closest('[aria-hidden=true]')) continue;
        const {left, top, width, height, bottom} = (image.closest('.field') || image).getBoundingClientRect();
        if (!width || top >= innerHeight || bottom <= 0) continue;
        const copy = new Image();
        copy.alt = '';
        copy.src = image.currentSrc;
        copy.style.objectPosition = getComputedStyle(image).objectPosition;
        Object.assign(copy.style, {left:left+'px', top:top+'px', width:width+'px', height:height+'px'});
        backdrop.append(copy);
    }
    return {node:backdrop};
}

// The document, not an inner overflow container, owns the reading position.
function readingProgress(page,signal) {
    const rail = el('div','reading-progress');
    const thumb = el('span');
    rail.tabIndex = 0;
    rail.setAttribute('role','scrollbar');
    rail.setAttribute('aria-orientation','vertical');
    rail.setAttribute('aria-controls','page');
    rail.setAttribute('aria-valuemin','0');
    rail.setAttribute('aria-valuemax','100');
    rail.append(thumb);
    page.append(rail);
    let frame, drag, extent, travel;
    const label = () => rail.setAttribute('aria-label',document.documentElement.lang === 'en' ? 'Reading position' : '阅读进度');
    label();
    page.addEventListener('work-language',label,{signal});
    function draw() {
        frame = null;
        if (!page.isConnected) return;
        extent = document.documentElement.scrollHeight - innerHeight;
        rail.hidden = extent < 12;
        if (rail.hidden) return;
        const length = rail.clientHeight;
        const height = Math.min(length, Math.max(32,length*innerHeight/(extent+innerHeight)));
        travel = length-height;
        const fraction = Math.min(1,Math.max(0,scrollY/extent));
        thumb.style.height = height+'px';
        thumb.style.transform = 'translateY('+(fraction*travel)+'px)';
        rail.setAttribute('aria-valuenow',Math.round(fraction*100));
    }
    function schedule() {
        if (!frame) frame = requestAnimationFrame(draw);
    }
    function move(e) {
        if (drag?.id!==e.pointerId || !travel) return;
        window.scrollTo({top:(e.clientY-drag.origin)/travel*extent,behavior:'instant'});
        draw();
    }
    rail.addEventListener('pointerdown',e=>{
        if (!e.isPrimary || e.button) return;
        e.preventDefault();
        const box = thumb.getBoundingClientRect();
        const grab = e.clientY>=box.top && e.clientY<=box.bottom ? e.clientY-box.top : box.height/2;
        drag = {id:e.pointerId, origin:rail.getBoundingClientRect().top+grab};
        rail.setPointerCapture(e.pointerId);
        move(e);
    });
    rail.addEventListener('pointermove',move);
    rail.addEventListener('lostpointercapture',()=>{drag=null;});
    rail.addEventListener('keydown',e=>{
        const positions = {ArrowUp:scrollY-46,ArrowDown:scrollY+46,Home:0,End:extent,
            PageUp:scrollY-innerHeight*.8,PageDown:scrollY+innerHeight*.8};
        if (!Object.hasOwn(positions,e.key)) return;
        e.preventDefault();
        window.scrollTo({top:positions[e.key],behavior:'instant'});
    });
    const observer = new ResizeObserver(schedule);
    observer.observe(page);
    window.addEventListener('resize',schedule,{signal});
    window.addEventListener('scroll',schedule,{signal,passive:true});
    signal.addEventListener('abort',()=>{ observer.disconnect(); cancelAnimationFrame(frame); });
    draw();
}

function imageViewer(page, surface, text, signal) {
    const images = [...surface.querySelectorAll('img.photo-image, .blog-banner img, .blog-text img, .long-image')]
        .filter(img => !img.closest('a, button') && !img.classList.contains('icon'));
    if (!images.length) return;
    const viewer = el('dialog','image-viewer');
    viewer.setAttribute('aria-label', text('查看大图','Image viewer'));
    const canvas = el('div','zoom-canvas');
    const large = new Image();
    const caption = el('div','zoom-caption');
    caption.setAttribute('aria-live','polite');
    const tools = el('div','zoom-tools');
    const close = control('close', '', () => viewer.close());
    const zoom = control('zoom', '', () => {
        const active = canvas.classList.toggle('zoomed');
        large.sizes = active ? '240vw' : '100vw';
        canvas.scrollLeft = (canvas.scrollWidth - canvas.clientWidth) / 2;
        canvas.scrollTop = (canvas.scrollHeight - canvas.clientHeight) / 2;
        zoom.replaceChildren(icon(active ? 'shrink' : 'zoom'));
        labels();
    }, 'zoom-toggle');
    const notes = el('div', 'frame-notes');
    const details = control('info', text('本页说明','Image details'), () => toggleNotes(notes.hidden));
    notes.id = 'frame-notes';
    details.setAttribute('aria-controls', notes.id);
    function toggleNotes(open) {
        notes.hidden = !open;
        details.setAttribute('aria-expanded', String(open));
    }
    function frameDetails(source) {
        // Keep the caption and annotations tied to this frame when paging.
        const info = source.nextElementSibling;
        const lines = [];
        if (info?.matches('.photo-info')) {
            for (const row of info.children) {
                if (row.matches('.work-meta,.photo-tags')) lines.push(row.cloneNode(true));
                else if (row.textContent.trim()) lines.push(el('p','',row.textContent.trim()));
            }
        }
        if (source.matches('.long-image')) {
            for (const marker of source.parentElement.querySelectorAll('.interest-point')) {
                lines.push(el('p','',text(marker.dataset.note,marker.dataset.noteEn || marker.dataset.note)));
            }
        }
        notes.replaceChildren(...lines);
        details.hidden = !lines.length;
        toggleNotes(false);
    }
    let at = 0;
    function show(index) {
        at = (index + images.length) % images.length;
        const source = images[at];
        canvas.classList.remove('zoomed');
        zoom.replaceChildren(icon('zoom'));
        labels();
        const ratio = source.naturalWidth / source.naturalHeight;
        if (Number.isFinite(ratio)) large.style.setProperty('--fitted-width', (ratio * 100) + 'dvh');
        else large.style.removeProperty('--fitted-width');
        large.style.aspectRatio = source.width && source.height ? 'auto ' + source.width + '/' + source.height : '';
        large.alt = source.alt;
        large.sizes = '100vw';
        large.srcset = source.srcset;
        large.src = source.src;
        waitForImage(large);
        caption.textContent = images.length > 1 ? (at+1) + ' / ' + images.length : '';
        frameDetails(source);
    }
    if (images.length > 1) tools.append(
        control('previous', text('上一张','Previous image'), () => show(at-1)), caption,
        control('next', text('下一张','Next image'), () => show(at+1)));
    else tools.append(caption);
    tools.append(zoom);
    large.draggable = false;
    canvas.append(large);
    viewer.append(canvas, close, details, notes, tools);
    page.append(viewer);
    viewer.addEventListener('close', () => {
        large.removeAttribute('src');
        large.removeAttribute('srcset');
    });
    viewer.addEventListener('keydown', e => {
        if (e.key === 'Escape' && !notes.hidden) {
            e.preventDefault();
            toggleNotes(false);
        }
        if (e.key === 'ArrowRight') show(at+1);
        if (e.key === 'ArrowLeft') show(at-1);
    });
    // Image surfaces only pan or browse. Opening and magnifying are separate controls.
    let drag;
    canvas.addEventListener('pointerdown', event => {
        if (event.pointerType !== 'mouse' || event.button || !canvas.classList.contains('zoomed')) return;
        canvas.setPointerCapture(event.pointerId);
        drag = {x:canvas.scrollLeft+event.clientX, y:canvas.scrollTop+event.clientY};
    });
    canvas.addEventListener('pointermove', e => {
        if (drag) canvas.scrollTo(drag.x-e.clientX,drag.y-e.clientY);
    });
    canvas.addEventListener('lostpointercapture', () => { drag = null; });
    images.forEach(image => { image.draggable = false; });
    const inStrip = surface.querySelector('#slide-zoom');
    const launch = inStrip || control('zoom', '', null, 'reader-zoom');
    if (!inStrip) surface.querySelector('.sheet-tools').append(launch);
    else launch.append(icon('zoom'));
    launch.addEventListener('click', () => {
        const area = surface.querySelector('.scroll-area')?.getBoundingClientRect();
        const focus = area ? area.left + area.width / 2 : innerHeight / 2;
        const distance = img => {
            const box = img.getBoundingClientRect();
            const [a,b] = area ? [box.left,box.right] : [box.top,box.bottom];
            return Math.max(0,a-focus,focus-b);
        };
        const target = images.reduce((best,img) => distance(img)<distance(best) ? img : best);
        show(images.indexOf(target));
        viewer.showModal();
    });
    function labels() {
        const active = canvas.classList.contains('zoomed');
        zoom.setAttribute('aria-pressed',String(active));
        viewer.setAttribute('aria-label', text('查看大图','Image viewer'));
        for (const [button,zh,en] of [
            [launch,'查看大图','Open image'],[close,'关闭大图','Close image'],
            [details,'本页说明','Image details'],[zoom,active?'缩小':'放大',active?'Zoom out':'Zoom in'],
            [caption.previousElementSibling,'上一张','Previous image'],
            [images.length>1 && caption.nextElementSibling,'下一张','Next image']
        ]) if (button) identify(button,text(zh,en));
    }
    labels();
    page.addEventListener('work-language',labels,{signal});
}

function identify(button, label) {
    button.title = label;
    button.setAttribute('aria-label',label);
}

function localize(root, english) {
    for (const node of root.querySelectorAll('[data-en]')) {
        if (node.children.length || node.textContent === node.dataset.en) continue;
        node.replaceChildren(translated(node.textContent,node.dataset.en,english));
    }
    syncText(root, english);
    for (const place of root.querySelectorAll('.work-place')) {
        const primary = place.querySelector(english ? '[lang=en]' : '[lang=zh]');
        if (primary) for (const name of place.querySelectorAll('[lang]')) name.hidden = name !== primary;
    }
}

function decorateFacts(surface, english) {
    localize(surface,english);
    for (const place of surface.querySelectorAll('.work-place')) place.prepend(icon('pin'));
    for (const date of surface.querySelectorAll('.work-meta time')) date.prepend(icon('calendar'));
}

export function mountSheet({page, backdrop, dismiss, signal, position, visit, batch, opening, turn, templateFor}) {
    let english = localStorage.getItem('portfolioLanguage') === 'en';
    const text = (zh, en) => english ? en : zh;
    const originalTitle = document.title;
    const url = new URL(location.href);
    const kind = page.dataset.page;
    const privatePage = url.pathname.includes('/private/');
    document.body.classList.add('reading');
    const surface = el('article','work-surface');
    surface.setAttribute('aria-label',document.title);
    const tools = el('div','sheet-tools');
    const grip = el('button','sheet-grip back-button');
    grip.type = 'button';
    grip.title = text('关闭作品','Close work');
    grip.setAttribute('aria-label',grip.title);
    // A panorama can be a second level inside a photo. Its handle goes back
    // one level. Swiping down still dismisses the whole stack of sheets.
    if (kind === 'scroll') grip.id = 'go-back';
    else grip.addEventListener('click', e => { e.preventDefault(); leave(); });
    surface.append(...page.childNodes);
    surface.querySelector('.back-button')?.remove();
    backdrop ||= {node:el('div','sheet-backdrop')};
    backdrop.node.setAttribute('aria-hidden','true');
    page.append(backdrop.node, surface);
    surface.prepend(tools);
    const language = el('button');
    language.id = 'languageToggle';
    language.type = 'button';
    page.append(language);
    decorateFacts(surface, english);
    const first = surface.querySelector('img.photo-image');
    if (kind === 'photo' && first) {
        const single = surface.querySelectorAll('img.photo-image').length === 1;
        if (single && first.hasAttribute('width') && first.hasAttribute('height')) {
            page.style.setProperty('--natural', 75 * Number(first.getAttribute('width')) / Number(first.getAttribute('height')) + 'svh');
        }
        for (const img of surface.querySelectorAll('img.photo-image')) img.sizes = '(max-width: 900px) 96vw, 1050px';
    }
    const main = surface.querySelector('.photo-image img, img.photo-image, .blog-banner img, .long-image');
    if (main) main.fetchPriority = 'high';
    if (kind === 'scroll' && main) {
        const sizeStrip = () => {
            const ratio = main.naturalWidth / main.naturalHeight ||
                Number(main.getAttribute('width')) / Number(main.getAttribute('height'));
            if (!Number.isFinite(ratio) || ratio <= 0) return;
            surface.style.setProperty('--frame-ratio',ratio);
            // Measure the available page width before the single-panel width cap.
            const side = ratio < 1 && page.clientWidth >= 760 && !!surface.querySelector('.interest-point');
            surface.classList.toggle('side-notes',side);
            surface.style.setProperty('--slide-width',Math.min(surface.clientWidth*.6,innerHeight*.72*ratio)+'px');
            surface.style.setProperty('--slide-height', Math.round((side ? surface.clientWidth*.6 : surface.clientWidth)/ratio)+'px');
        };
        const observer = new ResizeObserver(sizeStrip);
        observer.observe(surface);
        main.addEventListener('load', sizeStrip);
        window.addEventListener('resize',sizeStrip,{signal});
        signal.addEventListener('abort', () => observer.disconnect());
    }
    const deck = strip({page, surface, signal, templateFor, reduced:reduce,
        decorate:node => decorateFacts(node, english)});
    let entrance;
    let changing = false;
    let currentLink;
    function leave() {
        if (changing || signal.aborted) return;
        changing = true;
        // Pop first. Escape, the handle, pull-down and browser Back all
        // use the same return motion, starting at the current drag position.
        dismiss();
    }
    const previous = control('previous', text('上一件作品','Previous work'), () => step(-1), 'prev-work');
    const next = control('next', text('下一件作品','Next work'), () => step(1), 'next-work');
    function setOrder(link) {
        currentLink = link;
        previous.hidden = next.hidden = !batch || !neighbour(batch.links, link, 1);
        if (!next.hidden && !navigator.connection?.saveData) {
            for (const side of [-1,1]) deck.load(side, neighbour(batch.links,link,side));
        }
    }
    setOrder(batch?.links.find(link => new URL(assetURL(link)).pathname === url.pathname));

    async function open(link, direction, keyboard) {
        // The list is ephemeral. Recheck the audience if it came from an
        // unlocked view, including when paging out of a public work.
        if (batch.identity) {
            try {
                const session = await fetch('/private/session', {cache:'no-store', signal}).then(r => r.json());
                if (!session.remaining || session.revision !== batch.identity) return dismiss();
            } catch {
                if (!signal.aborted) dismiss();
                return;
            }
        }
        if (signal.aborted) return;
        if (!reduce.matches) backdrop.move?.(link,1,270);
        await visit(new URL(assetURL(link)), {
            batch, turn:direction, keyboard, motion:deck.settle(direction)
        });
    }
    function step(direction, keyboard = false) {
        if (changing || signal.aborted || !batch) return false;
        const link = neighbour(batch.links, currentLink, direction);
        if (!link) return false;
        entrance?.cancel();
        changing = true;
        open(link, direction, keyboard);
        return true;
    }
    tools.append(previous, grip, next);
    function translate() {
        document.documentElement.lang = english ? 'en' : 'zh-CN';
        document.title = text(originalTitle,page.dataset.en || originalTitle);
        surface.setAttribute('aria-label',document.title);
        identify(previous,text('上一件作品','Previous work'));
        identify(next,text('下一件作品','Next work'));
        identify(grip,kind === 'scroll' ? text('返回','Go back') : text('关闭作品','Close work'));
        markLanguage(language,text('中','EN'),text('切换到英文','Switch to Chinese'));
        localize(page,english);
        page.dispatchEvent(new Event('work-language'));
    }
    translate();
    const orb = languageOrb(page,signal,() => orb.switchText(() => {
        english = !english;
        localStorage.setItem('portfolioLanguage',english ? 'en' : 'zh');
        translate();
    }));
    backdrop.node.addEventListener('click', leave, {signal});
    document.addEventListener('keydown', event => {
        if (event.defaultPrevented || event.altKey || event.metaKey || event.ctrlKey ||
            document.querySelector('dialog[open], .note-popup.active')) return;
        if (event.key === 'Escape') {
            if (surface.querySelector('.fullscreen')) return surface.querySelector('#toggle-fullscreen').click();
            if (surface.querySelector('.photo-container.expanded')) return surface.querySelector('.project-zoom').click();
            return leave();
        }
        if (surface.querySelector('.expanded, .fullscreen') ||
            event.target.closest('input, textarea, select, [contenteditable], .scroll-area, .toolbar, .note-popup, pre, table')) return;
        if (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft') return;
        if (!event.repeat && step(event.key === 'ArrowRight' ? 1 : -1, true)) event.preventDefault();
    }, {signal});
    readingProgress(page,signal);
    gestures(surface, {step, dismiss:leave, reduced:reduce,
        drag(dx) {
            if (changing || next.hidden) return;
            entrance?.cancel();
            const side = dx > 0 ? -1 : 1;
            const link = neighbour(batch.links,currentLink,side);
            deck.load(side,link);
            const progress = deck.drag(dx);
            if (progress != null) backdrop.move?.(link,progress);
        },
        rollback() {
            if (!reduce.matches) backdrop.move?.(null,0,190);
            deck.settle();
        }
    });
    imageViewer(page, surface, text, signal);
    if (!batch && !privatePage) {
        publicData(english ? 'data/portfolio-Eng' : 'data/portfolio').then(items => {
            if (signal.aborted) return;
            const work = items.find(item => new URL(assetURL(item.link)).pathname === url.pathname);
            if (!work) return;
            const list = results(items, {view:work.areas[0], order:'desc'});
            batch = {links:list.map(item => item.link)};
            setOrder(work.link);
        }).catch(() => { /* The original work remains readable offline. */ });
    }
    if (!opening && !turn && !position.y && !reduce.matches) {
        entrance = surface.animate([{opacity:.26,transform:'translateY(34px) scale(.985)'}, {opacity:1,transform:'none'}],
            {duration:280,easing:'cubic-bezier(.18,.72,.26,1)'});
    }
    return {backdrop};
}

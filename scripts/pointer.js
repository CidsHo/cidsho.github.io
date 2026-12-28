import {orbit} from './orbit.js';

// One pointer for the document, independent of tab mounting and unmounting.
// Keep system behaviour for typing, dialogs, touch and accessibility modes.
export function setupPointer() {
    const fine = matchMedia('(any-hover:hover) and (any-pointer:fine) and (prefers-reduced-motion:no-preference) and (forced-colors:none)');
    const cursor = document.createElement('div');
    cursor.className = 'stellar-pointer';
    cursor.setAttribute('aria-hidden','true');
    cursor.hidden = true;
    const tip = document.createElement('i');
    cursor.append(tip);
    const run = orbit(cursor,undefined,true);
    document.body.append(cursor);
    let target;
    function hide() {
        if (cursor.hidden) return;
        cursor.hidden = true;
        document.documentElement.classList.remove('pointing');
        target = undefined;
    }
    function update(e) {
        if (!fine.matches || e.pointerType !== 'mouse' || !(e.target instanceof Element) ||
            e.target.closest('dialog,textarea,input:not([type=range]),select,[contenteditable],iframe,video')) return hide();
        const link = e.target.closest('a[href],button,[role=button],.shake-trigger,.contact-info');
        const drag = !link && e.target.closest('[role=slider],input[type=range],.scroll-area,.project-pages,.reading-progress,#year-filter');
        cursor.style.transform = 'translate3d('+e.clientX+'px,'+e.clientY+'px,0)';
        if (cursor.hidden) {
            cursor.hidden = false;
            document.documentElement.classList.add('pointing');
        }
        cursor.classList.toggle('pressed',!!e.buttons);
        if (link?.matches('.contact-trigger,#back-to-top,#sort-order,.toolbar button,.sheet-action')) {
            const r = link.getBoundingClientRect();
            link.style.setProperty('--pull-x', ((e.clientX-r.left)/r.width-.5)*8+'px');
            link.style.setProperty('--pull-y', ((e.clientY-r.top)/r.height-.5)*8+'px');
        }
        if (target === (link || drag)) return;
        target = link || drag;
        cursor.classList.toggle('action',!!link);
        cursor.classList.toggle('slide',!!drag);
        cursor.classList.toggle('vertical', !!drag && drag.matches('.reading-progress,.project-pages'));
        const precise = !!target?.matches('.dock-item,#back-to-top,#sort-order,.title-ink,#languageToggle,.contact-trigger,.interest-point,.toolbar *,[role=slider],.reading-progress,#year-filter');
        cursor.classList.toggle('precise',precise);
        if (target && !precise) run();
    }
    for (const type of ['pointermove','pointerover','pointerdown','pointerup']) {
        window.addEventListener(type,update,{passive:true,capture:true});
    }
    window.addEventListener('pointerout',e => { if (!e.relatedTarget) hide(); });
    window.addEventListener('blur',hide);
    window.addEventListener('pointercancel',hide);
    window.addEventListener('keydown',e => { if (e.key==='Tab') hide(); });
    fine.addEventListener('change',hide);
}

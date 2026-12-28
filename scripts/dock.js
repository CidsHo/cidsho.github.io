import {icon} from './icons.js';

export function dockItem(node, key, label) {
    node.classList.add('dock-item');
    node.setAttribute('aria-label', label);
    node.replaceChildren(icon(key));
    return node;
}

// Distances are measured in tab slots. The raised icon and its two
// neighbors move continuously while the actual link hit areas stay still.
export function wave(distance) {
    return (1 + Math.cos(Math.min(Math.abs(distance) / 2.15, 1) * Math.PI)) / 2;
}

export function setupDock(nav, signal) {
    const items = [...nav.querySelectorAll('.dock-item')];
    const reduced = matchMedia('(prefers-reduced-motion: reduce)');
    const rail = matchMedia('(min-width: 901px) and (min-height: 500px)');
    const toggle = document.getElementById('dock-toggle');
    toggle.append(icon('categories'), icon('close'));
    let open = false;
    let drag;
    let suppressClick = false;
    let frame;

    function reset() {
        cancelAnimationFrame(frame);
        nav.classList.remove('tracking');
        for (const item of items) {
            item.classList.remove('pointed');
            item.style.removeProperty('--lift');
            item.style.removeProperty('--shift');
            item.style.removeProperty('--zoom');
        }
    }

    function disclose(show, focus = false) {
        open = show;
        toggle.setAttribute('aria-expanded', String(open));
        nav.inert = !rail.matches && !open;
        if (!show) {
            drag = null;
            reset();
        }
        if (focus) (show ? nav.querySelector('[aria-current]') : toggle)?.focus({preventScroll:true});
    }

    // A tap opens the tray. Sliding up from the same button previews the
    // destinations under the pointer and selects only on release.
    toggle.addEventListener('pointerdown', event => {
        suppressClick = false;
        if (!open && event.isPrimary && event.button === 0) {
            drag = {id:event.pointerId, start:event.clientY, moved:false};
            toggle.setPointerCapture(drag.id);
        }
    });
    toggle.addEventListener('pointermove', event => {
        if (drag?.id !== event.pointerId) return;
        if (!drag.moved && drag.start - event.clientY > 8) {
            drag.moved = true;
            disclose(true);
        }
        if (drag.moved) track(indexAt(event), event);
    });
    toggle.addEventListener('pointerup', event => {
        if (drag?.id !== event.pointerId) return;
        const {moved} = drag;
        drag = null;
        if (!moved) return;
        suppressClick = true;
        const rect = nav.getBoundingClientRect();
        if (event.clientX < rect.left || event.clientX > rect.right ||
            event.clientY < rect.top - 18 || event.clientY > rect.bottom + 10) return disclose(false);
        items[Math.round(indexAt(event))].click();
    });
    toggle.addEventListener('pointercancel', () => disclose(false));
    toggle.addEventListener('click', event => {
        if (!suppressClick || !event.detail) disclose(!open, event.detail === 0);
        suppressClick = false;
    });
    function outside(event) {
        if (open && !toggle.contains(event.target) && !nav.contains(event.target)) disclose(false);
    }
    document.addEventListener('pointerdown', outside, {signal});
    document.addEventListener('focusin', outside, {signal});
    document.addEventListener('keydown', event => {
        if (open && event.key === 'Escape') {
            event.preventDefault();
            disclose(false, true);
        }
    }, {signal});
    window.addEventListener('scroll', () => { if (open) disclose(false); }, {signal, passive:true});
    rail.addEventListener('change', () => disclose(false), {signal});
    disclose(false);

    // Measure the stationary slots, never the animated icons.
    const axis = event => rail.matches ? event.clientY : event.clientX;
    function indexAt(event) {
        const rect = nav.getBoundingClientRect();
        const start = rail.matches ? rect.top + items[0].offsetTop : rect.left + items[0].offsetLeft;
        const size = (rail.matches ? rect.height - 2 * items[0].offsetTop :
            rect.width - 2 * items[0].offsetLeft) / items.length;
        return Math.max(0, Math.min(items.length - 1, (axis(event) - start) / size - .5));
    }

    function track(index, pointer) {
        // Measure across the rail as well as along it. The icon leans into
        // the pointer without changing the stable hit area underneath.
        const vertical = rail.matches;
        let cross = -.7;
        if (pointer && pointer.pointerType !== 'touch') {
            const box = items[Math.round(index)].getBoundingClientRect();
            const fraction = vertical ? (pointer.clientX-box.left)/box.width : (pointer.clientY-box.top)/box.height;
            cross = Math.max(-1, Math.min(1, 2*fraction-1));
        }
        cancelAnimationFrame(frame);
        frame = requestAnimationFrame(() => {
            nav.classList.add('tracking');
            items.forEach((item, i) => {
                item.classList.toggle('pointed', i === Math.round(index));
                if (reduced.matches) return;
                const distance = i - index;
                const weight = wave(distance);
                item.style.setProperty('--lift', (7 * cross * weight).toFixed(2) + 'px');
                item.style.setProperty('--shift', (-distance * weight * 6).toFixed(2) + 'px');
                item.style.setProperty('--zoom', (1 + .28 * weight).toFixed(3));
            });
        });
    }

    nav.addEventListener('pointerdown', event => {
        suppressClick = false;
        if (!event.isPrimary || event.button !== 0 || !event.target.closest('.dock-item')) return;
        drag = {id:event.pointerId, start:axis(event), moved:false};
        track(indexAt(event), event);
    });
    nav.addEventListener('dragstart', event => {
        if (event.target.closest('.dock-item')) event.preventDefault();
    });
    nav.addEventListener('pointermove', event => {
        if (!event.isPrimary) return;
        if (drag?.id === event.pointerId) {
            if (!drag.moved && Math.abs(axis(event) - drag.start) > 8) {
                drag.moved = true;
                nav.setPointerCapture(drag.id);
            }
        } else if (event.pointerType === 'touch' || !event.target.closest('.dock-item')) {
            return reset();
        }
        track(indexAt(event), event);
    });
    nav.addEventListener('pointerleave', () => { if (!drag?.moved) reset(); });
    nav.addEventListener('pointercancel', () => { drag = null; reset(); });
    nav.addEventListener('pointerup', event => {
        if (event.pointerId !== drag?.id) return;
        const {moved} = drag;
        drag = null;
        if (event.pointerType !== 'mouse') reset();
        // After a slide from the floating button, Chromium can deliver the
        // next tap's down/up pair without a click. Commit touch on release.
        if (!moved && event.pointerType !== 'touch') return;
        // Pointer capture sends the compatibility click to the nav itself.
        // Commit only the release target, never a tab crossed along the way.
        suppressClick = true;
        const rect = nav.getBoundingClientRect();
        const dx = rail.matches ? 28 : 0;
        const dy = rail.matches ? 0 : 28;
        if (event.clientX < rect.left - dx || event.clientX > rect.right + dx ||
            event.clientY < rect.top - dy || event.clientY > rect.bottom + dy) return reset();
        items[Math.round(indexAt(event))].click();
    });
    nav.addEventListener('touchend', event => {
        // Do not let the compatibility click reach a work behind the tray.
        if (suppressClick && event.cancelable) event.preventDefault();
    }, {passive:false});
    nav.addEventListener('click', event => {
        if (suppressClick && event.detail) {
            event.preventDefault();
            event.stopPropagation();
            suppressClick = false;
        } else if (open && event.target.closest('.dock-item')) {
            // Drag selection uses a synthetic click. Return focus only for keyboard activation.
            disclose(false, event.isTrusted && event.detail === 0);
        }
    }, true);
    nav.addEventListener('focusin', event => {
        const index = items.indexOf(event.target);
        if (index >= 0 && event.target.matches(':focus-visible')) track(index);
    });
    nav.addEventListener('focusout', event => {
        if (!nav.contains(event.relatedTarget)) reset();
    });
    nav.addEventListener('keydown', event => {
        const keys = rail.matches ? ['ArrowUp','ArrowDown'] : ['ArrowLeft','ArrowRight'];
        if (!event.target.matches('.dock-item') || !keys.includes(event.key)) return;
        event.preventDefault();
        const step = event.key === keys[1] ? 1 : -1;
        items[(items.indexOf(event.target) + step + items.length) % items.length].focus();
    });
    signal.addEventListener('abort', reset);
    reduced.addEventListener('change', reset, {signal});
    return () => disclose(false);
}

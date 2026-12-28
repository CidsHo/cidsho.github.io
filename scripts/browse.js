// Only the active list determines the order, even when a work belongs to
// several categories. Wrap at either end and leave singletons stationary.
export function neighbour(links, current, step) {
    const index = links.indexOf(current);
    if (index < 0 || links.length < 2) return;
    return links[(index + step + links.length) % links.length];
}

const reserved = 'button:not(.sheet-grip), input, textarea, select, video, iframe, pre, table, dialog, .scroll-area, .expanded, .toolbar, .note-popup';
let wheelTime = -Infinity;

export function gestures(surface, {step, dismiss, reduced, drag, rollback}) {
    let start, suppress = false;
    function reset() {
        if (start?.active && !start.down && !start.pan) rollback();
        surface.classList.remove('panning');
        start = null;
        surface.style.removeProperty('transform');
        surface.style.removeProperty('opacity');
    }
    function begin(target, point, mouse) {
        suppress = false;
        const project = target.closest('.project-pages');
        if ((!project && target.closest(reserved)) || (target.closest('a') && !target.matches('img'))) return;
        if (project && !mouse && project.closest('.expanded')) return;
        const handle = !!target.closest('.sheet-tools');
        if (mouse && !handle && target.closest('p,h1,h2,h3,li,.tag,time')) return;
        const long = document.documentElement.scrollHeight > innerHeight + 4;
        start = {
            x:point.clientX, y:point.clientY, top:scrollY,
            downAllowed:handle || (scrollY <= 1 && !(project && long)),
            canPan:mouse && !handle && long,
            wide:project?.closest('.expanded') && project, left:project?.scrollLeft
        };
        if (project && mouse) point.preventDefault();
    }
    function move(point, event) {
        if (!start) return;
        const dx = point.clientX - start.x;
        const dy = point.clientY - start.y;
        if (!start.active) {
            if (Math.max(Math.abs(dx), Math.abs(dy)) < 7) return;
            if (start.wide) start.pan = true;
            else if (Math.abs(dy) > Math.abs(dx) * .8) {
                if (start.canPan && (dy < 0 || !start.downAllowed)) start.pan = true;
                else if (start.downAllowed && dy > 0) start.down = true;
                else return reset();
            }
            if (start.pan) surface.classList.add('panning');
            if (event.pointerId != null) surface.setPointerCapture(event.pointerId);
            start.active = suppress = true;
        }
        if (event.cancelable) event.preventDefault();
        if (start.pan) {
            if (start.wide) start.wide.scrollLeft = start.left - dx;
            window.scrollTo({top:start.top-dy,behavior:'instant'});
            return;
        }
        if (!start.down) return drag(dx);
        if (!reduced.matches) {
            const distance = Math.max(0, dy) / innerHeight;
            surface.style.transform = 'translateY(' + Math.max(0, dy) + 'px)';
            surface.style.opacity = String(Math.max(.46, 1 - distance * .75));
        }
    }
    function end(point) {
        if (!start?.active || start.pan) return reset();
        const {down, x, y} = start;
        start = null;
        const dx = point.clientX - x;
        if (down && point.clientY - y >= Math.min(100, innerHeight * .12)) return dismiss();
        if (!down && Math.abs(dx) >= Math.min(110, innerWidth * .18) && step(-Math.sign(dx))) return;
        if (!down) return rollback();
        if (!reduced.matches) surface.animate([
            {transform:surface.style.transform, opacity:surface.style.opacity}, {transform:'none', opacity:1}
        ], {duration:180, easing:'ease-out'});
        reset();
    }

    // Intercept only a committed swipe. Vertical reading, pinch zoom and
    // horizontal slide strips keep their native touch handling.
    surface.addEventListener('touchstart', e => {
        if (e.touches.length === 1) begin(e.target, e.touches[0], false);
        else reset();
    }, {passive:true});
    surface.addEventListener('touchmove', e => {
        if (e.touches.length === 1 && e.cancelable) move(e.touches[0], e);
        else if (start) reset();
    }, {passive:false});
    surface.addEventListener('touchend', e => end(e.changedTouches[0]));
    surface.addEventListener('touchcancel', reset);
    surface.addEventListener('pointerdown', e => {
        if (e.pointerType !== 'touch' && !e.button) begin(e.target, e, true);
    });
    surface.addEventListener('pointermove', e => {
        if (e.pointerType !== 'touch' && e.buttons === 1) move(e, e);
    });
    surface.addEventListener('pointerup', e => { if (e.pointerType !== 'touch') end(e); });
    surface.addEventListener('pointercancel', e => { if (e.pointerType !== 'touch') reset(); });
    surface.addEventListener('lostpointercapture', e => {
        if (e.target === surface && e.pointerType !== 'touch' && start) reset();
    });
    surface.addEventListener('dragstart', e => { if (start) e.preventDefault(); });
    surface.addEventListener('click', e => {
        if (!suppress || !e.detail) return;
        e.preventDefault();
        e.stopPropagation();
        suppress = false;
    }, true);

    // One trackpad gesture can send momentum events to the next card.
    let distance = 0, sent = false, idle;
    surface.addEventListener('wheel', e => {
        if (e.ctrlKey || e.target.closest(reserved) || Math.abs(e.deltaX) <= Math.abs(e.deltaY) * 1.5) return;
        e.preventDefault();
        const now = performance.now();
        if (now - wheelTime > 180) { distance = 0; sent = false; }
        else if (!distance) sent = true;
        wheelTime = now;
        distance += e.deltaX * (e.deltaMode === 1 ? 16 : 1);
        clearTimeout(idle);
        if (sent) return;
        drag(-distance);
        if (Math.abs(distance) >= 65) sent = step(Math.sign(distance));
        if (!sent) idle = setTimeout(rollback, 160);
    }, {passive:false});
}

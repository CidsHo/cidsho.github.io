import {orbitPhase} from './orbit.js';

export function titleMotion(heading, signal) {
    const trigger = heading.querySelector('.title-ink');
    const title = trigger.querySelector('#view-name');
    const star = trigger.querySelector('.title-star');
    const reduced = matchMedia('(prefers-reduced-motion: reduce)');
    const trail = trigger.querySelector('.star-trail');
    const path = trail.querySelector('.title-stroke');
    const gradient = trail.querySelector('linearGradient');
    let underline = path.getAttribute('d');
    let left = -117.5;
    let flight, spin;

    // The same stroke serves as underline and tail. Its gradient always points
    // from the fading end to the star, even on the far side of the ellipse.
    function draw(d, start, end) {
        path.setAttribute('d', d);
        gradient.setAttribute('x1', start.x);
        gradient.setAttribute('y1', start.y);
        gradient.setAttribute('x2', end.x);
        gradient.setAttribute('y2', end.y);
        star.setAttribute('transform', 'translate(' + end.x + ' ' + end.y + ')');
    }
    function rest() {
        cancelAnimationFrame(flight);
        flight = null;
        draw(underline, {x:left,y:13}, {x:0,y:0});
        star.removeAttribute('transform');
    }
    function stop() {
        rest();
        spin?.cancel();
        trigger.classList.remove('floating');
        for (const motion of title.getAnimations({subtree:true})) motion.cancel();
    }

    // Position the resting star relative to the actual typeset line. Keeping
    // the original fixed underline on a long title made it launch backwards.
    function measure() {
        const box = trigger.getBoundingClientRect();
        if (!box.width) return;
        const units = 50 / parseFloat(getComputedStyle(trigger).fontSize);
        const width = Math.min(box.width * units + 10, Math.max(116, box.width * units * .76));
        const cx = box.width * units / 2 - width;
        const rx = box.width * units / 2 + 19;
        const dy = box.height * units + 3;
        const ry = dy / (1 + Math.sqrt(1 - (cx / rx) ** 2));
        const cy = ry - dy;
        left = 1.5-width;
        const tangent = cx * ry * ry / (rx * rx * -cy);
        // Match the tangent of the ellipse where the underline meets it.
        const handle = Math.min(width * .25, 10/Math.abs(tangent));
        underline = 'M'+left+' 13 C'+left*.68+' 13 '+(-handle)+' '+(-handle*tangent)+' 0 0';
        trail.setAttribute('viewBox', -width + ' 0 ' + width + ' 16');
        trail.style.width = width/50+'em';
        rest();
        return {cx,cy,rx,ry,box};
    }
    const resize = new ResizeObserver(() => { if (!flight) measure(); });
    resize.observe(trigger);
    signal.addEventListener('abort', () => resize.disconnect());
    function fly() {
        if (reduced.matches || flight) return;
        const geometry = measure();
        if (!geometry) return;
        const {cx,cy,rx,ry,box} = geometry;
        const origin = Math.atan2(-cy/ry, -cx/rx);
        const orbit = angle => ({
            x:cx + rx*Math.cos(origin-angle),
            y:cy + ry*Math.sin(origin-angle)
        });
        const lap = 2*Math.PI;
        const tail = path.getTotalLength();
        const line = path.cloneNode();
        const started = performance.now();
        const duration = Math.min(1220, 690 + box.width * 1.45);
        trigger.classList.add('floating');

        function frame(now) {
            const t = Math.max(0, (now - started) / duration);
            if (t >= 1) {
                rest();
                if (!trigger.matches(':hover') || matchMedia('(hover:none)').matches) trigger.classList.remove('floating');
                return;
            }
            // Sample by angle: the tail naturally contracts around the two
            // tight bends of a long ellipse. A fixed pixel length would fold
            // over itself as the star turns around the end of a long word.
            const travel = lap * orbitPhase(t);
            const head = orbit(travel);
            const span = 1.26 + .16*Math.sin(travel/2);
            const u = Math.max(0, 1 - (lap-travel)/.55);
            const land = u*u*(3-2*u);
            let d = '', start;
            for (let i = 0; i <= 32; i++) {
                const behind = 1 - i / 32;
                const at = travel - behind * span;
                const p = at < 0 ? line.getPointAtLength(tail * (1 + at/span)) : orbit(at);
                if (land) {
                    const to = line.getPointAtLength(tail * (1 - behind));
                    p.x += (head.x + to.x - p.x) * land;
                    p.y += (head.y + to.y - p.y) * land;
                }
                if (!i) start = p;
                d += (i ? 'L' : 'M') + p.x + ' ' + p.y;
            }
            draw(d, start, head);
            flight = requestAnimationFrame(frame);
        }
        flight = requestAnimationFrame(frame);
    }

    trigger.addEventListener('pointerenter', event => {
        if (!reduced.matches && (event.pointerType === 'mouse' || event.pointerType === 'pen')) {
            trigger.classList.add('floating');
            fly();
        }
    });
    trigger.addEventListener('pointerleave', () => {
        trigger.classList.remove('floating');
    });
    trigger.addEventListener('click', () => {
        if (reduced.matches) return;
        fly();
        spin?.cancel();
        spin = star.firstElementChild.animate([
            {transform:'rotate(0) scale(1)', easing:'ease-out'},
            {transform:'rotate(-32deg) scale(.8)', offset:.17, easing:'cubic-bezier(.7,0,.24,1)'},
            {transform:'rotate(395deg) scale(1.42)', offset:.63, easing:'ease-out'},
            {transform:'rotate(351deg) scale(.94)', offset:.85, easing:'ease-in-out'},
            {transform:'rotate(360deg) scale(1)'}
        ], {duration:548});
    });
    reduced.addEventListener('change',stop,{signal});
    signal.addEventListener('abort',stop);
    function set(label, action) {
        if (title.textContent === label) return;
        stop();
        trigger.setAttribute('aria-label', label + ' · ' + action);
        title.setAttribute('aria-hidden','true');
        // Keep a single rhythm across word boundaries. Short titles need
        // contrasting heights even when there are just two characters.
        let index = 0;
        const short = [...label].length <= 3;
        title.replaceChildren(...label.split(/(\s+)/).map(part => {
            if (!part.trim()) return part;
            const word = document.createElement('span');
            word.className = 'title-word';
            for (const letter of part) {
                const glyph = document.createElement('span');
                glyph.textContent = letter;
                glyph.className = 'char';
                glyph.dataset.pose = index % 14 + 1;
                const phase = (index * 5 + 2) % 9;
                glyph.style.setProperty('--delay', phase*15+'ms');
                glyph.style.setProperty('--drift', (1.1 + phase*.1)+'s');
                const step = short ? [.061, .023, .048][index] : .032 + phase*.004;
                glyph.style.setProperty('--step', step+'em');
                index++;
                word.append(glyph);
            }
            return word;
        }));
        measure();
    }
    return {set,stop};
}

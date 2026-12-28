import {icon} from './icons.js';
import {translated} from './languageOrb.js';

export function mount({page, signal, position}) {
    // Horizontal image viewer. Markers stay anchored to percentage coordinates
    // inside each image wrapper, including during rotation and fullscreen changes.
    const area = document.querySelector('.scroll-area');
    const strip = area.querySelector('.container');
    const toolbar = document.getElementById('toolbar');
    const popup = document.querySelector('.note-popup');
    const points = [...area.querySelectorAll('.interest-point')];
    const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');

    for (const type of ['contextmenu', 'copy', 'cut', 'paste']) {
        document.addEventListener(type, event => event.preventDefault(), {signal});
    }
    area.addEventListener('dragstart', event => event.preventDefault());
    toolbar.addEventListener('dragstart', event => event.preventDefault());

    const frames = [...area.querySelectorAll('.image-wrapper')];
    const seek = toolbar.querySelector('#slide-seek');
    const toggle = toolbar.querySelector('#toggle-points');
    const fullButton = toolbar.querySelector('#toggle-fullscreen');
    const noteText = popup.querySelector('.note-content');
    const tabs = popup.querySelector('.note-tabs');
    const annotations = new Map(frames.map(frame => [frame,[...frame.querySelectorAll('.interest-point')]]));
    const names = {
        'jump-to-start':['first','回到开头','Beginning'],
        'jump-to-end':['last','前往结尾','End'],
        'toggle-points':['notes','显示或隐藏标注','Show or hide annotations'],
        'toggle-fullscreen':['expand','全屏阅读','Enter full screen']
    };
    const lang = () => document.documentElement.lang === 'en';
    let visible = !position.hidePoints, active, current, frameRequest, fade;
    function labels() {
        for (const [id,caption] of Object.entries(names)) {
            const button = toolbar.querySelector('#'+id);
            const [symbol, zh, en] = button === fullButton && strip.classList.contains('fullscreen')
                ? ['restore','退出全屏','Exit full screen'] : caption;
            button.replaceChildren(icon(symbol));
            button.title = lang() ? en : zh;
            button.setAttribute('aria-label',button.title);
        }
        seek.setAttribute('aria-label',lang() ? 'Reading position' : '阅读进度');
        popup.setAttribute('aria-label',lang() ? 'Annotations' : '标注');
        for (const point of points) {
            const title = lang() ? point.dataset.labelEn : point.dataset.label;
            point.setAttribute('aria-label',(lang() ? 'Annotation · ' : '标注 · ') + title);
        }
        for (const [i,tab] of Array.from(tabs.children).entries()) {
            tab.setAttribute('aria-label',annotations.get(active)[i].getAttribute('aria-label'));
        }
        toggle.setAttribute('aria-pressed',String(visible));
        fullButton.setAttribute('aria-pressed',String(strip.classList.contains('fullscreen')));
    }
    function closeNote() {
        popup.hidden = true;
        popup.classList.remove('active');
        current?.removeAttribute('aria-pressed');
        current = null;
    }
    function show(point, manual = false) {
        if (!point || !visible) return closeNote();
        const frame = point.parentElement;
        if (manual) popup.classList.add('active');
        if (point === current) return;
        if (frame !== active || !tabs.childElementCount) {
            active = frame;
            tabs.replaceChildren(...annotations.get(frame).map(marker => {
                const item = document.createElement('button');
                item.type = 'button';
                item.append(translated(marker.dataset.label,marker.dataset.labelEn,lang()));
                item.setAttribute('aria-label', marker.getAttribute('aria-label'));
                item.onclick = () => show(marker,true);
                return item;
            }));
        }
        current?.removeAttribute('aria-pressed');
        current = point;
        for (const [i,tab] of Array.from(tabs.children).entries()) {
            tab.setAttribute('aria-pressed',String(annotations.get(frame)[i] === point));
        }
        point.setAttribute('aria-pressed','true');
        noteText.replaceChildren(translated(point.dataset.note,point.dataset.noteEn,lang()));
        noteText.scrollTop = 0;
        popup.hidden = false;
        fade?.cancel();
        if (!reducedMotion.matches) fade = noteText.animate(
            [{opacity:0,translate:'0 6px'},{opacity:1,translate:'0 0'}],
            {duration:310,delay:manual?0:105,fill:'backwards',easing:'ease-out'});
    }

    // Place tag anchors near the original coordinates. Co-located notes
    // fan out along one row instead of obscuring each other or the grab handle.
    function positionMarkers(frame, width, height) {
        if (!width || !height) return;
        const pad = 19, gap = 38;
        const clamp = (n, max) => Math.max(pad, Math.min(n, max-pad));
        const rows = [];
        for (const marker of annotations.get(frame)) {
            const x = parseFloat(marker.style.left) * width / 100;
            const y = parseFloat(marker.style.top) * height / 100;
            const row = rows.find(group => group.some(p => Math.hypot(p.x-x,p.y-y)<gap));
            const entry = {marker,x,y};
            if (row) row.push(entry);
            else rows.push([entry]);
        }
        const placed = [];
        for (const row of rows) {
            const columns = Math.min(row.length,Math.max(1,1+Math.floor((width-2*pad)/gap)));
            const sum = key => row.reduce((s,p) => s+p[key],0)/row.length;
            const span = (columns-1)*gap;
            const left = clamp(sum('x')-span/2,width-span);
            const top = clamp(sum('y'),height-gap*(Math.ceil(row.length/columns)-1));
            row.forEach(({marker,x,y},i) => {
                const a = left + (i%columns)*gap;
                let b = top + Math.floor(i/columns)*gap;
                // A merged row may now reach a different group.
                for (let step=1; step<=placed.length; step++) {
                    if (placed.every(([u,v]) => Math.hypot(a-u,b-v)>=gap-.01)) break;
                    b = top+gap*step <= height-pad ? top+gap*step : Math.max(pad,top-gap*step);
                }
                marker.style.translate = (a-x)+'px '+(b-y)+'px';
                placed.push([a,b]);
            });
        }
    }
    function track() {
        frameRequest = null;
        const extent = area.scrollWidth - area.clientWidth;
        const progress = extent ? Math.min(1,Math.max(0,area.scrollLeft / extent)) : 0;
        seek.value = Math.round(1000 * progress);
        seek.style.setProperty('--read', (progress*100)+'%');
        seek.setAttribute('aria-valuetext',Math.round(progress*100)+'%');
        const viewport = area.getBoundingClientRect();
        const middle = viewport.left + area.clientWidth / 2;
        const frame = frames.find(node => {
            const rect = node.getBoundingClientRect();
            return rect.left <= middle && rect.right + 2 > middle;
        });
        if (frame === active) return;
        // A tapped marker can be visible beside the centered slide. Don't
        // let a pending resize or scroll replace the reader's selection.
        if (current && (popup.classList.contains('active') || current.matches(':hover'))) {
            const marker = current.getBoundingClientRect();
            const x = marker.left + marker.width/2;
            if (marker.width && x >= viewport.left && x <= viewport.right) return;
        }
        closeNote();
        active = frame;
        tabs.replaceChildren();
        if (frame) show(annotations.get(frame)[0]);
    }
    function schedule() {
        if (!frameRequest) frameRequest = requestAnimationFrame(track);
    }
    const observer = new ResizeObserver(entries => {
        for (const {target,contentRect} of entries) {
            if (annotations.has(target)) positionMarkers(target,contentRect.width,contentRect.height);
        }
        schedule();
    });
    observer.observe(area);
    for (const [frame, markers] of annotations) {
        observer.observe(frame);
        markers.forEach((point,i) => {
            point.dataset.label ||= '标注 ' + (i+1);
            point.dataset.labelEn ||= 'Note ' + (i+1);
            point.append(icon('tag'));
            point.hidden = !visible;
            point.setAttribute('aria-controls',popup.id);
            point.addEventListener('pointerenter', e => {
                if (!drag && e.pointerType === 'mouse' && !e.buttons) show(point,strip.classList.contains('fullscreen'));
            });
            point.addEventListener('focus', () => { if (point.matches(':focus-visible')) show(point,true); });
            point.addEventListener('click', () => {
                if (strip.classList.contains('fullscreen') && current === point && popup.classList.contains('active') && matchMedia('(hover:none)').matches) closeNote();
                else show(point,true);
            });
        });
    }
    toggle.hidden = !points.length;
    toggle.addEventListener('click', () => {
        visible = !visible;
        for (const point of points) point.hidden = !visible;
        toggle.setAttribute('aria-pressed',String(visible));
        if (!visible) closeNote();
        else if (active) show(annotations.get(active)[0],true);
    });
    page.addEventListener('work-language',labels,{signal});
    document.addEventListener('keydown', e => {
        if (e.key === 'Escape' && !popup.hidden && popup.classList.contains('active') && !document.querySelector('dialog[open]')) {
            e.preventDefault();
            closeNote();
        }
    }, {signal,capture:true});
    area.addEventListener('scroll',schedule, {passive:true});
    seek.addEventListener('wheel', event => {
        if (event.ctrlKey || event.metaKey) return;
        const delta = Math.abs(event.deltaX) > Math.abs(event.deltaY) ? event.deltaX : event.deltaY;
        const max = area.scrollWidth - area.clientWidth;
        if (!max || !delta) return;
        const pixels = delta * (event.deltaMode === 1 ? 20 : event.deltaMode === 2 ? area.clientWidth : 1);
        const target = Math.min(max,Math.max(0,area.scrollLeft + pixels));
        if (target === area.scrollLeft && !strip.classList.contains('fullscreen')) return;
        event.preventDefault();
        stop();
        area.scrollLeft = target;
    }, {passive:false});
    seek.addEventListener('input', () => {
        stop();
        area.scrollLeft = (area.scrollWidth - area.clientWidth) * seek.valueAsNumber / 1000;
    });
    labels();
    signal.addEventListener('abort', () => {
        observer.disconnect();
        cancelAnimationFrame(frameRequest);
        fade?.cancel();
    });
    let inertia, jumpFade;
    function stop() {
        cancelAnimationFrame(inertia);
        jumpFade?.cancel();
    }
    function jump(end) {
        stop();
        const left = end ? area.scrollWidth - area.clientWidth : 0;
        const distance = left - area.scrollLeft;
        // A sweep through dozens of slides can outrun the browser's paint.
        // For distant jumps, slide only the destination panel into view.
        if (!reducedMotion.matches && Math.abs(distance) > 3 * area.clientWidth) {
            const inset = (end ? area.lastElementChild : area.firstElementChild).offsetWidth;
            area.scrollTo({left: left - Math.sign(distance) * inset, behavior: 'instant'});
            jumpFade = area.animate([{opacity:.5}, {opacity:1}], {duration:230, easing:'ease-out'});
        }
        area.scrollTo({left, behavior: reducedMotion.matches ? 'instant' : 'smooth'});
    }
    document.getElementById('jump-to-start').onclick = () => jump(false);
    document.getElementById('jump-to-end')?.addEventListener('click', () => jump(true));
    document.getElementById('toggle-fullscreen').onclick = event => {
        stop();
        const progress = area.scrollLeft / Math.max(1, area.scrollWidth - area.clientWidth);
        strip.classList.toggle('fullscreen');
        labels();
        schedule();
        area.scrollLeft = progress * (area.scrollWidth - area.clientWidth);
    };

    // Leave touch scrolling, pinch zoom and horizontal trackpads to the browser.
    area.addEventListener('wheel', event => {
        if (event.ctrlKey || event.shiftKey || Math.abs(event.deltaX) >= Math.abs(event.deltaY)) return;
        const panel = event.target.closest('.info-panel');
        // Let a tall introduction scroll to its edge before advancing the strip.
        if (panel && (event.deltaY > 0
            ? panel.scrollTop + panel.clientHeight < panel.scrollHeight-1
            : panel.scrollTop > 1)) return;
        const atEdge = event.deltaY > 0 ? area.scrollLeft + area.clientWidth >= area.scrollWidth - 1 : area.scrollLeft <= 1;
        if (atEdge && !strip.classList.contains('fullscreen')) return;
        event.preventDefault();
        stop();
        area.scrollLeft += event.deltaY * (event.deltaMode === 1 ? 16 : 1);
    }, { passive: false });

    let drag;
    area.addEventListener('pointerdown', event => {
        stop();
        if (event.pointerType !== 'mouse' || event.button !== 0 || event.target.closest('a,button,.interest-point')) return;
        const card = event.target.closest('.info-panel');
        drag = { x: event.clientX, y:event.clientY, time: event.timeStamp, speed: 0,
            card:card && card.scrollHeight > card.clientHeight ? card : null };
    });
    function releaseTap(event) {
        if (!area.hasPointerCapture(event.pointerId)) drag = null;
    }
    for (const type of ['pointerup','pointercancel','pointerleave']) area.addEventListener(type, releaseTap);
    area.addEventListener('pointermove', event => {
        if (!drag) return;
        if (!area.hasPointerCapture(event.pointerId)) {
            const dy = drag.y-event.clientY, dx = drag.x-event.clientX;
            if (Math.max(Math.abs(dx),Math.abs(dy)) < 6) return;
            drag.vertical = drag.card && Math.abs(dy)>Math.abs(dx);
            if (!drag.vertical && Math.abs(dx)<6) return;
            area.setPointerCapture(event.pointerId);
        }
        if (drag.vertical) {
            drag.card.scrollTop += drag.y-event.clientY;
            drag.y = event.clientY;
            return;
        }
        const dx = (drag.x - event.clientX) * 1.5;
        area.scrollLeft += dx;
        drag = { x: event.clientX, time: event.timeStamp, speed: dx * 10 / Math.max(8, event.timeStamp - drag.time) };
    });
    area.addEventListener('lostpointercapture', event => {
        if (!drag) return;
        let speed = drag.speed;
        const stale = event.timeStamp - drag.time > 80;
        drag = null;
        if (stale || reducedMotion.matches) return;
        function coast() {
            if (Math.abs(speed) < 0.5) return;
            area.scrollLeft += speed;
            speed *= .95;
            inertia = requestAnimationFrame(coast);
        }
        coast();
    });

    signal.addEventListener('abort', stop);
    schedule();
    if (position.full) document.getElementById('toggle-fullscreen').click();
    if (position.left) {
        const resume = () => { area.scrollLeft = position.left; };
        resume();
        const pending = [...area.querySelectorAll('img')].filter(img => !img.complete);
        if (pending.length) {
            const cancel = new AbortController();
            for (const event of ['wheel', 'pointerdown', 'keydown']) {
                page.addEventListener(event, () => cancel.abort(), {signal: cancel.signal, passive: true});
            }
            signal.addEventListener('abort', () => cancel.abort());
            for (const img of pending) img.addEventListener('load', resume, {once:true, signal:cancel.signal});
        }
    }
    return {snapshot: () => ({left: area.scrollLeft, full: strip.classList.contains('fullscreen'),
        hidePoints: !visible})};
}

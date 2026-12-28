import {yearDial} from './yearDial.js';

// The same landmarks describe both axes, even when the dates run backwards.
// Between two dates, follow the actual space occupied by that month's works.
export function interpolate(points, input, output, value) {
    const direction = points.at(-1)[input] < points[0][input] ? -1 : 1;
    let before = points[0];
    if ((value-before[input])*direction <= 0) return before[output];
    for (let i=1; i<points.length; i++) {
        const after = points[i];
        if ((value-after[input])*direction <= 0) {
            const t = (value-before[input])/(after[input]-before[input]);
            return before[output] + t*(after[output]-before[output]);
        }
        before = after;
    }
    return before[output];
}

// Use layout coordinates, unaffected by the entrance and reorder transforms.
function pageTop(node) {
    let y = 0;
    for (; node; node = node.offsetParent) y += node.offsetTop;
    return y;
}

function landmarks(grid, stops, edge) {
    const rows = new Map();
    for (const time of grid.querySelectorAll('time[datetime]')) {
        const row = time.closest('li,.portfolio-item');
        for (const length of [4,7]) {
            const key = time.dateTime.slice(0,length);
            if (!rows.has(key)) rows.set(key,row);
        }
    }
    const points = stops.map(({key,at},i) => {
        const row = rows.get(key);
        const heading = key.length === 4 && row.closest('.timeline-year')?.querySelector('h3');
        // Both the first heading and its first month are visible at the top.
        return {key,at,row,y:i < 2 ? 0 : Math.max(0,pageTop(heading || row)-edge)};
    });
    // A journal row can contain several months and has no separate annual
    // heading. Approach their shared row in small steps, keeping it visible.
    for (let i=2; i<points.length;) {
        const y = points[i].y;
        let end = i+1;
        while (end<points.length && points[end].y === y) end++;
        const gap = Math.min(36,(y-points[i-1].y)/(end-i));
        for (; i<end; i++) points[i].y = y-gap*(end-i-1);
    }
    // At the foot of the page several dates are visible at once. Distribute
    // them over the remaining travel instead of hitting the bottom early.
    const limit = Math.max(0,document.documentElement.scrollHeight-innerHeight);
    const end = points.at(-1).y;
    if (end > limit) {
        const from = Math.max(0,limit-(innerHeight-edge));
        for (const point of points) {
            if (point.y>from) point.y = from+(point.y-from)*(limit-from)/(end-from);
        }
    }
    // The scale starts on the first month, not its overlapping heading.
    const levels = points.slice(1);
    return {points,levels,byKey:new Map(points.map(point=>[point.key,point]))};
}

// The dial drives the document while held and throughout its coast. Native
// scrolling only rotates the drum. Neither side changes the reader sequence.
export function timeline(root, grid, onJump, signal) {
    const bar = root.closest('.work-bar');
    const dial = yearDial(root, {start,move,finish,interrupt}, signal);
    let layout, frame, highlighted, pinned, origin;
    function positions() {
        if (!layout) {
            const edge = document.querySelector('.site-header').offsetHeight + bar.offsetHeight + 10;
            layout = landmarks(grid(),dial.stops,edge);
        }
        return layout;
    }
    function highlight(row) {
        if (highlighted === row) return;
        highlighted?.classList.remove('time-target');
        highlighted = row;
        row?.classList.add('time-target');
    }
    function start(at) {
        cancelAnimationFrame(frame);
        frame = null;
        pinned = null;
        const {points} = positions();
        // Catch the drum in mid-flight without rewinding to its last notch.
        const y = interpolate(points,'at','y',at);
        origin = {at, delta:scrollY-y};
    }
    function move(at, key, progress) {
        const {points,byKey} = positions();
        let y = interpolate(points,'at','y',at);
        y += origin.delta * Math.max(0,1-Math.abs(at-origin.at)/2) * (1-progress);
        highlight(byKey.get(key).row);
        window.scrollTo({top:y,behavior:'instant'});
    }
    function finish(key) {
        pinned = {key,y:scrollY};
        onJump(key);
    }
    function interrupt() {
        highlight(null);
        schedule();
    }

    function follow(smooth) {
        if (root.hidden || !root.isConnected || dial.busy()) return;
        if (pinned && Math.abs(scrollY-pinned.y) < 1) return;
        pinned = null;
        highlight(null);
        dial.sync(interpolate(positions().levels,'y','at',scrollY),smooth);
    }
    function schedule() {
        if (root.hidden || !root.isConnected || frame) return;
        frame = requestAnimationFrame(() => {
            frame = null;
            follow(true);
        });
    }
    function restore(key) {
        if (root.hidden) return;
        cancelAnimationFrame(frame);
        frame = requestAnimationFrame(() => {
            frame = null;
            if (!root.isConnected || root.hidden || dial.busy()) return;
            const point = key && positions().byKey.get(key);
            if (!point) return follow(false);
            dial.sync(point.at);
            highlight(point.row);
            window.scrollTo({top:point.y,behavior:'instant'});
            pinned = {key,y:scrollY};
        });
    }
    // A wheel or touch on the list immediately takes over from momentum.
    function takeOver(e) {
        if (!root.contains(e.target) && dial.busy()) dial.cancel();
    }
    for (const type of ['wheel','pointerdown','keydown']) {
        window.addEventListener(type,takeOver,{passive:true,signal});
    }
    window.addEventListener('scroll',schedule,{passive:true,signal});
    function invalidate() {
        layout = null;
        if (!frame && !root.hidden && root.isConnected && !dial.busy()) restore(pinned?.key);
    }
    const resize = new ResizeObserver(invalidate);
    resize.observe(bar);
    resize.observe(bar.closest('#page').querySelector('#collection'));
    window.addEventListener('resize',invalidate,{signal});
    function cancel() {
        dial.cancel();
        cancelAnimationFrame(frame);
        pinned = layout = frame = null;
        highlight(null);
    }
    signal.addEventListener('abort',()=>{ resize.disconnect(); cancel(); });
    return {dial, restore, cancel};
}

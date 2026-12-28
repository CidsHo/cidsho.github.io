import {element} from './exhibition.js';

// The annual notch belongs at the beginning of its section in reading
// order. With recent works first it follows December on the physical drum.
export function scaleFor(dates, descending = false) {
    const first = Number(dates[0]?.slice(0,4));
    const stops = [];
    let lastYear;
    for (const date of dates) {
        const year = date.slice(0,4);
        const base = (Number(year)-first)*13;
        if (lastYear !== year) stops.push({key:year, at:base+(descending?13:0)});
        lastYear = year;
        if (date.length === 7) stops.push({key:date, at:base+Number(date.slice(5))});
    }
    return stops.sort((a,b)=>a.at-b.at);
}

const clamp = (x, min, max) => Math.max(min,Math.min(max,x));

// Draw only the visible arc of the drum. Foreshortening reduces the spacing,
// length and brightness of marks as they recede behind the edges.
function drum(canvas) {
    const ctx = canvas.getContext('2d');
    let width, height, ratio, step, radius;
    function size() {
        const w = canvas.clientWidth, h = canvas.clientHeight;
        const dpr = Math.min(3,window.devicePixelRatio || 1);
        if (!w || !h || (width===w && height===h && ratio===dpr)) return;
        width = w;
        height = h;
        ratio = dpr;
        canvas.width = Math.round(width*ratio);
        canvas.height = Math.round(height*ratio);
        ctx.scale(ratio,ratio);
        radius = width*.52;
        step = clamp(width/25,12,20);
    }
    function draw(position, stops) {
        if (!width || !stops.size) return;
        ctx.clearRect(0,0,width,height);
        ctx.lineCap = 'round';
        ctx.textAlign = 'center';
        ctx.font = '500 '+ (height>46 ? 13 : 11) +'px "Anek Latin", sans-serif';
        const range = radius/step * Math.PI/2;
        for (let i=Math.floor((position-range)*2);i<=(position+range)*2;i++) {
            const at = i/2;
            const angle = (at-position)*step/radius;
            const depth = Math.cos(angle);
            if (depth<.15) continue;
            const x = width/2 + radius*Math.sin(angle);
            const key = stops.get(at);
            const major = key?.length===4;
            const length = (major ? .43 : key ? .29 : i%2 ? .09 : .17)*height;
            const y = height*(.24+.1*(1-depth));
            ctx.globalAlpha = depth**2 * (key ? 1 : i%2 ? .26 : .53);
            ctx.lineWidth = (major?2.8:key?2.1:1.4)*depth;
            ctx.strokeStyle = major?'#fffaf0':key?'#ffda73':'#cac4b8';
            ctx.beginPath();
            ctx.moveTo(x,y);
            ctx.lineTo(x,y+length*depth);
            ctx.stroke();
            if (major) {
                ctx.save();
                ctx.translate(x,height-3);
                ctx.scale(depth, .8+.2*depth);
                ctx.fillStyle = '#e1ddd5';
                ctx.fillText(key,0,0);
                ctx.restore();
            }
        }
        ctx.globalAlpha=1;
    }
    return {size, draw, pitch:()=>step, distance:x=>Math.asin(clamp(x/radius,-1,1))*radius/step};
}

export function yearDial(root, {start, move, finish, interrupt}, signal) {
    const output = element('span','year-readout');
    const slider = element('div','year-scale');
    const tape = element('canvas','year-tape');
    const needle = element('span','year-needle');
    const reduced = matchMedia('(prefers-reduced-motion: reduce)');
    const scale = drum(tape);
    slider.tabIndex = 0;
    slider.setAttribute('role','slider');
    slider.setAttribute('aria-valuemin','0');
    tape.setAttribute('aria-hidden','true');
    slider.append(tape,needle);
    root.append(output,slider);

    let stops=[], marks=new Map(), nearest, drag, offset, flight, destination, pulse;
    let reverse, signature, following, goal, previousTime;
    function closest(value) {
        return stops.reduce((best,s,i) => Math.abs(s.at-value)<Math.abs(stops[best].at-value) ? i : best,0);
    }
    function paint(value, speed=0) {
        offset = value;
        scale.draw(value,marks);
        const blur = reduced.matches ? 0 : Math.min(3.6,Math.abs(speed)*64);
        output.style.setProperty('--speed',blur.toFixed(2)+'px');
        const index = closest(value);
        if (nearest === index) return;
        nearest = index;
        const {key} = stops[index];
        slider.setAttribute('aria-valuenow',index);
        slider.setAttribute('aria-valuetext',key);
        output.textContent = key.replace('-', ' · ');
        if (!reduced.matches && root.classList.contains('tuning')) {
            pulse?.cancel();
            pulse = needle.animate([{scale:'1 1.11'},{scale:'1'}],{duration:140});
        }
    }
    // Exactly one side drives each frame. Passive updates never call move(),
    // so a native scroll cannot feed another scroll back into the document.
    function stopFollowing() {
        cancelAnimationFrame(following);
        following = null;
    }
    function follow(now) {
        const dt = clamp(now-previousTime, 1, 64);
        previousTime = now;
        const next = offset + (goal-offset)*(1-Math.exp(-dt/46));
        if (Math.abs(goal-next) < .006) {
            following = null;
            paint(goal);
            return;
        }
        paint(next, (next-offset)/dt);
        following = requestAnimationFrame(follow);
    }
    function begin(pointer) {
        stopFollowing();
        cancelAnimationFrame(flight);
        if (pointer || destination != null || !root.classList.contains('tuning')) {
            start(offset);
            root.classList.add('tuning');
        }
    }
    function cancel() {
        stopFollowing();
        cancelAnimationFrame(flight);
        drag = destination = null;
        if (root.classList.contains('tuning')) interrupt();
        root.classList.remove('tuning');
        if (stops.length && offset != null) paint(offset);
    }
    const resize = new ResizeObserver(() => {
        scale.size();
        if (stops.length) scale.draw(offset,marks);
    });
    resize.observe(tape);
    signal.addEventListener('abort',()=>{ resize.disconnect(); cancel(); });
    function settle(index, velocity=0) {
        begin(false);
        drag = null;
        destination = clamp(index,0,stops.length-1);
        const target = stops[destination];
        const start = offset, distance = target.at-start;
        const duration = clamp(225 + Math.sqrt(Math.abs(distance))*115,240,960);
        const slope = velocity && distance ? clamp(velocity*duration/distance,.3,3) : 1.4;
        const then = performance.now();
        let last = then;
        function land() {
            destination = null;
            root.classList.remove('tuning');
            paint(target.at);
            if (root.isConnected && !root.hidden) {
                move(offset, target.key, 1);
                finish(target.key);
            }
        }
        function frame(now) {
            if (!root.isConnected || root.hidden) return cancel();
            const t = clamp((now-then)/duration,0,1);
            if (t >= 1) return land();
            // Match the release speed, then ease to zero at the chosen notch.
            const ease = t*t*(3-2*t) + slope*t*(1-t)*(1-t);
            const next = start+distance*ease;
            paint(next,(next-offset)/Math.max(6,now-last));
            move(next,stops[nearest].key,ease);
            last = now;
            flight = requestAnimationFrame(frame);
        }
        if (reduced.matches) return land();
        flight = requestAnimationFrame(frame);
    }

    // The readout is part of the same draggable surface as the engraved scale.
    root.addEventListener('pointerdown', event => {
        if (!stops.length || !event.isPrimary || event.button) return;
        event.preventDefault();
        begin(true);
        destination = null;
        scale.size();
        slider.classList.add('pointer-focus');
        slider.focus({preventScroll:true});
        root.setPointerCapture(event.pointerId);
        drag = {id:event.pointerId, x:event.clientX, at:offset, t:event.timeStamp, speed:0};
    });
    root.addEventListener('pointermove', event => {
        if (drag?.id !== event.pointerId) return;
        const dx = event.clientX - drag.x;
        if (!drag.moved && Math.abs(dx)<3) return;
        drag.moved = true;
        const value = drag.at - dx / scale.pitch();
        const limit = clamp(value,stops[0].at,stops.at(-1).at);
        const next = limit+1.3*Math.tanh((value-limit)*.36);
        const dt = Math.max(6,event.timeStamp-drag.t);
        drag.speed = (dt>85 ? 0 : .48*drag.speed) + .52*(next-offset)/dt;
        drag.t = event.timeStamp;
        paint(next,drag.speed);
        move(next,stops[nearest].key,0);
    });
    function release(event) {
        if (drag?.id !== event.pointerId) return;
        if (event.type !== 'pointerup') return cancel();
        if (!drag.moved) {
            const r = slider.getBoundingClientRect();
            const delta = event.clientY < r.top ? 0 : scale.distance(event.clientX-r.left-r.width/2);
            return settle(closest(drag.at+delta));
        }
        const speed = clamp(drag.speed,-.14,.14) * clamp(1-(event.timeStamp-drag.t-24)/90,0,1);
        settle(closest(offset + (reduced.matches ? 0 : speed*151)), speed);
    }
    for (const type of ['pointerup','lostpointercapture','pointercancel']) root.addEventListener(type,release);
    slider.addEventListener('blur', () => slider.classList.remove('pointer-focus'));
    slider.addEventListener('keydown', event => {
        slider.classList.remove('pointer-focus');
        if (!stops.length) return;
        const keys = {ArrowLeft:-1,ArrowRight:1,ArrowUp:1,ArrowDown:-1};
        const i = destination ?? nearest;
        let next;
        if (event.key === 'Home') next = reverse ? 0 : 1;
        else if (event.key === 'End') next = stops.length - (reverse ? 2 : 1);
        else if (event.key === 'Escape') return cancel();
        else if (event.key === 'PageUp' || event.key === 'PageDown') {
            const dir = event.key === 'PageUp' ? 1 : -1;
            next = i + dir;
            while (stops[next]?.key.length === 7) next += dir;
        } else if (Object.hasOwn(keys,event.key)) next = i+keys[event.key];
        else return;
        event.preventDefault();
        settle(next);
    });
    let lastWheel = -Infinity;
    root.addEventListener('wheel',event => {
        if (event.ctrlKey || event.metaKey || drag || !stops.length) return;
        const delta = Math.abs(event.deltaX)>Math.abs(event.deltaY) ? event.deltaX : event.deltaY*(reverse?-1:1);
        if (!delta) return;
        const next = (destination ?? nearest)+Math.sign(delta);
        if (!stops[next]) return;
        event.preventDefault();
        if (event.timeStamp-lastWheel < 95) return;
        lastWheel = event.timeStamp;
        settle(next);
    },{passive:false});

    function update(dates, key, text, descending) {
        root.setAttribute('aria-label',text('时间轴','Timeline'));
        slider.setAttribute('aria-label',text('拖动跳转到年份或月份','Drag to jump to a year or month'));
        if (signature !== dates.join() || reverse !== descending) {
            reverse = descending;
            signature = dates.join();
            stops = scaleFor(dates,reverse);
            update.stops = descending ? [...stops].reverse() : stops;
            marks = new Map(stops.map(s=>[s.at,s.key]));
            slider.setAttribute('aria-valuemax',stops.length-1);
            nearest = null;
        }
        if (!stops.length) return;
        const i = stops.findIndex(s=>s.key===key);
        scale.size();
        cancel();
        paint((stops[i] || update.stops[1] || stops[0]).at);
    }
    update.cancel = cancel;
    update.busy = () => root.classList.contains('tuning');
    update.sync = (value, smooth = false) => {
        if (update.busy() || !stops.length) return;
        goal = value;
        if (!smooth || reduced.matches) {
            stopFollowing();
            paint(value);
        } else if (!following && offset !== goal) {
            previousTime = performance.now();
            following = requestAnimationFrame(follow);
        }
    };
    return update;
}

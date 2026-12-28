// Start with a small wind-up, accelerate through the far arc and settle gently.
// The derivative stays positive so neither the head nor its tail reverses.
export function orbitPhase(t) {
    const u = t + .46*t*(1-t);
    return u - .9*Math.sin(2*Math.PI*u)/(2*Math.PI);
}

const NS = 'http://www.w3.org/2000/svg';
const spark = 'M0 -6Q.7 -.8 6 0Q.7 .8 0 6Q-.7 .8 -6 0Q-.7 -.8 0 -6Z';
function svg(tag, attributes, parent) {
    const el = document.createElementNS(NS,tag);
    for (const [name,value] of Object.entries(attributes)) el.setAttribute(name,value);
    parent.append(el);
    return el;
}

// The rear half passes behind the globe. The same star runs on the cursor's
// smaller orbit, so it can never fall behind the actual pointer coordinates.
export function orbit(host, signal, small = false) {
    const ring = svg('svg', {class:'satellite',viewBox:'-40 -40 80 80','aria-hidden':'true'},host);
    const rx = 34, ry = small ? 24 : 17;
    svg('ellipse',{rx,ry,fill:'none',stroke:'currentColor','stroke-width':small?2:1,'stroke-opacity':.36},ring);
    const trail = Array.from({length:14},(_,i) => svg('path',{
        stroke:'currentColor','stroke-linecap':'round','stroke-width':(i+2)*(small ? .27 : .1),
        'stroke-opacity':(i+1)/15,fill:'none'
    },ring));
    const star = svg('path',{d:spark,fill:'currentColor'},ring);
    const reduced = matchMedia('(prefers-reduced-motion: reduce)');
    let frame;
    function draw(t) {
        const angle = (small ? .24 : .12) - 2*Math.PI*orbitPhase(t);
        const length = .87 + .55*Math.sin(Math.PI*t);
        let previous;
        for (let i=0; i<=trail.length; i++) {
            const a = angle + length*(1-i/trail.length);
            const position = rx*Math.cos(a)+' '+ry*Math.sin(a);
            if (i) trail[i-1].setAttribute('d','M'+previous+'L'+position);
            previous = position;
        }
        star.setAttribute('transform','translate('+previous+') rotate('+(-360*t)+') scale('+(small?1.65:1)+')');
    }
    function rest() {
        cancelAnimationFrame(frame);
        frame = null;
        draw(0);
    }
    function run() {
        if (frame || reduced.matches) return;
        const start = performance.now();
        function move(now) {
            const t = Math.max(0,(now-start)/(small ? 550 : 920));
            if (t>=1 || !host.isConnected) return rest();
            draw(t);
            frame = requestAnimationFrame(move);
        }
        frame = requestAnimationFrame(move);
    }
    rest();
    reduced.addEventListener('change',rest,{signal});
    signal?.addEventListener('abort',() => {
        cancelAnimationFrame(frame);
        ring.remove();
    });
    return run;
}

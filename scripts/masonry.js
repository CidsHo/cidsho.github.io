// A landscape can take two adjacent columns when their bottoms are nearly level.
export function nextSlot(bottoms, wide, gap) {
    const column = bottoms.indexOf(Math.min(...bottoms));
    if (wide && bottoms.length > 1) {
        const left = bottoms[column - 1] ?? Infinity;
        const right = bottoms[column + 1] ?? Infinity;
        const neighbor = Math.min(left, right);
        if (neighbor - bottoms[column] <= gap) {
            return { start: left < right ? column - 1 : column, span: 2, y: neighbor };
        }
    }
    return { start: column, span: 1, y: bottoms[column] };
}

// The first row starts at zero. Measure cards in batches, one pass per
// distinct track width, including any that may span two tracks.
export function masonry(grid) {
    let cards = [];
    let frame;
    let width;
    const measured = new WeakMap();
    // Retain measurements for the current breakpoint only. Most repeat
    // filters and order changes need no write/read measurement pass.
    let heights = new WeakMap();

    // Hidden panes keep their last good measurements, including during
    // a rotation. ResizeObserver reports the new dimensions on reveal.
    const dormant = () => !grid.isConnected || grid.closest('.collection-pane[aria-hidden]');

    function layout(insert = false) {
        // Position known cards before attaching them, avoiding a layout with
        // all cards in their previous columns followed by a second layout.
        function attach() {
            if (insert) grid.replaceChildren(...cards);
            insert = false;
        }
        if (dormant()) return attach();
        const nextWidth = grid.getBoundingClientRect().width;
        if (nextWidth !== width) heights = new WeakMap();
        width = nextWidth;
        if (!width || !cards.length) return attach();
        const styles = getComputedStyle(grid);
        const gap = parseFloat(styles.rowGap);
        const tracks = styles.gridTemplateColumns.split(' ');
        const columnGap = parseFloat(styles.columnGap);
        const bottoms = tracks.map(() => 0);
        const sizes = new Map();
        const candidates = cards.map((card, i) => card.classList.contains('landscape') &&
            tracks.length > 1 && (tracks.length > 2 || i > 0 || cards.length === 1));

        function measure(start, span) {
            const key = tracks.slice(start, start + span).join(' ');
            if (!sizes.has(key)) {
                const column = (start + 1) + ' / span ' + span;
                const pending = [];
                const values = cards.map((card, i) => {
                    if (span !== 1 && !candidates[i]) return 0;
                    if (!heights.has(card)) heights.set(card, new Map());
                    if (!heights.get(card).has(key)) {
                        card.style.gridColumn = column;
                        pending.push(i);
                    }
                    return heights.get(card).get(key);
                });
                if (pending.length) attach();
                for (const i of pending) {
                    values[i] = cards[i].getBoundingClientRect().height;
                    heights.get(cards[i]).set(key, values[i]);
                }
                sizes.set(key, values);
            }
            return sizes.get(key);
        }
        const single = tracks.map((_, i) => measure(i, 1));
        const wide = candidates.includes(true) ? tracks.slice(1).map((_, i) => measure(i, 2)) : [];
        let lastFull = false;
        cards.forEach((card, i) => {
            const {start, span, y} = nextSlot(bottoms, !lastFull && candidates[i], gap);
            const height = (span === 2 ? wide : single)[start][i];
            lastFull = span === tracks.length;
            bottoms.fill(y + height + gap, start, start + span);
            card.style.gridColumn = (start + 1) + ' / span ' + span;
            card.style.setProperty('--y', y + 'px');
            // A detached image with sizes=auto can fall back to its intrinsic
            // width and fetch a much larger file while the user is leaving.
            const image = card.querySelector('img[srcset]');
            if (image) {
                const pixels = parseFloat(tracks[start]) + (span === 2 ? columnGap + parseFloat(tracks[start+1]) : 0);
                const size = Math.ceil(pixels) + 'px';
                if (image.sizes !== size) image.sizes = size;
            }
            measured.set(card, height);
        });
        grid.style.height = (Math.max(...bottoms) - gap) + 'px';
        attach();
    }

    const observer = new ResizeObserver(entries => {
        if (dormant()) return;
        let changed = false;
        for (const {target, contentRect} of entries) {
            if (target === grid) changed ||= Math.abs(contentRect.width - width) > .1;
            else if (Math.abs(contentRect.height - measured.get(target)) > .1) {
                heights.delete(target);
                changed = true;
            }
        }
        if (changed) {
            cancelAnimationFrame(frame);
            frame = requestAnimationFrame(() => layout());
        }
    });

    return items => {
        observer.disconnect();
        cancelAnimationFrame(frame);
        cards = items ?? [];
        grid.classList.toggle('packed', !!items);
        grid.style.removeProperty('height');
        if (!cards.length) return grid.replaceChildren();
        layout(true);
        observer.observe(grid);
        for (const card of cards) observer.observe(card);
    };
}

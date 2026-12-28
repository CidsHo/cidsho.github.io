import {masonry} from './masonry.js';

// A public collection keeps its layout and image elements between visits.
// Only the active pane participates in document flow, focus and find-in-page.
// Reuse the same pane for a new sort so the cards can animate in place.
export function collections(container) {
    const recent = new Map();
    let active;

    function create() {
        const pane = document.createElement('div');
        const grid = document.createElement('div');
        pane.className = 'collection-pane';
        pane.append(grid);
        container.append(pane);
        return {pane, grid, arrange: masonry(grid), nodes:new WeakMap()};
    }

    function discard(view) {
        view.arrange(null);
        view.pane.remove();
    }

    function clear() {
        for (const view of recent.values()) discard(view);
        recent.clear();
        active = null;
    }

    function hide() {
        if (!active) return;
        if (active.transient) return clear();
        active.pane.setAttribute('aria-hidden', 'true');
        active.grid.removeAttribute('id');
        active = null;
    }

    const keyFor = state => JSON.stringify([state.view, state.type]);

    // Scroll offsets belong to the layout that produced them. Never reuse
    // them after changing column widths, order, language or access scope.
    function remember(y) {
        if (active && !active.transient) active.scroll = {y, width:window.innerWidth};
    }
    function offset(state) {
        const saved = recent.get(keyFor(state));
        return saved?.order === state.order && saved.scroll?.width === window.innerWidth
            ? saved.scroll.y : 0;
    }

    function select(state, cacheable) {
        // Searches and unlocked catalogs must never survive a view change.
        const key = keyFor(state);
        // An in-place sort can keep its cards even in a transient pane.
        const same = active && recent.get(key) === active && active.query === state.query;
        if (!same && (!cacheable || active?.transient)) clear();
        const saved = recent.get(key);
        if (!saved || active !== saved) {
            hide();
            active = saved || create();
            active.pane.removeAttribute('aria-hidden');
            active.grid.id = 'portfolio-grid';
        }
        recent.delete(key);
        recent.set(key, active);
        if (recent.size > 3) {
            const [oldest, view] = recent.entries().next().value;
            recent.delete(oldest);
            discard(view);
        }
        const ready = cacheable && active.order === state.order;
        if (!ready) {
            active.arrange(null);
            active.grid.className = '';
            active.transient = !cacheable;
            active.scroll = null;
            active.order = state.order;
            active.query = state.query;
        }
        return {active, ready};
    }
    // The first frame after a rotation needs final card geometry for the
    // return animation, before the next ResizeObserver delivery.
    function reflow() {
        if (active?.grid.classList.contains('packed')) active.arrange([...active.grid.children]);
    }
    return {select, clear, remember, offset, reflow, get grid() { return active?.grid; }};
}

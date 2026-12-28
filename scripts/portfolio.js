import {timeline} from './timeline.js';
import {languageOrb, markLanguage, translated, syncText} from './languageOrb.js';
import {collections} from './collections.js';
import {icon} from './icons.js';
import {reorder, switchCollection} from './transitions.js';
import { picture, assetURL } from './pictures.js';
import { dockItem, setupDock } from './dock.js';
import { element } from './exhibition.js';
import { titleMotion } from './titleMotion.js';
import { sharing } from './shares.js';
import { accessControls } from './access.js';
import { activityDate, activityYear, hasYears, inType, labels, readView, results, typesFor, views, viewURL } from './catalog.js';
import { publicData } from './publicData.js';

let publicCatalogs;
export async function prepare() {
    const [zh, en] = await Promise.all([publicData('data/portfolio'), publicData('data/portfolio-Eng')]);
    publicCatalogs = {zh, en};
}

// Never serialize private search terms into the URL or browser history.
// Remember the search only within the same authorized session.
const searches = new Map();
let audience;
let nextSearch = 0;

export function mount({page, signal, position, visit, replaceURL}) {
    const panes = collections(page.querySelector('.results'));
    const masonryViews = new Set(['photography', 'art', 'star', 'journal', 'interaction']);
    const collection = document.getElementById('collection');
    const navigation = document.getElementById('views');
    const heading = document.getElementById('view-title');
    const titleEffect = titleMotion(heading, signal);
    const subviews = document.getElementById('subviews');
    const year = document.getElementById('year-filter');
    const order = document.getElementById('sort-order');
    let search;
    const language = document.getElementById('languageToggle');
    const status = document.getElementById('loading-more');
    let lang = localStorage.getItem('portfolioLanguage') === 'en' ? 'en' : 'zh';
    const text = (zh, en) => lang === 'en' ? en : zh;
    const pair = (zh, en) => translated(zh, en, lang === 'en');
    let scope = 'public';
    const label = key => scope === 'friend' && key === 'private' ? text('好友分享', 'Shared with me') : text(...labels[key]);
    const sharesDialog = document.getElementById('shares');
    const invitations = sharesDialog && sharing(sharesDialog, text);
    let state = readView(new URLSearchParams(location.search));
    let catalogs;
    let unlocked = false;
    let searchId;
    let updateAccess;
    let indexes;
    let batch = [];

    function viewLink(view, name, options = {}) {
        const link = element('a', 'view-link', name);
        link.href = viewURL({ view, ...options });
        if (options.query) link.dataset.keepSearch = '';
        return link;
    }

    function date(item) {
        const day = activityDate(item);
        const time = element('time', 'portfolio-date');
        if (item.updated) time.append(pair('更新于 ', 'Updated '));
        time.append(day.replaceAll('-', '.'));
        time.dateTime = day;
        return time;
    }

    // Cache within this mounted catalog only. Weak keys release private cards
    // with their catalog on sign-out. Reordering moves the existing nodes.
    let nodes;
    function reuse(item, mode, create) {
        if (!nodes.has(item)) nodes.set(item, new Map());
        const variants = nodes.get(item);
        if (!variants.has(mode)) variants.set(mode, create());
        return variants.get(mode);
    }

    function card(item, mode) {
        return reuse(item, mode, () => makeCard(item, mode));
    }

    function makeCard(item, mode) {
        const article = element('article', 'portfolio-item');
        if (masonryViews.has(mode) && item.width >= 1.4 * item.height) article.classList.add('landscape');
        const link = element('a', 'work-link');
        link.href = item.link;
        const container = element('div', 'image-container');
        const image = element('img', 'portfolio-image');
        image.loading = 'lazy';
        image.decoding = 'async';
        image.alt = '';
        if (item.width && item.height) {
            image.width = item.width;
            image.height = item.height;
            container.style.setProperty('--cover-ratio', item.width + '/' + item.height);
        }
        if (item.preview && !item.crop) {
            image.addEventListener('error', () => {
                if (!image.isConnected || signal.aborted) return;
                image.removeAttribute('srcset');
                image.src = assetURL(item['data-src']);
            }, { once: true });
        }
        picture(image, item, mode === 'games'
            ? '(max-width: 680px) 92vw, (max-width: 1050px) 45vw, min(29vw, 400px)'
            : '(max-width: 1050px) 45vw, min(29vw, 400px)');
        container.append(image);
        const info = element('div', 'portfolio-info');
        link.append(container, info);
        article.append(link);
        info.append(title(item, 'h3', true));
        // Keep descriptions in search and the link tooltip.
        if (item.description && item.description !== item.title) link.title = item.description;
        info.append(date(item));
        return article;
    }

    function title(item, tag, brief = false) {
        // Measure both labels in one cell so a language change never repacks
        // the masonry or sends a date to a different line.
        const name = card => brief && card.caption ? card.caption[0].split(' · ')[0] : card.title;
        const node = element(tag, tag === 'span' ? 'work-title' : '');
        node.append(pair(name(indexes.zh.get(item.link)), name(indexes.en.get(item.link))));
        if (brief && item.caption) node.title = item.title;
        if (item.selected && state.view !== 'star') {
            const mark = element('span', 'selection');
            mark.setAttribute('role', 'img');
            mark.title = label('star');
            mark.setAttribute('aria-label', mark.title);
            mark.append(icon('star'));
            node.prepend(mark);
        }
        if (item.private) {
            const badge = element('span','private-label');
            badge.append(pair(...labels.private));
            node.prepend(badge);
        }
        return node;
    }

    function list(items) {
        const rows = element('ul', 'work-list');
        for (const item of items) rows.append(reuse(item, 'timeline', () => {
            const link = element('a', 'list-link');
            link.href = item.link;
            const area = element('span', 'work-area');
            area.append(item.publication || pair(...labels[item.gameType || item.areas[0]]));
            link.append(date(item), area, title(item, 'span'), icon('open'));
            const row = element('li');
            row.append(link);
            return row;
        }));
        return rows;
    }

    const dockToggle = document.getElementById('dock-toggle');

    // Short labels for the archive's subcategories. The icon rail retains
    // full accessible names in each language.
    const captions = {
        star:['精选','Picks'], games:['游戏','Games'],
        interaction:['交互','Research'], photography:['摄影','Photos'], art:['艺术','Art'],
        journal:['文章','Posts'], archive:['年表','Archive']
    };
    const destinations = new Map(views.map(key => [key, viewLink(key, '')]));
    navigation.style.setProperty('--slots', views.length);
    navigation.replaceChildren(...destinations.values());
    let dockLanguage, resetDock;
    function renderNavigation() {
        const {view} = state;
        if (dockLanguage !== lang) {
            for (const [key, link] of destinations) {
                dockItem(link, key, label(key));
            }
            if (!dockLanguage) resetDock = setupDock(navigation, signal);
            const top = page.querySelector('#back-to-top');
            top.setAttribute('aria-label', text('返回顶部', 'Back to top'));
            if (!top.firstElementChild) top.append(icon('up'));
            document.documentElement.lang = text('zh-CN', 'en');
            markLanguage(language, text('中','EN'), text('切换到英文', 'Switch to Chinese'));
            navigation.setAttribute('aria-label', text('浏览作品', 'Browse works'));
            dockToggle.setAttribute('aria-label', text('作品分类', 'Work categories'));
            dockLanguage = lang;
        }
        for (const [key, link] of destinations) {
            if (key === view) link.setAttribute('aria-current', 'page');
            else link.removeAttribute('aria-current');
        }
        navigation.style.setProperty('--at', views.indexOf(view));
    }

    // Keep the same button focused across reorders and cycle through the
    // orders that apply here. Only Selected has an authored sequence.
    function nextOrder() {
        if (state.order === 'curated') return 'desc';
        if (state.order === 'desc') return 'asc';
        return state.view === 'star' ? 'curated' : 'desc';
    }

    function renderOrder() {
        if (order.dataset.value !== state.order) {
            order.dataset.value = state.order;
            order.replaceChildren(icon(state.order));
        }
        const current = label(state.order);
        const next = label(nextOrder());
        order.title = text(`${current}，点击切换到「${next}」`, `${current}. Switch to ${next}`);
        order.setAttribute('aria-label', order.title);
    }

    const years = timeline(year, () => panes.grid, key => {
        if (unlocked || state.query) return;
        state.year = key;
        replaceURL(viewURL(state));
    }, signal);

    function renderFilters(items, active, ready) {
        const {view, type} = state;
        years.cancel();
        year.hidden = !hasYears(view) || !active.filtered.length;
        const types = typesFor(view);
        subviews.hidden = !types.length;
        if (subviews.hidden) {
            if (subviews.hasChildNodes()) subviews.replaceChildren();
            return;
        }
        subviews.setAttribute('aria-label', text('分类', 'Subcategories'));
        if (!ready) {
            active.filters = [];
            // Old archive links for Design and Ideas can still be opened and cleared.
            const keys = type && !types.includes(type) ? [...types, type] : types;
            for (const key of ['', ...keys]) {
                if (key && key !== type && !items.some(item => inType(item, view, key))) continue;
                const names = !key ? ['全部','All'] : key === 'private' && scope === 'friend'
                    ? ['好友分享','Shared with me'] : captions[key] || labels[key];
                const link = viewLink(view, '', { ...state, type: key, year:'' });
                link.append(pair(...names));
                if (key === type) link.setAttribute('aria-current', 'page');
                active.filters.push(link);
            }
        }
        subviews.replaceChildren(...active.filters);
        if (ready) syncText(subviews,lang === 'en');
        if (year.hidden) return;
        const selected = subviews.querySelector('[aria-current]');
        if (selected && subviews.scrollWidth > subviews.clientWidth) {
            subviews.scrollLeft = selected.offsetLeft - (subviews.clientWidth-selected.offsetWidth)/2;
        }
        const months = new Set(active.filtered.map(item => activityDate(item).slice(0,7)));
        years.dial([...months].sort(), state.year || activityDate(active.filtered[0]).slice(0,7), text, state.order !== 'asc');
    }

    function renderTimeline(grid, items) {
        const groups = new Map();
        for (const item of items) {
            const key = activityYear(item);
            if (!groups.has(key)) groups.set(key, []);
            groups.get(key).push(item);
        }
        for (const [key, entries] of groups) {
            const section = element('section', 'timeline-year');
            section.append(element('h3', '', key));
            section.append(list(entries));
            grid.append(section);
        }
    }

    function renderCollection(items) {
        const { view, type, query } = state;
        const {active, ready} = panes.select(state, !unlocked && !query);
        const {grid, arrange} = active;
        nodes = active.nodes;
        if (!ready) {
            const list = results(items, {...state, type:''});
            active.matches = query ? search.filterWorks(list, query, indexes[lang === 'zh' ? 'en' : 'zh'], labels) : list;
            active.filtered = active.matches.filter(item => inType(item, view, type));
        }
        renderFilters(active.matches, active, ready);
        const {filtered} = active;
        batch = filtered;
        collection.dataset.view = view;
        renderOrder();
        if (ready && filtered.length) return;
        if (masonryViews.has(view)) {
            grid.className = 'portfolio-grid';
            arrange(filtered.map(item => card(item, view)));
        } else if (view === 'archive') {
            renderTimeline(grid, filtered);
        } else {
            grid.className = 'uniform-grid';
            grid.append(...filtered.map(item => card(item, 'games')));
        }
        // The final track width is now known. Request the lead cover without
        // waiting for a lazy-load intersection or fetching a smaller candidate first.
        const lead = grid.querySelector('img');
        if (lead && !lead.complete) {
            lead.fetchPriority = 'high';
            lead.loading = 'eager';
        }
        if (!filtered.length) {
            status.hidden = false;
            status.textContent = text('没有找到符合条件的作品。', 'No matching works. ');
            if (query) status.append(viewLink(view, text('清除搜索', 'Clear search'), { ...state, query: '' }));
            else status.append(viewLink(view, text('清除筛选', 'Clear filters')));
        }
    }

    function render(position) {
        const { view } = state;
        document.title = label(view) + ' · ' + "Mass. Works — Cids' Park";
        const items = catalogs[lang];
        updateAccess?.();
        const links = document.getElementById('owner-links');
        if (links) {
            links.replaceChildren();
            links.hidden = !unlocked;
            if (unlocked && (view !== 'archive' || scope === 'friend')) links.append(
                viewLink('archive', text('全部 ', 'All ') + items.length),
                viewLink('archive', label('private') + ' ' + (items.length - publicCatalogs[lang].length), {type:'private'})
            );
            if (search) links.prepend(...search.editorLinks());
            if (scope === 'owner' && invitations) {
                const button = element('button', 'invite', text('邀请朋友', 'Invite a friend'));
                button.append(icon('open'));
                button.type = 'button';
                button.setAttribute('aria-haspopup', 'dialog');
                button.onclick = () => invitations.open(items.filter(item => item.private));
                links.append(button);
            }
        }
        renderNavigation();
        search?.render(state, position);
        status.hidden = true;
        heading.hidden = false;
        titleEffect.set(label(view), text('旋转星星', 'Spin the star'));
        renderCollection(items);
    }

    function currentView() {
        const params = new URLSearchParams(location.search);
        const next = readView(params);
        next.query = search ? searches.get(searchId) || '' : '';
        if (!unlocked && next.type === 'private') next.type = '';
        return next;
    }

    function snapshot() {
        const position = search ? {searchOpen:search.open, searchId} : {};
        if (!position.searchOpen) panes.remember(window.scrollY);
        return position;
    }

    function update(position) {
        searchId = search ? position.searchId : undefined;
        const previous = state;
        state = currentView();
        const sorted = previous.order !== state.order &&
            ['view','type','query'].every(key => previous[key] === state[key]);
        if (sorted && panes.grid) {
            reorder(panes.grid, () => render(position));
            years.restore();
            return true;
        }
        const changed = previous.view !== state.view || previous.type !== state.type;
        const move = changed && panes.grid && switchCollection(panes.grid,
            views.indexOf(previous.view) > views.indexOf(state.view) ? -1 : 1, previous.view !== state.view);
        render(position);
        years.restore(position.y == null ? state.year : '');
        if (move) return () => move(panes.grid);
    }

    function navigate(url, searchTerm = '', fromDock = false) {
        const target = new URL(url, location.href);
        const ownerQuery = search ? searchTerm : '';
        const changed = ownerQuery !== state.query;
        const id = changed ? (ownerQuery ? ++nextSearch : undefined) : searchId;
        if (id) searches.set(id, ownerQuery);
        const next = readView(target.searchParams);
        const different = next.view !== state.view || next.type !== state.type;
        // Re-selecting the current tab returns to its heading and filters.
        let y = different ? 0 : window.scrollY;
        if (fromDock) y = next.view === state.view ? 0 : panes.offset(next);
        return visit(target, {
            newEntry: changed,
            position: {
                searchId: id,
                y,
                searchOpen: !fromDock && !different && !!search?.open
            }
        });
    }

    page.addEventListener('click', async event => {
        const link = event.target.closest('a.view-link');
        if (!link || event.button || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return;
        event.preventDefault();
        const nav = link.closest('nav');
        if (nav === navigation && link.href === location.href && !search?.open) {
            window.scrollTo({top:0, behavior:'instant'});
            return;
        }
        await navigate(link.href, link.hasAttribute('data-keep-search') ? state.query : '', nav === navigation);
        if (!signal.aborted && event.detail === 0 && nav !== navigation) {
            const target = nav?.querySelector('[aria-current]') || navigation.querySelector('[aria-current]');
            target?.focus({preventScroll:true});
        }
    }, {signal});
    order.addEventListener('click', () => navigate(viewURL({...state, order:nextOrder(), year:''}), state.query));
    // Preserve image elements, scroll positions and column assignments. A
    // translated label already occupies the larger of the two footprints.
    function setLanguage(next) {
        if (lang === next) return;
        lang = next;
        localStorage.setItem('portfolioLanguage', lang);
        syncText(page, lang === 'en');
        for (const link of page.querySelectorAll('.results a[href]')) {
            const item = indexes[lang].get(link.getAttribute('href'));
            if (!item) continue;
            if (link.hasAttribute('title')) link.title = item.description || item.title;
            const title = link.querySelector('h3[title]');
            if (title) title.title = item.title;
            const star = link.querySelector('.selection');
            if (star) {
                star.title = label('star');
                star.setAttribute('aria-label',star.title);
            }
        }
        render();
        years.restore();
    }
    const orb = languageOrb(page,signal,() => orb.switchText(() => setLanguage(lang === 'en' ? 'zh' : 'en')));
    let parkedWidth, parkedHeight;
    function resume(position, anchor) {
        orb.restore();
        years.restore();
        setLanguage(localStorage.getItem('portfolioLanguage') === 'en' ? 'en' : 'zh');
        if (anchor?.isConnected && (parkedWidth !== innerWidth || parkedHeight !== innerHeight)) {
            if (parkedWidth !== innerWidth) panes.reflow();
            anchor.scrollIntoView({block:'center',behavior:'instant'});
            position.y = scrollY;
        }
    }

    function setCatalog(extra, position) {
        if (signal.aborted) return;
        panes.clear();
        const wasOpen = unlocked;
        invitations?.close();
        if ((extra || wasOpen) && extra?.identity !== audience) {
            searches.clear();
            audience = extra?.identity;
        }
        unlocked = !!extra;
        scope = extra?.scope || 'public';
        search?.remove();
        search = scope === 'owner' ? extra.search.mountSearch({
            page, text, label, icon,
            submit: term => navigate(viewURL(state), term)
        }) : null;
        catalogs = {};
        indexes = {};
        for (const key of ['zh', 'en']) {
            const items = extra ? [...publicCatalogs[key], ...extra[key]] : publicCatalogs[key];
            catalogs[key] = items;
            indexes[key] = new Map(items.map(item => [item.link, item]));
        }
        if (wasOpen && !unlocked) {
            state = currentView();
            replaceURL(viewURL(state));
        }
        const saved = position || snapshot();
        update(saved);
    }

    setCatalog(null, position);
    const panel = document.getElementById('owner-access');
    if (panel) {
        const initialURL = location.href;
        let initial = true;
        updateAccess = accessControls(panel, text, extra => {
            const returning = initial && extra && initialURL === location.href;
            setCatalog(extra, returning ? position : undefined);
            if (returning && position.y) window.scrollTo({top:position.y, behavior:'instant'});
            initial = false;
        }, signal);
    }
    signal.addEventListener('abort', () => {
        search?.remove();
        panes.clear();
        invitations?.close();
    });
    return {
        snapshot, update, resume, sensitive: () => unlocked,
        // Carry just the visible order into the live reader, never search
        // terms or protected entries in browser history or the public cache.
        batchFor(url) {
            if (batch.some(item => assetURL(item.link) === url.href)) {
                return {links:batch.map(item => item.link), identity:unlocked ? audience : null};
            }
        },
        pause() {
            // Never park a view that can unlock a session or contain private data.
            if (panel || unlocked) return false;
            parkedWidth = innerWidth;
            parkedHeight = innerHeight;
            titleEffect.stop();
            years.cancel();
            resetDock();
            return true;
        }
    };
}

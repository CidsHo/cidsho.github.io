import {waitForImage} from './pictures.js';
import {setupPointer} from './pointer.js';
import {setupContact} from './contact.js';
import {changePage} from './transitions.js';

// Every entry URL contains its own HTML. Only the content and page styles are
// swapped on a site visit. Controllers are imported from the registry below.
const root = new URL('../', import.meta.url);
// The address bar can move several directories deep. Pin shared head assets
// to their entry URL before the first history change.
for (const link of document.head.querySelectorAll('link[href]')) {
    link.href = new URL(link.getAttribute('href'), document.baseURI).href;
}
// An isolated hiring selection shares the navigator but may only switch
// between sibling pages. It never imports the personal portfolio or session.
const edition = document.body.classList.contains('edition') ? new URL('./', location.href) : null;
const header = document.querySelector(edition ? '.masthead' : '.site-header');
setupContact(header, edition);
setupPointer();
const tabs = [...header.querySelectorAll('[data-tab]')];
const main = new Set(['home', 'portfolio', 'about']);
const loaders = {
    home: () => import('./home.js'),
    about: () => import('./languageSwitcher.js'),
    portfolio: () => import('./portfolio.js'),
    blog: () => import('./blog.js'),
    project: () => import('./project.js'),
    scroll: () => import('./scroll.js'),
    edition: () => import('./edition.js'),
    photo: () => ({})
};

function route(url) {
    if (!url.href.startsWith(root.href)) return;
    if (edition) {
        if (new URL('./', url).href === edition.href &&
            /^(?:[a-z0-9-]+\.html)?$/.test(url.pathname.slice(edition.pathname.length))) return 'edition';
        return;
    }
    const path = url.pathname.slice(root.pathname.length);
    if (!path || path === 'index.html') return 'home';
    if (path === 'portfolio.html') return 'portfolio';
    if (path === 'about.html') return 'about';
    if (/^articles\/.+\.html$/.test(path)) return 'article';
    if (/^private\/articles\/.+\.html$/.test(path)) return 'private';
}

function setupTabs() {
    const marker = document.createElement('span');
    marker.className = 'nav-marker';
    marker.textContent = '<';
    marker.setAttribute('aria-hidden', 'true');
    header.querySelector('nav').append(marker);
    function alignMarker() {
        const tab = header.querySelector('[aria-current]');
        marker.style.setProperty('--mark', tab.offsetLeft + tab.offsetWidth + 2 + 'px');
    }
    function select(name) {
        const topLevel = main.has(route(new URL(location.href)));
        for (const tab of tabs) {
            if (tab.dataset.tab === name) tab.setAttribute('aria-current', 'page');
            else tab.removeAttribute('aria-current');
            const file = tab.dataset.tab === 'home' ? 'index.html' : tab.dataset.tab + '.html';
            tab.setAttribute('href', topLevel ? file : new URL(file, root).href);
        }
        alignMarker();
    }
    new ResizeObserver(alignMarker).observe(header.querySelector('nav'));
    document.fonts.ready.then(() => {
        alignMarker();
        marker.classList.add('ready');
    });
    return select;
}
const selectTab = edition ? () => {} : setupTabs();

const styles = new Map();
for (const link of document.querySelectorAll('[data-page-style]')) {
    styles.set(link.href, Promise.resolve(link));
}
function stylesheet(href) {
    if (!styles.has(href)) {
        const link = document.createElement('link');
        link.rel = 'stylesheet';
        link.media = 'not all';
        link.href = href;
        styles.set(href, new Promise((resolve, reject) => {
            link.onload = () => resolve(link);
            link.onerror = () => {
                styles.delete(href);
                link.remove();
                reject(Error('Unable to load page stylesheet'));
            };
        }));
        document.head.append(link);
    }
    return styles.get(href);
}

// This cache stores only blank templates. Authenticated pages and data are
// always requested anew. Cache a handful of public pages for quick returns.
const templates = new Map();
const templateKey = url => main.has(route(url)) ? route(url) : url.pathname;
function readPage(doc, url) {
    const page = doc.querySelector('#page[data-page]');
    if (!page || !Object.hasOwn(loaders, page.dataset.page)) throw Error('Unknown page');
    return {
        page,
        title: doc.querySelector('title').textContent,
        sheets: [...doc.querySelectorAll('[data-page-style]')].map(link =>
            new URL(link.getAttribute('href'), url).href)
    };
}
async function fetchPage(url, sensitive) {
    const response = await fetch(url, {
        credentials:'same-origin', cache: sensitive ? 'no-store' : 'default',
        headers:{Accept:'text/html'}, redirect:'error'
    });
    if (!response.ok || !response.headers.get('content-type')?.includes('text/html')) {
        throw Error('Page unavailable: ' + response.status);
    }
    // A template is inert. In particular its images won't resolve against
    // the previous URL or download until the new path has been committed.
    const template = document.createElement('template');
    template.innerHTML = await response.text();
    const result = readPage(template.content, url);
    if (result.page.hasAttribute('data-standalone')) throw Error('Standalone page');
    return result;
}
function templateFor(url) {
    if (route(url) === 'private') return fetchPage(url, true);
    const key = templateKey(url);
    if (templates.has(key)) return templates.get(key);
    // Keep the three tabs resident while cycling through detail pages.
    if (templates.size >= 10) {
        const oldest = [...templates.keys()].find(key => !main.has(key));
        templates.delete(oldest);
    }
    const request = fetchPage(url, false);
    templates.set(key, request);
    request.catch(() => {
        if (templates.get(key) === request) templates.delete(key);
    });
    return request;
}
async function prepare(source, position, isPrivate) {
    const kind = source.page.dataset.page;
    const card = !edition && ['photo','project','blog','scroll'].includes(kind);
    const css = source.sheets.map(stylesheet);
    if (card) css.push(stylesheet(new URL('styles/reader.css', root).href));
    const [module, sheets, guard, reader] = await Promise.all([
        loaders[kind](), Promise.all(css),
        isPrivate ? import('/private/notebook.js') : null,
        card ? import('./reader.js') : null
    ]);
    await module.prepare?.(position);
    return {module, sheets, guard, reader};
}

let current;
let revision = 0;
let navigating = false;
// A tab click may supersede the very first request before that page mounts.
function navigationPending(value) {
    navigating = value;
    current.page.setAttribute('aria-busy', String(value || !current.controller));
}

const locations = new Map();
const tabState = new Map();
// Keep one detached view per public tab. A history entry with different
// filters or language must still be restored from its own snapshot.
const parked = new Map();
function leaveTab(position, next, origin) {
    const key = current.route;
    if (key !== next && main.has(key) && current.api.pause?.()) {
        const focus = current.page.contains(document.activeElement) ? document.activeElement : null;
        parked.set(key, {view:current, position, focus, origin, lang:document.documentElement.lang, title:document.title});
    } else current.controller?.abort();
}
history.scrollRestoration = 'manual';
const entryId = () => performance.timeOrigin + '-' + performance.now();

function savePosition() {
    const position = {y: window.scrollY, ...current.api.snapshot?.()};
    locations.set(current.id, position);
    if (main.has(current.route)) {
        tabState.set(current.route, {url:current.url, position});
    }
    return position;
}

function findAnchor(hash) {
    const id = hash.slice(1);
    try { return document.getElementById(decodeURIComponent(id)); }
    catch { return document.getElementById(id); }
}

function restore(position, signal) {
    if (location.hash && position.y === undefined) {
        const anchor = findAnchor(location.hash);
        if (anchor) return anchor.scrollIntoView();
    }
    const y = position.y || 0;
    window.scrollTo({top:y, behavior:'instant'});
    if (window.scrollY >= y - 1) return;
    // Lazy photos can grow the page after it is attached. Stop trying as
    // soon as the reader scrolls or this route is no longer active.
    const observer = new ResizeObserver(() => {
        window.scrollTo({top:y, behavior:'instant'});
        if (window.scrollY >= y - 1) stop();
    });
    const timeout = setTimeout(stop, 4000);
    function stop() {
        clearTimeout(timeout);
        observer.disconnect();
        for (const type of ['wheel','pointerdown','keydown']) window.removeEventListener(type, stop);
    }
    signal.addEventListener('abort', stop, {once:true});
    for (const type of ['wheel','pointerdown','keydown']) window.addEventListener(type, stop, {passive:true});
    observer.observe(document.getElementById('page'));
}

// Only the incoming document's content. Templates, parked tabs, social
// icons and background prefetches must not drive the navigation animation.
function watchPictures(page) {
    for (const image of page.querySelectorAll('img:not(.icon, .back-icon, .author-avatar)')) waitForImage(image);
}

function mount(page, prepared, position, readerOptions) {
    page.setAttribute('aria-busy', String(navigating));
    const {module, sheets, guard} = prepared;
    const kind = page.dataset.page;
    const controller = new AbortController();
    const {signal} = controller;
    function replaceURL(path) {
        if (signal.aborted || history.state?.entry !== current.id) return;
        current.url = new URL(path, location.href);
        history.replaceState(history.state, '', current.url);
    }
    const context = {page, signal, position, visit, replaceURL};
    // The existing reader still owns its content, zoom, annotations and state.
    const sheet = prepared.reader?.mountSheet({...context, ...readerOptions, dismiss, templateFor});
    const api = module.mount?.(context) || {};
    if (sheet) api.sheet = sheet;
    guard?.mount(context);
    if (kind === 'photo' || kind === 'project') {
        for (const type of ['copy','contextmenu']) {
            page.addEventListener(type, event => event.preventDefault(), {signal});
        }
    }
    return {controller, api, sheets, page};
}

function dismiss() {
    const steps = history.state?.sheetDepth;
    if (steps) history.go(-steps);
    else visit(new URL('portfolio.html', root));
}

async function visit(url, options = {}) {
    const request = ++revision;
    navigationPending(true);
    const kind = route(url);
    const pop = options.pop;
    const state = pop ? history.state : null;
    const position = pop ? locations.get(state?.entry) || state?.position || {} : options.position || {};
    const inside = kind === 'portfolio' && current.route === kind && !!current.api.update;
    const sensitive = kind === 'private' || current.route === 'private' || current.api.sensitive?.();
    try {
        let source, prepared;
        const saved = parked.get(kind);
        const reuse = saved && (options.worksStart || (saved.position === position && saved.view.url.href === url.href));
        if (!inside && !reuse) {
            source = await templateFor(url);
            if (request !== revision) return;
            prepared = await prepare(source, position, kind === 'private');
        }
        if (request !== revision) return;
        // End the wait before the browser captures the outgoing page.
        navigationPending(false);
        if (options.turn) {
            await options.motion;
            if (request !== revision) return;
        }
        let opening;
        if (prepared?.reader && !sensitive && main.has(current.route)) {
            // Forward opens the same reader without a click.
            const anchor = options.origin || current.page.querySelector('.field.expanded') ||
                [...current.page.querySelectorAll('#portfolio-grid a[href]')].find(a =>
                    new URL(a.getAttribute('href'),current.url).pathname === url.pathname);
            if (anchor) opening = {anchor,rect:anchor.getBoundingClientRect()};
        }
        await changePage(() => {
            if (request !== revision) return;
            const previous = savePosition();
            const backdrop = prepared?.reader && !sensitive
                ? options.turn ? current.api.sheet.backdrop : prepared.reader.contextFor(current.page,opening?.anchor)
                : null;
            const batch = prepared?.reader && (options.batch || current.api.batchFor?.(url));
            if (options.turn) {
                // Browsing the row uses one history slot. Back still returns
                // to the originating list, and the current URL stays shareable.
                const target = backdrop?.commit?.(url);
                const gallery = parked.get('portfolio');
                if (target && gallery?.view.page.contains(target.anchor)) {
                    // The parked tab and its history entry share this snapshot.
                    // Commit only after a completed turn, never a cancelled drag.
                    gallery.position.y = target.y;
                    gallery.origin = target;
                    gallery.focus = target.anchor;
                }
                locations.delete(current.id);
                history.replaceState({...history.state, position:{}}, '', url);
            } else if (!pop && (url.href !== location.href || options.newEntry)) {
                history.replaceState({...history.state, position:previous}, '');
                // A shared URL has no originating list in this history.
                const depth = history.state?.sheetDepth || 0;
                const sheetDepth = prepared?.reader && (!current.api.sheet || depth) ? depth + 1 : 0;
                history.pushState({entry:entryId(), fromSite:true, sheetDepth}, '', url);
            }
            let reordered;
            if (inside) {
                reordered = current.api.update(position);
            } else {
                leaveTab(previous, kind, opening);
                if (saved) {
                    parked.delete(kind);
                    if (!reuse) saved.view.controller.abort();
                }
                const sheets = reuse ? saved.view.sheets : prepared.sheets;
                for (const sheet of current.sheets) if (!sheets.includes(sheet)) sheet.media = 'not all';
                for (const sheet of sheets) if (!current.sheets.includes(sheet)) sheet.media = 'all';
                const page = reuse ? saved.view.page : document.importNode(source.page, true);
                const layout = page.dataset.page;
                if (!edition) {
                    document.body.className = (layout === 'project' ? 'photo' : layout) + '-page';
                    document.body.id = kind === 'portfolio' ? 'top' : '';
                }
                document.documentElement.lang = reuse ? saved.lang : 'zh-CN';
                document.title = reuse ? saved.title : source.title;
                current.page.replaceWith(page);
                if (!reuse) watchPictures(page);
                current = reuse ? saved.view : mount(page, prepared, position, {backdrop, batch, opening, turn:options.turn});
                if (reuse) current.api.resume?.(position, pop && saved.origin?.anchor);
                if (reuse && options.worksStart) current.api.update(position);
                if (reuse && pop) saved.focus?.focus({preventScroll:true});
                selectTab(main.has(kind) ? kind : 'portfolio');
                if (options.keyboard && !header.contains(document.activeElement)) {
                    page.tabIndex = -1;
                    page.focus({preventScroll:true});
                }
            }
            Object.assign(current, {id:history.state?.entry, route:kind, url});
            // No scroll correction is necessary between two top-aligned
            // collections. A scrollTo here forces layout during the click.
            if (!inside || previous.y || position.y || url.hash) restore(position, current.controller.signal);
            if (typeof reordered === 'function') reordered();
            return reordered || current.api.sheet;
        }, {
            animate: !sensitive && options.animate !== false,
            opening,
            returning: current.api.sheet && reuse && !options.worksStart ? saved.origin : null
        });
    } catch (error) {
        if (request !== revision) return;
        navigationPending(false);
        // Direct links remain the fallback for network failures, custom modules
        // and expired authorizations. The server decides what can be served.
        if (pop || location.href === url.href) location.reload();
        else location.assign(url);
    }
}

function follow(event) {
    if (event.defaultPrevented || event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    if (event.target.closest('.back-button, #go-back')) {
        event.preventDefault();
        if (history.state?.fromSite) history.back();
        else visit(new URL('portfolio.html', root));
        return;
    }
    const link = event.target.closest('a[href]');
    if (!link || link.target || link.hasAttribute('download') || link.relList.contains('external')) return;
    const url = new URL(link.getAttribute('href'), current.url);
    if (!route(url)) return;
    if (url.pathname === location.pathname && url.search === location.search && url.hash) {
        event.preventDefault();
        if (url.hash === '#top') window.scrollTo({
            top:0, behavior:matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth'
        });
        else findAnchor(url.hash)?.scrollIntoView();
        return;
    }
    event.preventDefault();
    // The header always leads to Selected. Only Back and
    // dismissing a reader restore the exact previous collection.
    if (!edition && link.dataset.tab === 'portfolio') {
        visit(url, {worksStart:true, keyboard:event.detail === 0});
        return;
    }
    if (link.dataset.tab === current.route && current.id === history.state?.entry) {
        ++revision;
        navigationPending(false);
        window.scrollTo({top:0});
        return;
    }
    const author = !edition && link.matches('.signature, .cids-ho-link');
    const tab = tabState.get(author ? 'about' : link.dataset.tab);
    visit(tab?.url || url, {position:tab?.position, keyboard:event.detail === 0, origin:link});
}

function warm(event) {
    const link = event.target.closest('a[href]');
    if (!link || link.target || link.hasAttribute('download') || link.classList.contains('view-link')) return;
    const url = new URL(link.getAttribute('href'), current.url);
    const kind = route(url);
    if (!kind || kind === 'private' || kind === current.route && !['article', 'edition'].includes(kind)) return;
    if (parked.has(kind)) return;
    clearTimeout(warm.timer);
    warm.timer = setTimeout(async () => {
        try {
            const template = await templateFor(url);
            await prepare(template, {}, false);
        } catch { /* A real visit retries or opens the ordinary link. */ }
    }, 110);
}

async function start() {
    // Fetch the tiny shared mark before a grid can occupy every connection.
    const mark = new Image();
    mark.src = new URL('styles/assets/loading.svg', root).href;
    const url = new URL(location.href);
    const kind = route(url);
    const source = readPage(document, url);
    const id = history.state?.entry || entryId();
    history.replaceState({...history.state, entry:id}, '');
    const position = history.state?.position || {};
    if (kind !== 'private' && !source.page.hasAttribute('data-standalone')) {
        const template = document.createElement('template');
        template.innerHTML = source.page.outerHTML;
        templates.set(templateKey(url), {...source, page:template.content.firstElementChild});
    }
    // Make the header usable even before the entry view's data arrives.
    const initial = {id, route:kind, url, api:{}, page:source.page,
        sheets:[...document.querySelectorAll('[data-page-style]')]};
    current = initial;
    source.page.setAttribute('aria-busy', 'true');
    watchPictures(source.page);
    selectTab(main.has(kind) ? kind : 'portfolio');
    document.addEventListener('click', follow);
    window.addEventListener('popstate', () => visit(new URL(location.href), {pop:true}));
    if (!navigator.connection?.saveData && !/2g/.test(navigator.connection?.effectiveType || '')) {
        document.addEventListener('pointerover', warm);
        document.addEventListener('focusin', warm);
        document.addEventListener('pointerout', () => clearTimeout(warm.timer));
    }
    let ready;
    try {
        ready = await prepare(source, position, kind === 'private');
    } catch (error) {
        if (current === initial) {
            source.page.setAttribute('aria-busy', String(navigating));
            throw error;
        }
        return;
    }
    if (current !== initial) return;
    for (const sheet of ready.sheets) sheet.media = 'all';
    Object.assign(current, mount(source.page, ready, position));
    restore(position, current.controller.signal);
}

start().catch(error => {
    console.error(error);
    const status = document.getElementById('loading-more');
    if (status) {
        status.hidden = false;
        status.textContent = '作品加载失败，请刷新重试。';
    }
});

import {languageOrb, markLanguage, syncText} from './languageOrb.js';
import { screenWork, showcaseFields, results } from './catalog.js';
import { setupContacts } from './copyText.js';
import { showFields } from './exhibition.js';
import { publicData } from './publicData.js';
import { assetURL } from './pictures.js';

const english = () => localStorage.getItem('portfolioLanguage') === 'en';
let catalog, screening;
function screeningFor(items) {
    if (screening) return screening;
    // Keep this document's cast through SPA visits and Back. A reload draws
    // fresh public works, avoiding the last pick in each non-singleton pool.
    let previous;
    try { previous = JSON.parse(sessionStorage.getItem('lastScreening')); } catch {}
    screening = showcaseFields(items, Math.random, previous || {});
    try {
        const links = Object.fromEntries(screening.map(({view,cover}) => [view,cover.link]));
        sessionStorage.setItem('lastScreening', JSON.stringify(links));
    } catch { /* Storage can be disabled. The in-memory set still survives navigation. */ }
    return screening;
}
export async function prepare() {
    catalog = await Promise.all(['data/portfolio','data/portfolio-Eng'].map(publicData));
}

export function mount({page, signal}) {
    setupContacts();
    const stage = page.querySelector('#stage');
    const [items, translations] = catalog;
    const fields = screeningFor(items);
    const toggle = document.createElement('button');
    toggle.id = 'languageToggle';
    toggle.type = 'button';
    page.append(toggle);
    function localize(en) {
        document.documentElement.lang = en ? 'en' : 'zh-CN';
        stage.setAttribute('aria-label',en ? 'Exhibition' : '作品展览');
        markLanguage(toggle,en ? 'EN' : '中',en ? 'Switch to Chinese' : '切换到英文');
        syncText(stage,en);
    }
    showFields(stage, fields, translations, signal);
    localize(english());
    const orb = languageOrb(page,signal,() => orb.switchText(() => {
        const next = !english();
        localStorage.setItem('portfolioLanguage',next ? 'en' : 'zh');
        localize(next);
    }));
    return {
        batchFor(url) {
            const field = fields.find(({cover}) => assetURL(cover.link) === url.href);
            if (!field) return;
            const state = {view:field.view === 'ui' ? 'games' : field.view, order:'desc'};
            return {links: results(items.filter(screenWork), state).map(item => item.link)};
        },
        pause: () => true,
        resume() {
            localize(english());
            orb.restore();
        }
    };
}

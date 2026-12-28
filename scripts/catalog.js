// Stable identifiers shared by the two catalogs and every portfolio URL.
export const areas = ['games', 'interaction', 'photography', 'art', 'journal'];
export const gameTypes = ['level', 'ui'];
export const photoSubjects = ['people', 'city', 'nature', 'abstract'];
export const views = ['star', ...areas, 'archive'];
export const topics = [...gameTypes, 'interaction', 'photography', 'art', 'journal'];
const legacy = ['design', 'ideas'];

export const labels = {
    star: ['精选', 'Selected'], games: ['游戏设计', 'Game Design'],
    interaction: ['交互与研究', 'Interaction & Research'], photography: ['摄影', 'Photography'],
    art: ['艺术与设计', 'Art & Design'], journal: ['文章', 'Journal'], archive: ['作品年表', 'Archive'],
    level: ['关卡设计', 'Level Design'], ui: ['游戏 UI', 'Game UI'],
    private: ['私人', 'Private'], design: ['设计', 'Design'], ideas: ['想法', 'Ideas'],
    papers: ['研究论文', 'Papers'],
    essays: ['随笔与教程', 'Essays & Guides'],
    people: ['人物', 'People'], city: ['城市与建筑', 'City & Architecture'],
    nature: ['自然与风光', 'Nature & Landscapes'], abstract: ['抽象', 'Abstract'],
    curated: ['推荐优先', 'Curated order'], asc: ['从旧到新', 'Oldest first'], desc: ['从新到旧', 'Latest first']
};

export function typesFor(view) {
    if (view === 'journal') return ['essays', 'papers'];
    if (view === 'archive') return [...areas, 'private'];
    return [];
}

export const hasYears = view => view === 'archive' || view === 'journal';
export const activityDate = item => item.updated || item.date;
export const activityYear = item => activityDate(item).slice(0, 4);

export function readView(params) {
    const view = views.includes(params.get('filter')) ? params.get('filter') : 'star';
    const sort = params.get('sort');
    const type = params.get('type');
    const year = params.get('year');
    return {
        view,
        type: typesFor(view).includes(type) || (view === 'archive' && legacy.includes(type)) ? type : '',
        year: hasYears(view) && /^\d{4}(?:-(?:0[1-9]|1[0-2]))?$/.test(year) ? year : '',
        order: ['asc', 'desc'].includes(sort) ? sort : (view === 'star' ? 'curated' : 'desc')
    };
}

export function viewURL({ view, order, type, year }) {
    const params = new URLSearchParams();
    params.set('filter', view);
    if (type && typesFor(view).length) params.set('type', type);
    if (year) params.set('year', year);
    if (order === 'asc' || (order === 'desc' && view === 'star')) params.set('sort', order);
    return 'portfolio.html' + (params.size ? '?' + params : '');
}

const byActivity = (a, b) => activityDate(b).localeCompare(activityDate(a));
const weight = item => item.spotlight ? 0 : (item.rank ?? Number.MAX_SAFE_INTEGER);
const byChoice = (a, b) => weight(a) - weight(b) || byActivity(a, b);

export function inType(item, view, type) {
    if (!type) return true;
    if (type === 'private') return !!item.private;
    if (view === 'games') return item.gameType === type;
    if (view === 'journal') return type === (item.publication ? 'papers' : 'essays');
    if (view === 'archive' && legacy.includes(type)) return item.tags.some(t => labels[type].includes(t));
    return item.areas.includes(type);
}

export function topicView(topic) {
    return gameTypes.includes(topic) ? {view: 'games', type: topic} : {view: topic};
}

// A paper or post can also belong to Interaction. Keep it off the screen
// and out of the swipe sequence launched there, but retain it in Mass. Works.
export const screenWork = item => !item.private && !item.article && !item.areas.includes('journal');
const slots = ['games','interaction','photography','art','ui'];
const slotOf = item => item.gameType === 'ui' ? 'ui' : item.areas[0];
const belongs = (item, slot) => slot === 'ui' ? item.gameType === 'ui'
    : item.areas.includes(slot) && (slot !== 'games' || item.gameType !== 'ui');

export function showcaseFields(items, random, previous = {}) {
    const ordered = items.filter(screenWork).sort(byActivity);
    const spotlight = ordered.find(item => item.spotlight);
    const first = spotlight && slotOf(spotlight);
    const fields = [];
    const shown = new Set();
    for (const view of new Set([first, ...slots])) {
        if (!view) continue;
        const candidates = ordered.filter(item => !shown.has(item.link) && belongs(item,view));
        const pinned = item => item.showcase === (view === 'games' ? 'level' : view);
        const pool = candidates.filter(item => item.stageCrop &&
            (item.showcase ? pinned(item) : slotOf(item) === view));
        const choices = pool.length > 1 ? pool.filter(item => item.link !== previous[view]) : pool;
        const cover = random && choices.length ? choices[Math.floor(random()*choices.length)] : view === first ? spotlight :
            candidates.find(pinned) || candidates.filter(item => !item.showcase).sort(byChoice)[0];
        if (!cover) continue;
        fields.push({view, cover});
        shown.add(cover.link);
    }
    return fields;
}

export function results(items, {view, order, type}) {
    const filtered = items.filter(item => {
        if (view === 'star' && !item.selected) return false;
        if (areas.includes(view) && !item.areas.includes(view)) return false;
        return inType(item, view, type);
    });
    if (order === 'curated') return filtered.sort(byChoice);
    return filtered.sort((a, b) => byActivity(a, b) * (order === 'asc' ? -1 : 1));
}

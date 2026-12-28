import {languageOrb, markLanguage} from './languageOrb.js';
import { publicData } from './publicData.js';
import { icon } from './icons.js';

const languages = {'zh-Hans':'中', 'zh-Hant':'繁', en:'EN'};
const translations = {};
function preference(position) {
    const lang = position.lang || localStorage.getItem('aboutLanguage');
    if (Object.hasOwn(languages, lang)) return lang;
    return localStorage.getItem('portfolioLanguage') === 'en' ? 'en' : 'zh-Hans';
}
export async function prepare(position) {
    const lang = preference(position);
    translations[lang] = await publicData('translations/' + lang);
}

function format(key, value) {
    switch (key) {
    case 'publicationsList':
        return value.map(item => `<li>
            <strong>${item.title}</strong>
            <span>${item.author}</span><span>${item.conference}</span>
            <a href="${item.doi}" target="_blank" rel="noopener">[DOI]</a></li>`).join('');
    case 'projectExperienceList':
        return value.map(item => `<li>
            <span class="period">${item.period}</span>
            <div><strong>${item.title}</strong><span>${item.institution}</span>
            <p>${item.role}</p></div></li>`).join('');
    case 'awardsList':
        return value.map(item => `<li>${item}</li>`).join('');
    case 'skillsText':
        return ['designTools','multimediaTools','languageProficiency'].map(group =>
            `<h3>${value[group]}</h3><ul>${value[group + 'List'].map(item => `<li>${item}</li>`).join('')}</ul>`
        ).join('');
    default: return value;
    }
}

export function mount({page, signal, position}) {
    let current = preference(position);
    const chooser = page.querySelector('.language-switcher');
    const toggle = chooser.querySelector('#languageToggle');
    const options = chooser.querySelector('#language-options');
    const groups = [...page.querySelectorAll('details')];
    if (position.open) groups.forEach((group, i) => { group.open = position.open.includes(i); });

    function apply(lang) {
        document.documentElement.lang = lang;
        const content = translations[lang];
        for (const node of page.querySelectorAll('[data-key]')) {
            const key = node.dataset.key;
            node.innerHTML = format(key, content[key]);
        }
        for (const link of page.querySelectorAll('.about-links a')) link.append(icon('open'));
        for (const button of options.children) {
            const active = button.dataset.lang === lang;
            button.classList.toggle('active', active);
            button.setAttribute('aria-pressed', active);
        }
        markLanguage(toggle,languages[lang],lang === 'en'
            ? 'Switch to Chinese · Hold or press ↓ for all languages'
            : '切换到英文，长按或按方向键选择简体、繁体或英文');
    }
    function expand(open) {
        options.hidden = !open;
        toggle.setAttribute('aria-expanded', open);
    }
    apply(current);
    let chinese = current === 'zh-Hant' ? current : 'zh-Hans';
    const orb = languageOrb(page,signal,() => choose(current === 'en' ? chinese : 'en'), () => {
        expand(true);
        options.querySelector('.active').focus({preventScroll:true});
    });
    chooser.addEventListener('keydown', event => {
        if (event.key === 'Escape' && !options.hidden) {
            expand(false);
            toggle.focus({preventScroll:true});
        }
    });
    chooser.addEventListener('focusout', event => {
        if (event.relatedTarget && !chooser.contains(event.relatedTarget)) expand(false);
    });
    document.addEventListener('pointerdown', e => {
        if (!options.hidden && !chooser.contains(e.target)) expand(false);
    }, {signal});
    options.addEventListener('click', event => choose(event.target.dataset.lang));
    async function choose(lang) {
        if (!lang) return;
        expand(false);
        toggle.focus({preventScroll:true});
        if (lang === current) return;
        current = lang;
        try {
            await prepare({lang});
            if (signal.aborted || current !== lang) return;
            const before = translations[document.documentElement.lang];
            for (const node of page.querySelectorAll('[data-key]')) {
                const key = node.dataset.key;
                node.toggleAttribute('data-changing', (key === 'aboutMeText' || !node.children.length) &&
                    before?.[key] !== translations[lang][key]);
            }
            await orb.switchText(() => {
                if (lang !== 'en') chinese = lang;
                apply(lang);
                localStorage.setItem('aboutLanguage', lang);
            });
        } catch (error) {
            current = document.documentElement.lang;
            console.error(error);
        }
    }
    return {
        resume: orb.restore,
        snapshot: () => ({lang:document.documentElement.lang, open:groups.flatMap((group,i) => group.open ? [i] : [])}),
        pause() {
            expand(false);
            return current === document.documentElement.lang;
        }
    };
}

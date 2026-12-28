import {languageOrb, markLanguage} from './languageOrb.js';
import {mount as mountProject} from './project.js';

export function mount({signal, position}) {
    const toggle = document.getElementById('languageToggle');
    function language(en) {
        document.documentElement.lang = en ? 'en' : 'zh-CN';
        markLanguage(toggle, en ? 'EN' : '中', en ? 'Switch to Chinese' : '切换到英文');
    }
    language(localStorage.getItem('portfolioLanguage') === 'en');
    // This header survives project changes, and the texts are embedded in
    // the edition. No connection to the personal catalog is required.
    const orb = languageOrb(document.body,signal,() => orb.switchText(() => {
        const en = document.documentElement.lang !== 'en';
        localStorage.setItem('portfolioLanguage', en ? 'en' : 'zh');
        language(en);
        document.getElementById('page').dispatchEvent(new Event('work-language'));
    }));

    if (document.querySelector('.project-pages')) return mountProject({signal, position});
}

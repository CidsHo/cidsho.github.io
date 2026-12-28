import {icon} from './icons.js';
import {orbit} from './orbit.js';

// Keep the plain mail link as a fallback when scripts are unavailable.
export function setupContact(header, edition) {
    const fallback = header.querySelector('a[href^="mailto:"]');
    if (!fallback) return;
    const email = fallback.getAttribute('href').slice(7);
    const trigger = document.createElement('button');
    trigger.type = 'button';
    trigger.className = 'contact-trigger';
    trigger.textContent = 'Contact';
    trigger.setAttribute('aria-haspopup', 'dialog');
    if (!edition) {
        trigger.setAttribute('aria-label','Contact');
        trigger.title = 'Contact';
        trigger.replaceChildren(icon('mail'));
        const spin = orbit(trigger);
        trigger.addEventListener('pointerenter',e => { if (e.pointerType === 'mouse') spin(); });
        trigger.addEventListener('focus',() => { if (trigger.matches(':focus-visible')) spin(); });
        trigger.addEventListener('click',spin);
    }
    fallback.replaceWith(trigger);
    const dialog = document.createElement('dialog');
    dialog.id = 'contact-panel';
    dialog.setAttribute('aria-labelledby','contact-name');
    document.body.append(dialog);
    let feedback;
    // Keep the dialog modal until both it and its backdrop have faded out.
    // CSS transitions can reverse even when Escape interrupts the entrance.
    async function dismiss() {
        if (!dialog.open || dialog.classList.contains('closing')) return;
        dialog.classList.add('closing');
        if (!document.hidden && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
            const transitions = dialog.getAnimations?.().filter(a => a.transitionProperty) || [];
            await Promise.allSettled(transitions.map(a => a.finished));
        }
        dialog.close();
        dialog.classList.remove('closing');
    }
    dialog.addEventListener('cancel', event => {
        event.preventDefault();
        dismiss();
    });
    function open() {
        const en = document.documentElement.lang.startsWith('en');
        const close = document.createElement('button');
        close.className = 'contact-close';
        close.setAttribute('aria-label', en ? 'Close' : '关闭');
        close.append(icon('close'));
        close.onclick = dismiss;
        const name = document.createElement('h2');
        name.id = 'contact-name';
        name.append('Cids Ho');
        const status = document.createElement('div');
        status.setAttribute('role','status');
        dialog.replaceChildren(close, name);
        function channel(type, value) {
            const row = document.createElement('div');
            row.className = 'contact-channel';
            const link = document.createElement('a');
            link.href = type === 'mail' ? 'mailto:' + value : 'tel:' + value.replaceAll(' ','');
            link.append(icon(type), value);
            const copy = document.createElement('button');
            copy.setAttribute('aria-label', (en ? 'Copy ' : '复制 ') + value);
            copy.title = en ? 'Copy' : '复制';
            copy.append(icon('copy'));
            copy.onclick = async () => {
                try {
                    await navigator.clipboard.writeText(value);
                    if (!copy.isConnected) return;
                    // The checkmark confirms success visually. Keep the announcement for screen readers.
                    status.classList.add('visually-hidden');
                    status.textContent = en ? 'Copied' : '已复制';
                    copy.replaceChildren(icon('check'));
                    setTimeout(() => copy.replaceChildren(icon('copy')), 1600);
                } catch {
                    if (!copy.isConnected) return;
                    const range = document.createRange();
                    range.selectNodeContents(link);
                    const selection = getSelection();
                    selection.removeAllRanges();
                    selection.addRange(range);
                    status.classList.remove('visually-hidden');
                    status.textContent = en ? 'Selected. Copy manually.' : '已选中，请手动复制';
                }
                clearTimeout(feedback);
                feedback = setTimeout(() => { status.textContent = ''; }, 1800);
            };
            row.append(link, copy);
            dialog.append(row);
        }
        channel('mail', email);
        // A recruiting selection keeps the email-only contact scope it had before.
        if (!edition) {
            channel('phone', '+852 5223 4424');
            channel('phone', '+86 156 2767 7007');
            const profiles = document.createElement('div');
            profiles.className = 'contact-profiles';
            for (const [title, href] of [
                ['GitHub', 'https://github.com/CidsHo'],
                ['ORCID', 'https://orcid.org/0009-0001-3477-7817'],
                ['Google Scholar', 'https://scholar.google.com/citations?user=CidsHo']
            ]) {
                const link = document.createElement('a');
                link.href = href;
                link.target = '_blank';
                link.rel = 'noopener noreferrer';
                link.append(title, icon('open'));
                profiles.append(link);
            }
            dialog.append(profiles);
        }
        dialog.append(status);
        dialog.showModal();
    }
    trigger.addEventListener('click', open);
    dialog.addEventListener('click', e => {
        if (e.target !== dialog) return;
        const r = dialog.getBoundingClientRect();
        if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) dismiss();
    });
    dialog.addEventListener('close', () => clearTimeout(feedback));
    window.addEventListener('popstate', dismiss);
}

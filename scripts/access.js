// The public static build has no unlock controls. A same-origin server adds
// the control and verifies every request for catalogs, pages and media.
const options = {cache: 'no-store', credentials: 'same-origin'};
const channel = 'cids-access-changed';

async function sessionInfo() {
    const response = await fetch('/private/session', options);
    if (!response.ok) throw Error('Session unavailable');
    return response.json();
}

export async function remaining() {
    return (await sessionInfo()).remaining;
}

function notify(action) {
    try { localStorage.setItem(channel, action + '-' + Date.now()); } catch { /* optional tab sync */ }
}

export async function lock() {
    const response = await fetch('/private/lock', {...options, method:'POST'});
    if (!response.ok) throw Error('Unable to lock');
    notify('lock');
}

// Drop sensitive DOM before the browser freezes a history entry. Always
// revalidate the server session on return, including in restored tabs.
export function watchSession(isOpen, refresh, clear, signal) {
    window.addEventListener('storage', event => {
        if (event.key !== channel) return;
        if (event.newValue?.startsWith('lock-')) clear();
        else refresh();
    }, {signal});
    window.addEventListener('pagehide', () => {
        if (isOpen()) document.body.hidden = true;
    }, {signal});
    window.addEventListener('pageshow', event => {
        if (event.persisted) location.reload();
    }, {signal});
    document.addEventListener('visibilitychange', () => {
        if (!document.hidden) refresh();
    }, {signal});
}

export function accessControls(panel, text, changeCatalog, signal) {
    const toggle = panel.querySelector('#access-button');
    const dialog = panel.querySelector('dialog');
    const form = dialog.querySelector('form');
    const field = form.querySelector('input');
    const error = form.querySelector('[role="alert"]');
    const confirm = form.querySelector('[type="submit"]');
    let opened = null;
    let revision = 0;
    let expiry;

    function update() {
        const name = opened ? text('上锁', 'Lock') : text('解锁', 'Unlock');
        toggle.querySelector('span').textContent = name;
        toggle.title = opened ? text('隐藏私人内容', 'Hide private items') : text('解锁私人内容', 'Unlock private items');
        toggle.setAttribute('aria-haspopup', opened ? 'false' : 'dialog');
        toggle.querySelector('.shackle').setAttribute('d', 'M7 10V7a5 5 0 0 1 10 0' + (opened ? '' : 'v3'));
        panel.querySelector('h2').textContent = text('解锁私人内容', 'Unlock private items');
        form.querySelector('label').textContent = text('密码或邀请码', 'Password or invitation code');
        confirm.textContent = text('解锁', 'Unlock');
        form.querySelector('[type="button"]').textContent = text('取消', 'Cancel');
    }

    function clear() {
        revision++;
        clearTimeout(expiry);
        opened = null;
        update();
        changeCatalog(null);
    }

    async function refresh() {
        if (signal.aborted) return false;
        const id = ++revision;
        try {
            const {remaining:duration, scope, revision:identity} = await sessionInfo();
            if (id !== revision) return false;
            if (duration <= 0) {
                if (opened) clear();
                return false;
            }
            clearTimeout(expiry);
            expiry = setTimeout(clear, duration);
            if (opened !== identity) {
                if (opened) changeCatalog(null);
                const response = await fetch('/private/catalog', options);
                if (!response.ok) throw Error('Catalog unavailable');
                const [data, search] = await Promise.all([
                    response.json(),
                    scope === 'owner' ? import('/private/owner-search.js') : null
                ]);
                if (id !== revision) return false;
                opened = identity;
                update();
                changeCatalog({...data, scope, identity, search});
            }
            return true;
        } catch {
            if (id === revision) clear();
            return false;
        }
    }

    toggle.addEventListener('click', async () => {
        if (!opened) return dialog.showModal();
        toggle.disabled = true;
        try {
            await lock();
            clear();
        } catch {
            alert(text('上锁失败，请检查网络后重试。', 'Could not end the session. Check your connection and retry.'));
        } finally {
            toggle.disabled = false;
        }
    });
    dialog.addEventListener('close', () => {
        form.reset();
        error.textContent = '';
    });
    form.querySelector('[type="button"]').addEventListener('click', () => dialog.close());
    form.addEventListener('submit', async event => {
        event.preventDefault();
        if (confirm.disabled) return;
        confirm.disabled = true;
        error.textContent = '';
        try {
            const body = new URLSearchParams(new FormData(form));
            field.value = '';
            const response = await fetch(form.action, {...options, method:'POST', body});
            if (response.status === 401 || response.status === 429) {
                error.textContent = response.status === 429 ? text('请稍后再试。', 'Please try again later.') :
                    text('密码或邀请码无效。', 'Invalid password or invitation code.');
                field.focus();
                return;
            }
            if (!response.ok || !await refresh()) throw Error('Unlock failed');
            notify('unlock');
            dialog.close();
        } catch {
            error.textContent = text('暂时无法解锁，请重试。', 'Unable to unlock. Please retry.');
        } finally {
            confirm.disabled = false;
        }
    });

    panel.hidden = false;
    watchSession(() => opened, refresh, clear, signal);
    // Reflect revocation even if the friend leaves the tab visible.
    const poll = setInterval(() => { if (opened && !document.hidden) refresh(); }, 60000);
    signal.addEventListener('abort', () => {
        revision++;
        clearTimeout(expiry);
        clearInterval(poll);
        field.value = '';
        dialog.close();
    });
    update();
    refresh();
    return update;
}

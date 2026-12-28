// No invitation code is retained in browser storage or placed in links.
export function sharing(dialog, text) {
    const form = dialog.querySelector('form');
    const find = selector => dialog.querySelector(selector);
    const field = find('#friend');
    const choices = find('#choices');
    const issued = find('#issued');
    const code = find('#issued input');
    const copy = find('#issued button');
    const list = find('#grants');
    const error = find('[role=alert]');
    const issue = find('#issue');
    let version = 0;

    function reset() {
        version++;
        form.reset();
        error.textContent = code.value = '';
        issued.hidden = true;
        choices.replaceChildren();
        list.replaceChildren();
    }

    async function request(path = '', body) {
        const response = await fetch('/private/invitations' + path, {
            credentials:'same-origin', cache:'no-store', method: body ? 'POST' : 'GET',
            headers: {'Content-Type':'application/json'}, body:JSON.stringify(body)
        });
        if (!response.ok) throw Error('Invitation unavailable');
        return response.status === 204 ? null : response.json();
    }

    function failed() {
        error.textContent = text('操作失败，请检查登录状态后重试。', 'Check your session and retry.');
    }

    async function refresh() {
        const id = version;
        try {
            const grants = await request();
            if (id !== version) return;
            list.replaceChildren();
            if (!grants.length) list.textContent = text('暂无有效邀请', 'No active invitations');
            for (const grant of grants) {
                const row = document.createElement('li');
                const detail = document.createElement('details');
                const summary = document.createElement('summary');
                const date = new Date(grant.expires).toLocaleDateString(document.documentElement.lang);
                summary.textContent = grant.label + ' · ' + grant.links.length + text(' 件作品 · ', ' items · expires ') + date + text(' 到期','');
                detail.append(summary);
                for (const path of grant.links) {
                    const entry = document.createElement('p');
                    const item = [...choices.querySelectorAll('input')].find(i => i.value === path);
                    entry.textContent = item?.parentElement.textContent || text('已移除', 'Removed');
                    detail.append(entry);
                }
                const revoke = document.createElement('button');
                revoke.type = 'button';
                revoke.textContent = text('撤销', 'Revoke');
                revoke.onclick = async () => {
                    if (!confirm(text('撤销邀请后，对方将无法继续查看这些作品。确定撤销吗？','Revoke this invitation and access?'))) return;
                    revoke.disabled = true;
                    try {
                        await request('/' + grant.id + '/revoke', {});
                        if (id !== version) return;
                        code.value = '';
                        issued.hidden = true;
                        await refresh();
                    } catch { failed(); }
                    finally { revoke.disabled = false; }
                };
                row.append(detail, revoke);
                list.append(row);
            }
        } catch { if (id === version) failed(); }
    }

    function open(items) {
        reset();
        find('h2').textContent = text('邀请朋友', 'Invite a friend');
        find('#close-shares').setAttribute('aria-label', text('关闭','Close'));
        find('#share-help').textContent = text('朋友凭邀请码可在 7 天内查看你勾选的作品和附件。邀请码只显示一次，请复制后私下发给朋友。',
            'Anyone with the code can open selected works and their attachments for 7 days. Copy it now and share it privately.');
        find('#friend-label').textContent = text('邀请备注（仅自己可见）','Invitation label (only you can see it)');
        find('legend').textContent = text('选择分享内容', 'Choose what to share');
        issue.textContent = text('生成邀请码 ↗', 'Create invitation ↗');
        find('h3').textContent = text('已发出的邀请', 'Invitations');
        for (const item of items) {
            const label = document.createElement('label');
            const input = document.createElement('input');
            input.type = 'checkbox';
            input.name = 'entry';
            input.value = item.link.slice('private'.length);
            label.append(input, item.title);
            choices.append(label);
        }
        dialog.showModal();
        refresh();
    }
    form.addEventListener('submit', async event => {
        event.preventDefault();
        error.textContent = '';
        const links = new FormData(form).getAll('entry');
        if (!links.length || !field.value.trim()) {
            error.textContent = text('请填写备注，并至少选择一件作品。', 'Add a label and select at least one work.');
            return;
        }
        const id = version;
        issue.disabled = true;
        try {
            const result = await request('', {label:field.value, links});
            if (id !== version) return;
            form.reset();
            code.value = result.code;
            issued.hidden = false;
            copy.textContent = text('复制', 'Copy');
            code.select();
            await refresh();
        } catch { if (id === version) failed(); }
        finally { issue.disabled = false; }
    });
    copy.onclick = async () => {
        code.select();
        try {
            await navigator.clipboard.writeText(code.value);
            copy.textContent = text('已复制', 'Copied');
        } catch { copy.textContent = text('请手动复制', 'Copy manually'); }
    };
    find('#close-shares').onclick = () => dialog.close();
    dialog.addEventListener('close', reset);
    return {open, close() { dialog.close(); reset(); }};
}

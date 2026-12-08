'use strict';

(() => {
    const get = id => document.getElementById(id);
    const manager = get('registrationManager');
    const settings = get('registrationSettings');
    const manual = get('registrationManual');
    const status = get('registrationAdminStatus');
    let access;
    let watcher;
    let pending = false;

    function stopWatching() {
        if (access && watcher) access.root.child('registration').off('value',watcher);
        access = watcher = null;
    }

    function render(registration) {
        const target = get('registrationAdminList');
        target.replaceChildren();
        const summary = ArenaRegistration.summary(registration);
        for (const [state,title] of [['official','正式名單'],['waitlist','候補名單']]) {
            const heading = document.createElement('h3');
            const entries = ArenaRegistration.entriesOf(registration).filter(entry => entry.status === state);
            heading.textContent = title + ' · ' + entries.length + ' 人';
            heading.className = 'font-bold mt-2';
            target.append(heading);
            entries.forEach((entry,index) => {
                const row = document.createElement('div');
                row.className = 'flex flex-wrap items-center gap-2 rounded-lg bg-bey-dark p-2';
                const name = document.createElement('span');
                name.className = 'grow break-all';
                name.textContent = state === 'waitlist' ? '候補 ' + (index+1) + ' · ' + entry.name : (index+1) + ' · ' + entry.name;
                row.append(name);
                for (const [action,label] of [['promote','確認遞補'],['cancel','取消報名']]) {
                    if (action === 'promote' && state !== 'waitlist') continue;
                    const button = document.createElement('button');
                    button.type = 'button';
                    button.className = 'rounded-lg border border-bey-border px-2 py-1 text-xs';
                    button.textContent = label;
                    button.disabled = action === 'promote' && !summary.remaining;
                    button.onclick = () => {
                        if (confirm(label + '「' + entry.name + '」？')) run(root => ArenaRegistration.changeEntry(root,entry.id,action));
                    };
                    row.append(button);
                }
                target.append(row);
            });
        }
    }

    async function run(change) {
        const cloud = access;
        if (pending || !cloud || arenaCloud !== cloud || !cloud.hostAuthorized) return false;
        pending = true;
        status.textContent = '處理中…';
        try {
            let issue;
            const result = await cancelCloudHostMatch(cloud, snapshot => {
                const root = snapshot || {};
                issue = change(root);
                return issue ? undefined : root;
            });
            status.textContent = result.committed ? '已儲存。' : issue || '資料已變動，請再試一次。';
            return result.committed;
        } catch {
            status.textContent = '操作失敗，請確認雲端連線。';
            return false;
        } finally { pending = false; }
    }

    get('openRegistrationManager').onclick = async () => {
        const cloud = arenaCloud;
        if (!cloud?.hostAuthorized) { showToast('請先登入主控並啟用雲端連線。'); return; }
        try {
            const data = (await cloud.root.child('registration').once('value')).val();
            if (arenaCloud !== cloud || !cloud.hostAuthorized || manager.open) return;
            access = cloud;
            const config = ArenaRegistration.configOf(data);
            get('registrationOpen').checked = config.open;
            get('registrationCapacity').value = config.capacity;
            get('registrationWaitCapacity').value = config.waitCapacity;
            get('registrationPoster').value = '';
            get('registrationRemovePoster').checked = false;
            get('registrationRemovePoster').disabled = !config.poster;
            status.textContent = config.poster ? '目前已設定海報。' : '';
            render(data);
            manager.showModal();
            watcher = cloud.root.child('registration').on('value',snapshot => render(snapshot.val()));
        } catch { showToast('無法讀取報名設定。'); }
    };
    manager.addEventListener('close', stopWatching);
    get('copyRegistrationLink').onclick = async () => {
        try {
            await navigator.clipboard.writeText(new URL('/register.html',location.href).href);
            status.textContent = '已複製公開報名連結。';
        } catch { status.textContent = '請開啟公開報名頁後複製網址。'; }
    };

    async function posterData(file) {
        if (file.size > 12 * 1024 * 1024 || !['image/jpeg','image/png','image/webp'].includes(file.type))
            throw new Error('請選擇 12 MB 以內的 JPG、PNG 或 WebP 檔案。');
        const bitmap = await createImageBitmap(file);
        try {
            const canvas = document.createElement('canvas');
            const scale = Math.min(1,1100 / Math.max(bitmap.width,bitmap.height));
            canvas.width = Math.max(1,Math.round(bitmap.width*scale));
            canvas.height = Math.max(1,Math.round(bitmap.height*scale));
            const ctx = canvas.getContext('2d');
            ctx.fillStyle = '#161416';
            ctx.fillRect(0,0,canvas.width,canvas.height);
            ctx.drawImage(bitmap,0,0,canvas.width,canvas.height);
            const data = canvas.toDataURL('image/jpeg',.73);
            if (data.length > 430000) throw new Error('海報壓縮後仍太大，請縮小圖片再試。');
            return data;
        } finally { bitmap.close(); }
    }
    settings.onsubmit = async event => {
        event.preventDefault();
        const button = event.submitter;
        if (button.disabled) return;
        button.disabled = true;
        try {
            const open = get('registrationOpen').checked;
            const capacity = Number(get('registrationCapacity').value);
            const waitCapacity = Number(get('registrationWaitCapacity').value);
            if (!Number.isInteger(capacity) || capacity < 1 || capacity > 200 ||
                !Number.isInteger(waitCapacity) || waitCapacity < 0 || waitCapacity > 100) return;
            const file = get('registrationPoster').files[0];
            const poster = file ? await posterData(file) : get('registrationRemovePoster').checked ? '' : undefined;
            const ok = await run(root => {
                const registration = root.registration ||= {};
                const old = ArenaRegistration.summary(registration);
                if (capacity < old.official.length || waitCapacity < old.waiting.length) return '上限不得低於目前名單人數。';
                registration.config = {open,capacity,waitCapacity,poster:poster ?? old.poster};
                return null;
            });
            if (ok && poster !== undefined) {
                get('registrationPoster').value = '';
                get('registrationRemovePoster').checked = false;
                get('registrationRemovePoster').disabled = !poster;
            }
        } catch (error) { status.textContent = error.message; }
        finally { button.disabled = false; }
    };
    manual.onsubmit = async event => {
        event.preventDefault();
        const input = get('registrationManualName');
        const request = {names:[input.value],requestId:crypto.randomUUID()};
        if (await run(root => ArenaRegistration.register(root,request,true).error)) input.value = '';
    };
})();

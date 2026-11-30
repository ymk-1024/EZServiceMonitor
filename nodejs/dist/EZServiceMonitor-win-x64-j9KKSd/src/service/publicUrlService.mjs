const fail = message => { throw Object.assign(new Error(message), { status: 400 }); };

export function createPublicUrlService(db, { environmentUrl = '', defaultUrl }) {
    const saved = () => db.prepare('SELECT public_base_url FROM server_public_settings WHERE id = 1').get()?.public_base_url || '';
    function effectiveUrl() { return saved() || environmentUrl || defaultUrl(); }
    function get() {
        const publicBaseUrl = saved();
        return { publicBaseUrl, effectiveBaseUrl: effectiveUrl(), source: publicBaseUrl ? 'settings' : environmentUrl ? 'environment' : 'default' };
    }
    return {
        get, effectiveUrl,
        save(input) {
            if (!input || typeof input !== 'object' || Array.isArray(input) || Object.keys(input).some(key => key !== 'publicBaseUrl')
                || typeof input.publicBaseUrl !== 'string' || input.publicBaseUrl.length > 2048) fail('公開ベース URL を入力してください（最大2048文字）。');
            const value = input.publicBaseUrl.trim();
            if (!value) {
                db.prepare('DELETE FROM server_public_settings WHERE id = 1').run();
            } else {
                let url;
                try { url = new URL(value); } catch { fail('http:// または https:// で始まる公開 URL を入力してください。'); }
                if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.pathname !== '/' || url.search || url.hash
                    || !/^https?:\/\//i.test(value) || value.includes('\\')) {
                    fail('公開 URL は http(s)://ホスト名[:ポート] の形式で入力してください。パス・認証情報・クエリは指定できません。');
                }
                db.prepare('INSERT INTO server_public_settings (id, public_base_url) VALUES (1, ?) ON CONFLICT(id) DO UPDATE SET public_base_url=excluded.public_base_url').run(url.origin);
            }
            return get();
        },
    };
}

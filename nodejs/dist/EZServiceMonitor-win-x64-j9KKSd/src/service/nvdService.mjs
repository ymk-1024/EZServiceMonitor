import { setTimeout as delay } from 'node:timers/promises';

const fail = (message, status = 400) => { throw Object.assign(new Error(message), { status }); };
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function product(record) {
    const cpe = record?.cpe;
    // Use dictionary entries only, and require a concrete OS vendor/product/version.
    const parts = cpe?.cpeName?.split(/(?<!\\):/);
    if (!parts || parts.length !== 13 || parts[2] !== 'o' || parts.slice(3, 6).some(p => !p || p === '*') || cpe.deprecated || !uuid.test(cpe.cpeNameId)) return null;
    return { cpeNameId: cpe.cpeNameId, cpeName: cpe.cpeName,
        title: cpe.titles?.find(t => t.lang === 'en')?.title || cpe.cpeName,
        version: parts[5], name: `${parts[3]} ${parts[4]}` };
}

export function createNvdService({ fetchImpl = fetch, apiKey = process.env.NVD_API_KEY, delayMs = apiKey ? 650 : 6100 } = {}) {
    let queue = Promise.resolve(), lastRequest = 0;
    function request(endpoint, params) {
        const task = queue.then(async () => {
            await delay(Math.max(0, lastRequest + delayMs - Date.now()));
            lastRequest = Date.now();
            const url = new URL(`https://services.nvd.nist.gov/rest/json/${endpoint}/2.0`);
            url.search = new URLSearchParams(params).toString();
            const response = await fetchImpl(url.toString(), { headers: apiKey ? { apiKey } : {}, signal: AbortSignal.timeout(30000) });
            if (!response.ok) fail(`NVD API: ${response.status}。時間をおいて再試行してください。`, 502);
            return response.json();
        });
        queue = task.catch(() => {});
        return task;
    }
    return {
        async search({ name, version, startIndex = '0' } = {}) {
            if (typeof name !== 'string' || name.trim().length < 2 || name.length > 100 || typeof version !== 'string' || !version.trim() || version.length > 50) fail('OS名（2〜100文字）とバージョン（1〜50文字）を入力してください。');
            if (!/^\d{1,7}$/.test(String(startIndex))) fail('検索ページが不正です。');
            const data = await request('cpes', { cpeMatchString: 'cpe:2.3:o', keywordSearch: `${name.trim()} ${version.trim()}`, resultsPerPage: '100', startIndex: String(startIndex) });
            if (!Array.isArray(data.products) || !Number.isInteger(data.totalResults)) fail('NVDの製品検索応答が不正です。', 502);
            const next = Number(startIndex) + data.products.length;
            return { products: data.products.map(product).filter(Boolean), total: data.totalResults,
                nextStartIndex: next < data.totalResults && data.products.length ? next : null };
        },
        async resolve(cpeNameId) {
            if (typeof cpeNameId !== 'string' || !uuid.test(cpeNameId)) fail('検索結果からOS製品を選択してください。');
            const data = await request('cpes', { cpeNameId });
            const found = data.products?.map(product).find(p => p && p.cpeNameId.toLowerCase() === cpeNameId.toLowerCase());
            if (!found) fail('選択したOSは未登録・廃止済み、またはバージョン未確定です。製品を検索し直してください。');
            return found;
        },
        async scan(os) {
            const findings = [];
            let startIndex = 0, total;
            do {
                const data = await request('cves', { cpeName: os.cpeName, isVulnerable: '', noRejected: '', resultsPerPage: '2000', startIndex: String(startIndex) });
                if (!Array.isArray(data.vulnerabilities) || !Number.isInteger(data.totalResults) || (data.totalResults > startIndex && !data.vulnerabilities.length)) fail('NVDの脆弱性応答が不正です。', 502);
                total = data.totalResults;
                for (const { cve } of data.vulnerabilities) {
                    if (!cve?.id || cve.vulnStatus === 'Rejected') continue;
                    const metrics = cve.metrics || {};
                    const metric = (metrics.cvssMetricV40 || metrics.cvssMetricV31 || metrics.cvssMetricV30 || metrics.cvssMetricV2 || [])[0];
                    findings.push({ ecosystem: 'NVD', name: os.title, version: os.version, id: cve.id,
                        summary: cve.descriptions?.find(d => d.lang === 'en')?.value || cve.id,
                        severity: metric?.cvssData?.baseSeverity || metric?.baseSeverity || 'UNKNOWN',
                        fixed: [], aliases: [], source: 'NVD', candidate: true,
                        url: `https://nvd.nist.gov/vuln/detail/${encodeURIComponent(cve.id)}` });
                }
                startIndex += data.vulnerabilities.length;
            } while (startIndex < total);
            return [...new Map(findings.map(f => [f.id, f])).values()];
        },
    };
}

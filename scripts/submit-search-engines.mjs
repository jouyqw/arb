import { createSign } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';

// 새 사이트는 siteUrl/sitemapUrl을 추가합니다. IndexNow 키는 도메인 루트에
// 같은 이름의 txt 파일이 실제 공개된 경우에만 적습니다.
const sites = [
  ...['interior', 'cleaning', 'demolition', 'funeral', 'insurance', 'shortform'].map(host => [
    `아비컴퍼니 ${host}`, `https://${host}.aubcompany.com/`, `https://${host}.aubcompany.com/sitemap.xml`, '91a7460f8c9b4e8db4f2a13d67a0c5e2'
  ]),
  ['AUB컴퍼니', 'https://aubcompany.com/', 'https://aubcompany.com/sitemap.xml', '91a7460f8c9b4e8db4f2a13d67a0c5e2'],
  // AUB 법률·생활은 구글만 한다. IndexNow 키를 일부러 비워 둔 것이니 채우지 말 것.
  // 주소가 /b/<블로그ID>/<글번호>/ 라서 네이버가 블로그 복제 사이트로 읽기 쉽다.
  // 본문은 원문과 거의 겹치지 않지만(20자 단위 대조 4.6%), 잘못 걸리면 사이트가 아니라
  // 블로그 본체가 저품질로 묶인다. 블로그가 더 큰 자산이라 그 위험을 지지 않는다.
  // 네이버까지 노리려면 주소 구조를 먼저 바꿔야 한다.
  ['AUB 법률', 'https://law.aubcompany.com/', 'https://law.aubcompany.com/sitemap.xml'],
  ['AUB 생활', 'https://life.aubcompany.com/', 'https://life.aubcompany.com/sitemap.xml'],
  // 수산도가(선물 쇼핑몰). 키 파일은 giftmall 저장소의 public/ 에 있다.
  // 칼럼은 /sitemap.xml 에 안 들어간다 — 그 주소는 giftmall 워커가 아닌 다른 경로가
  // 답하고 있어서 새 칼럼이 반영되지 않는다. 그래서 칼럼 사이트맵을 따로 읽는다.
  ['수산도가', 'https://gift.aubcompany.com/', 'https://gift.aubcompany.com/sitemap.xml', '91a7460f8c9b4e8db4f2a13d67a0c5e2'],
  ['수산도가 칼럼', 'https://gift.aubcompany.com/', 'https://gift.aubcompany.com/sitemap-columns.xml', '91a7460f8c9b4e8db4f2a13d67a0c5e2'],
  ['새로고침 인테리어', 'https://interior-f5.com/', 'https://interior-f5.com/sitemap.xml', '91a7460f8c9b4e8db4f2a13d67a0c5e2'],
  ['키자드 칼럼', 'https://jung30h.keyzard.org/', 'https://jung30h.keyzard.org/sitemap.xml', undefined, undefined, true],
  ['예율 칼럼', 'https://column.lawfirmyeyul.com/', 'https://column.lawfirmyeyul.com/sitemap.xml', 'd5534fd395b25c998ea43d165535551a'],
  ['태앤규 칼럼', 'https://column.taeandkyu.com/', 'https://column.taeandkyu.com/sitemap.xml', '91a7460f8c9b4e8db4f2a13d67a0c5e2'],
  ['태앤규', 'https://taeandkyu.com/', 'https://taeandkyu.com/sitemap.xml', '1c271ef7c79c4a3abc5b43a40dc1e3b8', undefined, true],
  ['태앤규 전주', 'https://taeandkyujeonju.com/', 'https://taeandkyujeonju.com/sitemap.xml', '91a7460f8c9b4e8db4f2a13d67a0c5e2'],
  ['울산 변호사', 'https://ulsanlawyer.kr/', 'https://ulsanlawyer.kr/sitemap.xml', '91a7460f8c9b4e8db4f2a13d67a0c5e2'],
  ['위드윤', 'https://with-yoon-law.com/', 'https://with-yoon-law.com/sitemap.xml', 'eee764b31941bb288655b49d490b1005'],
  ['바나나퀵', 'https://xn--910ba239f8iu.com/', 'https://xn--910ba239f8iu.com/sitemap.xml', '0b324317ebbf4fd2a3811d3c9a3c08d8'],
  ['새출발양형자료분석센터', 'https://xn--9r2bp4d54aq9fim5fl21a29d8xr6viw3n.com/', 'https://xn--9r2bp4d54aq9fim5fl21a29d8xr6viw3n.com/sitemap.xml', '441594a838ae4c429d316502ae090d39', undefined, false, [
    '/',
    '/sentencing-materials/',
    '/education/',
    '/reflection-letter-guide/',
    '/reflection-writing-service/',
    '/petition-writing-guide/',
    '/petition-writing-service/',
    '/strict-punishment-petition/',
    '/drunk-driving-reflection-letter/',
    '/drunk-driving-petition/',
    '/sex-crime-reflection-letter/',
    '/drug-reflection-letter/',
    '/education/drunk-driving/',
    '/education/sex-crime/',
    '/education/drug/',
    '/education/violence/',
    '/education/property/',
    '/education/gambling/',
    '/education/digital/',
    '/education/law-compliance/',
  ]],
  // 2026-11-12 skipScan 을 켰다. 이 호스트가 깃허브 러너 IP 의 요청을 403 으로 막는다.
  // 로컬에서는 200 이고 브라우저로도 열리는데 CI 에서만 막힌다 — 태앤규·키자드와 같은 경우다.
  // 사이트맵을 못 읽으니 IndexNow 로 보낼 URL 목록도 못 만든다.
  // 구글은 자기 IP 로 직접 가져가므로 사이트맵 제출(204)은 그대로 된다.
  ['대필마스터', 'https://xn--vk1bq2ko7hvupcze.com/', 'https://xn--vk1bq2ko7hvupcze.com/sitemap.xml', '418d6647da04482596f98cc63ba7da1c', undefined, true],
  ['예율 법률칼럼', 'https://columns.yeyul-law.com/', 'https://columns.yeyul-law.com/sitemap.xml', '628977ad229e859371ca6577bf876d14'],
  ['법무법인 예율', 'https://yeyul-law.com/', 'https://yeyul-law.com/sitemap.xml'],
].map(([name, siteUrl, sitemapUrl, indexNowKey, googleProperty, skipScan, priorityPaths = []]) => ({
  name, siteUrl, sitemapUrl, indexNowKey, googleProperty, skipScan, priorityPaths,
}));

const recentDays = Number(process.env.RECENT_DAYS || 7);
const forceAll = process.env.FORCE_ALL === '1';
const dryRun = process.env.DRY_RUN === '1';
const report = { runAt: new Date().toISOString(), dryRun, googleAccount: null, sites: [] };

const base64url = (value) => Buffer.from(value).toString('base64')
  .replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_');

function xmlText(value = '') {
  return value.replace(/^<!\[CDATA\[|\]\]>$/g, '')
    .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").trim();
}

async function getText(url) {
  const response = await fetch(url, {
    redirect: 'follow',
    headers: { 'cache-control': 'no-cache', 'user-agent': 'Mozilla/5.0 (compatible; AUBSearchMonitor/2.0; +https://aubcompany.com/)' },
    signal: AbortSignal.timeout(30000),
  });
  if (!response.ok) throw new Error(`HTTP ${response.status} ${response.statusText}`);
  return response.text();
}

const blocks = (xml, tag) => [...xml.matchAll(new RegExp(`<${tag}\\b[^>]*>([\\s\\S]*?)<\\/${tag}>`, 'gi'))].map((m) => m[1]);
function value(block, tag) {
  const match = block.match(new RegExp(`<${tag}\\b[^>]*>([\\s\\S]*?)<\\/${tag}>`, 'i'));
  return match ? xmlText(match[1]) : '';
}

async function readSitemap(sitemapUrl, seen = new Set()) {
  if (seen.has(sitemapUrl)) return [];
  if (seen.size > 100) throw new Error('하위 사이트맵이 100개를 넘었습니다.');
  seen.add(sitemapUrl);
  // 일부 CDN은 GitHub Actions 요청에 오래된 응답을 주므로 점검용 쿼리로 우회합니다.
  const fetchUrl = new URL(sitemapUrl);
  fetchUrl.searchParams.set('_index_check', Date.now().toString());
  const xml = await getText(fetchUrl.href);
  const children = blocks(xml, 'sitemap').map((block) => value(block, 'loc')).filter(Boolean);
  if (children.length) return (await Promise.all(children.map((url) => readSitemap(url, seen)))).flat();
  const entries = blocks(xml, 'url').map((block) => ({ loc: value(block, 'loc'), lastmod: value(block, 'lastmod') }))
    .filter((entry) => /^https?:\/\//.test(entry.loc));
  if (!entries.length) throw new Error('사이트맵에서 페이지 주소를 찾지 못했습니다.');
  return entries;
}

function selectRecent(entries) {
  if (forceAll) return entries;
  const cutoff = Date.now() - recentDays * 86400000;
  return entries.filter(({ lastmod }) => {
    const time = Date.parse(lastmod);
    return lastmod && Number.isFinite(time) && time >= cutoff && time <= Date.now() + 86400000;
  });
}

async function keyIsLive(site) {
  if (!site.indexNowKey) return false;
  try {
    return (await getText(new URL(`${site.indexNowKey}.txt`, site.siteUrl).href)).trim() === site.indexNowKey;
  } catch { return false; }
}

async function submitIndexNow(site, urls) {
  if (!urls.length) return [{ name: 'IndexNow', status: 'no-recent-url', ok: true }];
  if (dryRun) return [{ name: '네이버', status: 'dry-run', ok: true }, { name: 'IndexNow', status: 'dry-run', ok: true }];
  const payloadData = {
    host: new URL(site.siteUrl).host,
    key: site.indexNowKey,
    keyLocation: new URL(`${site.indexNowKey}.txt`, site.siteUrl).href,
    urlList: urls.slice(0, 10000),
  };
  const postIndexNow = async (endpoint, data) => fetch(endpoint, {
    method: 'POST', headers: { 'content-type': 'application/json; charset=utf-8' }, body: JSON.stringify(data),
    signal: AbortSignal.timeout(30000),
  });
  return Promise.all([
    ['네이버', 'https://searchadvisor.naver.com/indexnow'],
    ['IndexNow', 'https://api.indexnow.org/indexnow'],
  ].map(async ([name, endpoint]) => {
    try {
      let response = await postIndexNow(endpoint, payloadData);
      let retriedWithoutKeyLocation = false;
      // 루트 키 파일을 쓰는 사이트는 keyLocation을 생략한 기본 검증도 한 번 시도한다.
      if (name === '네이버' && response.status === 403) {
        const { keyLocation, ...fallbackPayload } = payloadData;
        response = await postIndexNow(endpoint, fallbackPayload);
        retriedWithoutKeyLocation = true;
      }
      return {
        name,
        status: response.status,
        ok: response.ok || response.status === 202,
        ...(retriedWithoutKeyLocation ? { retriedWithoutKeyLocation } : {}),
      };
    } catch (error) { return { name, status: 'error', ok: false, error: error.message }; }
  }));
}

async function googleContext() {
  const raw = process.env.GSC_SERVICE_ACCOUNT_JSON;
  if (!raw) return null;
  const credentials = JSON.parse(raw);
  report.googleAccount = credentials.client_email;
  const now = Math.floor(Date.now() / 1000);
  const tokenUrl = credentials.token_uri || 'https://oauth2.googleapis.com/token';
  const claim = { iss: credentials.client_email, scope: 'https://www.googleapis.com/auth/webmasters', aud: tokenUrl, iat: now, exp: now + 3600 };
  const unsigned = `${base64url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }))}.${base64url(JSON.stringify(claim))}`;
  const jwt = `${unsigned}.${base64url(createSign('RSA-SHA256').update(unsigned).sign(credentials.private_key))}`;
  const tokenResponse = await fetch(tokenUrl, {
    method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: jwt }),
  });
  const tokenData = await tokenResponse.json();
  if (!tokenResponse.ok) throw new Error(`Google 인증 실패: ${JSON.stringify(tokenData)}`);
  const listResponse = await fetch('https://www.googleapis.com/webmasters/v3/sites', { headers: { authorization: `Bearer ${tokenData.access_token}` } });
  const listData = await listResponse.json();
  if (!listResponse.ok) throw new Error(`Google 속성 목록 실패: ${JSON.stringify(listData)}`);
  return { token: tokenData.access_token, properties: (listData.siteEntry || []).map((item) => item.siteUrl) };
}

function propertyFor(site, properties) {
  if (site.googleProperty && properties.includes(site.googleProperty)) return site.googleProperty;
  if (properties.includes(site.siteUrl)) return site.siteUrl;
  const host = new URL(site.siteUrl).hostname.replace(/^www\./, '');
  return properties.find((property) => property === `sc-domain:${host}`) || null;
}

async function submitGoogle(site, google) {
  if (dryRun && !google) return { status: 'dry-run', ok: true };
  if (!google) return { status: 'secret-missing', ok: false };
  const property = propertyFor(site, google.properties);
  if (!property) return { status: 'permission-missing', ok: false };
  if (dryRun) return { status: 'dry-run', ok: true, property };
  const endpoint = `https://www.googleapis.com/webmasters/v3/sites/${encodeURIComponent(property)}/sitemaps/${encodeURIComponent(site.sitemapUrl)}`;
  const response = await fetch(endpoint, { method: 'PUT', headers: { authorization: `Bearer ${google.token}` } });
  return { status: response.status, ok: response.ok || response.status === 204, property };
}

let google = null;
try { google = await googleContext(); } catch (error) { console.error(error.message); }

const industryHosts = new Set(['interior','cleaning','demolition','funeral','insurance','shortform'].map(h=>`${h}.aubcompany.com`));
for (const site of sites.filter(s=>process.env.INDUSTRY_ONLY !== '1' || industryHosts.has(new URL(s.siteUrl).hostname))) {
  const item = { name: site.name, siteUrl: site.siteUrl, sitemapUrl: site.sitemapUrl };
  if (site.skipScan) {
    item.sitemapStatus = 'external-scan-skipped';
    item.recentCount = 0;
    item.indexNow = [{ name: 'IndexNow', status: 'site-specific-automation', ok: true }];
    item.google = await submitGoogle(site, google).catch((error) => ({ status: 'error', ok: false, error: error.message }));
    console.log(`${site.name}: 외부 차단으로 사이트맵 점검 생략 / Google ${item.google.status}`);
    report.sites.push(item);
    continue;
  }
  try {
    const entries = [...new Map((await readSitemap(site.sitemapUrl)).map((entry) => [entry.loc, entry])).values()];
    const sameHost = (entry) => new URL(entry.loc).hostname === new URL(site.siteUrl).hostname;
    const recent = selectRecent(entries).filter(sameHost);
    const priorityUrls = new Set(site.priorityPaths.map((path) => new URL(path, site.siteUrl).href));
    const priority = entries.filter((entry) => sameHost(entry) && priorityUrls.has(entry.loc));
    const submissionEntries = [...new Map([...recent, ...priority].map((entry) => [entry.loc, entry])).values()];
    item.urlCount = entries.length;
    item.recentCount = recent.length;
    item.priorityCount = priority.length;
    item.sitemapStatus = 'ok';
    item.indexNowKeyVerified = await keyIsLive(site);
    item.indexNow = item.indexNowKeyVerified
      ? await submitIndexNow(site, submissionEntries.map((entry) => entry.loc))
      : [{ name: 'IndexNow', status: site.indexNowKey ? 'key-not-live' : 'key-not-configured', ok: false }];
    item.google = await submitGoogle(site, google);
    console.log(`${site.name}: URL ${entries.length} / 최근 ${recent.length} / Google ${item.google.status} / IndexNow ${item.indexNow.map((r) => r.status).join(',')}`);
  } catch (error) {
    item.sitemapStatus = 'error';
    item.error = error.message;
    item.google = await submitGoogle(site, google).catch((googleError) => ({ status: 'error', ok: false, error: googleError.message }));
    console.error(`${site.name}: ${error.message}`);
  }
  report.sites.push(item);
}

await mkdir('reports', { recursive: true });
await writeFile('reports/search-index-latest.json', JSON.stringify(report, null, 2) + '\n');
const summary = [
  '# 검색 색인 자동화 결과', '', `- 실행: ${report.runAt}`,
  `- Google 자동화 계정: ${report.googleAccount || '설정 안 됨'}`,
  `- 전체 사이트: ${report.sites.length}개`, '',
  '| 사이트 | 사이트맵 URL | 최근 제출 | Google | 네이버·IndexNow |',
  '|---|---:|---:|---|---|',
  ...report.sites.map((item) => `| ${item.name} | ${item.urlCount ?? '-'} | ${item.recentCount ?? '-'} | ${item.google?.status ?? '-'} | ${item.indexNow?.map((r) => r.status).join('/') ?? '-'} |`),
  '', '> 제출은 검색로봇에게 알리는 절차이며 색인이나 검색 순위를 보장하지 않습니다.',
].join('\n');
await writeFile('reports/search-index-latest.md', summary + '\n');
if (process.env.GITHUB_STEP_SUMMARY) await writeFile(process.env.GITHUB_STEP_SUMMARY, summary + '\n', { flag: 'a' });

/**
 * 손쓸 수 없는 곳은 경고로만 남긴다.
 *
 * 2026-11-12 대필마스터 한 곳 때문에 이 작업이 날마다 실패로 끝나고 있었다.
 * 열여섯 곳 중 열다섯 곳은 Google 204 · IndexNow 200 으로 멀쩡한데
 * 결과만 빨갛게 떴다. 그게 더 나쁘다 — 진짜 고장이 나도 "또 그거겠지" 하고 넘기게 된다.
 *
 * 그래서 여기 적힌 곳은 실패해도 작업을 빨갛게 만들지 않는다. 대신 매번 경고로 남겨
 * 무엇을 해 주면 되는지 로그에서 바로 보이게 한다. 풀리면 이 목록에서 빼면 된다.
 *
 * ──────────────────────────────────────────────────────────────────
 * 2026-11-20 대필마스터 — 위에 적어 둔 진단이 틀렸다. 기록해 둔다.
 *
 * "서비스 계정이 GSC 속성에 없어서 403" 이라고 적어 놓고 여드레를 그렇게 믿었다.
 * 실제로는 ;;사이트 자체가 죽어 있었다;;. 브라우저로 열어도 모든 경로가 403 이다 —
 * 홈("/"), /service/, /404.html, robots.txt, sitemap.xml 전부.
 * Cloudflare 뒤의 아파치가 "You don't have permission to access / on this server"
 * 를 돌려준다. 호스팅 쪽 권한이나 .htaccess 문제로 보인다.
 *
 * 구글에 남아 있는 색인은 40쪽 중 4쪽뿐이다. 사이트맵 제출 권한을 올려 줘도
 * 가져갈 문서가 없으니 아무것도 달라지지 않는다.
 *
 * 왜 여드레나 몰랐나 — 이 두 줄이 겹치면 죽은 사이트가 조용해진다.
 *   skipScan: true   → 사이트맵을 읽지 않으니 403 을 볼 기회가 없다
 *   KNOWN_BLOCKED    → 남은 실패 하나도 경고로 내려 초록불이 된다
 * "CI 아이피만 막힌다" 는 가정이 그 사이에 검증 없이 들어가 있었다.
 * 아래 SKIP_SCAN_VERIFIED 가 그 가정에 날짜를 붙인다.
 */
const KNOWN_BLOCKED = new Map([
  ['대필마스터', '사이트 전체가 403 이다(브라우저로도 홈이 안 열린다). GSC 권한 문제가 아니라 호스팅·.htaccess 문제다. 사이트를 먼저 살려야 한다.'],
  // 2026-12-30 사이트는 멀쩡하다(홈·사이트맵 200). 서비스 계정이 이 속성에 '제한 사용자'로만 있어
  // 조회는 되고 사이트맵 제출(PUT)만 403 이다. 소유자 권한으로 올려야 풀린다.
  // 이 한 곳 때문에 날마다 실패로 끝나면 진짜 실패가 묻힌다 — 경고로 내린다.
  ['법무법인 예율', 'GSC 에서 서비스 계정이 제한 사용자라 사이트맵 제출만 403. 사이트는 정상. Search Console → 설정 → 사용자 및 권한에서 소유자로 올려야 한다.'],
]);

/* skipScan 은 "우리 아이피만 막히고 사이트는 멀쩡하다" 는 가정 위에 선다.
 * 그 가정은 사람이 브라우저로 확인한 날에만 참이다. 날짜를 적어 두고
 * 오래되면 경고한다. 가정을 공짜로 두면 대필마스터처럼 조용히 죽는다. */
const SKIP_SCAN_VERIFIED = new Map([
  ['대필마스터', '2026-11-20'], // 확인 결과 죽어 있었다
  ['태앤규', '2026-11-12'],
  ['키자드', '2026-11-12'],
]);
const STALE_DAYS = 21;

for (const item of report.sites.filter((s) => s.skipScan)) {
  const at = SKIP_SCAN_VERIFIED.get(item.name);
  if (!at) {
    console.log(`::warning::${item.name} — skipScan 인데 사람이 브라우저로 확인한 날짜가 없습니다. 홈이 열리는지 한 번 보고 SKIP_SCAN_VERIFIED 에 날짜를 적어 주세요.`);
    continue;
  }
  const days = Math.floor((Date.now() - Date.parse(`${at}T00:00:00Z`)) / 86400000);
  if (days > STALE_DAYS) {
    console.log(`::warning::${item.name} — 브라우저로 확인한 게 ${days}일 전(${at})입니다. ${item.siteUrl} 가 지금도 열리는지 보고 날짜를 갱신해 주세요.`);
  }
}

const failedSites = report.sites.filter((item) =>
  item.sitemapStatus === 'error'
  || item.google?.ok === false
  || item.indexNow?.some((result) => result.ok === false && result.status !== 'key-not-configured'));

const blocked = failedSites.filter((item) => KNOWN_BLOCKED.has(item.name));
const real = failedSites.filter((item) => !KNOWN_BLOCKED.has(item.name));

for (const item of blocked) {
  // 어느 계정을 추가해야 하는지까지 적는다. 그게 없으면 경고를 봐도 할 일을 모른다.
  const who = report.googleAccount ? ` 추가할 계정: ${report.googleAccount}` : '';
  console.log(`::warning::${item.name} — ${KNOWN_BLOCKED.get(item.name)}${who}`);
}
if (real.length) {
  console.error(`색인 자동화 실패: ${real.map((item) => item.name).join(', ')}`);
  process.exitCode = 1;
}

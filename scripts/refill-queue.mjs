/**
 * 아비컴퍼니 칼럼 큐 자동 보충
 *
 *   node scripts/refill-queue.mjs --check      큐 잔량만 본다
 *   node scripts/refill-queue.mjs              부족하면 채운다(로컬만)
 *   node scripts/refill-queue.mjs --git        채운 뒤 커밋·푸시까지
 *   node scripts/refill-queue.mjs --force 3    잔량과 무관하게 3편
 *
 * 구조
 *   content/queue/<slug>.json 이 "초안 + publishAt" 이다.
 *   .github/workflows/publish-queue.yml 이 매일 00:10 KST 에 발행일이 된 것 한 편을
 *   data/columns.json 으로 옮기고 generate-columns.mjs 로 페이지·사이트맵을 다시 만든다.
 *
 *   발행 경로에는 LLM 이 끼지 않는다. 여기서 채우는 건 큐뿐이다.
 *   2026-09-06 이후 발행이 멈춘 원인도 워크플로 고장이 아니라 큐가 비어 있어서였다.
 *
 * 안전장치
 *   - 규격검사를 통과한 초안만 큐에 남긴다.
 *   - 큐에 넣기 전에 generate-columns.mjs 로 실제 렌더까지 해 보고 산출물은 되돌린다.
 *   - 실패는 바탕화면 파일로 알린다.
 */

import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..');
const QUEUE = path.join(ROOT, 'content', 'queue');
const BANK = path.join(ROOT, 'content', 'topic-bank.json');
const COLUMNS = path.join(ROOT, 'data', 'columns.json');
const LOG = path.join(ROOT, 'refill.log');
const LOCK = path.join(ROOT, '.refill.lock');
const DESK = path.join(process.env.USERPROFILE || '', 'Desktop', '아비컴퍼니_칼럼보충_실패.txt');

// 2026-11-26 2주치를 미리 들고 있게 올린다.
// 평일만 하루 2편이니 2주 = 10일 = 20편이다.
// 전에 7일치로 돌리다 한도에 걸린 날이 겹치면서 하루 1편으로 떨어진 적이 있다.
const THRESHOLD = 14;
const TARGET = 20;
const MAX_ADD = 6;
const RETRY = 2;
const BATCH_TIMEOUT = 30 * 60 * 1000;

/**
 * 제목에 붙어 있어야 하는 지역 이름.
 *
 * 2026-11-02 시·군·읍 단위를 넣었다. 그전에는 광역시와 큰 시만 있어서,
 * 배정표에 "김제세무사" 같은 주제를 넣어도 검사가 지역 키워드로 알아보지 못하고
 * 그냥 통과시켰다 — 제목에 지역이 빠져도 아무도 못 잡는다는 뜻이다.
 *
 * 본사가 전주, 서울사무소가 송파라 전북 시군을 중심으로 두고
 * 실제로 지역형 검색이 잡히는 광역시를 같이 둔다
 * (대구병원마케팅 450 · 부산병원마케팅 320 · 청주병원마케팅 110 — 실측).
 *
 * 표를 늘리면 검사도 따라온다. 정규식에 손으로 또 적지 않는다.
 */
const REGIONS = [
  // 전북 — 본사 권역. 시군 단위까지 내려간다
  '전주', '익산', '군산', '김제', '정읍', '남원', '완주', '부안', '고창',
  '순창', '임실', '무주', '장수', '진안',
  // 광역시·특례시
  '서울', '부산', '대구', '인천', '광주', '대전', '울산', '세종',
  '수원', '성남', '용인', '창원', '청주', '천안', '제주', '김해', '포항',
  '파주', '고양', '안산', '안양', '영천', '경산', '경주',
  // 서울 사무소 권역의 구 단위
  '송파', '강남', '서초', '강동',
];
const REGION_RE = new RegExp('^(' + REGIONS.join('|') + ')');

// 이 사이트는 마케팅 대행사다. 성과를 약속하는 표현은 표시광고법 문제로 직결된다.
const BANNED = ['100%', '무조건', '보장합니다', '수익 보장', '1위 보장', '최저가', '국내 최고',
  '업계 1위', '반드시 상위노출', '상위노출 보장', '무조건 1페이지'];

const CLAUDE = [
  'C:\\Users\\c\\AppData\\Local\\Microsoft\\WinGet\\Packages\\Anthropic.ClaudeCode_Microsoft.Winget.Source_8wekyb3d8bbwe\\claude.exe',
  'claude',
].find((p) => p === 'claude' || fs.existsSync(p));

const stamp = () => new Date(Date.now() + 9 * 3600 * 1000).toISOString().replace('T', ' ').slice(0, 19);
const TODAY = new Date(Date.now() + 9 * 3600 * 1000).toISOString().slice(0, 10);

function log(msg) {
  const line = `[${stamp()}] ${msg}`;
  console.log(line);
  try { fs.appendFileSync(LOG, line + '\n'); } catch { }
}
const unlock = () => { try { fs.rmSync(LOCK); } catch { } };
function fail(msg, detail = '') {
  log('!! ' + msg);
  if (detail) log(String(detail).slice(0, 600));
  try {
    fs.writeFileSync(DESK, `${stamp()}\n아비컴퍼니 칼럼 보충에 실패했습니다.\n\n${msg}\n\n${String(detail).slice(0, 1200)}\n`);
  } catch { }
  unlock();
  process.exit(1);
}
const sleep = (ms) => { try { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms); } catch { } };
const addDays = (d, n) => new Date(Date.parse(`${d}T00:00:00Z`) + n * 86400000).toISOString().slice(0, 10);
const git = (a) => execFileSync('git', a, { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });

const published = () => JSON.parse(fs.readFileSync(COLUMNS, 'utf8'));
const queueFiles = () => (fs.existsSync(QUEUE) ? fs.readdirSync(QUEUE).filter((f) => f.endsWith('.json')) : []);
const queueItems = () => queueFiles().map((f) => JSON.parse(fs.readFileSync(path.join(QUEUE, f), 'utf8')));

const plainText = (body) => (body || []).map((b) => {
  if (typeof b === 'string') return b;
  if (!b || typeof b !== 'object') return '';
  if (b.type === 'heading') return b.text || '';
  if (b.type === 'summary' || b.type === 'list') return (b.items || []).join(' ');
  if (b.type === 'table') return [...(b.headers || []), ...(b.rows || []).flat()].join(' ');
  if (b.type === 'callout' || b.type === 'warning') return `${b.label || ''} ${b.text || ''}`;
  if (b.type === 'infographic') return (b.items || []).map((i) => `${i.title} ${i.text}`).join(' ');
  if (b.type === 'faq') return (b.items || []).map((i) => `${i.q} ${i.a}`).join(' ');
  return '';
}).join('\n');

/* ---------- 규격 검사 ---------- */
const VALID_TYPES = ['heading', 'summary', 'table', 'list', 'callout', 'warning', 'infographic', 'faq'];

function validate(topic, date, seenTitles, seenSlugs) {
  const file = path.join(QUEUE, `${topic.slug}.json`);
  if (!fs.existsSync(file)) return [`${topic.slug}.json 이 없습니다`];
  let d;
  try { d = JSON.parse(fs.readFileSync(file, 'utf8')); }
  catch (e) { return [`${topic.slug}.json JSON 오류: ${e.message}`]; }

  const e = [];
  for (const k of ['slug', 'title', 'description', 'category', 'author', 'keywords', 'body', 'publishAt']) {
    if (d[k] === undefined || d[k] === '' || d[k] === null) e.push(`${k} 없음`);
  }
  if (e.length) return e.map((x) => `${topic.slug}: ${x}`);

  if (d.slug !== topic.slug) e.push(`slug 이 "${d.slug}" (배정 ${topic.slug})`);
  if (d.category !== topic.category) e.push(`category 가 "${d.category}" (배정 ${topic.category})`);
  if (String(d.publishAt).slice(0, 10) !== date) e.push(`publishAt 이 "${d.publishAt}" (배정 ${date})`);
  if (seenSlugs.has(d.slug)) e.push(`slug 중복: ${d.slug}`);
  if (seenTitles.has(d.title)) e.push(`제목 중복: ${d.title}`);

  const n = (s) => [...String(s || '')].length;
  if (n(d.title) < 18 || n(d.title) > 48) e.push(`title 길이 ${n(d.title)}자 (18~48)`);

  // 지역 키워드는 제목에 붙어 있어야 한다.
  // "대구 병원 마케팅" 처럼 띄우면 "대구병원마케팅" 으로 검색한 사람에게 안 걸린다.
  // 배정표의 keyword 에서 괄호(검색량 메모)를 떼고, 공백 없는 지역 키워드만 본다.
  //
  // 2026-11-02 순서를 바꿨다. 전에는 '·' 로 먼저 자른 다음 괄호를 뗐는데,
  // 괄호 안에 '·' 가 들어간 메모를 쓰면 괄호 짝이 쪼개져 떼지지 않는다.
  // "전주치과마케팅 (치과마케팅 6,030회 · 전주치과)" 가 '전주치과)' 를 요구하게 되어
  // 제목에 절대 들어갈 수 없는 말을 찾느라 세 번 다 반려됐다.
  // 괄호를 먼저 떼면 메모 안에 무엇이 들어가도 안전하다.
  const want = String(topic.keyword || '')
    .replace(/\([^)]*\)/g, '')
    .split(/[·,]/)
    .map((s) => s.trim())
    .filter((s) => s && !s.includes(' ') && REGION_RE.test(s));
  if (want.length && !want.some((w) => String(d.title).includes(w))) {
    e.push(`제목에 지역 키워드가 없습니다 (${want.join(' / ')} 중 하나를 붙여 쓰기로)`);
  }
  if (n(d.description) < 80 || n(d.description) > 160) e.push(`description 길이 ${n(d.description)}자 (80~160)`);
  if (!Array.isArray(d.keywords) || d.keywords.length < 3) e.push('keywords 3개 미만');
  if (!Array.isArray(d.body)) return [...e, `${topic.slug}: body 가 배열이 아닙니다`].map((x) => x);

  // 블록 모양 검사 — 여기서 안 걸러내면 generate-columns 가 빈 문자열을 뱉어 문단이 통째로 사라진다.
  let headings = 0;
  let hasSummary = false;
  let hasTable = false;
  let faqCount = 0;
  d.body.forEach((b, i) => {
    if (typeof b === 'string') { if (!b.trim()) e.push(`body[${i}] 빈 문단`); return; }
    if (!b || typeof b !== 'object' || !b.type) { e.push(`body[${i}] 형식을 알 수 없습니다`); return; }
    if (!VALID_TYPES.includes(b.type)) { e.push(`body[${i}] 지원하지 않는 type: ${b.type}`); return; }
    if (b.type === 'heading') { headings += 1; if (!b.text) e.push(`body[${i}] heading 에 text 없음`); }
    if (b.type === 'summary') { hasSummary = true; if (!Array.isArray(b.items) || !b.items.length) e.push(`body[${i}] summary 에 items 없음`); }
    if (b.type === 'list' && (!Array.isArray(b.items) || !b.items.length)) e.push(`body[${i}] list 에 items 없음`);
    if (b.type === 'table') {
      hasTable = true;
      if (!Array.isArray(b.headers) || !b.headers.length) e.push(`body[${i}] table 에 headers 없음`);
      if (!Array.isArray(b.rows) || !b.rows.length) e.push(`body[${i}] table 에 rows 없음`);
      else if (b.rows.some((r) => !Array.isArray(r) || r.length !== (b.headers || []).length)) e.push(`body[${i}] table 의 행 길이가 헤더와 다릅니다`);
    }
    if ((b.type === 'callout' || b.type === 'warning') && !b.text) e.push(`body[${i}] ${b.type} 에 text 없음`);
    if (b.type === 'infographic' && (!Array.isArray(b.items) || !b.items.length)) e.push(`body[${i}] infographic 에 items 없음`);
    if (b.type === 'faq') {
      faqCount = (b.items || []).length;
      if (!Array.isArray(b.items) || b.items.length < 4) e.push(`body[${i}] faq 질문이 ${faqCount}개 (최소 4개)`);
      else if (b.items.some((x) => !x || !x.q || !x.a)) e.push(`body[${i}] faq 항목에 q 또는 a 가 없습니다`);
      // 답변이 한 줄이면 AI가 인용할 거리가 안 된다.
      else if (b.items.some((x) => [...String(x.a)].length < 60)) e.push(`body[${i}] faq 답변이 너무 짧습니다 (60자 미만)`);
    }
  });

  if (!hasSummary) e.push('summary 블록이 없습니다');
  if (!hasTable) e.push('table 블록이 없습니다');
  if (!faqCount) e.push('faq 블록이 없습니다 (AI 검색 인용에 필요)');
  if (headings < 6) e.push(`heading 블록이 ${headings}개 (최소 6개)`);
  // 발행분 전체를 대표 1인칭으로 바꿔 놓았다. 새 글이 3인칭으로 들어오면
  // 톤이 섞이고, 나중에 또 전부 손봐야 한다. 여기서 막는다.
  const firstPerson = (plainText(d.body).match(/저는|제가|저희는|저희가|저희|제 경험|상담에서/g) || []).length;
  if (firstPerson < 6) e.push(`1인칭 서술이 ${firstPerson}곳뿐입니다 (최소 6곳) — 대표가 쓴 글의 톤이 아닙니다`);
  if (d.body[0]?.type !== 'summary') e.push('첫 블록이 summary 가 아닙니다');

  // 아래 검사들이 본문 평문을 쓴다. 선언을 여기로 올려 뒀다 —
  // 전환 검사를 넣을 때 선언보다 위에서 참조해 ReferenceError 로 전부 반려됐다.
  const text = plainText(d.body);

  /* 전환 검사 — 2026-11-08 추가.
   *
   * 규칙을 프롬프트에만 적어 두면 지켜지는 글과 안 지켜지는 글이 섞인다.
   * 전환으로 이어지는 요소 셋을 여기서 막는다. */

  // 마지막 블록은 압박 없는 제안 문단이다. faq 로 끝나면 읽는 사람이
  // "그래서 뭘 하면 되나" 를 들고 그냥 닫는다.
  const last = d.body[d.body.length - 1];
  if (typeof last !== 'string') e.push('마지막 블록이 문단이 아닙니다 (faq 뒤에 제안 문단 한 개가 와야 합니다)');
  else if ([...last].length < 80) e.push(`마지막 제안 문단이 ${[...last].length}자뿐입니다 (최소 80자)`);

  /* 가독성 검사 — 2026-11-19 추가.
   * 프롬프트에만 적어 두면 글마다 지켜지는 정도가 다르다.
   * 긴 문단이 한 덩어리로 오면 모바일에서 그냥 넘긴다. */
  const paras = d.body.filter((b) => typeof b === 'string');
  const longParas = paras.filter((p) => [...p].length >= 90);
  const broken = longParas.filter((p) => p.includes('\n'));
  if (longParas.length >= 3 && broken.length < Math.ceil(longParas.length * 0.6)) {
    e.push(`90자 넘는 문단 ${longParas.length}개 중 ${broken.length}개만 문장 단위로 끊겨 있습니다 (문장 끝마다 \\n 을 넣으세요)`);
  }

  // 한 문장이 길면 줄을 바꿔도 읽히지 않는다.
  const longSent = paras.flatMap((p) => p.split(/\n|(?<=다\.)\s/))
    .map((s) => s.trim()).filter((s) => [...s].length > 85);
  if (longSent.length > 2) {
    e.push(`85자 넘는 문장이 ${longSent.length}개입니다 (예: "${longSent[0].slice(0, 40)}…") — 끊어 쓰세요`);
  }

  // "직접 하셔도 됩니다" 가 신뢰를 만든다. 다 맡기라는 글은 광고로 읽힌다.
  if (!/직접\s*(해|하)(도|셔도|시면|실)|혼자\s*(해|하)(도|셔도|시면|실)/.test(text)) {
    e.push('"직접 하셔도 되는 선" 을 짚은 대목이 없습니다 (전환에서 가장 크게 갈리는 한 줄입니다)');
  }

  // 영업 문구가 들어가면 그 자리에서 광고가 된다.
  const salesy = ['지금 바로 문의', '무료 상담 신청', '지금 신청', '서둘러', '놓치지 마', '한정'];
  const hitSales = salesy.filter((w) => text.includes(w));
  if (hitSales.length) e.push(`영업 문구: ${hitSales.join(', ')}`);

  const bangs = (text.match(/!/g) || []).length;
  if (bangs > 1) e.push(`느낌표가 ${bangs}개입니다 (0~1개) — 영업 글처럼 읽힙니다`);

  if (n(text) < 3000) e.push(`본문이 짧습니다 (${n(text)}자, 최소 3000)`);
  if (n(text) > 8000) e.push(`본문이 너무 깁니다 (${n(text)}자)`);
  for (const w of BANNED) if (text.includes(w) || String(d.title).includes(w) || String(d.description).includes(w)) e.push(`금지 표현: ${w}`);

  return e.map((x) => `${topic.slug}: ${x}`);
}

/* ---------- 프롬프트 ---------- */
function buildPrompt(topic, date, samples, titles, note) {
  return `너는 **아비컴퍼니 대표 오경록**이다. aubcompany.com 에 올릴 마케팅 칼럼 1편을 직접 쓴다.
아비컴퍼니는 전문직·지역 사업자의 홈페이지 제작과 검색 마케팅을 대행한다. 전문직 22곳을 맡아 왔다.

## 목소리 — 이 글은 대표가 쓴 글이다
- **1인칭으로 쓴다**("저는", "저희가"). 본문 전체에 1인칭·경험 서술이 **최소 6곳** 나와야 한다.
  (기존 발행분을 전부 대표 1인칭으로 바꿨다. 새 글이 3인칭으로 들어오면 톤이 깨진다.)
- "상담에서 이런 질문을 자주 받습니다", "실제로 이런 경우를 봤습니다" 처럼 **현장에서 나온 관찰**을 넣는다.
- 잘하는 법만 적지 말고 **안 하면 무엇을 잃는지**를 숫자와 함께 말한다.
- "이 정도는 직접 하셔도 됩니다 / 이 부분은 맡기시는 편이 낫습니다"를 조건과 함께 구분해 준다.
  무조건 맡기라고 하지 않는 편이 더 믿을 만하게 읽힌다.
- **없는 사례를 지어내지 마라.** "○○병원 사례에서" 처럼 특정 가능한 고객 이야기 금지.
  "병원 쪽 상담에서 자주 보는 경우는" 처럼 일반화한다.
- 자화자찬 금지. 실력은 주장이 아니라 글의 구체성으로 보여 준다.

### 말투를 더 구체적으로
읽는 사람은 **치과 원장님·세무사·인테리어 사장님**이다. 바쁘고, 마케팅 업체에
한 번쯤 실망해 본 사람이다. 그 사람 앞에 앉아서 말하듯 쓴다.

- 상대를 **"사장님", "원장님"** 으로 부른다. "귀하", "고객님" 은 쓰지 않는다.
- 문장을 짧게 끊는다. 한 문장에 한 가지만 담는다.
- 어려운 말을 쓰면 바로 풀어 준다. "색인(구글이 그 글을 자기 목록에 넣는 것)" 처럼.
- 질문을 던지고 바로 답한다. "그럼 뭘 먼저 봐야 하냐면요." 같은 호흡을 섞어도 된다.
- 느낌표는 글 전체에 **0~1개**. 영업 문구처럼 읽히면 바로 닫힌다.
- "~해야 합니다" 보다 "~하시는 편이 낫습니다", "저는 이렇게 봅니다" 로 눌러 말한다.
- 단정하지 않는다. 사건마다 다른 것은 "다릅니다" 라고 말하고 그 조건을 적는다.

## 전환 — 읽고 나서 연락하게 만드는 것 (품질의 핵심이다)
이 글의 목적은 **읽은 사장님이 "이 사람한테 물어보면 되겠다" 고 생각하게 하는 것**이다.
그건 영업 문구로 되지 않는다. 아래 네 가지로 된다.

1. **첫 문단에서 "내 얘기다" 하게 만든다.**
   summary 다음 첫 문단은 사장님이 **지금 겪고 있는 상황을 그대로 묘사**하면서 시작한다.
   "문의는 오는데 통화에서 끊깁니다", "사진은 쌓여 있는데 검색에는 안 걸립니다" 처럼.
   일반론("마케팅은 중요합니다")으로 시작하면 그 줄에서 닫힌다.

2. **지금 상태로 두면 무엇을 잃는지 한 번은 분명히 말한다.**
   겁주는 게 아니라 셈을 보여 준다. 몇 달치 광고비, 놓치는 문의 수,
   나중에 두 번 하게 되는 작업처럼 **되돌리는 비용**으로 말한다.

3. **안 맡겨도 되는 선을 진짜로 알려 준다.**
   "이건 사장님이 직접 하셔도 됩니다" 를 **최소 한 곳** 넣는다. 조건과 함께.
   읽는 사람은 이 한 줄에서 믿을지 말지를 정한다. 다 맡기라는 글은 광고로 읽힌다.

4. **마지막 블록은 압박 없는 제안 한 문단이다.**
   faq 다음(=마지막 블록)에 평범한 문단 하나를 둔다. 그 문단은
   · 이 글만 보고 직접 해 보셔도 된다고 한 번 더 말하고
   · 막히는 지점이 어디인지 짚어 주고(사람들이 실제로 막히는 곳)
   · 그 상태로 물어보셔도 된다고 한다.
   "지금 바로 문의하세요", "무료 상담 신청" 같은 말은 쓰지 않는다.
   전화번호·링크도 쓰지 않는다. 그건 페이지가 이미 들고 있다.

중간부터 읽어도 알게 쓴다. 소제목만 훑는 사람이 절반이라
각 heading 바로 다음 문단은 그 자리에서 결론이 되어야 한다.

## 결론부터 쓰기 — 이게 제일 중요하다

**모든 문단은 첫 문장이 결론이다.** 배경·전제·"~한 경우가 많습니다" 로 시작하지 마라.
답을 먼저 놓고, 그 뒤에 왜인지를 붙인다.

- 나쁨: "홈페이지 제작 비용은 업체마다 기준이 달라 일률적으로 말하기 어렵습니다. 보통…"
- 좋음: "소규모 사업자 홈페이지는 300만~600만 원 선입니다. 이 폭이 왜 생기는지 적겠습니다."

heading 도 마찬가지다. 소제목만 훑고 나가는 사람이 글의 절반을 가져간다.

## 문장 단위로 끊어 쓴다 (모바일 가독성)

**문단 안에서 한 문장이 끝나면 줄을 바꾼다.** 문자열 안에 \\n 을 넣으면
렌더러가 줄바꿈으로 바꿔 준다. 문단은 2~3문장이고, 그 문장들이 각각 한 줄씩 선다.

예: "견적서를 받으면 항목 수부터 봅니다.\\n항목이 세 줄이면 그 안에 무엇이 들었는지 알 수 없습니다.\\n열 줄이면 빠진 것도 같이 보입니다."

- 한 문장은 **40자 안쪽**으로 짧게 끊는다. 쉼표로 이어 붙이지 마라.
- 한 문장에 한 가지만 담는다.
- \\n 은 문단 안에서만 쓴다. 문단과 문단은 블록을 따로 둔다.

## 먼저 읽을 것 (문체·구성·분량의 기준이다)
${samples.map((s) => `- data/columns.json 안의 slug "${s}" 항목`).join('\n')}
AUTHORING.md 가 있으면 그것도 읽는다. 기존 글과 같은 톤으로 쓴다 —
상담에서 실제로 들은 질문에 답하듯, 과장 없이 구체적으로.

## 이번 글
- 파일: content/queue/${topic.slug}.json (JSON 객체 하나)
- slug: "${topic.slug}"
- category: "${topic.category}"
- publishAt: "${date}"
- 주요 키워드: ${topic.keyword}
- 다룰 내용: ${topic.angle}

## 제목 규칙 (검색 유입이 여기서 갈린다)
- 위 "주요 키워드" 에 **지역명이 붙은 말**(예: 대구병원마케팅, 부산홈페이지제작)이 있으면
  그 말을 **제목에 띄어쓰기 없이 그대로** 넣는다. "대구 병원 마케팅" 처럼 띄우면 다른 검색어가 된다.
- 키워드 뒤에 사람이 실제로 궁금해하는 말을 붙인다.
  예: "대구병원마케팅, 의료광고 심의에서 걸리는 표현부터 정리합니다"
- 괄호 안의 검색량 숫자(420회/월 같은 것)는 제목·본문에 쓰지 않는다. 내부 메모다.
- 키워드가 여러 개면 **검색량이 가장 큰 하나만** 제목에 쓰고, 나머지는 본문 heading 에 한 번씩 흩는다.

## JSON 형식
{
  "slug": "${topic.slug}",
  "title": "...",                     // 18~48자. 질문형도 좋다. 기존 제목과 겹치지 않게
  "description": "...",               // 80~160자. 이 글에서 실제로 다루는 것. 제목 반복 금지
  "category": "${topic.category}",
  "author": "아비컴퍼니",
  "keywords": ["...", "...", "..."],  // 3~6개
  "publishAt": "${date}",
  "body": [ ... ]
}

## body 배열에 쓸 수 있는 것 (이 외의 type 을 쓰면 렌더링에서 통째로 사라진다)
- 평범한 문단: 그냥 문자열 "..."
- { "type": "summary", "title": "핵심 요약", "items": ["...", "...", "..."] }
- { "type": "heading", "text": "소제목" }
- { "type": "table", "headers": ["...", "..."], "rows": [["...", "..."]] }   // 모든 행의 칸 수가 headers 와 같아야 한다
- { "type": "list", "items": ["...", "..."] }
- { "type": "callout", "label": "짧은 라벨", "text": "..." }
- { "type": "warning", "label": "주의", "text": "..." }
- { "type": "infographic", "title": "...", "items": [{ "icon": "1", "title": "...", "text": "..." }], "caption": "..." }
- { "type": "faq", "title": "자주 묻는 질문", "items": [{ "q": "질문", "a": "답변" }] }

## 본문 규칙
- **첫 블록은 반드시 summary** 이고, heading 을 6~9개 쓴다.
- 표(table)를 최소 1개 넣는다. 비교표·체크리스트·금액대별 포함범위처럼 실제로 쓸 수 있는 형태로.
- **마지막에서 두 번째 블록은 반드시 faq** 이고 질문을 4~6개 넣는다.
- **마지막 블록은 평범한 문단 하나**다(위 "전환 4번"). faq 로 끝내지 마라.
- 순수 텍스트 기준 **3,200~4,500자**. 같은 말을 늘리지 말고,
  실제 판단 기준·순서·기간·금액 범위를 넣어 늘린다.
- 결론부터 말하고, 그다음 이유와 방법으로 간다.
- 문단은 2~4문장으로 짧게 끊는다. 긴 문단을 만들지 않는다.

## 강조 표기 (모바일 가독성)
문단·목록·표가 아닌 **본문 글자**에 아래 표기를 쓸 수 있다. 렌더러가 알아서 바꿔 준다.
- \`**굵게**\` — 결론·판단 기준. 지금처럼 자유롭게.
- \`__밑줄__\` — 글 전체에서 **한두 번만**. 가장 중요한 한 줄에만.
- \`::형광펜::\` — 놓치면 안 되는 기간·금액·개수. **3~5곳**.
- \`;;강조색;;\` — 주의가 필요한 말(위험·손해). **2~3곳**.
많이 쓰면 아무것도 강조되지 않는다. 위 개수를 넘기지 마라.
heading(소제목)과 표 안에는 쓰지 않는다. 표기가 글자 그대로 보인다.

## 검색·AI 노출을 위해 반드시 지킬 것 (이 글의 목적이다)
이 글은 **맡길 곳을 찾는 사람**이 읽는다. 혼자 해 보라고 가르치는 글이 아니라,
고를 때 쓰는 **판단 기준**을 주는 글이다. 읽고 나면 "무엇을 물어봐야 하는지"를 알게 돼야 한다.

- 주요 키워드를 제목에 1회, description 에 1회, 본문 heading 중 1~2곳에 자연스럽게 넣는다.
  억지로 반복하지 마라. 같은 말을 5번 넣는 글은 오히려 순위가 떨어진다.
- **각 heading 바로 다음 문단은 그 소제목의 질문에 대한 답부터 쓴다.**
  AI 가 답변에 인용할 때 그 한 문단만 떼어 가기 때문이다. 배경 설명으로 시작하지 마라.
- faq 의 답변은 **그 자체로 완결된 3~5문장**으로 쓴다. "위에서 설명한 대로" 같은 참조를 쓰지 마라.
- 숫자로 말할 수 있는 건 숫자로 쓴다(기간·항목 수·금액 범위). 단, 지어내지 말고 범위로.
  예: "견적서에서 이 5가지 항목을 본다", "300만~800만원대에서 흔히 갈린다"
- 표에는 비교 축이 분명해야 한다. "A/B 중 무엇을 고를지"를 표 하나로 끝낼 수 있게.

## 절대 하지 말 것
- 성과를 약속하는 표현. "1위 보장", "무조건", "100%", "최저가", "반드시 상위노출" 금지.
  → 검색 순위·노출·AI 인용 성과를 기간이나 조건으로 바꾸어 약속하지 않는다. 실제 수행 작업과 검증 가능한 산출물만 설명한다.
- 경쟁사를 깎아내리지 않는다.
- 없는 사례·수치를 지어내지 않는다. 근거가 없으면 범위 수치도 작성하지 않는다.
- 특정 고객사의 비공개 정보를 쓰지 않는다.

## 기존 칼럼 제목 (주제가 겹치면 안 된다)
${titles.map((t) => `- ${t}`).join('\n')}
${note ? `\n## 직전 시도에서 걸린 문제 — 반드시 고쳐라\n${note}\n` : ''}
content/queue/${topic.slug}.json 하나만 쓰고, 파일명만 출력하고 끝내라. git 등 다른 명령은 실행하지 마라.`;
}

function runClaude(text) {
  for (let t = 1; t <= 3; t += 1) {
    const res = spawnSync(CLAUDE, [
      '-p', text, '--permission-mode', 'acceptEdits', '--allowedTools', 'Read,Write,Glob,Grep',
    ], { cwd: ROOT, encoding: 'utf8', timeout: BATCH_TIMEOUT, maxBuffer: 64 * 1024 * 1024, windowsHide: true });
    if (!res.error && res.status === 0) return res;
    const why = String(res.stderr || res.stdout || res.error?.message || '').trim().slice(-400);
    log(`  !! claude 호출 실패 (${res.status ?? 'error'}) ${t}/3 — ${why || '출력 없음'}`);
    if (t < 3) { log('  60초 쉬었다가 다시 부릅니다'); sleep(60000); }
  }
  return null;
}

/* ---------- 렌더 검증 ---------- */
// 큐에 남기기 전에 실제로 페이지가 만들어지는지 본다.
// 초안 하나가 generate-columns 를 깨뜨리면 그날 발행 전체가 실패한다.
function renderVerify(items) {
  const backup = fs.readFileSync(COLUMNS, 'utf8');
  const arr = JSON.parse(backup);
  const merged = arr.concat(items.map(({ publishAt, ...rest }) => ({
    ...rest,
    datePublished: rest.datePublished || String(publishAt).slice(0, 10),
    dateModified: rest.dateModified || String(publishAt).slice(0, 10),
  })));
  fs.writeFileSync(COLUMNS, `${JSON.stringify(merged, null, 2)}\n`, 'utf8');

  let err = '';
  try {
    execFileSync(process.execPath, [path.join(HERE, 'generate-columns.mjs')], { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
    for (const it of items) {
      const page = path.join(ROOT, 'column', it.slug, 'index.html');
      if (!fs.existsSync(page)) { err += `\n${it.slug}: 페이지가 생성되지 않았습니다`; continue; }
      const html = fs.readFileSync(page, 'utf8');
      if (!/<h1[\s>]/i.test(html)) err += `\n${it.slug}: H1 없음`;
      if (html.includes('undefined')) err += `\n${it.slug}: 렌더 결과에 undefined 가 있습니다`;
      const bodyText = html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
      if ([...bodyText].length < 2000) err += `\n${it.slug}: 렌더된 본문이 너무 짧습니다 (${[...bodyText].length}자)`;
    }
  } catch (e) {
    err += String(e.stdout || '') + String(e.stderr || e.message || '');
  }

  // 되돌리기 — 실제 반영은 발행일에 워크플로가 한다.
  //
  // 되돌릴 범위를 반드시 산출물로 좁힌다. `git checkout -- .` 나 범위 없는 `git clean` 은
  // "빌드가 만든 것" 과 "사람이 아직 커밋하지 않은 것" 을 구분하지 못해서,
  // 작성 중이던 스크립트·배정표를 통째로 날려 버린다(울산 저장소에서 실제로 겪음).
  const OUTPUTS = ['column', 'service', 'sitemap.xml'];
  fs.writeFileSync(COLUMNS, backup, 'utf8');
  try { git(['checkout', '--', ...OUTPUTS]); } catch { }
  try { git(['clean', '-fdq', '--', 'column', 'service']); } catch { }

  return err.trim().slice(-1200);
}

/* ---------- 본체 ---------- */
const argv = process.argv.slice(2);
const CHECK = argv.includes('--check');
const GIT = argv.includes('--git');
const fi = argv.indexOf('--force');
const FORCE = fi >= 0 ? Math.max(1, Math.min(MAX_ADD, Number(argv[fi + 1]) || 1)) : 0;

fs.mkdirSync(QUEUE, { recursive: true });

// 개수를 세기 전에 원격을 먼저 반영한다.
// 발행 워크플로가 원격에서 큐 파일을 지우므로, 당겨오지 않으면 잔량을 실제보다 많게 본다.
if (GIT) {
  try { git(['fetch', 'origin', 'main']); git(['merge', '--ff-only', 'origin/main']); log('원격 반영'); }
  catch (e) { fail('원격과 갈라짐 — 로컬 변경을 정리해야 합니다', String(e.stdout || e.message)); }
}

const live = published();
const q = queueItems().sort((a, b) => String(a.publishAt).localeCompare(String(b.publishAt)));
const lastAt = [...live.map((c) => c.datePublished), ...q.map((c) => String(c.publishAt).slice(0, 10))]
  .filter(Boolean).sort().at(-1) || TODAY;

log(`─── 큐 점검 (KST ${TODAY}) ─── 발행 ${live.length}편 · 큐 ${q.length}편 · 마지막 예약일 ${lastAt}`);
if (CHECK) {
  q.forEach((c) => console.log(`  ${String(c.publishAt).slice(0, 10)}  ${c.slug}  ${c.title}`));
  process.exit(0);
}

const bank = JSON.parse(fs.readFileSync(BANK, 'utf8')).topics;
const usedSlugs = new Set([...live.map((c) => c.slug), ...q.map((c) => c.slug)]);
// 배정표 순서대로 꺼내되, 검색량이 큰 주제를 앞으로 당긴다.
//
// keyword 앞머리 괄호 안에 적힌 월 검색수를 읽어 큰 것부터 쓴다.
// 그냥 순서대로 쓰면 뒤에 추가한 주제가 몇 주 뒤에나 나간다.
// 2026-10-25 에 치과·세무사·홈페이지제작 주제를 넣었는데, 그대로 두면
// 앞에 쌓인 지역 주제 32편을 다 쓴 뒤에야 차례가 왔다.
const volumeOf = (t) => {
  const nums = [...String(t.keyword || '').matchAll(/([\d,]+)\s*회/g)].map((m) => Number(m[1].replace(/,/g, '')));
  return nums.length ? Math.max(...nums) : 0;
};
/**
 * 2026-11-08 slug 만 보고 걸러서는 안 된다.
 *
 * 배정표에 "창원홈페이지제작 (월 1,450회)" 가 slug 가 다른 채로 두 벌 남아 있었다.
 * 이미 그 키워드로 쓴 글이 있는데도 "안 쓴 주제" 로 잡혀, 다음 보충이 같은 말로
 * 한 편을 더 쓸 참이었다. 그러면 두 글이 서로 순위를 깎는다 — 오늘 울산에서
 * '사무소 찾기' 일곱 개가 홈 하나에 묶여 있던 것과 같은 계열의 손해다.
 *
 * 그래서 발행·예약된 제목에 그 지역 키워드가 이미 들어가 있으면 건너뛴다.
 * 지역이 붙지 않은 일반 주제는 이 검사를 받지 않는다(여러 각도로 쓸 수 있다).
 */
const titlesSoFar = [...live.map((c) => c.title || ''), ...q.map((c) => c.title || '')].join('\n');
const regionWords = (t) => String(t.keyword || '')
  .replace(/\([^)]*\)/g, '')
  .split(/[·,]/)
  .map((s) => s.trim())
  .filter((s) => s && !s.includes(' ') && REGION_RE.test(s));

const dupes = [];
const free = bank.filter((t) => {
  if (usedSlugs.has(t.slug)) return false;
  const words = regionWords(t);
  if (words.length && words.every((w) => titlesSoFar.includes(w))) { dupes.push(words.join('/')); return false; }
  return true;
});

/* 홈페이지 제작이 본업이라 그쪽 검색어를 먼저 쓴다.
 * 검색량 순으로만 뽑으면 광고·플레이스 주제가 앞을 다 차지해서
 * 정작 본업 키워드가 배정표 뒤에 남는다. 묶음 안에서는 검색량 순이다. */
const HOMEPAGE_RE = /(홈페이지|웹사이트|랜딩|상세페이지|쇼핑몰|사이트)/;
const isHomepage = (t) => HOMEPAGE_RE.test(`${t.keyword || ''} ${t.slug || ''} ${t.category || ''}`);
free.sort((a, b) => (isHomepage(b) - isHomepage(a)) || (volumeOf(b) - volumeOf(a)));

if (dupes.length) log(`이미 쓴 지역 키워드라 건너뜀 ${dupes.length}편: ${dupes.slice(0, 8).join(' · ')}`);

const BANK_LEFT = free.length;
// 2026-12-25 배정표 잔여를 남긴다 — 중앙 감시(publish-watch)가 이 숫자를 읽어
// 20개 밑이면 알린다. 바닥난 뒤에 알면 이미 발행이 끊긴 뒤다.
try {
  fs.writeFileSync(path.join(ROOT, '.bank-left'),
    JSON.stringify({ left: BANK_LEFT, at: new Date().toISOString() }) + '\n');
} catch { }

const need = FORCE || (q.length < THRESHOLD ? Math.min(MAX_ADD, TARGET - q.length) : 0);
if (need <= 0) { log(`큐 ${q.length}편 — 보충 불필요(기준 ${THRESHOLD})`); process.exit(0); }

if (!free.length) fail('주제 배정표가 비었습니다', `content/topic-bank.json 에 새 주제를 추가해야 ${lastAt} 이후로 발행이 이어집니다.`);
if (free.length < need) log(`!! 배정표에 남은 주제가 ${free.length}개뿐입니다 — 곧 채워 넣어야 합니다`);

if (fs.existsSync(LOCK)) {
  if (Date.now() - fs.statSync(LOCK).mtimeMs < BATCH_TIMEOUT * 2) { log('이미 실행 중 — 종료'); process.exit(0); }
  unlock();
}
fs.writeFileSync(LOCK, stamp());

const targets = free.slice(0, Math.min(need, free.length));
const base = lastAt > TODAY ? lastAt : TODAY;

// 주말을 포함해 매일 두 편을 배정합니다.
const PER_DAY = 2;
const nextCalendarDay = (iso) => addDays(iso, 1);

const plan = [];
let day = base;
let slotsToday = 0;
for (const t of targets) {
  if (slotsToday === 0 || slotsToday >= PER_DAY) { day = nextCalendarDay(day); slotsToday = 0; }
  slotsToday += 1;
  plan.push({ topic: t, date: day });
}
log(`${plan.length}건 보충 시작 → ${plan[0].date} ~ ${plan[plan.length - 1].date}`);

const seenTitles = new Set([...live.map((c) => c.title), ...q.map((c) => c.title)]);
const seenSlugs = new Set(usedSlugs);
const written = [];

for (const { topic, date } of plan) {
  const samples = live.filter((c) => c.category === topic.category).slice(-2).map((c) => c.slug);
  if (!samples.length) samples.push(live.at(-1).slug);

  let note = '';
  let ok = false;
  for (let attempt = 0; attempt <= RETRY; attempt += 1) {
    if (attempt) log(`  재작성 ${attempt}회차 — ${topic.slug}`);
    try { fs.rmSync(path.join(QUEUE, `${topic.slug}.json`)); } catch { }

    if (!runClaude(buildPrompt(topic, date, samples, [...seenTitles], note))) {
      fail('claude 를 세 번 불렀지만 모두 실패했습니다 (사용량 한도로 보입니다)',
        `여기까지 ${written.length}건은 남아 있습니다. 다시 실행하면 이어서 씁니다.`);
    }
    const errs = validate(topic, date, seenTitles, seenSlugs);
    if (!errs.length) { ok = true; break; }
    note = errs.map((x) => `- ${x}`).join('\n');
    log(`  !! 규격 불통과 ${topic.slug}: ${errs.slice(0, 3).join(' / ')}`);
  }
  if (!ok) {
    try { fs.rmSync(path.join(QUEUE, `${topic.slug}.json`)); } catch { }
    log(`  건너뜀 — ${topic.slug} 가 ${RETRY + 1}회 모두 규격 미달`);
    continue;
  }

  const d = JSON.parse(fs.readFileSync(path.join(QUEUE, `${topic.slug}.json`), 'utf8'));
  seenTitles.add(d.title);
  seenSlugs.add(d.slug);
  written.push(d);
  try { fs.writeFileSync(LOCK, stamp()); } catch { }
  log(`  통과 ${date}  ${topic.slug} — ${d.title}`);
}

if (!written.length) fail('한 편도 규격을 통과하지 못했습니다');

log('렌더 검증 중…');
const renderErr = renderVerify(written);
if (renderErr) {
  written.forEach((d) => { try { fs.rmSync(path.join(QUEUE, `${d.slug}.json`)); } catch { } });
  fail('새 초안이 렌더를 깨뜨려 전부 되돌렸습니다', renderErr);
}
log('렌더 검증 통과');

if (GIT) {
  try {
    git(['add', '--', 'content/queue', 'content/topic-bank.json']);
    git(['-c', 'core.autocrlf=false', 'commit', '-q', '-m', `칼럼 큐 보충: ${written.length}편 (${plan[0].date} ~)`]);
    git(['push', '-q', 'origin', 'main']);
    log('GitHub 푸시 완료 — publish-queue 가 매일 00:10 KST 에 한 편씩 발행');
  } catch (e) {
    fail('커밋·푸시 실패', String(e.stdout || e.stderr || e.message));
  }
}

log(`─── 보충 완료 · ${written.length}편 (배정표 잔여 ${free.length - written.length}개) ───`);
try { if (fs.existsSync(DESK)) fs.rmSync(DESK); } catch { }
unlock();

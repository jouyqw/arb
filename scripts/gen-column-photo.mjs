/**
 * 칼럼용 사진을 만든다 — 구독 중인 Gemini 로 만들고 로컬 수신기로 받는다.
 *
 *   node scripts/gen-column-photo.mjs <파일명> "<장면 설명>"
 *
 * 2026-12-11 왜 이렇게 도나
 *   - 새 인물 사진은 이미지 생성 모델이 있어야 한다. API 키는 쓰지 않기로 했다.
 *   - Aside REPL 은 세션 폴더 밖으로 파일을 못 쓰고, 그 폴더는 세션이 끝나면 지워진다.
 *   - base64 를 화면으로 뽑으면 사진 한 장이 24만 자라 대화 비용이 터진다.
 *   - 페이지 안에서 127.0.0.1 로 fetch 하면 Gemini 보안정책이 막는다.
 *   그래서 ;;REPL 쪽 fetch;; 로 수신기(scripts/image-receiver.mjs)에 보낸다.
 *
 * 수신기를 먼저 띄워야 한다:  node scripts/image-receiver.mjs
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const ASIDE = 'C:/Users/c/AppData/Local/Aside/CLI/current/aside.exe';
const ROOT = path.resolve(import.meta.dirname, '..');
const OUT = path.join(ROOT, 'assets', '_gen');

const [name, scene] = process.argv.slice(2);
if (!name || !scene) {
  console.error('사용법: node scripts/gen-column-photo.mjs <파일명.jpg> "<장면 설명>"');
  process.exit(1);
}

// 사람 얼굴이 들어가는 사진이라 매번 다른 장면을 적어야 한다.
// 같은 문장을 쓰면 같은 그림이 나온다.
const prompt = `${scene} 한국의 실제 사무실이나 매장에서 찍은 것처럼, 자연광, `
  + '실사 사진풍, 가로 16:9, 글자나 로고는 넣지 말고, 과장되지 않은 담담한 분위기로.';

const script = `
const t = await openTab("https://gemini.google.com/app");
await sleep(6000);
await t.locator("div[contenteditable=true], textarea").first().click();
await t.keyboard.type(${JSON.stringify(prompt)}, { delay: 5 });
await t.keyboard.press("Enter");
let data = null;
for (let i = 0; i < 18; i++) {
  await sleep(6000);
  data = await t.evaluate(() => {
    const img = [...document.querySelectorAll("img")].filter((x) => x.naturalWidth > 600)[0];
    if (!img) return null;
    try {
      const c = document.createElement("canvas");
      c.width = img.naturalWidth; c.height = img.naturalHeight;
      c.getContext("2d").drawImage(img, 0, 0);
      return c.toDataURL("image/jpeg", 0.88);
    } catch (e) { return "ERR:" + e.message; }
  });
  if (data && !String(data).startsWith("ERR")) break;
}
if (!data || String(data).startsWith("ERR")) { console.log("FAIL"); }
else {
  const res = await fetch("http://127.0.0.1:8899/save?name=" + encodeURIComponent(${JSON.stringify(name)}), { method: "POST", body: data });
  console.log(res.status === 200 ? "OK" : "FAIL:" + res.status);
}
`;

const out = execFileSync(ASIDE, ['repl'], { input: script, encoding: 'utf8', timeout: 240000 });
const ok = out.includes('OK');
const file = path.join(OUT, name);
if (ok && fs.existsSync(file)) {
  console.log(`생성 ${name} · ${Math.round(fs.statSync(file).size / 1024)}KB`);
} else {
  console.error(`실패 ${name}\n${out.slice(-300)}`);
  process.exit(1);
}

/* 브라우저에서 만든 이미지를 받아 디스크에 쓰는 작은 수신기.
 *
 * 2026-12-08 Aside REPL 은 세션 폴더 밖으로 파일을 못 쓴다("Path escapes
 * Project and session roots"). 세션이 끝나면 그 폴더도 지워진다.
 * base64 를 화면으로 뽑으면 사진 한 장이 24만 자라 대화 비용이 터진다.
 * 그래서 ;;127.0.0.1 로만;; 받는 수신기를 띄우고 REPL 이 POST 로 건넨다.
 *
 *   node scripts/image-receiver.mjs
 *   POST http://127.0.0.1:8899/save?name=<파일명>   body: dataURL 또는 base64
 */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';

const PORT = Number(process.env.PORT || 8899);
const OUT = path.resolve(import.meta.dirname, '..', 'assets', '_gen');
fs.mkdirSync(OUT, { recursive: true });

http.createServer((req, res) => {
  const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' };
  if (req.method === 'OPTIONS') { res.writeHead(204, cors).end(); return; }
  if (req.method === 'GET' && req.url === '/ping') { res.writeHead(200, cors).end('pong'); return; }
  if (req.method !== 'POST' || !req.url.startsWith('/save')) { res.writeHead(404, cors).end('no'); return; }

  // 파일명에서 경로 문자를 빼 상위 폴더로 못 나가게 한다
  const name = (new URL(req.url, 'http://x').searchParams.get('name') || 'out.jpg')
    .replace(/[^A-Za-z0-9._-]/g, '_');

  const chunks = [];
  req.on('data', (c) => chunks.push(c));
  req.on('end', () => {
    try {
      const body = Buffer.concat(chunks).toString('utf8');
      const b64 = body.includes(',') ? body.slice(body.indexOf(',') + 1) : body;
      const buf = Buffer.from(b64, 'base64');
      if (buf.length < 2000) throw new Error(`너무 작다(${buf.length}B)`);
      fs.writeFileSync(path.join(OUT, name), buf);
      console.log(`받음 ${name} · ${buf.length} bytes`);
      res.writeHead(200, cors).end('ok');
    } catch (e) {
      console.log(`실패 ${name} · ${e.message}`);
      res.writeHead(500, cors).end('err');
    }
  });
}).listen(PORT, '127.0.0.1', () => console.log(`수신기 ${PORT} 대기 · ${OUT}`));

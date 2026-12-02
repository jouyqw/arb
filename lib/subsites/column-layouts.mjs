import {paragraphs,inline} from './editorial.mjs';
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export const formats=['journal','brief','guide','steps','focus'];
export function articleFormat(a){return formats[[...a.slug].reduce((n,c)=>(n*31+c.charCodeAt(0))>>>0,0)%5];}
export function columnArticle(k,s,a,link,variant){
 const format=variant||articleFormat(a), bullets=xs=>xs.map(x=>`<li>${inline(x)}</li>`).join('');
 const toc=`<nav class="ec-toc" aria-label="이 글의 순서"><details open><summary>이 글의 순서</summary><ol>${a.sections.map((v,i)=>`<li><a href="#section-${i}">${esc(v.heading)}</a></li>`).join('')}</ol></details></nav>`;
 const summary=`<aside class="ec-summary"><h2>먼저 확인할 내용</h2><ul>${bullets(a.summary)}</ul></aside>`;
 return `<main id="main" class="ec-page ec-${format}" data-format="${format}"><header class="ec-header"><div class="ec-heading"><nav class="ec-breadcrumb" aria-label="현재 위치"><a href="${link('/')}">홈</a><span>/</span><a href="${link('/column/')}">${esc(s.n)} 칼럼</a></nav><p class="ec-category">${esc(a.category)}</p><h1>${esc(a.title)}</h1><p class="ec-deck">${esc(a.description)}</p><p class="ec-meta">아비컴퍼니 <span>발행 ${a.datePublished}</span><span>수정 ${a.dateModified}</span></p></div>${format==='journal'||format==='focus'?`<figure class="ec-cover"><img src="/assets/subsites/${s.im}" alt="${esc(s.n)} 콘텐츠 연출 이미지" width="1672" height="941"></figure>`:''}</header><div class="ec-layout">${toc}<article class="ec-body">${summary}${a.sections.map((v,i)=>`<section id="section-${i}" class="ec-section">${format==='steps'?`<span class="ec-step">${i+1}</span>`:''}<h2>${esc(v.heading)}</h2>${paragraphs(v.paragraphs)}</section>`).join('')}<aside class="ec-check"><h2>적용 전 체크리스트</h2><ul>${bullets(a.checklist)}</ul></aside><footer class="ec-author"><strong>아비컴퍼니</strong><p>업종별 홈페이지와 콘텐츠의 구성·운영 방법을 정리합니다.</p><a href="${link('/column/')}">칼럼 목록으로 돌아가기</a></footer></article></div></main>`;
}

import {seoulDeadline} from './deadline-date.mjs';
const banner=document.querySelector('.sf-deadline');
if(banner){
 const sync=()=>{const d=seoulDeadline();banner.querySelector('.sf-month').textContent=d.month+'월 착수 상담 마감';banner.querySelector('.sf-count').setAttribute('aria-label','마감까지 '+d.days+'일');banner.querySelectorAll('.sf-digit').forEach((el,i)=>el.textContent=String(d.days).padStart(2,'0')[i]);banner.querySelector('.sf-next').textContent='마감 후 문의는 '+d.nextMonth+'월 착수로 순서대로 안내드립니다';};
 const size=()=>document.documentElement.style.setProperty('--sf-banner-height',banner.hidden?'0px':banner.getBoundingClientRect().height+'px');
 sync();size();new ResizeObserver(size).observe(banner);let timer;
 const schedule=()=>{clearTimeout(timer);sync();const now=Date.now(),offset=9*3600000,next=(Math.floor((now+offset)/86400000)+1)*86400000-offset;timer=setTimeout(schedule,Math.min(next-now+50,2147483647));};schedule();
 document.addEventListener('visibilitychange',()=>{if(!document.hidden)schedule()});window.addEventListener('pageshow',schedule);
 banner.querySelector('.sf-deadline-close').addEventListener('click',()=>{banner.hidden=true;size();document.querySelector('.sf-hero .sf-button')?.focus({preventScroll:true});});
}
const story=document.querySelector('.sf-why'),motion=matchMedia('(prefers-reduced-motion: reduce)');
if(story){const lines=[...story.querySelectorAll('.sf-why-line')],scene=story.querySelector('.sf-why-scene');let pending=false;
 const paint=()=>{pending=false;if(motion.matches){lines.forEach(el=>{el.style.opacity='';el.style.transform='';el.removeAttribute('aria-hidden')});return;}
 const travel=story.offsetHeight-scene.offsetHeight,p=Math.max(0,Math.min(1,-story.getBoundingClientRect().top/Math.max(1,travel)));
 lines.forEach((el,i)=>{let opacity=0,y=36;if(i===0){opacity=1;y=0;}const start=i===1?.27:.63,end=i===1?.39:.75;
 if(i>0){const q=Math.max(0,Math.min(1,(p-start)/(end-start)));opacity=q;y=36*(1-q);}
 if(i<2){const a=i===0?.27:.63,b=i===0?.39:.75,q=Math.max(0,Math.min(1,(p-a)/(b-a)));if(q>0){opacity=1-q;y=-36*q;}}
 el.style.opacity=opacity;el.style.transform='translateY('+y+'px)';el.setAttribute('aria-hidden',opacity<.5?'true':'false');});};
 const request=()=>{if(!pending){pending=true;requestAnimationFrame(paint)}};addEventListener('scroll',request,{passive:true});addEventListener('resize',request);motion.addEventListener('change',request);paint();
}

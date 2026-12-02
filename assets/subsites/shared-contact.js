(() => {
 if(document.getElementById('arb-contact-ui'))return;
 const style=document.createElement('link');style.rel='stylesheet';style.href='/assets/subsites/shared-contact.css?v=20261202b';document.head.append(style);
 const host=document.createElement('div');host.id='arb-contact-ui';
 host.innerHTML=`<aside class="arb-review" aria-label="홈페이지 제작 고객 후기"><button type="button" aria-label="후기 닫기">×</button><small>홈페이지 제작 고객 후기</small><strong>새로고침 인테리어</strong><p>홈페이지 제작 후 문의량이 늘었다는<br>피드백을 주셨습니다.</p><a href="https://interior-f5.com/" target="_blank" rel="noopener noreferrer">제작 홈페이지 보기 ↗</a></aside><nav class="arb-contact" aria-label="빠른 상담"><a class="arb-call" href="tel:01055010152"><span>전화 상담</span><small>010-5501-0152</small></a><a class="arb-chat" href="https://pf.kakao.com/_wxjxiSX/chat" target="_blank" rel="noopener noreferrer"><span>카카오톡 상담</span><small>프로젝트 문의 ↗</small></a></nav>`;
 document.body.append(host);host.querySelector('button').addEventListener('click',()=>host.querySelector('.arb-review').remove());
 const ribbon=document.createElement('aside');ribbon.className='arb-banner';ribbon.setAttribute('aria-label','홈페이지 제작 및 마케팅 상담');ribbon.innerHTML='<span>홈페이지 제작부터 검색·숏폼 마케팅까지</span><a href="https://pf.kakao.com/_wxjxiSX/chat" target="_blank" rel="noopener noreferrer">프로젝트 상담 ↗</a>';
 const hero=document.querySelector('.cinema-hero, .hero, main');if(hero)hero.after(ribbon);else document.body.prepend(ribbon);
 const labels={interior:['인테리어','시공 사진에 공사 범위와 선택 이유를 함께 설명하세요.','공간 유형·공사 범위·희망 일정을 안내하면 상담을 준비하기 쉽습니다.'],cleaning:['청소','포함 작업과 제외 작업을 공간별로 구분하세요.','공간 규모·현재 상태·희망 일정을 상담 전에 확인하세요.'],demolition:['철거','작업 범위와 현장 확인이 필요한 조건을 구분하세요.','사진만으로 확정하기 어려운 부분은 현장 확인 절차를 안내하세요.'],funeral:['장례식장','이용 상담과 조문객 방문 안내를 구분하세요.','위치·주차·연락처는 모바일 첫 화면에서 찾기 쉽게 보여주세요.'],insurance:['보험','운영 주체와 상담 가능한 범위를 명확히 소개하세요.','상품 관련 문구는 담당 검토 절차를 거친 내용으로 안내하세요.'],shortform:['숏폼','첫 장면에서 고객의 질문과 영상의 주제를 보여주세요.','영상 설명에서 관련 칼럼과 상담 페이지로 연결하세요.']};
 const key=document.body.dataset.site||'shortform',data=labels[key]||labels.shortform;
 const col=document.body.dataset.site?'/column/':'https://shortform.aubcompany.com/column/';
 if(document.querySelector('.ec-page,.column-board'))return;
 const section=document.createElement('section');section.className='arb-image-feature';
 section.setAttribute('aria-label',data[0]+' 이미지');
 section.innerHTML='<figure><img src="/assets/subsites/'+key+'-hero.png" alt="'+data[0]+' 업종 연출 이미지" width="1672" height="941" loading="lazy"><figcaption>업종 이해를 위한 연출 이미지</figcaption></figure>';
 ribbon.after(section);
})();

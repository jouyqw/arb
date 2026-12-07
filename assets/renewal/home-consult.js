(() => {
  const bar = document.querySelector('.consult-bar');
  const digits = bar.querySelectorAll('b');
  const offset = 9 * 60 * 60 * 1000;
  let timer;

  function refresh() {
    clearTimeout(timer);
    const now = Date.now();
    const korea = new Date(now + offset);
    const year = korea.getUTCFullYear();
    const month = korea.getUTCMonth() + 1;
    const day = korea.getUTCDate();
    const last = new Date(Date.UTC(year, month, 0)).getUTCDate();
    const remaining = last - day;
    const number = String(remaining).padStart(2, '0');
    bar.querySelector('.consult-label').textContent = month + '월 착수 상담 마감';
    bar.querySelector('.consult-date').textContent = '이번 달 접수는 ' + month + '월 ' + last + '일까지';
    bar.querySelector('.consult-next').textContent = '마감 후 문의는 ' + (month % 12 + 1) + '월 착수로 순서대로 안내드립니다.';
    bar.querySelector('.consult-count').setAttribute('aria-label', remaining ? '마감까지 ' + remaining + '일' : '오늘 마감');
    digits.forEach((digit, index) => { digit.textContent = number[index]; });
    timer = setTimeout(refresh, Date.UTC(year, month - 1, day + 1) - offset - now);
  }

  refresh();
  bar.hidden = false;
  document.body.classList.add('consult-open');
  window.addEventListener('pageshow', refresh);
  document.addEventListener('visibilitychange', refresh);
  function dismiss() {
    clearTimeout(timer);
    bar.hidden = true;
    document.body.classList.remove('consult-open');
    window.removeEventListener('pageshow', refresh);
    document.removeEventListener('visibilitychange', refresh);
  }
  bar.querySelector('button').addEventListener('click', dismiss);
  bar.querySelector('a').addEventListener('click', dismiss);
})();

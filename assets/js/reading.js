(() => {
  'use strict';
  const outline = document.querySelector('.outline');
  if (outline) {
    const wide = matchMedia('(min-width: 1080px)');
    outline.open = wide.matches;
    wide.addEventListener('change', () => { outline.open = wide.matches; });
    const links = Array.from(outline.querySelectorAll('a'));
    const headings = links.map(link => document.getElementById(link.getAttribute('href').slice(1)));
    outline.addEventListener('click', event => {
      if (!wide.matches && event.target.closest('a')) outline.open = false;
    });
    let active;
    let frame;
    function currentHeading() {
      frame = null;
      const offset = document.querySelector('.mast').offsetHeight + 48;
      let selected = 0;
      headings.forEach((heading, i) => { if (heading?.getBoundingClientRect().top <= offset) selected = i; });
      if (active === links[selected]) return;
      active?.removeAttribute('aria-current');
      active = links[selected];
      active.setAttribute('aria-current', 'location');
      const toc = active.parentNode;
      if (wide.matches && (active.offsetTop < toc.scrollTop || active.offsetTop + active.offsetHeight > toc.scrollTop + toc.clientHeight)) {
        toc.scrollTop = active.offsetTop - toc.clientHeight / 3;
      }
    }
    window.addEventListener('scroll', () => {
      if (!frame) frame = requestAnimationFrame(currentHeading);
    }, {passive:true});
    currentHeading();
  }
  document.querySelectorAll('.content .anchor').forEach(a => {
    a.setAttribute('aria-label', a.parentElement.textContent.trim() + ' 링크');
  });
  document.querySelectorAll('.code-header button').forEach(button => {
    button.type = 'button';
    button.textContent = '복사';
    button.setAttribute('aria-label', '코드 복사');
    button.setAttribute('aria-live', 'polite');
    let timer;
    button.addEventListener('click', async () => {
      const block = button.parentElement.nextElementSibling;
      const code = block.querySelector('.rouge-code pre') || block.querySelector('code') || block;
      try {
        await navigator.clipboard.writeText(code.textContent);
        button.textContent = '복사됨';
      } catch (_) {
        const range = document.createRange();
        range.selectNodeContents(code);
        const selection = getSelection();
        selection.removeAllRanges();
        selection.addRange(range);
        button.textContent = '선택됨 · 직접 복사';
      }
      clearTimeout(timer);
      timer = setTimeout(() => { button.textContent = '복사'; }, 2200);
    });
  });
  const dialog = document.querySelector('.viewer');
  if (dialog?.showModal) {
    const image = new Image();
    document.querySelectorAll('.content a.img-link').forEach(link => {
      if (link.href !== link.querySelector('img')?.src) return;
      link.addEventListener('click', event => {
        if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
        event.preventDefault();
        image.alt = link.querySelector('img').alt;
        image.src = link.href;
        dialog.append(image);
        dialog.showModal();
      });
    });
    dialog.addEventListener('click', event => {
      if (event.target === image) image.classList.toggle('zoomed');
      else dialog.close();
    });
    dialog.addEventListener('close', () => image.classList.remove('zoomed'));
  }
})();

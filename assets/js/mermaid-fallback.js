(() => {
  'use strict';
  const sources = document.querySelectorAll('pre > code.language-mermaid');
  if (!window.mermaid || !sources.length) return;
  let version = 0;
  async function draw() {
    const render = ++version;
    const dark = document.documentElement.dataset.mode === 'dark';
    mermaid.initialize({startOnLoad: false, securityLevel: 'strict', theme: dark ? 'dark' : 'default'});
    for (const [i, code] of sources.entries()) {
      if (render !== version) return;
      const source = code.parentElement;
      const diagram = source.nextElementSibling?.matches('.mermaid') ? source.nextElementSibling : document.createElement('div');
      try {
        const { svg } = await mermaid.render('diagram-' + render + '-' + i, code.textContent);
        if (render !== version) return;
        diagram.className = 'mermaid';
        diagram.innerHTML = svg;
        source.after(diagram);
        source.hidden = true;
      } catch (error) {
        source.hidden = false;
        diagram.remove();
        console.warn('다이어그램을 그릴 수 없어 원문을 표시합니다.', error);
      }
    }
  }
  document.addEventListener('theme-change', draw);
  draw();
})();

(() => {
  'use strict';
  const params = () => new URL(location.href).searchParams;

  function startBlog(catalog) {
    const form = catalog.querySelector('form');
    const search = form.elements.q;
    const sort = catalog.querySelector('select[name=sort]');
    const results = catalog.querySelector('#results');
    const status = catalog.querySelector('.search-note');
    const empty = catalog.querySelector('.empty');
    const pager = catalog.querySelector('.pager');
    const heading = catalog.querySelector('.sort-row h2');
    const pageSize = 10;
    const normalize = value => value.normalize('NFKC').toLowerCase().replace(/\s+/g, '');
    function highlight(node, value) {
      const text = node.textContent;
      const start = value ? text.toLowerCase().indexOf(value.toLowerCase()) : -1;
      if (start < 0) {
        if (node.querySelector('mark')) node.textContent = text;
        return;
      }
      const mark = document.createElement('mark');
      mark.textContent = text.slice(start, start + value.length);
      node.replaceChildren(text.slice(0, start), mark, text.slice(start + value.length));
    }
    const rows = Array.from(results.children, node => {
      const link = node.querySelector('h3 a');
      const tags = JSON.parse(node.dataset.tags);
      return {
        node, title: link.textContent, url: new URL(link.href).pathname, tags,
        text: normalize([node.textContent, ...tags, node.dataset.event].join(' '))
      };
    });
    let index;
    let pending;
    let generation = 0;

    async function fullText() {
      if (!pending) {
        pending = fetch(catalog.dataset.index).then(response => {
          if (!response.ok) throw Error('index');
          return response.json();
        }).then(entries => {
          const map = new Map(entries.map(entry => [
            entry.url, normalize(Object.values(entry).flat().join(' '))
          ]));
          if (rows.some(row => !map.has(row.url))) throw Error('incomplete');
          return map;
        }).catch(error => { pending = null; throw error; });
      }
      return pending;
    }
    function pageLink(label, number, current) {
      const url = new URL(location.href);
      if (number === 1) url.searchParams.delete('page');
      else url.searchParams.set('page', number);
      const a = document.createElement('a');
      a.href = url;
      a.textContent = label;
      if (number === current) a.setAttribute('aria-current', 'page');
      pager.append(a);
    }
    function drawPagination(current, total) {
      pager.replaceChildren();
      if (total < 2) return;
      if (current > 1) pageLink('이전', current - 1, current);
      for (let i = 1; i <= total; i++) {
        if (i === 1 || i === total || Math.abs(i - current) < 2) pageLink(i, i, current);
        else if (Math.abs(i - current) === 2) pager.append('…');
      }
      if (current < total) pageLink('다음', current + 1, current);
    }
    async function show() {
      const token = ++generation;
      const { q, section, tag, activity } = Object.fromEntries(new FormData(form));
      const query = normalize(q);
      status.hidden = true;
      if (query && !index) {
        status.textContent = '본문 검색을 준비하고 있습니다.';
        status.hidden = false;
        try {
          index = await fullText();
          if (generation !== token) return;
          status.hidden = true;
        } catch (_) {
          if (generation !== token) return;
          status.textContent = '본문 검색을 불러오지 못했습니다. 제목, 요약과 분류에서 검색합니다. 검색 버튼으로 다시 시도할 수 있습니다.';
        }
      }
      const matches = rows.filter(row => {
        const data = row.node.dataset;
        return (!section || section === data.section) && (!tag || row.tags.includes(tag)) &&
          (!activity || activity === data.activity || activity === data.event) &&
          (!query || (index?.get(row.url) || row.text).includes(query));
      });
      if (sort.value === 'old') matches.reverse();
      if (sort.value === 'name') matches.sort((a, b) => a.title.localeCompare(b.title, 'ko'));
      const pages = Math.ceil(matches.length / pageSize);
      const page = Math.max(1, Math.min(pages, parseInt(params().get('page'), 10) || 1));
      const start = (page - 1) * pageSize;
      const visible = matches.slice(start, start + pageSize);
      for (const {node} of visible) {
        node.querySelectorAll('h3 a, p').forEach(part => highlight(part, q.trim()));
      }
      results.replaceChildren(...visible.map(row => row.node));
      empty.hidden = matches.length > 0;
      heading.firstChild.textContent = query ? '검색 결과 ' : (activity || section || tag ? '필터 결과 ' : '전체 글 ');
      heading.querySelector('strong').textContent = matches.length + '편';
      drawPagination(page, pages);
    }
    function restore() {
      const state = params();
      search.value = state.get('q') || '';
      const radios = Array.from(form.querySelectorAll('input[name=section]'));
      const selected = radios.find(input => input.value === state.get('section'));
      (selected || radios[0]).checked = true;
      for (const name of ['tag', 'activity']) {
        const input = form.elements[name];
        input.value = state.get(name) || '';
        if (!input.value) input.value = '';
      }
      sort.value = state.get('sort') || 'new';
      if (!sort.value) sort.value = 'new';
      show();
    }
    function update() {
      const url = new URL(location.pathname, location.origin);
      for (const [key, value] of new FormData(form)) {
        if (value.trim()) url.searchParams.set(key, value.trim());
      }
      if (sort.value !== 'new') url.searchParams.set('sort', sort.value);
      if (url.href !== location.href) history.pushState(null, '', url);
      show();
    }
    function reset() {
      if (location.search || location.hash) history.pushState(null, '', location.pathname);
      restore();
      search.focus();
    }
    form.addEventListener('submit', event => { event.preventDefault(); update(); });
    form.addEventListener('change', event => { if (event.target !== search) update(); });
    search.addEventListener('input', () => { if (!search.value) update(); });
    sort.addEventListener('change', update);
    form.addEventListener('reset', event => { event.preventDefault(); reset(); });
    empty.querySelector('button').addEventListener('click', reset);
    pager.addEventListener('click', event => {
      const link = event.target.closest('a');
      if (!link || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      history.pushState(null, '', link.href);
      show();
      heading.tabIndex = -1;
      heading.focus({preventScroll: true});
      heading.scrollIntoView({block: 'start'});
    });
    window.addEventListener('popstate', restore);
    window.addEventListener('pageshow', event => { if (event.persisted) restore(); });
    catalog.classList.add('ready');
    restore();
    if (location.hash === '#search') search.focus();
  }

  function startGames(catalog) {
    const container = catalog.querySelector('.game-groups');
    if (!container.children.length) return;
    const events = Array.from(container.children);
    const eventIds = new Map(events.map(group => [group.querySelector('h2').textContent, group.id]));
    const allRows = events.flatMap(group => Array.from(group.querySelectorAll('li')));
    const template = events[0].cloneNode(false);
    const summary = events[0].querySelector('summary');
    const modes = catalog.querySelectorAll('[data-view]');
    // A repeated click on the same fragment does not fire popstate.
    catalog.querySelectorAll('[data-event-link]').forEach(link => {
      link.addEventListener('click', event => {
        if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
        const group = document.getElementById(decodeURIComponent(link.hash.slice(1)));
        if (group) group.open = true;
      });
    });
    function render() {
      const view = params().get('view') === 'field' ? 'field' : 'event';
      const groups = new Map();
      for (const row of allRows) {
        const key = row.dataset[view];
        if (!groups.has(key)) groups.set(key, []);
        groups.get(key).push(row);
      }
      const fragment = document.createDocumentFragment();
      let target;
      for (const [key, items] of groups) {
        const group = template.cloneNode(false);
        group.id = view === 'field' ? items[0].dataset.fieldId : eventIds.get(key);
        const header = summary.cloneNode(true);
        header.querySelector('h2').textContent = key;
        header.querySelector('.count').textContent = items.length + '편';
        const list = document.createElement('ul');
        list.className = 'games';
        list.append(...items);
        group.append(header, list);
        group.open = !fragment.childElementCount;
        if (new URL('#' + group.id, location.href).hash === location.hash) target = group;
        fragment.append(group);
      }
      container.replaceChildren(fragment);
      if (target) { target.open = true; target.scrollIntoView(); }
      modes.forEach(button => button.setAttribute('aria-pressed', button.dataset.view === view));
    }
    modes.forEach(button => button.addEventListener('click', () => {
      const url = new URL(location.pathname, location.origin);
      if (button.dataset.view === 'field') url.searchParams.set('view', 'field');
      history.pushState(null, '', url);
      render();
    }));
    window.addEventListener('popstate', render);
    catalog.classList.add('ready');
    render();
  }
  const blog = document.querySelector('[data-catalog]');
  const games = document.querySelector('[data-games]');
  if (blog) startBlog(blog);
  if (games) startGames(games);
})();

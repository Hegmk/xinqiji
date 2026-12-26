/* 稼轩行迹 · 应用层：行迹面板、时间轴、相逢录、词卷与词笺弹窗 */
(function () {
  'use strict';

  const data = window.XINJI_DATA;
  const { events, places, chapters, people, poems, references } = data;
  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));
  const esc = value => String(value).replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
  const pad2 = n => String(n).padStart(2, '0');
  const reduceMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const chapterById = Object.fromEntries(chapters.map(c => [c.id, c]));
  const eventById = Object.fromEntries(events.map(e => [e.id, e]));
  // Poems are filed by their own chronological chapter. `event` is the related map stop;
  // a few poems (e.g. 客中行, 哭宣城善酿纪叟) are anchored to a station in another chapter.
  const poemChapterId = p => p.chapter || eventById[p.event].chapter;
  const chapterForPoem = p => chapterById[poemChapterId(p)];
  const eventIndexById = Object.fromEntries(events.map((e, i) => [e.id, i]));
  const peopleGroups = [
    { id: 'all', label: '全部相逢' }, { id: 'zhiji', label: '知己同袍' }, { id: 'shiyou', label: '师友僚属' },
    { id: 'qinren', label: '至亲' }, { id: 'shilu', label: '朝野相逢' }
  ];

  const state = {
    active: Math.max(0, events.findIndex(e => e.id === ((data.meta && data.meta.defaultEvent) || events[0].id))),
    poemQuery: '', poemChapter: 'all', poemOnlyFamous: false, peopleGroup: 'all',
    autoTimer: null, playEnded: false, peopleHighlightTimer: 0,
    dialogList: poems.map(p => p.id), dialogPos: 0, lastFocus: null
  };
  let map = null;

  // ---------- 页眉 ----------
  const header = $('#siteHeader');
  const nav = $('#primaryNav');
  const menuToggle = $('#menuToggle');
  function closeNav() {
    nav.classList.remove('is-open'); menuToggle.setAttribute('aria-expanded', 'false');
    menuToggle.setAttribute('aria-label', '打开导航菜单'); document.body.classList.remove('nav-open');
  }
  menuToggle.addEventListener('click', () => {
    const open = !nav.classList.contains('is-open');
    nav.classList.toggle('is-open', open); menuToggle.setAttribute('aria-expanded', String(open));
    menuToggle.setAttribute('aria-label', open ? '关闭导航菜单' : '打开导航菜单');
    document.body.classList.toggle('nav-open', open);
  });
  nav.addEventListener('click', e => { if (e.target.closest('a')) closeNav(); });
  document.addEventListener('click', e => { if (nav.classList.contains('is-open') && !e.target.closest('.site-header')) closeNav(); });

  const sections = $$('main > section[id]');
  const navLinks = $$('.nav-link');
  const backTop = $('#backTop');
  function updateChrome() {
    const y = window.scrollY || window.pageYOffset;
    header.classList.toggle('is-scrolled', y > 24);
    backTop.classList.toggle('is-visible', y > 720);
    let current = '';
    for (const sec of sections) {
      if (sec.getBoundingClientRect().top <= 170) current = sec.id;
    }
    navLinks.forEach(a => {
      const on = a.getAttribute('href') === '#' + current;
      a.classList.toggle('is-active', on);
      if (on) a.setAttribute('aria-current', 'location'); else a.removeAttribute('aria-current');
    });
  }
  window.addEventListener('scroll', updateChrome, { passive: true });
  backTop.addEventListener('click', () => window.scrollTo({ top: 0, behavior: reduceMotion() ? 'auto' : 'smooth' }));

  // ---------- 数据统计 ----------
  const counts = { events: events.length, places: Object.keys(places).length, poems: poems.length, people: people.length, chapters: chapters.length };
  $$('[data-stat]').forEach(el => { el.textContent = pad2(counts[el.dataset.stat] || 0); });

  // ---------- 卷首 · 六幕 ----------
  function renderChapters() {
    $('#chapterGrid').innerHTML = chapters.map(ch => {
      const evs = events.filter(e => e.chapter === ch.id);
      const poemCount = poems.filter(p => poemChapterId(p) === ch.id).length;
      return `<button type="button" class="chapter-card chapter-card--${ch.id}" data-chapter="${ch.id}" aria-label="第${ch.numeral}幕 ${esc(ch.name)}，${ch.years}，查看行迹">
        <span class="chapter-watermark" aria-hidden="true">${ch.roman}</span>
        <span class="chapter-top"><span class="chapter-numeral">${ch.numeral}</span><span class="chapter-roman">${ch.roman} · ${esc(ch.en.split('·')[0].trim())}</span><span class="chapter-years">${ch.years}</span></span>
        <span class="chapter-name">${esc(ch.name)}</span>
        <span class="chapter-subtitle">${esc(ch.subtitle)}</span>
        <span class="chapter-summary">${esc(ch.summary)}</span>
        <span class="chapter-foot"><span>${evs.length} 站行旅 <i></i> ${poemCount} 首词篇</span><span class="chapter-enter">进入此幕 <b aria-hidden="true">→</b></span></span>
      </button>`;
    }).join('');
  }
  $('#chapterGrid').addEventListener('click', e => {
    const card = e.target.closest('[data-chapter]'); if (!card) return;
    const idx = events.findIndex(ev => ev.chapter === card.dataset.chapter);
    if (idx >= 0) selectEvent(idx, { scroll: true, fly: true, updateHash: true, source: 'user' });
  });

  // ---------- 行迹图 · 事件面板 ----------
  const panel = $('#eventPanel');
  function renderEventPanel() {
    const ev = events[state.active], ch = chapterById[ev.chapter], place = places[ev.place];
    const cast = ev.cast.map(c => {
      const person = people.find(p => p.id === c.id);
      return `<button type="button" class="cast-chip" data-person="${person.id}" aria-label="查看人物 ${esc(person.name)}（${esc(c.role)}）"><span class="cast-seal" aria-hidden="true">${esc(person.seal)}</span><span class="cast-text"><strong>${esc(person.name)}</strong><small>${esc(c.role)}</small></span></button>`;
    }).join('');
    const poemCards = ev.poems.map(pid => {
      const p = poems.find(x => x.id === pid);
      return `<button type="button" class="panel-poem${p.famous ? ' is-famous' : ''}" data-open-poem="${p.id}" aria-label="展卷阅读《${esc(p.title)}》">
        <span class="panel-poem-top"><span>${p.famous ? '名篇 · ' : ''}词 · ${p.id.slice(1)}</span><span>${esc(p.date)}${p.disputed ? ` · ${esc(p.disputedLabel || '系年有异说')}` : ''}</span></span>
        <span class="panel-poem-title">${esc(p.title)}</span>
        <span class="panel-poem-place"><i aria-hidden="true"></i>${esc(p.place)}</span>
        <span class="panel-poem-excerpt">${p.excerpt.map(line => `<span>${esc(line)}</span>`).join('')}</span>
        <span class="panel-poem-more"><span>展卷读全词</span><span aria-hidden="true">↗</span></span>
      </button>`;
    }).join('');
    panel.innerHTML = `<div class="event-inner">
      <p class="event-overline"><span>第 <b>${pad2(state.active + 1)}</b> 站 <i>/</i> 共 ${pad2(events.length)} 站</span><span class="event-over-chapter"><i>${ch.numeral}</i>${esc(ch.name)}</span></p>
      <h3 class="event-title">${esc(ev.title)}</h3>
      <p class="event-place"><span class="event-place-mark" aria-hidden="true"></span><strong>${esc(place.name)}</strong><span>${esc(place.modern)}</span></p>
      <p class="event-dates"><span>${esc(ev.dateLabel)}</span><i></i><span>${esc(ev.era)}</span><i></i><span>${esc(ev.age)}</span><span class="event-kicker">${esc(ev.kicker)}</span></p>
      <p class="event-summary">${esc(ev.summary)}</p>
      <aside class="event-aside"><span class="aside-badge">考辨</span><p>${esc(ev.aside)}</p></aside>
      ${ev.cast.length ? `<section class="event-cast" aria-label="此行相逢"><div class="event-subhead"><h4>此行相逢</h4><span>${ev.cast.length} 人</span></div><div class="cast-list">${cast}</div></section>` : ''}
      <section class="event-poems" aria-label="相关词篇"><div class="event-subhead"><h4>相关词篇</h4><span>${ev.poems.length} 首</span></div>
        ${poemCards || '<div class="event-no-poem"><span aria-hidden="true">空</span><p>此时词还没有落笔。<br>先读这一程山河。</p></div>'}
      </section>
    </div>`;
    panel.scrollTop = 0;
  }
  panel.addEventListener('click', e => {
    const chip = e.target.closest('[data-person]'); if (!chip) return;
    revealPerson(chip.dataset.person);
  });

  // ---------- 时间轴与自动漫游 ----------
  const bar = $('#journeyBar');
  function renderTimeline() {
    const chapterButtons = chapters.map(ch => `<button type="button" class="journey-chapter" data-jump-chapter="${ch.id}" aria-label="前往${esc(ch.name)}（${ch.years}）"><span>${ch.numeral}</span>${esc(ch.name)}</button>`).join('');
    const dots = events.map((ev, i) => `<button type="button" class="event-dot" data-jump-index="${i}" style="left:${(i / (events.length - 1) * 100).toFixed(3)}%" title="${esc(ev.dateLabel + ' · ' + ev.title)}" aria-label="第${i + 1}站，${esc(ev.dateLabel)}，${esc(ev.title)}"><span class="sr-only">${esc(ev.dateLabel)}</span></button>`).join('');
    bar.innerHTML = `<div class="journey-controls">
        <button type="button" class="journey-arrow" id="prevEvent" aria-label="上一站" title="上一站（←）"><span aria-hidden="true">←</span></button>
        <button type="button" class="journey-play" id="playJourney" aria-label="自动漫游" aria-pressed="false"><span class="play-icon" aria-hidden="true"></span><span id="playLabel">自动漫游</span></button>
        <button type="button" class="journey-arrow" id="nextEvent" aria-label="下一站" title="下一站（→）"><span aria-hidden="true">→</span></button>
      </div>
      <div class="journey-main">
        <div class="journey-readout"><span class="journey-chapter-name" id="journeyChapter"></span><span class="journey-position" id="journeyPosition"></span><span class="journey-keys" aria-hidden="true">← → 切换　空格 播放</span></div>
        <div class="journey-scroll" id="journeyScroll"><div class="journey-track" id="journeyTrack">
          <div class="journey-chapters" role="group" aria-label="按人生阶段跳转">${chapterButtons}</div>
          <div class="journey-dots" role="group" aria-label="${events.length}站行旅">${dots}</div>
        </div></div>
      </div>`;
  }
  function updatePlayUI() {
    const btn = $('#playJourney'); if (!btn) return;
    const playing = !!state.autoTimer;
    btn.classList.toggle('is-playing', playing);
    btn.setAttribute('aria-pressed', String(playing));
    const label = playing ? '暂停漫游' : state.active === events.length - 1 ? '重新漫游' : '自动漫游';
    $('#playLabel').textContent = label; btn.setAttribute('aria-label', label);
  }
  function stopAuto() {
    if (state.autoTimer) { clearInterval(state.autoTimer); state.autoTimer = null; }
    updatePlayUI();
  }
  function startAuto() {
    if (state.autoTimer) return;
    if (state.active === events.length - 1) selectEvent(0, { fly: true, source: 'playback', updateHash: true });
    state.autoTimer = setInterval(() => {
      if (state.active >= events.length - 1) { stopAuto(); return; }
      selectEvent(state.active + 1, { fly: true, source: 'playback', updateHash: true });
      if (state.active >= events.length - 1) stopAuto();
    }, 5200);
    updatePlayUI();
  }
  function toggleAuto() {
    if (state.autoTimer) stopAuto();
    else startAuto();
  }
  function updateTimelineActive() {
    const ev = events[state.active], ch = chapterById[ev.chapter];
    const jc = $('#journeyChapter'), jp = $('#journeyPosition'); if (!jc) return;
    jc.textContent = `${ch.numeral} · ${ch.name}`;
    jp.textContent = `第 ${state.active + 1} / ${events.length} 站 · ${ev.dateLabel}`;
    $$('[data-jump-index]', bar).forEach(btn => {
      const i = Number(btn.dataset.jumpIndex), on = i === state.active;
      btn.classList.toggle('is-active', on); btn.classList.toggle('is-past', i < state.active);
      if (on) btn.setAttribute('aria-current', 'step'); else btn.removeAttribute('aria-current');
    });
    $$('[data-jump-chapter]', bar).forEach(btn => {
      const on = btn.dataset.jumpChapter === ch.id;
      btn.classList.toggle('is-active', on); if (on) btn.setAttribute('aria-current', 'true'); else btn.removeAttribute('aria-current');
    });
    const prev = $('#prevEvent'), next = $('#nextEvent');
    if (prev) prev.disabled = state.active === 0;
    if (next) next.disabled = state.active === events.length - 1;
    const sc = $('#journeyScroll'), dot = $(`.event-dot[data-jump-index="${state.active}"]`, bar);
    if (sc && dot && sc.scrollWidth > sc.clientWidth + 2) {
      const target = Math.max(0, dot.offsetLeft + dot.offsetWidth / 2 - sc.clientWidth / 2);
      sc.scrollTo({ left: target, behavior: reduceMotion() ? 'auto' : 'smooth' });
    }
    updatePlayUI();
  }
  bar.addEventListener('click', e => {
    const dot = e.target.closest('[data-jump-index]');
    if (dot) { selectEvent(Number(dot.dataset.jumpIndex), { fly: true, source: 'user', updateHash: true }); return; }
    const chBtn = e.target.closest('[data-jump-chapter]');
    if (chBtn) { const idx = events.findIndex(ev => ev.chapter === chBtn.dataset.jumpChapter); if (idx >= 0) selectEvent(idx, { fly: true, source: 'user', updateHash: true }); return; }
    if (e.target.closest('#prevEvent')) { goRelative(-1); return; }
    if (e.target.closest('#nextEvent')) { goRelative(1); return; }
    if (e.target.closest('#playJourney')) toggleAuto();
  });
  function goRelative(delta) {
    const idx = Math.min(events.length - 1, Math.max(0, state.active + delta));
    if (idx !== state.active) selectEvent(idx, { fly: true, source: 'user', updateHash: true });
  }

  function scrollToAtlas() {
    const atlas = document.getElementById('atlas');
    atlas.scrollIntoView({ behavior: reduceMotion() ? 'auto' : 'smooth', block: 'start' });
  }
  function selectEvent(index, options = {}) {
    const { scroll = false, fly = true, updateHash = true, source = 'user' } = options;
    index = Math.min(events.length - 1, Math.max(0, index));
    if (source === 'user') stopAuto();
    state.active = index;
    renderEventPanel();
    updateTimelineActive();
    if (map) map.setActive(index);
    if (fly && map) map.focusActive(true);
    if (updateHash) {
      try { history.replaceState(null, '', '#atlas/' + events[index].id); } catch (e) { /* file:// 等环境忽略 */ }
    }
    if (scroll) requestAnimationFrame(scrollToAtlas);
  }

  // ---------- 相逢录 ----------
  function renderPeopleFilters() {
    $('#peopleFilters').innerHTML = peopleGroups.map(g => {
      const count = g.id === 'all' ? people.length : people.filter(p => p.group === g.id).length;
      return `<button type="button" class="filter-pill" data-people-group="${g.id}" aria-pressed="${g.id === state.peopleGroup}">${g.label}<span>${count}</span></button>`;
    }).join('');
  }
  function renderPeople() {
    const visible = people.filter(p => state.peopleGroup === 'all' || p.group === state.peopleGroup);
    $('#peopleCount').textContent = state.peopleGroup === 'all' ? `共 ${people.length} 位相逢` : `显示 ${visible.length} 位 · 共 ${people.length} 位`;
    renderPeopleFilters();
    $('#peopleGrid').innerHTML = visible.map((p, i) => {
      const links = p.events.map(id => eventById[id]).filter(Boolean).map(ev => `<button type="button" class="person-event" data-goto-event="${ev.id}" aria-label="前往${esc(ev.dateLabel + ' ' + places[ev.place].name)}"><span>${esc(ev.dateLabel)}</span>${esc(places[ev.place].name)}</button>`).join('');
      return `<article class="person-card" id="person-${p.id}" data-group="${p.group}" style="--d:${i}">
        <div class="person-top"><span class="person-seal" aria-hidden="true">${esc(p.seal)}</span><div class="person-heading"><span class="person-tag">${esc(p.tag)}</span><h3>${esc(p.name)}</h3><p class="person-role">${esc(p.role)}</p></div></div>
        <p class="person-note">${esc(p.note)}</p>
        <blockquote class="person-quote"><p>“${esc(p.quote)}”</p><cite>${esc(p.quoteFrom)}</cite></blockquote>
        <div class="person-foot"><span class="person-foot-label">循迹 ${p.events.length} 站</span><div class="person-events">${links}</div></div>
      </article>`;
    }).join('');
  }
  $('#peopleFilters').addEventListener('click', e => {
    const btn = e.target.closest('[data-people-group]'); if (!btn) return;
    state.peopleGroup = btn.dataset.peopleGroup; renderPeople();
  });
  $('#peopleGrid').addEventListener('click', e => {
    const btn = e.target.closest('[data-goto-event]'); if (!btn) return;
    const idx = eventIndexById[btn.dataset.gotoEvent]; if (idx === undefined) return;
    selectEvent(idx, { scroll: true, fly: true, source: 'user', updateHash: true });
  });
  function revealPerson(id) {
    const person = people.find(p => p.id === id); if (!person) return;
    stopAuto();
    if (state.peopleGroup !== 'all') { state.peopleGroup = 'all'; renderPeople(); }
    const card = document.getElementById('person-' + id); if (!card) return;
    closeNav();
    if (state.peopleHighlightTimer) window.clearTimeout(state.peopleHighlightTimer);
    $$('.person-card.is-highlight').forEach(el => el.classList.remove('is-highlight'));
    requestAnimationFrame(() => {
      card.scrollIntoView({ behavior: reduceMotion() ? 'auto' : 'smooth', block: 'center' });
      card.classList.add('is-highlight');
      state.peopleHighlightTimer = window.setTimeout(() => card.classList.remove('is-highlight'), 3200);
    });
  }

  // ---------- 词卷 ----------
  function poemMatches(p, term) {
    if (!term) return true;
    const ev = eventById[p.event], ch = chapterForPoem(p);
    const haystack = [p.title, p.date, p.place, p.lines.join(''), p.note, ev.title, places[ev.place].name, ch.name].join('').toLowerCase().replace(/\s+/g, '');
    return haystack.includes(term);
  }
  function filteredPoems() {
    const term = state.poemQuery.toLowerCase().replace(/\s+/g, '');
    return poems.filter(p => (state.poemChapter === 'all' || poemChapterId(p) === state.poemChapter) && (!state.poemOnlyFamous || p.famous) && poemMatches(p, term));
  }
  function renderPoemFilters() {
    const all = `<button type="button" class="filter-pill" data-poem-chapter="all" aria-pressed="${state.poemChapter === 'all'}">全部<span>${poems.length}</span></button>`;
    const famous = `<button type="button" class="filter-pill filter-famous" data-poem-famous aria-pressed="${state.poemOnlyFamous}"><b aria-hidden="true">✦</b>名篇<span>${poems.filter(p => p.famous).length}</span></button>`;
    $('#poemFilters').innerHTML = all + famous + chapters.map(ch => {
      const n = poems.filter(p => poemChapterId(p) === ch.id).length;
      return `<button type="button" class="filter-pill" data-poem-chapter="${ch.id}" aria-pressed="${state.poemChapter === ch.id}"><i>${ch.numeral}</i>${esc(ch.name)}<span>${n}</span></button>`;
    }).join('');
  }
  function renderPoems() {
    const list = filteredPoems(), hasFilter = state.poemQuery !== '' || state.poemChapter !== 'all' || state.poemOnlyFamous;
    renderPoemFilters();
    $('#poemCount').textContent = hasFilter ? `从 ${poems.length} 首中，寻得 ${list.length} 首${state.poemOnlyFamous ? '名篇' : ''}` : `共收录 ${poems.length} 首稼轩词 · 按行旅先后编次`;
    $('#poemEmpty').hidden = list.length > 0; $('#poemGrid').hidden = list.length === 0;
    $$('[data-poem-chapter]', $('#poemFilters')).forEach(b => b.setAttribute('aria-pressed', String(b.dataset.poemChapter === state.poemChapter)));
    $('#poemGrid').innerHTML = list.map((p, i) => {
      const ch = chapterForPoem(p);
      return `<button type="button" class="poem-card" data-open-poem="${p.id}" data-chapter="${ch.id}" style="--d:${i}" aria-label="展卷阅读《${esc(p.title)}》，${esc(p.date)}，作于${esc(p.place)}">
        <span class="poem-card-top"><span class="poem-card-no">NO. ${p.id.slice(1)}</span><span class="poem-card-chapter">${ch.numeral} · ${esc(ch.name)}</span>${p.famous ? '<span class="poem-flag poem-flag--famous">名篇</span>' : ''}${p.disputed ? `<span class="poem-flag">${esc(p.disputedLabel || '系年异说')}</span>` : ''}</span>
        <span class="poem-card-title">${esc(p.title)}</span>
        <span class="poem-card-excerpt">${p.excerpt.map(line => `<span>${esc(line)}</span>`).join('')}</span>
        <span class="poem-card-foot"><span class="poem-card-place"><i aria-hidden="true"></i>${esc(p.place)}</span><span class="poem-card-more">读全词 <b aria-hidden="true">↗</b></span></span>
      </button>`;
    }).join('');
  }
  const searchInput = $('#poemSearch'), searchClear = $('#poemSearchClear');
  searchInput.addEventListener('input', () => {
    state.poemQuery = searchInput.value.trim(); searchClear.hidden = searchInput.value.length === 0; renderPoems();
  });
  searchClear.addEventListener('click', () => { searchInput.value = ''; state.poemQuery = ''; searchClear.hidden = true; renderPoems(); searchInput.focus(); });
  $('#poemFilters').addEventListener('click', e => {
    const famousBtn = e.target.closest('[data-poem-famous]');
    if (famousBtn) { state.poemOnlyFamous = !state.poemOnlyFamous; renderPoems(); return; }
    const btn = e.target.closest('[data-poem-chapter]'); if (!btn) return;
    state.poemChapter = btn.dataset.poemChapter; renderPoems();
  });
  $('#poemReset').addEventListener('click', () => {
    searchInput.value = ''; state.poemQuery = ''; state.poemChapter = 'all'; state.poemOnlyFamous = false; searchClear.hidden = true; renderPoems();
  });

  // ---------- 词笺弹窗 ----------
  const dialog = $('#poemDialog'), dialogBody = $('#poemDialogBody'), dialogPaper = $('#poemDialogPaper');
  function renderDialogPoem() {
    const p = poems.find(x => x.id === state.dialogList[state.dialogPos]); if (!p) return;
    const ev = eventById[p.event], ch = chapterForPoem(p);
    dialogBody.innerHTML = `<p class="dialog-kicker"><span>${ch.numeral} · ${esc(ch.name)}</span><span>第 ${state.dialogPos + 1} / ${state.dialogList.length} 首</span></p>
      <h2 id="poemDialogTitle">${esc(p.title)}</h2>
      <p class="dialog-meta"><span>${esc(p.date)}</span><i></i><span>${esc(p.place)}</span>${p.disputed ? `<em>${esc(p.disputedLabel || '系年有异说')}</em>` : ''}</p>
      <div class="dialog-ornament" aria-hidden="true"><i></i><span>词</span><i></i></div>
      <div class="dialog-lines" aria-label="全词">${p.lines.map(line => `<p>${esc(line)}</p>`).join('')}</div>
      <div class="dialog-note"><span class="dialog-note-label">词后</span><p>${esc(p.note)}</p></div>
      <div class="dialog-foot"><button type="button" class="dialog-nav" data-poem-nav="-1" aria-label="上一首">← 上一首</button><a class="dialog-atlas-link" href="#atlas/${ev.id}" data-dialog-atlas="${ev.id}">${esc(p.place)}　赴此站 →</a><button type="button" class="dialog-nav" data-poem-nav="1" aria-label="下一首">下一首 →</button></div>`;
    dialogPaper.scrollTop = 0;
  }
  function openPoem(id, trigger) {
    const fromGrid = trigger && trigger.closest('#poemGrid');
    let list = fromGrid ? filteredPoems().map(p => p.id) : poems.map(p => p.id);
    let pos = list.indexOf(id);
    if (pos < 0) { list = poems.map(p => p.id); pos = list.indexOf(id); }
    if (pos < 0) return;
    state.dialogList = list; state.dialogPos = pos; state.lastFocus = trigger || document.activeElement;
    renderDialogPoem();
    if (!dialog.open) { document.body.classList.add('modal-open'); dialog.showModal(); }
    dialogPaper.scrollTop = 0;
  }
  function stepPoem(dir) {
    state.dialogPos = (state.dialogPos + dir + state.dialogList.length) % state.dialogList.length;
    renderDialogPoem();
  }
  document.addEventListener('click', e => {
    const btn = e.target.closest('[data-open-poem]'); if (!btn) return;
    e.preventDefault(); openPoem(btn.dataset.openPoem, btn);
  });
  dialog.addEventListener('click', e => {
    const navBtn = e.target.closest('[data-poem-nav]'); if (navBtn) { stepPoem(Number(navBtn.dataset.poemNav)); return; }
    const atlasLink = e.target.closest('[data-dialog-atlas]');
    if (atlasLink) {
      e.preventDefault(); const idx = eventIndexById[atlasLink.dataset.dialogAtlas]; dialog.close();
      if (idx !== undefined) selectEvent(idx, { scroll: true, fly: true, source: 'user', updateHash: true });
      return;
    }
    if (e.target === dialog) dialog.close();
  });
  $('#poemDialogClose').addEventListener('click', () => dialog.close());
  dialog.addEventListener('close', () => {
    document.body.classList.remove('modal-open');
    const target = state.lastFocus; state.lastFocus = null;
    if (target && typeof target.focus === 'function' && document.contains(target)) window.setTimeout(() => target.focus({ preventScroll: true }), 0);
  });

  // ---------- 参考资料 ----------
  function renderReferences() {
    $('#referenceList').innerHTML = references.map((r, i) => {
      const title = r.url ? `<a href="${esc(r.url)}" target="_blank" rel="noopener noreferrer">${esc(r.title)}<span aria-hidden="true">↗</span></a>` : `<span class="reference-title">${esc(r.title)}</span>`;
      return `<li class="reference-item"><span class="reference-num">${pad2(i + 1)}</span><div><div class="reference-head"><span class="reference-kind">${esc(r.kind)}</span>${title}</div><p>${esc(r.note)}</p></div></li>`;
    }).join('');
  }

  // ---------- 键盘与地址 ----------
  document.addEventListener('keydown', e => {
    if (dialog.open) return;
    if (e.key === 'Escape') { if (nav.classList.contains('is-open')) { closeNav(); menuToggle.focus(); } return; }
    const target = e.target;
    const typing = target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT' || target.isContentEditable);
    if (typing || e.altKey || e.ctrlKey || e.metaKey) return;
    if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
      e.preventDefault(); goRelative(e.key === 'ArrowRight' ? 1 : -1);
    } else if (e.key === ' ' || e.code === 'Space') {
      if (target && target.closest && target.closest('button, a')) return;
      e.preventDefault(); toggleAuto();
      const stage = document.querySelector('.atlas-card');
      if (state.autoTimer && stage && stage.getBoundingClientRect().top > window.innerHeight * 0.55) scrollToAtlas();
    }
  });
  function eventIndexFromHash() {
    const m = /^#atlas\/(e\d+)$/.exec(window.location.hash || '');
    if (!m) return -1;
    const idx = eventIndexById[m[1]]; return idx === undefined ? -1 : idx;
  }
  window.addEventListener('hashchange', () => {
    const idx = eventIndexFromHash();
    if (idx >= 0) selectEvent(idx, { scroll: true, fly: true, source: 'hash', updateHash: false });
    else if (window.location.hash === '#atlas') closeNav();
  });

  // ---------- 地图与初始化 ----------
  function selectPlace(placeKey) {
    const visits = events.map((e, i) => e.place === placeKey ? i : -1).filter(i => i >= 0);
    if (!visits.length) return;
    const next = visits.find(i => i > state.active);
    selectEvent(next !== undefined ? next : visits[0], { fly: true, source: 'user', updateHash: true });
  }
  function init() {
    renderChapters(); renderTimeline(); renderPeople(); renderPoemFilters(); renderPoems(); renderReferences();
    const hashIndex = eventIndexFromHash();
    if (hashIndex >= 0) state.active = hashIndex;
    map = window.XINJIMap.createMap({ onPinSelect: selectPlace });
    map.setActive(state.active);
    renderEventPanel(); updateTimelineActive(); updateChrome();
    const narrow = window.matchMedia('(max-width: 760px)').matches;
    if (hashIndex >= 0 || narrow) map.focusActive(false); else map.overview(false);
    if (hashIndex >= 0) window.setTimeout(scrollToAtlas, 0);
    // 滚动显现（仅装饰，不影响内容可访问性）
    if ('IntersectionObserver' in window && !reduceMotion()) {
      const revealEls = $$('[data-reveal]');
      const io = new IntersectionObserver(entries => {
        entries.forEach(entry => { if (entry.isIntersecting) { entry.target.classList.add('is-visible'); io.unobserve(entry.target); } });
    // 单列时整张词卷/相逢录很高，固定 6% 阈值会让首屏可见部分仍被判定为“未进入视口”。
    // 只要任意一部分露出（含底部 4% 留白）就显现，避免锚点直达后长时间空白。
    }, { threshold: 0, rootMargin: '0px 0px -4% 0px' });
      revealEls.forEach(el => { el.classList.add('reveal'); io.observe(el); });
    }
  }
  init();
})();

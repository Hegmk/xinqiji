/* 稼轩行迹 · 互动宋图
 * 一个无依赖的 SVG + HTML 图层地图：等距投影底图、手绘式路线、相机推拉与拖拽缩放。
 */
(function () {
  'use strict';

  const NS = 'http://www.w3.org/2000/svg';
  // 北界取北纬 50.93°，把蒙古高原与东北纳入同一幅形势图。
  const W = 1560, H = 1110;
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const easeInOut = t => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
  const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  // The political shapes are deliberately schematic, clipped to the real Natural Earth coastline.
  const ridges = [
    [644,391,6,16,11],[700,385,7,17,12],[770,381,6,16,10],[840,390,7,16,11],
    [620,486,6,15,10],[690,472,7,15,10],[765,482,6,16,11],
    [262,592,6,16,11],[330,558,7,16,12],[405,545,6,15,10],[486,560,5,15,9],
    [922,620,5,15,9],[1010,600,6,15,10],[1122,640,5,15,8],[1206,608,5,15,8],
    [1168,712,6,15,9],[1112,770,5,14,8],[980,740,5,15,8]
  ];


  function ridgeMarkup() {
    let d = '';
    for (const [x, y0, n, w, h] of ridges) {
      const y = y0 + (50.93 - 45.2) * 33.2;
      d += `M${x} ${y}`;
      for (let i = 0; i < n; i++) {
        const hh = h * (i % 3 === 1 ? 0.74 : i % 3 === 2 ? 1.08 : 1);
        d += `l${w / 2} ${-hh}l${w / 2} ${hh}`;
      }
    }
    return `<path class="mountains" d="${d}"/>`;
  }

  function createMap(options) {
    const data = window.XINJI_DATA, geo = window.XINJI_GEO;
    const geoLabels = geo.labels.map(l => [l.text, l.x, l.y, l.cls, l.id]);
    const events = data.events, places = data.places;
    const onPinSelect = options.onPinSelect || function () {};
    const viewport = document.getElementById('mapViewport');
    const world = document.getElementById('mapWorld');
    const svg = document.getElementById('songMap');
    const pinsEl = document.getElementById('mapPins');
    const zhouLabelsEl = document.getElementById('zhouLabels');
    const zhouFeatures = (window.TANG_ZHOU && window.TANG_ZHOU.features) || [];
    const zhouById = {};
    zhouFeatures.forEach(f => { zhouById[f.id] = f; });
    const routeLayerPlaceholder = '<g class="route-layer" id="routeLayer"></g>';
    pinsEl.setAttribute('role', 'group');
    pinsEl.setAttribute('aria-label', '行迹地点，点击可切换至该地');

    // ---------- 绘制底图 ----------
    const labels = geoLabels.map(([text, x, y, cls, id]) => `<text class="geo-label geo-label--${cls} geo-label--${id || cls}" x="${x}" y="${y}" text-anchor="middle">${text}</text>`).join('');
    const regionFills = geo.regions.map(r => `<path class="territory territory--${r.id}" d="${r.d}"/>`).join('');
    const regionBoundaries = geo.frontiers.map(d => `<path d="${d}"/>`).join('');
    const zhouCells = zhouFeatures.map(f => `<path class="zhou-cell" data-zhou="${f.id}" data-circuit="${f.circuit}" d="${f.d}"/>`).join('');
    svg.innerHTML = `
      <defs>
        <radialGradient id="seaGrad" cx="48%" cy="44%" r="76%">
          <stop offset="0" stop-color="#225657"/><stop offset=".55" stop-color="#123d40"/><stop offset="1" stop-color="#081f23"/>
        </radialGradient>
        <linearGradient id="tangGrad" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stop-color="#f3e6ca"/><stop offset=".5" stop-color="#e8d5ae"/><stop offset="1" stop-color="#d6bd91"/>
        </linearGradient>
        <pattern id="paperDots" width="24" height="24" patternUnits="userSpaceOnUse">
          <circle cx="4" cy="5" r=".9" fill="#7b643f" opacity=".33"/><circle cx="16" cy="17" r=".7" fill="#7b643f" opacity=".25"/>
        </pattern>
        <path id="landPath" d="${geo.land}"/>
        <clipPath id="landClip"><use href="#landPath"/></clipPath>
      </defs>
      <rect width="${W}" height="${H}" fill="url(#seaGrad)"/>
      <g class="sea-rings" fill="none" stroke="#9cc1ba" stroke-opacity=".08">
        <ellipse cx="1280" cy="520" rx="170" ry="78"/><ellipse cx="1280" cy="520" rx="236" ry="112"/>
        <ellipse cx="1280" cy="520" rx="304" ry="148"/><ellipse cx="240" cy="80" rx="210" ry="95"/>
      </g>
      <g class="graticule" fill="none" stroke="#bfd8ce" stroke-opacity=".09" stroke-width=".8" stroke-dasharray="2 7">
        <path d="M200 0V1110M500 0V1110M800 0V1110M1100 0V1110M1400 0V1110"/>
        <path d="M0 180H1560M0 330H1560M0 480H1560M0 630H1560M0 780H1560M0 930H1560M0 1080H1560"/>
      </g>
      <use href="#landPath" transform="translate(2 7)" fill="#031316" opacity=".65"/>
      <use href="#landPath" fill="#163b38" stroke="#7da398" stroke-opacity=".32" stroke-width=".9" vector-effect="non-scaling-stroke"/>
      <use href="#landPath" fill="#334c45"/>
      <g clip-path="url(#landClip)" class="territory-layer">
        ${regionFills}
        <use href="#landPath" fill="url(#paperDots)" opacity=".3"/>
        <path class="map-rivers" d="${geo.rivers}"/>
        <path class="map-lakes" d="${geo.lakes}"/>
        <g class="mountain-layer">${ridgeMarkup()}</g>
      </g>
      <g clip-path="url(#landClip)"><g class="zhou-layer" id="zhouLayer" aria-hidden="true">${zhouCells}</g></g>
      <use href="#landPath" fill="none" stroke="#91b6a8" stroke-opacity=".5" stroke-width="1.05" vector-effect="non-scaling-stroke"/>
      <g class="region-outline" fill="none" stroke="#7c592f" stroke-opacity=".68" stroke-width="1.25" stroke-dasharray="5 4" vector-effect="non-scaling-stroke">${regionBoundaries}</g>
      ${routeLayerPlaceholder}
      <g class="geo-labels">${labels}</g>`;

    const routeLayer = document.getElementById('routeLayer');
    const zhouLayer = document.getElementById('zhouLayer');
    const points = events.map(e => {
      const p = places[e.place];
      return { x: (p.lon - 91.5) * 40, y: (50.93 - p.lat) * 33.2 };
    });
    const visits = {};
    events.forEach((e, i) => { (visits[e.place] = visits[e.place] || []).push(i); });

    // ---------- 平滑路线 ----------
    function segmentD(i) {
      const p1 = points[i - 1], p2 = points[i];
      const p0 = points[Math.max(0, i - 2)], p3 = points[Math.min(events.length - 1, i + 1)];
      const c1 = { x: p1.x + (p2.x - p0.x) / 6, y: p1.y + (p2.y - p0.y) / 6 };
      const c2 = { x: p2.x - (p3.x - p1.x) / 6, y: p2.y - (p3.y - p1.y) / 6 };
      return `M${p1.x.toFixed(2)} ${p1.y.toFixed(2)}C${c1.x.toFixed(2)} ${c1.y.toFixed(2)} ${c2.x.toFixed(2)} ${c2.y.toFixed(2)} ${p2.x.toFixed(2)} ${p2.y.toFixed(2)}`;
    }
    const segEls = [];
    for (let i = 1; i < events.length; i++) {
      const p = document.createElementNS(NS, 'path');
      p.setAttribute('d', segmentD(i));
      p.setAttribute('class', 'route-seg');
      p.dataset.index = String(i);
      routeLayer.appendChild(p);
      segEls.push(p);
    }

    // ---------- 地点图钉 ----------
    const pinEls = {};
    Object.keys(places).forEach(key => {
      const p = places[key], evs = visits[key] || [];
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'place-pin' + (p.rank === 1 ? ' is-major' : '');
      btn.dataset.place = key;
      btn.style.setProperty('--dx', p.dx + 'px');
      btn.style.setProperty('--dy', p.dy + 'px');
      btn.setAttribute('aria-label', `${p.name}，${p.modern}，行迹 ${evs.length} 站${p.rank > 1 ? '，点击查看' : ''}`);
      btn.title = `${p.name} · ${p.modern}`;
      btn.innerHTML = `<span class="pin-dot" aria-hidden="true"></span><span class="place-label">${p.name}${evs.length > 1 ? `<sup>${evs.length}</sup>` : ''}</span>`;
      btn.addEventListener('click', ev => {
        if (suppressClick) { ev.preventDefault(); return; }
        onPinSelect(key);
      });
      pinsEl.appendChild(btn);
      pinEls[key] = btn;
    });

    // ---------- 唐代府州：标签、点选与说明卡 ----------
    const mapStage = document.getElementById('mapStage');
    const zhouToggle = document.getElementById('mapZhou');
    const zhouReadout = document.getElementById('zhouReadout');
    const zhouReadoutClose = document.getElementById('zhouReadoutClose');
    const zhouOut = {
      circuit: document.getElementById('zhouReadoutCircuit'),
      type: document.getElementById('zhouReadoutType'),
      name: document.getElementById('zhouReadoutName'),
      seat: document.getElementById('zhouReadoutSeat'),
      modern: document.getElementById('zhouReadoutModern'),
      note: document.getElementById('zhouReadoutNote')
    };
    const zhouLabelEls = {}, zhouLabelSizes = {};
    let openZhouId = '', hoverZhouId = '';
    zhouFeatures.forEach(f => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'zhou-label';
      btn.dataset.zhou = f.id;
      btn.tabIndex = -1;
      btn.innerHTML = `<span>${f.name}</span>`;
      btn.setAttribute('aria-label', `${f.name}，${f.circuit}，治所${f.seat}，${f.modern}${f.note ? '。' + f.note : ''}点击查看治所说明`);
      btn.addEventListener('click', ev => {
        if (suppressClick) { ev.preventDefault(); return; }
        ev.stopPropagation();
        openZhou(f.id);
      });
      zhouLabelsEl.appendChild(btn);
      zhouLabelEls[f.id] = btn;
    });

    function openZhou(id) {
      const f = zhouById[id];
      if (!f || !state.zhouOn) return;
      if (openZhouId && openZhouId !== id) {
        zhouLabelEls[openZhouId].classList.remove('is-open');
        const previous = zhouLayer.querySelector(`.zhou-cell[data-zhou="${openZhouId}"]`);
        if (previous) previous.classList.remove('is-selected');
      }
      openZhouId = id;
      zhouOut.circuit.textContent = f.circuit;
      zhouOut.type.textContent = f.type;
      zhouOut.name.textContent = f.name;
      zhouOut.seat.textContent = f.seat;
      zhouOut.modern.textContent = f.modern;
      zhouOut.note.textContent = f.note;
      zhouReadout.hidden = false;
      mapStage.classList.add('has-readout');
      zhouLabelEls[id].classList.add('is-open');
      const cell = zhouLayer.querySelector(`.zhou-cell[data-zhou="${id}"]`);
      if (cell) cell.classList.add('is-selected');
      render();
    }
    function closeZhou(shouldRender = true) {
      if (!openZhouId) return;
      const oldId = openZhouId;
      const restoreFocus = zhouReadout.contains(document.activeElement);
      openZhouId = '';
      zhouLabelEls[oldId].classList.remove('is-open');
      const oldCell = zhouLayer.querySelector(`.zhou-cell[data-zhou="${oldId}"]`);
      if (oldCell) oldCell.classList.remove('is-selected');
      zhouReadout.hidden = true;
      mapStage.classList.remove('has-readout');
      if (shouldRender) render();
      if (restoreFocus) {
        const label = zhouLabelEls[oldId];
        if (label && !label.classList.contains('is-hidden')) label.focus({ preventScroll: true });
        else viewport.focus({ preventScroll: true });
      }
    }
    function updateZhouHover(id) {
      if (id && !zhouById[id]) id = '';
      if (id === hoverZhouId) return;
      if (hoverZhouId) {
        const oldCell = zhouLayer.querySelector(`.zhou-cell[data-zhou="${hoverZhouId}"]`);
        if (oldCell) oldCell.classList.remove('is-hover');
        zhouLabelEls[hoverZhouId].classList.remove('is-peek');
      }
      hoverZhouId = id;
      if (hoverZhouId) {
        const cell = zhouLayer.querySelector(`.zhou-cell[data-zhou="${hoverZhouId}"]`);
        if (cell) cell.classList.add('is-hover');
        zhouLabelEls[hoverZhouId].classList.add('is-peek');
      }
    }
    function setZhouVisible(on) {
      if (state.zhouOn === on) return;
      if (!on) {
        closeZhou(false);
        updateZhouHover('');
      }
      state.zhouOn = on;
      viewport.classList.toggle('is-zhou-off', !on);
      zhouToggle.classList.toggle('is-active', on);
      zhouToggle.setAttribute('aria-pressed', String(on));
      if (on) measureLabels();
      render();
    }
    zhouLayer.addEventListener('click', ev => {
      const cell = ev.target.closest('.zhou-cell');
      if (!cell || !state.zhouOn) return;
      if (suppressClick) { ev.preventDefault(); return; }
      ev.stopPropagation();
      openZhou(cell.dataset.zhou);
    });
    zhouReadoutClose.addEventListener('click', () => closeZhou());
    zhouToggle.addEventListener('click', () => setZhouVisible(!state.zhouOn));
    document.addEventListener('keydown', ev => {
      if (ev.key === 'Escape' && openZhouId) closeZhou();
    });

    // 标签避让：镜头推近后，为相邻地名留出可读的间距。
    // 被让位的图钉仍可点击，悬停或键盘聚焦时会重新亮出标签。
    const labelOrder = Object.keys(pinEls);
    const zhouLabelOrder = zhouFeatures.slice().sort((a, b) => (a.rank - b.rank) || ((b.area || 0) - (a.area || 0)) || a.name.localeCompare(b.name, 'zh-Hans-CN'));
    const labelSizes = {};
    let uiRects = [];
    function measureLabels() {
      for (const key of labelOrder) {
        const label = pinEls[key].querySelector('.place-label');
        labelSizes[key] = { w: label.offsetWidth || 64, h: label.offsetHeight || 24 };
      }
      for (const f of zhouFeatures) {
        const span = zhouLabelEls[f.id].querySelector('span');
        const w = span.offsetWidth, h = span.offsetHeight;
        zhouLabelSizes[f.id] = w ? { w, h } : { w: f.name.length * 11.5 + 8, h: 17 };
      }
    }
    function measureUiRects() {
      const frame = viewport.getBoundingClientRect();
      // 标题、控件、图例与指北针在视口外层，但同样覆盖在地图上，避让时须一并量入。
      const stage = viewport.parentElement;
      uiRects = ['.map-title', '.map-controls', '.map-legend', '.map-hint', '.map-compass'].map(sel => {
        const el = stage.querySelector(sel);
        if (!el) return null;
        const r = el.getBoundingClientRect();
        if (r.width < 1 || r.height < 1) return null;
        return { left: r.left - frame.left - 3, top: r.top - frame.top - 3, right: r.right - frame.left + 3, bottom: r.bottom - frame.top + 3 };
      }).filter(Boolean);
    }
    function updateLabelDeclutter(positions, detail) {
      const activeKey = events[state.activeIndex].place;
      const ordered = labelOrder.slice().sort((a, b) => {
        if (a === activeKey) return -1;
        if (b === activeKey) return 1;
        return (places[a].rank - places[b].rank) || ((visits[b] || []).length - (visits[a] || []).length);
      });
      const placed = uiRects.slice();
      for (const key of ordered) {
        const pin = pinEls[key];
        // 全图沿用“只标大地方”的克制：小地点仍留在图上，靠近它的镜头才报上名来。
        const shownInOverview = key === activeKey || places[key].rank === 1;
        if (!detail && !shownInOverview) { pin.classList.remove('is-label-tucked'); continue; }
        const size = labelSizes[key] || { w: 64, h: 24 };
        const p = places[key], pos = positions[key];
        const cx = pos.x + p.dx, cy = pos.y + p.dy;
        const gap = key === activeKey ? 0 : 4;
        const rect = { left: cx - size.w / 2 - gap, right: cx + size.w / 2 + gap, top: cy - size.h / 2 - gap, bottom: cy + size.h / 2 + gap };
        const clash = placed.some(o => rect.left < o.right && rect.right > o.left && rect.top < o.bottom && rect.bottom > o.top);
        const offscreen = rect.left < 4 || rect.top < 4 || rect.right > state.w - 4 || rect.bottom > state.h - 4;
        const hide = key !== activeKey && (clash || offscreen);
        pin.classList.toggle('is-label-tucked', hide);
        if (!hide) placed.push({ left: cx - size.w / 2, right: cx + size.w / 2, top: cy - size.h / 2, bottom: cy + size.h / 2 });
      }
      // 府州名也不压住行迹光点：镜头推近时多留一分，全图则只用光点本身的大小。
      const dotPad = detail ? 8 : 2;
      for (const key of labelOrder) {
        const pos = positions[key];
        placed.push({ left: pos.x - dotPad, right: pos.x + dotPad, top: pos.y - dotPad, bottom: pos.y + dotPad });
      }

      // 府州名：全图只标大府重镇；镜头推近后从近到远、按等级逐层展开，并与行迹地名一同避让。
      if (!state.zhouOn) {
        for (const f of zhouFeatures) {
          const label = zhouLabelEls[f.id];
          label.classList.add('is-hidden');
          label.tabIndex = -1;
        }
        return;
      }
      const { s, tx, ty } = state.cam;
      const ratio = s / state.overview.s;
      const compact = state.w < 560;
      const maxStates = detail
        ? (compact ? (ratio >= 2.75 ? 15 : 11) : (ratio >= 2.75 ? 24 : 16))
        : (compact ? 8 : 12);
      const centerX = (state.w / 2 - tx) / s, centerY = (state.h / 2 - ty) / s;
      const orderedStates = zhouLabelOrder.slice().sort((a, b) => {
        if (a.id === openZhouId) return -1;
        if (b.id === openZhouId) return 1;
        if (a.rank === 1 && b.rank === 1) return ((b.area || 0) - (a.area || 0)) || a.name.localeCompare(b.name, 'zh-Hans-CN');
        if (a.rank !== b.rank) return a.rank - b.rank;
        return Math.hypot(a.labelX - centerX, a.labelY - centerY) - Math.hypot(b.labelX - centerX, b.labelY - centerY);
      });
      let shownStates = 0;
      for (const f of orderedStates) {
        const label = zhouLabelEls[f.id];
        const opened = f.id === openZhouId;
        const eligible = opened || f.rank === 1 || (detail && ratio >= 1.55 && f.rank === 2) || (detail && ratio >= 2.75 && f.rank === 3);
        if (!eligible || (!opened && shownStates >= maxStates)) {
          label.classList.add('is-hidden');
          label.tabIndex = -1;
          continue;
        }
        const size = zhouLabelSizes[f.id] || { w: 44, h: 18 };
        const cx = f.labelX * s + tx, cy = f.labelY * s + ty;
        const pad = opened ? 0 : 2;
        const rect = { left: cx - size.w / 2 - pad, right: cx + size.w / 2 + pad, top: cy - size.h / 2 - pad, bottom: cy + size.h / 2 + pad };
        const clash = placed.some(o => rect.left < o.right && rect.right > o.left && rect.top < o.bottom && rect.bottom > o.top);
        const offscreen = rect.left < 4 || rect.top < 4 || rect.right > state.w - 4 || rect.bottom > state.h - 4;
        const hide = !opened && (clash || offscreen);
        label.classList.toggle('is-hidden', hide);
        label.tabIndex = hide ? -1 : 0;
        if (!hide) {
          placed.push({ left: cx - size.w / 2, right: cx + size.w / 2, top: cy - size.h / 2, bottom: cy + size.h / 2 });
          shownStates++;
        }
      }
    }

    // ---------- 相机 ----------
    const state = {
      w: Math.max(viewport.clientWidth, 1), h: Math.max(viewport.clientHeight, 1),
      cam: { s: 0.5, tx: 0, ty: 0 }, overview: { s: 0.5, tx: 0, ty: 0 },
      activeIndex: 0, viewMode: 'overview', focusIndex: 0, raf: 0, resizeRaf: 0,
      zhouOn: true
    };
    let suppressClick = false, drag = null, ro = null;

    function measure() {
      state.w = Math.max(viewport.clientWidth, 1);
      state.h = Math.max(viewport.clientHeight, 1);
      const s = Math.min(state.w / W, state.h / H) * 0.965;
      state.overview = { s, tx: (state.w - W * s) / 2, ty: (state.h - H * s) / 2 };
    }
    function minScale() { return state.overview.s * 0.93; }
    function clampCam(cam) {
      const s = clamp(cam.s, minScale(), 4.6);
      const ww = W * s, wh = H * s;
      const pad = 90;
      return {
        s,
        tx: clamp(cam.tx, Math.min(pad - ww, state.w - ww - 20), Math.max(state.w - pad, 20)),
        ty: clamp(cam.ty, Math.min(pad - wh, state.h - wh - 20), Math.max(state.h - pad, 20))
      };
    }
    function targetOverview() { return { ...state.overview }; }
    function targetFocus(index) {
      const f = events[index].focus;
      const s = clamp(Math.min(state.w / f.w, state.h / f.h), minScale(), 3.4);
      return { s, tx: state.w / 2 - f.cx * s, ty: state.h / 2 - f.cy * s };
    }
    // 放大后东部与信州诸地相距很近。以当前站为先，其余按主次依次试排；
    // 放不下的标签暂时收起，悬停或键盘聚焦图钉时仍可唤出，绝不遮住当前站。
    function updatePlaceDeclutter(detail) {
      for (const key in pinEls) pinEls[key].classList.remove('is-tucked');
      if (!detail) return;
      const activeKey = events[state.activeIndex].place;
      const keys = Object.keys(pinEls).sort((a, b) => {
        if (a === activeKey) return -1;
        if (b === activeKey) return 1;
        const diff = places[a].rank - places[b].rank;
        return diff || a.localeCompare(b);
      });
      const vr = viewport.getBoundingClientRect();
      const placed = [];
      for (const key of keys) {
        const r = pinEls[key].querySelector('.place-label').getBoundingClientRect();
        const rect = { left: r.left - 3, right: r.right + 3, top: r.top - 3, bottom: r.bottom + 3 };
        if (key === activeKey) { placed.push(rect); continue; }
        const outside = rect.left < vr.left + 1 || rect.right > vr.right - 1 || rect.top < vr.top + 1 || rect.bottom > vr.bottom - 1;
        const clash = placed.some(o => rect.left < o.right && rect.right > o.left && rect.top < o.bottom && rect.bottom > o.top);
        if (outside || clash) pinEls[key].classList.add('is-tucked');
        else placed.push(rect);
      }
    }
    function render() {
      const { s, tx, ty } = state.cam;
      world.style.transform = `translate3d(${tx.toFixed(2)}px, ${ty.toFixed(2)}px, 0) scale(${s.toFixed(5)})`;
      const positions = {};
      for (const key in pinEls) {
        const p = places[key];
    const px = (p.lon - 91.5) * 40 * s + tx, py = (50.93 - p.lat) * 33.2 * s + ty;
        positions[key] = { x: px, y: py };
        pinEls[key].style.transform = `translate3d(${px.toFixed(2)}px, ${py.toFixed(2)}px, 0)`;
      }
      for (const f of zhouFeatures) {
        const bx = f.labelX * s + tx, by = f.labelY * s + ty;
        zhouLabelEls[f.id].style.transform = `translate3d(${bx.toFixed(2)}px, ${by.toFixed(2)}px, 0)`;
      }
      const detail = s > state.overview.s * 1.34;
      viewport.classList.toggle('is-detail', detail);
      viewport.classList.toggle('is-far', s < state.overview.s * 0.995);
      updateLabelDeclutter(positions, detail);
      updatePlaceDeclutter(detail);
    }
    function cancelFly() { if (state.raf) cancelAnimationFrame(state.raf); state.raf = 0; }
    function flyTo(target, animate) {
      cancelFly();
      const to = clampCam(target);
      if (!animate || reducedMotion()) { state.cam = to; render(); return; }
      const from = { ...state.cam }, start = performance.now(), dur = 980;
      const tick = now => {
        const t = clamp((now - start) / dur, 0, 1), e = easeInOut(t);
        state.cam = { s: lerp(from.s, to.s, e), tx: lerp(from.tx, to.tx, e), ty: lerp(from.ty, to.ty, e) };
        render();
        if (t < 1) state.raf = requestAnimationFrame(tick); else state.raf = 0;
      };
      state.raf = requestAnimationFrame(tick);
    }
    function overview(animate = true) {
      measure();
      state.viewMode = 'overview';
      flyTo(targetOverview(), animate);
    }
    function focusActive(animate = true) {
      measure();
      state.viewMode = 'focus';
      state.focusIndex = state.activeIndex;
      flyTo(targetFocus(state.activeIndex), animate);
    }
    function nudgeZoom(factor, px = state.w / 2, py = state.h / 2, animate = false) {
      cancelFly();
      state.viewMode = 'free';
      const s = clamp(state.cam.s * factor, minScale(), 4.6);
      const k = s / state.cam.s;
      const target = clampCam({ s, tx: px - (px - state.cam.tx) * k, ty: py - (py - state.cam.ty) * k });
      flyTo(target, animate);
    }
    function setActive(index) {
      if (openZhouId) closeZhou(false);
      state.activeIndex = index;
      const event = events[index];
      for (const key in pinEls) {
        const visitsForPlace = visits[key] || [];
        const pin = pinEls[key];
        pin.classList.toggle('is-active', key === event.place);
        pin.classList.toggle('is-visited', visitsForPlace.length > 0 && visitsForPlace[0] <= index);
        if (key === event.place) pin.setAttribute('aria-current', 'true'); else pin.removeAttribute('aria-current');
      }
      segEls.forEach(p => {
        const i = Number(p.dataset.index);
        p.classList.toggle('is-visited', i <= index);
        p.classList.toggle('is-current', i === index);
      });
      // 让当前路段上一枚光点缓缓行进
      routeLayer.querySelectorAll('.route-comet').forEach(n => n.remove());
      if (index > 0) {
        const comet = document.createElementNS(NS, 'circle');
        comet.setAttribute('r', '4.6');
        comet.setAttribute('class', 'route-comet');
        const mo = document.createElementNS(NS, 'animateMotion');
        mo.setAttribute('dur', '2.6s'); mo.setAttribute('repeatCount', 'indefinite'); mo.setAttribute('path', segmentD(index));
        comet.appendChild(mo);
        routeLayer.appendChild(comet);
      }
      render();
    }

    // ---------- 指针与键盘 ----------
    viewport.addEventListener('wheel', ev => {
      ev.preventDefault();
      const rect = viewport.getBoundingClientRect();
      const mx = ev.clientX - rect.left, my = ev.clientY - rect.top;
      const factor = Math.exp(-ev.deltaY * (ev.deltaMode === 1 ? 0.045 : 0.00125));
      nudgeZoom(clamp(factor, 0.78, 1.3), mx, my, false);
    }, { passive: false });

    viewport.addEventListener('dblclick', ev => {
      if (ev.target.closest('.place-pin, .zhou-cell, .zhou-label, .zhou-readout')) return;
      const rect = viewport.getBoundingClientRect();
      nudgeZoom(1.7, ev.clientX - rect.left, ev.clientY - rect.top, true);
    });

    viewport.addEventListener('pointermove', ev => {
      if (!state.zhouOn) return;
      const target = ev.target.closest ? ev.target.closest('.zhou-cell, .zhou-label') : null;
      updateZhouHover(target ? target.dataset.zhou : '');
    });
    viewport.addEventListener('pointerleave', () => updateZhouHover(''));

    viewport.addEventListener('pointerdown', ev => {
      if (ev.button !== undefined && ev.button !== 0) return;
      if (openZhouId && !ev.target.closest('.zhou-cell, .zhou-label')) closeZhou();
      cancelFly();
      drag = { id: ev.pointerId, x: ev.clientX, y: ev.clientY, tx: state.cam.tx, ty: state.cam.ty, moved: false };
    });
    window.addEventListener('pointermove', ev => {
      if (!drag || ev.pointerId !== drag.id) return;
      const dx = ev.clientX - drag.x, dy = ev.clientY - drag.y;
      if (!drag.moved && Math.hypot(dx, dy) > 4) {
        drag.moved = true; state.viewMode = 'free'; viewport.classList.add('is-dragging');
      }
      if (drag.moved) {
        ev.preventDefault();
        state.cam = clampCam({ s: state.cam.s, tx: drag.tx + dx, ty: drag.ty + dy });
        render();
      }
    }, { passive: false });
    function endDrag(ev) {
      if (!drag || (ev.pointerId !== undefined && ev.pointerId !== drag.id)) return;
      if (drag.moved) {
        suppressClick = true;
        window.setTimeout(() => { suppressClick = false; }, 60);
      }
      drag = null;
      viewport.classList.remove('is-dragging');
    }
    window.addEventListener('pointerup', endDrag);
    window.addEventListener('pointercancel', endDrag);

    viewport.addEventListener('keydown', ev => {
      if (ev.altKey || ev.ctrlKey || ev.metaKey) return;
      const step = 54;
      let handled = true;
      switch (ev.key) {
        case 'ArrowLeft': state.cam = clampCam({ ...state.cam, tx: state.cam.tx + step }); break;
        case 'ArrowRight': state.cam = clampCam({ ...state.cam, tx: state.cam.tx - step }); break;
        case 'ArrowUp': state.cam = clampCam({ ...state.cam, ty: state.cam.ty + step }); break;
        case 'ArrowDown': state.cam = clampCam({ ...state.cam, ty: state.cam.ty - step }); break;
        case '+': case '=': nudgeZoom(1.25); return;
        case '-': case '_': nudgeZoom(0.8); return;
        case '0': case 'Home': overview(true); return;
        default: handled = false;
      }
      if (handled) { cancelFly(); state.viewMode = 'free'; ev.preventDefault(); ev.stopPropagation(); render(); }
    });

    document.getElementById('mapZoomIn').addEventListener('click', () => nudgeZoom(1.28, state.w / 2, state.h / 2, true));
    document.getElementById('mapZoomOut').addEventListener('click', () => nudgeZoom(0.78, state.w / 2, state.h / 2, true));
    document.getElementById('mapOverview').addEventListener('click', () => overview(true));
    document.getElementById('mapFocus').addEventListener('click', () => focusActive(true));

    // ---------- 尺寸响应 ----------
    function handleResize() {
      const oldOverview = state.overview.s || 0.5;
      const previousMode = state.viewMode;
      const previousScaleRatio = state.cam.s / oldOverview;
      measure();
      measureUiRects();
      if (!state.cam.s) { state.cam = targetOverview(); render(); return; }
      if (previousMode === 'overview') state.cam = targetOverview();
      else if (previousMode === 'focus') state.cam = targetFocus(state.focusIndex || state.activeIndex);
      else {
        // 保持自由浏览时的相对视野
        const s = clamp(state.overview.s * previousScaleRatio, minScale(), 4.6);
        state.cam = clampCam({ s, tx: state.w / 2 - (state.w / 2 - state.cam.tx) * (s / state.cam.s), ty: state.h / 2 - (state.h / 2 - state.cam.ty) * (s / state.cam.s) });
      }
      render();
    }
    measureLabels();
    measureUiRects();
    measure();
    state.cam = targetOverview();
    render();
    if (document.fonts && document.fonts.ready) {
      document.fonts.ready.then(() => { measureLabels(); measureUiRects(); render(); }).catch(() => {});
    }
    if ('ResizeObserver' in window) {
      ro = new ResizeObserver(() => {
        if (state.resizeRaf) return;
        state.resizeRaf = requestAnimationFrame(() => { state.resizeRaf = 0; handleResize(); });
      });
      ro.observe(viewport);
    } else window.addEventListener('resize', handleResize);

    return {
      overview, focusActive, setActive,
      getActiveIndex: () => state.activeIndex,
      getViewMode: () => state.viewMode,
      getCamera: () => ({ ...state.cam, overview: { ...state.overview } }),
      destroy() { cancelFly(); if (ro) ro.disconnect(); }
    };
  }

  window.XINJIMap = { createMap };
})();

const catalogSearch = document.querySelector('#catalog-search');
if (catalogSearch) {
  const rows = [...document.querySelectorAll('[data-catalog-row]')];
  const count = document.querySelector('#catalog-count');
  const empty = document.querySelector('#catalog-empty');
  const future = document.querySelector('[data-catalog-future]');
  const update = () => {
    const query = catalogSearch.value.trim().toLocaleLowerCase();
    let visible = 0;
    for (const row of rows) {
      const hiddenFuture = future && row.closest('[data-catalog-future]') && !future.open;
      row.hidden = hiddenFuture || !row.textContent.toLocaleLowerCase().includes(query);
      if (!row.hidden) visible++;
    }
    count.textContent = `${visible} profile${visible === 1 ? '' : 's'} shown`;
    empty.hidden = visible > 0;
  };
  catalogSearch.addEventListener('input', update);
  future?.addEventListener('toggle', update);
  if (location.hash === '#future' && future) future.open = true;
  update();
}

const reelGrid = document.querySelector('#reel-grid');
if (reelGrid) {
  const search = document.querySelector('#reel-search');
  const filter = document.querySelector('#reel-filter');
  const sort = document.querySelector('#reel-sort');
  const count = document.querySelector('#reel-count');
  const empty = document.querySelector('#reel-empty');
  const cards = [...reelGrid.querySelectorAll('[data-reel-card]')];
  const update = () => {
    const query = search.value.trim().toLocaleLowerCase();
    const ordered = [...cards].sort((a, b) => {
      if (sort.value === 'views') return Number(b.dataset.views) - Number(a.dataset.views);
      return sort.value === 'oldest' ? a.dataset.date.localeCompare(b.dataset.date) : b.dataset.date.localeCompare(a.dataset.date);
    });
    reelGrid.replaceChildren(...ordered);
    let visible = 0;
    for (const card of ordered) {
      const matchesStatus = filter.value === 'all'
        || (filter.value === 'complete' ? card.dataset.status === 'complete'
          : filter.value === 'resolved' ? ['archived', 'metrics_unavailable'].includes(card.dataset.status)
            : filter.value === 'pending' ? card.dataset.status === 'pending'
              : !['complete', 'archived', 'metrics_unavailable', 'pending'].includes(card.dataset.status));
      card.hidden = !matchesStatus || !card.textContent.toLocaleLowerCase().includes(query);
      if (!card.hidden) visible++;
    }
    count.textContent = `${visible} reel${visible === 1 ? '' : 's'} shown`;
    empty.hidden = visible > 0;
  };
  search.addEventListener('input', update);
  filter.addEventListener('change', update);
  sort.addEventListener('change', update);
  for (const image of reelGrid.querySelectorAll('img')) image.addEventListener('error', () => { image.hidden = true; });
  update();
}

const countryMetric = document.querySelector('#country-metric');
if (countryMetric) {
  const marks = [...document.querySelectorAll('.country-mark circle')];
  const rows = [...document.querySelectorAll('.country-rank')];
  const title = document.querySelector('#country-ranking-title');
  const labels = { profiles: 'Profiles', comments: 'Average comments / profile', likes: 'Average likes / profile', views: 'Average views / profile', comments_total: 'Total comments', likes_total: 'Total likes', views_total: 'Total views / plays' };
  const format = (value) => new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 2 }).format(value);
  const update = () => {
    const metric = countryMetric.value;
    const values = [...marks, ...rows].map((node) => Number(node.dataset[metric] || 0));
    const max = Math.max(...values, 1);
    for (const mark of marks) {
      const value = Number(mark.dataset[metric] || 0);
      mark.setAttribute('r', String(5 + Math.sqrt(value / max) * 27));
      mark.parentElement.setAttribute('aria-label', `${mark.parentElement.dataset.country}: ${format(value)} ${labels[metric]}`);
    }
    const ordered = [...rows].sort((a, b) => Number(b.dataset[metric]) - Number(a.dataset[metric]));
    for (const [index, row] of ordered.entries()) {
      const value = Number(row.dataset[metric] || 0);
      row.hidden = index >= 7;
      row.querySelector('.country-rank-number').textContent = format(value);
      row.querySelector('.country-rank-value small').textContent = `(${format(Number(row.dataset.profiles))} ${Number(row.dataset.profiles) === 1 ? 'profile' : 'profiles'})`;
      row.querySelector('.bar-track span').style.width = `${Math.max(5, value / max * 100)}%`;
      row.parentElement.appendChild(row);
    }
    title.textContent = labels[metric];
  };
  countryMetric.addEventListener('change', update);
  update();
}

const countryMap = document.querySelector('#country-map');
const countryMapLayer = document.querySelector('#country-map-layer');
if (countryMap && countryMapLayer) {
  let scale = 1, offsetX = 0, offsetY = 0, dragging = false, startX = 0, startY = 0;
  const renderMap = () => countryMapLayer.setAttribute('transform', `translate(${offsetX} ${offsetY}) scale(${scale})`);
  const zoom = (factor, centerX = 480, centerY = 190) => {
    const next = Math.min(5, Math.max(1, scale * factor));
    offsetX = centerX - (centerX - offsetX) * next / scale;
    offsetY = centerY - (centerY - offsetY) * next / scale;
    scale = next; renderMap();
  };
  document.querySelector('[data-map-zoom="in"]')?.addEventListener('click', () => zoom(1.35));
  document.querySelector('[data-map-zoom="out"]')?.addEventListener('click', () => zoom(1 / 1.35));
  document.querySelector('[data-map-zoom="reset"]')?.addEventListener('click', () => { scale = 1; offsetX = 0; offsetY = 0; renderMap(); });
  countryMap.addEventListener('wheel', (event) => { event.preventDefault(); const point = new DOMPoint(event.offsetX * 960 / countryMap.clientWidth, event.offsetY * 380 / countryMap.clientHeight); zoom(event.deltaY < 0 ? 1.15 : 1 / 1.15, point.x, point.y); }, { passive: false });
  countryMap.addEventListener('pointerdown', (event) => { dragging = true; startX = event.clientX; startY = event.clientY; countryMap.setPointerCapture(event.pointerId); });
  countryMap.addEventListener('pointermove', (event) => { if (!dragging) return; offsetX += (event.clientX - startX) * 960 / countryMap.clientWidth; offsetY += (event.clientY - startY) * 380 / countryMap.clientHeight; startX = event.clientX; startY = event.clientY; renderMap(); });
  countryMap.addEventListener('pointerup', () => { dragging = false; });
  countryMap.addEventListener('pointercancel', () => { dragging = false; });
}

// Acknowledge the wide-screen layout once per tab, including profile navigation.
(() => {
  const narrowScreen = window.matchMedia('(max-width: 767px)');
  const storageKey = 'dedgram-wide-screen-warning-dismissed';
  let dismissed = false;
  try { dismissed = sessionStorage.getItem(storageKey) === '1'; } catch {}
  if (dismissed) return;
  const warning = document.createElement('dialog');
  warning.className = 'wide-screen-warning';
  warning.setAttribute('aria-labelledby', 'wide-screen-warning-title');
  warning.setAttribute('aria-describedby', 'wide-screen-warning-description');
  warning.innerHTML = `<h2 id="wide-screen-warning-title">This site is designed for wide screens.</h2>
    <p id="wide-screen-warning-description">The charts and tables aren't optimized for phones. Use a wider screen or enable “Desktop site” in your browser to make sense of the data.</p>
    <button type="button" autofocus>Continue anyway</button>`;
  document.body.append(warning);
  const dismiss = () => {
    dismissed = true;
    try { sessionStorage.setItem(storageKey, '1'); } catch {}
    warning.close();
  };
  warning.querySelector('button').addEventListener('click', dismiss);
  warning.addEventListener('cancel', event => { event.preventDefault(); dismiss(); });
  const update = () => {
    if (narrowScreen.matches && !dismissed && !warning.open) warning.showModal();
    else if (!narrowScreen.matches && warning.open) warning.close();
  };
  narrowScreen.addEventListener('change', update);
  update();
})();

for (const table of document.querySelectorAll('table')) {
  const labels = [...table.querySelectorAll('thead th')].map((cell) => cell.textContent.trim());
  for (const row of table.querySelectorAll('tbody tr')) {
    [...row.children].forEach((cell, index) => {
      if (cell.tagName === 'TD' && labels[index]) cell.dataset.label = labels[index];
    });
  }
}

for (const table of document.querySelectorAll('[data-superalbum-table]')) {
  const body = table.tBodies[0];
  const buttons = [...table.querySelectorAll('[data-sort-column]')];
  for (const button of buttons) button.addEventListener('click', () => {
    const heading = button.closest('th');
    const ascending = heading.getAttribute('aria-sort') === 'descending';
    const column = Number(button.dataset.sortColumn);
    const rows = [...body.rows].filter(row => row.cells[column]?.hasAttribute('data-value'));
    rows.sort((a, b) => {
      const left = a.cells[column].dataset.value, right = b.cells[column].dataset.value;
      if (left === '' || right === '') return left === right ? 0 : left === '' ? 1 : -1;
      return (Number(left) - Number(right)) * (ascending ? 1 : -1)
        || a.cells[0].textContent.localeCompare(b.cells[0].textContent);
    });
    if (rows.length) body.replaceChildren(...rows);
    for (const control of buttons) {
      control.closest('th').setAttribute('aria-sort', control === button ? (ascending ? 'ascending' : 'descending') : 'none');
      control.querySelector('span').textContent = control === button ? (ascending ? ' ↑' : ' ↓') : ' ↕';
    }
  });
}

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
const countryProfileCount = (node, metric) => Number(metric === 'profiles'
  ? node.dataset.profiles
  : node.dataset[`${metric.replace(/_total$/, '')}Count`]) || 0;
const isPayoutMetric = metric => metric === 'earnings' || metric === 'earnings_total';
const formatCountryMetric = (node, metric) => {
  if (isPayoutMetric(metric)) {
    const money = value => new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', notation: 'compact', maximumFractionDigits: 2 }).format(value);
    return `≈ ${money(Number(node.dataset[`${metric}_low`]))} – ${money(Number(node.dataset[`${metric}_high`]))}`;
  }
  return new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 2 }).format(Number(node.dataset[metric] || 0));
};
if (countryMetric) {
  const marks = [...document.querySelectorAll('.country-mark circle')];
  const rows = [...document.querySelectorAll('.country-rank')];
  const title = document.querySelector('#country-ranking-title > span');
  const coverage = document.querySelector('#country-ranking-coverage');
  const note = document.querySelector('.rank-count-note');
  const labels = { profiles: 'Profiles', comments: 'Average comments / profile', likes: 'Average likes / profile', views: 'Average views / profile', comments_total: 'Total comments', likes_total: 'Total likes', views_total: 'Total views / plays', earnings_total: 'Historical payout equivalent — total (USD)', earnings: 'Historical payout equivalent / profile (USD)' };
  const update = () => {
    const metric = countryMetric.value;
    const values = [...marks, ...rows].map((node) => Number(node.dataset[metric] || 0));
    const max = Math.max(...values, Number.EPSILON);
    for (const mark of marks) {
      const value = Number(mark.dataset[metric] || 0);
      mark.setAttribute('r', String(5 + Math.sqrt(value / max) * 27));
      mark.parentElement.setAttribute('aria-label', `${mark.parentElement.dataset.country}: ${countryProfileCount(mark, metric) ? formatCountryMetric(mark, metric) : 'Unavailable'} ${labels[metric]}`);
    }
    const ordered = rows.filter((row) => countryProfileCount(row, metric) > 0)
      .sort((a, b) => Number(b.dataset[metric]) - Number(a.dataset[metric]));
    for (const row of rows) row.hidden = true;
    for (const [index, row] of ordered.entries()) {
      const value = Number(row.dataset[metric] || 0);
      row.hidden = index >= 7;
      row.querySelector('.country-rank-number').textContent = formatCountryMetric(row, metric);
      const profileNote = row.querySelector('.country-rank-value small');
      profileNote.textContent = `(${countryProfileCount(row, metric).toLocaleString('en-IN')})`;
      profileNote.hidden = metric === 'profiles';
      row.querySelector('.bar-track span').style.width = `${value / max * 100}%`;
      row.parentElement.insertBefore(row, note);
    }
    note.hidden = metric === 'profiles';
    title.textContent = labels[metric];
    const count = metric === 'profiles' ? Number(coverage.dataset.profilesCount) : countryProfileCount(coverage, metric);
    coverage.textContent = `${count.toLocaleString('en-IN')} profile${count === 1 ? '' : 's'}`;
    document.querySelector('#country-payout-note')?.toggleAttribute('hidden', !isPayoutMetric(metric));
  };
  countryMetric.addEventListener('change', update);
  update();
}

const compactLayout = window.matchMedia('(max-width: 760px)');
const overviewStats = document.querySelector('.combined-stats');
if (overviewStats) {
  overviewStats.querySelectorAll('.summary-card').forEach((card, index) => {
    const title = card.querySelector('.summary-face span').textContent;
    const value = card.querySelector('strong').textContent;
    const description = card.querySelector('.summary-description');
    const benchmark = card.querySelector('[data-benchmark-range]');
    if (benchmark) description.prepend(`Reference: ${benchmark.dataset.benchmarkReference}. Range: ${benchmark.dataset.benchmarkRange}. The reference is the geometric midpoint of the bounds, not predicted earnings. `);
    const control = document.createElement('button');
    control.type = 'button';
    control.className = 'summary-card-control';
    control.setAttribute('aria-label', `${title}, ${value}`);
    description.id = `summary-description-${index}`;
    control.setAttribute('aria-controls', description.id);
    control.setAttribute('aria-expanded', 'false');
    control.addEventListener('click', () => {
      if (card.classList.contains('economic-card')) {
        overviewStats.querySelectorAll('.economic-card.is-revealed').forEach(other => {
          if (other === card) return;
          other.classList.remove('is-revealed');
          other.querySelector('.summary-card-control').setAttribute('aria-expanded', 'false');
          other.querySelector('.summary-card-control').removeAttribute('aria-describedby');
        });
      }
      const revealed = card.classList.toggle('is-revealed');
      control.setAttribute('aria-expanded', String(revealed));
      if (revealed) control.setAttribute('aria-describedby', description.id);
      else control.removeAttribute('aria-describedby');
    });
    card.append(control);
  });
  const closeEconomicDetails = () => overviewStats.querySelectorAll('.economic-card.is-revealed').forEach(card => {
    card.classList.remove('is-revealed');
    const control = card.querySelector('.summary-card-control');
    control.setAttribute('aria-expanded', 'false');
    control.removeAttribute('aria-describedby');
  });
  document.addEventListener('click', event => {
    if (!event.target.closest('.economic-card')) closeEconomicDetails();
  });
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape') {
      closeEconomicDetails();
      if (document.activeElement?.closest('.economic-card')) document.activeElement.blur();
    }
  });
  overviewStats.classList.add('has-card-controls');
  const hint = document.createElement('p');
  hint.className = 'summary-card-hint';
  hint.textContent = 'Tap a card for details.';
  overviewStats.querySelector('.combined-stats-heading').append(hint);
}
document.querySelectorAll('.table-wrap > table').forEach((table, index) => {
  const headings = [...(table.tHead?.rows[0]?.cells || [])].map((cell) => cell.textContent.trim());
  for (const row of table.rows) {
    for (const cell of row.cells) {
      if (cell.tagName === 'TD' && cell.colSpan === 1) cell.dataset.label = headings[cell.cellIndex] || '';
    }
  }
  const rows = [...(table.tBodies[0]?.rows || [])];
  const previewSize = 5;
  if (rows.length <= previewSize) return;
  const wrap = table.parentElement;
  const body = table.tBodies[0];
  body.id ||= `table-rows-${index}`;
  rows.slice(previewSize).forEach((row) => row.classList.add('mobile-extra-row'));
  wrap.classList.add('is-preview');
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'button mobile-table-toggle';
  button.setAttribute('aria-controls', body.id);
  const update = (expanded) => {
    wrap.classList.toggle('is-preview', !expanded);
    button.setAttribute('aria-expanded', String(expanded));
    button.textContent = expanded ? 'Show first 5 rows' : `Show all ${rows.length} rows`;
  };
  button.addEventListener('click', () => {
    const expand = wrap.classList.contains('is-preview');
    update(expand);
    if (!expand) button.scrollIntoView({ block: 'nearest' });
  });
  update(false);
  wrap.before(button);
});

const countryMap = document.querySelector('#country-map');
const countryMapLayer = document.querySelector('#country-map-layer');
if (countryMap && countryMapLayer) {
  let scale = 1, offsetX = 0, offsetY = 0, pointer = null, moved = false;
  const mapFrame = countryMap.closest('.map-viewport');
  const mapTooltip = document.createElement('div');
  mapTooltip.className = 'map-tooltip'; mapTooltip.hidden = true; mapFrame.append(mapTooltip);
  const metricLabels = { profiles: 'profiles', comments: 'avg comments/profile', likes: 'avg likes/profile', views: 'avg views/profile', comments_total: 'total comments', likes_total: 'total likes', views_total: 'total views/plays', earnings_total: 'USD historical payout equivalent (total)', earnings: 'USD historical payout equivalent/profile' };
  const metricControl = document.querySelector('#country-metric');
  const mapCountries = [...countryMapLayer.querySelectorAll('.map-country')];
  const mapLabels = [...countryMapLayer.querySelectorAll('.map-country-label')];
  const updateMapLabels = () => {
    const metric = metricControl?.value || 'profiles';
    const fontSize = compactLayout.matches ? 15 : 8;
    const max = Math.max(...mapCountries.map((country) => Number(country.dataset[metric] || 0)), Number.EPSILON);
    const rankedCountries = mapCountries
      .filter((country) => Number(country.dataset[metric] || 0) > 0)
      .sort((a, b) => Number(b.dataset[metric] || 0) - Number(a.dataset[metric] || 0)
        || a.dataset.country.localeCompare(b.dataset.country));
    const ranks = new Map(rankedCountries.map((country, index) => [country.dataset.country, index + 1]));
    const candidates = mapLabels.filter((label) => {
      const country = countryMapLayer.querySelector(`[data-country="${CSS.escape(label.dataset.labelFor)}"]`);
      return country && Number(country.dataset[metric] || 0) > 0 && Number(label.dataset.area || 0) * scale >= 700;
    }).sort((a, b) => Number(b.dataset.area || 0) - Number(a.dataset.area || 0));
    const occupied = [];
    mapLabels.forEach((label) => { label.style.display = 'none'; });
    for (const label of candidates) {
      const x = Number(label.getAttribute('x')) * scale + offsetX;
      const y = Number(label.getAttribute('y')) * scale + offsetY;
      const country = countryMapLayer.querySelector(`[data-country="${CSS.escape(label.dataset.labelFor)}"]`);
      const value = Number(country.dataset[metric] || 0);
      label.textContent = `#${ranks.get(country.dataset.country) || ''}`;
      const width = Math.max(28, label.textContent.length * fontSize * .6);
      const height = fontSize * 1.5;
      const box = { left: x - width / 2, right: x + width / 2, top: y - height / 2, bottom: y + height / 2 };
      if (occupied.some((other) => box.left < other.right + 3 && box.right > other.left - 3 && box.top < other.bottom + 3 && box.bottom > other.top - 3)) continue;
      label.style.display = '';
      // Keep labels readable while the map is zoomed. The label lives inside
      // the zoomed group, so counter-scale its text and outline in user units.
      label.style.fontSize = `${fontSize / scale}px`;
      label.style.fill = value / max > 0.38 ? '#fff' : '#111';
      label.style.stroke = 'none';
      occupied.push(box);
    }
  };
  const shadeMap = () => {
    const metric = metricControl?.value || 'profiles';
    const max = Math.max(...mapCountries.map((country) => Number(country.dataset[metric] || 0)), Number.EPSILON);
    mapCountries.forEach((country) => {
      const value = Number(country.dataset[metric] || 0);
      country.style.fill = value ? `rgba(17, 17, 17, ${0.16 + Math.sqrt(value / max) * 0.72})` : '';
    });
    updateMapLabels();
  };
  const showMapTooltip = (mark, event) => {
    if (pointer && moved) return;
    const circle = mark.querySelector('circle');
    const metric = metricControl?.value || 'profiles';
    const source = circle || mark;
    const value = Number(source.dataset[metric] || 0);
    const profiles = countryProfileCount(source, metric);
    mapTooltip.textContent = profiles === 0 ? `${mark.dataset.country}: No saved value for this metric` : `${mark.dataset.country}: ${formatCountryMetric(source, metric)} ${metricLabels[metric]} · ${profiles} profile${profiles === 1 ? '' : 's'}${isPayoutMetric(metric) ? ' · Hypothetical; actual payouts may be zero.' : ''}`;
    const rect = mapFrame.getBoundingClientRect();
    const point = event?.clientX ? { x: event.clientX - rect.left, y: event.clientY - rect.top } : { x: rect.width / 2, y: rect.height / 2 };
    mapTooltip.hidden = false;
    const { offsetWidth: width, offsetHeight: height } = mapTooltip;
    mapTooltip.style.left = `${Math.max(8, Math.min(point.x + 8, rect.width - width - 8))}px`;
    const top = point.y >= height + 12 ? point.y - height - 8 : point.y + 12;
    mapTooltip.style.top = `${Math.max(8, Math.min(top, countryMap.clientHeight - height - 8))}px`;
  };
  const hideMapTooltip = () => { mapTooltip.hidden = true; };
  countryMapLayer.querySelectorAll('.map-country, .country-mark').forEach((mark) => {
    mark.addEventListener('mouseenter', (event) => showMapTooltip(mark, event));
    mark.addEventListener('mousemove', (event) => showMapTooltip(mark, event));
    mark.addEventListener('focus', () => showMapTooltip(mark));
    mark.addEventListener('click', (event) => { if (!moved || event.detail === 0) showMapTooltip(mark, event); });
    mark.addEventListener('blur', hideMapTooltip);
    mark.addEventListener('mouseleave', hideMapTooltip);
  });
  countryMapLayer.querySelectorAll('.map-country-label').forEach((label) => {
    const country = countryMapLayer.querySelector(`[data-country="${CSS.escape(label.dataset.labelFor)}"]`);
    if (country) {
      label.addEventListener('mouseenter', (event) => showMapTooltip(country, event));
      label.addEventListener('mousemove', (event) => showMapTooltip(country, event));
      label.addEventListener('mouseleave', hideMapTooltip);
    }
  });
  metricControl?.addEventListener('change', () => { hideMapTooltip(); shadeMap(); });
  compactLayout.addEventListener('change', () => { hideMapTooltip(); updateMapLabels(); });
  shadeMap();
  const renderMap = () => { countryMapLayer.setAttribute('transform', `translate(${offsetX} ${offsetY}) scale(${scale})`); updateMapLabels(); };
  const zoom = (factor, centerX = 480, centerY = 190) => {
    const next = Math.min(25, Math.max(1, scale * factor));
    offsetX = centerX - (centerX - offsetX) * next / scale;
    offsetY = centerY - (centerY - offsetY) * next / scale;
    scale = next;
    countryMap.classList.toggle('is-zoomed', scale > 1);
    if (scale === 1) { offsetX = 0; offsetY = 0; }
    hideMapTooltip(); renderMap();
  };
  document.querySelector('[data-map-zoom="in"]')?.addEventListener('click', () => zoom(1.35));
  document.querySelector('[data-map-zoom="out"]')?.addEventListener('click', () => zoom(1 / 1.35));
  document.querySelector('[data-map-zoom="reset"]')?.addEventListener('click', () => zoom(1 / scale));
  const mapPoint = (event) => new DOMPoint(event.clientX, event.clientY).matrixTransform(countryMap.getScreenCTM().inverse());
  countryMap.addEventListener('wheel', (event) => {
    if (compactLayout.matches) return;
    event.preventDefault();
    const point = mapPoint(event);
    zoom(event.deltaY < 0 ? 1.15 : 1 / 1.15, point.x, point.y);
  }, { passive: false });
  countryMap.addEventListener('pointerdown', (event) => {
    if (!event.isPrimary || event.button !== 0) return;
    moved = false;
    if (scale > 1) pointer = { id: event.pointerId, x: event.clientX, y: event.clientY, point: mapPoint(event) };
  });
  countryMap.addEventListener('pointermove', (event) => {
    if (pointer?.id !== event.pointerId) return;
    if (!moved) {
      if (Math.hypot(event.clientX - pointer.x, event.clientY - pointer.y) < 6) return;
      moved = true;
      countryMap.setPointerCapture(event.pointerId);
      hideMapTooltip();
    }
    const point = mapPoint(event);
    offsetX += point.x - pointer.point.x;
    offsetY += point.y - pointer.point.y;
    pointer.point = point;
    renderMap();
  });
  const endPan = (event) => { if (pointer?.id === event.pointerId) pointer = null; };
  countryMap.addEventListener('pointerup', endPan);
  countryMap.addEventListener('pointercancel', endPan);
  countryMap.addEventListener('pointerleave', (event) => { if (!moved) endPan(event); });
}

const timelineData = document.querySelector('#reel-timeline-data');
document.querySelectorAll('[data-word-section]').forEach(section => {
  const toggle = section.querySelector('[data-word-toggle]');
  const allWords = section.querySelector('[data-word-view="all"]');
  const filteredWords = section.querySelector('[data-word-view="filtered"]');

  toggle.addEventListener('click', () => {
    const omitCommon = toggle.getAttribute('aria-pressed') !== 'true';
    toggle.setAttribute('aria-pressed', String(omitCommon));
    allWords.hidden = omitCommon;
    filteredWords.hidden = !omitCommon;
  });
});

if (timelineData) {
  const chart = document.querySelector('#reel-timeline-chart');
  const line = document.querySelector('#timeline-line');
  const timelineSvg = line.closest('svg');
  const pointsLayer = document.querySelector('#timeline-points');
  const labelsLayer = document.querySelector('#timeline-labels');
  const gridLayer = document.querySelector('#timeline-grid');
  const tooltip = document.querySelector('#timeline-tooltip');
  const modeControls = document.querySelector('.timeline-mode-controls');
  const rangeControls = document.querySelector('.timeline-controls');
  const totalLabel = document.querySelector('.timeline-total');
  if (modeControls) chart.prepend(modeControls);
  if (rangeControls) chart.prepend(rangeControls);
  if (totalLabel) chart.prepend(totalLabel);
  const datasets = JSON.parse(timelineData.textContent);
  let mode = 'reels';
  let points = [], selectedIndex = -1;
  const instruction = 'Move across the chart, tap, or use the arrow keys to inspect a value.';
  const indicator = document.createElementNS('http://www.w3.org/2000/svg', 'g');
  indicator.setAttribute('class', 'timeline-indicator');
  indicator.setAttribute('aria-hidden', 'true');
  indicator.innerHTML = '<path></path><circle r="5"></circle><g class="timeline-value-tag"><rect rx="3"></rect><text x="8" y="16"></text></g>';
  timelineSvg.append(indicator);
  const guide = indicator.querySelector('path');
  const marker = indicator.querySelector('circle');
  const tag = indicator.querySelector('.timeline-value-tag');
  const tagBox = tag.querySelector('rect');
  const tagText = tag.querySelector('text');
  timelineSvg.setAttribute('tabindex', '0');
  timelineSvg.setAttribute('aria-describedby', tooltip.id);
  let guideTop = 0, guideBottom = 0;
  const format = (value) => new Intl.NumberFormat('en-IN').format(value);
  const formatRatio = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 2 });
  const shortDate = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
  const shortMonth = new Intl.DateTimeFormat('en-GB', { month: 'short', year: 'numeric', timeZone: 'UTC' });
  const fullMonth = new Intl.DateTimeFormat('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' });
  const calendarDate = (period) => new Date(`${period.length === 7 ? `${period}-01` : period}T00:00:00Z`);
  const formatHoverDate = (day) => {
    const [year, month, date] = day.split('-');
    return `${date}-${month}-${year}`;
  };
  const selectPoint = (index) => {
    if (index === selectedIndex || !points[index]) return;
    selectedIndex = index;
    const { x, y, day, count, profileCount, reelCount } = points[index];
    const displayValue = mode === 'per-profile' ? formatRatio.format(count) : format(count);
    guide.setAttribute('d', `M${x},${guideTop}V${guideBottom}`);
    marker.setAttribute('cx', x);
    marker.setAttribute('cy', y);
    indicator.removeAttribute('visibility');
    const compactDate = mode === 'profiles' ? shortMonth : shortDate;
    tagText.textContent = `${compactDate.format(calendarDate(day))} · ${displayValue}`;
    const tagWidth = Math.ceil(tagText.getComputedTextLength()) + 16;
    const tagHeight = 24;
    const chartWidth = timelineSvg.viewBox.baseVal.width;
    const tagX = x + 9 + tagWidth <= chartWidth - 4 ? x + 9 : Math.max(4, x - 9 - tagWidth);
    const tagY = Math.max(4, Math.min(y - tagHeight / 2, guideBottom - tagHeight));
    tagBox.setAttribute('width', tagWidth);
    tagBox.setAttribute('height', tagHeight);
    tag.setAttribute('transform', `translate(${tagX} ${tagY})`);
    const unit = mode === 'per-profile' ? (count === 1 ? 'reel per posting profile' : 'reels per posting profile')
      : mode === 'profiles' ? (count === 1 ? 'profile created' : 'profiles created')
      : (count === 1 ? 'reel posted' : 'reels posted');
    const periodLabel = mode === 'profiles' ? fullMonth.format(calendarDate(day)) : formatHoverDate(day);
    const profiles = `${format(profileCount)} ${profileCount === 1 ? 'profile' : 'profiles'}`;
    const context = mode === 'per-profile' ? ` (${format(reelCount)} ${reelCount === 1 ? 'reel' : 'reels'} across ${profiles})`
      : mode === 'reels' ? ` (${profiles})` : '';
    tooltip.textContent = `${periodLabel} · ${displayValue} ${unit}${context}`;
  };
  const selectNearest = (event) => {
    if (!points.length) return;
    const matrix = timelineSvg.getScreenCTM();
    if (!matrix) return;
    const { x } = new DOMPoint(event.clientX, event.clientY).matrixTransform(matrix.inverse());
    let low = 0, high = points.length - 1;
    while (low < high) {
      const mid = Math.floor((low + high) / 2);
      if (points[mid].x < x) low = mid + 1;
      else high = mid;
    }
    if (low > 0 && x - points[low - 1].x <= points[low].x - x) low--;
    selectPoint(low);
  };
  timelineSvg.addEventListener('pointermove', selectNearest);
  timelineSvg.addEventListener('pointerdown', selectNearest);
  timelineSvg.addEventListener('keydown', (event) => {
    const { key } = event;
    if (!points.length || !['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(key)) return;
    event.preventDefault();
    const last = points.length - 1;
    const index = key === 'Home' ? 0 : key === 'End' ? last : selectedIndex + (key === 'ArrowLeft' ? -1 : 1);
    selectPoint(Math.max(0, Math.min(last, index)));
  });
  const render = (range) => {
    const compact = compactLayout.matches;
    const width = compact ? 360 : 960;
    const left = compact ? 42 : 60;
    const right = width - (compact ? 28 : 60);
    const bottom = compact ? 176 : 220;
    const plotHeight = compact ? 152 : 170;
    guideTop = bottom - plotHeight;
    guideBottom = bottom;
    const xAt = (index, length) => left + index / Math.max(length - 1, 1) * (right - left);
    timelineSvg.setAttribute('viewBox', `0 0 ${width} ${compact ? 210 : 300}`);
    const data = datasets[mode === 'profiles' ? 'profiles' : 'reels'].map(([day, reelCount, profileCount]) => ({
      day, reelCount, profileCount,
      count: mode === 'per-profile' ? (profileCount ? reelCount / profileCount : 0) : reelCount
    }));
    if (totalLabel) {
      const total = mode === 'per-profile' ? data.filter((item) => item.profileCount > 0).length
        : data.reduce((sum, item) => sum + item.count, 0);
      const label = mode === 'per-profile' ? (total === 1 ? 'day with posts' : 'days with posts')
        : mode === 'profiles' ? (total === 1 ? 'profile with a join date' : 'profiles with join dates')
        : (total === 1 ? 'dated reel' : 'dated reels');
      totalLabel.textContent = `${format(total)} ${label}`;
    }
    let filtered = data;
    if (range !== 'all' && data.length) {
      const cutoff = calendarDate(data.at(-1).day);
      if (mode === 'profiles') {
        const months = { 30: 1, 90: 3, 180: 6, 365: 12 }[range];
        cutoff.setUTCMonth(cutoff.getUTCMonth() - months + 1);
      } else {
        cutoff.setUTCDate(cutoff.getUTCDate() - Number(range));
      }
      const start = cutoff.toISOString().slice(0, mode === 'profiles' ? 7 : 10);
      filtered = data.filter((item) => item.day >= start);
    }
    const max = Math.max(...filtered.map((item) => item.count), 1);
    // Zero-value days are still part of the source data, but rendering every
    // one as a marker creates a heavy false baseline over long ranges.
    const visible = filtered.map((item, index) => ({ ...item, sourceIndex: index })).filter((item) => item.count > 0);
    points = visible.map((item) => ({ ...item, x: xAt(item.sourceIndex, filtered.length), y: bottom - item.count / max * plotHeight }));
    selectedIndex = -1;
    indicator.setAttribute('visibility', 'hidden');
    tooltip.textContent = points.length ? instruction : 'No plotted values in this range.';
    line.setAttribute('d', points.map((point, index) => `${index ? 'L' : 'M'}${point.x.toFixed(1)},${point.y.toFixed(1)}`).join(' '));
    pointsLayer.innerHTML = points.map((point) => `<circle class="timeline-point" cx="${point.x.toFixed(1)}" cy="${point.y.toFixed(1)}" r="2"></circle>`).join('');
    const axisLabelDate = (day) => shortMonth.format(calendarDate(day));
    const tickCount = compact ? 4 : range === '30' ? 5 : range === '90' ? 6 : range === '180' ? 6 : 8;
    const tickPoints = Array.from({ length: Math.min(tickCount, filtered.length) }, (_, index) => {
      const sourceIndex = Math.round(index * (filtered.length - 1) / Math.max(Math.min(tickCount, filtered.length) - 1, 1));
      const point = filtered[sourceIndex];
      return { ...point, x: xAt(sourceIndex, filtered.length) };
    });
    labelsLayer.innerHTML = tickPoints.map((point) => `<text class="timeline-x-label" x="${point.x.toFixed(1)}" y="${compact ? 198 : 258}">${axisLabelDate(point.day)}</text>`).join('');
    const formatTick = (value) => mode === 'per-profile' ? formatRatio.format(value) : format(Math.round(value));
    gridLayer.innerHTML = [0, .5, 1].map((ratio) => `<line class="timeline-grid-line" x1="${left}" y1="${bottom - ratio * plotHeight}" x2="${right}" y2="${bottom - ratio * plotHeight}"></line><text class="timeline-y-label" x="${compact ? 5 : 45}" y="${bottom + 5 - ratio * plotHeight}">${formatTick(max * ratio)}</text>`).join('');
  };
  compactLayout.addEventListener('change', () => render(document.querySelector('[data-timeline-range][aria-pressed="true"]')?.dataset.timelineRange || 'all'));
  document.querySelectorAll('[data-timeline-range]').forEach((button) => button.addEventListener('click', () => {
    document.querySelectorAll('[data-timeline-range]').forEach((item) => item.setAttribute('aria-pressed', String(item === button)));
    render(button.dataset.timelineRange);
  }));
  document.querySelectorAll('[data-timeline-mode]').forEach((button) => button.addEventListener('click', () => {
    mode = button.dataset.timelineMode;
    document.querySelectorAll('[data-timeline-mode]').forEach((item) => item.setAttribute('aria-pressed', String(item === button)));
    render(document.querySelector('[data-timeline-range][aria-pressed="true"]')?.dataset.timelineRange || 'all');
  }));
  render('all');
}

for (const tile of document.querySelectorAll('.reused-cover-tile')) {
  const trigger = tile.querySelector('.cover-owner-trigger');
  const panel = tile.querySelector('.cover-owners');
  let closeTimer;
  const close = () => {
    clearTimeout(closeTimer);
    panel.hidden = true;
    trigger.setAttribute('aria-expanded', 'false');
    tile.classList.remove('owners-open');
  };
  const open = () => {
    clearTimeout(closeTimer);
    panel.hidden = false;
    trigger.setAttribute('aria-expanded', 'true');
    tile.classList.add('owners-open');
    panel.style.left = '0px';
    const box = panel.getBoundingClientRect();
    panel.style.left = `${Math.min(0, window.innerWidth - 12 - box.right)}px`;
  };
  tile.addEventListener('mouseenter', open);
  tile.addEventListener('mouseleave', () => {
    closeTimer = setTimeout(() => { if (!tile.contains(document.activeElement)) close(); }, 150);
  });
  tile.addEventListener('focusin', open);
  tile.addEventListener('focusout', event => { if (!tile.contains(event.relatedTarget)) close(); });
  trigger.addEventListener('click', open);
  tile.addEventListener('keydown', event => {
    if (event.key === 'Escape') { trigger.focus(); close(); event.preventDefault(); }
  });
  document.addEventListener('click', event => { if (!tile.contains(event.target)) close(); });
}

import { getDatabase, ref, get, set, remove } from "https://www.gstatic.com/firebasejs/12.0.0/firebase-database.js";
import { onAuthStateChanged } from "https://www.gstatic.com/firebasejs/12.0.0/firebase-auth.js";
import { app, auth } from './firebase.js';
import { fetchMovies, fetchTV, fetchBooks } from './main.js';
import { isValidRating } from './rating.js';
import { music } from "./music.js";
import { games } from "./games.js";
import { sanitizeReviewHtml, escapeHtml, safeUrl } from "./sanitize.js";

const mediaItemCache = {};
let statsCharts = [];

// ── Avatar helpers ────────────────────────────────────────────────────────────
const AVATAR_COLORS = [
    '#3730a3','#0f766e','#6d28d9','#be185d',
    '#c2410c','#065f46','#0369a1','#a21caf',
];
function avatarBg(name) {
    return AVATAR_COLORS[(name || '?').trim().toUpperCase().charCodeAt(0) % AVATAR_COLORS.length];
}
function makeInitialEl(name, extraClasses, fontSize) {
    const div = document.createElement('div');
    div.className = `${extraClasses} rounded-full flex items-center justify-center flex-shrink-0`;
    div.style.cssText = `background:${avatarBg(name)};color:#fff;font-weight:700;font-size:${fontSize};line-height:1;`;
    div.textContent = (name || '?').trim().charAt(0).toUpperCase();
    return div;
}
function makeAvatarEl(name, photoUrl, extraClasses, fontSize) {
    if (!photoUrl) return makeInitialEl(name, extraClasses, fontSize);
    const img = document.createElement('img');
    img.className = `${extraClasses} rounded-full object-cover`;
    img.alt = name;
    img.src = photoUrl;
    img.onerror = () => img.replaceWith(makeInitialEl(name, extraClasses, fontSize));
    return img;
}
// Used by onerror on inline <img> elements inside innerHTML strings
window._avatarErr = function(img) {
    const div = makeInitialEl(img.dataset.name, img.dataset.cls, img.dataset.fs);
    img.replaceWith(div);
};

window.openMediaDetails = (mediaId) => {
    const mediaItem = mediaItemCache[mediaId];
    if (mediaItem && window.showItemDetails) {
        window.showItemDetails(mediaItem);
    } else {
        console.error('Media item not found or showItemDetails is not available.');
    }
};

function createFeedItem(review, reviewer, mediaItem, isOwner) {
    const item = document.createElement('div');
    item.className = 'bg-slate-800 rounded-lg p-6 border border-slate-700 flex flex-col sm:flex-row gap-6 relative group';
    item.dataset.category = review.mediaCategory || (mediaItem ? (mediaItem.category || 'unknown') : 'unknown');

    const mediaPoster = (mediaItem && (mediaItem.poster || mediaItem.image)) || '';
    const mediaTitle = mediaItem ? mediaItem.title : review.mediaTitle;
    const mediaId = `media-${review.id}`;
    const movieUrl = `movie.html?id=${encodeURIComponent(review.mediaId)}`;

    if (mediaItem) {
        mediaItemCache[mediaId] = mediaItem;
    }

    const editButton = isOwner ? `
        <button class="edit-review-btn absolute top-4 right-4 text-slate-400 hover:text-white p-2 rounded-full hover:bg-slate-700 transition-colors opacity-0 group-hover:opacity-100" data-review-id="${escapeHtml(review.id)}" data-media-id="${escapeHtml(review.mediaId)}">
            <i data-lucide="edit-2" class="w-4 h-4"></i>
        </button>
    ` : '';

    const name = reviewer.username || '?';
    const avatarUrl = safeUrl(reviewer.avatar);
    const openLink = `data-open-media="${escapeHtml(mediaId)}"`;

    item.innerHTML = `
        ${editButton}
        <a href="${escapeHtml(movieUrl)}" class="w-24 mx-auto sm:mx-0 flex-shrink-0 block" ${openLink}>
            <img src="${escapeHtml(mediaPoster)}" alt="${escapeHtml(mediaTitle)}" class="w-full h-auto rounded-md hover:opacity-80 transition-opacity" onerror="this.onerror=null;this.style.display='none'">
        </a>
        <div class="flex-grow text-center sm:text-left">
            <div class="flex items-center justify-center sm:justify-start gap-3 mb-2 flex-wrap">
                ${avatarUrl
                    ? `<img src="${avatarUrl}" alt="${escapeHtml(name)}" class="w-8 h-8 rounded-full object-cover flex-shrink-0" data-name="${escapeHtml(name)}" data-cls="w-8 h-8" data-fs="0.875rem" onerror="_avatarErr(this)">`
                    : `<div class="w-8 h-8 rounded-full flex items-center justify-center flex-shrink-0" style="background:${avatarBg(name)};color:#fff;font-weight:700;font-size:0.875rem;line-height:1;">${escapeHtml(name.charAt(0).toUpperCase())}</div>`
                }
                <span class="font-semibold text-white">${escapeHtml(name)}</span>
                <span class="text-xs text-slate-400">reviewed</span>
                <a href="${escapeHtml(movieUrl)}" class="font-semibold text-indigo-400 hover:text-indigo-300 break-all" ${openLink}>
                    ${escapeHtml(mediaTitle)}
                </a>
            </div>
            <div class="flex items-center justify-center sm:justify-start gap-1 mb-3 text-yellow-400">
                <i data-lucide="star" class="w-4 h-4 fill-current"></i>
                <span class="font-bold">${escapeHtml(review.rating)}</span>
                <span class="text-xs text-slate-400 ml-1">/ 5</span>
            </div>
            <div class="review-body break-words">${sanitizeReviewHtml(review.reviewText)}</div>
            <p class="text-xs text-slate-500 mt-4">${new Date(review.timestamp).toLocaleString()}</p>
        </div>
    `;

    item.querySelectorAll('[data-open-media]').forEach(a => a.addEventListener('click', e => {
        if (!window.showItemDetails) return;
        e.preventDefault();
        window.openMediaDetails(a.dataset.openMedia);
    }));

    return item;
}

function createWatchlistItem(item) {
    const listItem = document.createElement('div');
    listItem.className = 'flex items-center gap-4 p-2 rounded-lg hover:bg-slate-700/50 transition-colors cursor-pointer';
    listItem.dataset.category = item.category || 'unknown';

    const poster = item.poster || item.image || 'https://via.placeholder.com/100x150.png?text=No+Image';

    const CAT_BADGE = { movies: { label: 'Movie', color: 'bg-blue-900/60 text-blue-300' }, tv: { label: 'TV', color: 'bg-purple-900/60 text-purple-300' }, music: { label: 'Music', color: 'bg-pink-900/60 text-pink-300' }, games: { label: 'Game', color: 'bg-green-900/60 text-green-300' }, books: { label: 'Book', color: 'bg-amber-900/60 text-amber-300' } };
    const rawCat = (Array.isArray(item.category) ? item.category[0] : (item.category || '')).toLowerCase().trim();
    const badge = CAT_BADGE[rawCat] || CAT_BADGE[rawCat.replace(/s$/, '')] || null;
    const badgeHTML = badge ? `<span class="text-xs px-1.5 py-0.5 rounded ${badge.color} font-medium">${badge.label}</span>` : '';

    listItem.innerHTML = `
        <div class="w-12 flex-shrink-0">
            <img src="${escapeHtml(poster)}" alt="${escapeHtml(item.title)}" class="w-full h-auto rounded-md">
        </div>
        <div class="flex-grow min-w-0">
            <h4 class="text-white font-semibold truncate">${escapeHtml(item.title)}</h4>
            <div class="flex items-center gap-1.5 mt-0.5">
                <span class="text-slate-400 text-sm">${item.year || 'N/A'}</span>
                ${badgeHTML}
            </div>
        </div>
    `;

    listItem.onclick = () => {
        if (window.showItemDetails) {
            window.showItemDetails(item);
        } else {
            console.warn('showItemDetails function not found. Ensure cards.js is loaded.');
        }
    };
    
    return listItem;
}

// ── Favorites ────────────────────────────────────────────────────────────────

function renderFavoritesSection(favData, allMedia, mediaMap, isOwner, db, reviewerId) {
    // reviewer-profile.html uses #favoritesSection (renders heading + grid)
    // userprofile.html uses #userFavorites (heading already in HTML, render grid only)
    const fullContainer = document.getElementById('favoritesSection');
    const inlineContainer = document.getElementById('userFavorites');
    if (!fullContainer && !inlineContainer) return;

    const gridHTML = `
        <div class="grid grid-cols-5 gap-4" id="favoriteSlots"></div>
    `;

    if (fullContainer) {
        fullContainer.innerHTML = `
            <h3 class="text-xl font-bold text-white mb-4">Top 5 Favorites</h3>
            ${gridHTML}
        `;
    } else {
        inlineContainer.innerHTML = gridHTML;
    }

    const slotsEl = document.getElementById('favoriteSlots');
    for (let i = 0; i < 5; i++) {
        const mediaId = favData[i] || null;
        const mediaItem = mediaId ? (mediaMap[mediaId] || null) : null;
        slotsEl.appendChild(buildFavoriteSlot(mediaItem, i, isOwner, allMedia, db, reviewerId, mediaMap));
    }
    if (window.lucide) lucide.createIcons();
}

function buildFavoriteSlot(mediaItem, index, isOwner, allMedia, db, reviewerId, mediaMap) {
    const wrapper = document.createElement('div');
    wrapper.dataset.slotIndex = index;

    if (mediaItem) {
        const poster = mediaItem.poster || mediaItem.image || '';
        wrapper.className = 'relative group cursor-default';
        wrapper.innerHTML = `
            <img src="${escapeHtml(poster)}" alt="${escapeHtml(mediaItem.title)}"
                 class="w-full aspect-[2/3] object-cover rounded-xl border border-slate-700 shadow-lg">
            <div class="absolute inset-0 rounded-xl bg-gradient-to-t from-black/80 via-transparent to-transparent flex items-end p-3 opacity-0 group-hover:opacity-100 transition-opacity">
                <span class="text-white text-sm font-semibold line-clamp-2 leading-tight">${mediaItem.title}</span>
            </div>
            ${isOwner ? `<button class="slot-clear-btn absolute top-2 right-2 w-6 h-6 bg-black/70 hover:bg-red-500 text-white rounded-full text-xs opacity-0 group-hover:opacity-100 transition-all flex items-center justify-center">✕</button>` : ''}
        `;
        if (isOwner) {
            wrapper.querySelector('.slot-clear-btn').addEventListener('click', async () => {
                await remove(ref(db, `favorites/${reviewerId}/${index}`));
                wrapper.replaceWith(buildFavoriteSlot(null, index, isOwner, allMedia, db, reviewerId, mediaMap));
                if (window.lucide) lucide.createIcons();
            });
        }
    } else if (isOwner) {
        wrapper.innerHTML = `
            <button class="slot-add-btn w-full aspect-[2/3] rounded-xl border-2 border-dashed border-slate-600 hover:border-indigo-500 hover:bg-indigo-500/5 flex flex-col items-center justify-center gap-2 transition-colors">
                <i data-lucide="plus" class="w-8 h-8 text-slate-500"></i>
                <span class="text-slate-500 text-sm font-medium">Add</span>
            </button>
        `;
        wrapper.querySelector('.slot-add-btn').addEventListener('click', () => {
            openFavoriteSearch(wrapper, index, isOwner, allMedia, db, reviewerId, mediaMap);
        });
    } else {
        wrapper.innerHTML = `<div class="w-full aspect-[2/3] rounded-xl border border-dashed border-slate-700/40 bg-slate-800/30"></div>`;
    }

    return wrapper;
}

function openFavoriteSearch(wrapper, index, isOwner, allMedia, db, reviewerId, mediaMap) {
    const overlay = document.createElement('div');
    overlay.className = 'fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm';
    overlay.innerHTML = `
        <div class="bg-slate-800 rounded-xl w-full max-w-sm shadow-2xl border border-slate-700">
            <div class="flex items-center justify-between px-4 pt-4 pb-3 border-b border-slate-700">
                <h4 class="text-white font-semibold text-sm">Add to Favorites</h4>
                <button class="close-btn text-slate-400 hover:text-white text-xl leading-none">&times;</button>
            </div>
            <div class="p-4">
                <input type="text"
                    class="w-full bg-slate-900 border border-slate-700 rounded-lg px-4 py-3 text-white text-sm outline-none focus:border-indigo-500 placeholder-slate-500"
                    placeholder="Search for a title…"
                    autocomplete="off"
                >
                <div class="search-results mt-3 space-y-1 max-h-64 overflow-y-auto"></div>
            </div>
        </div>
    `;

    document.body.appendChild(overlay);
    const input = overlay.querySelector('input');
    const resultsList = overlay.querySelector('.search-results');
    input.focus();

    function close() {
        overlay.remove();
    }

    overlay.querySelector('.close-btn').addEventListener('click', close);
    overlay.addEventListener('click', (e) => { if (e.target === overlay) close(); });
    document.addEventListener('keydown', function escHandler(e) {
        if (e.key === 'Escape') { close(); document.removeEventListener('keydown', escHandler); }
    });

    input.addEventListener('input', () => {
        const term = input.value.trim().toLowerCase();
        resultsList.innerHTML = '';
        if (term.length < 2) return;

        allMedia
            .filter(item => item.title && item.title.toLowerCase().includes(term))
            .slice(0, 8)
            .forEach(item => {
                const poster = item.poster || item.image || '';
                const btn = document.createElement('button');
                btn.type = 'button';
                btn.className = 'w-full text-left flex items-center gap-3 px-3 py-2 text-sm text-slate-200 hover:bg-indigo-600 rounded-lg transition-colors';
                btn.innerHTML = poster
                    ? `<img src="${escapeHtml(poster)}" class="w-8 h-11 object-cover rounded flex-shrink-0"><span class="truncate">${escapeHtml(item.title)}</span>`
                    : `<span class="truncate">${escapeHtml(item.title)}</span>`;
                btn.addEventListener('click', async () => {
                    const titleSlug = item.title.trim().replace(/[^a-zA-Z0-9]/g, '_').toLowerCase();
                    const cat = Array.isArray(item.category) ? item.category[0] : (item.category || '');
                    const catSlug = cat.trim().replace(/[^a-zA-Z0-9]/g, '_').toLowerCase();
                    const mediaId = catSlug ? `${catSlug}_${titleSlug}` : titleSlug;
                    await set(ref(db, `favorites/${reviewerId}/${index}`), mediaId);
                    wrapper.replaceWith(buildFavoriteSlot(item, index, isOwner, allMedia, db, reviewerId, mediaMap));
                    if (window.lucide) lucide.createIcons();
                    close();
                });
                resultsList.appendChild(btn);
            });
    });
}

// ── Stats ─────────────────────────────────────────────────────────────────────

function renderStats(reviews, mediaMap) {
    const container = document.getElementById('profileStats');
    if (!container) return;
    if (reviews.length === 0) { container.classList.add('hidden'); return; }

    statsCharts.forEach(c => c.destroy());
    statsCharts = [];

    const total = reviews.length;
    const avgRating = reviews.reduce((sum, r) => sum + (r.rating || 0), 0) / total;

    // ── Data prep ──────────────────────────────────────────────────

    // Rating distribution (10 half-star bins, ★0.5–★5)
    const dist = Array(10).fill(0);
    for (const r of reviews) {
        const idx = Math.round((r.rating || 0) * 2) - 1;
        if (idx >= 0 && idx < 10) dist[idx]++;
    }

    // Films by decade + avg rating by decade
    const decadeCount = {};
    const decadeRatingAcc = {};
    for (const r of reviews) {
        const yr = parseInt(r.mediaYear);
        if (isNaN(yr) || yr < 1888) continue;
        const decade = Math.floor(yr / 10) * 10;
        decadeCount[decade] = (decadeCount[decade] || 0) + 1;
        if (!decadeRatingAcc[decade]) decadeRatingAcc[decade] = { sum: 0, count: 0 };
        decadeRatingAcc[decade].sum += r.rating || 0;
        decadeRatingAcc[decade].count++;
    }
    const decades = Object.keys(decadeCount).map(Number).sort((a, b) => a - b);
    const decadeLabels   = decades.map(d => `${d}s`);
    const decadeCounts   = decades.map(d => decadeCount[d]);
    const decadeAvgs     = decades.map(d => {
        const acc = decadeRatingAcc[d];
        return acc ? parseFloat((acc.sum / acc.count).toFixed(2)) : 0;
    });

    // Scatter: release year vs rating
    const scatterPts = reviews
        .filter(r => r.mediaYear && !isNaN(parseInt(r.mediaYear)))
        .map(r => ({ x: parseInt(r.mediaYear), y: r.rating || 0, title: r.mediaTitle || '' }));

    // Logging activity by date
    const dateCount = {};
    for (const r of reviews) {
        if (!r.timestamp) continue;
        const d = r.timestamp.split('T')[0];
        dateCount[d] = (dateCount[d] || 0) + 1;
    }
    const activityDates = Object.keys(dateCount).sort();

    // Reviews sorted by timestamp (used for rolling average)
    const sorted = reviews.filter(r => r.timestamp).sort((a, b) => new Date(a.timestamp) - new Date(b.timestamp));

    // 5-star club
    const tenClub = reviews
        .filter(r => r.rating === 5)
        .sort((a, b) => (a.mediaTitle || '').localeCompare(b.mediaTitle || ''));

    // Per-category breakdown
    const catMap = {};
    for (const r of reviews) {
        const cat = r.mediaCategory || 'unknown';
        if (cat === 'unknown') continue;
        if (!catMap[cat]) catMap[cat] = { count: 0, sum: 0 };
        catMap[cat].count++;
        catMap[cat].sum += r.rating || 0;
    }
    const catMeta = {
        movies: { label: 'Movies', icon: 'film' },
        tv:     { label: 'TV Shows', icon: 'monitor' },
        music:  { label: 'Music', icon: 'music' },
        games:  { label: 'Games', icon: 'gamepad-2' },
        books:  { label: 'Books', icon: 'book-open' },
    };
    const catHTML = Object.entries(catMap)
        .sort((a, b) => b[1].count - a[1].count)
        .map(([cat, { count, sum }]) => {
            const meta = catMeta[cat] || { label: cat, icon: 'layers' };
            const avg = (sum / count).toFixed(2);
            return `
                <div class="flex items-center gap-3 bg-slate-700/40 rounded-lg px-4 py-3">
                    <i data-lucide="${meta.icon}" class="w-5 h-5 text-indigo-400 flex-shrink-0"></i>
                    <div>
                        <div class="text-white font-semibold text-sm">${meta.label}</div>
                        <div class="text-slate-400 text-xs">${count} review${count !== 1 ? 's' : ''} &middot; avg <span class="text-yellow-400">${avg}</span></div>
                    </div>
                </div>`;
        }).join('');

    // ── Additional analytics ───────────────────────────────────────────────────

    // Half-star usage (e.g. 3.5, 4.5)
    const halfStarCount = reviews.filter(r => r.rating % 1 !== 0).length;
    const halfStarPct   = total > 0 ? Math.round((halfStarCount / total) * 100) : 0;

    // Recency bias: avg for recent releases (last 5 yrs) vs older
    const thisYear     = new Date().getFullYear();
    const recentRels   = reviews.filter(r => { const y = parseInt(r.mediaYear); return !isNaN(y) && y >= thisYear - 4; });
    const olderRels    = reviews.filter(r => { const y = parseInt(r.mediaYear); return !isNaN(y) && y  < thisYear - 4; });
    const recentRelAvg = recentRels.length ? recentRels.reduce((s, r) => s + (r.rating || 0), 0) / recentRels.length : null;
    const olderRelAvg  = olderRels.length  ? olderRels.reduce((s, r)  => s + (r.rating || 0), 0) / olderRels.length  : null;
    const recencyDiff  = recentRelAvg !== null && olderRelAvg !== null
        ? parseFloat((recentRelAvg - olderRelAvg).toFixed(2)) : null;

    // Community benchmark (avg True Rated score across users ≈ 3.3/5)
    const userVsCommunity  = parseFloat((avgRating - 3.3).toFixed(2));
    const userVsCommSign   = userVsCommunity >= 0 ? '+' : '';
    const userVsCommColor  = userVsCommunity >= 0 ? 'text-green-400' : 'text-red-400';

    // Median rating (5-star scale)
    const sortedRatings = reviews.map(r => r.rating || 0).sort((a, b) => a - b);
    const midIdx = Math.floor(sortedRatings.length / 2);
    const medianRating = sortedRatings.length % 2 !== 0
        ? sortedRatings[midIdx]
        : ((sortedRatings[midIdx - 1] + sortedRatings[midIdx]) / 2);

    const recencyDiffStr   = recencyDiff !== null ? (recencyDiff > 0 ? '+' : '') + recencyDiff : 'N/A';
    const recencyDiffColor = recencyDiff !== null
        ? (recencyDiff > 0 ? 'text-orange-400' : recencyDiff < 0 ? 'text-blue-400' : 'text-slate-400')
        : 'text-slate-600';

    // Rating volatility (std dev) per decade
    const decadeStdDevs = decades.map(d => {
        const vals = reviews
            .filter(r => { const y = parseInt(r.mediaYear); return !isNaN(y) && Math.floor(y / 10) * 10 === d; })
            .map(r => r.rating || 0);
        if (vals.length < 2) return 0;
        const mean = vals.reduce((s, v) => s + v, 0) / vals.length;
        return parseFloat(Math.sqrt(vals.reduce((s, v) => s + Math.pow(v - mean, 2), 0) / vals.length).toFixed(2));
    });

    // Rolling average (window of N reviews sorted by timestamp)
    const rollWin    = Math.min(10, Math.max(3, Math.floor(total / 8)));
    const rollLabels = [];
    const rollData   = [];
    if (sorted.length >= rollWin) {
        for (let i = rollWin - 1; i < sorted.length; i++) {
            const slice = sorted.slice(i - rollWin + 1, i + 1);
            rollLabels.push(sorted[i].timestamp.split('T')[0]);
            rollData.push(parseFloat((slice.reduce((s, r) => s + (r.rating || 0), 0) / rollWin).toFixed(2)));
        }
    }

    // Activity calendar heatmap HTML (last 52 weeks)
    const calendarHTML = (() => {
        const MONTHS  = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
        const today   = new Date();
        const todayStr = today.toISOString().split('T')[0];
        const start   = new Date(today);
        start.setDate(today.getDate() - 363);
        start.setDate(start.getDate() - start.getDay()); // snap to Sunday
        const colorFn = n => n === 0 ? '#1e293b' : n === 1 ? '#166534' : n <= 3 ? '#16a34a' : n <= 5 ? '#22c55e' : '#4ade80';
        const weeks = [];
        const cur   = new Date(start);
        while (cur <= today) {
            const wk = [];
            for (let d = 0; d < 7; d++) {
                const ds = cur.toISOString().split('T')[0];
                wk.push({ ds, n: dateCount[ds] || 0 });
                cur.setDate(cur.getDate() + 1);
            }
            weeks.push(wk);
        }
        let mRow = '<div style="display:flex;gap:2px;margin-bottom:2px;height:14px;">';
        let lastMo = -1;
        weeks.forEach(wk => {
            const mo = new Date(wk[0].ds).getMonth();
            mRow += '<div style="min-width:13px;font-size:9px;color:#64748b;">' + (mo !== lastMo ? MONTHS[mo] : '') + '</div>';
            lastMo = mo;
        });
        mRow += '</div>';
        let wCols = '<div style="display:flex;gap:2px;">';
        weeks.forEach(wk => {
            wCols += '<div style="display:flex;flex-direction:column;gap:2px;">';
            wk.forEach(({ ds, n }) => {
                const isFuture = ds > todayStr;
                const tip = !isFuture && n > 0 ? ' title="' + ds + ': ' + n + ' film' + (n !== 1 ? 's' : '') + '"' : '';
                const ring = ds === todayStr ? ';outline:1px solid #6366f1;outline-offset:-1px' : '';
                wCols += '<div' + tip + ' style="width:11px;height:11px;border-radius:2px;background:' + (isFuture ? 'transparent' : colorFn(n)) + ring + ';"></div>';
            });
            wCols += '</div>';
        });
        wCols += '</div>';
        const dayLbls = '<div style="display:flex;flex-direction:column;gap:2px;margin-right:4px;padding-top:16px;">' +
            ['','M','','W','','F',''].map(l => '<div style="width:11px;height:11px;font-size:9px;color:#64748b;display:flex;align-items:center;">' + l + '</div>').join('') +
            '</div>';
        return '<div style="overflow-x:auto;"><div style="display:inline-flex;gap:0;align-items:flex-start;">' + dayLbls + '<div>' + mRow + wCols + '</div></div></div>';
    })();

    // 10/10 club HTML (poster grid)
    const tenClubHTML = tenClub.map(r => {
        const media = mediaMap?.[r.mediaId] || null;
        const poster = media?.poster || media?.image || '';
        const yr = r.mediaYear || '';
        if (poster) {
            return `<div class="relative group cursor-default">
                <img src="${escapeHtml(poster)}" alt="${escapeHtml(r.mediaTitle)}" class="w-full aspect-[2/3] object-cover rounded-lg border border-slate-600">
                <div class="absolute inset-0 rounded-lg bg-gradient-to-t from-black/80 via-transparent to-transparent flex items-end p-2 opacity-0 group-hover:opacity-100 transition-opacity">
                    <span class="text-white text-xs font-semibold leading-tight">${escapeHtml(r.mediaTitle)}${yr ? ` (${yr})` : ''}</span>
                </div>
            </div>`;
        }
        return `<div class="bg-slate-700/50 rounded-lg p-3 flex flex-col justify-center items-center text-center border border-slate-600 aspect-[2/3]">
            <span class="text-white text-xs font-semibold leading-snug">${escapeHtml(r.mediaTitle)}</span>
            ${yr ? `<span class="text-slate-400 text-xs mt-1">${yr}</span>` : ''}
        </div>`;
    }).join('');

    // ── Render HTML ────────────────────────────────────────────────
    container.innerHTML = `
        <h3 class="text-xl font-bold text-white mb-5">Stats</h3>

        <div class="grid grid-cols-2 sm:grid-cols-3 gap-4 mb-8">
            <div class="bg-slate-700/40 rounded-lg p-4 text-center">
                <div class="text-3xl font-bold text-white">${total}</div>
                <div class="text-slate-400 text-sm mt-1">Total Reviews</div>
            </div>
            <div class="bg-slate-700/40 rounded-lg p-4 text-center">
                <div class="text-3xl font-bold text-yellow-400">${avgRating.toFixed(2)}</div>
                <div class="text-slate-400 text-sm mt-1">Average Rating</div>
            </div>
            <div class="bg-slate-700/40 rounded-lg p-4 text-center col-span-2 sm:col-span-1">
                <div class="text-3xl font-bold text-indigo-400">${tenClub.length}</div>
                <div class="text-slate-400 text-sm mt-1">5-Star Ratings</div>
            </div>
        </div>

        <div class="grid grid-cols-2 sm:grid-cols-4 gap-4 mb-8">
            <div class="bg-slate-700/40 rounded-lg p-4 text-center">
                <div class="text-2xl font-bold ${userVsCommColor}">${userVsCommSign}${userVsCommunity}</div>
                <div class="text-slate-400 text-xs mt-1">vs community avg <span class="text-slate-500 block">(avg ≈ 3.3 / 5)</span></div>
            </div>
            <div class="bg-slate-700/40 rounded-lg p-4 text-center">
                <div class="text-2xl font-bold text-purple-400">${halfStarPct}%</div>
                <div class="text-slate-400 text-xs mt-1">half-star usage</div>
            </div>
            <div class="bg-slate-700/40 rounded-lg p-4 text-center">
                <div class="text-2xl font-bold text-teal-400">${medianRating}</div>
                <div class="text-slate-400 text-xs mt-1">median rating <span class="text-slate-500 block">/ 5</span></div>
            </div>
            <div class="bg-slate-700/40 rounded-lg p-4 text-center">
                <div class="text-2xl font-bold ${recencyDiffColor}">${recencyDiffStr}</div>
                <div class="text-slate-400 text-xs mt-1">recency bias <span class="text-slate-500 block">(new vs classic)</span></div>
            </div>
        </div>

        <div class="mb-8">
            <div class="text-sm font-medium text-slate-400 mb-3">Rating Distribution</div>
            <div style="position:relative;height:140px"><canvas id="statsDistChart"></canvas></div>
        </div>

        ${decades.length > 0 ? `
        <div class="grid grid-cols-1 sm:grid-cols-2 gap-6 mb-8">
            <div>
                <div class="text-sm font-medium text-slate-400 mb-3">Films by Decade</div>
                <div style="position:relative;height:180px"><canvas id="statsDecadeCountChart"></canvas></div>
            </div>
            <div>
                <div class="text-sm font-medium text-slate-400 mb-3">Average Rating by Decade</div>
                <div style="position:relative;height:180px"><canvas id="statsDecadeRatingChart"></canvas></div>
            </div>
        </div>` : ''}

        ${decades.length > 1 ? `
        <div class="mb-8">
            <div class="text-sm font-medium text-slate-400 mb-3">Rating Volatility by Decade <span class="text-slate-500 text-xs">(std. dev. — higher = wider spread of scores)</span></div>
            <div style="position:relative;height:160px"><canvas id="statsVolatilityChart"></canvas></div>
        </div>` : ''}

        ${scatterPts.length > 0 ? `
        <div class="mb-8">
            <div class="text-sm font-medium text-slate-400 mb-3">Rating vs. Release Year</div>
            <div style="position:relative;height:220px"><canvas id="statsScatterChart"></canvas></div>
        </div>` : ''}

        ${activityDates.length > 1 ? `
        <div class="mb-8">
            <div class="text-sm font-medium text-slate-400 mb-3">Activity Calendar <span class="text-slate-500 text-xs">(last 52 weeks)</span></div>
            ${calendarHTML}
        </div>` : ''}

        ${rollData.length > 0 ? `
        <div class="mb-8">
            <div class="text-sm font-medium text-slate-400 mb-3">Rolling Average Rating <span class="text-slate-500 text-xs">(per ${rollWin} reviews)</span></div>
            <div style="position:relative;height:160px"><canvas id="statsRollingAvgChart"></canvas></div>
        </div>` : ''}

        ${tenClub.length > 0 ? `
        <div class="mb-8">
            <div class="text-sm font-medium text-slate-400 mb-3">5-Star Club <span class="text-slate-500">(${tenClub.length})</span></div>
            <div class="grid grid-cols-3 sm:grid-cols-5 lg:grid-cols-8 gap-2">${tenClubHTML}</div>
        </div>` : ''}

        ${catHTML ? `
        <div>
            <div class="text-sm font-medium text-slate-400 mb-3">By Category</div>
            <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">${catHTML}</div>
        </div>` : ''}
    `;

    container.classList.remove('hidden');
    if (window.lucide) lucide.createIcons();

    // ── Init Chart.js ──────────────────────────────────────────────
    if (typeof Chart === 'undefined') return;
    if (typeof ChartDataLabels !== 'undefined') Chart.register(ChartDataLabels);

    const gridColor  = '#1e293b';
    const tickColor  = '#64748b';
    const labelColor = '#94a3b8';
    const baseScales = {
        x: { grid: { color: gridColor }, ticks: { color: tickColor } },
        y: { grid: { color: gridColor }, ticks: { color: tickColor } },
    };

    function mkBar(id, labels, data, color, yOverride, fmtFn) {
        const el = document.getElementById(id);
        if (!el) return;
        const fmt = fmtFn || (v => v > 0 ? v : '');
        statsCharts.push(new Chart(el, {
            type: 'bar',
            data: {
                labels,
                datasets: [{ data, backgroundColor: color, borderRadius: 3, borderSkipped: false }],
            },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                plugins: {
                    legend: { display: false },
                    datalabels: {
                        anchor: 'end',
                        align: 'end',
                        color: labelColor,
                        font: { size: 10 },
                        formatter: fmt,
                    },
                },
                scales: {
                    x: baseScales.x,
                    y: { ...baseScales.y, ...(yOverride || {}) },
                },
            },
        }));
    }

    // Rating distribution (half-star bins)
    mkBar('statsDistChart',
        ['0.5','1','1.5','2','2.5','3','3.5','4','4.5','5'],
        dist, '#6366f1');

    // Films by decade
    mkBar('statsDecadeCountChart', decadeLabels, decadeCounts, '#0ea5e9');

    // Avg rating by decade (show one decimal)
    mkBar('statsDecadeRatingChart', decadeLabels, decadeAvgs, '#f59e0b',
        { min: 0, max: 5, ticks: { color: tickColor, stepSize: 1 } },
        v => v > 0 ? v.toFixed(2) : '');

    // Scatter: rating vs year — labels too cluttered, use tooltip only
    const scEl = document.getElementById('statsScatterChart');
    if (scEl) {
        statsCharts.push(new Chart(scEl, {
            type: 'scatter',
            data: {
                datasets: [{
                    data: scatterPts,
                    backgroundColor: 'rgba(99,102,241,0.55)',
                    pointRadius: 4,
                    pointHoverRadius: 6,
                }],
            },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                plugins: {
                    legend: { display: false },
                    datalabels: { display: false },
                    tooltip: {
                        callbacks: {
                            label: ctx => `${ctx.raw.title} (${ctx.raw.x}) — ${ctx.raw.y}/5`,
                        },
                    },
                },
                scales: {
                    x: { ...baseScales.x, title: { display: true, text: 'Release Year', color: tickColor } },
                    y: { ...baseScales.y, min: 0.5, max: 5, title: { display: true, text: 'Rating', color: tickColor } },
                },
            },
        }));
    }

    // Rolling average
    const rollEl = document.getElementById('statsRollingAvgChart');
    if (rollEl) {
        statsCharts.push(new Chart(rollEl, {
            type: 'line',
            data: {
                labels: rollLabels,
                datasets: [{
                    data: rollData,
                    borderColor: '#f59e0b',
                    backgroundColor: 'rgba(245,158,11,0.1)',
                    fill: true,
                    tension: 0.4,
                    pointRadius: 0,
                    pointHoverRadius: 4,
                }],
            },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                plugins: {
                    legend: { display: false },
                    datalabels: { display: false },
                    tooltip: { callbacks: { label: ctx => `Avg: ${ctx.raw}/5` } },
                },
                scales: {
                    x: { ...baseScales.x, ticks: { color: tickColor, maxTicksLimit: 6, maxRotation: 45 } },
                    y: { ...baseScales.y, min: 0.5, max: 5 },
                },
            },
        }));
    }

    // Rating volatility by decade
    mkBar('statsVolatilityChart', decadeLabels, decadeStdDevs, '#f43f5e',
        { min: 0, ticks: { color: tickColor } },
        v => v > 0 ? v.toFixed(1) : '');

}

function getMediaIdForProfile(item) {
    if (item.id != null) return String(item.id);
    const titleSlug = (item.title || '').trim().replace(/[^a-zA-Z0-9]/g, '_').toLowerCase();
    const cat = Array.isArray(item.category) ? item.category[0] : (item.category || '');
    const catSlug = cat.trim().replace(/[^a-zA-Z0-9]/g, '_').toLowerCase();
    return catSlug ? `${catSlug}_${titleSlug}` : titleSlug;
}

async function deduplicateUserReviews(db, userId) {
    const snap = await get(ref(db, 'reviews'));
    if (!snap.exists()) return 0;
    const data = snap.val();
    const deletes = [];
    for (const [mediaId, reviews] of Object.entries(data)) {
        const mine = Object.entries(reviews)
            .filter(([, r]) => r.userId === userId)
            .sort((a, b) => new Date(b[1].timestamp || 0) - new Date(a[1].timestamp || 0));
        mine.slice(1).forEach(([reviewId]) => {
            deletes.push(remove(ref(db, `reviews/${mediaId}/${reviewId}`)));
        });
    }
    await Promise.all(deletes);
    return deletes.length;
}

function parseLetterboxdCSV(text) {
    const lines = text.trim().split(/\r?\n/);
    if (lines.length < 2) return [];
    const headers = [];
    let inQ = false, cur = '';
    for (const ch of lines[0]) {
        if (ch === '"') { inQ = !inQ; }
        else if (ch === ',' && !inQ) { headers.push(cur.trim()); cur = ''; }
        else { cur += ch; }
    }
    headers.push(cur.trim());

    function parseLine(line) {
        const fields = [];
        let inQ = false, cur = '';
        for (const ch of line) {
            if (ch === '"') { inQ = !inQ; }
            else if (ch === ',' && !inQ) { fields.push(cur.trim()); cur = ''; }
            else { cur += ch; }
        }
        fields.push(cur.trim());
        const row = {};
        headers.forEach((h, i) => { row[h] = (fields[i] || '').replace(/^"|"$/g, ''); });
        return row;
    }

    return lines.slice(1).map(parseLine).filter(r => r.Name && r.Rating && parseFloat(r.Rating) > 0);
}

function findMediaForImport(name, year, allMedia) {
    const norm = name.toLowerCase().replace(/[^a-z0-9]/g, '');
    const passes = [
        item => { const cat = (Array.isArray(item.category) ? item.category[0] : item.category || '').toLowerCase(); return (cat === 'movies' || cat === 'movie') && String(item.year) === String(year); },
        item => { const cat = (Array.isArray(item.category) ? item.category[0] : item.category || '').toLowerCase(); return cat === 'movies' || cat === 'movie'; },
        item => true,
    ];
    for (const pass of passes) {
        const match = allMedia.find(item => {
            if (!item.title) return false;
            return pass(item) && item.title.toLowerCase().replace(/[^a-z0-9]/g, '') === norm;
        });
        if (match) return match;
    }
    return null;
}

function initLetterboxdImport(db, userId, allMedia) {
    const importBtn = document.getElementById('lbImportBtn');
    const dedupBtn = document.getElementById('removeDuplicatesBtn');
    const modal = document.getElementById('lbImportModal');
    const closeBtn = document.getElementById('closeLbModal');
    const fileInput = document.getElementById('lbCsvFile');
    const step1 = document.getElementById('lbStep1');
    const step2 = document.getElementById('lbStep2');
    const step3 = document.getElementById('lbStep3');
    if (!importBtn || !modal) return;

    importBtn.classList.remove('hidden');
    if (dedupBtn) dedupBtn.classList.remove('hidden');

    let matchedItems = [];

    function openModal() {
        modal.classList.remove('hidden'); modal.classList.add('flex');
        step1.classList.remove('hidden'); step2.classList.add('hidden'); step3.classList.add('hidden');
        if (fileInput) fileInput.value = '';
        if (window.lucide) lucide.createIcons();
    }
    function closeModal() { modal.classList.add('hidden'); modal.classList.remove('flex'); }

    importBtn.addEventListener('click', openModal);
    if (closeBtn) closeBtn.addEventListener('click', closeModal);
    modal.addEventListener('click', e => { if (e.target === modal) closeModal(); });

    if (dedupBtn) {
        dedupBtn.addEventListener('click', async () => {
            dedupBtn.disabled = true;
            dedupBtn.textContent = 'Cleaning…';
            const count = await deduplicateUserReviews(db, userId);
            dedupBtn.disabled = false;
            dedupBtn.textContent = 'Remove Duplicates';
            alert(count > 0 ? `Removed ${count} duplicate review${count !== 1 ? 's' : ''}.` : 'No duplicates found.');
            if (count > 0) window.location.reload();
        });
    }

    if (fileInput) {
        fileInput.addEventListener('change', () => {
            const file = fileInput.files[0];
            if (!file) return;
            const reader = new FileReader();
            reader.onload = e => {
                const rows = parseLetterboxdCSV(e.target.result);
                matchedItems = rows.map(row => ({ row, item: findMediaForImport(row.Name, row.Year, allMedia) }));
                const matched = matchedItems.filter(m => m.item);
                const unmatched = matchedItems.filter(m => !m.item);

                document.getElementById('lbPreviewStats').innerHTML = `
                    <div class="bg-slate-700/50 rounded-lg p-3 text-center"><div class="text-2xl font-bold text-white">${rows.length}</div><div class="text-slate-400 text-xs mt-1">Total in CSV</div></div>
                    <div class="bg-green-900/40 rounded-lg p-3 text-center"><div class="text-2xl font-bold text-green-400">${matched.length}</div><div class="text-slate-400 text-xs mt-1">Matched</div></div>
                    <div class="bg-slate-700/30 rounded-lg p-3 text-center"><div class="text-2xl font-bold text-slate-400">${unmatched.length}</div><div class="text-slate-400 text-xs mt-1">Not in TrueRated</div></div>
                `;
                document.getElementById('lbPreviewList').innerHTML = matched.map(m => {
                    const rating = parseFloat(m.row.Rating);
                    return `<div class="flex items-center justify-between px-2 py-1 rounded bg-slate-700/40">
                        <span class="text-slate-200 truncate">${m.row.Name} <span class="text-slate-500 text-xs">(${m.row.Year || '?'})</span></span>
                        <span class="text-yellow-400 text-xs flex-shrink-0 ml-2 font-medium">${rating}/5</span>
                    </div>`;
                }).join('');

                step1.classList.add('hidden');
                step2.classList.remove('hidden');
            };
            reader.readAsText(file);
        });
    }

    document.getElementById('lbBackBtn')?.addEventListener('click', () => {
        step2.classList.add('hidden'); step1.classList.remove('hidden');
    });

    document.getElementById('lbConfirmImport')?.addEventListener('click', async () => {
        const confirmBtn = document.getElementById('lbConfirmImport');
        confirmBtn.disabled = true; confirmBtn.textContent = 'Importing…';

        const reviewKey = `lb_${userId}`;
        let imported = 0, skipped = 0;

        for (const { row, item } of matchedItems) {
            if (!item) continue;
            const rating = Math.round(parseFloat(row.Rating) * 2) / 2; // snap to half-stars
            if (!isValidRating(rating)) { skipped++; continue; }
            const mediaId = getMediaIdForProfile(item);
            const timestamp = row.Date ? new Date(row.Date + 'T12:00:00').toISOString() : new Date().toISOString();
            try {
                await set(ref(db, `reviews/${mediaId}/${reviewKey}`), {
                    userId,
                    rating,
                    reviewText: '',
                    timestamp,
                    mediaTitle: item.title,
                    mediaCategory: Array.isArray(item.category) ? item.category[0] : (item.category || ''),
                    mediaYear: item.year || row.Year || '',
                    source: 'letterboxd',
                });
                imported++;
            } catch (err) {
                console.error('[LB Import] Write failed:', err);
                skipped++;
            }
        }

        step2.classList.add('hidden'); step3.classList.remove('hidden');
        document.getElementById('lbResultContent').innerHTML = `
            <div class="text-green-400 font-bold text-4xl mb-2">${imported}</div>
            <div class="text-white font-semibold mb-1">reviews imported</div>
            ${skipped > 0 ? `<p class="text-slate-500 text-sm mb-4">${skipped} skipped (invalid rating)</p>` : '<br>'}
            <p class="text-slate-500 text-xs mb-5">Re-importing the same CSV will update existing entries, not duplicate them.</p>
            <button id="lbDoneBtn" class="bg-indigo-600 hover:bg-indigo-700 text-white px-6 py-2 rounded-lg transition-colors">Done</button>
        `;
        document.getElementById('lbDoneBtn')?.addEventListener('click', () => {
            closeModal();
            if (imported > 0) window.location.reload();
        });
        confirmBtn.disabled = false; confirmBtn.textContent = 'Import';
    });
}

function initWatchlistControls(allItems, container) {
    const controls = document.getElementById('watchlistControls');
    const searchEl = document.getElementById('watchlistSearch');
    const sortEl = document.getElementById('watchlistSort');
    const filtersEl = document.getElementById('watchlistCategoryFilters');
    if (!controls || !searchEl || !sortEl || !filtersEl) return;

    const CATEGORY_LABELS = { movies: 'Movies', tv: 'TV', music: 'Music', games: 'Games', books: 'Books' };
    const CATEGORY_NORMALIZE = { movie: 'movies', book: 'books', game: 'games', 'tv show': 'tv', show: 'tv' };

    function normalizeCategory(raw) {
        const lower = (Array.isArray(raw) ? raw[0] : raw || '').toLowerCase().trim();
        return CATEGORY_NORMALIZE[lower] || lower;
    }

    // Build category pills from what's actually in the list
    const categories = [...new Set(allItems.map(item => normalizeCategory(item.category)).filter(Boolean))].sort();

    let activeCategory = 'all';

    const allPill = document.createElement('button');
    allPill.textContent = 'All';
    allPill.className = 'px-2.5 py-1 rounded-full text-xs font-medium bg-indigo-600 text-white transition-colors';
    allPill.dataset.cat = 'all';
    filtersEl.appendChild(allPill);

    categories.forEach(cat => {
        const pill = document.createElement('button');
        pill.textContent = CATEGORY_LABELS[cat] || cat;
        pill.className = 'px-2.5 py-1 rounded-full text-xs font-medium bg-slate-700 text-slate-300 hover:bg-slate-600 transition-colors';
        pill.dataset.cat = cat;
        filtersEl.appendChild(pill);
    });

    function applyFilters() {
        const term = searchEl.value.trim().toLowerCase();
        const sort = sortEl.value;

        let filtered = allItems.filter(item => {
            const cat = normalizeCategory(item.category);
            const matchesCat = activeCategory === 'all' || cat === activeCategory;
            const matchesSearch = !term || (item.title || '').toLowerCase().includes(term);
            return matchesCat && matchesSearch;
        });

        filtered.sort((a, b) => {
            if (sort === 'added') return (b.addedAt || 0) - (a.addedAt || 0);
            if (sort === 'title-az') return (a.title || '').localeCompare(b.title || '');
            if (sort === 'title-za') return (b.title || '').localeCompare(a.title || '');
            if (sort === 'year-new') return parseInt(b.year || 0) - parseInt(a.year || 0);
            if (sort === 'year-old') return parseInt(a.year || 0) - parseInt(b.year || 0);
            return 0;
        });

        container.innerHTML = '';
        if (filtered.length === 0) {
            container.innerHTML = '<p class="text-slate-500 text-center py-4">No items match your search.</p>';
        } else {
            filtered.forEach(item => container.appendChild(createWatchlistItem(item)));
        }
    }

    filtersEl.addEventListener('click', e => {
        const pill = e.target.closest('[data-cat]');
        if (!pill) return;
        activeCategory = pill.dataset.cat;
        filtersEl.querySelectorAll('[data-cat]').forEach(p => {
            const isActive = p.dataset.cat === activeCategory;
            p.className = isActive
                ? 'px-2.5 py-1 rounded-full text-xs font-medium bg-indigo-600 text-white transition-colors'
                : 'px-2.5 py-1 rounded-full text-xs font-medium bg-slate-700 text-slate-300 hover:bg-slate-600 transition-colors';
        });
        applyFilters();
    });

    const applyBtn = document.getElementById('watchlistApplyBtn');
    if (applyBtn) applyBtn.addEventListener('click', applyFilters);

    controls.style.display = '';
    applyFilters();
}

// ─────────────────────────────────────────────────────────────────────────────

document.addEventListener('DOMContentLoaded', () => {
    console.log("DOM Content Loaded, starting script.");
    lucide.createIcons();

    const mobileMenuButton = document.getElementById('mobile-menu-button');
    const mobileMenu = document.getElementById('mobile-menu');
    if (mobileMenuButton && mobileMenu) {
        mobileMenuButton.addEventListener('click', () => {
            mobileMenu.classList.toggle('hidden');
        });
    }

    const params = new URLSearchParams(window.location.search);
    const urlReviewerId = params.get('id');
    console.log("Reviewer ID from URL:", urlReviewerId);

    if (urlReviewerId) {
        loadProfile(urlReviewerId);
    } else {
        onAuthStateChanged(auth, (user) => {
            if (user) {
                loadProfile(user.uid);
            } else {
                const container = document.getElementById('profile-container');
                if (container) {
                    container.innerHTML = '<p class="text-center text-red-500">Reviewer ID not provided and you are not logged in.</p>';
                }
            }
        });
    }
});

async function loadProfile(reviewerId) {
    const db = getDatabase(app);
    const reviewerRef = ref(db, 'reviewers/' + reviewerId);
    
    try {
        console.log("Fetching reviewer data from Firebase...");
        const snapshot = await get(reviewerRef);
        let reviewerData = snapshot.val();

        if (!snapshot.exists()) {
            // Fallback: If viewing own profile but data is missing, create default data
            const currentUser = auth.currentUser;
            if (currentUser && currentUser.uid === reviewerId) {
                console.log("Profile missing in DB, creating default...");
                reviewerData = {
                    name: currentUser.displayName || currentUser.email.split('@')[0],
                    bio: "Welcome to my profile!",
                    createdAt: new Date().toISOString()
                };
                await set(reviewerRef, reviewerData);
            } else {
                document.getElementById('profile-container').innerHTML = '<p class="text-center text-red-500">Reviewer not found.</p>';
                return;
            }
        }

        console.log("Reviewer Data:", reviewerData);

        const reviewerForFeed = {
            id: reviewerId,
            username: reviewerData.name,
            avatar: reviewerData.avatar,
            bio: reviewerData.bio,
            following: [],
            followers: 0
        };

        console.log("Populating profile info...");
        const profileAvatarSlot = document.getElementById('profileAvatar');
        if (profileAvatarSlot) {
            const avatarEl = makeAvatarEl(reviewerData.name, reviewerData.avatar, 'w-32 h-32', '2.5rem');
            avatarEl.classList.add('border-4', 'border-slate-700');
            profileAvatarSlot.replaceWith(avatarEl);
        }
        
        // For reviewer-profile.html
        const profileName = document.getElementById('profileName');
        if (profileName) profileName.textContent = reviewerData.name;
        
        const profileBio = document.getElementById('profileBio');
        if (profileBio) profileBio.textContent = reviewerData.bio || 'No bio provided.';
        
        // For userprofile.html
        const profileTitle = document.getElementById('profileTitle');
        if (profileTitle && auth.currentUser && auth.currentUser.uid === reviewerId) {
            profileTitle.textContent = `${reviewerData.name}'s Profile`;
        }

        const profileInfoContainer = document.getElementById('profileInfo');
        if (profileInfoContainer) {
            const joinDate = reviewerData.createdAt ? new Date(reviewerData.createdAt).toLocaleDateString() : 'Unknown';
            profileInfoContainer.innerHTML = `
                <p class="text-sm"><strong>Bio:</strong> ${escapeHtml(reviewerData.bio || 'No bio provided.')}</p>
                <p class="text-sm mt-1"><strong>Favorite Genres:</strong> ${escapeHtml(reviewerData.genres || 'N/A')}</p>
                <p class="text-xs text-slate-500 mt-2">Joined: ${joinDate}</p>
            `;
        }

        console.log("Fetching media...");
        const [movies, tvData, booksData] = await Promise.all([fetchMovies(), fetchTV(), fetchBooks()]);

        // Deduplicate movies the same way cards.js does: prefer entries with
        // releaseDate (TMDB-sourced), key by tmdb_id when present, else cat_title slug.
        const movieSeen = new Map();
        for (const item of movies) {
            if (!item?.title) continue;
            if (item.tmdb_id) {
                const key = String(item.tmdb_id);
                if (!movieSeen.has(key) || (!movieSeen.get(key).releaseDate && item.releaseDate)) {
                    movieSeen.set(key, item);
                }
            } else {
                const slug = `${(item.category || '').trim().toLowerCase().replace(/[^a-z0-9]/g, '_')}_${(item.title || '').trim().toLowerCase().replace(/[^a-z0-9]/g, '_')}`;
                if (!movieSeen.has(slug)) movieSeen.set(slug, item);
            }
        }
        const dedupedMovies = [...movieSeen.values()];

        const allMedia = [...dedupedMovies, ...tvData, ...music, ...games, ...booksData].filter(item => item && item.title);
        console.log("Total media items:", allMedia.length, `(${movies.length - dedupedMovies.length} movie dupes removed)`);
        
        let allReviews = [];
        console.log("Fetching all reviews...");
        
        // Create a map for faster media lookup.
        // Index by both the plain title slug AND the category-prefixed slug (e.g. "movies_the_dark_knight")
        // because cards.js saves Firebase review keys in the category-prefixed format via getMediaId().
        const mediaMap = {};
        allMedia.forEach(media => {
            if (media.id != null) {
                mediaMap[media.id] = media;
            }
            if (media.title) {
                const titleSlug = media.title.trim().replace(/[^a-zA-Z0-9]/g, '_').toLowerCase();
                mediaMap[titleSlug] = media;
                const cat = Array.isArray(media.category) ? media.category[0] : (media.category || '');
                const catSlug = cat.trim().replace(/[^a-zA-Z0-9]/g, '_').toLowerCase();
                if (catSlug) {
                    mediaMap[`${catSlug}_${titleSlug}`] = media;
                }
            }
        });

        const reviewsRef = ref(db, 'reviews');
        const reviewsSnapshot = await get(reviewsRef);

        if (reviewsSnapshot.exists()) {
            const reviewsData = reviewsSnapshot.val();
            Object.entries(reviewsData).forEach(([mediaId, reviews]) => {
                Object.entries(reviews).forEach(([reviewId, review]) => {
                    if (review.userId === reviewerId) {
                        const mediaItem = mediaMap[mediaId];
                        allReviews.push({
                            ...review,
                            id: reviewId,
                            mediaId: mediaId,
                            mediaTitle: mediaItem ? mediaItem.title : mediaId.replace(/_/g, ' '),
                            mediaCategory: mediaItem ? (mediaItem.category || 'unknown') : 'unknown'
                        });
                    }
                });
            });
        }
        console.log("Found reviews for this user:", allReviews.length);

        renderStats(allReviews, mediaMap);

        const isOwner = auth.currentUser && auth.currentUser.uid === reviewerId;

        if (isOwner) initLetterboxdImport(db, reviewerId, allMedia);

        // Render favorites section (non-fatal if rules block read)
        let favData = {};
        try {
            const favSnap = await get(ref(db, `favorites/${reviewerId}`));
            if (favSnap.exists()) favData = favSnap.val();
        } catch (e) {
            console.warn('Favorites read blocked — check Firebase rules:', e.message);
        }
        renderFavoritesSection(favData, allMedia, mediaMap, isOwner, db, reviewerId);

        const userReviewsContainer = document.getElementById('userReviews');
        if (allReviews.length > 0) {
            userReviewsContainer.innerHTML = '';
            allReviews.sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp));
            allReviews.forEach(review => {
                const mediaItem = mediaMap[review.mediaId] || null;
                const feedItem = createFeedItem(review, reviewerForFeed, mediaItem, isOwner);
                userReviewsContainer.appendChild(feedItem);
            });
        } else {
            userReviewsContainer.innerHTML = '<p class="text-slate-500 text-center">This reviewer has not posted any reviews yet.</p>';
        }

        // Fetch and Render Watchlist
        console.log("Fetching watchlist...");
        const watchlistContainer = document.getElementById('userWatchlist');
        if (watchlistContainer) {
            const watchlistRef = ref(db, `watchlist/${reviewerId}`);
            const watchlistSnapshot = await get(watchlistRef);

            let watchlistItems = [];

            if (watchlistSnapshot.exists()) {
                const watchlistData = watchlistSnapshot.val();
                Object.entries(watchlistData).forEach(([mediaKey, val]) => {
                    const mediaItem = mediaMap[mediaKey];
                    if (mediaItem) {
                        watchlistItems.push({ ...mediaItem, addedAt: typeof val === 'number' ? val : 0 });
                    }
                });
            }

            if (watchlistItems.length === 0) {
                watchlistContainer.innerHTML = '<p class="text-slate-500 text-center">Watchlist is empty.</p>';
            } else {
                initWatchlistControls(watchlistItems, watchlistContainer);
            }
        }

    } catch (error) {
        console.error("An error occurred:", error);
        const container = document.getElementById('profile-container');
        if (container) {
            container.innerHTML = `<p class="text-center text-red-500">An error occurred while loading the profile: ${error.message}</p>`;
        }
    }

    lucide.createIcons();
}
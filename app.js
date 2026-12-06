(() => {
  'use strict';

  const STORAGE_KEY = 'hk_tree_id_progress_v1';
  const trees = Array.isArray(window.HK_TREES) ? window.HK_TREES : [];

  // 內建 100% 離線植物 SVG 佔位圖（當本機照片尚未下載或遺失時自動啟用）
  const PLACEHOLDER_SVG =
    'data:image/svg+xml;charset=UTF-8,' +
    encodeURIComponent(`
      <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 480 300">
        <defs>
          <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="#e8f3e6"/>
            <stop offset="100%" stop-color="#f7f9f2"/>
          </linearGradient>
        </defs>
        <rect width="480" height="300" fill="url(#sky)"/>
        <ellipse cx="240" cy="255" rx="165" ry="22" fill="#d7e7d1"/>
        <rect x="228" y="165" width="24" height="86" rx="10" fill="#8b684c"/>
        <path d="M240 198 L212 172" stroke="#8b684c" stroke-width="8" stroke-linecap="round"/>
        <path d="M240 185 L268 162" stroke="#8b684c" stroke-width="8" stroke-linecap="round"/>
        <circle cx="240" cy="112" r="58" fill="#5c9b72"/>
        <circle cx="195" cy="135" r="42" fill="#4b8861"/>
        <circle cx="285" cy="136" r="42" fill="#6fb084"/>
        <circle cx="240" cy="78" r="38" fill="#7ec092"/>
        <text x="240" y="286" text-anchor="middle" font-family="sans-serif" font-size="14" fill="#4f6b58">
          暫無本機照片（請執行下載腳本或放入 ./images/）
        </text>
      </svg>
    `);

  // 預設學習與測驗紀錄
  function defaultState() {
    return {
      statuses: {}, // { [treeId]: 'mastered' | 'review' }
      quiz: {
        answered: 0,
        correct: 0,
        streak: 0,
        bestStreak: 0
      }
    };
  }

  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return defaultState();
      const parsed = JSON.parse(raw);
      return {
        statuses: parsed.statuses || {},
        quiz: {
          answered: Number(parsed.quiz?.answered) || 0,
          correct: Number(parsed.quiz?.correct) || 0,
          streak: Number(parsed.quiz?.streak) || 0,
          bestStreak: Number(parsed.quiz?.bestStreak) || 0
        }
      };
    } catch {
      return defaultState();
    }
  }

  function saveState() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // 忽略無痕模式等寫入限制
    }
  }

  let state = loadState();
  let currentMode = 'flashcard';
  let contentsMode = 'az'; // 'az' | 'family' | 'status' | 'flowering'
  let contentsSearchQuery = '';
  let selectedFloweringMonth = 1; // 1..12 or 'missing'
  let currentFilter = 'all';
  let deck = [...trees];
  let currentIndex = 0;
  let isFlipped = false;
  let isBlindMode = false;

  // 測驗狀態
  let quizType = 'guess-name'; // 'guess-name' | 'guess-feature'
  let quizCategory = 'all'; // 'all' | 'family' | 'flowering'
  let quizSubFilter = ''; // family name or month '1'..'12' | 'missing'
  let quizQueue = [];
  let lastQuizTreeId = null;
  let currentQuestion = null;
  let questionAnswered = false;

  // DOM 參照
  const el = {
    tabFlashcard: document.getElementById('tab-flashcard'),
    tabContents: document.getElementById('tab-contents'),
    tabQuiz: document.getElementById('tab-quiz'),
    viewFlashcard: document.getElementById('view-flashcard'),
    viewContents: document.getElementById('view-contents'),
    viewQuiz: document.getElementById('view-quiz'),
    contentsList: document.getElementById('contents-list'),
    contentsCount: document.getElementById('contents-count'),
    contentsSub: document.getElementById('contents-sub'),
    contentsSearch: document.getElementById('contents-search'),
    contentsSearchStatus: document.getElementById('contents-search-status'),
    btnClearSearch: document.getElementById('btn-clear-search'),
    contentsModePills: document.querySelectorAll('.contents-mode-pills .pill'),

    masterySummary: document.getElementById('mastery-summary'),
    progressBarTrack: document.getElementById('progress-bar-track'),
    progressBarFill: document.getElementById('progress-bar-fill'),
    btnResetProgress: document.getElementById('btn-reset-progress'),

    filterPills: document.querySelectorAll('.filter-pills .pill'),
    countAll: document.getElementById('count-all'),
    countUnseen: document.getElementById('count-unseen'),
    countReview: document.getElementById('count-review'),
    countMastered: document.getElementById('count-mastered'),
    toggleBlind: document.getElementById('toggle-blind'),
    btnShuffle: document.getElementById('btn-shuffle'),

    flashcardEmpty: document.getElementById('flashcard-empty'),
    emptyTitle: document.getElementById('empty-title'),
    emptyDesc: document.getElementById('empty-desc'),
    btnShowAll: document.getElementById('btn-show-all'),

    flashcardStage: document.getElementById('flashcard-stage'),
    flashcardControls: document.getElementById('flashcard-controls'),
    flashcard: document.getElementById('flashcard'),
    cardStatusBadge: document.getElementById('card-status-badge'),
    cardIndexBadge: document.getElementById('card-index-badge'),
    cardPhotoCarousel: document.getElementById('card-photo-carousel'),
    cardPhotoStrip: document.getElementById('card-photo-strip'),
    cardPhotoCounter: document.getElementById('card-photo-counter'),
    btnPhotoPrev: document.getElementById('btn-photo-prev'),
    btnPhotoNext: document.getElementById('btn-photo-next'),
    btnPhotoZoom: document.getElementById('btn-photo-zoom'),
    cardPhotoDots: document.getElementById('card-photo-dots'),
    cardNameGroup: document.getElementById('card-name-group'),
    cardBlindHint: document.getElementById('card-blind-hint'),
    cardZhName: document.getElementById('card-zh-name'),
    cardEnName: document.getElementById('card-en-name'),
    cardSciName: document.getElementById('card-sci-name'),

    backZhName: document.getElementById('back-zh-name'),
    backEnName: document.getElementById('back-en-name'),
    backSciName: document.getElementById('back-sci-name'),
    backFamily: document.getElementById('back-family'),
    boxLeaf: document.getElementById('box-leaf'),
    boxStem: document.getElementById('box-stem'),
    boxFlower: document.getElementById('box-flower'),
    boxFruit: document.getElementById('box-fruit'),
    boxFloweringPeriod: document.getElementById('box-flowering-period'),
    backLeaf: document.getElementById('back-leaf'),
    backStem: document.getElementById('back-stem'),
    backFlower: document.getElementById('back-flower'),
    backFruit: document.getElementById('back-fruit'),
    backFloweringPeriod: document.getElementById('back-flowering-period'),
    backHkTip: document.getElementById('back-hk-tip'),
    backSubpageUrl: document.getElementById('back-subpage-url'),

    btnPrev: document.getElementById('btn-prev'),
    btnNext: document.getElementById('btn-next'),
    btnMarkReview: document.getElementById('btn-mark-review'),
    btnMarkMastered: document.getElementById('btn-mark-mastered'),

    quizTypePills: document.querySelectorAll('.quiz-type-pills .pill'),
    quizCategoryPills: document.querySelectorAll('.quiz-category-pills .pill'),
    quizSubfilter: document.getElementById('quiz-subfilter'),
    quizPoolCount: document.getElementById('quiz-pool-count'),
    quizScore: document.getElementById('quiz-score'),
    quizAccuracy: document.getElementById('quiz-accuracy'),
    quizStreak: document.getElementById('quiz-streak'),
    quizBestStreak: document.getElementById('quiz-best-streak'),
    quizBadge: document.getElementById('quiz-badge'),
    quizPromptBox: document.getElementById('quiz-prompt-box'),
    quizOptions: document.getElementById('quiz-options'),
    quizFeedback: document.getElementById('quiz-feedback'),
    feedbackResult: document.getElementById('feedback-result'),
    feedbackTreeTitle: document.getElementById('feedback-tree-title'),
    feedbackTip: document.getElementById('feedback-tip'),
    btnNextQuestion: document.getElementById('btn-next-question'),

    photoZoomModal: document.getElementById('photo-zoom-modal'),
    zoomTreeName: document.getElementById('zoom-tree-name'),
    zoomPhotoIndex: document.getElementById('zoom-photo-index'),
    zoomLevelText: document.getElementById('zoom-level-text'),
    zoomViewport: document.getElementById('zoom-viewport'),
    zoomImg: document.getElementById('zoom-img'),
    btnZoomIn: document.getElementById('btn-zoom-in'),
    btnZoomOut: document.getElementById('btn-zoom-out'),
    btnZoomReset: document.getElementById('btn-zoom-reset'),
    btnZoomClose: document.getElementById('btn-zoom-close'),
    btnZoomPrev: document.getElementById('btn-zoom-prev'),
    btnZoomNext: document.getElementById('btn-zoom-next')
  };

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function formatScientificNameHtml(name) {
    const raw = (name || '').trim();
    if (!raw) return '未提供學名';
    const parts = raw.split(/(\b(?:var\.|subsp\.|ssp\.|f\.)|\s×\s)/i);
    return parts
      .filter((p) => p !== '')
      .map((part) => {
        const trimmed = part.trim();
        if (!trimmed) return part;
        if (/^(?:var\.|subsp\.|ssp\.|f\.)$/i.test(trimmed) || trimmed === '×') {
          return `<span class="sci-rank">${escapeHtml(part)}</span>`;
        }
        const lead = part.match(/^\s*/)[0];
        const trail = part.match(/\s*$/)[0];
        return `${lead}<i class="scientific-name">${escapeHtml(trimmed)}</i>${trail}`;
      })
      .join('');
  }

  function getStatus(treeId) {
    return state.statuses[treeId] || 'unseen';
  }

  function shuffleArray(arr) {
    const copy = [...arr];
    for (let i = copy.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return copy;
  }

  let currentPhotoIndex = 0;
  let totalPhotos = 1;

  // 照片放大檢視狀態
  let zoomScale = 1;
  let zoomPanX = 0;
  let zoomPanY = 0;
  let isZoomDragging = false;
  let zoomDragStartX = 0;
  let zoomDragStartY = 0;
  let zoomImages = [];
  let zoomIndex = 0;
  let zoomAlt = '放大照片';
  let zoomOnIndexChange = null;
  let zoomSwipeStartX = null;
  let zoomSwipeStartY = null;
  let zoomSuppressBackdropClose = false;

  function applyZoomTransform() {
    el.zoomImg.style.transform = `translate(${zoomPanX}px, ${zoomPanY}px) scale(${zoomScale})`;
    el.zoomLevelText.textContent = `${Math.round(zoomScale * 100)}%`;
    el.zoomViewport.classList.toggle('is-zoomed', zoomScale > 1);
  }

  function resetZoom() {
    zoomScale = 1;
    zoomPanX = 0;
    zoomPanY = 0;
    isZoomDragging = false;
    el.zoomViewport.classList.remove('is-dragging');
    applyZoomTransform();
  }

  function setZoomScale(nextScale) {
    const clamped = Math.max(1, Math.min(4, Math.round(nextScale * 100) / 100));
    zoomScale = clamped;
    if (zoomScale === 1) {
      zoomPanX = 0;
      zoomPanY = 0;
    }
    applyZoomTransform();
  }

  function renderZoomPhoto() {
    resetZoom();
    const total = zoomImages.length || 1;
    const safeIdx = Math.max(0, Math.min(zoomIndex, total - 1));
    zoomIndex = safeIdx;
    const src = zoomImages[safeIdx] || PLACEHOLDER_SVG;

    el.zoomPhotoIndex.textContent = `${safeIdx + 1} / ${total}`;
    attachSafeImage(el.zoomImg, src, zoomAlt, null);

    const hasMulti = total > 1;
    if (el.btnZoomPrev) el.btnZoomPrev.classList.toggle('hidden', !hasMulti);
    if (el.btnZoomNext) el.btnZoomNext.classList.toggle('hidden', !hasMulti);
  }

  function stepZoomPhoto(delta) {
    if (zoomImages.length <= 1) return;
    zoomIndex = (zoomIndex + delta + zoomImages.length) % zoomImages.length;
    renderZoomPhoto();
    if (typeof zoomOnIndexChange === 'function') {
      zoomOnIndexChange(zoomIndex);
    }
  }

  function openZoomGallery({ images, index = 0, titleHtml, alt, onIndexChange = null }) {
    zoomImages = Array.isArray(images) && images.length > 0 ? images : [PLACEHOLDER_SVG];
    zoomIndex = index;
    zoomAlt = alt || '放大照片';
    zoomOnIndexChange = onIndexChange;

    el.zoomTreeName.innerHTML = titleHtml;
    renderZoomPhoto();
    el.photoZoomModal.classList.remove('hidden');
  }

  function openZoomModal() {
    if (deck.length === 0) return;
    const tree = deck[currentIndex];
    const imgs = getTreeImages(tree);
    const titleHtml = isBlindMode
      ? '樹木照片檢視'
      : `${tree.zhName}（${formatScientificNameHtml(tree.scientificName)}）`;

    openZoomGallery({
      images: imgs,
      index: currentPhotoIndex,
      titleHtml,
      alt: isBlindMode ? '樹木放大照片' : `${tree.zhName} 放大照片`,
      onIndexChange: (newIdx) => {
        scrollToPhoto(newIdx);
      }
    });
  }

  function closeZoomModal() {
    el.photoZoomModal.classList.add('hidden');
    resetZoom();
  }

  function getTreeImages(tree) {
    if (Array.isArray(tree.images) && tree.images.length > 0) {
      return tree.images;
    }
    if (tree.image) {
      return [tree.image];
    }
    return [PLACEHOLDER_SVG];
  }

  function updatePhotoIndicators(idx) {
    currentPhotoIndex = Math.max(0, Math.min(idx, totalPhotos - 1));
    el.cardPhotoCounter.textContent = `${currentPhotoIndex + 1} / ${totalPhotos}`;
    const dots = el.cardPhotoDots.querySelectorAll('.photo-dot');
    dots.forEach((dot, i) => {
      dot.classList.toggle('active', i === currentPhotoIndex);
      dot.setAttribute('aria-selected', i === currentPhotoIndex ? 'true' : 'false');
    });
  }

  function scrollToPhoto(idx) {
    if (totalPhotos <= 1) return;
    resetZoom();
    const targetIdx = (idx + totalPhotos) % totalPhotos;
    const width = el.cardPhotoStrip.clientWidth || 1;
    el.cardPhotoStrip.scrollTo({ left: targetIdx * width, behavior: 'smooth' });
    updatePhotoIndicators(targetIdx);
  }

  function renderPhotoGallery(tree) {
    const imgs = getTreeImages(tree);
    totalPhotos = imgs.length;
    currentPhotoIndex = 0;

    el.cardPhotoStrip.innerHTML = '';
    el.cardPhotoDots.innerHTML = '';

    imgs.forEach((src, i) => {
      const slide = document.createElement('div');
      slide.className = 'photo-slide';

      const img = document.createElement('img');
      const badge = document.createElement('div');
      badge.className = 'fallback-badge hidden';
      badge.textContent = '離線預設插圖';

      attachSafeImage(
        img,
        src,
        `${tree.zhName} (${tree.scientificName}) 照片 ${i + 1}`,
        badge
      );

      img.addEventListener('dblclick', (e) => {
        e.preventDefault();
        e.stopPropagation();
        openZoomModal();
      });

      slide.appendChild(img);
      slide.appendChild(badge);
      el.cardPhotoStrip.appendChild(slide);

      const dot = document.createElement('button');
      dot.type = 'button';
      dot.className = `photo-dot${i === 0 ? ' active' : ''}`;
      dot.setAttribute('aria-label', `第 ${i + 1} 張照片`);
      dot.addEventListener('click', (e) => {
        e.stopPropagation();
        scrollToPhoto(i);
      });
      el.cardPhotoDots.appendChild(dot);
    });

    const multi = totalPhotos > 1;
    el.btnPhotoPrev.classList.toggle('hidden', !multi);
    el.btnPhotoNext.classList.toggle('hidden', !multi);
    el.cardPhotoDots.classList.toggle('hidden', !multi);

    el.cardPhotoStrip.scrollLeft = 0;
    updatePhotoIndicators(0);
  }
  function attachSafeImage(imgEl, src, alt, fallbackBadgeEl) {
    if (fallbackBadgeEl) fallbackBadgeEl.classList.add('hidden');
    imgEl.onerror = () => {
      imgEl.onerror = null;
      imgEl.src = PLACEHOLDER_SVG;
      if (fallbackBadgeEl) fallbackBadgeEl.classList.remove('hidden');
    };
    imgEl.alt = alt;
    imgEl.src = src;
  }

  function updateProgressUI() {
    const total = trees.length;
    let mastered = 0;
    let review = 0;

    for (const t of trees) {
      const s = getStatus(t.id);
      if (s === 'mastered') mastered++;
      else if (s === 'review') review++;
    }
    const unseen = total - mastered - review;

    el.countAll.textContent = total;
    el.countUnseen.textContent = unseen;
    el.countReview.textContent = review;
    el.countMastered.textContent = mastered;

    el.masterySummary.textContent = `已掌握 ${mastered} / ${total} 種`;
    const pct = total > 0 ? Math.round((mastered / total) * 100) : 0;
    el.progressBarFill.style.width = `${pct}%`;
    el.progressBarTrack.setAttribute('aria-valuenow', String(mastered));
  }

  function applyFilter(preserveId = null) {
    const filtered = trees.filter((t) => {
      if (currentFilter === 'all') return true;
      return getStatus(t.id) === currentFilter;
    });

    deck = filtered;
    if (preserveId) {
      const idx = deck.findIndex((t) => t.id === preserveId);
      currentIndex = idx >= 0 ? idx : 0;
    } else {
      currentIndex = 0;
    }
    renderFlashcard();
  }

  function renderFlashcard() {
    updateProgressUI();

    if (deck.length === 0) {
      el.flashcardStage.classList.add('hidden');
      el.flashcardControls.classList.add('hidden');
      el.flashcardEmpty.classList.remove('hidden');

      const labelMap = {
        unseen: '未學習',
        review: '需複習',
        mastered: '已掌握'
      };
      el.emptyTitle.textContent = `目前沒有「${labelMap[currentFilter] || ''}」的樹木`;
      el.emptyDesc.textContent =
        currentFilter === 'unseen'
          ? '太棒了！您已經瀏覽完所有樹木！'
          : '試試切換其他分類，繼續認識更多香港樹木。';
      return;
    }

    el.flashcardEmpty.classList.add('hidden');
    el.flashcardStage.classList.remove('hidden');
    el.flashcardControls.classList.remove('hidden');

    if (currentIndex >= deck.length) currentIndex = deck.length - 1;
    if (currentIndex < 0) currentIndex = 0;

    const tree = deck[currentIndex];
    const status = getStatus(tree.id);

    // 重置翻轉狀態
    isFlipped = false;
    el.flashcard.classList.remove('is-flipped');

    // 狀態標籤
    const statusText = {
      unseen: '未學習',
      review: '需複習',
      mastered: '已掌握'
    };
    el.cardStatusBadge.className = `status-badge ${status}`;
    el.cardStatusBadge.textContent = statusText[status];
    el.cardIndexBadge.textContent = `${currentIndex + 1} / ${deck.length}`;

    // 多圖橫向滑動圖庫
    renderPhotoGallery(tree);

    // 正面名稱 / 盲測模式
    el.cardZhName.textContent = tree.zhName;
    el.cardEnName.textContent = tree.enName;
    el.cardSciName.innerHTML = formatScientificNameHtml(tree.scientificName);
    if (isBlindMode) {
      el.cardNameGroup.classList.add('hidden');
      el.cardBlindHint.classList.remove('hidden');
    } else {
      el.cardNameGroup.classList.remove('hidden');
      el.cardBlindHint.classList.add('hidden');
    }

    // 背面資料
    el.backZhName.textContent = tree.zhName;
    el.backEnName.textContent = tree.enName;
    el.backSciName.innerHTML = formatScientificNameHtml(tree.scientificName);
    el.backFamily.textContent = tree.family;
    const setTrait = (boxEl, textEl, val) => {
      const content = val && val.trim() ? val : '不詳';
      textEl.textContent = content;
      if (boxEl) {
        boxEl.classList.toggle('is-missing', content === '不詳');
      }
    };

    setTrait(el.boxLeaf, el.backLeaf, tree.leaf);
    setTrait(el.boxStem, el.backStem, tree.stem);
    setTrait(el.boxFlower, el.backFlower, tree.flower);
    setTrait(el.boxFruit, el.backFruit, tree.fruit);
    setTrait(el.boxFloweringPeriod, el.backFloweringPeriod, tree.floweringPeriod);
    el.backHkTip.textContent = tree.hkTip || '不詳';
    if (el.backSubpageUrl) {
      const hasUrl = tree.subpageUrl && tree.subpageUrl.startsWith('http');
      el.backSubpageUrl.textContent = tree.subpageUrl || '不詳';
      el.backSubpageUrl.href = hasUrl ? tree.subpageUrl : '#';
      el.backSubpageUrl.onclick = (e) => {
        e.stopPropagation();
        if (!hasUrl) e.preventDefault();
      };
    }

    el.btnPrev.disabled = deck.length <= 1;
    el.btnNext.disabled = deck.length <= 1;
  }

  function flipCard() {
    if (deck.length === 0) return;
    isFlipped = !isFlipped;
    el.flashcard.classList.toggle('is-flipped', isFlipped);
  }

  function goCard(delta) {
    if (deck.length <= 1) return;
    currentIndex = (currentIndex + delta + deck.length) % deck.length;
    renderFlashcard();
  }

  function markCurrentTree(newStatus) {
    if (deck.length === 0) return;
    const tree = deck[currentIndex];
    state.statuses[tree.id] = newStatus;
    saveState();

    // 若目前在篩選分頁且狀態改變，自動移至下一張並更新清單
    if (currentFilter !== 'all' && newStatus !== currentFilter) {
      applyFilter();
    } else {
      if (deck.length > 1) {
        currentIndex = (currentIndex + 1) % deck.length;
      }
      renderFlashcard();
    }
  }

  // ===== 測驗模式 =====
  function updateScoreBoardUI() {
    const answered = Number(state.quiz.answered) || 0;
    const correct = Number(state.quiz.correct) || 0;
    const streak = Number(state.quiz.streak) || 0;
    const bestStreak = Number(state.quiz.bestStreak) || 0;
    const acc = answered > 0 ? Math.round((correct / answered) * 100) : 0;
    el.quizScore.textContent = `${correct} / ${answered}`;
    el.quizAccuracy.textContent = `${acc}%`;
    el.quizStreak.textContent = String(streak);
    el.quizBestStreak.textContent = String(bestStreak);
  }

  function resetCurrentQuizRound() {
    state.quiz.answered = 0;
    state.quiz.correct = 0;
    state.quiz.streak = 0;
    saveState();
    updateScoreBoardUI();
    resetQuizQueue();
  }

  function getUniqueTrees() {
    const seen = new Set();
    return trees.filter((t) => {
      if (!t || !t.id || seen.has(t.id)) return false;
      seen.add(t.id);
      return true;
    });
  }

  function getQuizPool() {
    const unique = getUniqueTrees();
    if (quizCategory === 'family' && quizSubFilter) {
      return unique.filter((t) => {
        const fam = t.family && t.family.trim() ? t.family.trim() : '不詳';
        return fam === quizSubFilter;
      });
    }
    if (quizCategory === 'flowering' && quizSubFilter) {
      if (quizSubFilter === 'missing') {
        return unique.filter((t) => parseFloweringMonths(t.floweringPeriod).length === 0);
      }
      const targetMonth = Number(quizSubFilter);
      return unique.filter((t) => parseFloweringMonths(t.floweringPeriod).includes(targetMonth));
    }
    return unique;
  }

  function populateQuizSubfilter() {
    if (!el.quizSubfilter) return;
    const unique = getUniqueTrees();
    el.quizSubfilter.innerHTML = '';

    if (quizCategory === 'all') {
      quizSubFilter = '';
      el.quizSubfilter.classList.add('hidden');
      return;
    }

    if (quizCategory === 'family') {
      const counts = new Map();
      unique.forEach((t) => {
        const fam = t.family && t.family.trim() ? t.family.trim() : '不詳';
        counts.set(fam, (counts.get(fam) || 0) + 1);
      });
      const families = [...counts.keys()].sort((a, b) => {
        if (a === '不詳') return 1;
        if (b === '不詳') return -1;
        return a.localeCompare(b, 'zh-Hant');
      });
      families.forEach((fam) => {
        const opt = document.createElement('option');
        opt.value = fam;
        opt.textContent = `${fam}（${counts.get(fam)} 種）`;
        el.quizSubfilter.appendChild(opt);
      });
      if (!families.includes(quizSubFilter)) {
        quizSubFilter = families[0] || '';
      }
      el.quizSubfilter.value = quizSubFilter;
      el.quizSubfilter.classList.remove('hidden');
      return;
    }

    if (quizCategory === 'flowering') {
      const monthCounts = {};
      for (let m = 1; m <= 12; m++) monthCounts[m] = 0;
      let missingCount = 0;
      unique.forEach((t) => {
        const ms = parseFloweringMonths(t.floweringPeriod);
        if (ms.length === 0) missingCount++;
        else ms.forEach((m) => { monthCounts[m]++; });
      });

      const validValues = [];
      for (let m = 1; m <= 12; m++) {
        const opt = document.createElement('option');
        opt.value = String(m);
        opt.textContent = `${m}月開花（${monthCounts[m]} 種）`;
        el.quizSubfilter.appendChild(opt);
        if (monthCounts[m] > 0) validValues.push(String(m));
      }
      if (missingCount > 0) {
        const opt = document.createElement('option');
        opt.value = 'missing';
        opt.textContent = `花期不詳（${missingCount} 種）`;
        el.quizSubfilter.appendChild(opt);
        validValues.push('missing');
      }

      if (!validValues.includes(quizSubFilter)) {
        quizSubFilter = validValues[0] || '1';
      }
      el.quizSubfilter.value = quizSubFilter;
      el.quizSubfilter.classList.remove('hidden');
    }
  }

  function resetQuizQueue() {
    const pool = getQuizPool();
    if (el.quizPoolCount) {
      el.quizPoolCount.textContent = `題庫：${pool.length} 種`;
    }
    if (pool.length === 0) {
      quizQueue = [];
      return;
    }
    quizQueue = shuffleArray(pool);
    // 若新的一輪第一題剛好與上一輪最後一題相同，將其調換至隊尾避免連續重複
    if (quizQueue.length > 1 && lastQuizTreeId && quizQueue[0].id === lastQuizTreeId) {
      const first = quizQueue.shift();
      quizQueue.push(first);
    }
  }

  function buildQuizOptions(target) {
    const pool = shuffleArray(getUniqueTrees());
    const seenIds = new Set([target.id]);
    const seenLabels = new Set([
      quizType === 'guess-feature'
        ? (target.leaf || '').trim()
        : (target.zhName || '').trim()
    ]);

    const distractors = [];
    for (const candidate of pool) {
      if (distractors.length >= 3) break;
      if (seenIds.has(candidate.id)) continue;
      const label =
        quizType === 'guess-feature'
          ? (candidate.leaf || '').trim()
          : (candidate.zhName || '').trim();
      if (label && seenLabels.has(label)) continue;
      seenIds.add(candidate.id);
      if (label) seenLabels.add(label);
      distractors.push(candidate);
    }

    // 若去重文字後不足 3 個（極端情況），以不同 ID 補足 3 個
    if (distractors.length < 3) {
      for (const candidate of pool) {
        if (distractors.length >= 3) break;
        if (seenIds.has(candidate.id)) continue;
        seenIds.add(candidate.id);
        distractors.push(candidate);
      }
    }

    return shuffleArray([target, ...distractors]);
  }

  function generateQuestion() {
    const uniqueTrees = getUniqueTrees();
    if (uniqueTrees.length < 4) return;
    questionAnswered = false;
    el.quizFeedback.classList.add('hidden');
    el.quizFeedback.classList.remove('is-correct');

    const pool = getQuizPool();
    if (el.quizPoolCount) {
      el.quizPoolCount.textContent = `題庫：${pool.length} 種`;
    }
    if (pool.length === 0) {
      currentQuestion = null;
      el.quizOptions.innerHTML = '';
      el.quizPromptBox.innerHTML = '<p class="contents-sub">目前所選分類沒有符合的樹種，請切換其他科別、月份或「所有樹木」。</p>';
      return;
    }

    if (quizQueue.length === 0) {
      resetQuizQueue();
    }
    const target = quizQueue.shift();
    lastQuizTreeId = target.id;
    const options = buildQuizOptions(target);

    currentQuestion = { target, options };
    el.quizOptions.innerHTML = '';

    if (quizType === 'guess-name') {
      const imgs = getTreeImages(target);
      let quizPhotoIdx = 0;

      el.quizBadge.textContent = '看特徵猜樹名';
      el.quizPromptBox.innerHTML = `
        <div class="quiz-clue-grid">
          <div class="quiz-photo-box">
            <img id="quiz-clue-img" class="quiz-photo" src="" alt="測驗提示照片" />
            <button id="btn-quiz-zoom" class="btn-photo-zoom" type="button" aria-label="放大檢視測驗照片">🔍 放大檢視</button>
            <span id="quiz-photo-counter" class="photo-counter">1 / ${imgs.length}</span>
            ${imgs.length > 1 ? '<button id="btn-quiz-prev" class="photo-arrow prev" type="button" aria-label="上一張提示照片">‹</button><button id="btn-quiz-next" class="photo-arrow next" type="button" aria-label="下一張提示照片">›</button>' : ''}
            <span class="quiz-photo-hint">點擊照片或「放大檢視」細看特徵</span>
          </div>
          <div class="quiz-clue-text">
            <p><strong>科別：</strong>${target.family}</p>
            <p><strong>🍃 葉：</strong>${target.leaf}</p>
            <p><strong>🪵 莖：</strong>${target.stem}</p>
            <p><strong>🌸 花：</strong>${target.flower}</p>
            <p><strong>🍒 果：</strong>${target.fruit}</p>
          </div>
        </div>
      `;

      const clueImg = document.getElementById('quiz-clue-img');
      const counterEl = document.getElementById('quiz-photo-counter');
      const btnQuizZoom = document.getElementById('btn-quiz-zoom');
      const btnQuizPrev = document.getElementById('btn-quiz-prev');
      const btnQuizNext = document.getElementById('btn-quiz-next');

      const updateQuizPhoto = () => {
        const src = imgs[quizPhotoIdx] || PLACEHOLDER_SVG;
        attachSafeImage(clueImg, src, '測驗提示照片', null);
        if (counterEl) counterEl.textContent = `${quizPhotoIdx + 1} / ${imgs.length}`;
      };

      const openQuizZoom = () => {
        const titleHtml = questionAnswered
          ? `${target.zhName}（${formatScientificNameHtml(target.scientificName)}）`
          : '測驗提示照片（作答後揭曉）';
        openZoomGallery({
          images: imgs,
          index: quizPhotoIdx,
          titleHtml,
          alt: '測驗提示照片',
          onIndexChange: (newIdx) => {
            quizPhotoIdx = newIdx;
            updateQuizPhoto();
          }
        });
      };

      updateQuizPhoto();
      clueImg.addEventListener('click', openQuizZoom);
      btnQuizZoom.addEventListener('click', openQuizZoom);
      if (btnQuizPrev) {
        btnQuizPrev.addEventListener('click', (e) => {
          e.stopPropagation();
          quizPhotoIdx = (quizPhotoIdx - 1 + imgs.length) % imgs.length;
          updateQuizPhoto();
        });
      }
      if (btnQuizNext) {
        btnQuizNext.addEventListener('click', (e) => {
          e.stopPropagation();
          quizPhotoIdx = (quizPhotoIdx + 1) % imgs.length;
          updateQuizPhoto();
        });
      }

      options.forEach((opt) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'quiz-option';
        btn.dataset.id = opt.id;
        btn.innerHTML = `
          <span class="opt-title">${opt.zhName}</span>
          <span class="opt-sub">${opt.enName} · ${formatScientificNameHtml(opt.scientificName)}</span>
        `;
        btn.addEventListener('click', () => handleAnswer(opt.id, btn));
        el.quizOptions.appendChild(btn);
      });
    } else {
      el.quizBadge.textContent = '看樹名選特徵';
      el.quizPromptBox.innerHTML = `
        <h2 class="quiz-tree-title">${target.zhName}</h2>
        <p class="quiz-tree-sub">${target.enName} · ${formatScientificNameHtml(target.scientificName)}（${target.family}）</p>
      `;

      options.forEach((opt) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'quiz-option';
        btn.dataset.id = opt.id;
        btn.innerHTML = `
          <span class="opt-title">葉片與莖幹特徵</span>
          <span class="opt-sub">葉：${opt.leaf}</span>
        `;
        btn.addEventListener('click', () => handleAnswer(opt.id, btn));
        el.quizOptions.appendChild(btn);
      });
    }
  }

  function handleAnswer(selectedId, clickedBtn) {
    if (questionAnswered || !currentQuestion) return;
    questionAnswered = true;

    const { target } = currentQuestion;
    const isCorrect = selectedId === target.id;

    state.quiz.answered += 1;
    if (isCorrect) {
      state.quiz.correct += 1;
      state.quiz.streak += 1;
      if (state.quiz.streak > state.quiz.bestStreak) {
        state.quiz.bestStreak = state.quiz.streak;
      }
    } else {
      state.quiz.streak = 0;
    }
    saveState();
    updateScoreBoardUI();

    const optionBtns = el.quizOptions.querySelectorAll('.quiz-option');
    optionBtns.forEach((btn) => {
      btn.disabled = true;
      if (btn.dataset.id === target.id) {
        btn.classList.add('correct');
      } else if (btn === clickedBtn && !isCorrect) {
        btn.classList.add('wrong');
      }
    });

    el.quizFeedback.classList.remove('hidden');
    el.quizFeedback.classList.toggle('is-correct', isCorrect);
    el.feedbackResult.textContent = isCorrect ? '🎉 答對了！' : '🌿 再接再厲！';
    el.feedbackTreeTitle.innerHTML = `正確答案：${target.zhName}（${formatScientificNameHtml(target.scientificName)}）`;
    el.feedbackTip.textContent = `💡 香港辨識小貼士：${target.hkTip}`;
  }

  // ===== 樹木卡目錄頁（依學名 A–Z / 科名 / 原生物種與外來物種 / 花期 1–12 月）=====
  function parseFloweringMonths(rawText) {
    if (!rawText || typeof rawText !== 'string') return [];
    let text = rawText
      .replace(/（果期[:：][^）]*）/g, '')
      .replace(/\(果期[:：][^)]*\)/g, '')
      .trim();
    if (!text || text.includes('不詳') || text.includes('未記載花期') || text.includes('不詳')) {
      return [];
    }
    const cnMap = [
      ['十二', '12'], ['十一', '11'], ['十', '10'],
      ['九', '9'], ['八', '8'], ['七', '7'], ['六', '6'],
      ['五', '5'], ['四', '4'], ['三', '3'], ['二', '2'], ['一', '1']
    ];
    cnMap.forEach(([cn, num]) => {
      text = text.split(cn).join(num);
    });

    const months = new Set();
    const rangeRe = /(\d{1,2})\s*月?\s*(?:至|到|-|–|—|~)\s*(?:翌年|次年)?\s*(\d{1,2})\s*月/g;
    let m;
    let remaining = text;
    while ((m = rangeRe.exec(text)) !== null) {
      const start = Number(m[1]);
      const end = Number(m[2]);
      if (start >= 1 && start <= 12 && end >= 1 && end <= 12) {
        let cur = start;
        for (let step = 0; step < 12; step++) {
          months.add(cur);
          if (cur === end) break;
          cur = (cur % 12) + 1;
        }
      }
      remaining = remaining.replace(m[0], ' ');
    }

    const singleRe = /(\d{1,2})\s*月/g;
    while ((m = singleRe.exec(remaining)) !== null) {
      const mon = Number(m[1]);
      if (mon >= 1 && mon <= 12) months.add(mon);
    }

    return [...months].sort((a, b) => a - b);
  }

  function sortByScientificName(list) {
    return [...list].sort((a, b) => {
      const sa = (a.scientificName || '').trim().toLowerCase();
      const sb = (b.scientificName || '').trim().toLowerCase();
      if (!sa && !sb) return 0;
      if (!sa) return 1;
      if (!sb) return -1;
      return sa.localeCompare(sb, 'en');
    });
  }

  function createContentsItem(tree, showFloweringText = false) {
    const statusText = {
      unseen: '未學習',
      review: '需複習',
      mastered: '已掌握'
    };
    const status = getStatus(tree.id);
    const familyLabel = tree.family && tree.family.trim() ? tree.family.trim() : '不詳';
    const nativeLabel = tree.nativeStatus && tree.nativeStatus.trim() ? tree.nativeStatus.trim() : '不詳';

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'contents-item';
    btn.setAttribute('role', 'listitem');

    const main = document.createElement('span');
    main.className = 'contents-item-main';

    const sci = document.createElement('span');
    sci.className = 'contents-sci';
    sci.innerHTML = formatScientificNameHtml(tree.scientificName);

    const zh = document.createElement('span');
    zh.className = 'contents-zh';
    zh.textContent = tree.zhName;

    main.appendChild(sci);
    main.appendChild(zh);

    if (showFloweringText) {
      const fp = document.createElement('span');
      fp.className = 'contents-flowering-text';
      fp.textContent = `📅 ${tree.floweringPeriod || '不詳'}`;
      main.appendChild(fp);
    } else {
      const tags = document.createElement('span');
      tags.className = 'contents-tags';

      const famTag = document.createElement('span');
      famTag.className = 'meta-tag';
      famTag.textContent = familyLabel;

      const nativeTag = document.createElement('span');
      const nativeClass = nativeLabel.includes('原生')
        ? 'native'
        : nativeLabel.includes('外來')
          ? 'exotic'
          : '';
      nativeTag.className = `meta-tag${nativeClass ? ' ' + nativeClass : ''}`;
      nativeTag.textContent = nativeLabel;

      tags.appendChild(famTag);
      tags.appendChild(nativeTag);
      main.appendChild(tags);
    }

    const badge = document.createElement('span');
    badge.className = `status-badge ${status}`;
    badge.textContent = statusText[status];

    btn.appendChild(main);
    btn.appendChild(badge);
    btn.addEventListener('click', () => jumpToTree(tree.id));
    return btn;
  }

  function filterContentsTrees(list) {
    const q = contentsSearchQuery.trim().toLowerCase();
    if (!q) return list;
    return list.filter((tree) => {
      const fields = [tree.zhName, tree.enName, tree.scientificName, tree.family];
      return fields.some((f) => (f || '').toLowerCase().includes(q));
    });
  }

  function clearContentsSearch() {
    contentsSearchQuery = '';
    const inputEl = document.getElementById('contents-search');
    if (inputEl) {
      inputEl.value = '';
      inputEl.focus();
    }
    renderContentsPage();
  }

  function renderContentsPage() {
    if (!el.contentsList) return;
    const inputEl = document.getElementById('contents-search');
    if (inputEl && inputEl.value !== contentsSearchQuery) {
      contentsSearchQuery = inputEl.value;
    }

    const trimmedQ = contentsSearchQuery.trim();
    const clearBtnEl = document.getElementById('btn-clear-search');
    if (clearBtnEl) {
      clearBtnEl.classList.toggle('hidden', !trimmedQ);
    }

    const filteredTrees = filterContentsTrees(trees);
    const sortedAll = sortByScientificName(filteredTrees);

    if (el.contentsCount) {
      el.contentsCount.textContent = trimmedQ
        ? `符合 ${sortedAll.length} / ${trees.length} 種`
        : `共 ${sortedAll.length} 種`;
    }

    if (el.contentsSearchStatus) {
      if (trimmedQ) {
        el.contentsSearchStatus.textContent = `🔍 搜尋「${trimmedQ}」：共找到 ${sortedAll.length} 種樹木`;
        el.contentsSearchStatus.classList.remove('hidden');
      } else {
        el.contentsSearchStatus.textContent = '';
        el.contentsSearchStatus.classList.add('hidden');
      }
    }

    const subMap = {
      az: '依學名字母順序（A → Z）排列，點選樹種可直接跳轉至對應樹木卡',
      family: '依「科名」分組（組內依學名 A → Z），點選樹種可直接跳轉',
      status: '依「原生物種/ 外來物種」分組（組內依學名 A → Z），點選樹種可直接跳轉',
      flowering: '依花期月份（1月–12月）檢視，跨月開花樹種會出現在各對應月份中'
    };
    if (el.contentsSub) {
      el.contentsSub.textContent = subMap[contentsMode] || subMap.az;
    }

    el.contentsList.innerHTML = '';

    if (sortedAll.length === 0) {
      const emptyBox = document.createElement('div');
      emptyBox.className = 'contents-empty';
      const msg = document.createElement('p');
      msg.textContent = trimmedQ
        ? `找不到符合「${trimmedQ}」的樹種（可試著搜尋中文名、英文名、學名或科名）。`
        : '目前沒有可顯示的樹種。';
      emptyBox.appendChild(msg);

      if (trimmedQ) {
        const clearBtn = document.createElement('button');
        clearBtn.type = 'button';
        clearBtn.className = 'btn-primary';
        clearBtn.textContent = '清除搜尋';
        clearBtn.addEventListener('click', clearContentsSearch);
        emptyBox.appendChild(clearBtn);
      }
      el.contentsList.appendChild(emptyBox);
      return;
    }

    if (contentsMode === 'az') {
      const grid = document.createElement('div');
      grid.className = 'contents-grid';
      sortedAll.forEach((tree) => grid.appendChild(createContentsItem(tree)));
      el.contentsList.appendChild(grid);
      return;
    }

    if (contentsMode === 'flowering') {
      const byMonth = {};
      for (let m = 1; m <= 12; m++) byMonth[m] = [];
      const missingList = [];

      sortedAll.forEach((tree) => {
        const months = parseFloweringMonths(tree.floweringPeriod);
        if (months.length === 0) {
          missingList.push(tree);
        } else {
          months.forEach((m) => byMonth[m].push(tree));
        }
      });

      // 搜尋時若目前停留的月份無符合結果，自動切到第一個有符合結果的月份
      if (trimmedQ) {
        const curList = selectedFloweringMonth === 'missing' ? missingList : (byMonth[selectedFloweringMonth] || []);
        if (curList.length === 0) {
          let firstHit = null;
          for (let m = 1; m <= 12; m++) {
            if (byMonth[m].length > 0) {
              firstHit = m;
              break;
            }
          }
          if (firstHit !== null) {
            selectedFloweringMonth = firstHit;
          } else if (missingList.length > 0) {
            selectedFloweringMonth = 'missing';
          }
        }
      }

      const bar = document.createElement('div');
      bar.className = 'month-pills';
      bar.setAttribute('role', 'tablist');
      bar.setAttribute('aria-label', '花期月份切換');

      for (let m = 1; m <= 12; m++) {
        const pill = document.createElement('button');
        pill.type = 'button';
        pill.className = `month-pill${selectedFloweringMonth === m ? ' active' : ''}`;
        pill.innerHTML = `${m}月 <span>(${byMonth[m].length})</span>`;
        pill.addEventListener('click', () => {
          selectedFloweringMonth = m;
          renderContentsPage();
        });
        bar.appendChild(pill);
      }

      const missPill = document.createElement('button');
      missPill.type = 'button';
      missPill.className = `month-pill${selectedFloweringMonth === 'missing' ? ' active' : ''}`;
      missPill.innerHTML = `不詳 <span>(${missingList.length})</span>`;
      missPill.addEventListener('click', () => {
        selectedFloweringMonth = 'missing';
        renderContentsPage();
      });
      bar.appendChild(missPill);

      el.contentsList.appendChild(bar);

      const activeItems = selectedFloweringMonth === 'missing' ? missingList : (byMonth[selectedFloweringMonth] || []);
      const titleLabel = selectedFloweringMonth === 'missing' ? '不詳' : `${selectedFloweringMonth}月開花樹種`;

      const section = document.createElement('section');
      section.className = 'contents-group';
      const header = document.createElement('div');
      header.className = 'contents-group-header';
      header.innerHTML = `
        <span class="contents-group-title">${titleLabel}</span>
        <span class="contents-group-count">${activeItems.length} 種</span>
      `;
      section.appendChild(header);

      if (activeItems.length === 0) {
        const empty = document.createElement('p');
        empty.className = 'contents-sub';
        empty.textContent = '此月份目前沒有對應樹種。';
        section.appendChild(empty);
      } else {
        const grid = document.createElement('div');
        grid.className = 'contents-grid';
        activeItems.forEach((tree) => grid.appendChild(createContentsItem(tree, true)));
        section.appendChild(grid);
      }

      el.contentsList.appendChild(section);
      return;
    }

    const groupField = contentsMode === 'family' ? 'family' : 'nativeStatus';
    const groups = new Map();
    sortedAll.forEach((tree) => {
      const key = tree[groupField] && tree[groupField].trim() ? tree[groupField].trim() : '不詳';
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(tree);
    });

    const groupKeys = [...groups.keys()].sort((a, b) => {
      if (a === '不詳') return 1;
      if (b === '不詳') return -1;
      if (contentsMode === 'status') {
        const order = { '原生': 0, '外來': 1 };
        const oa = order[a] ?? 2;
        const ob = order[b] ?? 2;
        if (oa !== ob) return oa - ob;
      }
      return a.localeCompare(b, 'zh-Hant');
    });

    groupKeys.forEach((groupName) => {
      const items = groups.get(groupName);
      const section = document.createElement('section');
      section.className = 'contents-group';

      const header = document.createElement('div');
      header.className = 'contents-group-header';
      header.innerHTML = `
        <span class="contents-group-title">${groupName}</span>
        <span class="contents-group-count">${items.length} 種</span>
      `;

      const grid = document.createElement('div');
      grid.className = 'contents-grid';
      items.forEach((tree) => grid.appendChild(createContentsItem(tree)));

      section.appendChild(header);
      section.appendChild(grid);
      el.contentsList.appendChild(section);
    });
  }

  function jumpToTree(treeId) {
    let idx = deck.findIndex((t) => t.id === treeId);
    if (idx < 0) {
      // 若目前篩選條件未包含此樹種，切回「全部」並維持原始順序（不洗牌）
      currentFilter = 'all';
      el.filterPills.forEach((p) => p.classList.toggle('active', p.dataset.filter === 'all'));
      deck = [...trees];
      idx = deck.findIndex((t) => t.id === treeId);
    }
    if (idx >= 0) {
      currentIndex = idx;
    }
    switchMode('flashcard');
    renderFlashcard();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function switchMode(mode) {
    currentMode = mode;
    el.tabFlashcard.classList.toggle('active', mode === 'flashcard');
    el.tabContents.classList.toggle('active', mode === 'contents');
    el.tabQuiz.classList.toggle('active', mode === 'quiz');
    el.viewFlashcard.classList.toggle('active', mode === 'flashcard');
    el.viewContents.classList.toggle('active', mode === 'contents');
    el.viewQuiz.classList.toggle('active', mode === 'quiz');

    if (mode === 'contents') {
      renderContentsPage();
    } else if (mode === 'quiz' && !currentQuestion) {
      updateScoreBoardUI();
      generateQuestion();
    }
  }

  // ===== 事件綁定 =====
  el.tabFlashcard.addEventListener('click', () => switchMode('flashcard'));
  el.tabContents.addEventListener('click', () => switchMode('contents'));
  el.tabQuiz.addEventListener('click', () => switchMode('quiz'));

  // 搜尋列採用事件委派並支援中文輸入法（compositionend）與 search 清除事件，避免 DOM 移動後失效
  const handleContentsSearchEvent = (e) => {
    if (!e.target || e.target.id !== 'contents-search') return;
    contentsSearchQuery = e.target.value;
    renderContentsPage();
  };
  document.addEventListener('input', handleContentsSearchEvent);
  document.addEventListener('compositionend', handleContentsSearchEvent);
  document.addEventListener('search', handleContentsSearchEvent);
  document.addEventListener('click', (e) => {
    if (e.target && e.target.closest && e.target.closest('#btn-clear-search')) {
      clearContentsSearch();
    } else if (e.target && e.target.closest && e.target.closest('#btn-back-to-top')) {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  });

  el.contentsModePills.forEach((pill) => {
    pill.addEventListener('click', () => {
      el.contentsModePills.forEach((p) => p.classList.remove('active'));
      pill.classList.add('active');
      contentsMode = pill.dataset.cmode;
      renderContentsPage();
    });
  });

  el.filterPills.forEach((pill) => {
    pill.addEventListener('click', () => {
      el.filterPills.forEach((p) => p.classList.remove('active'));
      pill.classList.add('active');
      currentFilter = pill.dataset.filter;
      applyFilter();
    });
  });

  el.toggleBlind.addEventListener('change', (e) => {
    isBlindMode = e.target.checked;
    renderFlashcard();
  });

  el.btnShuffle.addEventListener('click', () => {
    if (deck.length <= 1) return;
    deck = shuffleArray(deck);
    currentIndex = 0;
    renderFlashcard();
  });

  el.btnShowAll.addEventListener('click', () => {
    currentFilter = 'all';
    el.filterPills.forEach((p) => p.classList.toggle('active', p.dataset.filter === 'all'));
    applyFilter();
  });

  // 照片輪播事件：阻斷冒泡，避免滑動、雙擊或點擊放大時誤翻轉抽認卡
  el.cardPhotoCarousel.addEventListener('click', (e) => e.stopPropagation());
  el.cardPhotoCarousel.addEventListener('dblclick', (e) => e.stopPropagation());
  el.btnPhotoZoom.addEventListener('click', (e) => {
    e.stopPropagation();
    openZoomModal();
  });
  el.btnPhotoPrev.addEventListener('click', (e) => {
    e.stopPropagation();
    scrollToPhoto(currentPhotoIndex - 1);
  });
  el.btnPhotoNext.addEventListener('click', (e) => {
    e.stopPropagation();
    scrollToPhoto(currentPhotoIndex + 1);
  });
  el.cardPhotoStrip.addEventListener(
    'scroll',
    () => {
      const w = el.cardPhotoStrip.clientWidth;
      if (w > 0) {
        const idx = Math.round(el.cardPhotoStrip.scrollLeft / w);
        if (idx !== currentPhotoIndex) {
          resetZoom();
          updatePhotoIndicators(idx);
        }
      }
    },
    { passive: true }
  );

  // 放大燈箱控制（+、-、重設、關閉、左右切換、滾輪、雙擊、縮放拖曳與未縮放水平滑動切圖）
  el.btnZoomIn.addEventListener('click', () => setZoomScale(zoomScale + 0.35));
  el.btnZoomOut.addEventListener('click', () => setZoomScale(zoomScale - 0.35));
  el.btnZoomReset.addEventListener('click', resetZoom);
  el.btnZoomClose.addEventListener('click', closeZoomModal);
  if (el.btnZoomPrev) {
    el.btnZoomPrev.addEventListener('click', (e) => {
      e.stopPropagation();
      stepZoomPhoto(-1);
    });
  }
  if (el.btnZoomNext) {
    el.btnZoomNext.addEventListener('click', (e) => {
      e.stopPropagation();
      stepZoomPhoto(1);
    });
  }
  el.photoZoomModal.addEventListener('click', (e) => {
    if (zoomSuppressBackdropClose) {
      zoomSuppressBackdropClose = false;
      return;
    }
    if (e.target === el.photoZoomModal || e.target === el.zoomViewport) {
      closeZoomModal();
    }
  });
  el.zoomViewport.addEventListener(
    'wheel',
    (e) => {
      e.preventDefault();
      const delta = e.deltaY < 0 ? 0.25 : -0.25;
      setZoomScale(zoomScale + delta);
    },
    { passive: false }
  );
  el.zoomImg.addEventListener('dblclick', (e) => {
    e.preventDefault();
    if (zoomScale > 1) {
      resetZoom();
    } else {
      setZoomScale(2);
    }
  });
  el.zoomViewport.addEventListener('pointerdown', (e) => {
    if (e.target.closest('.zoom-nav-btn')) return;
    if (zoomScale > 1) {
      isZoomDragging = true;
      zoomDragStartX = e.clientX - zoomPanX;
      zoomDragStartY = e.clientY - zoomPanY;
      el.zoomViewport.classList.add('is-dragging');
      el.zoomViewport.setPointerCapture(e.pointerId);
    } else {
      zoomSwipeStartX = e.clientX;
      zoomSwipeStartY = e.clientY;
    }
  });
  el.zoomViewport.addEventListener('pointermove', (e) => {
    if (!isZoomDragging) return;
    zoomPanX = e.clientX - zoomDragStartX;
    zoomPanY = e.clientY - zoomDragStartY;
    applyZoomTransform();
  });
  const handleZoomPointerEnd = (e) => {
    if (isZoomDragging) {
      isZoomDragging = false;
      el.zoomViewport.classList.remove('is-dragging');
      return;
    }
    if (zoomSwipeStartX !== null && zoomSwipeStartY !== null) {
      const dx = e.clientX - zoomSwipeStartX;
      const dy = e.clientY - zoomSwipeStartY;
      zoomSwipeStartX = null;
      zoomSwipeStartY = null;
      if (Math.abs(dx) >= 45 && Math.abs(dx) > Math.abs(dy)) {
        zoomSuppressBackdropClose = true;
        stepZoomPhoto(dx < 0 ? 1 : -1);
      }
    }
  };
  el.zoomViewport.addEventListener('pointerup', handleZoomPointerEnd);
  el.zoomViewport.addEventListener('pointercancel', () => {
    isZoomDragging = false;
    zoomSwipeStartX = null;
    zoomSwipeStartY = null;
    el.zoomViewport.classList.remove('is-dragging');
  });

  el.flashcard.addEventListener('click', (e) => {
    if (e.target.closest('#card-photo-carousel')) return;
    flipCard();
  });
  el.btnPrev.addEventListener('click', () => goCard(-1));
  el.btnNext.addEventListener('click', () => goCard(1));
  el.btnMarkReview.addEventListener('click', () => markCurrentTree('review'));
  el.btnMarkMastered.addEventListener('click', () => markCurrentTree('mastered'));

  el.quizTypePills.forEach((pill) => {
    pill.addEventListener('click', () => {
      el.quizTypePills.forEach((p) => p.classList.remove('active'));
      pill.classList.add('active');
      quizType = pill.dataset.qtype;
      resetQuizQueue();
      generateQuestion();
    });
  });

  el.quizCategoryPills.forEach((pill) => {
    pill.addEventListener('click', () => {
      el.quizCategoryPills.forEach((p) => p.classList.remove('active'));
      pill.classList.add('active');
      quizCategory = pill.dataset.qcat;
      populateQuizSubfilter();
      resetCurrentQuizRound();
      generateQuestion();
    });
  });

  if (el.quizSubfilter) {
    el.quizSubfilter.addEventListener('change', (e) => {
      quizSubFilter = e.target.value;
      resetCurrentQuizRound();
      generateQuestion();
    });
  }

  el.btnNextQuestion.addEventListener('click', generateQuestion);

  el.btnResetProgress.addEventListener('click', () => {
    if (!window.confirm('確定要重設所有「已掌握」、「需複習」標記與測驗紀錄嗎？')) return;
    state = defaultState();
    saveState();
    updateScoreBoardUI();
    applyFilter();
    resetQuizQueue();
    if (currentMode === 'contents') {
      renderContentsPage();
    } else if (currentMode === 'quiz') {
      generateQuestion();
    }
  });

  // 鍵盤快捷鍵（放大視窗 / 抽認卡模式）
  document.addEventListener('keydown', (e) => {
    if (!el.photoZoomModal.classList.contains('hidden')) {
      if (e.code === 'Escape') {
        e.preventDefault();
        closeZoomModal();
      } else if (e.code === 'ArrowLeft') {
        e.preventDefault();
        stepZoomPhoto(-1);
      } else if (e.code === 'ArrowRight') {
        e.preventDefault();
        stepZoomPhoto(1);
      }
      return;
    }

    if (currentMode !== 'flashcard' || deck.length === 0) return;
    if (e.target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target.tagName)) return;

    if (e.code === 'Space') {
      e.preventDefault();
      flipCard();
    } else if (e.code === 'ArrowLeft') {
      e.preventDefault();
      goCard(-1);
    } else if (e.code === 'ArrowRight') {
      e.preventDefault();
      goCard(1);
    }
  });

  // 初始化
  updateScoreBoardUI();
  applyFilter();
})();

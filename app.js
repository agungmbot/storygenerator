(function () {
  'use strict';

  const MONTHS_EN = [
    'January', 'February', 'March', 'April', 'May', 'June',
    'July', 'August', 'September', 'October', 'November', 'December'
  ];

  const MONTHS_ID = [
    'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
    'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'
  ];

  const WEEKDAYS_EN = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];
  const WEEKDAYS_ID = ['M', 'S', 'S', 'R', 'K', 'J', 'S'];

  const SIZES = {
    story: { width: 1080, height: 1920, label: 'IG Story', ratioText: '9:16' },
    feed: { width: 1080, height: 1350, label: 'IG Feed', ratioText: '4:5' }
  };

  const FONT_FAMILY = '"Plus Jakarta Sans", -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';

  const now = new Date();

  const state = {
    year: now.getFullYear(),
    month: now.getMonth(), // 0..11
    lang: 'en',            // 'en' | 'id'
    mode: 'available',     // 'available' (selected = available) | 'unavailable' (selected = unavailable)
    selectionsByMonth: {}, // { 'YYYY-MM': Set<number> }
    size: 'story',         // 'story' | 'feed'
    format: 'jpg',         // 'jpg' | 'png'
    selectedBgId: 'bg1',
    navyOverlay: true,
    navyOpacity: 38,
    cardTransparency: 12,
    showWeekdays: true
  };

  const backgrounds = [];
  const loadedImages = new Map();
  let logoImage = null;

  // Drag-selection state for quick multi-date picking
  let isDragging = false;
  let dragAction = null; // 'add' | 'remove'
  let lastTouchedDay = null;

  // DOM References
  const els = {
    brandLogoImg: document.getElementById('brandLogoImg'),
    statusBadge: document.getElementById('statusBadge'),
    prevMonthBtn: document.getElementById('prevMonthBtn'),
    nextMonthBtn: document.getElementById('nextMonthBtn'),
    monthSelect: document.getElementById('monthSelect'),
    yearSelect: document.getElementById('yearSelect'),
    langBtns: document.querySelectorAll('[data-lang]'),
    modeBtns: document.querySelectorAll('[data-mode]'),
    datePickerGrid: document.getElementById('datePickerGrid'),
    availCountPill: document.getElementById('availCountPill'),
    unavailCountPill: document.getElementById('unavailCountPill'),
    clearDatesBtn: document.getElementById('clearDatesBtn'),
    sizeCards: document.querySelectorAll('[data-size]'),
    bgGrid: document.getElementById('bgGrid'),
    customBgInput: document.getElementById('customBgInput'),
    uploadBgBtn: document.getElementById('uploadBgBtn'),
    navyOverlayToggle: document.getElementById('navyOverlayToggle'),
    overlayOpacityRow: document.getElementById('overlayOpacityRow'),
    overlayOpacitySlider: document.getElementById('overlayOpacitySlider'),
    overlayOpacityVal: document.getElementById('overlayOpacityVal'),
    cardTransparencySlider: document.getElementById('cardTransparencySlider'),
    cardTransparencyVal: document.getElementById('cardTransparencyVal'),
    showWeekdaysToggle: document.getElementById('showWeekdaysToggle'),
    previewMeta: document.getElementById('previewMeta'),
    previewCanvas: document.getElementById('previewCanvas'),
    formatBtns: document.querySelectorAll('[data-format]'),
    downloadBtn: document.getElementById('downloadBtn'),
    postDownloadHint: document.getElementById('postDownloadHint'),
    postDownloadText: document.getElementById('postDownloadText'),
    quickSwitchSizeBtn: document.getElementById('quickSwitchSizeBtn')
  };

  const ctx = els.previewCanvas.getContext('2d');

  function getMonthKey(year, month) {
    return `${year}-${String(month + 1).padStart(2, '0')}`;
  }

  function getSelectedSet() {
    const key = getMonthKey(state.year, state.month);
    if (!state.selectionsByMonth[key]) {
      state.selectionsByMonth[key] = new Set();
    }
    return state.selectionsByMonth[key];
  }

  function getDaysInMonth(year, month) {
    return new Date(year, month + 1, 0).getDate();
  }

  function isDayAvailable(day) {
    const picked = getSelectedSet().has(day);
    return state.mode === 'available' ? picked : !picked;
  }

  function loadImageSafe(primarySrc, fallbackDataUri) {
    return new Promise((resolve) => {
      const img = new Image();
      const useDataUriDirect = window.location.protocol === 'file:' && fallbackDataUri;

      img.onload = () => resolve(img);
      img.onerror = () => {
        if (!useDataUriDirect && fallbackDataUri) {
          const fallbackImg = new Image();
          fallbackImg.onload = () => resolve(fallbackImg);
          fallbackImg.onerror = () => resolve(null);
          fallbackImg.src = fallbackDataUri;
        } else {
          resolve(null);
        }
      };

      img.src = useDataUriDirect ? fallbackDataUri : primarySrc;
    });
  }

  async function initAssets() {
    const bundle = window.TETANGGA_ASSETS;
    if (!bundle) return;

    // Load brand logo
    const logoSrc = window.location.protocol === 'file:' ? bundle.logo.dataUri : bundle.logo.file;
    els.brandLogoImg.src = logoSrc;
    els.brandLogoImg.onerror = () => {
      els.brandLogoImg.src = bundle.logo.dataUri;
    };
    logoImage = await loadImageSafe(bundle.logo.file, bundle.logo.dataUri);

    // Load built-in backgrounds
    bundle.backgrounds.forEach((bg) => {
      backgrounds.push({
        id: bg.id,
        name: bg.name,
        file: bg.file,
        dataUri: bg.dataUri,
        thumbSrc: window.location.protocol === 'file:' ? bg.dataUri : bg.file
      });
    });

    renderBackgroundGrid();

    await Promise.all(
      backgrounds.map(async (bg) => {
        const img = await loadImageSafe(bg.file, bg.dataUri);
        if (img) {
          loadedImages.set(bg.id, img);
        }
      })
    );

    renderCanvas();
  }

  function populateMonthYearSelectors() {
    const monthNames = state.lang === 'en' ? MONTHS_EN : MONTHS_ID;
    els.monthSelect.innerHTML = '';
    monthNames.forEach((name, idx) => {
      const opt = document.createElement('option');
      opt.value = String(idx);
      opt.textContent = name;
      if (idx === state.month) opt.selected = true;
      els.monthSelect.appendChild(opt);
    });

    if (els.yearSelect.options.length === 0) {
      const startYear = Math.min(2025, now.getFullYear() - 1);
      const endYear = Math.max(2030, now.getFullYear() + 4);
      for (let y = startYear; y <= endYear; y++) {
        const opt = document.createElement('option');
        opt.value = String(y);
        opt.textContent = String(y);
        if (y === state.year) opt.selected = true;
        els.yearSelect.appendChild(opt);
      }
    } else {
      els.yearSelect.value = String(state.year);
    }
  }

  function renderDatePicker() {
    const daysInMonth = getDaysInMonth(state.year, state.month);
    const firstWeekday = new Date(state.year, state.month, 1).getDay(); // 0=Sun..6=Sat
    const selectedSet = getSelectedSet();

    els.datePickerGrid.innerHTML = '';

    for (let i = 0; i < firstWeekday; i++) {
      const spacer = document.createElement('div');
      spacer.className = 'day-spacer';
      spacer.setAttribute('aria-hidden', 'true');
      els.datePickerGrid.appendChild(spacer);
    }

    let availableCount = 0;
    for (let day = 1; day <= daysInMonth; day++) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'day-cell';
      btn.dataset.day = String(day);
      btn.textContent = String(day);

      const picked = selectedSet.has(day);
      const avail = isDayAvailable(day);
      if (avail) availableCount++;

      btn.classList.add(avail ? 'is-available' : 'is-unavailable');
      if (picked) btn.classList.add('is-picked');
      btn.setAttribute('aria-pressed', String(picked));
      btn.setAttribute(
        'aria-label',
        `Tanggal ${day}, ${avail ? 'tersedia' : 'tidak tersedia'}`
      );

      els.datePickerGrid.appendChild(btn);
    }

    const unavailCount = daysInMonth - availableCount;
    els.availCountPill.textContent = `${availableCount} tersedia`;
    els.unavailCountPill.textContent = `${unavailCount} penuh`;
  }

  function renderBackgroundGrid() {
    els.bgGrid.innerHTML = '';
    backgrounds.forEach((bg) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'bg-tile' + (bg.id === state.selectedBgId ? ' active' : '');
      btn.dataset.bgId = bg.id;
      btn.setAttribute('aria-pressed', String(bg.id === state.selectedBgId));

      const img = document.createElement('img');
      img.src = bg.thumbSrc;
      img.alt = bg.name;
      img.onerror = () => {
        if (bg.dataUri && img.src !== bg.dataUri) {
          img.src = bg.dataUri;
        }
      };

      const check = document.createElement('span');
      check.className = 'bg-check';
      check.innerHTML =
        '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>';

      const label = document.createElement('span');
      label.className = 'bg-tile-label';
      label.textContent = bg.name;

      btn.appendChild(img);
      btn.appendChild(check);
      btn.appendChild(label);
      els.bgGrid.appendChild(btn);
    });
  }

  function drawRoundedRectPath(context, x, y, width, height, radius) {
    const r = Math.min(radius, width / 2, height / 2);
    context.beginPath();
    context.moveTo(x + r, y);
    context.lineTo(x + width - r, y);
    context.quadraticCurveTo(x + width, y, x + width, y + r);
    context.lineTo(x + width, y + height - r);
    context.quadraticCurveTo(x + width, y + height, x + width - r, y + height);
    context.lineTo(x + r, y + height);
    context.quadraticCurveTo(x, y + height, x, y + height - r);
    context.lineTo(x, y + r);
    context.quadraticCurveTo(x, y, x + r, y);
    context.closePath();
  }

  function drawCoverImage(context, img, canvasW, canvasH) {
    const imgRatio = img.naturalWidth / img.naturalHeight;
    const canvasRatio = canvasW / canvasH;
    let sx = 0;
    let sy = 0;
    let sw = img.naturalWidth;
    let sh = img.naturalHeight;

    if (imgRatio > canvasRatio) {
      sh = img.naturalHeight;
      sw = sh * canvasRatio;
      sx = (img.naturalWidth - sw) / 2;
    } else {
      sw = img.naturalWidth;
      sh = sw / canvasRatio;
      sy = (img.naturalHeight - sh) / 2;
    }

    context.drawImage(img, sx, sy, sw, sh, 0, 0, canvasW, canvasH);
  }

  function renderCanvas() {
    const dim = SIZES[state.size];
    const W = dim.width;
    const H = dim.height;

    if (els.previewCanvas.width !== W || els.previewCanvas.height !== H) {
      els.previewCanvas.width = W;
      els.previewCanvas.height = H;
    }

    els.previewMeta.textContent = `${dim.label} (${dim.ratioText}) \u00B7 ${W} \u00D7 ${H} px`;

    // 1. Base fill & background image
    ctx.save();
    ctx.fillStyle = '#023047';
    ctx.fillRect(0, 0, W, H);

    const bgImg = loadedImages.get(state.selectedBgId);
    if (bgImg) {
      drawCoverImage(ctx, bgImg, W, H);
    }

    // 2. Optional semi-transparent dark blue layer (#023047)
    if (state.navyOverlay) {
      const alpha = Math.max(0, Math.min(1, state.navyOpacity / 100));
      ctx.fillStyle = `rgba(2, 48, 71, ${alpha})`;
      ctx.fillRect(0, 0, W, H);
    }

    // 3. Calendar geometry calculation
    const daysInMonth = getDaysInMonth(state.year, state.month);
    const firstWeekday = new Date(state.year, state.month, 1).getDay();
    const numWeeks = Math.ceil((firstWeekday + daysInMonth) / 7);

    const cardW = 876;
    const cardRadius = 84;
    const padX = 68;
    const padTop = 64;
    const padBottom = 70;

    const logoSize = 138;
    const headerRowH = logoSize;
    const weekdaySectionH = state.showWeekdays ? 54 : 0;
    const gapToFirstRow = state.showWeekdays ? 58 : 88;
    const rowHeight = numWeeks >= 6 ? 102 : 112;

    const cardH =
      padTop +
      headerRowH +
      weekdaySectionH +
      gapToFirstRow +
      (numWeeks - 1) * rowHeight +
      30 +
      padBottom;

    const legendGap = state.size === 'feed' ? 28 : 36;
    const legendH = 66;
    const totalBlockH = cardH + legendGap + legendH;

    const cardX = Math.round((W - cardW) / 2);
    const verticalBias = state.size === 'feed' ? 0.39 : 0.46;
    const cardY = Math.round((H - totalBlockH) * verticalBias);

    const cardAlpha = Math.max(0.5, Math.min(1, 1 - state.cardTransparency / 100));

    // 4. White rounded calendar card (outer-only shadow so translucent card stays clean)
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, W, H);
    const rOuter = Math.min(cardRadius, cardW / 2, cardH / 2);
    ctx.moveTo(cardX + rOuter, cardY);
    ctx.lineTo(cardX + cardW - rOuter, cardY);
    ctx.quadraticCurveTo(cardX + cardW, cardY, cardX + cardW, cardY + rOuter);
    ctx.lineTo(cardX + cardW, cardY + cardH - rOuter);
    ctx.quadraticCurveTo(cardX + cardW, cardY + cardH, cardX + cardW - rOuter, cardY + cardH);
    ctx.lineTo(cardX + rOuter, cardY + cardH);
    ctx.quadraticCurveTo(cardX, cardY + cardH, cardX, cardY + cardH - rOuter);
    ctx.lineTo(cardX, cardY + rOuter);
    ctx.quadraticCurveTo(cardX, cardY, cardX + rOuter, cardY);
    ctx.closePath();
    ctx.clip('evenodd');

    ctx.shadowColor = 'rgba(2, 24, 38, 0.24)';
    ctx.shadowBlur = 52;
    ctx.shadowOffsetX = 0;
    ctx.shadowOffsetY = 18;
    drawRoundedRectPath(ctx, cardX, cardY, cardW, cardH, cardRadius);
    ctx.fillStyle = '#FFFFFF';
    ctx.fill();
    ctx.restore();

    // Actual translucent or solid white card fill
    drawRoundedRectPath(ctx, cardX, cardY, cardW, cardH, cardRadius);
    ctx.fillStyle = `rgba(255, 255, 255, ${cardAlpha})`;
    ctx.fill();

    if (state.cardTransparency > 0) {
      drawRoundedRectPath(ctx, cardX, cardY, cardW, cardH, cardRadius);
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.55)';
      ctx.lineWidth = 2.5;
      ctx.stroke();
    }

    // 5. Header Row: Month & Year (left) + Tetangga Bandung Logo (right, tight-cropped & aligned)
    const monthNames = state.lang === 'en' ? MONTHS_EN : MONTHS_ID;
    const headerText = `${monthNames[state.month]} ${state.year}`;
    const headerCenterY = cardY + padTop + headerRowH / 2;

    ctx.font = `600 48px ${FONT_FAMILY}`;
    ctx.fillStyle = '#1D242B';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(headerText, cardX + padX, headerCenterY);

    if (logoImage) {
      const logoX = cardX + cardW - padX - logoSize;
      const logoY = cardY + padTop;
      const logoRadius = 28;
      // Tight-crop the excess outer navy margin of logo tetangga bandungfinal.jpg
      // so the yellow door & "TE TANG GA" lettering are crisp and clearly legible
      const srcW = logoImage.naturalWidth;
      const srcH = logoImage.naturalHeight;
      const cropSize = Math.round(Math.min(srcW, srcH) * 0.734);
      const cropX = Math.round(srcW * 0.133);
      const cropY = Math.round(srcH * 0.122);

      ctx.save();
      drawRoundedRectPath(ctx, logoX, logoY, logoSize, logoSize, logoRadius);
      ctx.clip();
      ctx.drawImage(
        logoImage,
        cropX,
        cropY,
        cropSize,
        cropSize,
        logoX,
        logoY,
        logoSize,
        logoSize
      );
      ctx.restore();

      // Subtle hairline border around logo mark
      drawRoundedRectPath(ctx, logoX, logoY, logoSize, logoSize, logoRadius);
      ctx.strokeStyle = 'rgba(2, 48, 71, 0.14)';
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }

    // 6. Optional Weekday Headers (Fri, Sat, Sun highlighted in red for weekend room rate)
    const gridW = cardW - padX * 2;
    const colW = gridW / 7;

    if (state.showWeekdays) {
      const weekdayLabels = state.lang === 'en' ? WEEKDAYS_EN : WEEKDAYS_ID;
      const weekdayY = cardY + padTop + headerRowH + 34;
      ctx.font = `700 25px ${FONT_FAMILY}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';

      for (let c = 0; c < 7; c++) {
        const isWeekendRate = c === 0 || c === 5 || c === 6; // Sun, Fri, Sat (M, J, S)
        ctx.fillStyle = isWeekendRate ? '#D9382E' : 'rgba(29, 36, 43, 0.48)';
        const cx = cardX + padX + c * colW + colW / 2;
        ctx.fillText(weekdayLabels[c], cx, weekdayY);
      }
    }

    // 7. Calendar Date Numerals
    // Available dates: yellow brand circle (#FEB705) + bold dark navy text (#023047)
    // Unavailable dates: dimmed gray with crisp per-date strikethrough
    const firstRowCenterY =
      cardY + padTop + headerRowH + weekdaySectionH + gapToFirstRow;

    const availCircleR = numWeeks >= 6 ? 34 : 36;

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    for (let day = 1; day <= daysInMonth; day++) {
      const slot = firstWeekday + (day - 1);
      const row = Math.floor(slot / 7);
      const col = slot % 7;

      const cx = cardX + padX + col * colW + colW / 2;
      const cy = firstRowCenterY + row * rowHeight;
      const dayStr = String(day);
      const avail = isDayAvailable(day);

      if (avail) {
        ctx.beginPath();
        ctx.arc(cx, cy, availCircleR, 0, Math.PI * 2);
        ctx.fillStyle = '#FEB705';
        ctx.fill();

        ctx.font = `700 38px ${FONT_FAMILY}`;
        ctx.fillStyle = '#023047';
        ctx.fillText(dayStr, cx, cy + 1);
      } else {
        ctx.font = `500 38px ${FONT_FAMILY}`;
        ctx.fillStyle = 'rgba(29, 36, 43, 0.30)';
        ctx.fillText(dayStr, cx, cy + 1);

        const metrics = ctx.measureText(dayStr);
        const halfLen = metrics.width / 2 + 6;
        ctx.beginPath();
        ctx.moveTo(cx - halfLen, cy + 1);
        ctx.lineTo(cx + halfLen, cy + 1);
        ctx.strokeStyle = 'rgba(29, 36, 43, 0.34)';
        ctx.lineWidth = 2.8;
        ctx.lineCap = 'round';
        ctx.stroke();
      }
    }

    // 8. Legend Pill right below the calendar card
    const legendText = '= tanggal yang masih tersedia';
    ctx.font = `600 26px ${FONT_FAMILY}`;
    const legendTextW = ctx.measureText(legendText).width;
    const dotR = 15;
    const dotGap = 14;
    const pillPadX = 34;
    const pillW = Math.round(pillPadX * 2 + dotR * 2 + dotGap + legendTextW);
    const pillX = Math.round((W - pillW) / 2);
    const pillY = cardY + cardH + legendGap;
    const pillR = legendH / 2;

    // Outer-only shadow for legend pill so translucency stays clean
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, W, H);
    ctx.moveTo(pillX + pillR, pillY);
    ctx.lineTo(pillX + pillW - pillR, pillY);
    ctx.quadraticCurveTo(pillX + pillW, pillY, pillX + pillW, pillY + pillR);
    ctx.lineTo(pillX + pillW, pillY + legendH - pillR);
    ctx.quadraticCurveTo(pillX + pillW, pillY + legendH, pillX + pillW - pillR, pillY + legendH);
    ctx.lineTo(pillX + pillR, pillY + legendH);
    ctx.quadraticCurveTo(pillX, pillY + legendH, pillX, pillY + legendH - pillR);
    ctx.lineTo(pillX, pillY + pillR);
    ctx.quadraticCurveTo(pillX, pillY, pillX + pillR, pillY);
    ctx.closePath();
    ctx.clip('evenodd');

    ctx.shadowColor = 'rgba(2, 24, 38, 0.22)';
    ctx.shadowBlur = 28;
    ctx.shadowOffsetX = 0;
    ctx.shadowOffsetY = 10;
    drawRoundedRectPath(ctx, pillX, pillY, pillW, legendH, pillR);
    ctx.fillStyle = '#FFFFFF';
    ctx.fill();
    ctx.restore();

    // Legend pill fill & optional frosted border matching the calendar card
    drawRoundedRectPath(ctx, pillX, pillY, pillW, legendH, pillR);
    ctx.fillStyle = `rgba(255, 255, 255, ${cardAlpha})`;
    ctx.fill();

    if (state.cardTransparency > 0) {
      drawRoundedRectPath(ctx, pillX, pillY, pillW, legendH, pillR);
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.55)';
      ctx.lineWidth = 2;
      ctx.stroke();
    }

    // Yellow circle dot inside legend pill
    const dotCx = pillX + pillPadX + dotR;
    const legendCy = pillY + legendH / 2;
    ctx.beginPath();
    ctx.arc(dotCx, legendCy, dotR, 0, Math.PI * 2);
    ctx.fillStyle = '#FEB705';
    ctx.fill();

    // Legend text
    ctx.font = `600 26px ${FONT_FAMILY}`;
    ctx.fillStyle = '#1D242B';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(legendText, dotCx + dotR + dotGap, legendCy + 1);

    // 9. IG Handle "@tetangga.bandung" centered at bottom of image
    const handleY = state.size === 'feed' ? H - 64 : H - 148;
    ctx.save();
    ctx.font = `600 32px ${FONT_FAMILY}`;
    ctx.fillStyle = 'rgba(255, 255, 255, 0.96)';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.shadowColor = 'rgba(2, 24, 38, 0.55)';
    ctx.shadowBlur = 16;
    ctx.shadowOffsetX = 0;
    ctx.shadowOffsetY = 2;
    ctx.fillText('@tetangga.bandung', W / 2, handleY);
    ctx.restore();

    ctx.restore();
  }

  function applyDayAction(day, action) {
    const selectedSet = getSelectedSet();
    if (action === 'add') {
      selectedSet.add(day);
    } else {
      selectedSet.delete(day);
    }
    renderDatePicker();
    renderCanvas();
  }

  function updateSizeUI() {
    els.sizeCards.forEach((card) => {
      const active = card.dataset.size === state.size;
      card.classList.toggle('active', active);
      card.setAttribute('aria-pressed', String(active));
    });
    renderCanvas();
  }

  function shiftMonth(delta) {
    let m = state.month + delta;
    let y = state.year;
    if (m < 0) {
      m = 11;
      y--;
    } else if (m > 11) {
      m = 0;
      y++;
    }
    state.month = m;
    state.year = y;

    // Ensure year exists in select dropdown
    const hasYear = Array.from(els.yearSelect.options).some(
      (opt) => Number(opt.value) === y
    );
    if (!hasYear) {
      const opt = document.createElement('option');
      opt.value = String(y);
      opt.textContent = String(y);
      els.yearSelect.appendChild(opt);
    }

    els.monthSelect.value = String(state.month);
    els.yearSelect.value = String(state.year);
    renderDatePicker();
    renderCanvas();
  }

  function triggerDownload() {
    // Re-render once right before export to ensure latest state
    renderCanvas();

    const monthSlug = MONTHS_EN[state.month].toLowerCase();
    const ext = state.format === 'png' ? 'png' : 'jpg';
    const mime = state.format === 'png' ? 'image/png' : 'image/jpeg';
    const quality = state.format === 'png' ? undefined : 0.94;
    const filename = `tetangga-bandung-${monthSlug}-${state.year}-${state.size}.${ext}`;

    const finishFeedback = () => {
      els.statusBadge.textContent = `Tersimpan: ${SIZES[state.size].label}`;
      const otherSize = state.size === 'story' ? 'feed' : 'story';
      const currentLabel = SIZES[state.size].label;
      const otherLabel = SIZES[otherSize].label;

      els.postDownloadText.textContent = `${currentLabel} (${ext.toUpperCase()}) berhasil didownload!`;
      els.quickSwitchSizeBtn.textContent = `Ganti ke ${otherLabel}`;
      els.quickSwitchSizeBtn.dataset.targetSize = otherSize;
      els.postDownloadHint.hidden = false;
    };

    if (els.previewCanvas.toBlob) {
      els.previewCanvas.toBlob(
        (blob) => {
          if (!blob) return;
          const url = URL.createObjectURL(blob);
          const link = document.createElement('a');
          link.href = url;
          link.download = filename;
          document.body.appendChild(link);
          link.click();
          document.body.removeChild(link);
          setTimeout(() => URL.revokeObjectURL(url), 1500);
          finishFeedback();
        },
        mime,
        quality
      );
    } else {
      const dataUrl = els.previewCanvas.toDataURL(mime, quality);
      const link = document.createElement('a');
      link.href = dataUrl;
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      finishFeedback();
    }
  }

  function bindEvents() {
    // Step 1: Month & Year
    els.prevMonthBtn.addEventListener('click', () => shiftMonth(-1));
    els.nextMonthBtn.addEventListener('click', () => shiftMonth(1));

    els.monthSelect.addEventListener('change', (e) => {
      state.month = Number(e.target.value);
      renderDatePicker();
      renderCanvas();
    });

    els.yearSelect.addEventListener('change', (e) => {
      state.year = Number(e.target.value);
      renderDatePicker();
      renderCanvas();
    });

    els.langBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        state.lang = btn.dataset.lang;
        els.langBtns.forEach((b) =>
          b.classList.toggle('active', b.dataset.lang === state.lang)
        );
        populateMonthYearSelectors();
        renderCanvas();
      });
    });

    // Step 2: Mode toggle & interactive drag-to-select date picker
    els.modeBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        state.mode = btn.dataset.mode;
        els.modeBtns.forEach((b) => {
          const active = b.dataset.mode === state.mode;
          b.classList.toggle('active', active);
          b.setAttribute('aria-pressed', String(active));
        });
        renderDatePicker();
        renderCanvas();
      });
    });

    els.datePickerGrid.addEventListener('pointerdown', (e) => {
      const cell = e.target.closest('.day-cell');
      if (!cell) return;
      e.preventDefault();
      const day = Number(cell.dataset.day);
      isDragging = true;
      lastTouchedDay = day;
      dragAction = getSelectedSet().has(day) ? 'remove' : 'add';
      applyDayAction(day, dragAction);
    });

    window.addEventListener('pointermove', (e) => {
      if (!isDragging) return;
      const target = document.elementFromPoint(e.clientX, e.clientY);
      if (!target) return;
      const cell = target.closest('.day-cell');
      if (!cell) return;
      const day = Number(cell.dataset.day);
      if (day !== lastTouchedDay) {
        lastTouchedDay = day;
        applyDayAction(day, dragAction);
      }
    });

    const endDrag = () => {
      isDragging = false;
      dragAction = null;
      lastTouchedDay = null;
    };
    window.addEventListener('pointerup', endDrag);
    window.addEventListener('pointercancel', endDrag);

    els.clearDatesBtn.addEventListener('click', () => {
      getSelectedSet().clear();
      renderDatePicker();
      renderCanvas();
    });

    // Step 3: Size selection (preserves all dates & settings!)
    els.sizeCards.forEach((card) => {
      card.addEventListener('click', () => {
        if (state.size !== card.dataset.size) {
          state.size = card.dataset.size;
          els.postDownloadHint.hidden = true;
          updateSizeUI();
        }
      });
    });

    // Quick switch button in post-download banner
    els.quickSwitchSizeBtn.addEventListener('click', () => {
      const targetSize = els.quickSwitchSizeBtn.dataset.targetSize;
      if (targetSize && SIZES[targetSize]) {
        state.size = targetSize;
        updateSizeUI();
        els.postDownloadHint.hidden = true;
      }
    });

    // Step 4: Background selection & custom upload
    els.bgGrid.addEventListener('click', (e) => {
      const tile = e.target.closest('.bg-tile');
      if (!tile) return;
      state.selectedBgId = tile.dataset.bgId;
      renderBackgroundGrid();
      renderCanvas();
    });

    els.uploadBgBtn.addEventListener('click', () => {
      els.customBgInput.click();
    });

    els.customBgInput.addEventListener('change', (e) => {
      const file = e.target.files && e.target.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = async (ev) => {
        const dataUri = ev.target.result;
        const customId = `custom-${Date.now()}`;
        const shortName =
          file.name.replace(/\.[^/.]+$/, '').slice(0, 18) || 'Foto Sendiri';
        backgrounds.push({
          id: customId,
          name: shortName,
          file: '',
          dataUri,
          thumbSrc: dataUri
        });
        const img = await loadImageSafe(dataUri, dataUri);
        if (img) {
          loadedImages.set(customId, img);
          state.selectedBgId = customId;
          renderBackgroundGrid();
          renderCanvas();
        }
      };
      reader.readAsDataURL(file);
      e.target.value = '';
    });

    // Navy semi-transparent overlay
    els.navyOverlayToggle.addEventListener('change', () => {
      state.navyOverlay = els.navyOverlayToggle.checked;
      els.overlayOpacityRow.classList.toggle('disabled', !state.navyOverlay);
      renderCanvas();
    });

    els.overlayOpacitySlider.addEventListener('input', () => {
      state.navyOpacity = Number(els.overlayOpacitySlider.value);
      els.overlayOpacityVal.textContent = `${state.navyOpacity}%`;
      renderCanvas();
    });

    // Calendar card transparency
    els.cardTransparencySlider.addEventListener('input', () => {
      state.cardTransparency = Number(els.cardTransparencySlider.value);
      els.cardTransparencyVal.textContent = `${state.cardTransparency}%`;
      renderCanvas();
    });

    // Extra optional toggles
    els.showWeekdaysToggle.addEventListener('change', () => {
      state.showWeekdays = els.showWeekdaysToggle.checked;
      renderCanvas();
    });

    // Output format & download button
    els.formatBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        state.format = btn.dataset.format;
        els.formatBtns.forEach((b) =>
          b.classList.toggle('active', b.dataset.format === state.format)
        );
      });
    });

    els.downloadBtn.addEventListener('click', triggerDownload);
  }

  async function init() {
    populateMonthYearSelectors();
    renderDatePicker();
    bindEvents();
    await initAssets();

    // Re-render once webfont finishes loading so canvas text uses Plus Jakarta Sans
    if (document.fonts && document.fonts.ready) {
      document.fonts.ready.then(() => {
        renderCanvas();
      });
    }
  }

  init();
})();

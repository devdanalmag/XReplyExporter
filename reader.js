// ============================================
// TwReplyExport Pro v3.0 — Reader & Book Studio
// Unified interactive studio supporting BOTH:
//   1. Book Studio (?mode=book): Read/edit compiled
//      Article-to-Book / Multi-Chapter / Thread Books,
//      flip Sepia/Light/Dark paper, Serif/Sans fonts,
//      jump to Figures & References, export EPUB/DOCX/HTML/MD
//   2. Organized X Thread Reader: Full thread, Q&A,
//      insights, media gallery & 1-click "Convert to Book"
// ============================================

document.addEventListener('DOMContentLoaded', () => {
  const brandSub = document.getElementById('brandSub');
  const navList = document.getElementById('navList');
  const mainCanvas = document.getElementById('mainCanvas');
  const searchInput = document.getElementById('searchInput');
  const noiseChip = document.getElementById('noiseChip');
  const hideNoiseToggle = document.getElementById('hideNoiseToggle');
  const noiseBadge = document.getElementById('noiseBadge');
  const bookStyleControls = document.getElementById('bookStyleControls');
  const bookFontSelect = document.getElementById('bookFontSelect');
  const paperSelect = document.getElementById('paperSelect');
  const convertToBookBtn = document.getElementById('convertToBookBtn');
  const editBookMetaBtn = document.getElementById('editBookMetaBtn');
  const epubBtn = document.getElementById('epubBtn');
  const docxBtn = document.getElementById('docxBtn');
  const xlsxOpt = document.getElementById('xlsxOpt');
  const csvOpt = document.getElementById('csvOpt');

  const topicsCard = document.getElementById('topicsCard');
  const topicsCloud = document.getElementById('topicsCloud');
  const sentimentCard = document.getElementById('sentimentCard');
  const sentimentBars = document.getElementById('sentimentBars');
  const contributorsCard = document.getElementById('contributorsCard');
  const contributorsList = document.getElementById('contributorsList');
  const toast = document.getElementById('toast');

  const lightbox = document.getElementById('lightbox');
  const lightboxImg = document.getElementById('lightboxImg');
  const lightboxCaption = document.getElementById('lightboxCaption');
  const lightboxClose = document.getElementById('lightboxClose');

  // Book Metadata Modal
  const bookMetaModal = document.getElementById('bookMetaModal');
  const bmTitle = document.getElementById('bmTitle');
  const bmSubtitle = document.getElementById('bmSubtitle');
  const bmAuthor = document.getElementById('bmAuthor');
  const bmPublisher = document.getElementById('bmPublisher');
  const bmPreface = document.getElementById('bmPreface');
  const bmCancel = document.getElementById('bmCancel');
  const bmSave = document.getElementById('bmSave');

  // AI Modal
  const aiEnhanceBtn = document.getElementById('aiEnhanceBtn');
  const aiModal = document.getElementById('aiModal');
  const modalApiKey = document.getElementById('modalApiKey');
  const modalModel = document.getElementById('modalModel');
  const modalCancel = document.getElementById('modalCancel');
  const modalRun = document.getElementById('modalRun');
  const themeToggleBtn = document.getElementById('themeToggleBtn');
  const printBtn = document.getElementById('printBtn');
  const moreExportSelect = document.getElementById('moreExportSelect');

  const urlParams = new URLSearchParams(window.location.search);
  let studioMode = urlParams.get('mode') === 'book' ? 'book' : 'thread';

  let organized = null;
  let bookData = null;
  let activeTab = 'all';
  let activeBookNav = 'complete'; // 'complete' | 'preface' | 'ch-1'... | 'figures' | 'references'
  let searchQuery = '';

  // --- Load Session ---
  chrome.storage.local.get(['activeReaderSession', 'activeBookSession', 'aiConfig'], (res) => {
    if (res.aiConfig) {
      modalApiKey.value = res.aiConfig.apiKey || '';
      if (res.aiConfig.model) modalModel.value = res.aiConfig.model;
    }

    if (studioMode === 'book' && res.activeBookSession?.chapters?.length) {
      enterBookStudio(res.activeBookSession);
      return;
    }

    if (res.activeReaderSession?.tweets?.length) {
      enterThreadStudio(res.activeReaderSession);
      return;
    }

    if (res.activeBookSession?.chapters?.length) {
      enterBookStudio(res.activeBookSession);
      return;
    }

    mainCanvas.innerHTML = `
      <div class="empty-state">
        <h2>Nothing Loaded Yet</h2>
        <p style="margin-top:8px;">Open any article or X/Twitter thread and click <strong>TwReplyExport Pro</strong> to capture it into the Reader or Book Studio.</p>
      </div>`;
  });

  // ============================================
  // MODE A: BOOK STUDIO
  // ============================================
  function enterBookStudio(book) {
    studioMode = 'book';
    bookData = book;
    brandSub.textContent = 'Article-to-Book Studio';
    document.title = `${book.meta.title} — Book Studio`;

    // Configure topbar for Book Mode
    noiseChip.style.display = 'none';
    convertToBookBtn.style.display = 'none';
    bookStyleControls.style.display = 'flex';
    editBookMetaBtn.style.display = 'inline-flex';
    epubBtn.style.display = 'inline-flex';
    docxBtn.classList.remove('primary');
    xlsxOpt.style.display = 'none';
    csvOpt.style.display = 'none';
    sentimentCard.style.display = 'none';
    contributorsCard.style.display = 'none';

    // Default to Times New Roman + clean white printed-book feel
    const selectedFont = book.meta.fontFamily || 'Times New Roman';
    if (bookFontSelect) bookFontSelect.value = selectedFont;
    applyBookFont(selectedFont);
    document.documentElement.setAttribute('data-theme', 'light');
    if (paperSelect) paperSelect.value = 'light';

    renderBookSidebar();
    renderBookCanvas();
  }

  function applyBookFont(fontFamily) {
    const f = String(fontFamily || 'Times New Roman');
    let key = 'times';
    if (/georgia/i.test(f)) key = 'georgia';
    else if (/garamond/i.test(f)) key = 'garamond';
    else if (/sans|segoe/i.test(f)) key = 'sans';
    document.documentElement.setAttribute('data-font', key);
  }

  function renderBookSidebar() {
    if (!bookData) return;
    const m = bookData.meta;

    const navItems = [
      { id: 'complete', label: '📖 Complete Book', count: `${m.chapterCount} ch` },
      { id: 'preface', label: '🔖 Cover & Preface', count: 'Front' },
      ...bookData.chapters.map((ch) => ({
        id: `ch-${ch.index}`,
        label: `Ch. ${ch.index}: ${truncate(ch.title, 22)}`,
        count: `${ch.readingTimeMin}m`
      })),
      ...(bookData.figures.length > 0 ? [{ id: 'figures', label: '🖼️ List of Figures', count: bookData.figures.length }] : []),
      ...(bookData.references.length > 0 ? [{ id: 'references', label: '📚 References', count: bookData.references.length }] : [])
    ];

    navList.innerHTML = navItems.map((n) => `
      <button class="nav-item ${activeBookNav === n.id ? 'active' : ''}" data-bnav="${n.id}">
        <span>${esc(n.label)}</span>
        <span class="nav-count">${esc(String(n.count))}</span>
      </button>
    `).join('');

    navList.querySelectorAll('.nav-item').forEach((btn) => {
      btn.addEventListener('click', () => {
        activeBookNav = btn.dataset.bnav;
        renderBookSidebar();
        renderBookCanvas();
        window.scrollTo({ top: 0, behavior: 'smooth' });
      });
    });

    if (bookData.topics?.keywords?.length > 0) {
      topicsCard.style.display = 'block';
      topicsCloud.innerHTML = bookData.topics.keywords
        .map((kw) => `<span class="topic-tag" data-kw="${esc(kw)}">#${esc(kw)}</span>`)
        .join('');
      topicsCloud.querySelectorAll('.topic-tag').forEach((el) => {
        el.addEventListener('click', () => {
          searchInput.value = el.dataset.kw;
          searchQuery = el.dataset.kw.toLowerCase();
          renderBookCanvas();
        });
      });
    } else {
      topicsCard.style.display = 'none';
    }
  }

  function renderBookCanvas() {
    if (!bookData) return;
    const m = bookData.meta;
    const parts = [];

    // Cover & Preface (Authentic Book Title Page with Founder Portrait)
    if (activeBookNav === 'complete' || activeBookNav === 'preface') {
      parts.push(`
        <section class="book-page-card">
          <header class="book-cover-header">
            <h1 class="book-cover-title">${esc(m.title)}</h1>
            ${m.subtitle ? `<p class="book-cover-subtitle">${esc(m.subtitle)}</p>` : ''}
            <div class="book-rule">——————</div>
            ${m.authorAvatarUrl ? `<img class="founder-portrait" src="${esc(m.authorAvatarUrl)}" alt="${esc(m.author)}">` : ''}
            <div style="font-weight:700;font-size:17px;">${esc(m.author)}</div>
            ${m.authorHandle && !String(m.author || '').includes(m.authorHandle) ? `<div style="font-size:13.5px;font-style:italic;color:var(--muted);">${esc(m.authorHandle)}</div>` : ''}
            ${m.coverImageUrl && m.coverImageUrl !== m.authorAvatarUrl ? `<img class="book-cover-img zoomable-img" src="${esc(m.coverImageUrl)}" alt="${esc(m.title)}" data-cap="${esc(m.title)}">` : ''}
            <div style="font-size:12px;letter-spacing:0.6px;text-transform:uppercase;color:var(--muted);margin-top:20px;">
              ${esc(m.edition || 'First Digital Edition')}${m.publishedAt ? ' · ' + esc(formatDate(m.publishedAt)) : ''} · ${m.wordCount.toLocaleString()} words (~${m.readingTimeMin} min)
            </div>
          </header>

          ${bookData.summary?.aiEnhanced && m.preface ? `
          <div class="summary-card ai-styled" style="margin-bottom:18px;">
            <h2>Preface (AI-Edited)</h2>
            <p>${esc(m.preface)}</p>
            ${bookData.summary?.keyTakeaways?.length ? `<ul>${bookData.summary.keyTakeaways.map((k) => `<li>${esc(k)}</li>`).join('')}</ul>` : ''}
          </div>` : ''}

          ${m.sourceUrls?.length ? `
            <div style="font-size:12.5px;color:var(--muted);text-align:center;">
              ${m.sourceUrls.map((s) => `<a href="${esc(s.url)}" target="_blank" rel="noopener" style="color:var(--muted);text-decoration:underline;">Original Source ↗</a>`).join(' · ')}
            </div>` : ''}
        </section>
      `);
    }

    // Chapters
    const chaptersToShow = activeBookNav === 'complete'
      ? bookData.chapters
      : bookData.chapters.filter((ch) => activeBookNav === `ch-${ch.index}`);

    for (const ch of chaptersToShow) {
      let isFirstPara = true;
      const blocksHtml = ch.blocks
        .filter((b) => blockMatchesSearch(b))
        .map((b) => {
          const html = renderBookBlock(b, isFirstPara);
          if (b.type === 'paragraph') isFirstPara = false;
          else if (b.type === 'heading' || b.type === 'blockquote' || b.type === 'image' || b.type === 'hr') isFirstPara = true;
          return html;
        })
        .join('');

      if (!blocksHtml && searchQuery) continue;

      parts.push(`
        <section class="book-page-card book-chapter" id="book-ch-${ch.index}">
          ${bookData.chapters.length > 1 ? `<div class="book-kicker" style="text-align:center;">Chapter ${ch.index}</div>` : ''}
          <h2 class="book-chapter-title" style="text-align:center;">${esc(ch.title)}</h2>
          <div class="book-rule">——————</div>
          ${blocksHtml}
        </section>
      `);
    }

    // Figures Appendix
    if ((activeBookNav === 'complete' || activeBookNav === 'figures') && bookData.figures.length > 0) {
      const figs = bookData.figures.filter((f) =>
        !searchQuery || `${f.caption} ${f.alt} ${f.number}`.toLowerCase().includes(searchQuery)
      );
      if (figs.length > 0) {
        parts.push(`
          <section class="book-page-card">
            <div class="book-kicker">Appendix A</div>
            <h2 class="book-chapter-title">List of Figures (${figs.length})</h2>
            <div class="gallery-grid" style="margin-top:18px;">
              ${figs.map((f) => `
                <figure class="gallery-card">
                  <img src="${esc(f.url)}" alt="Figure ${esc(f.number)}" class="zoomable-img" data-cap="Figure ${esc(f.number)}: ${esc(f.caption || f.alt)}">
                  <figcaption class="gallery-card-body"><strong>Fig. ${esc(f.number)}</strong> (Ch. ${f.chapterIndex}) · ${esc(f.caption || f.alt)}</figcaption>
                </figure>`).join('')}
            </div>
          </section>
        `);
      }
    }

    // References & Bibliography Appendix
    if ((activeBookNav === 'complete' || activeBookNav === 'references') && bookData.references.length > 0) {
      const refs = bookData.references.filter((r) =>
        !searchQuery || `${r.title} ${r.domain} ${r.url}`.toLowerCase().includes(searchQuery)
      );
      if (refs.length > 0) {
        parts.push(`
          <section class="book-page-card" id="book-references">
            <div class="book-kicker">Appendix B</div>
            <h2 class="book-chapter-title">References &amp; Bibliography (${refs.length})</h2>
            <ol class="ref-list" style="margin-top:16px;">
              ${refs.map((r) => `
                <li id="ref-item-${r.number}">
                  <strong>${esc(r.title)}</strong> <span style="color:var(--muted);">(${esc(r.domain)})</span>
                  <span style="color:var(--muted);font-size:12px;"> · Cited in Ch. ${r.citedInChapters.join(', ')}</span>
                  ${r.url ? `<div><a href="${esc(r.url)}" target="_blank" rel="noopener">${esc(r.url)}</a></div>` : ''}
                </li>`).join('')}
            </ol>
          </section>
        `);
      }
    }

    mainCanvas.innerHTML = parts.join('') || `<div class="empty-state">No matching book content found for "${esc(searchQuery)}".</div>`;
    wireCanvasInteractions();
  }

  function renderBookBlock(b, isFirstPara = true) {
    const citHtml = b.citations?.length
      ? ' ' + b.citations.map((n) => `<a href="#ref-item-${n}" class="cite-sup" data-ref-num="${n}">[${n}]</a>`).join('')
      : '';

    switch (b.type) {
      case 'heading': {
        const lvl = Math.min(4, Math.max(2, b.level || 2));
        return `<h${lvl} style="margin:24px 0 10px;line-height:1.3;">${esc(b.text)}</h${lvl}>`;
      }
      case 'paragraph':
        return `<p class="book-paragraph${isFirstPara ? '' : ' cont'}">${esc(b.text)}${citHtml}</p>`;
      case 'blockquote':
        return `<blockquote class="book-quote">${esc(b.text)}${citHtml}</blockquote>`;
      case 'code':
        return `<pre class="book-code"><code>${esc(b.text)}</code></pre>`;
      case 'list': {
        const tag = b.ordered ? 'ol' : 'ul';
        return `<${tag} class="book-list">${(b.items || []).map((i) => `<li>${esc(i)}</li>`).join('')}</${tag}>`;
      }
      case 'image': {
        const rawCap = (b.caption || b.alt || '').trim();
        const cap = /^(image|photo|article cover image|cover image|illustration in chapter \d+|@\w+)$/i.test(rawCap) ? '' : rawCap;
        return `
          <figure class="book-figure">
            <img src="${esc(b.url)}" alt="${esc(cap || 'Illustration')}" class="zoomable-img" data-cap="${esc(cap)}">
            ${cap ? `<figcaption>${esc(cap)}</figcaption>` : ''}
          </figure>`;
      }
      case 'table':
        if (!b.headers?.length || !b.rows?.length) return '';
        return `
          <table class="links-table" style="margin:16px 0;">
            <thead><tr>${b.headers.map((h) => `<th>${esc(h)}</th>`).join('')}</tr></thead>
            <tbody>${b.rows.map((r) => `<tr>${r.map((c) => `<td>${esc(c)}</td>`).join('')}</tr>`).join('')}</tbody>
          </table>`;
      case 'hr':
        return `<div style="text-align:center;color:var(--muted);margin:26px 0;">* &nbsp; * &nbsp; *</div>`;
      default:
        return '';
    }
  }

  function blockMatchesSearch(b) {
    if (!searchQuery) return true;
    const hay = `${b.text || ''} ${b.caption || ''} ${b.alt || ''} ${(b.items || []).join(' ')}`.toLowerCase();
    return hay.includes(searchQuery);
  }

  // ============================================
  // MODE B: ORGANIZED X THREAD READER
  // ============================================
  function enterThreadStudio(session) {
    studioMode = 'thread';
    organized = ThreadIntelligence.organize(session.tweets, {
      sourceUrl: session.url,
      targetTweetId: session.targetTweetId,
      captureMode: session.captureMode || 'full',
      capturedAt: session.capturedAt
    });

    if (session.aiEnhanced) {
      organized.summary.aiEnhanced = session.aiEnhanced;
      if (session.aiEnhanced.smartTitle) organized.meta.title = session.aiEnhanced.smartTitle;
    }

    brandSub.textContent = 'Intelligent Thread Reader & Export Studio';
    document.title = `${organized.meta.title} — TwReplyExport Pro`;
    convertToBookBtn.style.display = 'inline-flex';
    noiseChip.style.display = 'inline-flex';
    bookStyleControls.style.display = 'none';
    editBookMetaBtn.style.display = 'none';
    epubBtn.style.display = 'none';
    docxBtn.classList.add('primary');
    xlsxOpt.style.display = '';
    csvOpt.style.display = '';

    renderSidebar();
    renderCanvas();
  }

  function renderSidebar() {
    if (!organized) return;
    const m = organized.meta;
    const c = organized.categories;
    const hasAiArticle = Boolean(organized.summary.aiEnhanced?.cleanedArticle);

    noiseBadge.textContent = m.noiseCount > 0 ? `(${m.noiseCount})` : '';

    const tabs = [
      { id: 'all', label: '📑 Complete View', count: m.threadLength + m.replyCount },
      { id: 'thread', label: '🧵 Author Thread', count: m.threadLength },
      ...(hasAiArticle ? [{ id: 'article', label: '✨ Edited Article (AI)', count: 'AI' }] : []),
      { id: 'qa', label: '💬 Author Q&A', count: organized.qaExchanges.length },
      { id: 'insights', label: '💡 Top Insights', count: c.topInsights.length },
      { id: 'resources', label: '🔗 Links & Resources', count: organized.sharedLinks.length },
      { id: 'questions', label: '❓ Questions', count: c.questions.length },
      { id: 'media', label: '🖼️ Media Gallery', count: organized.mediaGallery.length },
      { id: 'discussion', label: '🗣️ Discussion', count: c.discussion.length + c.mediaReplies.length },
      ...(!hideNoiseToggle.checked && c.shortReactions.length > 0
        ? [{ id: 'noise', label: '💬 Short Reactions', count: c.shortReactions.length }]
        : [])
    ];

    navList.innerHTML = tabs
      .filter((t) => t.id === 'all' || t.id === 'thread' || t.id === 'article' || t.count > 0)
      .map((t) => `
        <button class="nav-item ${activeTab === t.id ? 'active' : ''}" data-tab="${t.id}">
          <span>${t.label}</span>
          <span class="nav-count">${t.count}</span>
        </button>
      `).join('');

    navList.querySelectorAll('.nav-item').forEach((btn) => {
      btn.addEventListener('click', () => {
        activeTab = btn.dataset.tab;
        renderSidebar();
        renderCanvas();
        window.scrollTo({ top: 0, behavior: 'smooth' });
      });
    });

    if (organized.topics.keywords.length > 0) {
      topicsCard.style.display = 'block';
      topicsCloud.innerHTML = organized.topics.keywords
        .map((kw) => `<span class="topic-tag" data-kw="${esc(kw)}">#${esc(kw)}</span>`)
        .join('');
      topicsCloud.querySelectorAll('.topic-tag').forEach((el) => {
        el.addEventListener('click', () => {
          searchInput.value = el.dataset.kw;
          searchQuery = el.dataset.kw.toLowerCase();
          renderCanvas();
        });
      });
    }

    const s = organized.summary.sentimentBreakdown;
    const totalSent = s.positive + s.questioning + s.critical + s.neutral;
    if (totalSent > 0) {
      sentimentCard.style.display = 'block';
      const rows = [
        { lbl: 'Positive', val: s.positive, color: '#10b981' },
        { lbl: 'Questions', val: s.questioning, color: '#38bdf8' },
        { lbl: 'Critical', val: s.critical, color: '#f59e0b' },
        { lbl: 'Neutral', val: s.neutral, color: '#64748b' }
      ];
      sentimentBars.innerHTML = rows.map((r) => `
        <div class="sent-row">
          <span class="sent-label">${r.lbl}</span>
          <div class="sent-track"><div class="sent-fill" style="width:${Math.round((r.val / totalSent) * 100)}%;background:${r.color}"></div></div>
          <span class="sent-num">${r.val}</span>
        </div>`).join('');
    }

    if (organized.topics.topContributors.length > 0) {
      contributorsCard.style.display = 'block';
      contributorsList.innerHTML = organized.topics.topContributors.map((c) => `
        <div class="contrib-row">
          <span class="contrib-handle">${esc(c.handle)}</span>
          <span class="contrib-meta">${c.replies} repl · ❤️ ${formatNum(c.likes)}</span>
        </div>`).join('');
    }
  }

  function renderCanvas() {
    if (!organized) return;
    const m = organized.meta;
    const ai = organized.summary.aiEnhanced;
    const htmlParts = [];

    htmlParts.push(`
      <section class="hero-card">
        <h1 class="hero-title">${esc(m.title)}</h1>
        <div class="hero-author-row">
          ${m.authorAvatarUrl ? `<img class="hero-avatar" src="${esc(m.authorAvatarUrl)}" alt="">` : ''}
          <div>
            <div class="hero-author-name">
              ${esc(m.authorName)} ${m.authorVerified ? '<span class="verified-check">✓</span>' : ''}
              <span class="author-handle">${esc(m.authorHandle)}</span>
            </div>
            <div class="hero-author-meta">
              ${esc(formatDate(m.publishedAt))} · ~${m.readingTimeMin} min read (${m.wordCount} words)
              ${m.sourceUrl ? ` · <a href="${esc(m.sourceUrl)}" target="_blank" rel="noopener">View original on X ↗</a>` : ''}
            </div>
          </div>
        </div>
        <div class="stats-strip">
          <div class="stat-tile"><div class="stat-tile-val">${m.threadLength}</div><div class="stat-tile-lbl">Thread Posts</div></div>
          <div class="stat-tile"><div class="stat-tile-val">${m.replyCount}</div><div class="stat-tile-lbl">Replies</div></div>
          <div class="stat-tile"><div class="stat-tile-val">${m.qaCount}</div><div class="stat-tile-lbl">Author Q&amp;A</div></div>
          <div class="stat-tile"><div class="stat-tile-val">${m.imageCount}</div><div class="stat-tile-lbl">Images</div></div>
          <div class="stat-tile"><div class="stat-tile-val">${m.linkCount}</div><div class="stat-tile-lbl">Links</div></div>
        </div>
      </section>
    `);

    if (activeTab === 'all' || activeTab === 'thread') {
      const bullets = (ai && ai.keyTakeaways?.length ? ai.keyTakeaways : organized.summary.keyPoints);
      if (bullets.length > 0 || ai?.executiveSummary) {
        htmlParts.push(`
          <section class="summary-card ${ai ? 'ai-styled' : ''}">
            <h2>${ai ? '✨ AI Executive Summary &amp; Key Takeaways' : '💡 Smart Summary &amp; Key Takeaways'}</h2>
            ${ai?.executiveSummary ? `<p>${esc(ai.executiveSummary)}</p>` : ''}
            <ul>${bullets.map((b) => `<li>${esc(b)}</li>`).join('')}</ul>
          </section>
        `);
      }
    }

    if (activeTab === 'article' && ai?.cleanedArticle) {
      htmlParts.push(`<h2 class="section-heading">✨ Edited Article View (AI)</h2>`);
      htmlParts.push(`<div class="article-prose">${esc(ai.cleanedArticle)}</div>`);
    }

    if (activeTab === 'all' || activeTab === 'thread') {
      if (organized.ancestors.length > 0) {
        const ancs = filterTweets(organized.ancestors);
        if (ancs.length > 0) {
          htmlParts.push(`<h2 class="section-heading">↩️ Conversation Context</h2>`);
          htmlParts.push(ancs.map((t) => renderTweetCard(t, 'Context')).join(''));
        }
      }

      const threadPosts = filterTweets(organized.authorThread);
      if (threadPosts.length > 0) {
        htmlParts.push(`<h2 class="section-heading">🧵 Complete Author Thread (${threadPosts.length})</h2>`);
        htmlParts.push(threadPosts.map((t) =>
          renderTweetCard(t, organized.authorThread.length > 1 ? `Part ${t.partIndex}/${t.partTotal}` : 'Root Post', true)
        ).join(''));
      }
    }

    if (activeTab === 'all' || activeTab === 'qa') {
      const qas = organized.qaExchanges.filter((qa) =>
        matchesSearch(qa.question) || qa.answers.some(matchesSearch)
      );
      if (qas.length > 0) {
        htmlParts.push(`<h2 class="section-heading">💬 Author Q&amp;A &amp; Follow-Ups (${qas.length})</h2>`);
        htmlParts.push(qas.map((qa) => `
          <div class="qa-block">
            ${renderTweetCard(qa.question, 'Reader Question')}
            <div class="qa-answers">
              ${qa.answers.map((a) => renderTweetCard(a, 'Author Reply', true)).join('')}
            </div>
          </div>`).join(''));
      }
    }

    if (activeTab === 'all' && ai?.replyThemes?.length > 0) {
      htmlParts.push(`<h2 class="section-heading">🧠 Community Themes (AI Synthesis)</h2>`);
      htmlParts.push(ai.replyThemes.map((th) => `
        <div class="summary-card ai-styled" style="margin-bottom:12px;">
          <h2>${esc(th.theme)}</h2>
          <p style="margin-bottom:0;">${esc(th.summary)}</p>
        </div>`).join(''));
    }

    if (activeTab === 'all' || activeTab === 'insights') {
      const list = filterTweets(organized.categories.topInsights);
      if (list.length > 0) {
        htmlParts.push(`<h2 class="section-heading">💡 Top Community Insights (${list.length})</h2>`);
        htmlParts.push(list.map((r) => renderTweetCard(r, `Score ${r.qualityScore}`)).join(''));
      }
    }

    if (activeTab === 'all' || activeTab === 'resources') {
      const resourceReplies = filterTweets(organized.categories.resources);
      if (resourceReplies.length > 0) {
        htmlParts.push(`<h2 class="section-heading">🔗 Replies Sharing Resources (${resourceReplies.length})</h2>`);
        htmlParts.push(resourceReplies.map((r) => renderTweetCard(r, 'Resource')).join(''));
      }
      if (organized.sharedLinks.length > 0) {
        const links = organized.sharedLinks.filter((l) =>
          !searchQuery || (l.title + ' ' + l.domain + ' ' + l.url + ' ' + l.sharedByHandle).toLowerCase().includes(searchQuery)
        );
        if (links.length > 0) {
          htmlParts.push(`<h2 class="section-heading">📚 Extracted Links Index (${links.length})</h2>`);
          htmlParts.push(`
            <table class="links-table">
              <thead><tr><th>Resource</th><th>Domain</th><th>Shared By</th></tr></thead>
              <tbody>
                ${links.map((l) => `
                  <tr>
                    <td><a href="${esc(l.url)}" target="_blank" rel="noopener">${esc(l.title || l.url)}</a></td>
                    <td>${esc(l.domain)}</td>
                    <td>${esc(l.sharedByHandle || '-')}</td>
                  </tr>`).join('')}
              </tbody>
            </table>`);
        }
      }
    }

    if (activeTab === 'all' || activeTab === 'questions') {
      const list = filterTweets(organized.categories.questions);
      if (list.length > 0) {
        htmlParts.push(`<h2 class="section-heading">❓ Community Questions (${list.length})</h2>`);
        htmlParts.push(list.map((r) => renderTweetCard(r, 'Question')).join(''));
      }
    }

    if (activeTab === 'media' && organized.mediaGallery.length > 0) {
      const gallery = organized.mediaGallery.filter((g) =>
        !searchQuery || (g.context + ' ' + g.alt + ' ' + g.authorHandle).toLowerCase().includes(searchQuery)
      );
      if (gallery.length > 0) {
        htmlParts.push(`<h2 class="section-heading">🖼️ Complete Media Gallery (${gallery.length})</h2>`);
        htmlParts.push(`
          <div class="gallery-grid">
            ${gallery.map((g) => `
              <figure class="gallery-card">
                <img src="${esc(g.url)}" alt="${esc(g.alt || g.context)}" class="zoomable-img" data-cap="${esc(g.authorHandle + ': ' + (g.alt || g.context))}">
                <figcaption class="gallery-card-body"><strong>${esc(g.authorHandle)}</strong> · ${esc(g.context)}</figcaption>
              </figure>`).join('')}
          </div>`);
      }
    }

    if (activeTab === 'all' || activeTab === 'discussion') {
      const list = filterTweets([...organized.categories.mediaReplies, ...organized.categories.discussion]);
      if (list.length > 0) {
        htmlParts.push(`<h2 class="section-heading">🗣️ Additional Discussion (${list.length})</h2>`);
        htmlParts.push(list.map((r) => renderTweetCard(r, r.images?.length ? 'Visual' : '')).join(''));
      }
    }

    if ((activeTab === 'noise' || (activeTab === 'all' && !hideNoiseToggle.checked)) && organized.categories.shortReactions.length > 0) {
      const list = filterTweets(organized.categories.shortReactions);
      if (list.length > 0) {
        htmlParts.push(`<h2 class="section-heading">💬 Short Reactions (${list.length})</h2>`);
        htmlParts.push(list.map((r) => renderTweetCard(r, 'Short')).join(''));
      }
    }

    mainCanvas.innerHTML = htmlParts.join('');
    wireCanvasInteractions();
  }

  function renderTweetCard(t, badge = '', isThreadPart = false) {
    const imgsHtml = (t.images || []).map((img) => `
      <figure class="media-item">
        <img src="${esc(img.url)}" alt="${esc(img.alt || 'Image')}" class="zoomable-img" data-cap="${esc(img.alt || t.displayName)}">
        ${img.alt ? `<figcaption class="media-cap">${esc(img.alt)}</figcaption>` : ''}
      </figure>`).join('');

    const vidsHtml = (t.videos || []).map((v) => `
      <div style="margin-top:10px;">
        ${v.posterUrl ? `<img src="${esc(v.posterUrl)}" alt="Video preview" style="max-width:100%;border-radius:10px;border:1px solid var(--border);">` : ''}
        <div style="margin-top:4px;"><a href="${esc(t.url || organized.meta.sourceUrl)}" target="_blank" rel="noopener" style="color:var(--accent);font-size:12.5px;font-weight:600;">▶ ${v.type.toUpperCase()} — View on X ↗</a></div>
      </div>`).join('');

    const quoteHtml = t.quotedTweet ? `
      <div class="quote-card">
        <div class="quote-hdr"><strong>${esc(t.quotedTweet.displayName || 'User')}</strong> <span class="author-handle">${esc(t.quotedTweet.handle || '')}</span></div>
        <div class="tweet-text" style="font-size:13.5px;">${linkify(t.quotedTweet.text)}</div>
        ${(t.quotedTweet.images || []).map((qi) => `<img src="${esc(qi.url)}" class="zoomable-img" style="max-width:100%;max-height:260px;border-radius:8px;margin-top:8px;cursor:zoom-in;" alt="">`).join('')}
      </div>` : '';

    const cardHtml = t.card ? `
      <a class="link-card" href="${esc(t.card.url || '#')}" target="_blank" rel="noopener">
        <div class="link-card-domain">${esc(t.card.domain || '')}</div>
        <div class="link-card-title">${esc(t.card.title || t.card.url || '')}</div>
        ${t.card.description ? `<div class="link-card-desc">${esc(t.card.description)}</div>` : ''}
      </a>` : '';

    const pollHtml = t.poll?.options?.length ? `
      <div class="poll-card">
        <div style="font-size:11px;color:var(--muted);font-weight:700;margin-bottom:4px;">POLL</div>
        ${t.poll.options.map((o) => `<div>• ${esc(o)}</div>`).join('')}
      </div>` : '';

    return `
      <article class="tweet-card ${isThreadPart ? 'thread-part' : ''}">
        <div class="tweet-top">
          <div class="tweet-author">
            ${t.avatarUrl ? `<img class="tweet-avatar" src="${esc(t.avatarUrl)}" alt="">` : ''}
            <div>
              <span class="author-name">${esc(t.displayName)}</span>
              ${t.isVerified ? '<span class="verified-check">✓</span>' : ''}
              <span class="author-handle">${esc(t.handle)}</span>
              ${badge ? `<span class="role-pill">${esc(badge)}</span>` : ''}
            </div>
          </div>
          <span class="tweet-time">${esc(formatDate(t.timestamp))}</span>
        </div>
        ${isThreadPart && t.chapterTitle && organized.authorThread.length > 1 ? `<div class="chapter-sub">${esc(t.chapterTitle)}</div>` : ''}
        <div class="tweet-text">${linkify(t.text)}</div>
        ${imgsHtml ? `<div class="media-grid ${t.images.length >= 2 ? 'cols-2' : ''}">${imgsHtml}</div>` : ''}
        ${vidsHtml}
        ${quoteHtml}
        ${cardHtml}
        ${pollHtml}
        <div class="metrics-row">
          ${t.likes ? `<span>❤️ ${formatNum(t.likes)}</span>` : ''}
          ${t.retweets ? `<span>🔁 ${formatNum(t.retweets)}</span>` : ''}
          ${t.replies ? `<span>💬 ${formatNum(t.replies)}</span>` : ''}
          ${t.views ? `<span>👁️ ${formatNum(t.views)}</span>` : ''}
          ${t.url ? `<a href="${esc(t.url)}" target="_blank" rel="noopener">Open post ↗</a>` : ''}
        </div>
      </article>
    `;
  }

  // --- Shared Interactions ---
  function wireCanvasInteractions() {
    mainCanvas.querySelectorAll('.zoomable-img').forEach((img) => {
      img.addEventListener('click', () => {
        lightboxImg.src = img.src;
        lightboxCaption.textContent = img.dataset.cap || img.alt || '';
        lightbox.classList.add('open');
      });
    });

    mainCanvas.querySelectorAll('.cite-sup').forEach((link) => {
      link.addEventListener('click', (e) => {
        const num = link.dataset.refNum;
        if (studioMode === 'book' && activeBookNav !== 'complete') {
          e.preventDefault();
          activeBookNav = 'references';
          renderBookSidebar();
          renderBookCanvas();
        }
        setTimeout(() => {
          const el = document.getElementById(`ref-item-${num}`);
          if (el) {
            el.scrollIntoView({ behavior: 'smooth', block: 'center' });
            el.classList.add('ref-highlight');
            setTimeout(() => el.classList.remove('ref-highlight'), 2200);
          }
        }, 50);
      });
    });
  }

  function matchesSearch(t) {
    if (!searchQuery) return true;
    const hay = `${t.displayName} ${t.handle} ${t.text} ${t.quotedTweet?.text || ''}`.toLowerCase();
    return hay.includes(searchQuery);
  }

  function filterTweets(arr) {
    return (arr || []).filter(matchesSearch);
  }

  searchInput.addEventListener('input', () => {
    searchQuery = searchInput.value.trim().toLowerCase();
    if (studioMode === 'book') renderBookCanvas();
    else renderCanvas();
  });

  hideNoiseToggle.addEventListener('change', () => {
    renderSidebar();
    renderCanvas();
  });

  // --- Convert X Thread -> Book ---
  convertToBookBtn.addEventListener('click', () => {
    if (!organized) return;
    const book = BookEngine.fromOrganizedThread(organized);
    chrome.storage.local.set({ activeBookSession: book });
    activeBookNav = 'complete';
    enterBookStudio(book);
    showToast('Converted thread into Book Edition!', 3000);
  });

  // --- Book Typography & Paper Controls ---
  if (bookFontSelect) {
    bookFontSelect.addEventListener('change', () => {
      const f = bookFontSelect.value;
      applyBookFont(f);
      if (bookData) {
        bookData.meta.fontFamily = f;
        chrome.storage.local.set({ activeBookSession: bookData });
      }
    });
  }

  paperSelect.addEventListener('change', () => {
    document.documentElement.setAttribute('data-theme', paperSelect.value);
  });

  // --- Book Meta Editor Modal ---
  editBookMetaBtn.addEventListener('click', () => {
    if (!bookData) return;
    bmTitle.value = bookData.meta.title || '';
    bmSubtitle.value = bookData.meta.subtitle || '';
    bmAuthor.value = bookData.meta.author || '';
    bmPublisher.value = bookData.meta.publisher || '';
    bmPreface.value = bookData.meta.preface || '';
    bookMetaModal.style.display = 'flex';
  });

  bmCancel.addEventListener('click', () => { bookMetaModal.style.display = 'none'; });
  bmSave.addEventListener('click', () => {
    if (!bookData) return;
    bookData.meta.title = bmTitle.value.trim() || bookData.meta.title;
    bookData.meta.subtitle = bmSubtitle.value.trim();
    bookData.meta.author = bmAuthor.value.trim() || bookData.meta.author;
    bookData.meta.publisher = bmPublisher.value.trim() || bookData.meta.publisher;
    bookData.meta.preface = bmPreface.value.trim();
    bookData.summary.executiveSummary = bookData.meta.preface;
    chrome.storage.local.set({ activeBookSession: bookData });
    bookMetaModal.style.display = 'none';
    document.title = `${bookData.meta.title} — Book Studio`;
    renderBookSidebar();
    renderBookCanvas();
    showToast('Updated book details!', 2500);
  });

  // --- Export Actions (Routes cleanly to Book or Thread Exporter) ---
  async function handleExport(fmt) {
    if (!fmt) return;
    if (studioMode === 'book' && bookData) {
      showToast(`Building ${fmt.toUpperCase()} book...`);
      try {
        const filename = await ExportUtils.exportBook(bookData, fmt, {
          embedImages: fmt !== 'md',
          onProgress: (done, total) => showToast(`Fetching & embedding book images (${done}/${total})...`)
        });
        showToast(`Saved ${filename}!`, 3500);
      } catch (err) {
        showToast(`Book export error: ${err.message}`, 4500);
      }
      return;
    }

    if (!organized) return;
    showToast(`Preparing ${fmt.toUpperCase()} export...`);
    try {
      const filename = await ExportUtils.exportOrganized(organized, fmt, {
        includeMetrics: true,
        includeNoise: !hideNoiseToggle.checked,
        embedImages: fmt !== 'md',
        onProgress: (done, total) => showToast(`Fetching & embedding images (${done}/${total})...`)
      });
      showToast(`Saved ${filename}!`, 3500);
    } catch (err) {
      showToast(`Export error: ${err.message}`, 4500);
    }
  }

  document.querySelectorAll('[data-export]').forEach((btn) => {
    btn.addEventListener('click', () => handleExport(btn.dataset.export));
  });

  moreExportSelect.addEventListener('change', () => {
    const val = moreExportSelect.value;
    if (val) {
      handleExport(val);
      moreExportSelect.value = '';
    }
  });

  printBtn.addEventListener('click', () => window.print());

  themeToggleBtn.addEventListener('click', () => {
    const html = document.documentElement;
    const next = html.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
    html.setAttribute('data-theme', next);
    if (paperSelect) paperSelect.value = next;
  });

  lightboxClose.addEventListener('click', () => lightbox.classList.remove('open'));
  lightbox.addEventListener('click', (e) => { if (e.target === lightbox) lightbox.classList.remove('open'); });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      lightbox.classList.remove('open');
      aiModal.style.display = 'none';
      bookMetaModal.style.display = 'none';
    }
  });

  // --- Optional AI Enhance Modal ---
  aiEnhanceBtn.addEventListener('click', () => { aiModal.style.display = 'flex'; });
  modalCancel.addEventListener('click', () => { aiModal.style.display = 'none'; });

  modalRun.addEventListener('click', async () => {
    const key = modalApiKey.value.trim();
    const model = modalModel.value;
    if (!key) {
      showToast('Please enter a Gemini API key.', 3000);
      return;
    }
    chrome.storage.local.set({ aiConfig: { apiKey: key, model, autoRun: false } });
    aiModal.style.display = 'none';
    aiEnhanceBtn.disabled = true;
    showToast('Running Gemini AI synthesis...');

    try {
      if (studioMode === 'book' && bookData) {
        await BookEngine.enhanceBookWithAI(bookData, { apiKey: key, model });
        chrome.storage.local.set({ activeBookSession: bookData });
        renderBookSidebar();
        renderBookCanvas();
        showToast('✨ AI Book Preface, Chapter Abstracts & Takeaways ready!', 4000);
      } else if (organized) {
        const enhanced = await ThreadIntelligence.enhanceWithAI(organized, { apiKey: key, model });
        chrome.storage.local.get(['activeReaderSession'], (res) => {
          if (res.activeReaderSession) {
            res.activeReaderSession.aiEnhanced = enhanced;
            chrome.storage.local.set({ activeReaderSession: res.activeReaderSession });
          }
        });
        renderSidebar();
        renderCanvas();
        showToast('✨ AI Executive Summary, Themes & Edited Article ready!', 4000);
      }
    } catch (err) {
      showToast(`AI Error: ${err.message}`, 5000);
    } finally {
      aiEnhanceBtn.disabled = false;
    }
  });

  // --- Helpers ---
  let toastTimer = null;
  function showToast(msg, duration = 0) {
    toast.textContent = msg;
    toast.style.display = 'block';
    if (toastTimer) clearTimeout(toastTimer);
    if (duration > 0) {
      toastTimer = setTimeout(() => { toast.style.display = 'none'; }, duration);
    }
  }

  function esc(str) {
    return String(str || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  function linkify(str) {
    return esc(str).replace(/(https?:\/\/[^\s<]+)/g, '<a href="$1" target="_blank" rel="noopener">$1</a>');
  }

  function truncate(str, max) {
    const s = String(str || '');
    return s.length > max ? s.slice(0, max - 1) + '…' : s;
  }

  function formatDate(iso) {
    if (!iso) return '';
    try {
      const d = new Date(iso);
      if (Number.isNaN(d.getTime())) return iso;
      return d.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
    } catch {
      return iso;
    }
  }

  function formatNum(n) {
    const num = Number(n) || 0;
    if (num >= 1000000) return (num / 1000000).toFixed(1) + 'M';
    if (num >= 1000) return (num / 1000).toFixed(1) + 'K';
    return String(num);
  }
});

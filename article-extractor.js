// ============================================
// TwReplyExport Pro v3.0 — Universal Article Extractor
// Extracts full structured articles from ANY webpage
// (Substack, Medium, Blogs, Wikipedia, Docs, News)
// AND X/Twitter Long-Form Articles, capturing title,
// author, cover image, headings, paragraphs, quotes,
// code, lists, tables, figures, and all references.
// ============================================

(() => {
  if (window.__twArticleExtractorRegistered) {
    return;
  }
  window.__twArticleExtractorRegistered = true;

  chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
    if (msg.action === 'extractArticle') {
      extractCurrentPageArticle()
        .then((article) => sendResponse({ ok: true, article }))
        .catch((err) => sendResponse({ ok: false, error: err.message || 'Failed to extract article' }));
      return true;
    }
    return false;
  });

  async function extractCurrentPageArticle() {
    // 1. Check if this is an X/Twitter Long-Form Article
    const isXDomain = /(^|\.)(x\.com|twitter\.com)$/i.test(window.location.hostname);
    if (isXDomain) {
      await waitForXArticleOrTweet();
      const xArticleEl =
        document.querySelector('[data-testid="twitterArticleReadView"]') ||
        document.querySelector('[data-testid="twitterArticleRichTextView"]');
      if (xArticleEl) {
        return extractXLongFormArticle(xArticleEl);
      }
      // Fallback: if user is on an X thread/status page and clicked Extract Article, extract author posts as article
      const tweetArticles = Array.from(document.querySelectorAll('article[data-testid="tweet"]'));
      if (tweetArticles.length > 0) {
        return extractXThreadAsArticle(tweetArticles);
      }
    }

    // 2. General Web Article Extraction
    return extractWebArticle();
  }

  // ============================================
  // A. X/Twitter Long-Form Article Extractor
  // ============================================
  function extractXLongFormArticle(articleRoot) {
    const titleEl =
      document.querySelector('[data-testid="twitter-article-title"]') ||
      articleRoot.querySelector('h1');
    const title = cleanWhitespace(titleEl ? titleEl.textContent : '') || cleanDocTitle(document.title);

    // Author info
    let authorName = '';
    let authorHandle = '';
    let authorUrl = '';
    let authorAvatar = '';
    const userBlock = document.querySelector('[data-testid="User-Name"]');
    if (userBlock) {
      const links = Array.from(userBlock.querySelectorAll('a[href]'));
      for (const a of links) {
        const txt = a.textContent.trim();
        const href = a.getAttribute('href') || '';
        if (txt.startsWith('@')) {
          authorHandle = txt;
          authorUrl = `https://x.com${href}`;
        } else if (!authorName && href.startsWith('/') && !href.includes('/status/')) {
          authorName = txt;
        }
      }
    }
    const avatarImg = document.querySelector('article img[src*="profile_images"], [data-testid="UserAvatar-Container-unknown"] img');
    if (avatarImg) authorAvatar = avatarImg.src;

    const timeEl = document.querySelector('time');
    const publishedAt = timeEl ? (timeEl.getAttribute('datetime') || timeEl.textContent.trim()) : '';

    // Cover image (often right above or at top of twitterArticleReadView)
    let coverImage = null;
    const coverCandidate = document.querySelector('[data-testid="twitterArticleReadView"] img[src*="pbs.twimg.com/media/"], [data-testid="tweetPhoto"] img[src*="pbs.twimg.com/media/"]');
    if (coverCandidate) {
      const coverUrl = upgradeXMediaUrl(coverCandidate.src);
      coverImage = {
        url: coverUrl,
        alt: cleanAlt(coverCandidate.getAttribute('alt')),
        caption: cleanAlt(coverCandidate.getAttribute('alt'))
      };
    }

    const blocks = [];
    const seenTexts = new Set();
    const seenImgs = new Set(coverImage ? [coverImage.url.split('?')[0]] : []);
    const rawLinks = [];

    const walkXNodes = (root) => {
      const nodes = root.querySelectorAll('h1, h2, h3, h4, blockquote, pre, ul, ol, [data-block="true"], [data-testid="tweetPhoto"] img, img[src*="pbs.twimg.com/media/"]');
      for (const el of nodes) {
        if (el.closest('[data-testid="User-Name"]')) continue;
        if (titleEl && (el === titleEl || titleEl.contains(el))) continue;

        const tag = el.tagName.toUpperCase();

        if (tag === 'IMG') {
          const src = el.src || el.getAttribute('src') || '';
          if (!src || src.includes('profile_images') || src.includes('/emoji/')) continue;
          const base = src.split('?')[0];
          if (seenImgs.has(base)) continue;
          seenImgs.add(base);
          const url = upgradeXMediaUrl(src);
          const alt = cleanAlt(el.getAttribute('alt'));
          blocks.push({ type: 'image', url, origUrl: upgradeXMediaUrl(src, 'orig'), alt, caption: alt });
          continue;
        }

        if (tag === 'H1' || tag === 'H2' || tag === 'H3' || tag === 'H4') {
          if (el.closest('blockquote, ul, ol, pre')) continue;
          const txt = cleanWhitespace(el.textContent);
          if (txt && !seenTexts.has('H:' + txt)) {
            seenTexts.add('H:' + txt);
            blocks.push({ type: 'heading', level: Math.min(3, parseInt(tag[1], 10) || 2), text: txt });
          }
          continue;
        }

        if (tag === 'BLOCKQUOTE') {
          const { text, links } = extractInlineTextAndLinks(el);
          if (text && !seenTexts.has('Q:' + text)) {
            seenTexts.add('Q:' + text);
            rawLinks.push(...links);
            blocks.push({ type: 'blockquote', text, links });
          }
          continue;
        }

        if (tag === 'PRE') {
          const txt = el.textContent.replace(/\r\n/g, '\n').trim();
          if (txt && !seenTexts.has('C:' + txt)) {
            seenTexts.add('C:' + txt);
            blocks.push({ type: 'code', language: '', text: txt });
          }
          continue;
        }

        if (tag === 'UL' || tag === 'OL') {
          if (el.closest('ul, ol') && el.parentElement.closest('ul, ol')) continue;
          const items = Array.from(el.querySelectorAll(':scope > li')).map((li) => {
            const res = extractInlineTextAndLinks(li);
            rawLinks.push(...res.links);
            return res;
          }).filter((it) => it.text);
          if (items.length > 0) {
            blocks.push({ type: 'list', ordered: tag === 'OL', items: items.map((i) => i.text), links: items.flatMap((i) => i.links) });
          }
          continue;
        }

        // Draft.js / generic text block
        if (el.hasAttribute('data-block')) {
          if (el.closest('blockquote, pre, ul, ol, h1, h2, h3, h4')) continue;
          const { text, links } = extractInlineTextAndLinks(el);
          if (text && !seenTexts.has('P:' + text)) {
            seenTexts.add('P:' + text);
            rawLinks.push(...links);
            blocks.push({ type: 'paragraph', text, links });
          }
        }
      }
    };

    walkXNodes(articleRoot);

    // Fallback if Draft.js blocks weren't matched
    if (blocks.length === 0) {
      const paras = articleRoot.innerText.split(/\n{2,}/).map((p) => p.trim()).filter(Boolean);
      for (const p of paras) {
        if (p !== title) blocks.push({ type: 'paragraph', text: p, links: [] });
      }
    }

    return finalizeExtractedArticle({
      sourceType: 'x-article',
      url: window.location.href,
      title,
      subtitle: '',
      authorName: authorName || authorHandle || 'X Author',
      authorHandle,
      authorUrl,
      authorAvatar,
      siteName: 'X (Twitter) Article',
      publishedAt,
      coverImage,
      blocks,
      explicitReferences: [],
      collectedLinks: rawLinks
    });
  }

  function extractXThreadAsArticle(tweetArticles) {
    // Capture author thread from current DOM as structured blocks
    const first = tweetArticles[0];
    const userBlock = first.querySelector('[data-testid="User-Name"]');
    let authorName = '';
    let authorHandle = '';
    let authorUrl = '';
    if (userBlock) {
      const links = Array.from(userBlock.querySelectorAll('a[href]'));
      for (const a of links) {
        const txt = a.textContent.trim();
        const href = a.getAttribute('href') || '';
        if (txt.startsWith('@')) {
          authorHandle = txt;
          authorUrl = `https://x.com${href}`;
        } else if (!authorName && href.startsWith('/') && !href.includes('/status/')) {
          authorName = txt;
        }
      }
    }

    const blocks = [];
    const collectedLinks = [];
    let title = '';
    let coverImage = null;
    const seenImg = new Set();

    for (let i = 0; i < tweetArticles.length; i++) {
      const art = tweetArticles[i];
      const uBlock = art.querySelector('[data-testid="User-Name"]');
      let artHandle = '';
      if (uBlock) {
        const handleEl = Array.from(uBlock.querySelectorAll('a, span')).find((el) => /^@[A-Za-z0-9_]+$/.test(el.textContent.trim()));
        if (handleEl) artHandle = handleEl.textContent.trim();
      }
      if (i > 0 && authorHandle && artHandle && artHandle.toLowerCase() !== authorHandle.toLowerCase()) {
        break; // stop at first non-author reply
      }

      const textEl = art.querySelector('[data-testid="tweetText"]');
      if (textEl) {
        const { text, links } = extractInlineTextAndLinks(textEl);
        if (text) {
          if (!title) {
            title = text.split('\n')[0].replace(/^\d+\/\d*\s*/, '').slice(0, 90);
          }
          collectedLinks.push(...links);
          blocks.push({ type: 'paragraph', text, links });
        }
      }

      const imgs = art.querySelectorAll('[data-testid="tweetPhoto"] img, img[src*="pbs.twimg.com/media/"]');
      for (const img of imgs) {
        const src = img.src || '';
        if (!src || src.includes('profile_images') || src.includes('/emoji/')) continue;
        const key = src.split('?')[0];
        if (seenImg.has(key)) continue;
        seenImg.add(key);
        const url = upgradeXMediaUrl(src);
        const alt = cleanAlt(img.getAttribute('alt'));
        if (!coverImage) coverImage = { url, alt, caption: alt };
        blocks.push({ type: 'image', url, origUrl: upgradeXMediaUrl(src, 'orig'), alt, caption: alt });
      }
    }

    const timeEl = first.querySelector('time');
    return finalizeExtractedArticle({
      sourceType: 'x-thread',
      url: window.location.href,
      title: title || cleanDocTitle(document.title),
      subtitle: '',
      authorName: authorName || authorHandle || 'X Author',
      authorHandle,
      authorUrl,
      authorAvatar: '',
      siteName: 'X (Twitter)',
      publishedAt: timeEl ? (timeEl.getAttribute('datetime') || '') : '',
      coverImage,
      blocks,
      explicitReferences: [],
      collectedLinks
    });
  }

  // ============================================
  // B. Universal Web Article Extractor
  // ============================================
  function extractWebArticle() {
    const meta = extractPageMetadata();
    const contentRoot = findMainContentContainer();

    if (!contentRoot) {
      throw new Error('Could not detect a readable article body on this page.');
    }

    // Clone so we never disturb the live page
    const clone = contentRoot.cloneNode(true);
    stripNoiseElements(clone, meta.title);

    const blocks = [];
    const collectedLinks = [];
    const explicitReferences = [];
    const seenImageUrls = new Set();

    // Parse blocks in reading order
    parseElementIntoBlocks(clone, blocks, collectedLinks, explicitReferences, seenImageUrls);

    // If cover image wasn't found via og:image, promote the first substantive figure
    let coverImage = meta.coverImage;
    if (!coverImage) {
      const firstImg = blocks.find((b) => b.type === 'image');
      if (firstImg) {
        coverImage = { url: firstImg.url, alt: firstImg.alt, caption: firstImg.caption };
      }
    }

    return finalizeExtractedArticle({
      sourceType: 'web-article',
      url: meta.canonicalUrl || window.location.href,
      title: meta.title || cleanDocTitle(document.title),
      subtitle: meta.subtitle,
      authorName: meta.authorName,
      authorHandle: '',
      authorUrl: meta.authorUrl,
      authorAvatar: '',
      siteName: meta.siteName,
      publishedAt: meta.publishedAt,
      coverImage,
      blocks,
      explicitReferences,
      collectedLinks
    });
  }

  function extractPageMetadata() {
    const jsonLd = parseJsonLdArticle();
    const getMeta = (names) => {
      for (const n of names) {
        const el =
          document.querySelector(`meta[property="${n}"]`) ||
          document.querySelector(`meta[name="${n}"]`);
        const val = el ? (el.getAttribute('content') || '').trim() : '';
        if (val) return val;
      }
      return '';
    };

    const h1 = document.querySelector('article h1, main h1, h1');
    const h1Text = h1 ? cleanWhitespace(h1.textContent) : '';

    const title =
      jsonLd.headline ||
      (h1Text && h1Text.length >= 6 && h1Text.length <= 180 ? h1Text : '') ||
      getMeta(['og:title', 'twitter:title']) ||
      cleanDocTitle(document.title);

    // Subtitle: look for Substack/Medium subtitle right after H1 or meta description
    let subtitle = '';
    const subtitleEl = document.querySelector('.subtitle, [class*="subtitle"], article header p, header h2');
    if (subtitleEl) {
      const st = cleanWhitespace(subtitleEl.textContent);
      if (st && st.length > 10 && st.length < 260 && st !== title) {
        subtitle = st;
      }
    }
    if (!subtitle) {
      const desc = jsonLd.description || getMeta(['og:description', 'description', 'twitter:description']);
      if (desc && desc !== title && desc.length < 300) subtitle = desc;
    }

    const authorName =
      jsonLd.authorName ||
      getMeta(['author', 'article:author', 'parsely-author', 'dc.creator']) ||
      cleanWhitespace(document.querySelector('[rel="author"], .author-name, [class*="byline"] a, [itemprop="author"]')?.textContent || '') ||
      'Unknown Author';

    const authorLinkEl = document.querySelector('[rel="author"], [itemprop="author"] a');
    const authorUrl = authorLinkEl ? resolveAbsoluteUrl(authorLinkEl.getAttribute('href')) : '';

    const siteName =
      jsonLd.publisherName ||
      getMeta(['og:site_name', 'application-name']) ||
      window.location.hostname.replace(/^www\./, '');

    const publishedAt =
      jsonLd.datePublished ||
      getMeta(['article:published_time', 'og:updated_time', 'publish-date', 'date']) ||
      document.querySelector('article time[datetime], time[datetime]')?.getAttribute('datetime') ||
      '';

    const rawCover =
      jsonLd.imageUrl ||
      getMeta(['og:image', 'twitter:image', 'twitter:image:src']);
    const coverUrl = rawCover ? resolveAbsoluteUrl(rawCover) : '';
    const coverImage = coverUrl ? { url: coverUrl, alt: title, caption: '' } : null;

    const canonicalEl = document.querySelector('link[rel="canonical"]');
    const canonicalUrl = canonicalEl ? resolveAbsoluteUrl(canonicalEl.getAttribute('href')) : window.location.href;

    return { title, subtitle, authorName, authorUrl, siteName, publishedAt, coverImage, canonicalUrl };
  }

  function parseJsonLdArticle() {
    const out = { headline: '', description: '', authorName: '', publisherName: '', datePublished: '', imageUrl: '' };
    const scripts = document.querySelectorAll('script[type="application/ld+json"]');
    for (const s of scripts) {
      try {
        const data = JSON.parse(s.textContent);
        const items = Array.isArray(data) ? data : (Array.isArray(data['@graph']) ? data['@graph'] : [data]);
        for (const item of items) {
          if (!item || typeof item !== 'object') continue;
          const type = String(item['@type'] || '');
          if (/Article|BlogPosting|NewsArticle|ScholarlyArticle|TechArticle|WebPage/i.test(type)) {
            if (!out.headline && item.headline) out.headline = cleanWhitespace(item.headline);
            if (!out.description && item.description) out.description = cleanWhitespace(item.description);
            if (!out.datePublished && item.datePublished) out.datePublished = String(item.datePublished);
            if (!out.authorName && item.author) {
              const a = Array.isArray(item.author) ? item.author[0] : item.author;
              out.authorName = typeof a === 'string' ? a : (a?.name || '');
            }
            if (!out.publisherName && item.publisher?.name) {
              out.publisherName = item.publisher.name;
            }
            if (!out.imageUrl && item.image) {
              const img = Array.isArray(item.image) ? item.image[0] : item.image;
              out.imageUrl = typeof img === 'string' ? img : (img?.url || '');
            }
          }
        }
      } catch {}
    }
    return out;
  }

  function findMainContentContainer() {
    // High-confidence platform selectors first
    const prioritySelectors = [
      '.available-content',                 // Substack
      '#mw-content-text .mw-parser-output', // Wikipedia
      '[itemprop="articleBody"]',
      '.markdown-body',                     // GitHub / Docs
      '.post-content',
      '.entry-content',
      '.article-content',
      '.article-body',
      '.story-body',
      'article'
    ];

    let bestEl = null;
    let bestScore = -1;

    const scoreElement = (el) => {
      if (!el) return -1;
      const clsId = `${el.className || ''} ${el.id || ''}`.toLowerCase();
      if (/sidebar|comment|footer|header|nav|menu|cookie|modal|popup|related|promo/.test(clsId)) {
        return -50;
      }
      const paragraphs = el.querySelectorAll('p');
      let score = 0;
      paragraphs.forEach((p) => {
        const len = (p.textContent || '').trim().length;
        if (len >= 35) {
          score += len;
          score += (p.textContent.match(/[,.;:]/g) || []).length * 8;
        }
      });
      // Bonus for headings & figures inside container
      score += el.querySelectorAll('h2, h3, pre, blockquote, figure').length * 60;
      // Slight penalty for heavy link lists (navigation menus)
      const linkTextLen = Array.from(el.querySelectorAll('a')).reduce((s, a) => s + (a.textContent || '').length, 0);
      const totalLen = Math.max(1, (el.textContent || '').length);
      const linkDensity = linkTextLen / totalLen;
      if (linkDensity > 0.55) score *= 0.4;
      return score;
    };

    for (const sel of prioritySelectors) {
      const candidates = document.querySelectorAll(sel);
      for (const el of candidates) {
        const sc = scoreElement(el);
        if (sc > bestScore) {
          bestScore = sc;
          bestEl = el;
        }
      }
      if (bestScore >= 1200) break;
    }

    // Broad fallback: score main / [role="main"] / all divs/sections
    if (!bestEl || bestScore < 400) {
      const broad = document.querySelectorAll('main, [role="main"], section, div');
      for (const el of broad) {
        if (el.querySelectorAll('p').length < 3) continue;
        const sc = scoreElement(el);
        if (sc > bestScore) {
          bestScore = sc;
          bestEl = el;
        }
      }
    }

    return bestEl || document.querySelector('main') || document.body;
  }

  function stripNoiseElements(root, title) {
    const removeSelectors = [
      'script', 'style', 'noscript', 'template', 'iframe[src*="ads"]',
      'nav', 'footer', 'aside', '[role="navigation"]', '[role="banner"]', '[role="complementary"]',
      '.sidebar', '.comments', '#comments', '.comment-section', '.related-posts', '.recommended',
      '.share-buttons', '.social-share', '.newsletter-signup', '.subscribe-widget', '.subscription-widget',
      '.cookie-banner', '.ad-container', '.advertisement', '.promo', '.paywall', '.mw-editsection',
      '.toc', '#toc', '.breadcrumbs', '.post-meta', '.author-bio-card', '.print-hidden', '[aria-hidden="true"]'
    ];

    for (const sel of removeSelectors) {
      try {
        root.querySelectorAll(sel).forEach((el) => el.remove());
      } catch {}
    }

    // Remove duplicate H1 matching the article title at the very top
    const firstH1 = root.querySelector('h1');
    if (firstH1 && title && cleanWhitespace(firstH1.textContent).toLowerCase() === title.toLowerCase()) {
      firstH1.remove();
    }
  }

  function parseElementIntoBlocks(root, blocks, collectedLinks, explicitReferences, seenImageUrls) {
    let inReferencesSection = false;

    const visit = (node) => {
      if (!node) return;
      if (node.nodeType === Node.TEXT_NODE) {
        const txt = cleanWhitespace(node.nodeValue);
        if (txt && txt.length >= 25 && !inReferencesSection) {
          blocks.push({ type: 'paragraph', text: txt, links: [] });
        }
        return;
      }
      if (node.nodeType !== Node.ELEMENT_NODE) return;

      const tag = node.tagName.toUpperCase();

      // Skip invisible elements
      if (node.style && (node.style.display === 'none' || node.style.visibility === 'hidden')) return;

      // Headings
      if (/^H[1-6]$/.test(tag)) {
        const txt = cleanWhitespace(node.textContent);
        if (!txt) return;
        const level = Math.min(4, Math.max(1, parseInt(tag[1], 10)));
        if (/^(references|bibliography|sources|citations|works cited|footnotes|further reading|notes)$/i.test(txt)) {
          inReferencesSection = true;
          return;
        }
        inReferencesSection = false;
        blocks.push({ type: 'heading', level, text: txt });
        return;
      }

      // Dedicated Wikipedia / Academic reference lists
      if (
        (node.classList?.contains('references') || node.classList?.contains('footnotes') || node.id === 'references') &&
        (tag === 'OL' || tag === 'UL' || tag === 'DIV')
      ) {
        extractExplicitRefsFromNode(node, explicitReferences);
        return;
      }

      if (inReferencesSection && (tag === 'OL' || tag === 'UL' || tag === 'P' || tag === 'DIV')) {
        extractExplicitRefsFromNode(node, explicitReferences);
        return;
      }

      // Figures & Images
      if (tag === 'FIGURE') {
        const img = node.querySelector('img');
        const capEl = node.querySelector('figcaption');
        const caption = capEl ? cleanWhitespace(capEl.textContent) : '';
        if (img) {
          pushImageBlock(img, caption, blocks, seenImageUrls);
          return;
        }
      }

      if (tag === 'PICTURE') {
        const img = node.querySelector('img');
        if (img) {
          pushImageBlock(img, '', blocks, seenImageUrls);
          return;
        }
      }

      if (tag === 'IMG') {
        pushImageBlock(node, '', blocks, seenImageUrls);
        return;
      }

      // Code Blocks
      if (tag === 'PRE') {
        const codeEl = node.querySelector('code');
        const classStr = `${node.className || ''} ${codeEl?.className || ''}`;
        const langMatch = classStr.match(/language-([a-zA-Z0-9_+-]+)/);
        const text = (codeEl || node).textContent.replace(/\r\n/g, '\n').trim();
        if (text) {
          blocks.push({ type: 'code', language: langMatch ? langMatch[1] : '', text });
        }
        return;
      }

      // Blockquotes
      if (tag === 'BLOCKQUOTE') {
        const { text, links } = extractInlineTextAndLinks(node);
        if (text) {
          collectedLinks.push(...links);
          blocks.push({ type: 'blockquote', text, links });
        }
        return;
      }

      // Lists
      if (tag === 'UL' || tag === 'OL') {
        const items = [];
        const listLinks = [];
        const directLis = Array.from(node.children).filter((c) => c.tagName.toUpperCase() === 'LI');
        for (const li of directLis) {
          const { text, links } = extractInlineTextAndLinks(li);
          if (text) {
            items.push(text);
            listLinks.push(...links);
          }
        }
        if (items.length > 0) {
          collectedLinks.push(...listLinks);
          blocks.push({ type: 'list', ordered: tag === 'OL', items, links: listLinks });
        }
        return;
      }

      // Tables
      if (tag === 'TABLE') {
        const tbl = extractTableBlock(node);
        if (tbl) blocks.push(tbl);
        return;
      }

      // Horizontal Rule
      if (tag === 'HR') {
        blocks.push({ type: 'hr' });
        return;
      }

      // Paragraphs (may contain an inline image too!)
      if (tag === 'P') {
        const nestedImgs = Array.from(node.querySelectorAll('img'));
        const { text, links } = extractInlineTextAndLinks(node);
        if (text) {
          collectedLinks.push(...links);
          blocks.push({ type: 'paragraph', text, links });
        }
        for (const img of nestedImgs) {
          pushImageBlock(img, '', blocks, seenImageUrls);
        }
        return;
      }

      // Recurse into wrapper containers (div, section, main, article, span, etc.)
      for (const child of node.childNodes) {
        visit(child);
      }
    };

    for (const child of root.childNodes) {
      visit(child);
    }
  }

  function extractExplicitRefsFromNode(node, explicitReferences) {
    const items = node.tagName.toUpperCase() === 'P' ? [node] : Array.from(node.querySelectorAll('li, p'));
    for (const item of items) {
      const text = cleanWhitespace(item.textContent).replace(/^\[\d+\]\s*/, '').replace(/^\^\s*/, '');
      const a = item.querySelector('a[href^="http"]');
      const url = a ? resolveAbsoluteUrl(a.getAttribute('href')) : '';
      if (text || url) {
        explicitReferences.push({
          title: text || url,
          url: url || '',
          domain: url ? safeDomain(url) : 'Citation'
        });
      }
    }
  }

  function pushImageBlock(img, explicitCaption, blocks, seenImageUrls) {
    const url = pickBestImageUrl(img);
    if (!url || url.startsWith('data:image/svg') || url.includes('1x1') || url.includes('spacer')) return;

    // Skip tiny UI icons / avatars
    const attrW = parseInt(img.getAttribute('width') || '0', 10);
    const attrH = parseInt(img.getAttribute('height') || '0', 10);
    const natW = img.naturalWidth || attrW;
    const natH = img.naturalHeight || attrH;
    if ((natW > 0 && natW < 45) || (natH > 0 && natH < 45)) return;
    if (/avatar|icon|logo|emoji|badge|button/i.test(`${img.className || ''} ${url}`) && natW < 120) return;

    const dedupKey = url.split('?')[0];
    if (seenImageUrls.has(dedupKey)) return;
    seenImageUrls.add(dedupKey);

    const alt = cleanAlt(img.getAttribute('alt'));
    const caption = explicitCaption || alt || '';

    blocks.push({
      type: 'image',
      url,
      origUrl: url,
      alt,
      caption,
      width: natW || 0,
      height: natH || 0
    });
  }

  function pickBestImageUrl(img) {
    // Check <picture> <source srcset>
    const picture = img.closest('picture');
    let srcset = img.getAttribute('srcset') || img.getAttribute('data-srcset') || '';
    if (!srcset && picture) {
      const source = picture.querySelector('source[srcset]');
      if (source) srcset = source.getAttribute('srcset') || '';
    }
    if (srcset) {
      const candidates = srcset.split(',').map((part) => {
        const pieces = part.trim().split(/\s+/);
        const u = pieces[0];
        const w = parseInt(pieces[1] || '0', 10) || 0;
        return { u, w };
      }).filter((c) => c.u);
      candidates.sort((a, b) => b.w - a.w);
      if (candidates[0]?.u) {
        return resolveAbsoluteUrl(candidates[0].u);
      }
    }

    const raw =
      img.getAttribute('data-original') ||
      img.getAttribute('data-src') ||
      img.getAttribute('data-lazy-src') ||
      img.getAttribute('src') ||
      img.currentSrc ||
      '';

    if (!raw || raw.startsWith('data:')) return raw;
    return resolveAbsoluteUrl(raw);
  }

  function extractTableBlock(table) {
    const rows = Array.from(table.querySelectorAll('tr')).map((tr) =>
      Array.from(tr.querySelectorAll('th, td')).map((cell) => cleanWhitespace(cell.textContent))
    ).filter((r) => r.some(Boolean));
    if (rows.length === 0) return null;
    const hasHeader = Boolean(table.querySelector('thead th, tr:first-child th'));
    const headers = hasHeader ? rows[0] : rows[0].map((_, i) => `Col ${i + 1}`);
    const bodyRows = hasHeader ? rows.slice(1) : rows;
    if (bodyRows.length === 0) return null;
    return { type: 'table', headers, rows: bodyRows };
  }

  function extractInlineTextAndLinks(root) {
    const links = [];

    const walk = (node) => {
      if (!node) return '';
      if (node.nodeType === Node.TEXT_NODE) return node.nodeValue || '';
      if (node.nodeType !== Node.ELEMENT_NODE) return '';

      const tag = node.tagName.toUpperCase();
      if (tag === 'BR') return '\n';
      if (tag === 'SCRIPT' || tag === 'STYLE') return '';
      if (tag === 'IMG') return node.getAttribute('alt') || '';
      if (tag === 'SUP' && /^\[\d+\]$/.test(node.textContent.trim())) {
        return ` ${node.textContent.trim()}`;
      }

      if (tag === 'A') {
        const href = node.getAttribute('href') || '';
        const txt = Array.from(node.childNodes).map(walk).join('').trim();
        if (href && !href.startsWith('#') && !href.startsWith('javascript:')) {
          const absUrl = resolveAbsoluteUrl(href);
          if (absUrl && /^https?:\/\//i.test(absUrl)) {
            links.push({ url: absUrl, title: txt || safeDomain(absUrl), domain: safeDomain(absUrl) });
          }
        }
        return txt;
      }

      let out = '';
      for (const child of node.childNodes) {
        out += walk(child);
      }
      if (tag === 'P' || tag === 'DIV') return out ? `${out}\n` : '';
      return out;
    };

    const text = walk(root)
      .replace(/\r\n/g, '\n')
      .replace(/[ \t]+/g, ' ')
      .replace(/ *\n */g, '\n')
      .replace(/\n{3,}/g, '\n\n')
      .trim();

    return { text, links };
  }

  // --- Finalize Article Payload ---
  function finalizeExtractedArticle(raw) {
    const wordCount = raw.blocks.reduce((sum, b) => {
      if (b.text) return sum + b.text.split(/\s+/).filter(Boolean).length;
      if (b.items) return sum + b.items.join(' ').split(/\s+/).filter(Boolean).length;
      return sum;
    }, 0);

    // Deduplicate references preserving appearance order
    const refMap = new Map();
    const addRef = (ref) => {
      if (!ref || (!ref.url && !ref.title)) return;
      const key = ref.url || ref.title;
      if (refMap.has(key)) return;
      // Ignore pure self-anchor or internal navigation noise
      if (ref.url && ref.url.split('#')[0] === raw.url.split('#')[0]) return;
      refMap.set(key, {
        title: ref.title || ref.domain || ref.url,
        url: ref.url || '',
        domain: ref.domain || (ref.url ? safeDomain(ref.url) : 'Citation')
      });
    };

    for (const r of raw.explicitReferences || []) addRef(r);
    for (const l of raw.collectedLinks || []) addRef(l);

    return {
      id: `article_${hashCode(raw.url || raw.title)}`,
      sourceType: raw.sourceType,
      url: raw.url,
      title: raw.title,
      subtitle: raw.subtitle || '',
      authorName: raw.authorName || 'Unknown Author',
      authorHandle: raw.authorHandle || '',
      authorUrl: raw.authorUrl || '',
      authorAvatar: raw.authorAvatar || '',
      siteName: raw.siteName || '',
      publishedAt: raw.publishedAt || '',
      extractedAt: new Date().toISOString(),
      coverImage: raw.coverImage || null,
      wordCount,
      readingTimeMin: Math.max(1, Math.ceil(wordCount / 210)),
      blocks: raw.blocks,
      references: Array.from(refMap.values())
    };
  }

  // --- Helpers ---
  function resolveAbsoluteUrl(href) {
    if (!href) return '';
    try {
      return new URL(href, document.baseURI).href;
    } catch {
      return href;
    }
  }

  function safeDomain(url) {
    try {
      return new URL(url).hostname.replace(/^www\./, '');
    } catch {
      return '';
    }
  }

  function upgradeXMediaUrl(url, size = 'large') {
    try {
      const u = new URL(url);
      if (u.hostname.includes('pbs.twimg.com') && u.pathname.includes('/media/')) {
        u.searchParams.set('name', size);
        if (!u.searchParams.get('format')) u.searchParams.set('format', 'jpg');
        return u.toString();
      }
      return url;
    } catch {
      return url;
    }
  }

  function cleanWhitespace(str) {
    return String(str || '').replace(/\s+/g, ' ').trim();
  }

  function cleanAlt(alt) {
    const s = cleanWhitespace(alt);
    if (!s || /^(image|photo|picture|img|graphic)$/i.test(s)) return '';
    return s;
  }

  function cleanDocTitle(title) {
    return cleanWhitespace(title).replace(/\s*[|–—-]\s*[^|–—-]{2,40}$/, '').trim() || cleanWhitespace(title);
  }

  function hashCode(str) {
    let h = 0;
    for (let i = 0; i < str.length; i++) {
      h = ((h << 5) - h) + str.charCodeAt(i);
      h |= 0;
    }
    return Math.abs(h).toString(36);
  }

  async function waitForXArticleOrTweet() {
    for (let i = 0; i < 18; i++) {
      if (
        document.querySelector('[data-testid="twitterArticleReadView"]') ||
        document.querySelector('[data-testid="twitterArticleRichTextView"]') ||
        document.querySelector('article[data-testid="tweet"]')
      ) {
        return;
      }
      await new Promise((r) => setTimeout(r, 350));
    }
  }
})();

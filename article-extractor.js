// ============================================
// TwReplyExport Pro v3.1 — Clean Universal Article Extractor
// Extracts structured articles from X/Twitter Long-Form
// Articles AND any webpage (Substack, Medium, Wikipedia,
// Blogs, Docs, News).
//
// Image Hygiene Guarantee:
//   - ONLY the article founder's portrait goes to authorAvatar.
//   - Logged-in viewer avatars, affiliate/org badges (e.g. X
//     Verified Org squares), nav icons, and reply avatars are
//     strictly excluded from body blocks & figures.
//   - Cover image is captured once and never duplicated in Ch. 1.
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
    const isXDomain = /(^|\.)(x\.com|twitter\.com)$/i.test(window.location.hostname);
    if (isXDomain) {
      await waitForXArticleOrTweet();
      const xArticleEl = findXLongFormArticleRoot();
      if (xArticleEl) {
        return extractXLongFormArticle(xArticleEl);
      }
      const tweetArticles = Array.from(document.querySelectorAll('article[data-testid="tweet"]'));
      if (tweetArticles.length > 0) {
        return extractXThreadAsArticle(tweetArticles);
      }
    }

    return extractWebArticle();
  }

  // ============================================
  // A. X/Twitter Long-Form Article Extractor
  // ============================================
  function findXLongFormArticleRoot() {
    const direct =
      document.querySelector('[data-testid="twitterArticleReadView"]') ||
      document.querySelector('[data-testid="twitterArticleRichTextView"]') ||
      document.querySelector('[data-testid="longformRichTextComponent"]');
    if (direct) return direct;

    // On /article/ URLs or embedded X articles with a twitter-article-title
    const titleNode = document.querySelector('[data-testid="twitter-article-title"]');
    if (titleNode) {
      return (
        titleNode.closest('article') ||
        titleNode.closest('[data-testid="primaryColumn"]') ||
        titleNode.parentElement
      );
    }

    if (/\/articles?\//i.test(window.location.pathname)) {
      const primary = document.querySelector('[data-testid="primaryColumn"]');
      const art = primary?.querySelector('article') || document.querySelector('article');
      if (art) return art;
      if (primary) return primary;
    }

    return null;
  }

  const X_RESERVED_PATHS = new Set([
    'i', 'home', 'explore', 'notifications', 'messages', 'search', 'settings',
    'compose', 'intent', 'hashtag', 'lists', 'bookmarks', 'communities', 'tos',
    'privacy', 'about', 'jobs', 'login', 'logout', 'signup', 'articles', 'article'
  ]);

  function extractHandleFromUrl(url) {
    if (!url) return '';
    try {
      const u = new URL(url, 'https://x.com');
      const host = u.hostname.replace(/^www\./, '').toLowerCase();
      const segs = u.pathname.split('/').filter(Boolean);
      if (/(^|\.)(x\.com|twitter\.com)$/.test(host) && segs.length > 0) {
        const candidate = segs[0].replace(/^@/, '');
        if (/^[A-Za-z0-9_]{1,30}$/.test(candidate) && !X_RESERVED_PATHS.has(candidate.toLowerCase())) {
          return `@${candidate}`;
        }
      }
      if (segs.length > 0 && /^@[A-Za-z0-9_.-]{1,40}$/.test(segs[0])) {
        return segs[0];
      }
    } catch { }
    return '';
  }

  function extractAvatarUrlFromNode(node) {
    if (!node) return '';
    if (node.tagName && node.tagName.toUpperCase() === 'IMG') {
      const src = node.currentSrc || node.src || node.getAttribute('src') || '';
      if (src && /profile_images/i.test(src)) return upgradeXAvatarUrl(src);
    }
    const img = node.querySelector ? node.querySelector('img[src*="profile_images"]') : null;
    if (img) {
      const src = img.currentSrc || img.src || img.getAttribute('src') || '';
      if (src && /profile_images/i.test(src)) return upgradeXAvatarUrl(src);
    }
    // X React Native Web also renders avatars via inline background-image on a div
    const bgEl = node.querySelector ? node.querySelector('[style*="profile_images"]') : null;
    const targetEl = bgEl || (node.getAttribute && /profile_images/i.test(node.getAttribute('style') || '') ? node : null);
    if (targetEl) {
      const style = targetEl.getAttribute('style') || '';
      const m = style.match(/url\(["']?(https?:\/\/[^"')]+profile_images[^"')]+)["']?\)/i);
      if (m && m[1]) return upgradeXAvatarUrl(m[1]);
    }
    return '';
  }

  function getLoggedInViewerIdentity() {
    let viewerHandle = '';
    let viewerAvatarKey = '';
    const switcher = document.querySelector('[data-testid="SideNav_AccountSwitcher_Button"]');
    if (switcher) {
      const handleSpan = Array.from(switcher.querySelectorAll('span')).find((s) =>
        /^@[A-Za-z0-9_]{1,30}$/.test((s.textContent || '').trim())
      );
      if (handleSpan) viewerHandle = handleSpan.textContent.trim().toLowerCase();
      const avatarUrl = extractAvatarUrlFromNode(switcher);
      if (avatarUrl) viewerAvatarKey = normalizeImageKey(avatarUrl);
    }
    return { viewerHandle, viewerAvatarKey };
  }

  function extractXFounderInfo(scopeRoot) {
    // Scope to the primary column / focal article — NEVER left sidebar, right sidebar, or reply box!
    const primary = document.querySelector('[data-testid="primaryColumn"]') || document;
    const focalArticle =
      (scopeRoot && scopeRoot.closest && scopeRoot.closest('article')) ||
      primary.querySelector('article[data-testid="tweet"]') ||
      primary.querySelector('article') ||
      primary;

    const searchScopes = focalArticle === primary ? [primary] : [focalArticle, primary];
    const jsonLd = parseJsonLdArticle();
    const viewer = getLoggedInViewerIdentity();

    let authorName = '';
    let authorHandle = '';
    let authorUrl = '';
    let authorAvatar = '';

    // 1. Inspect [data-testid="User-Name"] in focalArticle first, then primaryColumn header
    for (const scope of searchScopes) {
      const userBlocks = Array.from(scope.querySelectorAll('[data-testid="User-Name"]')).filter(
        (ub) => !ub.closest('[data-testid="SideNav_AccountSwitcher_Button"], [data-testid="sidebarColumn"], [data-testid^="tweetTextarea"]')
      );
      for (const userBlock of userBlocks) {
        const links = Array.from(userBlock.querySelectorAll('a[href]'));
        for (const a of links) {
          // Skip affiliate badge links (they wrap an image with no text)
          if (a.querySelector('img') && !cleanWhitespace(a.textContent)) continue;
          const txt = cleanWhitespace(a.textContent);
          const href = a.getAttribute('href') || '';
          if (/^@[A-Za-z0-9_]{1,30}$/.test(txt)) {
            if (!authorHandle) {
              authorHandle = txt;
              authorUrl = `https://x.com/${txt.slice(1)}`;
            }
          } else if (!authorName && txt && href.startsWith('/') && !href.includes('/status/') && !href.includes('/article')) {
            const cleaned = sanitizeAuthorName(txt);
            if (cleaned) authorName = cleaned;
            if (!authorHandle) {
              const hFromLink = extractHandleFromUrl(`https://x.com${href}`);
              if (hFromLink) {
                authorHandle = hFromLink;
                authorUrl = `https://x.com/${hFromLink.slice(1)}`;
              }
            }
          }
        }
        if (!authorHandle) {
          const spanHandle = Array.from(userBlock.querySelectorAll('span')).find((s) =>
            /^@[A-Za-z0-9_]{1,30}$/.test((s.textContent || '').trim())
          );
          if (spanHandle) {
            authorHandle = spanHandle.textContent.trim();
            authorUrl = `https://x.com/${authorHandle.slice(1)}`;
          }
        }
        if (authorName || authorHandle) break;
      }
      if (authorName && authorHandle) break;
    }

    // 2. Fallback handle from URL, canonical, meta tags, and JSON-LD (SocialMediaPosting)
    if (!authorHandle) {
      const canonical = document.querySelector('link[rel="canonical"]')?.getAttribute('href') || '';
      const ogUrl = document.querySelector('meta[property="og:url"]')?.getAttribute('content') || '';
      const twCreator = document.querySelector('meta[name="twitter:creator"]')?.getAttribute('content') || '';
      const metaAuthor = document.querySelector('meta[property="article:author"], meta[name="author"]')?.getAttribute('content') || '';
      const handleCandidates = [
        extractHandleFromUrl(window.location.href),
        extractHandleFromUrl(canonical),
        extractHandleFromUrl(ogUrl),
        twCreator && /^@?[A-Za-z0-9_]{1,30}$/.test(twCreator.trim()) ? `@${twCreator.trim().replace(/^@/, '')}` : '',
        extractHandleFromUrl(metaAuthor),
        jsonLd.authorHandle
      ].filter(Boolean);
      if (handleCandidates.length > 0) {
        authorHandle = handleCandidates[0];
        authorUrl = `https://x.com/${authorHandle.slice(1)}`;
      }
    }

    // 2b. Fallback handle from focal UserAvatar-Container-<username> attribute (e.g. on /i/article/... URLs)
    if (!authorHandle) {
      for (const scope of searchScopes) {
        const containers = Array.from(scope.querySelectorAll('[data-testid^="UserAvatar-Container-"]'));
        for (const box of containers) {
          if (box.closest('[data-testid="User-Name"], [data-testid="SideNav_AccountSwitcher_Button"], [data-testid="sidebarColumn"], [data-testid^="tweetTextarea"]')) continue;
          const rawUser = (box.getAttribute('data-testid') || '').slice('UserAvatar-Container-'.length).trim();
          if (!rawUser || !/^[A-Za-z0-9_]{1,30}$/.test(rawUser)) continue;
          if (viewer.viewerHandle && `@${rawUser.toLowerCase()}` === viewer.viewerHandle) continue;
          authorHandle = `@${rawUser}`;
          authorUrl = `https://x.com/${rawUser}`;
          break;
        }
        if (authorHandle) break;
      }
    }

    // 3. Fallback display name from JSON-LD or document.title / og:title ("(2) Dan Koe on X: ...")
    if (!authorName && jsonLd.authorName) {
      authorName = jsonLd.authorName;
    }
    if (!authorName) {
      const titleSources = [
        document.title,
        document.querySelector('meta[property="og:title"]')?.getAttribute('content') || '',
        document.querySelector('meta[name="twitter:title"]')?.getAttribute('content') || ''
      ];
      for (const rawT of titleSources) {
        const cleanedTitle = cleanWhitespace(rawT).replace(/^\(\d+\+?\)\s*/, '');
        const docMatch = cleanedTitle.match(/^(.+?)\s+on\s+(?:X|Twitter)\s*:/i);
        if (docMatch && docMatch[1]) {
          const cand = sanitizeAuthorName(docMatch[1]);
          if (cand) {
            authorName = cand;
            break;
          }
        }
      }
    }

    // 4. If we know authorHandle, also look for a display-name link to /<handle> in primaryColumn
    if (!authorName && authorHandle) {
      const targetPath = `/${authorHandle.slice(1).toLowerCase()}`;
      const profileLinks = Array.from(primary.querySelectorAll('a[href]')).filter((a) => {
        if (a.closest('[data-testid="SideNav_AccountSwitcher_Button"], [data-testid="sidebarColumn"], [data-testid^="tweetTextarea"]')) return false;
        const href = (a.getAttribute('href') || '').split('?')[0].toLowerCase();
        return href === targetPath;
      });
      for (const a of profileLinks) {
        const txt = cleanWhitespace(a.textContent);
        if (txt && !txt.startsWith('@') && txt.length >= 2 && txt.length <= 60 && !/^(follow|following|subscribe|show more|view profile)$/i.test(txt)) {
          const cand = sanitizeAuthorName(txt);
          if (cand) {
            authorName = cand;
            break;
          }
        }
      }
    }

    // 5. Extract ONLY the founder's own profile picture (never viewer's pfp or affiliate badges!)
    const isFounderNotViewer = !viewer.viewerHandle || !authorHandle || viewer.viewerHandle !== authorHandle.toLowerCase();
    const acceptAvatarUrl = (url) => {
      if (!url || !/profile_images/i.test(url)) return false;
      if (isFounderNotViewer && viewer.viewerAvatarKey && normalizeImageKey(url) === viewer.viewerAvatarKey) {
        return false;
      }
      return true;
    };

    const handleLower = authorHandle ? authorHandle.slice(1).toLowerCase() : '';

    // 5a. Case-insensitive UserAvatar-Container-<handle> match (handles casing differences like TheDanKoe vs thedankoe!)
    if (handleLower) {
      for (const scope of searchScopes) {
        const containers = Array.from(scope.querySelectorAll('[data-testid^="UserAvatar-Container-"]'));
        for (const box of containers) {
          if (box.closest('[data-testid="SideNav_AccountSwitcher_Button"], [data-testid="sidebarColumn"], [data-testid^="tweetTextarea"]')) continue;
          const tid = (box.getAttribute('data-testid') || '').slice('UserAvatar-Container-'.length).toLowerCase();
          if (tid !== handleLower) continue;
          const url = extractAvatarUrlFromNode(box);
          if (acceptAvatarUrl(url)) {
            authorAvatar = url;
            break;
          }
        }
        if (authorAvatar) break;
      }
    }

    // 5b. Focal [data-testid="Tweet-User-Avatar"]
    if (!authorAvatar) {
      for (const scope of searchScopes) {
        const avatarBoxes = Array.from(scope.querySelectorAll('[data-testid="Tweet-User-Avatar"]'));
        for (const box of avatarBoxes) {
          if (box.closest('[data-testid="SideNav_AccountSwitcher_Button"], [data-testid="sidebarColumn"], [data-testid^="tweetTextarea"]')) continue;
          const url = extractAvatarUrlFromNode(box);
          if (acceptAvatarUrl(url)) {
            authorAvatar = url;
            break;
          }
        }
        if (authorAvatar) break;
      }
    }

    // 5c. Link to /<handle> containing a profile_images avatar (strictly outside User-Name affiliate badges!)
    if (!authorAvatar && handleLower) {
      const targetPath = `/${handleLower}`;
      for (const scope of searchScopes) {
        const links = Array.from(scope.querySelectorAll('a[href]'));
        for (const a of links) {
          if (a.closest('[data-testid="User-Name"], [data-testid="SideNav_AccountSwitcher_Button"], [data-testid="sidebarColumn"], [data-testid^="tweetTextarea"]')) continue;
          const href = (a.getAttribute('href') || '').split('?')[0].toLowerCase();
          if (href !== targetPath) continue;
          const url = extractAvatarUrlFromNode(a);
          if (acceptAvatarUrl(url)) {
            authorAvatar = url;
            break;
          }
        }
        if (authorAvatar) break;
      }
    }

    // 5d. JSON-LD SocialMediaPosting author.image.contentUrl / url
    if (!authorAvatar && jsonLd.authorImage) {
      const upgraded = upgradeXAvatarUrl(jsonLd.authorImage);
      if (acceptAvatarUrl(upgraded)) {
        authorAvatar = upgraded;
      }
    }

    // 5e. Last resort: first non-viewer, non-affiliate UserAvatar-Container inside focalArticle / primaryColumn
    if (!authorAvatar) {
      for (const scope of searchScopes) {
        const containers = Array.from(scope.querySelectorAll('[data-testid^="UserAvatar-Container-"]'));
        for (const box of containers) {
          if (box.closest('[data-testid="User-Name"], [data-testid="SideNav_AccountSwitcher_Button"], [data-testid="sidebarColumn"], [data-testid^="tweetTextarea"]')) continue;
          const url = extractAvatarUrlFromNode(box);
          if (acceptAvatarUrl(url)) {
            authorAvatar = url;
            break;
          }
        }
        if (authorAvatar) break;
      }
    }

    return {
      authorName: authorName || authorHandle || 'Unknown Author',
      authorHandle,
      authorUrl: authorUrl || (authorHandle ? `https://x.com/${authorHandle.slice(1)}` : ''),
      authorAvatar
    };
  }

  function extractXLongFormArticle(articleRoot) {
    const founder = extractXFounderInfo(articleRoot);

    const titleEl =
      articleRoot.querySelector('[data-testid="twitter-article-title"]') ||
      document.querySelector('[data-testid="twitter-article-title"]') ||
      articleRoot.querySelector('h1');
    const title =
      cleanWhitespace(titleEl ? titleEl.textContent : '') ||
      extractCleanXTitle(document.title);

    const focalArticle = articleRoot.closest('article') || document.querySelector('[data-testid="primaryColumn"]') || document;
    const timeEl = focalArticle.querySelector('time');
    const publishedAt = timeEl ? (timeEl.getAttribute('datetime') || timeEl.textContent.trim()) : '';

    // Cover banner image: strictly pbs.twimg.com/media/ (NEVER profile_images!)
    let coverImage = null;
    const coverCandidate =
      focalArticle.querySelector('[data-testid="article-cover-image"] img[src*="pbs.twimg.com/media/"]') ||
      articleRoot.querySelector('img[src*="pbs.twimg.com/media/"]') ||
      focalArticle.querySelector('[data-testid="tweetPhoto"] img[src*="pbs.twimg.com/media/"]');

    if (coverCandidate && !isUnwantedXImage(coverCandidate)) {
      const coverUrl = upgradeXMediaUrl(coverCandidate.src);
      const cap = cleanBookCaption(coverCandidate.getAttribute('alt'));
      coverImage = { url: coverUrl, alt: cap, caption: cap };
    }

    const blocks = [];
    const seenTexts = new Set();
    const seenImgs = new Set(coverImage ? [normalizeImageKey(coverImage.url)] : []);
    const rawLinks = [];

    // Locate the rich-text body container if available so we never touch header/reply chrome
    const richBody =
      articleRoot.querySelector('[data-testid="twitterArticleRichTextView"]') ||
      articleRoot.querySelector('[data-testid="longformRichTextComponent"]') ||
      articleRoot;

    const nodes = richBody.querySelectorAll(
      'h1, h2, h3, h4, blockquote, pre, ul, ol, [data-block="true"], p, [data-testid="tweetPhoto"] img, img[src*="pbs.twimg.com/media/"]'
    );

    for (const el of nodes) {
      // Strictly ignore author chrome, reply UI, sidebars, and other tweets below
      if (isInsideExcludedXChrome(el, focalArticle)) continue;
      if (titleEl && (el === titleEl || titleEl.contains(el))) continue;

      const tag = el.tagName.toUpperCase();

      if (tag === 'IMG') {
        if (isUnwantedXImage(el)) continue;
        const src = el.src || el.getAttribute('src') || '';
        const key = normalizeImageKey(src);
        if (!key || seenImgs.has(key)) continue;
        seenImgs.add(key);
        const url = upgradeXMediaUrl(src);
        const cap = cleanBookCaption(el.getAttribute('alt'));
        blocks.push({ type: 'image', url, origUrl: upgradeXMediaUrl(src, 'orig'), alt: cap, caption: cap });
        continue;
      }

      if (tag === 'H1' || tag === 'H2' || tag === 'H3' || tag === 'H4') {
        if (el.closest('blockquote, ul, ol, pre')) continue;
        const txt = cleanWhitespace(el.textContent);
        if (!txt) continue;
        if (title && txt.toLowerCase() === title.toLowerCase()) continue;
        if (!seenTexts.has('H:' + txt)) {
          seenTexts.add('H:' + txt);
          // Promote inner article section headings to H2 so they split cleanly into chapters
          const level = tag === 'H1' ? 2 : Math.min(4, parseInt(tag[1], 10) || 2);
          blocks.push({ type: 'heading', level, text: txt });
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
        if (el.parentElement && el.parentElement.closest('ul, ol')) continue;
        const items = Array.from(el.querySelectorAll(':scope > li'))
          .map((li) => {
            const res = extractInlineTextAndLinks(li);
            rawLinks.push(...res.links);
            return res;
          })
          .filter((it) => it.text);
        if (items.length > 0) {
          blocks.push({
            type: 'list',
            ordered: tag === 'OL',
            items: items.map((i) => i.text),
            links: items.flatMap((i) => i.links)
          });
        }
        continue;
      }

      if (el.hasAttribute('data-block') || tag === 'P') {
        if (el.closest('blockquote, pre, ul, ol, h1, h2, h3, h4')) continue;
        // Skip wrapper blocks that contain nested headings/lists/quotes
        if (el.querySelector('h1, h2, h3, h4, blockquote, pre, ul, ol')) continue;
        const { text, links } = extractInlineTextAndLinks(el);
        if (!text) continue;
        if (title && text.toLowerCase() === title.toLowerCase()) continue;
        if (!seenTexts.has('P:' + text) && !seenTexts.has('H:' + text)) {
          seenTexts.add('P:' + text);
          rawLinks.push(...links);
          blocks.push({ type: 'paragraph', text, links });
        }
      }
    }

    // Fallback if Draft.js blocks weren't matched
    if (blocks.length === 0) {
      const paras = (richBody.innerText || '')
        .split(/\n{2,}/)
        .map((p) => p.trim())
        .filter((p) => p && p !== title);
      for (const p of paras) {
        blocks.push({ type: 'paragraph', text: p, links: [] });
      }
    }

    return finalizeExtractedArticle({
      sourceType: 'x-article',
      url: window.location.href,
      title,
      subtitle: '',
      authorName: founder.authorName,
      authorHandle: founder.authorHandle,
      authorUrl: founder.authorUrl,
      authorAvatar: founder.authorAvatar,
      siteName: 'X Article',
      publishedAt,
      coverImage,
      blocks,
      explicitReferences: [],
      collectedLinks: rawLinks
    });
  }

  function extractXThreadAsArticle(tweetArticles) {
    const first = tweetArticles[0];
    const founder = extractXFounderInfo(first);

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
        const handleEl = Array.from(uBlock.querySelectorAll('a, span')).find((el) =>
          /^@[A-Za-z0-9_]+$/.test(el.textContent.trim())
        );
        if (handleEl) artHandle = handleEl.textContent.trim();
      }
      if (i > 0 && founder.authorHandle && artHandle && artHandle.toLowerCase() !== founder.authorHandle.toLowerCase()) {
        break;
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
        if (isUnwantedXImage(img)) continue;
        const src = img.src || '';
        const key = normalizeImageKey(src);
        if (!key || seenImg.has(key)) continue;
        seenImg.add(key);
        const url = upgradeXMediaUrl(src);
        const cap = cleanBookCaption(img.getAttribute('alt'));
        if (!coverImage) {
          coverImage = { url, alt: cap, caption: cap };
          continue; // Don't duplicate cover image as first inline body image
        }
        blocks.push({ type: 'image', url, origUrl: upgradeXMediaUrl(src, 'orig'), alt: cap, caption: cap });
      }
    }

    const timeEl = first.querySelector('time');
    return finalizeExtractedArticle({
      sourceType: 'x-thread',
      url: window.location.href,
      title: title || extractCleanXTitle(document.title),
      subtitle: '',
      authorName: founder.authorName,
      authorHandle: founder.authorHandle,
      authorUrl: founder.authorUrl,
      authorAvatar: founder.authorAvatar,
      siteName: 'X',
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

    const clone = contentRoot.cloneNode(true);
    stripNoiseElements(clone, meta.title);

    const blocks = [];
    const collectedLinks = [];
    const explicitReferences = [];
    const seenImageUrls = new Set();

    // Prevent cover image & author portrait from duplicating inside body blocks
    if (meta.coverImage?.url) seenImageUrls.add(normalizeImageKey(meta.coverImage.url));
    if (meta.authorAvatar) seenImageUrls.add(normalizeImageKey(meta.authorAvatar));

    parseElementIntoBlocks(clone, blocks, collectedLinks, explicitReferences, seenImageUrls);

    let coverImage = meta.coverImage;
    if (!coverImage) {
      const firstImgIdx = blocks.findIndex((b) => b.type === 'image');
      if (firstImgIdx !== -1 && firstImgIdx <= 1) {
        const firstImg = blocks[firstImgIdx];
        coverImage = { url: firstImg.url, alt: firstImg.alt, caption: firstImg.caption };
        // Keep cover image on Cover Page only if it was right at the very top before body prose
        if (firstImgIdx === 0) blocks.splice(0, 1);
      }
    }

    return finalizeExtractedArticle({
      sourceType: 'web-article',
      url: meta.canonicalUrl || window.location.href,
      title: meta.title || cleanDocTitle(document.title),
      subtitle: meta.subtitle,
      authorName: meta.authorName,
      authorHandle: meta.authorHandle || '',
      authorUrl: meta.authorUrl,
      authorAvatar: meta.authorAvatar || '',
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
    const isXDomain = /(^|\.)(x\.com|twitter\.com)$/i.test(window.location.hostname);
    const xFounder = isXDomain ? extractXFounderInfo(document) : null;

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
      (h1Text && h1Text.length >= 4 && h1Text.length <= 180 ? h1Text : '') ||
      jsonLd.headline ||
      extractCleanXTitle(getMeta(['og:title', 'twitter:title'])) ||
      cleanDocTitle(document.title);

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

    // Resolve clean author name & @handle (never a raw URL, and never Unknown Author when a handle exists!)
    const rawAuthorCandidates = [
      xFounder && xFounder.authorName !== 'Unknown Author' ? xFounder.authorName : '',
      jsonLd.authorName,
      getMeta(['author', 'article:author', 'parsely-author', 'dc.creator']),
      cleanWhitespace(document.querySelector('[rel="author"], .author-name, [class*="byline"] a, [itemprop="author"]')?.textContent || '')
    ];

    let authorHandle =
      (xFounder && xFounder.authorHandle) ||
      jsonLd.authorHandle ||
      extractHandleFromUrl(getMeta(['article:author', 'author'])) ||
      extractHandleFromUrl(window.location.href) ||
      '';

    let authorName = '';
    for (const cand of rawAuthorCandidates) {
      const cleaned = sanitizeAuthorName(cand);
      if (cleaned) {
        authorName = cleaned;
        break;
      }
      if (!authorHandle && cand && /^https?:\/\//i.test(cand)) {
        authorHandle = extractHandleFromUrl(cand);
      }
    }
    if (!authorName) {
      authorName = authorHandle || 'Unknown Author';
    }

    const authorLinkEl = document.querySelector('[rel="author"], [itemprop="author"] a');
    const authorUrl =
      (xFounder && xFounder.authorUrl) ||
      jsonLd.authorUrl ||
      (authorLinkEl ? resolveAbsoluteUrl(authorLinkEl.getAttribute('href')) : '');

    // Founder / Author portrait (X founder avatar, JSON-LD author image, or web byline avatar)
    let authorAvatar = (xFounder && xFounder.authorAvatar) || '';
    if (!authorAvatar) {
      const rawAuthorImg =
        jsonLd.authorImage ||
        document.querySelector('article [class*="author"] img, [itemprop="author"] img, .byline img, .post-header [class*="avatar"] img')?.getAttribute('src') ||
        '';
      if (rawAuthorImg && !rawAuthorImg.startsWith('data:image/svg')) {
        authorAvatar = upgradeXAvatarUrl(resolveAbsoluteUrl(rawAuthorImg));
      }
    }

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
    const isCoverProfileImg = /profile_images|avatar/i.test(coverUrl);
    const coverImage = coverUrl && !isCoverProfileImg ? { url: coverUrl, alt: '', caption: '' } : null;

    const canonicalEl = document.querySelector('link[rel="canonical"]');
    const canonicalUrl = canonicalEl ? resolveAbsoluteUrl(canonicalEl.getAttribute('href')) : window.location.href;

    return { title, subtitle, authorName, authorHandle, authorUrl, authorAvatar, siteName, publishedAt, coverImage, canonicalUrl };
  }

  function parseJsonLdArticle() {
    const out = { headline: '', description: '', authorName: '', authorHandle: '', authorUrl: '', authorImage: '', publisherName: '', datePublished: '', imageUrl: '' };
    const scripts = document.querySelectorAll('script[type="application/ld+json"]');
    for (const s of scripts) {
      try {
        const data = JSON.parse(s.textContent);
        const items = Array.isArray(data) ? data : (Array.isArray(data['@graph']) ? data['@graph'] : [data]);
        for (const item of items) {
          if (!item || typeof item !== 'object') continue;
          const type = String(item['@type'] || '');
          if (/Article|BlogPosting|NewsArticle|ScholarlyArticle|TechArticle|WebPage|SocialMediaPosting/i.test(type)) {
            if (!out.headline && item.headline) out.headline = cleanWhitespace(item.headline);
            if (!out.description && item.description) out.description = cleanWhitespace(item.description);
            if (!out.datePublished && item.datePublished) out.datePublished = String(item.datePublished);
            if (item.author) {
              const a = Array.isArray(item.author) ? item.author[0] : item.author;
              if (typeof a === 'string') {
                if (!out.authorName) out.authorName = sanitizeAuthorName(a);
                if (!out.authorHandle) out.authorHandle = extractHandleFromUrl(a);
              } else if (a && typeof a === 'object') {
                if (!out.authorName) out.authorName = sanitizeAuthorName(a.name || a.givenName || '');
                if (!out.authorHandle) {
                  const rawH = a.additionalName || a.alternateName || '';
                  if (rawH && /^@?[A-Za-z0-9_]{1,30}$/.test(String(rawH).trim())) {
                    out.authorHandle = `@${String(rawH).trim().replace(/^@/, '')}`;
                  } else {
                    out.authorHandle = extractHandleFromUrl(a.url || a.sameAs || a.name || '');
                  }
                }
                if (!out.authorUrl && typeof a.url === 'string') out.authorUrl = a.url;
                if (!out.authorImage && a.image) {
                  const imgObj = Array.isArray(a.image) ? a.image[0] : a.image;
                  out.authorImage = typeof imgObj === 'string' ? imgObj : (imgObj?.contentUrl || imgObj?.url || '');
                }
              }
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
    const prioritySelectors = [
      '.available-content',
      '#mw-content-text .mw-parser-output',
      '[itemprop="articleBody"]',
      '.markdown-body',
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
      score += el.querySelectorAll('h2, h3, pre, blockquote, figure').length * 60;
      const linkTextLen = Array.from(el.querySelectorAll('a')).reduce((s, a) => s + (a.textContent || '').length, 0);
      const totalLen = Math.max(1, (el.textContent || '').length);
      if (linkTextLen / totalLen > 0.55) score *= 0.4;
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
      '[data-testid="User-Name"]', '[data-testid^="UserAvatar"]', '[data-testid="SideNav_AccountSwitcher_Button"]',
      '[data-testid="Tweet-User-Avatar"]', '[data-testid="reply"]', '[data-testid="like"]',
      '.sidebar', '.comments', '#comments', '.comment-section', '.related-posts', '.recommended',
      '.share-buttons', '.social-share', '.newsletter-signup', '.subscribe-widget', '.subscription-widget',
      '.cookie-banner', '.ad-container', '.advertisement', '.promo', '.paywall', '.mw-editsection',
      '.toc', '#toc', '.breadcrumbs', '.post-meta', '.author-bio-card', '.author-card', '.byline',
      '.print-hidden', '[aria-hidden="true"]'
    ];

    for (const sel of removeSelectors) {
      try {
        root.querySelectorAll(sel).forEach((el) => el.remove());
      } catch {}
    }

    const firstH1 = root.querySelector('h1');
    if (firstH1 && title) {
      const h1Txt = cleanWhitespace(firstH1.textContent).toLowerCase();
      const titleNorm = title.toLowerCase();
      if (h1Txt === titleNorm || titleNorm.includes(h1Txt)) {
        firstH1.remove();
      }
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
      if (node.style && (node.style.display === 'none' || node.style.visibility === 'hidden')) return;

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

      if (tag === 'FIGURE') {
        const img = node.querySelector('img');
        const capEl = node.querySelector('figcaption');
        const caption = capEl ? cleanBookCaption(capEl.textContent) : '';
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

      if (tag === 'BLOCKQUOTE') {
        const { text, links } = extractInlineTextAndLinks(node);
        if (text) {
          collectedLinks.push(...links);
          blocks.push({ type: 'blockquote', text, links });
        }
        return;
      }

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

      if (tag === 'TABLE') {
        const tbl = extractTableBlock(node);
        if (tbl) blocks.push(tbl);
        return;
      }

      if (tag === 'HR') {
        blocks.push({ type: 'hr' });
        return;
      }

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

  // --- Strict Body Image Filter (Blocks Profile Avatars, Affiliate Logos & UI Icons) ---
  function isViewerOrAffiliateAvatar(img) {
    if (!img) return true;
    if (img.closest('[data-testid="SideNav_AccountSwitcher_Button"]')) return true;
    if (img.closest('[data-testid="toolBar"]')) return true;
    if (img.closest('[data-testid^="tweetTextarea"]')) return true;
    if (img.closest('[aria-label*="Affiliate"]')) return true;
    // Affiliate org square badge sits INSIDE [data-testid="User-Name"]!
    if (img.closest('[data-testid="User-Name"]')) return true;
    const alt = (img.getAttribute('alt') || '').trim().toLowerCase();
    if (alt.includes('affiliate') || alt.includes('verified')) return true;
    return false;
  }

  function isUnwantedXImage(img) {
    if (!img) return true;
    const src = img.src || img.getAttribute('src') || '';
    if (!src) return true;
    // NEVER allow profile_images (viewer, founder, commenter, or affiliate org badges) in body figures!
    if (/pbs\.twimg\.com\/profile_images\//i.test(src)) return true;
    if (/abs(?:-\d+)?\.twimg\.com\//i.test(src)) return true;
    if (/\/emoji\/|twemoji|profile_banners/i.test(src)) return true;
    if (img.closest('[data-testid="User-Name"]')) return true;
    if (img.closest('[data-testid^="UserAvatar"]')) return true;
    if (img.closest('[data-testid="SideNav_AccountSwitcher_Button"]')) return true;
    if (img.closest('[data-testid^="tweetTextarea"]')) return true;

    // Reject tiny UI icons and small square affiliate badges even if hosted on pbs.twimg.com/media
    const attrW = parseInt(img.getAttribute('width') || '0', 10);
    const attrH = parseInt(img.getAttribute('height') || '0', 10);
    const natW = img.naturalWidth || attrW;
    const natH = img.naturalHeight || attrH;
    if ((natW > 0 && natW < 80) || (natH > 0 && natH < 80)) return true;
    if (natW > 0 && natH > 0 && Math.abs(natW - natH) <= 6 && natW <= 110) return true;
    return false;
  }

  function isInsideExcludedXChrome(el, focalArticle) {
    if (!el) return true;
    if (el.closest('[data-testid="User-Name"]')) return true;
    if (el.closest('[data-testid="SideNav_AccountSwitcher_Button"]')) return true;
    if (el.closest('[data-testid="sidebarColumn"]')) return true;
    if (el.closest('[data-testid^="tweetTextarea"]')) return true;
    if (el.closest('[role="navigation"]')) return true;
    // If another tweet article (e.g. a reply below the main article) contains this element, exclude it
    const closestArt = el.closest('article[data-testid="tweet"]');
    if (closestArt && focalArticle && focalArticle.tagName === 'ARTICLE' && closestArt !== focalArticle) {
      return true;
    }
    return false;
  }

  function pushImageBlock(img, explicitCaption, blocks, seenImageUrls) {
    const url = pickBestImageUrl(img);
    if (!url || url.startsWith('data:image/svg') || url.includes('1x1') || url.includes('spacer')) return;

    // Globally block X profile avatars, affiliate logos, emojis, and UI badges from body figures
    if (/pbs\.twimg\.com\/profile_images\//i.test(url)) return;
    if (/abs(?:-\d+)?\.twimg\.com\//i.test(url)) return;
    if (/\/emoji\/|twemoji/i.test(url)) return;
    if (img.closest('header, nav, aside, [data-testid="User-Name"], [data-testid^="UserAvatar"], .byline, .author-card')) {
      return;
    }

    const attrW = parseInt(img.getAttribute('width') || '0', 10);
    const attrH = parseInt(img.getAttribute('height') || '0', 10);
    const natW = img.naturalWidth || attrW;
    const natH = img.naturalHeight || attrH;

    // Skip tiny UI icons, affiliate badges, and small square avatars
    if ((natW > 0 && natW < 80) || (natH > 0 && natH < 80)) return;
    if (natW > 0 && natH > 0 && Math.abs(natW - natH) <= 6 && natW <= 110) return;
    if (/avatar|profile_image|icon|logo|emoji|badge|affiliate|button/i.test(`${img.className || ''} ${img.alt || ''} ${url}`) && (natW === 0 || natW < 240)) {
      return;
    }

    const dedupKey = normalizeImageKey(url);
    if (seenImageUrls.has(dedupKey)) return;
    seenImageUrls.add(dedupKey);

    const alt = cleanBookCaption(img.getAttribute('alt'));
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
    const picture = img.closest('picture');
    let srcset = img.getAttribute('srcset') || img.getAttribute('data-srcset') || '';
    if (!srcset && picture) {
      const source = picture.querySelector('source[srcset]');
      if (source) srcset = source.getAttribute('srcset') || '';
    }
    if (srcset) {
      const candidates = srcset
        .split(',')
        .map((part) => {
          const pieces = part.trim().split(/\s+/);
          return { u: pieces[0], w: parseInt(pieces[1] || '0', 10) || 0 };
        })
        .filter((c) => c.u);
      candidates.sort((a, b) => b.w - a.w);
      if (candidates[0]?.u) return resolveAbsoluteUrl(candidates[0].u);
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
    const rows = Array.from(table.querySelectorAll('tr'))
      .map((tr) => Array.from(tr.querySelectorAll('th, td')).map((cell) => cleanWhitespace(cell.textContent)))
      .filter((r) => r.some(Boolean));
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
      if (tag === 'IMG') {
        const alt = node.getAttribute('alt') || '';
        return /emoji/i.test(node.src || '') ? alt : '';
      }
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

    const refMap = new Map();
    const addRef = (ref) => {
      if (!ref || (!ref.url && !ref.title)) return;
      const key = ref.url || ref.title;
      if (refMap.has(key)) return;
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
  function sanitizeAuthorName(val, fallback = '') {
    const s = cleanWhitespace(val);
    if (!s || /^https?:\/\//i.test(s)) return cleanWhitespace(fallback);
    return s;
  }

  function extractCleanXTitle(rawTitle) {
    const s = cleanWhitespace(rawTitle).replace(/^\(\d+\+?\)\s*/, '');
    const m = s.match(/^.+?\s+on\s+(?:X|Twitter)\s*:\s*["“]?(.+?)["”]?(?:\s*\/\s*X)?$/i);
    if (m && m[1]) return cleanWhitespace(m[1]).replace(/\s*https?:\/\/t\.co\/\S+$/i, '').trim();
    return cleanDocTitle(s);
  }

  function normalizeImageKey(url) {
    return String(url || '').split('?')[0].replace(/_(normal|bigger|mini|200x200|400x400)(\.[a-z]+)$/i, '$2').toLowerCase();
  }

  function upgradeXAvatarUrl(url) {
    return String(url || '').replace(/_(normal|bigger|mini)(\.[a-z]+)$/i, '_400x400$2');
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

  function cleanBookCaption(alt) {
    const s = cleanWhitespace(alt);
    if (!s) return '';
    if (/^(image|photo|picture|img|graphic|article cover image|cover image|banner|thumbnail|untitled)$/i.test(s)) return '';
    if (/^@[A-Za-z0-9_]+$/i.test(s)) return '';
    return s;
  }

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

  function cleanWhitespace(str) {
    return String(str || '').replace(/\s+/g, ' ').trim();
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
        document.querySelector('[data-testid="twitter-article-title"]') ||
        document.querySelector('article[data-testid="tweet"]')
      ) {
        return;
      }
      await new Promise((r) => setTimeout(r, 350));
    }
  }

  // Expose testable helpers when loaded in Node.js for verification
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = {
      extractCurrentPageArticle,
      extractXLongFormArticle,
      extractXFounderInfo,
      extractWebArticle,
      extractHandleFromUrl,
      extractAvatarUrlFromNode,
      parseJsonLdArticle,
      isUnwantedXImage,
      isViewerOrAffiliateAvatar,
      cleanBookCaption,
      sanitizeAuthorName,
      extractCleanXTitle
    };
  }
})();

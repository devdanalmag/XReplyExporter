// ============================================
// TwReplyExport Pro v3.0 — Article-to-Book Engine
// Compiles 1 or more extracted web/X articles
// (or an organized X thread) into a complete,
// publication-ready Book with Cover, Preface,
// Chapters, Numbered Figures, Inline Citations,
// Full Bibliography/References & AI Book Editor.
// ============================================

(function (root) {
  const STOP_WORDS = new Set([
    'the', 'be', 'to', 'of', 'and', 'a', 'in', 'that', 'have', 'i', 'it', 'for', 'not', 'on',
    'with', 'he', 'as', 'you', 'do', 'at', 'this', 'but', 'his', 'by', 'from', 'they', 'we',
    'say', 'her', 'she', 'or', 'an', 'will', 'my', 'one', 'all', 'would', 'there', 'their',
    'what', 'so', 'up', 'out', 'if', 'about', 'who', 'get', 'which', 'go', 'me', 'when',
    'make', 'can', 'like', 'time', 'no', 'just', 'him', 'know', 'take', 'into', 'year',
    'your', 'good', 'some', 'could', 'them', 'see', 'other', 'than', 'then', 'now', 'look',
    'only', 'come', 'its', 'over', 'think', 'also', 'back', 'after', 'use', 'two', 'how',
    'our', 'work', 'first', 'well', 'way', 'even', 'new', 'want', 'because', 'any', 'these',
    'give', 'day', 'most', 'us', 'is', 'are', 'was', 'were', 'been', 'has', 'had', 'did',
    'does', 'more', 'very', 'much', 'really', 'still', 'here', 'where', 'why', 'being',
    'https', 'http', 'www', 'com', 'org', 'net', 'using', 'used', 'should', 'many', 'such'
  ]);

  const BookEngine = {
    /**
     * Compile one or multiple extracted articles into a unified Book document model.
     */
    compileFromArticles(inputArticles, options = {}) {
      const articles = (Array.isArray(inputArticles) ? inputArticles : [inputArticles]).filter(Boolean);
      if (articles.length === 0) {
        throw new Error('No articles provided to compile into a book.');
      }

      const first = articles[0];
      const splitSingleIntoChapters = options.splitSections !== false && articles.length === 1;

      // 1. Build raw chapter list
      let rawChapters = [];
      if (splitSingleIntoChapters) {
        rawChapters = splitArticleIntoChapters(first);
      } else {
        rawChapters = articles.map((art, idx) => ({
          title: art.title || `Chapter ${idx + 1}`,
          subtitle: art.subtitle || '',
          author: art.authorName || '',
          sourceUrl: art.url || '',
          publishedAt: art.publishedAt || '',
          coverImage: art.coverImage || null,
          blocks: Array.isArray(art.blocks) ? art.blocks.map((b) => ({ ...b })) : [],
          explicitReferences: Array.isArray(art.references) ? art.references : []
        }));
      }

      // 2. Global Reference & Figure Indexing across all chapters
      const refUrlMap = new Map(); // key(url || title) -> refObj
      const references = [];
      const figures = [];
      const seenCoverUrls = new Set();

      const registerReference = (ref, chapterIdx) => {
        if (!ref || (!ref.url && !ref.title)) return null;
        const key = (ref.url || ref.title).trim();
        if (!key) return null;
        if (!refUrlMap.has(key)) {
          const obj = {
            number: references.length + 1,
            title: cleanRefTitle(ref.title || ref.domain || ref.url),
            domain: ref.domain || safeDomain(ref.url) || 'Source',
            url: ref.url || '',
            citedInChapters: [chapterIdx]
          };
          refUrlMap.set(key, obj);
          references.push(obj);
          return obj.number;
        } else {
          const existing = refUrlMap.get(key);
          if (!existing.citedInChapters.includes(chapterIdx)) {
            existing.citedInChapters.push(chapterIdx);
          }
          return existing.number;
        }
      };

      const chapters = rawChapters.map((ch, idx) => {
        const chapterNum = idx + 1;
        let chFigCounter = 1;
        const blocks = [];

        // If multi-article book and chapter has its own distinct cover image not yet shown
        if (articles.length > 1 && ch.coverImage?.url && !seenCoverUrls.has(ch.coverImage.url)) {
          seenCoverUrls.add(ch.coverImage.url);
          const figNum = `${chapterNum}.${chFigCounter++}`;
          const cap = ch.coverImage.caption || ch.title;
          figures.push({
            number: figNum,
            chapterIndex: chapterNum,
            url: ch.coverImage.url,
            alt: ch.coverImage.alt || cap,
            caption: cap
          });
          blocks.push({
            type: 'image',
            url: ch.coverImage.url,
            origUrl: ch.coverImage.url,
            alt: ch.coverImage.alt || cap,
            caption: cap,
            figureNumber: figNum
          });
        }

        for (const blk of ch.blocks) {
          const cloned = { ...blk };

          if (cloned.type === 'image' && cloned.url) {
            if (articles.length === 1 && first.coverImage?.url === cloned.url && idx === 0 && chFigCounter === 1) {
              // Keep inline image too, numbered cleanly
            }
            const figNum = `${chapterNum}.${chFigCounter++}`;
            cloned.figureNumber = figNum;
            figures.push({
              number: figNum,
              chapterIndex: chapterNum,
              url: cloned.url,
              alt: cloned.alt || '',
              caption: cloned.caption || cloned.alt || `Illustration in Chapter ${chapterNum}`
            });
          }

          if (Array.isArray(cloned.links) && cloned.links.length > 0) {
            const citNums = [];
            for (const lnk of cloned.links) {
              const num = registerReference(lnk, chapterNum);
              if (num && !citNums.includes(num)) citNums.push(num);
            }
            cloned.citations = citNums;
          }

          blocks.push(cloned);
        }

        // Register any explicit bibliography references belonging to this chapter
        for (const expRef of ch.explicitReferences || []) {
          registerReference(expRef, chapterNum);
        }

        const chWords = countBlockWords(blocks);
        const chSummary = buildChapterSummary(blocks);

        return {
          index: chapterNum,
          title: ch.title,
          subtitle: ch.subtitle || '',
          author: ch.author || first.authorName || '',
          sourceUrl: ch.sourceUrl || '',
          publishedAt: ch.publishedAt || '',
          wordCount: chWords,
          readingTimeMin: Math.max(1, Math.ceil(chWords / 210)),
          summary: chSummary,
          blocks
        };
      });

      // Deduplicate authors & publishers across multi-article compilations
      const authors = [...new Set(articles.map((a) => a.authorName).filter((a) => a && a !== 'Unknown Author'))];
      const publishers = [...new Set(articles.map((a) => a.siteName).filter(Boolean))];

      const totalWords = chapters.reduce((s, c) => s + c.wordCount, 0);
      const readingTimeMin = Math.max(1, Math.ceil(totalWords / 210));
      const keywords = extractBookKeywords(chapters, options.title || first.title);
      const takeaways = buildBookTakeaways(chapters);

      const defaultTitle = articles.length > 1
        ? (options.title || `${first.title} & Collected Essays`)
        : (options.title || first.title || 'Compiled Digital Book');

      const defaultSubtitle = options.subtitle || (
        articles.length > 1
          ? `A ${articles.length}-Chapter Curated Reader Edition`
          : (first.subtitle || '')
      );

      const defaultPreface = options.preface || buildDefaultPreface(articles, chapters, figures.length, references.length);

      return {
        kind: 'book',
        meta: {
          title: defaultTitle,
          subtitle: defaultSubtitle,
          author: options.author || (authors.length > 0 ? authors.join(', ') : (first.authorHandle || 'Unknown Author')),
          authorHandle: options.authorHandle || first.authorHandle || '',
          authorAvatarUrl: options.authorAvatarUrl || first.authorAvatar || '',
          authorUrl: options.authorUrl || first.authorUrl || '',
          publisher: options.publisher || (publishers.length > 0 ? publishers.join(' · ') : 'Digital Book Edition'),
          edition: options.edition || 'First Digital Edition',
          publishedAt: first.publishedAt || '',
          compiledAt: new Date().toISOString(),
          sourceUrl: first.url || '',
          sourceUrls: articles.map((a) => ({ title: a.title, url: a.url })).filter((s) => s.url),
          coverImageUrl: options.coverImageUrl || first.coverImage?.url || '',
          fontFamily: options.fontFamily || 'Times New Roman',
          bookStyle: options.bookStyle || 'literary', // 'literary' | 'technical'
          theme: options.theme || 'classic',
          preface: defaultPreface,
          wordCount: totalWords,
          readingTimeMin,
          chapterCount: chapters.length,
          figureCount: figures.length,
          referenceCount: references.length
        },
        summary: {
          executiveSummary: defaultPreface,
          keyTakeaways: takeaways,
          aiEnhanced: null
        },
        chapters,
        figures,
        references,
        topics: { keywords }
      };
    },

    /**
     * Convert an organized X/Twitter Thread (`ThreadIntelligence.organize` output) into a Book.
     */
    fromOrganizedThread(organized, options = {}) {
      const m = organized.meta;
      const articles = [];

      // Chapter(s) from Author Thread (group every 4-5 posts or keep logical flow)
      const threadPosts = organized.authorThread || [];
      if (threadPosts.length > 0) {
        const blocks = [];
        for (const t of threadPosts) {
          if (threadPosts.length > 1 && t.chapterTitle) {
            blocks.push({ type: 'heading', level: 2, text: `${t.partIndex}. ${t.chapterTitle}` });
          }
          if (t.text) {
            blocks.push({
              type: 'paragraph',
              text: t.cleanedText || t.text,
              links: (t.links || []).map((l) => ({ url: l.url, title: l.display || l.url }))
            });
          }
          for (const img of t.images || []) {
            blocks.push({
              type: 'image',
              url: img.url,
              origUrl: img.origUrl || img.url,
              alt: img.alt || '',
              caption: img.alt || `Thread Part ${t.partIndex}`
            });
          }
          if (t.quotedTweet) {
            blocks.push({
              type: 'blockquote',
              text: `Quoted from ${t.quotedTweet.displayName} (${t.quotedTweet.handle}): ${t.quotedTweet.text}`,
              links: t.quotedTweet.url ? [{ url: t.quotedTweet.url, title: `Quoted post by ${t.quotedTweet.handle}` }] : []
            });
            for (const qImg of t.quotedTweet.images || []) {
              blocks.push({ type: 'image', url: qImg.url, origUrl: qImg.url, alt: qImg.alt || '', caption: qImg.alt || 'Quoted image' });
            }
          }
          if (t.card && (t.card.title || t.card.url)) {
            blocks.push({
              type: 'blockquote',
              text: `Featured Resource: ${t.card.title || t.card.domain}${t.card.description ? ' — ' + t.card.description : ''}`,
              links: t.card.url ? [{ url: t.card.url, title: t.card.title || t.card.domain }] : []
            });
          }
        }

        articles.push({
          title: m.title,
          subtitle: '',
          authorName: m.authorName || m.authorHandle || 'Unknown Author',
          authorHandle: m.authorHandle || '',
          authorAvatar: m.authorAvatarUrl || '',
          authorUrl: m.authorProfileUrl || '',
          siteName: 'X',
          publishedAt: m.publishedAt,
          url: m.sourceUrl,
          coverImage: organized.mediaGallery?.[0] ? { url: organized.mediaGallery[0].url, caption: organized.mediaGallery[0].alt } : null,
          blocks,
          references: (organized.sharedLinks || []).map((l) => ({ title: l.title, url: l.url, domain: l.domain }))
        });
      }

      // Chapter from Author Q&A + Top Community Insights if present
      const communityBlocks = [];
      if (organized.qaExchanges?.length > 0) {
        communityBlocks.push({ type: 'heading', level: 2, text: 'Author Q&A & Reader Clarifications' });
        for (const qa of organized.qaExchanges) {
          communityBlocks.push({
            type: 'blockquote',
            text: `${qa.question.displayName} (${qa.question.handle}) asked: ${qa.question.text}`,
            links: qa.question.links || []
          });
          for (const ans of qa.answers) {
            communityBlocks.push({
              type: 'paragraph',
              text: `Author Response: ${ans.text}`,
              links: ans.links || []
            });
            for (const img of ans.images || []) {
              communityBlocks.push({ type: 'image', url: img.url, origUrl: img.url, alt: img.alt || '', caption: img.alt || 'Author reply image' });
            }
          }
        }
      }

      const insights = [
        ...(organized.categories?.topInsights || []),
        ...(organized.categories?.resources || [])
      ].slice(0, 18);

      if (insights.length > 0) {
        communityBlocks.push({ type: 'heading', level: 2, text: 'Notable Community Insights & Resources' });
        for (const r of insights) {
          communityBlocks.push({
            type: 'paragraph',
            text: `${r.displayName} (${r.handle}): ${r.text}`,
            links: (r.links || []).map((l) => ({ url: l.url, title: l.display || l.url }))
          });
          for (const img of r.images || []) {
            communityBlocks.push({ type: 'image', url: img.url, origUrl: img.url, alt: img.alt || '', caption: img.alt || `Reply by ${r.handle}` });
          }
        }
      }

      if (communityBlocks.length > 0) {
        articles.push({
          title: 'Community Discussion, Q&A & Commentary',
          subtitle: 'Curated high-signal replies and author answers',
          authorName: `${m.authorName} & Community`,
          siteName: 'X (Twitter)',
          publishedAt: m.publishedAt,
          url: m.sourceUrl,
          blocks: communityBlocks,
          references: []
        });
      }

      return this.compileFromArticles(articles, {
        splitSections: false,
        title: options.title || m.title,
        author: options.author || m.authorName || m.authorHandle || 'Unknown Author',
        authorHandle: m.authorHandle || '',
        authorAvatarUrl: m.authorAvatarUrl || '',
        publisher: 'Digital Book Edition',
        fontFamily: options.fontFamily || 'Times New Roman',
        bookStyle: options.bookStyle || 'literary',
        theme: options.theme || 'classic'
      });
    },

    /**
     * Optional BYOK Gemini AI Book Editor:
     * Generates a literary Book Preface, per-chapter editorial abstracts, and Book Takeaways.
     */
    async enhanceBookWithAI(book, config = {}) {
      const apiKey = (config.apiKey || '').trim();
      if (!apiKey) throw new Error('Please enter a Gemini API key.');
      const model = (config.model || 'gemini-2.5-flash').trim();

      const chapterDigest = book.chapters.map((ch) => {
        const prose = ch.blocks
          .filter((b) => b.text)
          .map((b) => b.text)
          .join('\n')
          .slice(0, 3200);
        return `### CHAPTER ${ch.index}: ${ch.title}\n${prose}`;
      }).join('\n\n').slice(0, 28000);

      const prompt = `You are a senior book editor preparing a digital book edition from extracted articles.
Return a strict JSON object with this exact schema:
{
  "bookTitle": "Polished, compelling book title (max 85 chars)",
  "bookSubtitle": "Clear, insightful book subtitle (max 110 chars)",
  "preface": "2-paragraph engaging Book Preface introducing the core ideas, structure, and value of this book",
  "keyTakeaways": ["5 to 7 concise, high-signal book takeaways"],
  "chapterSummaries": [
    { "chapterIndex": 1, "summary": "2-sentence crisp chapter abstract" }
  ]
}

CURRENT TITLE: ${book.meta.title}
AUTHOR(S): ${book.meta.author}
REFERENCES COUNT: ${book.meta.referenceCount}
FIGURES COUNT: ${book.meta.figureCount}

${chapterDigest}`;

      const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
      const resp = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: {
            temperature: 0.35,
            responseMimeType: 'application/json'
          }
        })
      });

      if (!resp.ok) {
        const errBody = await resp.text().catch(() => '');
        throw new Error(`Gemini API error (${resp.status}): ${errBody.slice(0, 180)}`);
      }

      const data = await resp.json();
      const rawText = data?.candidates?.[0]?.content?.parts?.[0]?.text;
      if (!rawText) throw new Error('Empty response from Gemini API.');

      let parsed;
      try {
        parsed = JSON.parse(rawText);
      } catch {
        const match = rawText.match(/\{[\s\S]*\}/);
        if (!match) throw new Error('Could not parse AI book JSON.');
        parsed = JSON.parse(match[0]);
      }

      if (parsed.bookTitle) book.meta.title = parsed.bookTitle;
      if (parsed.bookSubtitle) book.meta.subtitle = parsed.bookSubtitle;
      if (parsed.preface) {
        book.meta.preface = parsed.preface;
        book.summary.executiveSummary = parsed.preface;
      }
      if (Array.isArray(parsed.keyTakeaways) && parsed.keyTakeaways.length > 0) {
        book.summary.keyTakeaways = parsed.keyTakeaways;
      }
      if (Array.isArray(parsed.chapterSummaries)) {
        for (const cs of parsed.chapterSummaries) {
          const ch = book.chapters.find((c) => c.index === cs.chapterIndex);
          if (ch && cs.summary) ch.summary = cs.summary;
        }
      }

      book.summary.aiEnhanced = {
        model,
        generatedAt: new Date().toISOString()
      };

      return book;
    }
  };

  // --- Internal Helpers ---

  function splitArticleIntoChapters(article) {
    const blocks = Array.isArray(article.blocks) ? article.blocks : [];
    const hasH1 = blocks.some((b) => b.type === 'heading' && b.level === 1);
    const hasH2 = blocks.some((b) => b.type === 'heading' && b.level === 2);
    const splitLevel = hasH1 ? 1 : (hasH2 ? 2 : null);

    if (!splitLevel) {
      return [{
        title: article.title,
        subtitle: article.subtitle || '',
        author: article.authorName,
        sourceUrl: article.url,
        publishedAt: article.publishedAt,
        coverImage: article.coverImage,
        blocks: blocks.map((b) => ({ ...b })),
        explicitReferences: article.references || []
      }];
    }

    const sections = [];
    let current = {
      title: 'Prologue',
      isLeadingPrelude: true,
      subtitle: '',
      author: article.authorName,
      sourceUrl: article.url,
      publishedAt: article.publishedAt,
      blocks: [],
      explicitReferences: []
    };

    for (const blk of blocks) {
      if (blk.type === 'heading' && blk.level === splitLevel) {
        if (current.blocks.length > 0) {
          sections.push(current);
        }
        current = {
          title: blk.text,
          isLeadingPrelude: false,
          subtitle: '',
          author: article.authorName,
          sourceUrl: article.url,
          publishedAt: article.publishedAt,
          blocks: [],
          explicitReferences: []
        };
      } else {
        current.blocks.push({ ...blk });
      }
    }
    if (current.blocks.length > 0) {
      sections.push(current);
    }

    // Eliminate empty or 0-word / image-only leading "Prologue/Introduction" chapters!
    if (sections.length >= 2 && sections[0].isLeadingPrelude) {
      const leadWords = countBlockWords(sections[0].blocks);
      if (leadWords < 40) {
        // Fold tiny leading blocks (epigraph / lead visual) into the start of Chapter 1
        sections[1].blocks = [...sections[0].blocks, ...sections[1].blocks];
        sections.shift();
      } else {
        sections[0].title = 'Introduction';
      }
    }

    // Drop any stray 0-word empty sections that contain no prose and no images
    const cleanedSections = sections.filter((sec) => {
      const hasWords = countBlockWords(sec.blocks) > 0;
      const hasVisual = sec.blocks.some((b) => b.type === 'image' || b.type === 'table' || b.type === 'code');
      return hasWords || hasVisual;
    });

    if (cleanedSections.length < 2) {
      return [{
        title: article.title,
        subtitle: article.subtitle || '',
        author: article.authorName,
        sourceUrl: article.url,
        publishedAt: article.publishedAt,
        coverImage: article.coverImage,
        blocks: blocks.map((b) => ({ ...b })),
        explicitReferences: article.references || []
      }];
    }

    cleanedSections[cleanedSections.length - 1].explicitReferences = article.references || [];
    return cleanedSections;
  }

  function buildChapterSummary(blocks) {
    const paras = blocks.filter((b) => b.type === 'paragraph' && b.text && b.text.length >= 40);
    if (paras.length === 0) return '';
    const txt = paras[0].text.replace(/\s+/g, ' ').trim();
    const sent = txt.match(/^(.{30,220}?[.!?])(?:\s|$)/);
    if (sent) return sent[1];
    return txt.length > 200 ? txt.slice(0, 197).replace(/\s+\S*$/, '') + '…' : txt;
  }

  function buildBookTakeaways(chapters) {
    const points = [];
    for (const ch of chapters.slice(0, 7)) {
      if (ch.summary) {
        points.push(chapters.length > 1 ? `${ch.title}: ${ch.summary}` : ch.summary);
      }
    }
    return points;
  }

  function buildDefaultPreface(articles, chapters, figCount, refCount) {
    const sourceDesc = articles.length > 1
      ? `a curated ${articles.length}-article compilation`
      : `an organized book edition of "${articles[0].title}"`;
    return `This digital book edition presents ${sourceDesc}, structured into ${chapters.length} ${chapters.length === 1 ? 'chapter' : 'chapters'} with ${figCount} embedded ${figCount === 1 ? 'figure' : 'figures'} and ${refCount} indexed ${refCount === 1 ? 'reference' : 'references'} for distraction-free offline reading and archival study.`;
  }

  function extractBookKeywords(chapters, title) {
    const freq = new Map();
    const addText = (text, weight) => {
      const words = String(text || '').toLowerCase().replace(/https?:\/\/\S+/g, ' ').match(/[a-z][a-z0-9'-]{2,}/g) || [];
      for (const w of words) {
        if (STOP_WORDS.has(w)) continue;
        freq.set(w, (freq.get(w) || 0) + weight);
      }
    };
    addText(title, 4);
    for (const ch of chapters) {
      addText(ch.title, 3);
      for (const b of ch.blocks) {
        if (b.type === 'heading') addText(b.text, 2);
        else if (b.text) addText(b.text, 1);
      }
    }
    return Array.from(freq.entries()).sort((a, b) => b[1] - a[1]).slice(0, 12).map(([w]) => w);
  }

  function countBlockWords(blocks) {
    return blocks.reduce((sum, b) => {
      if (b.text) return sum + b.text.trim().split(/\s+/).filter(Boolean).length;
      if (b.items) return sum + b.items.join(' ').trim().split(/\s+/).filter(Boolean).length;
      return sum;
    }, 0);
  }

  function cleanRefTitle(str) {
    const s = String(str || '').replace(/\s+/g, ' ').trim();
    return s.length > 160 ? s.slice(0, 157) + '…' : s;
  }

  function safeDomain(url) {
    if (!url) return '';
    try {
      return new URL(url).hostname.replace(/^www\./, '');
    } catch {
      return '';
    }
  }

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = BookEngine;
  } else {
    root.BookEngine = BookEngine;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);

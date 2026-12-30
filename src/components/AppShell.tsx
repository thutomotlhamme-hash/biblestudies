'use client';
import { AnimatePresence, motion } from 'framer-motion';
import { useCallback, useEffect, useRef, useState } from 'react';
import { deviceVoice, recorded } from '@/lib/audio/audio';
import { canonicalIndex, chapterOf, formatRef, parseRef } from '@/lib/content/refs';
import { pageForVerse, type PageFit } from '@/lib/content/repository';
import type { ChapterRef, VerseRef } from '@/lib/content/types';
import { FEATURES } from '@/lib/features';
import { useLibrary } from '@/lib/library/useLibrary';
import { setAmbience, sounds } from '@/lib/sound';
import { useReaderState } from '@/lib/state/reader-state';
import { useSync } from '@/lib/sync/sync';
import { useMedia, useViewportWidth } from '@/lib/useMedia';
import { Atlas } from './Atlas';
import { AudioBar } from './AudioBar';
import { BibleCover } from './BibleCover';
import { CompareSheet } from './CompareSheet';
import { DeepSheet } from './DeepSheet';
import { OriginalSheet } from './OriginalSheet';
import { BackMatter } from './BackMatter';
import { ThumbIndex } from './ThumbIndex';
import { BookSheet } from './BookSheet';
import { AramaicSheet } from './AramaicSheet';
import { Contents } from './Contents';
import { ContextInsert } from './ContextInsert';
import { PersonSheet, PhraseSheet, PlaceSheet } from './Evidence';
import { FamilyPanel } from './FamilyPanel';
import { LanguagesSheet } from './LanguagesSheet';
import { GenealogyGatefold } from './GenealogyGatefold';
import { IconReturn } from './Icons';
import { MyBible } from './MyBible';
import { MapIndicator, ReadingControls } from './ReadingControls';
import { ReaderContext, type AudioCtl, type Overlay, type ReaderCtx } from './ReaderContext';
import { ReadingPage } from './ReadingPage';
import { ScaleInsert } from './ScaleInsert';
import { SearchSheet } from './SearchSheet';
import { SettingsPanel } from './SettingsPanel';
import { ThreadDrawer } from './ThreadDrawer';
import { TimelineStrip } from './TimelineStrip';
import { VellumOverlay } from './VellumOverlay';
import { VerseSheet } from './VerseSheet';
import { WordStudy } from './WordStudy';

export function AppShell() {
  const { lib: ed, version } = useLibrary();
  const { state, update, updateSettings, encounter, hydrated, hadSaved, replace } = useReaderState();
  const [phase, setPhase] = useState<'cover' | 'reading'>('cover');
  const [overlay, setOverlay] = useState<Overlay>(null);
  const [chrome, setChrome] = useState(false);
  const [dir, setDir] = useState(1);
  // counts the reader's own moves (turns and jumps): only these animate a page turn
  const [moves, setMoves] = useState(0);
  const [scrollRequest, setScrollRequest] = useState<{ chapter: string; verse: number; nonce: number } | null>(null);
  const systemReduced = useMedia('(prefers-reduced-motion: reduce)');
  const wide = useMedia('(min-width: 900px)');
  const vw = useViewportWidth();
  const spread = state.settings.spread && vw >= 1360;
  const reduced = state.settings.motion === 'reduce' || (state.settings.motion === 'system' && systemReduced);
  const chapter = ed.chapterByRef.get(state.position.chapter) ?? ed.chapters[0];
  useSync(state, replace, hydrated);

  // The translation being read, and the books around the reader, are loaded as needed.
  useEffect(() => {
    if (!hydrated) return;
    ed.setTranslation(state.settings.translation);
    void ed.init();
  }, [ed, hydrated, state.settings.translation]);
  useEffect(() => {
    if (hydrated) ed.setShowSummaries(state.settings.summaries !== false);
  }, [ed, hydrated, state.settings.summaries]);
  useEffect(() => {
    if (!hydrated) return;
    void ed.ensureChapter(chapter.ref);
    const prev = ed.chapters[chapter.index - 1];
    const next = ed.chapters[chapter.index + 1];
    const t = window.setTimeout(() => {
      if (prev) void ed.ensureChapter(prev.ref);
      if (next) void ed.ensureChapter(next.ref);
    }, 400);
    return () => window.clearTimeout(t);
  }, [ed, hydrated, chapter, version, state.settings.translation]);

  useEffect(() => {
    if (phase !== 'reading') return;
    const warm = () => {
      void ed.ensureMap();
      void ed.ensurePlaces();
    };
    const w = window as Window & { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number };
    const t = window.setTimeout(() => (w.requestIdleCallback ? w.requestIdleCallback(warm, { timeout: 4000 }) : warm()), 1500);
    return () => window.clearTimeout(t);
  }, [ed, phase]);

  // Every screen — phone, tablet, laptop: fit each page to the page actually on screen, so a page is
  // read whole rather than scrolled. Start generous whenever the screen or type changes, then measure
  // how much text a line of this page holds and how much room the page has, and paginate to that.
  const fitKey = `${vw}-${state.settings.fontStep}-${state.settings.lineStep}-${state.settings.legible}-${state.settings.layout}-${spread}-${state.settings.family}`;
  const [vh, setVh] = useState(0);
  useEffect(() => {
    const on = () => setVh(window.innerHeight);
    on();
    window.addEventListener('resize', on);
    return () => window.removeEventListener('resize', on);
  }, []);
  const measured = useRef(false);
  const measuredParts = useRef({ opening: false, title: false });
  const [fitSettled, setFitSettled] = useState(false);
  const FIT_STORE = 'holy-bible.page-fit.v2';
  useEffect(() => {
    if (!hydrated || !vh) return;
    // a screen measured before opens already fitted
    let stored: { key: string; fit: PageFit } | null = null;
    try {
      stored = JSON.parse(localStorage.getItem(FIT_STORE) ?? 'null');
    } catch {}
    const known = stored?.key === `${fitKey}-${vh}` && typeof stored.fit?.opening === 'number' ? stored.fit : null;
    measured.current = !!known;
    measuredParts.current = { opening: !!known, title: !!known };
    // a screen measured before keeps exactly the leaves it had: the reader returns to the same page
    setFitSettled(!!known);
    ed.setPageFit(known ?? { normal: 2400, opening: 140, title: 200 });
  }, [ed, hydrated, fitKey, vh]);
  useEffect(() => {
    // once the leaves fit this screen they stay put: no re-layout under the reader while reading
    if (phase !== 'reading' || !chapter.loaded || !ed.pageFit || fitSettled) return;
    let raf = 0;
    let live = true;
    const t = window.setTimeout(() => {
      raf = requestAnimationFrame(async () => {
        await document.fonts?.ready.catch(() => {});
        const fit = ed.pageFit;
        if (!live || !fit) return;
        let { normal, opening, title } = fit;
        let firstPass = true;
        for (const el of document.querySelectorAll<HTMLElement>('[data-testid="page-scroller"], [data-testid="page-scroller-right"]')) {
          // a leaf: its text column, the chapter openings set in it, and its verses
          const column = el.querySelector<HTMLElement>('[data-leaf-text]');
          const verses = [...el.querySelectorAll<HTMLElement>('.verse[data-verse]')];
          if (!column || verses.length < 2 || el.closest('[data-ghost]')) continue;
          const textH = [...el.querySelectorAll<HTMLElement>('.scripture')].reduce((n, x) => n + x.getBoundingClientRect().height, 0);
          if (textH < 60) continue;
          const sc = el.getBoundingClientRect();
          const col = column.getBoundingClientRect();
          // the leaf ends above the bottom fade and above any control floating over it
          let limit = sc.height - 56;
          const chip = document.querySelector('[data-testid="map-indicator"]')?.getBoundingClientRect();
          if (chip && chip.top > sc.top && chip.top < sc.bottom && chip.left < col.right && chip.right > col.left) limit = Math.min(limit, chip.top - sc.top - 14);
          // positions from the top of the leaf's content, whatever it is scrolled to
          const top = col.top - sc.top + el.scrollTop;
          const bottom = col.bottom - sc.top + el.scrollTop;
          // poetry is reckoned with the room its line ends take (as the layout reckons it), so a page
          // of Psalms and a page of prose give the same measure
          const line = Math.min(90, Math.max(30, fit.normal / 24));
          const poemRoom = (v: HTMLElement) => (v.closest('.scripture-poetry') ? line * 0.55 * (v.querySelector('.poetry-break') ? 2 : 1) : 0);
          const density = verses.reduce((n, v) => n + (v.textContent?.length ?? 0) + poemRoom(v), 0) / textH;
          const opens = [...el.querySelectorAll<HTMLElement>('.chapter-opening')];
          const titles = [...el.querySelectorAll<HTMLElement>('.book-title')];
          const titleH = titles.reduce((n, x) => n + x.getBoundingClientRect().height, 0);
          // the 1611 summaries are reckoned chapter by chapter (by their length), not as part of an opening
          const summaryH = [...el.querySelectorAll<HTMLElement>('.chapter-summary')].reduce((n, x) => n + x.getBoundingClientRect().height + 16, 0);
          const openH = opens.reduce((n, x) => n + x.getBoundingClientRect().height, 0) - titleH - summaryH;
          const overflows = bottom > limit + 2;
          // what a plain leaf of this screen holds: text density times the room for text
          const cap = density * (limit - top) * 0.93;
          if (!measured.current) normal = Math.min(firstPass ? Infinity : normal, cap);
          else if (overflows) normal = Math.min(normal, cap * 0.97);
          // a chapter opening and a book's title page are measured once, the first time one is seen
          if (opens.length > titles.length && !measuredParts.current.opening) {
            opening = (density * openH) / opens.length;
            measuredParts.current.opening = true;
          }
          if (titles.length && !measuredParts.current.title) {
            title = (density * titleH) / titles.length;
            measuredParts.current.title = true;
          }
          firstPass = false;
        }
        if (!firstPass) measured.current = true;
        const changed = ed.setPageFit({ normal, opening, title });
        if (!changed) {
          setFitSettled(true);
          try {
            localStorage.setItem(FIT_STORE, JSON.stringify({ key: `${fitKey}-${vh}`, fit: ed.pageFit }));
          } catch {}
        } else setFitSettled(false);
      });
    }, 60);
    return () => {
      live = false;
      window.clearTimeout(t);
      cancelAnimationFrame(raf);
    };
  }, [ed, phase, version, chapter.ref, chapter.loaded, state.position.page, fitKey, vh, fitSettled]);

  // When a chapter's text arrives, place the reader on the page holding their verse.
  useEffect(() => {
    if (!chapter.loaded) return;
    const page = pageForVerse(chapter.pages, state.position.verse);
    const leafOf = (p: number) => chapter.pages[p]?.leaf ?? p;
    if (page !== state.position.page && !(spread && Math.floor(leafOf(page) / 2) === Math.floor(leafOf(state.position.page) / 2))) update({ position: { ...state.position, page } });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chapter.loaded, chapter.ref, version]);

  // On wide screens the vellum lies alongside: the page steps aside so both texts stay readable.
  const sheetW = Math.min(560, Math.round(vw * 0.46));
  const pageW = spread ? 1320 : 744;
  const aside = wide && !spread && overlay?.kind === 'vellum' ? Math.min(0, vw - sheetW + 96 - (vw / 2 + pageW / 2)) : 0;

  useEffect(() => {
    const root = document.documentElement;
    root.dataset.theme = state.settings.theme;
    root.dataset.motion = reduced ? 'reduce' : 'full';
    root.dataset.legible = state.settings.legible ? 'on' : 'off';
    root.dataset.family = state.settings.family ? 'on' : 'off';
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', phase === 'cover' ? '#1c1714' : state.settings.theme === 'night' ? '#1d1914' : '#f6f0e3');
  }, [state.settings.theme, state.settings.legible, state.settings.family, reduced, phase]);

  useEffect(() => {
    setAmbience(state.settings.sound && state.settings.ambience && phase === 'reading');
  }, [state.settings.sound, state.settings.ambience, phase]);

  useEffect(() => {
    if (!('serviceWorker' in navigator) || process.env.NODE_ENV !== 'production' || process.env.NEXT_PUBLIC_NO_SW) return;
    // On a first visit the opening chapter arrives before the offline worker takes charge, so it is
    // not kept. Once the worker is in charge, ask again for the Bible data already loaded: it keeps it.
    const keep = () =>
      performance
        .getEntriesByType('resource')
        .map((e) => e.name)
        .filter((u) => u.includes('/data/') && u.endsWith('.json'))
        .forEach((u) => void fetch(u).catch(() => {}));
    const first = !navigator.serviceWorker.controller;
    if (first) navigator.serviceWorker.addEventListener('controllerchange', keep, { once: true });
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  }, []);

  const play = useCallback<ReaderCtx['play']>(
    (s) => {
      if (state.settings.sound) sounds[s]();
    },
    [state.settings.sound],
  );

  const recordHistory = useCallback(
    (chapterRef: ChapterRef, verse: number) =>
      update((s) => {
        const history = [{ chapter: chapterRef, verse, at: Date.now() }, ...s.history.filter((h) => h.chapter !== chapterRef)].slice(0, 30);
        return { history };
      }),
    [update],
  );

  const goTo = useCallback<ReaderCtx['goTo']>(
    (chapterRef, verse = 1, opts) => {
      const c = ed.chapterByRef.get(chapterRef);
      if (!c) return;
      const cur = state.position;
      const move = () => {
        const page = pageForVerse(c.pages, verse);
        setDir(c.index > chapter.index || (c.index === chapter.index && page >= cur.page) ? 1 : -1);
        setMoves((m) => m + 1);
        update((s) => ({
          position: { chapter: chapterRef, page, verse },
          returnTo: opts?.keepReturn
            ? opts.returnAt
              ? { chapter: chapterOf(opts.returnAt), verse: parseRef(opts.returnAt).from, page: s.position.page, label: formatRef(opts.returnAt) }
              : { ...s.position, label: formatRef(`${s.position.chapter}.${s.position.verse}`) }
            : chapterRef === s.returnTo?.chapter
              ? null
              : s.returnTo,
        }));
        setScrollRequest({ chapter: chapterRef, verse, nonce: Date.now() });
        if (chapterRef !== cur.chapter) recordHistory(chapterRef, verse);
        play('page');
      };
      if (c.loaded) move();
      else void ed.ensureChapter(chapterRef).then(move);
    },
    [ed, state.position, chapter.index, update, recordHistory, play],
  );

  /**
   * Turn one leaf (or one spread). Leaves run through a book from chapter to chapter, and the book
   * runs on into the next book.
   */
  const turn = useCallback<ReaderCtx['turn']>(
    (delta) => {
      const step = spread ? 2 : 1;
      const leaves = ed.leaves.get(chapter.book.osis) ?? [];
      const here = chapter.pages[state.position.page]?.leaf ?? 0;
      const cur = spread ? Math.floor(here / 2) * 2 : here;
      const target = cur + delta * step;
      setDir(delta);
      setMoves((m) => m + 1);
      const land = (leaf: { segments: { chapter: string; from: number }[]; index: number }) => {
        const seg = leaf.segments[0];
        const c = ed.chapterByRef.get(seg.chapter)!;
        const page = Math.max(0, c.pages.findIndex((p) => p.leaf === leaf.index));
        update({ position: { chapter: c.ref, page, verse: seg.from } });
        if (c.ref !== chapter.ref) recordHistory(c.ref, seg.from);
        play('page');
      };
      if (target >= 0 && target < leaves.length) {
        land(leaves[target]);
        return true;
      }
      // into the next book (its first leaf) or back into the previous one (its last leaf or spread)
      const bookChapters = ed.chapters.filter((c) => c.book.osis === chapter.book.osis);
      const other = delta > 0 ? ed.chapters[bookChapters[bookChapters.length - 1].index + 1] : ed.chapters[bookChapters[0].index - 1];
      if (!other) return false;
      const move = () => {
        const ls = ed.leaves.get(other.book.osis) ?? [];
        if (!ls.length) return;
        const i = delta > 0 ? 0 : spread ? Math.floor((ls.length - 1) / 2) * 2 : ls.length - 1;
        land(ls[i]);
      };
      if (other.loaded) move();
      else void ed.ensureChapter(other.ref).then(move);
      return true;
    },
    [spread, state.position.page, chapter, ed, update, recordHistory, play],
  );

  // While the pages are still being fitted to the screen, the reader's place is the verse they asked for.
  const settledRef = useRef(fitSettled);
  settledRef.current = fitSettled;
  // Only the leaf (or spread) being read may move the reader's place — never a leaf turning away —
  // and only within the chapter being read.
  const onVerseInView = useCallback(
    (ref: string) =>
      settledRef.current &&
      update((s) => {
        if (chapterOf(ref) !== s.position.chapter) return {};
        const c = ed.chapterByRef.get(s.position.chapter);
        const here = c?.pages[s.position.page]?.leaf ?? -1;
        const v = parseRef(ref).from;
        const page = c ? pageForVerse(c.pages, v) : -1;
        const leaf = c?.pages[page]?.leaf ?? -2;
        const sameLeaf = spread ? Math.floor(leaf / 2) === Math.floor(here / 2) : leaf === here;
        return v !== s.position.verse && sameLeaf ? { position: { ...s.position, verse: v } } : {};
      }),
    [update, ed, spread],
  );

  // Verses that come into view together (two pages of a spread) are recorded in the order they are
  // read, so "you first read of …" always names the earlier verse.
  const seen = useRef<Set<VerseRef>>(new Set());
  const encounterVerse = useCallback(
    (ref: VerseRef) => {
      const first = seen.current.size === 0;
      seen.current.add(ref);
      if (!first) return;
      requestAnimationFrame(() => {
        const refs = [...seen.current].sort((a, b) => canonicalIndex(a) - canonicalIndex(b));
        seen.current.clear();
        for (const r of refs) {
          const e = ed.entities.get(r);
          if (e) encounter(r, { places: e.places.map((h) => h.id), people: e.people, phrases: e.phrases });
        }
      });
    },
    [ed, encounter],
  );

  const toggleBookmark = useCallback(() => {
    update((s) => {
      const { chapter: c, verse, page } = s.position;
      const here = s.bookmarks.find((b) => b.chapter === c && pageForVerse(ed.chapterByRef.get(c)!.pages, b.verse) === page);
      if (here) return { bookmarks: s.bookmarks.filter((b) => b.id !== here.id) };
      const colors = ['crimson', 'green', 'blue'] as const;
      return { bookmarks: [...s.bookmarks, { id: `bm-${Date.now()}`, chapter: c, verse, page, color: colors[s.bookmarks.length % 3], createdAt: Date.now() }] };
    });
    play('tap');
  }, [update, ed, play]);

  // First visit: say once, quietly, that the tools are a tap away (the bars hide while reading).
  const [hint, setHint] = useState(false);
  useEffect(() => {
    if (phase !== 'reading') return;
    let seen = true;
    try {
      seen = !!localStorage.getItem('holy-bible.hint-tools');
      localStorage.setItem('holy-bible.hint-tools', '1');
    } catch {}
    if (seen) return;
    const show = window.setTimeout(() => setHint(true), 1200);
    const hide = window.setTimeout(() => setHint(false), 7000);
    return () => {
      window.clearTimeout(show);
      window.clearTimeout(hide);
    };
  }, [phase]);
  useEffect(() => {
    if (chrome || overlay) setHint(false);
  }, [chrome, overlay]);

  const open = useCallback((o: Overlay) => {
    setChrome(false);
    setOverlay(o);
  }, []);
  const close = useCallback(() => setOverlay(null), []);

  // ------------------------------------------------------------------ listening
  const [audioState, setAudioState] = useState<{ playing: boolean; ref: VerseRef | null; sleepAt: number | null }>({ playing: false, ref: null, sleepAt: null });
  const source = recorded.available() ? recorded : deviceVoice;
  const goToRef = useRef(goTo);
  goToRef.current = goTo;
  const audio: AudioCtl = {
    ...audioState,
    available: source.available(),
    start: (from) => {
      const start = from ?? `${chapter.ref}.${state.position.verse}`;
      const c = ed.chapterByRef.get(chapterOf(start))!;
      const run = (cc: typeof c, fromVerse: number) => {
        const verses = cc.verses.filter((v) => v.verse >= fromVerse);
        setAudioState((a) => ({ ...a, playing: true, ref: verses[0]?.ref ?? null }));
        source.play(verses, {
          rate: state.settings.audioRate,
          voice: state.settings.audioVoice,
          onVerse: (v) => {
            setAudioState((a) => ({ ...a, ref: v.ref }));
            update({ audio: { ref: v.ref } });
            const pos = ed.chapterByRef.get(chapterOf(v.ref))!;
            const onPage = pos.pages[pageForVerse(pos.pages, v.verse)];
            if (onPage && onPage.from === v.verse && v.verse !== fromVerse) goToRef.current(pos.ref, v.verse);
          },
          onEnd: () => {
            const next = ed.chapters[cc.index + 1];
            if (!next || (audioStateRef.current.sleepAt && Date.now() > audioStateRef.current.sleepAt)) {
              setAudioState((a) => ({ ...a, playing: false, sleepAt: null }));
              return;
            }
            void ed.ensureChapter(next.ref).then(() => {
              goToRef.current(next.ref, 1);
              run(next, 1);
            });
          },
        });
      };
      if (c.loaded) run(c, parseRef(start).from);
      else void ed.ensureChapter(c.ref).then(() => run(c, parseRef(start).from));
    },
    pause: () => {
      source.stop();
      setAudioState((a) => ({ ...a, playing: false }));
    },
    stop: () => {
      source.stop();
      setAudioState({ playing: false, ref: null, sleepAt: null });
    },
    setSleep: (m) => setAudioState((a) => ({ ...a, sleepAt: m ? Date.now() + m * 60000 : null })),
  };
  const audioStateRef = useRef(audioState);
  audioStateRef.current = audioState;
  useEffect(() => {
    if (!audioState.sleepAt || !audioState.playing) return;
    const t = window.setTimeout(() => {
      source.stop();
      setAudioState((a) => ({ ...a, playing: false, sleepAt: null }));
    }, Math.max(0, audioState.sleepAt - Date.now()));
    return () => window.clearTimeout(t);
  }, [audioState.sleepAt, audioState.playing, source]);

  useEffect(() => {
    if (phase !== 'reading') return;
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (overlay && t.closest('input, textarea, select, [role="slider"]')) {
        if (e.key === 'Escape') setOverlay(null);
        return;
      }
      if (e.key === 'Escape') {
        if (overlay) setOverlay(null);
        else if (state.focus) update({ focus: false });
        else setChrome(false);
        return;
      }
      if (overlay || e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === 'ArrowRight' || e.key === 'PageDown') turn(1);
      else if (e.key === 'ArrowLeft' || e.key === 'PageUp') turn(-1);
      else if (e.key === 'f') update({ focus: !state.focus });
      else if (e.key === 'm') open({ kind: 'atlas' });
      else if (e.key === 't') open({ kind: 'thread', id: state.followThread ?? ed.threads[0]?.id ?? 'shepherd' });
      else if (e.key === 'b') toggleBookmark();
      else if (e.key === '/' || e.key === 's') {
        e.preventDefault();
        open({ kind: 'search' });
      } else if (e.key === 'c') open({ kind: 'contents' });
      else if (e.key === 'n') {
        const next = ed.chapters[chapter.index + 1];
        if (next) goTo(next.ref, 1);
      } else if (e.key === 'p') {
        const prev = ed.chapters[chapter.index - 1];
        if (prev) goTo(prev.ref, 1);
      } else if (e.key === ' ' && t === document.body) setChrome((c) => !c);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [phase, overlay, state.focus, state.followThread, turn, update, open, ed, toggleBookmark, chapter.index, goTo]);

  const ctx: ReaderCtx = { ed, version, chapter, state, reduced, wide, spread, overlay, open, close, goTo, turn, update, updateSettings, play, encounterVerse, toggleBookmark, audio };
  const continueLabel = hydrated && hadSaved ? formatRef(`${state.position.chapter}.${state.position.verse}`) : null;
  const insert = overlay?.kind === 'insert' ? ed.inserts.find((i) => i.id === overlay.id) : undefined;
  const focusOf = overlay?.kind === 'insert' ? overlay.focus ?? insert?.focus : undefined;

  return (
    <ReaderContext.Provider value={ctx}>
      <main className="desk fixed inset-0 overflow-hidden" data-phase={phase} data-page-fit={fitSettled ? 'settled' : 'measuring'}>
        {phase === 'reading' && (
          <motion.div
            className="absolute inset-0 pb-[6px] pt-[6px] md:pb-5 md:pt-5"
            initial={reduced ? { opacity: 0 } : { opacity: 0, scale: 0.992 }}
            animate={{ opacity: 1, scale: 1, x: aside }}
            transition={{ duration: reduced ? 0.15 : 0.38, ease: [0.2, 0, 0, 1] }}
          >
            <ReadingPage onToggleChrome={() => setChrome((c) => !c)} onVerseInView={onVerseInView} scrollRequest={scrollRequest} dir={dir} moves={moves} />
          </motion.div>
        )}

        {phase === 'reading' && state.returnTo && !state.focus && overlay?.kind !== 'vellum' && (
          <motion.button
            type="button"
            initial={{ opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            onClick={() => {
              const r = state.returnTo!;
              update({ returnTo: null });
              goTo(r.chapter, r.verse);
            }}
            className="chrome fixed left-1/2 top-[max(12px,env(safe-area-inset-top))] z-20 flex min-h-[40px] items-center gap-2 rounded-full border px-4 font-display text-[14px] italic text-[var(--ink-muted)] shadow-sm"
            style={{ x: '-50%' }}
            data-testid="return-pill"
          >
            <IconReturn width={16} height={16} /> Return to {state.returnTo.label}
          </motion.button>
        )}

        {phase === 'reading' && <MapIndicator lifted={chrome || (FEATURES.voice && (audio.playing || !!audio.ref))} />}
        <AnimatePresence>
          {hint && (
            <motion.p
              key="hint"
              role="status"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              className="chrome pointer-events-none fixed left-1/2 top-[max(14px,env(safe-area-inset-top))] z-20 whitespace-nowrap rounded-full border px-4 py-2 font-display text-[13.5px] italic text-[var(--ink-muted)] shadow-sm"
              style={{ x: '-50%' }}
              data-testid="hint-tools"
            >
              Tap the page for the tools: atlas, timeline, original words…
            </motion.p>
          )}
        </AnimatePresence>
        {phase === 'reading' && wide && !state.focus && <ThumbIndex />}
        {phase === 'reading' && <ReadingControls visible={chrome && !overlay} onHide={() => setChrome(false)} />}
        {FEATURES.voice && phase === 'reading' && (audio.playing || audio.ref) && !overlay && <AudioBar lifted={chrome} />}

        <AnimatePresence>
          {overlay?.kind === 'vellum' && <VellumOverlay key={'v' + overlay.id + (overlay.reverseTarget ?? '')} id={overlay.id} reverseTarget={overlay.reverseTarget} wide={wide} />}
          {overlay?.kind === 'atlas' && <Atlas key="atlas" layer={overlay.layer} segment={overlay.segment} focusPlace={overlay.place} />}
          {overlay?.kind === 'place' && <PlaceSheet key={'p' + overlay.id} id={overlay.id} />}
          {overlay?.kind === 'person' && <PersonSheet key={'q' + overlay.id} id={overlay.id} />}
          {overlay?.kind === 'phrase' && <PhraseSheet key={'f' + overlay.id} id={overlay.id} />}
          {overlay?.kind === 'thread' && <ThreadDrawer key="thread" id={overlay.id} startRef={overlay.ref} />}
          {insert?.kind === 'context' && <ContextInsert key="insert" id={insert.id} />}
          {insert?.kind === 'scale' && <ScaleInsert key="scale" focus={focusOf} />}
          {insert?.kind === 'genealogy' && <GenealogyGatefold key={'gen' + insert.id} focus={focusOf} />}
          {(insert?.kind === 'timeline' || overlay?.kind === 'timeline') && <TimelineStrip key="timeline" />}
          {overlay?.kind === 'settings' && <SettingsPanel key="settings" />}
          {overlay?.kind === 'contents' && <Contents key={'contents' + (overlay.division ?? '')} tab={overlay.tab} book={overlay.book} division={overlay.division} />}
          {overlay?.kind === 'search' && <SearchSheet key="search" q={overlay.q} />}
          {overlay?.kind === 'verse' && <VerseSheet key={'vs' + overlay.ref} verseRef={overlay.ref} />}
          {overlay?.kind === 'compare' && <CompareSheet key={'cmp' + overlay.ref} verseRef={overlay.ref} />}
          {overlay?.kind === 'words' && <WordStudy key={'w' + overlay.ref} verseRef={overlay.ref} />}
          {overlay?.kind === 'mine' && <MyBible key="mine" tab={overlay.tab} />}
          {overlay?.kind === 'family' && <FamilyPanel key="family" />}
          {overlay?.kind === 'languages' && <LanguagesSheet key="languages" />}
          {overlay?.kind === 'aramaic' && <AramaicSheet key="aramaic" focus={overlay.focus} />}
          {overlay?.kind === 'back' && <BackMatter key="back" tab={overlay.tab} />}
          {overlay?.kind === 'book' && <BookSheet key={'book' + overlay.osis} osis={overlay.osis} />}
          {overlay?.kind === 'original' && <OriginalSheet key={'orig' + overlay.chapter + overlay.from} chapterRef={overlay.chapter} from={overlay.from} to={overlay.to} />}
          {overlay?.kind === 'deep' && <DeepSheet key={'deep' + overlay.chapter + (overlay.verse ?? '')} chapterRef={overlay.chapter} verse={overlay.verse} tab={overlay.tab} story={overlay.story} />}
        </AnimatePresence>

        {phase === 'cover' && (
          <BibleCover
            continueLabel={continueLabel}
            leafTitle={{ ...(chapter.book.titleParts ?? { pre: '', main: chapter.book.name.toUpperCase(), post: '' }), chapter: chapter.number }}
            ready={() => Promise.all([ed.init(), ed.ensureChapter(chapter.ref)])}
            reduced={reduced}
            onOpenStart={() => play('unfold')}
            onOpened={() => {
              setPhase('reading');
              const c = ed.chapterByRef.get(state.position.chapter) ?? ed.chapters[0];
              const page = pageForVerse(c.pages, state.position.verse);
              if (page !== state.position.page || c.ref !== state.position.chapter) update({ position: { chapter: c.ref, page, verse: state.position.verse } });
              recordHistory(state.position.chapter, state.position.verse);
              setScrollRequest({ chapter: state.position.chapter, verse: state.position.verse, nonce: Date.now() });
            }}
          />
        )}
      </main>
    </ReaderContext.Provider>
  );
}

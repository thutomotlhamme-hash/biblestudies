/**
 * The Library — the whole Bible and every supplementary layer, loaded lazily.
 *
 * Scripture comes only through a TranslationAdapter. Supplementary layers are separate files
 * (public/data/study) and refer to verses by reference or by verse ordinal. Nothing here ever
 * alters Scripture: name spans are character ranges, applied by wrapping, never by rewriting.
 *
 * Loading is per book: opening a chapter loads that book's text and its study layer (names, the
 * connections that touch it, journey anchors, events). Registries (all places, all people, the
 * timeline, the atlas) load only when a view needs them. Components read synchronously and
 * re-render when the library's version changes (see useLibrary).
 */
import curatedChapters from '@content/meta/chapters.json';
import curatedInserts from '@content/meta/inserts.json';
import { fetchJson } from '@/lib/library/base';
import { isEditorialPreview, visibleByStatus } from './editorial';
import { allBooks, canonicalIndex, chapterOf, getBook, ordinalOf, parseRef, refOfOrdinal } from './refs';
import { DEFAULT_TRANSLATION, getTranslation, type TranslationAdapter } from './translation';
import type {
  Chapter,
  ChapterMeta,
  ChapterRef,
  ContextArtifact,
  AramaicData,
  CrossReference,
  DeepItem,
  DeepStory,
  Editorial,
  EvidenceLevel,
  Genealogy,
  Journey,
  Leaf,
  MapBase,
  Measurements,
  PrintBook,
  XrefBook,
  Page,
  Person,
  Phrase,
  Place,
  Scale,
  Thread,
  TimelineEvent,
  Verse,
  VerseEntities,
  VerseRef,
} from './types';

/**
 * A leaf's capacity in characters, measured on this screen: `normal` for plain text, less the room a
 * chapter opening takes (`opening`: numeral, heading, ornament) and a book's title page (`title`).
 */
export interface PageFit {
  normal: number;
  opening: number;
  title: number;
}

/**
 * Lay a whole book out on leaves, the way a printed Bible runs: when a chapter ends partway down a
 * leaf, the next chapter opens there. A book always begins on a fresh leaf. A verse is never split.
 * Layout only — no character of Scripture is touched.
 */
export function layoutBook(book: string, chapters: Chapter[], fit: PageFit | null, extra: (c: Chapter) => number = () => 0): Leaf[] {
  const cap = fit?.normal ?? 1150;
  const opening = fit?.opening ?? 260;
  const title = fit?.title ?? 260;
  const leaves: Leaf[] = [];
  let cur: Leaf = { index: 0, book, segments: [] };
  let used = 0;
  const close = () => {
    leaves.push(cur);
    cur = { index: leaves.length, book, segments: [] };
    used = 0;
  };
  for (const c of chapters) {
    const verses = c.verses;
    if (!verses.length) continue;
    const cost = opening + (c.number === 1 ? title : 0) + extra(c);
    // a chapter opens here only if its opening and at least its first verse fit; else on the next leaf
    if (cur.segments.length && used + cost + verses[0].text.length > cap) close();
    used += cost;
    let seg = { chapter: c.ref, from: verses[0].verse, to: verses[0].verse - 1, opens: true };
    cur.segments.push(seg);
    // poetry is set a verse to a line, its second half indented on a line of its own: room for the line ends
    const line = Math.min(90, Math.max(30, cap / 24));
    const poem = (v: Verse) => (c.book.poetry ? line * 0.55 + (poetryTurn(v.text) > 0 ? line * 0.55 : 0) : 0);
    for (const v of verses) {
      if (seg.to >= seg.from && used + v.text.length + poem(v) > cap) {
        close();
        seg = { chapter: c.ref, from: v.verse, to: v.verse - 1, opens: false };
        cur.segments.push(seg);
      }
      used += v.text.length + 1 + poem(v);
      seg.to = v.verse;
    }
  }
  if (cur.segments.length) leaves.push(cur);
  return leaves;
}

/** Where a verse of poetry turns: just after its first colon, when both halves are lines in their own right. */
export function poetryTurn(text: string): number {
  const i = text.indexOf(': ');
  return i >= 14 && text.length - i > 16 ? i + 2 : -1;
}

/**
 * Split a chapter into pages of roughly equal reading length (layout only, never Scripture).
 * With `fit` (measured on this screen) pages are filled up to what the page can show, so the text is
 * read on the page instead of scrolled within it; a verse is never split.
 */
export function paginate(verses: Verse[], breaks?: number[]): Page[] {
  if (!verses.length) return [{ index: 0, from: 1, to: 1 }];
  if (breaks) return breaks.map((from, i) => ({ index: i, from, to: (breaks[i + 1] ?? verses.length + 1) - 1 }));
  const TARGET = 1150; // characters per page, tuned for a phone-sized page at the default size
  const total = verses.reduce((n, v) => n + v.text.length, 0);
  const count = Math.max(1, Math.round(total / TARGET));
  const per = total / count;
  const pages: Page[] = [];
  let acc = 0;
  let from = 1;
  verses.forEach((v, i) => {
    acc += v.text.length;
    const boundary = acc >= per * (pages.length + 1) - v.text.length * 0.4;
    if ((boundary && pages.length < count - 1) || i === verses.length - 1) {
      pages.push({ index: pages.length, from, to: v.verse });
      from = v.verse + 1;
    }
  });
  return pages;
}

// Where in the story a chapter sits — used to choose the Atlas layer to open. Curated chapters override.
function eraOf(book: string, ch: number): string {
  if (book === 'Gen') return ch <= 11 ? 'primeval' : ch <= 25 ? 'abraham' : ch <= 36 ? 'jacob' : 'joseph';
  if (['Exod', 'Lev', 'Num', 'Deut'].includes(book)) return book === 'Exod' && ch <= 19 ? 'exodus' : 'wilderness';
  if (book === 'Josh') return 'conquest';
  if (book === 'Judg' || book === 'Ruth') return book === 'Ruth' ? 'ruth' : 'judges';
  if (['1Sam', '2Sam', '1Chr'].includes(book)) return 'david';
  if (['1Kgs', '2Kgs', '2Chr'].includes(book)) return book === '1Kgs' && ch >= 17 ? 'elijah' : 'kings';
  if (['Ezra', 'Neh', 'Esth', 'Hag', 'Zech', 'Mal'].includes(book)) return 'return';
  if (['Jer', 'Lam', 'Ezek', 'Dan'].includes(book)) return 'exile';
  if (['Matt', 'Mark', 'Luke', 'John'].includes(book)) return 'gospel';
  if (book === 'Acts') return 'acts';
  return getBook(book).testament === 'NT' ? 'church' : 'prophets';
}

type Mini = Record<string, [string, string, string, number | null, number | null]>;
interface StudyBook {
  book: string;
  spans: Record<string, [number, number, 'l' | 'p', string][]>;
  places: Mini;
  people: Record<string, [string, string | null]>;
  connections: CrossReference[];
  machineProvenance: { evidenceLevel: EvidenceLevel; source: string; notes: string; editorial: Editorial };
  journeys: { journey: string; segment: string; ref: VerseRef }[];
  events: { id: string; ref: VerseRef; label: string; year: number; certainty: string }[];
  chronology: Record<string, number>;
}
type WithV<T> = T & { v?: number[] };
export interface DeepIndex {
  name: string;
  tagline: string;
  label: string;
  note: string;
  levels: Record<string, string>;
  books: Record<string, string[]>;
  stories: string[];
}

export interface BookEvent {
  id: string;
  ref: VerseRef;
  label: string;
  year: number;
  certainty: string;
}

export class Library {
  version = 0;
  chapters: Chapter[] = [];
  chapterByRef = new Map<ChapterRef, Chapter>();
  places: Place[] = [];
  placeById = new Map<string, Place>();
  people: Person[] = [];
  personById = new Map<string, Person>();
  journeys: Journey[] = [];
  certaintyLegend: Record<string, string> = {};
  distanceNote = '';
  connections: CrossReference[] = [];
  private connectionIds = new Set<string>();
  phrases: Phrase[] = [];
  threads: Thread[] = [];
  threadPassages = new Map<string, VerseRef[]>();
  timeline: TimelineEvent[] = [];
  timelineLabels: string[] = [];
  traditionalNote = '';
  genealogy!: Genealogy;
  genealogies: Genealogy[] = [];
  measurements!: Measurements;
  scale: Scale | null = null;
  inserts: ContextArtifact[] = [];
  map: MapBase | null = null;
  chronologyModel = '';
  translation: TranslationAdapter;
  /** Name spans are character ranges in the KJV text, so the KJV is always loaded alongside. */
  readonly kjv: TranslationAdapter;
  entities = new Map<VerseRef, VerseEntities>();
  occurrences = { places: new Map<string, VerseRef[]>(), people: new Map<string, VerseRef[]>(), phrases: new Map<string, VerseRef[]>() };
  events = new Map<string, BookEvent[]>();
  segmentsByRef = new Map<VerseRef, { journey: string; segment: string }[]>();
  /** Aramaic in Scripture (supplementary): the Old Testament passages and the New Testament words. */
  aramaic: AramaicData | null = null;
  aramaicVerses = new Set<VerseRef>();
  aramaicPassageAt = new Map<VerseRef, AramaicData['passages'][number]>();
  aramaicWordsAt = new Map<VerseRef, { id: string; start: number; end: number }[]>();
  /** Section headings (supplementary): event titles placed where each event begins. */
  headings = new Map<VerseRef, { label: string; to: VerseRef; event: string }>();
  headingsSource = '';
  /** Deep Made Simple — supplementary layer for the covered chapters (study/deep/). */
  deep = { index: null as DeepIndex | null, items: new Map<ChapterRef, DeepItem[]>(), stories: [] as DeepStory[], storiesByChapter: new Map<ChapterRef, string[]>() };
  /** Page capacity measured on this screen (characters); null keeps the default pagination. */
  pageFit: PageFit | null = null;
  ready = false;
  registries = { places: false, people: false, timeline: false, map: false };
  errors: string[] = [];

  private listeners = new Set<() => void>();
  private study = new Map<string, StudyBook>();
  private bookLoads = new Map<string, Promise<void>>();
  private phraseByOrdinal = new Map<number, string[]>();
  private threadOrdinals = new Map<string, number[]>();
  private initP: Promise<void> | null = null;
  private regP = new Map<string, Promise<void>>();

  constructor(translationId = DEFAULT_TRANSLATION) {
    this.translation = getTranslation(translationId);
    this.kjv = getTranslation('kjv');
    const metas = new Map((curatedChapters as ChapterMeta[]).map((m) => [m.ref, m]));
    for (const b of allBooks()) {
      b.verses!.forEach((count, i) => {
        const ref = `${b.osis}.${i + 1}`;
        const m = metas.get(ref);
        const c: Chapter = {
          ref,
          era: m?.era ?? eraOf(b.osis, i + 1),
          chrono: m?.chrono ?? 0,
          pageBreaks: m?.pageBreaks,
          book: b,
          number: i + 1,
          verses: [],
          pages: [{ index: 0, from: 1, to: count }],
          index: this.chapters.length,
          verseCount: count,
          loaded: false,
          year: null,
        };
        this.chapters.push(c);
        this.chapterByRef.set(ref, c);
      });
    }
    this.genealogy = { id: 'matthew-1', title: '', evidence: 'Matt.1.1', nodes: [], edges: [], evidenceLevel: 'A', source: '', editorial: { author: '', status: 'draft', reviewedBy: null, reviewedAt: null } };
    this.measurements = { cubit: { common: 0.4572, long: 0.524, note: '' }, items: [], evidenceLevel: 'A', source: '', editorial: this.genealogy.editorial };
  }

  // ------------------------------------------------------------------ subscription
  subscribe = (fn: () => void) => {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  };
  getVersion = () => this.version;
  private bump() {
    this.version++;
    for (const l of this.listeners) l();
  }

  // ------------------------------------------------------------------ core
  init(): Promise<void> {
    if (this.initP) return this.initP;
    this.initP = (async () => {
      const [journeys, threads, phrases, gens, scale, chron, deepIndex, deepStories, headings, aramaic] = await Promise.all([
        fetchJson<{ certaintyLegend: Record<string, string>; distanceNote: string; journeys: Journey[] }>('study/journeys.json'),
        fetchJson<{ threads: WithV<Thread>[] }>('study/threads.json'),
        fetchJson<{ phrases: WithV<Phrase>[] }>('study/phrases.json'),
        fetchJson<{ genealogies: Genealogy[] }>('study/genealogies.json'),
        fetchJson<Scale & { sets: { id: string; items: Measurements['items'] }[] }>('study/scale.json'),
        fetchJson<{ model: string; chapters: Record<string, number> }>('study/chronology.json'),
        // Deep Made Simple is optional: the Bible reads without it.
        fetchJson<DeepIndex>('study/deep/index.json').catch(() => null),
        fetchJson<{ stories: DeepStory[] }>('study/deep/stories.json').catch(() => ({ stories: [] })),
        fetchJson<{ source: string; editorial: Editorial; headings: Record<VerseRef, { label: string; to: VerseRef; event: string }> }>('study/headings.json').catch(() => null),
        fetchJson<AramaicData>('study/aramaic.json').catch(() => null),
      ]);
      if (aramaic && visibleByStatus([aramaic]).length) {
        this.aramaic = aramaic;
        for (const p of aramaic.passages) for (const r of p.refs) {
          this.aramaicVerses.add(r);
          this.aramaicPassageAt.set(r, p);
        }
        for (const w of aramaic.words) for (const pl of w.places) this.aramaicWordsAt.set(pl.ref, [...(this.aramaicWordsAt.get(pl.ref) ?? []), { id: w.id, start: pl.start, end: pl.end }]);
      }
      if (headings && visibleByStatus([headings]).length) {
        this.headingsSource = headings.source;
        for (const [ref, h] of Object.entries(headings.headings)) this.headings.set(ref, h);
      }
      this.deep.index = deepIndex;
      this.deep.stories = visibleByStatus(deepStories.stories);
      this.journeys = visibleByStatus(journeys.journeys);
      this.certaintyLegend = journeys.certaintyLegend;
      this.distanceNote = journeys.distanceNote;
      for (const j of this.journeys) for (const s of j.segments) for (const v of s.verses) {
        const list = this.segmentsByRef.get(v) ?? [];
        list.push({ journey: j.id, segment: s.id });
        this.segmentsByRef.set(v, list);
      }
      this.threads = visibleByStatus(threads.threads);
      for (const t of threads.threads) this.threadOrdinals.set(t.id, t.v ?? []);
      this.phrases = visibleByStatus(phrases.phrases);
      for (const p of phrases.phrases) {
        const refs = (p.v ?? []).map(refOfOrdinal);
        this.occurrences.phrases.set(p.id, refs);
        for (const n of p.v ?? []) this.phraseByOrdinal.set(n, [...(this.phraseByOrdinal.get(n) ?? []), p.id]);
      }
      this.genealogies = visibleByStatus(gens.genealogies);
      this.genealogy = this.genealogies.find((g) => g.id === 'matthew-1') ?? this.genealogy;
      this.scale = scale;
      const tab = scale.sets.find((s) => s.id === 'tabernacle');
      this.measurements = { cubit: { common: scale.units.cubit.common!, long: scale.units.cubit.long!, note: scale.units.cubit.note }, items: tab?.items ?? [], evidenceLevel: scale.evidenceLevel, source: scale.source, editorial: scale.editorial };
      this.chronologyModel = chron.model;
      for (const [k, y] of Object.entries(chron.chapters)) {
        const c = this.chapterByRef.get(k);
        if (c) c.year = y;
      }
      // chronological rank for every chapter: curated journey chapters first by their curated rank,
      // then by traditional year, then canonical order
      this.inserts = [...visibleByStatus(curatedInserts as ContextArtifact[]), ...this.generatedInserts()];
      this.ready = true;
      this.bump();
    })();
    this.initP.catch((e) => {
      this.errors.push(String(e));
      this.initP = null;
      this.bump();
    });
    return this.initP;
  }

  private generatedInserts(): ContextArtifact[] {
    const ed: Editorial = { author: 'Claude (AI draft)', status: 'draft', reviewedBy: null, reviewedAt: null };
    const out: ContextArtifact[] = [];
    for (const s of this.scale?.sets ?? []) {
      if (s.id === 'tabernacle') continue;
      out.push({ id: `insert-scale-${s.id}`, kind: 'scale', anchorVerse: s.anchor, title: s.title, subtitle: 'Measurements as Scripture gives them', focus: s.id, editorial: ed, evidenceLevel: 'A' });
    }
    for (const g of this.genealogies) {
      if (g.kind === 'matthew') continue;
      out.push({ id: `insert-genealogy-${g.id}`, kind: 'genealogy', anchorVerse: g.evidence, title: g.title, subtitle: 'As written', focus: g.id, editorial: ed, evidenceLevel: 'A' });
    }
    return out;
  }

  // ------------------------------------------------------------------ translation
  setTranslation(id: string) {
    if (id === this.translation.translation.id) return;
    this.translation = getTranslation(id);
    for (const c of this.chapters) {
      c.loaded = false;
      c.verses = [];
    }
    this.leaves.clear();
    this.bookLoads.clear();
    this.bump();
  }

  /** Re-lay out every loaded book for a measured page capacity (layout only). Returns true when the pages changed. */
  setPageFit(fit: PageFit | null): boolean {
    const next = fit && { normal: Math.max(250, Math.round(fit.normal)), opening: Math.max(0, Math.round(fit.opening)), title: Math.max(0, Math.round(fit.title)) };
    const same = (a: number, b: number) => Math.abs(a - b) <= Math.max(8, b * 0.03);
    if (next === this.pageFit || (next && this.pageFit && same(next.normal, this.pageFit.normal) && same(next.opening, this.pageFit.opening) && same(next.title, this.pageFit.title))) return false;
    this.pageFit = next;
    for (const book of this.leaves.keys()) this.layout(book);
    this.bump();
    return true;
  }

  /** The leaves of each loaded book, in order. */
  leaves = new Map<string, Leaf[]>();

  /** The KJV as printed, per book: Psalm titles, the 1611 chapter summaries, the words of Jesus. */
  print = new Map<string, PrintBook>();
  /** Whether the 1611 chapter summaries are set at chapter openings (they take room on the page). */
  showSummaries = true;
  /** Centre-column cross-references, per book (loaded when a verse asks for them). */
  xrefs = new Map<string, XrefBook>();
  private xrefLoads = new Map<string, Promise<XrefBook | null>>();

  /** Room (in characters of text) a chapter's opening takes beyond the numeral: its title and summary. */
  private openingExtra(c: Chapter): number {
    const p = this.print.get(c.book.osis);
    if (!p) return 0;
    const kjv = this.translation.translation.id === 'kjv';
    const n = String(c.number);
    const t = this.titleOf(c.ref);
    const title = t ? t.length + 60 : 0;
    const letters = kjv ? Object.keys(p.letters).filter((k) => k.startsWith(n + '.')).length * 70 : 0;
    const summary = this.showSummaries && this.summaryOf(c.ref) ? Math.round(p.summaries[n].length * 0.85) + 80 : 0;
    return title + letters + summary;
  }

  /** The Psalm title over a chapter (KJV only: other translations print it inside verse 1). */
  titleOf(chapter: ChapterRef): string | undefined {
    const [b, n] = chapter.split('.');
    // a translation that sets its Psalm titles apart (the BSB) gives its own; the KJV's come from print
    const own = this.translation.title?.(b, Number(n));
    if (own) return own;
    if (this.translation.translation.id !== 'kjv') return undefined;
    return this.print.get(b)?.titles[n];
  }

  /** The 1611 summary of a chapter — English, so shown only beside an English translation. */
  summaryOf(chapter: ChapterRef): string | undefined {
    if (this.translation.translation.language !== 'en') return undefined;
    const [b, n] = chapter.split('.');
    return this.print.get(b)?.summaries[n];
  }

  /** A Hebrew letter set over a verse of Psalm 119 (KJV). */
  letterAt(ref: VerseRef): string | undefined {
    if (this.translation.translation.id !== 'kjv') return undefined;
    const p = parseRef(ref);
    return this.print.get(p.book)?.letters[`${p.chapter}.${p.from}`];
  }

  /** Words of Jesus in a verse, as KJV character ranges. */
  redAt(ref: VerseRef): [number, number][] | undefined {
    const p = parseRef(ref);
    return this.print.get(p.book)?.red[`${p.chapter}.${p.from}`];
  }

  setShowSummaries(on: boolean) {
    if (on === this.showSummaries) return;
    this.showSummaries = on;
    for (const book of this.leaves.keys()) this.layout(book);
    this.bump();
  }

  /** Cross-references for a verse (loads the book's centre column once). */
  async ensureXrefs(book: string): Promise<XrefBook | null> {
    if (this.xrefs.has(book)) return this.xrefs.get(book)!;
    let p = this.xrefLoads.get(book);
    if (!p) {
      p = fetchJson<XrefBook>(`study/xrefs/${book}.json`).then(
        (x) => {
          this.xrefs.set(book, x);
          this.bump();
          return x;
        },
        () => null,
      );
      this.xrefLoads.set(book, p);
    }
    return p;
  }

  xrefsFor(ref: VerseRef): [string, number][] {
    const p = parseRef(ref);
    return this.xrefs.get(p.book)?.refs[`${p.chapter}.${p.from}`] ?? [];
  }

  private layout(book: string) {
    const chapters = this.chapters.filter((c) => c.book.osis === book && c.loaded);
    const leaves = layoutBook(book, chapters, this.pageFit, (c) => this.openingExtra(c));
    this.leaves.set(book, leaves);
    for (const c of chapters) c.pages = [];
    for (const l of leaves)
      for (const s of l.segments) {
        const c = this.chapterByRef.get(s.chapter)!;
        c.pages.push({ index: c.pages.length, from: s.from, to: s.to, leaf: l.index });
      }
  }

  /** The leaf a chapter page is printed on. */
  leafOf(chapter: Chapter, page: number): Leaf | undefined {
    const p = chapter.pages[page] ?? chapter.pages[0];
    return p?.leaf === undefined ? undefined : this.leaves.get(chapter.book.osis)?.[p.leaf];
  }

  isBookLoaded(book: string) {
    return this.translation.hasBook(book) && this.kjv.hasBook(book) && this.study.has(book);
  }

  /** Load a book's text (active translation and KJV) and its study layer. */
  ensureBook(book: string): Promise<void> {
    if (this.isBookLoaded(book) && this.chapterByRef.get(`${book}.1`)?.loaded) return Promise.resolve();
    let p = this.bookLoads.get(book);
    if (!p) {
      p = (async () => {
        const [, , study, print] = await Promise.all([
          this.translation.loadBook(book),
          this.kjv.loadBook(book),
          this.study.has(book) ? Promise.resolve(this.study.get(book)!) : fetchJson<StudyBook>(`study/books/${book}.json`),
          this.print.has(book) ? Promise.resolve(this.print.get(book)!) : fetchJson<PrintBook>(`study/print/${book}.json`).catch(() => null),
        ]);
        this.study.set(book, study);
        if (print) this.print.set(book, print);
        this.applyBook(book, study);
        void this.ensureDeep(book);
        this.bump();
      })();
      p.catch((e) => {
        this.bookLoads.delete(book);
        this.errors.push(String(e));
        this.bump();
      });
      this.bookLoads.set(book, p);
    }
    return p;
  }

  ensureChapter(ref: ChapterRef) {
    return this.ensureBook(ref.split('.')[0]);
  }

  ensureRefs(refs: VerseRef[]) {
    return Promise.all([...new Set(refs.map((r) => parseRef(r).book))].map((b) => this.ensureBook(b)));
  }

  hasRefs(refs: VerseRef[]) {
    return refs.every((r) => this.isBookLoaded(parseRef(r).book));
  }

  private applyBook(book: string, s: StudyBook) {
    const b = getBook(book);
    for (let i = 1; i <= b.chapterCount!; i++) {
      const c = this.chapterByRef.get(`${book}.${i}`)!;
      c.verses = this.translation.chapterVerses(book, i);
      c.pages = paginate(c.verses, c.pageBreaks);
      c.loaded = true;
    }
    this.layout(book);
    for (const [id, [name, kind, certainty, lon, lat]] of Object.entries(s.places)) {
      if (!this.placeById.has(id)) this.setPlace({ id, name, kind, certainty: certainty as Place['certainty'], lon, lat, names: [], modern: null, alternatives: [], partial: true, evidenceLevel: 'B', source: '', editorial: s.machineProvenance.editorial });
    }
    for (const [id, [name, gender]] of Object.entries(s.people)) {
      if (!this.personById.has(id)) this.setPerson({ id, name, gender, also: [], relationships: [], partial: true, evidenceLevel: 'B', source: '', editorial: s.machineProvenance.editorial });
    }
    for (const c of s.connections) {
      if (this.connectionIds.has(c.id)) continue;
      const full: CrossReference = c.method === 'text-match' ? { ...s.machineProvenance, ...c, threadIds: c.threadIds ?? [] } : c;
      if (visibleByStatus([full]).length && full.evidenceLevel !== 'D') {
        this.connections.push(full);
        this.connectionIds.add(c.id);
      }
    }
    this.events.set(book, s.events);
    // Name spans come from the pipeline as drafts. A production build (published material only)
    // shows none of them until they have been reviewed and published.
    const spansFor = isEditorialPreview ? s.spans : {};
    for (const [key, spans] of Object.entries(spansFor)) {
      const ref = `${book}.${key}`;
      this.entities.set(ref, {
        places: spans.filter((x) => x[2] === 'l').map(([start, end, , id]) => ({ start, end, id })),
        people: [...new Set(spans.filter((x) => x[2] === 'p').map((x) => x[3]))],
        names: spans.filter((x) => x[2] === 'p').map(([start, end, , id]) => ({ start, end, id })),
        phrases: this.phraseByOrdinal.get(ordinalOf(ref)) ?? [],
      });
    }
    // phrases in verses without names
    for (const [n, ids] of this.phraseByOrdinal) {
      const ref = refOfOrdinal(n);
      if (parseRef(ref).book === book && !this.entities.has(ref)) this.entities.set(ref, { places: [], people: [], phrases: ids });
    }
  }

  /** Load the Deep Made Simple layer for a book, when the index says it covers that book. */
  async ensureDeep(book: string): Promise<void> {
    await this.init().catch(() => {});
    if (!this.deep.index?.books[book] || this.deep.items.has(`${book}.${this.deep.index.books[book][0]}`)) return;
    const f = await fetchJson<{ chapters: Record<string, { items: DeepItem[]; stories: string[] }> }>(`study/deep/${book}.json`).catch(() => null);
    if (!f) return;
    const shown = new Set(this.deep.stories.map((s) => s.id));
    for (const [ch, d] of Object.entries(f.chapters)) {
      this.deep.items.set(`${book}.${ch}`, visibleByStatus(d.items));
      this.deep.storiesByChapter.set(`${book}.${ch}`, d.stories.filter((id) => shown.has(id)));
    }
    this.bump();
  }

  /** Deep Made Simple for a chapter: research and links, and the stories that pass through it. */
  deepFor(chapter: ChapterRef): { items: DeepItem[]; stories: DeepStory[] } {
    const ids = this.deep.storiesByChapter.get(chapter) ?? [];
    return { items: this.deep.items.get(chapter) ?? [], stories: this.deep.stories.filter((s) => ids.includes(s.id)) };
  }

  private setPlace(p: Place) {
    const had = this.placeById.has(p.id);
    this.placeById.set(p.id, p);
    if (had) this.places = this.places.map((x) => (x.id === p.id ? p : x));
    else this.places.push(p);
  }

  private setPerson(p: Person) {
    const had = this.personById.has(p.id);
    this.personById.set(p.id, p);
    if (had) this.people = this.people.map((x) => (x.id === p.id ? p : x));
    else this.people.push(p);
  }

  // ------------------------------------------------------------------ registries
  private registry(key: string, fn: () => Promise<void>) {
    let p = this.regP.get(key);
    if (!p) {
      p = fn().then(() => this.bump());
      p.catch((e) => {
        this.regP.delete(key);
        this.errors.push(String(e));
      });
      this.regP.set(key, p);
    }
    return p;
  }

  ensurePlaces() {
    return this.registry('places', async () => {
      const f = await fetchJson<{ places: (Omit<Place, 'verses'> & { v: number[]; curated?: { note?: string; samePlace?: Place['samePlace']; alsoAppears?: VerseRef[] }; provenance?: { evidenceLevel: EvidenceLevel; source: string; editorial: Editorial } })[]; provenance: { evidenceLevel: EvidenceLevel; source: string; editorial: Editorial } }>('study/places.json');
      const list: Place[] = [];
      for (const r of f.places) {
        const verses = r.v.map(refOfOrdinal);
        const { v: _v, curated, provenance, ...rest } = r;
        const p: Place = { ...rest, ...(curated ?? {}), ...(provenance ?? f.provenance), verses };
        list.push(p);
        this.occurrences.places.set(p.id, verses);
      }
      this.places = visibleByStatus(list);
      this.placeById = new Map(this.places.map((p) => [p.id, p]));
      this.registries.places = true;
    });
  }

  ensurePeople() {
    return this.registry('people', async () => {
      const f = await fetchJson<{ people: (Omit<Person, 'verses'> & { v: number[]; provenance?: { evidenceLevel: EvidenceLevel; source: string; editorial: Editorial } })[]; provenance: { evidenceLevel: EvidenceLevel; source: string; editorial: Editorial } }>('study/people.json');
      const list: Person[] = [];
      for (const r of f.people) {
        const verses = r.v.map(refOfOrdinal);
        const { v: _v, provenance, ...rest } = r;
        const p: Person = { ...rest, ...(provenance ?? f.provenance), verses };
        list.push(p);
        this.occurrences.people.set(p.id, verses);
      }
      this.people = visibleByStatus(list);
      this.personById = new Map(this.people.map((p) => [p.id, p]));
      this.registries.people = true;
    });
  }

  ensureTimeline() {
    return this.registry('timeline', async () => {
      const f = await fetchJson<{ certaintyLabels: string[]; traditionalNote: string; items: TimelineEvent[] }>('study/timeline.json');
      this.timeline = visibleByStatus(f.items);
      this.timelineLabels = f.certaintyLabels;
      this.traditionalNote = f.traditionalNote;
      this.registries.timeline = true;
    });
  }

  ensureMap() {
    return this.registry('map', async () => {
      this.map = await fetchJson<MapBase>('study/atlas.json');
      this.registries.map = true;
    });
  }

  /** Thread passages are stored as verse ordinals and expanded on first use. */
  passagesOf(threadId: string): VerseRef[] {
    let refs = this.threadPassages.get(threadId);
    if (!refs) {
      refs = (this.threadOrdinals.get(threadId) ?? []).map(refOfOrdinal);
      this.threadPassages.set(threadId, refs);
    }
    return refs;
  }
}

// ------------------------------------------------------------------ helpers used by components
export type Edition = Library;

export function pageForVerse(pages: Page[], verse: number) {
  return pages.find((p) => verse >= p.from && verse <= p.to)?.index ?? 0;
}

/** Every chapter of the canon is in the library (the name is kept for older call sites). */
export function inEdition(ed: Library, ref: VerseRef) {
  return ed.chapterByRef.has(chapterOf(ref));
}

/** Connections touching a chapter: forward (the chapter quotes/remembers) and reverse (a later passage points here). */
export function connectionsForChapter(ed: Library, chapter: ChapterRef, maxLevel = 4) {
  const forward = ed.connections.filter((c) => chapterOf(c.anchorVerse) === chapter && c.level <= maxLevel);
  const reverse: { connection: CrossReference; targetRef: VerseRef }[] = [];
  for (const c of ed.connections) {
    if (c.level > maxLevel) continue;
    for (const t of c.targets) {
      if (chapterOf(t.ref) === chapter && chapterOf(c.anchorVerse) !== chapter) reverse.push({ connection: c, targetRef: t.ref });
    }
  }
  return { forward, reverse };
}

/** Chronological rank of a verse: traditional-chronology year of its chapter, then canonical order. */
export function chronoIndex(ed: Library, ref: VerseRef) {
  const c = ed.chapterByRef.get(chapterOf(ref));
  const year = c?.year ?? (getBook(parseRef(ref).book).testament === 'NT' ? 40 : -500);
  return (year + 5000) * 1e9 + canonicalIndex(ref);
}

let singleton: Library | null = null;
export function getLibrary(translationId?: string): Library {
  if (!singleton) singleton = new Library(translationId);
  return singleton;
}

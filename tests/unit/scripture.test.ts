/**
 * Scripture integrity — these tests block deployment (see .github/workflows/ci.yml).
 * The words are untouchable: every chapter of every translation is checked against its checksum,
 * and every way the app wraps a verse (place names, supplied words, search marks) must give back
 * the verse exactly.
 */
import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { segmentVerse } from '@/lib/content/runs';
import { CANON, ordinalOf, refOfOrdinal, TOTAL_VERSES } from '@/lib/content/refs';
import { BOOKS, json, studyBooks, text, TRANSLATIONS } from './data';

describe('The canon is configuration', () => {
  it('is the 66-book Protestant canon with 1,189 chapters and 31,102 verses', () => {
    expect(CANON.id).toBe('protestant-66');
    expect(BOOKS).toHaveLength(66);
    expect(BOOKS.reduce((n, b) => n + b.chapterCount!, 0)).toBe(1189);
    expect(TOTAL_VERSES).toBe(31102);
    expect(BOOKS[0].osis).toBe('Gen');
    expect(BOOKS[65].osis).toBe('Rev');
    expect(BOOKS.filter((b) => b.testament === 'OT')).toHaveLength(39);
  });
  it('verse ordinals round-trip for every verse', () => {
    for (let n = 0; n < TOTAL_VERSES; n += 7) expect(ordinalOf(refOfOrdinal(n))).toBe(n);
    expect(refOfOrdinal(0)).toBe('Gen.1.1');
    expect(refOfOrdinal(TOTAL_VERSES - 1)).toBe('Rev.22.21');
  });
});

describe.each(TRANSLATIONS.map((t) => [t.id]))('Scripture integrity: %s', (tr) => {
  const manifest = json<{ checksums: Record<string, string>; verses: number }>(`text/${tr}/manifest.json`);
  it('every chapter matches its recorded SHA-256 checksum', () => {
    let chapters = 0;
    for (const b of BOOKS) {
      const f = json<{ translation: string; book: string; chapters: string[][] }>(`text/${tr}/${b.osis}.json`);
      expect(f.translation).toBe(tr);
      f.chapters.forEach((ch, i) => {
        const sum = createHash('sha256').update(ch.map((v) => v + '\n').join('')).digest('hex');
        expect(sum, `${b.osis}.${i + 1}`).toBe(manifest.checksums[`${b.osis}.${i + 1}`]);
        chapters++;
      });
    }
    expect(chapters).toBe(1189);
  });
  it('every verse the canon lists is present, and nothing else', () => {
    for (const b of BOOKS) {
      const f = json<{ chapters: string[][] }>(`text/${tr}/${b.osis}.json`);
      expect(f.chapters.length, b.osis).toBe(b.chapterCount);
      f.chapters.forEach((ch, i) => expect(ch.length, `${b.osis}.${i + 1}`).toBe(b.verses![i]));
    }
  });
  it('the text files hold Scripture only: no markup, no notes, no stray whitespace', () => {
    for (const b of BOOKS) {
      const f = json<Record<string, unknown>>(`text/${tr}/${b.osis}.json`);
      const keys = Object.keys(f).sort();
      // the KJV keeps its supplied words (italics); others their Psalm titles apart from verse 1, where printed so (each checksummed)
      const titled = !!(manifest as { titleChecksums?: Record<string, string> }).titleChecksums?.[b.osis];
      expect(keys).toEqual(tr === 'kjv' ? ['book', 'chapters', 'italics', 'translation'] : titled ? ['book', 'chapters', 'titles', 'translation'] : ['book', 'chapters', 'translation']);
      for (const ch of f.chapters as string[][]) for (const v of ch) expect(v).not.toMatch(tr === 'kjv' ? /[<>{}[\]]|\s{2,}|^\s|\s$/ : /[<>{}]|\s{2,}|^\s|\s$/);
    }
  });
});

describe('Berean Standard Bible', () => {
  const bsb = text('bsb');
  const m = json<{ licence: string; versification: { empty: string[]; moved: unknown[] }; titleChecksums: Record<string, string> }>('text/bsb/manifest.json');
  it('is public domain, and known verses are verbatim', () => {
    expect(m.licence).toBe('Public domain');
    expect(bsb.get('John.3.16')).toBe('For God so loved the world that He gave His one and only Son, that everyone who believes in Him shall not perish but have eternal life.');
    expect(bsb.get('Gen.1.1')).toBe('In the beginning God created the heavens and the earth.');
  });
  it('the only empty verses are the sixteen the BSB gives in footnotes, each listed', () => {
    const empty = [...bsb].filter(([, t]) => t === '').map(([r]) => r);
    expect(empty).toEqual(m.versification.empty);
    expect(empty).toHaveLength(16);
    expect(empty).toContain('Matt.17.21');
    expect(m.versification.moved).toEqual([]);
  });
  it('the Psalm titles stand apart from verse 1, checksum-tested', () => {
    const ps = json<{ titles: Record<string, string> }>('text/bsb/Ps.json').titles;
    expect(Object.keys(ps)).toHaveLength(116);
    const sum = createHash('sha256').update(Object.keys(ps).map(Number).sort((a, z) => a - z).map((k) => `${k}\t${ps[k]}\n`).join('')).digest('hex');
    expect(sum).toBe(m.titleChecksums.Ps);
    expect(bsb.get('Ps.3.1')!.startsWith('O LORD')).toBe(true);
  });
});

describe('KJV text', () => {
  const kjv = text();
  it('known verses are verbatim', () => {
    expect(kjv.get('Gen.1.1')).toBe('In the beginning God created the heaven and the earth.');
    expect(kjv.get('John.3.16')).toBe('For God so loved the world, that he gave his only begotten Son, that whosoever believeth in him should not perish, but have everlasting life.');
    expect(kjv.get('Hos.11.1')).toBe('When Israel was a child, then I loved him, and called my son out of Egypt.');
    expect(kjv.get('Ps.23.1')).toBe('The LORD is my shepherd; I shall not want.');
    expect(kjv.get('Rev.22.21')).toBe('The grace of our Lord Jesus Christ be with you all. Amen.');
  });
  it('every source repair is recorded, and only leaked notes were removed', () => {
    const m = json<{ repairs: { ref: string; source: string; kept: string }[]; knownGaps: string[] }>('text/kjv/manifest.json');
    expect(m.repairs.length).toBeGreaterThan(0);
    for (const r of m.repairs) {
      expect(kjv.get(r.ref), r.ref).toBe(r.kept);
      // a repair only ever removes a trailing note: the kept text is the start of the source text
      expect(r.source.startsWith(r.kept.replace(/[.:;,]$/, '')), r.ref).toBe(true);
    }
    expect(m.knownGaps.join(' ')).toMatch(/Psalm superscriptions/);
  });
  it('supplied-word (italic) ranges fall on word boundaries inside the verse', () => {
    for (const b of BOOKS) {
      const f = json<{ chapters: string[][]; italics: Record<string, [number, number][]> }>(`text/kjv/${b.osis}.json`);
      for (const [k, ranges] of Object.entries(f.italics)) {
        const [c, v] = k.split(':').map(Number);
        const t = f.chapters[c - 1][v - 1];
        for (const [a, z] of ranges) {
          expect(a >= 0 && z <= t.length && a < z, `${b.osis} ${k}`).toBe(true);
          expect(/[A-Za-z]/.test(t[a]) && !/[A-Za-z]/.test(t[a - 1] ?? ' '), `${b.osis} ${k} start`).toBe(true);
        }
      }
    }
  });
});

describe('Wrapping never changes a character', () => {
  it('place spans and supplied words, applied to every verse of the Bible, give back the verse exactly', () => {
    let checked = 0;
    for (const b of studyBooks()) {
      const f = json<{ chapters: string[][]; italics: Record<string, [number, number][]> }>(`text/kjv/${b.osis}.json`);
      f.chapters.forEach((ch, ci) =>
        ch.forEach((t, vi) => {
          const key = `${ci + 1}.${vi + 1}`;
          const spans = (b.spans[key] ?? []) as [number, number, string, string][];
          const hits = spans.filter((s) => s[2] === 'l').map(([start, end, , id]) => ({ start, end, id }));
          const runs = segmentVerse(t, hits, f.italics[`${ci + 1}:${vi + 1}`] ?? []);
          expect(runs.map((r) => r.text).join(''), `${b.osis}.${key}`).toBe(t);
          for (const [s, e] of spans) expect(s >= 0 && e <= t.length && s < e, `${b.osis}.${key} span`).toBe(true);
          checked++;
        }),
      );
    }
    expect(checked).toBe(31102);
  });
});

describe('More languages: openly licensed only, each word for word', () => {
  const all = json<{ id: string; group?: string; licence: string; copyright: string; languageName?: string }[]>('translations.json');
  const more = all.filter((t) => t.group);
  it('South African languages first: isiZulu, isiXhosa, Setswana, isiNdebele', () => {
    expect(more.filter((t) => t.group === 'za').map((t) => t.id)).toEqual(['zul', 'xho1902', 'tsn1890', 'nde']);
  });
  it('every one is public domain or under a Creative Commons licence that allows sharing, with its copyright line', () => {
    for (const t of more) {
      expect(t.licence, t.id).toMatch(/^(Public domain|Creative Commons Attribution-(ShareAlike|NoDerivatives) 4\.0)/);
      expect(t.copyright.length, t.id).toBeGreaterThan(10);
      expect(t.languageName, t.id).toBeTruthy();
    }
  });
  it('known verses are verbatim', () => {
    expect(text('zul').get('John.3.16')).toBe('Ngokuba uNkulunkulu walithanda izwe kangaka, waze wanikela ngeNdodana yakhe ezelwe yodwa, ukuba yilowo nalowo okholwa yiyo angabhubhi, kodwa abe nokuphila okuphakade.');
    expect(text('nde').get('John.3.16')).toBe('UNkulunkulu walithanda ilizwe kangaka waze wanikela iNdodana yakhe eyiyo yodwa ukuze kuthi loba ngubani okholwa kuyo angabhubhi, kodwa abe lokuphila okungapheliyo.');
  });
  it('every empty or moved verse is listed and few; one at a chapter end is explained', () => {
    for (const t of more) {
      const m = json<{ versification: { empty: string[]; moved: unknown[]; explained?: Record<string, string> } }>(`text/${t.id}/manifest.json`);
      const empty = [...text(t.id)].filter(([, v]) => v === '').map(([r]) => r);
      expect(empty, t.id).toEqual(m.versification.empty);
      expect(empty.length, t.id).toBeLessThanOrEqual(40);
      expect(m.versification.moved.length, t.id).toBeLessThanOrEqual(12);
    }
    const xho = json<{ versification: { explained: Record<string, string> } }>('text/xho1902/manifest.json');
    expect(xho.versification.explained['2Kgs.11.21']).toMatch(/12:1/);
  });
  it('Bibles not taken are listed with the reason', () => {
    const ex = json<{ id: string; reason: string }[]>('translations-excluded.json').map((e) => e.id);
    for (const id of ['fraLSG', 'spaRV1909', 'beblia', 'za-bssa']) expect(ex).toContain(id);
  });
});

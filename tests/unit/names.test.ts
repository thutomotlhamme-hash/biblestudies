/** Tappable names in every translation, section headings and tribes — supplementary, never Scripture. */
import { describe, expect, it } from 'vitest';
import { mapHits } from '@/lib/content/names';
import { segmentVerse } from '@/lib/content/runs';
import type { Hit } from '@/lib/content/segment';
import { traceTribe } from '@/lib/content/tribe';
import { expandRef } from '@/lib/content/refs';
import { json, studyBooks, text } from './data';

const kjv = text('kjv');
const books = studyBooks();

describe('names carried from the KJV to other translations', () => {
  for (const tr of ['asv', 'ylt']) {
    it(`${tr}: every marked name is the same name, whole, and the verse is unchanged`, () => {
      const other = text(tr);
      let marked = 0;
      for (const b of books)
        for (const [k, spans] of Object.entries<any[]>(b.spans)) {
          const ref = `${b.osis}.${k}`;
          const hits: Hit[] = spans.map(([start, end, kind, id]) => ({ start, end, id, kind: kind === 'p' ? 'person' : 'place' }));
          const t = other.get(ref);
          if (!t) continue;
          const mapped = mapHits(kjv.get(ref)!, hits, t);
          for (const h of mapped) {
            const names = hits.filter((x) => x.id === h.id && x.kind === h.kind).map((x) => kjv.get(ref)!.slice(x.start, x.end));
            expect(names, ref).toContain(t.slice(h.start, h.end));
            expect(/[\p{L}\p{N}]/u.test(t[h.start - 1] ?? ' ') || /[\p{L}\p{N}]/u.test(t[h.end] ?? ' '), ref).toBe(false);
          }
          expect(segmentVerse(t, mapped).map((r) => r.text).join(''), ref).toBe(t);
          marked += mapped.length;
        }
      expect(marked).toBeGreaterThan(20000);
    });
  }
  it('a name spelt differently is left unmarked, never altered', () => {
    const k = 'And Abram went down into Egypt';
    const hits: Hit[] = [{ start: 4, end: 9, id: 'abraham', kind: 'person' }, { start: 25, end: 30, id: 'egypt' }];
    expect(mapHits(k, hits, 'And Abraham went down to Egypt')).toEqual([{ start: 25, end: 30, id: 'egypt' }]);
  });
});

describe('section headings', () => {
  const h = json('study/headings.json');
  it('are supplementary, credited, drafts, and sit on real verses in order', () => {
    expect(h.source).toMatch(/Theographic/);
    expect(h.editorial.status === 'draft' || !!h.editorial.reviewedBy).toBe(true);
    const tl = new Map(json('study/timeline.json').items.map((i: any) => [i.id, i]));
    for (const [ref, x] of Object.entries<any>(h.headings)) {
      expect(kjv.has(ref), ref).toBe(true);
      expect(expandRef(x.to).every((r) => kjv.has(r)), ref).toBe(true);
      expect(x.label.trim().length).toBeGreaterThan(2);
      expect((tl.get(x.event) as any)?.label, ref).toBe(x.label);
    }
    expect(h.headings['Gen.11.1'].label).toBe('Tower of Babel');
    expect(Object.keys(h.headings).filter((r) => r.startsWith('Gen.5.')).every((r) => !/^(Lifetime|Death|Birth) of/.test(h.headings[r].label))).toBe(true);
  });
});

describe('tribes traced through the family links', () => {
  const people = new Map<string, any>(json('study/people.json').people.map((p: any) => [p.id, p]));
  it('David of Judah, Moses of Levi; every step is a father link the dataset records', () => {
    expect(traceTribe('david', people)?.tribe).toBe('Judah');
    expect(traceTribe('moses', people)?.tribe).toBe('Levi');
    for (const id of ['david', 'moses']) {
      const t = traceTribe(id, people)!;
      t.steps.slice(1).forEach((s, i) => expect(people.get(t.steps[i].id).relationships.some((r: any) => r.type === 'father' && r.to === s.id)).toBe(true));
    }
    expect(traceTribe('abraham', people)).toBeNull();
  });
});

describe('journeys of the major figures', () => {
  const journeys: any[] = json('study/journeys.json').journeys;
  const people = new Map<string, any>(json('study/people.json').people.map((p: any) => [p.id, p]));
  const byId = new Map(journeys.map((j) => [j.id, j]));
  it('Moses, Jesus, David and others: whole lives, every person real, every stage cited', () => {
    for (const id of ['moses-life', 'jesus-life', 'david-life', 'samuel', 'elisha', 'jonah', 'jeremiah', 'daniel', 'nehemiah', 'peter', 'philip', 'paul-early', 'abraham-later']) {
      const j = byId.get(id);
      expect(j, id).toBeTruthy();
      expect(j.people.length, id).toBeGreaterThan(0);
      for (const p of j.people) expect(people.has(p), `${id} ${p}`).toBe(true);
      expect(j.editorial.status === 'draft' || !!j.editorial.reviewedBy).toBe(true);
    }
    expect(byId.get('moses-life').segments.length).toBeGreaterThanOrEqual(12);
    const gospels = new Set(byId.get('jesus-life').segments.flatMap((s: any) => s.verses.map((r: string) => r.split('.')[0])));
    for (const b of ['Matt', 'Mark', 'Luke', 'John']) expect(gospels.has(b), b).toBe(true);
    // every journey of a person can be found from that person
    expect(journeys.filter((j) => j.people?.includes('moses')).map((j) => j.id)).toEqual(expect.arrayContaining(['exodus', 'wilderness', 'moses-life']));
  });

  it('the birth of Christ: Luke 2 and Matthew 2, each its own journey; the new one a draft', () => {
    const luke = byId.get('birth-luke');
    expect(luke.name).toBe('The birth of Christ: Luke 2');
    expect(luke.segments.map((s: any) => [s.from, s.to])).toEqual([['nazareth', 'bethlehem'], ['bethlehem', 'jerusalem'], ['jerusalem', 'nazareth']]);
    expect(luke.segments.flatMap((s: any) => s.verses).every((r: string) => r.startsWith('Luke.2.'))).toBe(true);
    expect(luke.editorial.status).toBe('draft');
    expect(byId.get('jesus').name).toBe('The birth of Christ: Matthew 2');
  });
});

describe('journeys, factual to Scripture', () => {
  const journeys: any[] = json('study/journeys.json').journeys;
  const places = new Map<string, any>(json('study/places.json').places.map((p: any) => [p.id, p]));
  const words = (t: string) => ' ' + t.toLowerCase().replace(/[’']/g, '').replace(/-/g, '').replace(/[^a-z ]+/g, ' ').split(/\s+/).filter(Boolean).join(' ') + ' ';
  it('no route is drawn that Scripture does not give', () => {
    for (const j of journeys) for (const s of j.segments) {
      expect(s.certainty, s.id).not.toBe('reconstructed');
      if (s.path) expect(s.path.length, s.id).toBeLessThanOrEqual(2);
    }
  });
  // Journeys added after the owner's instruction of 12 November wait as drafts for their review.
  const AWAITING_REVIEW = new Set(['birth-luke']);
  it('published, with a named reviewer (except new journeys awaiting review)', () => {
    for (const j of journeys.filter((x) => !AWAITING_REVIEW.has(x.id))) {
      expect(j.editorial.status, j.id).toBe('published');
      expect(j.editorial.reviewedBy, j.id).toBeTruthy();
    }
  });
  it('each stage of a figure’s journey starts where its verses say, or where the last stage ended, or says it does not know', () => {
    for (const j of journeys.filter((x) => x.added === 'figure'))
      j.segments.forEach((s: any, i: number) => {
        const p = places.get(s.from);
        const joined = words(s.verses.map((r: string) => kjv.get(r)).join(' '));
        const named = [p.name, ...(p.names ?? [])].some((n: string) => joined.includes(words(n)) || joined.includes(words(n.replace(/^Mount /, ''))));
        const carried = i > 0 && j.segments[i - 1].to === s.from;
        expect(named || carried || /do not say where this stage began/.test(s.note ?? ''), s.id).toBe(true);
      });
  });
});

describe('Aramaic in Scripture', () => {
  const a = json('study/aramaic.json');
  const orig = (b: string) => json(`original/${b}.json`);
  it('every Aramaic passage is mostly Aramaic in the STEPBible word data', () => {
    expect(a.passages.map((p: any) => p.from)).toEqual(expect.arrayContaining(['Dan.2.4', 'Ezra.4.8', 'Jer.10.11']));
    for (const p of a.passages) {
      const o = orig(p.from.split('.')[0]);
      for (const r of p.refs) {
        const ws = o.words[r.split('.').slice(1).join('.')];
        const ar = ws.filter((w: any[]) => w[4].split('/').some((c: string) => c.startsWith('A'))).length;
        expect(ar * 2, r).toBeGreaterThanOrEqual(ws.length);
      }
    }
  });
  it('every New Testament word: the lexicon calls it Aramaic, the KJV verse contains it, every quotation is exact', () => {
    expect(a.words.length).toBeGreaterThanOrEqual(8);
    for (const w of a.words) {
      expect(orig(w.places[0].ref.split('.')[0]).lexicon[w.strong]?.[3] ?? '', w.id).toMatch(/Aram/);
      for (const p of w.places) {
        const t = kjv.get(p.ref)!;
        expect(t.slice(p.start, p.end).toLowerCase(), `${w.id} ${p.ref}`).toBe(w.kjv.toLowerCase());
        if (p.meaning) expect(t.includes(p.meaning.text), `${w.id} ${p.ref}`).toBe(true);
        if (p.saysHebrew) expect(t).toMatch(/Hebrew/);
      }
    }
    expect(kjv.get(a.name.kjv.ref)!.includes(a.name.kjv.text)).toBe(true);
  });
});

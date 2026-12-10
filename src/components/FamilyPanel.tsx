'use client';
import { formatChapter, formatRef } from '@/lib/content/refs';
import { useReader } from './ReaderContext';
import { Sheet } from './Sheet';

/**
 * Family reading. Scripture is never rewritten or simplified for children — Family Mode changes only the
 * page around it: larger type, fewer margin notes (explicit quotations and fulfilments only), and short
 * reading plans a household can follow together.
 */
/** One reading in a plan: a passage, with a short supplementary note citing where it is quoted or echoed. */
interface Reading {
  ref: string;
  to: number;
  title: string;
  part?: string;
  /** Supplementary — not Scripture. level 1: the New Testament says it quotes the passage; 4: shared wording only. */
  note?: { text: string; refs: string[]; level: 1 | 4 };
}

const R = (ref: string, to: number, title: string, note?: Reading['note'], part?: string): Reading => ({ ref, to, title, note, part });
const Q = (text: string, ...refs: string[]) => ({ text, refs, level: 1 as const });

/**
 * Christmas: twenty-five readings, one a day to Christmas. First the passages the New Testament itself
 * says were spoken or written before (each note cites the verse that says so), then the birth.
 */
const CHRISTMAS: Reading[] = [
  R('Isa.7.10', 16, 'A virgin shall conceive', Q('Quoted at Matthew 1:22–23, which says it was fulfilled.', 'Matt.1.22', 'Matt.1.23'), 'Promised'),
  R('Isa.9.1', 7, 'Unto us a child is born', { text: 'Matthew 4:14–16 quotes verses 1–2 as spoken by Esaias. Luke 1:32–33 shares the words of verse 7 (throne, David, kingdom, no end) without saying it quotes them.', refs: ['Matt.4.14', 'Luke.1.32', 'Luke.1.33'], level: 4 }),
  R('2Sam.7.4', 17, 'A throne for ever', Q('John 7:42: “Hath not the scripture said, That Christ cometh of the seed of David”.', 'John.7.42')),
  R('Isa.11.1', 10, 'A rod out of the stem of Jesse', Q('Romans 15:12 quotes verse 10: “Esaias saith, There shall be a root of Jesse”.', 'Rom.15.12')),
  R('Mic.5.2', 5, 'Bethlehem Ephratah', Q('Quoted at Matthew 2:5–6, “thus it is written by the prophet”; see also John 7:42.', 'Matt.2.5', 'Matt.2.6', 'John.7.42')),
  R('Mal.3.1', 4, 'I will send my messenger', Q('Mark 1:2: “As it is written in the prophets”.', 'Mark.1.2')),
  R('Mal.4.5', 6, 'Elijah the prophet', Q('Luke 1:17 says John will go “in the spirit and power of Elias, to turn the hearts of the fathers to the children”.', 'Luke.1.17')),
  R('Isa.40.1', 11, 'The voice in the wilderness', Q('Luke 3:4–6 quotes verses 3–5, “as it is written in the book of the words of Esaias the prophet”.', 'Luke.3.4')),
  R('Hos.11.1', 4, 'Out of Egypt', Q('Quoted at Matthew 2:15, which says it was fulfilled.', 'Matt.2.15')),
  R('Jer.31.15', 17, 'A voice in Ramah', Q('Quoted at Matthew 2:17–18, which says it was fulfilled.', 'Matt.2.17', 'Matt.2.18')),
  R('Matt.1.1', 17, 'The book of the generation of Jesus Christ', undefined, 'Born'),
  R('Luke.1.5', 25, 'Zacharias in the temple'),
  R('Luke.1.26', 38, 'The angel Gabriel sent to Mary'),
  R('Luke.1.39', 56, 'Mary and Elisabeth'),
  R('Luke.1.57', 80, 'John is born'),
  R('Matt.1.18', 25, 'Joseph’s dream'),
  R('Luke.2.1', 7, 'To Bethlehem, the city of David'),
  R('Luke.2.8', 20, 'Shepherds abiding in the field'),
  R('Luke.2.21', 24, 'His name called JESUS'),
  R('Luke.2.25', 40, 'Simeon and Anna'),
  R('Matt.2.1', 12, 'Wise men from the east'),
  R('Matt.2.13', 18, 'Into Egypt'),
  R('Matt.2.19', 23, 'Out of Egypt, to Nazareth'),
  R('Gal.4.4', 7, 'When the fulness of the time was come'),
  R('John.1.1', 14, 'The Word was made flesh'),
];

const PLAN_EDITORIAL = 'Readings and notes: Claude (AI draft), awaiting editorial review.';

const rangeOf = (r: Reading) => `${formatRef(r.ref)}–${r.to}`;

export const PLANS: { id: string; title: string; about: string; chapters: string[]; readings?: Reading[] }[] = [
  { id: 'beginnings', title: 'In the beginning', about: 'Creation to the flood and the call of Abram', chapters: ['Gen.1', 'Gen.2', 'Gen.3', 'Gen.6', 'Gen.7', 'Gen.8', 'Gen.9', 'Gen.12'] },
  { id: 'joseph', title: 'Joseph and his brothers', about: 'Genesis 37–50, the family story', chapters: ['Gen.37', 'Gen.39', 'Gen.40', 'Gen.41', 'Gen.42', 'Gen.43', 'Gen.44', 'Gen.45', 'Gen.46', 'Gen.50'] },
  { id: 'exodus', title: 'Out of Egypt', about: 'Moses, the Passover and the sea', chapters: ['Exod.1', 'Exod.2', 'Exod.3', 'Exod.12', 'Exod.14', 'Exod.16', 'Exod.19', 'Exod.20'] },
  { id: 'david', title: 'David the shepherd', about: 'From the fields of Bethlehem to the throne', chapters: ['1Sam.16', '1Sam.17', '1Sam.18', '1Sam.20', '2Sam.5', 'Ps.23'] },
  { id: 'christmas-readings', title: 'Christmas: promised and born', about: 'Twenty-five readings, one a day to Christmas: what the prophets had said, then the birth.', chapters: CHRISTMAS.map((r) => r.ref), readings: CHRISTMAS },
  { id: 'mark', title: 'The Gospel of Mark', about: 'A whole Gospel, one chapter at a time', chapters: Array.from({ length: 16 }, (_, i) => `Mark.${i + 1}`) },
];

export function FamilyPanel() {
  const { state, updateSettings, update, goTo, close } = useReader();
  const on = state.settings.family;
  const label = (c: string) => (c.split('.').length === 3 ? formatRef(c) : formatChapter(c));
  const go = (ref: string) => {
    const [b, c, v] = ref.split('.');
    goTo(`${b}.${c}`, Number(v ?? 1));
    close();
  };
  return (
    <Sheet label="Family reading" eyebrow="Together" title="Family reading" testId="family-panel" maxHeight="86dvh">
      <div className="flex items-center justify-between gap-4 rounded-[2px] border hairline px-4 py-3">
        <div>
          <p className="font-display text-[17px]">Family Mode</p>
          <p className="supp text-[13px] italic text-[var(--ink-muted)]">Larger type and a quieter margin. The words of Scripture are exactly the same.</p>
        </div>
        <button type="button" role="switch" aria-checked={on} onClick={() => updateSettings({ family: !on })} className="relative h-[30px] w-[52px] shrink-0 rounded-full border hairline" style={{ background: on ? 'var(--bronze)' : 'transparent' }} data-testid="family-toggle" aria-label="Family Mode">
          <span className="absolute top-[3px] h-[22px] w-[22px] rounded-full shadow transition-all" style={{ left: on ? 25 : 3, background: on ? 'var(--paper)' : 'var(--ink-faint)' }} />
        </button>
      </div>

      <p className="label-caps mt-6 text-[10px] text-[var(--ink-faint)]">Reading plans</p>
      <ul className="mt-1">
        {(new Date().getMonth() === 11 ? [...PLANS].sort((a) => (a.readings ? -1 : 0)) : PLANS).map((p) => {
          const mine = state.plans.find((x) => x.id === p.id);
          const next = p.chapters.find((c) => !mine?.done.includes(c)) ?? p.chapters[0];
          return (
            <li key={p.id} className="border-t hairline py-3 first:border-t-0" data-plan={p.id}>
              <div className="flex items-baseline justify-between gap-3">
                <p className="font-display text-[17px]">{p.title}</p>
                <p className="supp text-[12px] italic text-[var(--ink-faint)]">{p.chapters.length} readings</p>
              </div>
              <p className="supp text-[13px] text-[var(--ink-muted)]">{p.about}</p>
              {p.readings ? (
                <ol className="mt-2" data-testid="plan-readings">
                  {p.readings.map((r, i) => (
                    <li key={r.ref}>
                      {r.part && <p className="label-caps mt-3 text-[10px] text-[var(--bronze-deep)]">{r.part}</p>}
                      <button
                        type="button"
                        className="flex w-full items-baseline gap-3 border-t hairline py-1.5 text-left"
                        onClick={() => {
                          if (!mine) update((s) => ({ plans: [...s.plans, { id: p.id, startedAt: Date.now(), done: [] }] }));
                          go(r.ref);
                        }}
                        data-testid="plan-reading"
                      >
                        <span className="w-6 shrink-0 text-right font-display text-[13px] text-[var(--ink-faint)]">{i + 1}</span>
                        <span className="flex-1">
                          <span className="font-display text-[15.5px]" style={{ textDecoration: mine?.done.includes(r.ref) ? 'line-through' : undefined, textDecorationColor: 'var(--bronze)' }}>
                            {r.title}
                          </span>{' '}
                          <span className="supp text-[12.5px] italic text-[var(--ink-muted)]">{rangeOf(r)}</span>
                          {r.note && <span className="supp block text-[12.5px] text-[var(--ink-muted)]">{r.note.text}</span>}
                        </span>
                      </button>
                    </li>
                  ))}
                  <li className="supp mt-2 text-[11.5px] italic text-[var(--ink-faint)]">Notes are supplementary — not Scripture. Each cites the verse that says the passage is quoted, or says plainly when the link is shared wording only. {PLAN_EDITORIAL}</li>
                </ol>
              ) : (
              <div className="mt-1 flex flex-wrap gap-1">
                {p.chapters.map((c) => (
                  <span key={c} className="rounded-full border hairline px-2 py-0.5 font-display text-[11.5px]" style={{ background: mine?.done.includes(c) ? 'color-mix(in srgb, var(--bronze) 18%, transparent)' : undefined }}>
                    {formatChapter(c)}
                  </span>
                ))}
              </div>
              )}
              <div className="mt-2 flex gap-2">
                <button
                  type="button"
                  className="btn-quiet -ml-2 px-2 text-[14px] italic"
                  onClick={() => {
                    if (!mine) update((s) => ({ plans: [...s.plans, { id: p.id, startedAt: Date.now(), done: [] }] }));
                    go(next);
                  }}
                >
                  {mine ? `Continue · ${label(next)}` : 'Begin'} →
                </button>
                {mine && (
                  <button type="button" className="btn-quiet px-2 text-[13px] italic text-[var(--ink-faint)]" onClick={() => update((s) => ({ plans: s.plans.map((x) => (x.id === p.id ? { ...x, done: [...new Set([...x.done, next])] } : x)) }))}>
                    Mark {label(next)} read
                  </button>
                )}
              </div>
            </li>
          );
        })}
      </ul>
    </Sheet>
  );
}

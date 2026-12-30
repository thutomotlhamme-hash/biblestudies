'use client';
import { useEffect, useState } from 'react';
import { downloadForOffline, isKept, type OfflineProgress } from '@/lib/offline';
import { groupOf, TRANSLATIONS, type TranslationMeta } from '@/lib/content/translation';
import { useReader } from './ReaderContext';
import { Sheet } from './Sheet';

/**
 * Bibles in other languages. South African languages are always on the shelf; more languages can be
 * added, read, and kept on the device for offline reading. Every Bible here is openly licensed and
 * shown word for word, with its publisher's copyright line.
 */
export function LanguagesSheet() {
  const { state, updateSettings, close } = useReader();
  const added = state.settings.languages ?? [];
  const za = TRANSLATIONS.filter((t) => groupOf(t) === 'za');
  const world = TRANSLATIONS.filter((t) => groupOf(t) === 'world').sort((a, b) => (a.languageEnglish ?? '').localeCompare(b.languageEnglish ?? ''));
  const read = (t: TranslationMeta) => {
    updateSettings({ translation: t.id, languages: t.group === 'world' && !added.includes(t.id) ? [...added, t.id] : added });
    close();
  };
  const toggle = (t: TranslationMeta) => updateSettings({ languages: added.includes(t.id) ? added.filter((x) => x !== t.id) : [...added, t.id] });
  return (
    <Sheet label="Bibles in other languages" eyebrow="Languages" title="Bibles in other languages" testId="languages-sheet" maxHeight="90dvh">
      <p className="supp text-[13px] leading-snug text-[var(--ink-muted)]">
        Each Bible is shown word for word as its publisher gives it, with its copyright line. Only Bibles whose licence lets anyone share them are here.
      </p>
      <h3 className="label-caps mt-5 text-[10px] text-[var(--bronze-deep)]">South African languages</h3>
      <ul>
        {za.map((t) => (
          <Row key={t.id} t={t} reading={state.settings.translation === t.id} onRead={() => read(t)} />
        ))}
      </ul>
      <p className="supp mt-2 text-[12px] italic leading-snug text-[var(--ink-faint)]">
        Sesotho, Sepedi, Xitsonga, Tshivenda and siSwati Bibles are not openly licensed yet (they belong to the Bible Society of South Africa and others), so they cannot be added without the publisher’s permission.
      </p>
      <h3 className="label-caps mt-6 text-[10px] text-[var(--bronze-deep)]">More languages</h3>
      <ul>
        {world.map((t) => (
          <Row key={t.id} t={t} reading={state.settings.translation === t.id} onRead={() => read(t)} added={added.includes(t.id)} onToggle={() => toggle(t)} />
        ))}
      </ul>
    </Sheet>
  );
}

function Row({ t, reading, onRead, added, onToggle }: { t: TranslationMeta; reading: boolean; onRead: () => void; added?: boolean; onToggle?: () => void }) {
  const [p, setP] = useState<OfflineProgress | null>(null);
  const [kept, setKept] = useState(false);
  useEffect(() => {
    let live = true;
    void isKept(t.id).then((k) => live && setKept(k));
    return () => {
      live = false;
    };
  }, [t.id]);
  const done = kept || (p?.done && !p.failed);
  return (
    <li className="border-t hairline py-3 first:border-t-0" data-language={t.id}>
      <div className="flex items-baseline justify-between gap-3">
        <p className="font-display text-[17px]" lang={t.language}>
          {t.languageName} <span className="supp text-[12.5px] italic text-[var(--ink-faint)]">{t.languageEnglish}</span>
        </p>
        <span className="font-display text-[12px] tracking-[0.1em] text-[var(--ink-faint)]">{t.abbreviation}</span>
      </div>
      <p className="font-display text-[14.5px]" lang={t.language}>
        {t.name}
      </p>
      <p className="supp text-[11.5px] leading-snug text-[var(--ink-faint)]">
        {t.copyright === 'Public domain.' ? t.licence : t.copyright}
        {t.knownGaps?.length ? ` · ${t.knownGaps.join(' ')}` : ''}
      </p>
      <div className="mt-1.5 flex flex-wrap gap-1.5">
        <button type="button" className="btn-card min-h-[36px] px-3 text-[13px]" onClick={onRead} disabled={reading} data-testid={`read-${t.id}`}>
          {reading ? 'Reading now' : 'Read'}
        </button>
        {onToggle && (
          <button type="button" className="btn-card min-h-[36px] px-3 text-[13px]" onClick={onToggle} aria-pressed={added} data-testid={`add-${t.id}`}>
            {added ? 'On my shelf ✓' : 'Add to my shelf'}
          </button>
        )}
        <button type="button" className="btn-card min-h-[36px] px-3 text-[13px]" disabled={done || (!!p && !p.done)} onClick={() => void downloadForOffline(t.id, setP, true)} data-testid={`download-${t.id}`}>
          {done ? 'On this device ✓' : !p ? 'Download (about 4 MB)' : p.done ? `Kept ${p.loaded} of ${p.total} — try again` : `Downloading… ${p.loaded} of ${p.total}`}
        </button>
      </div>
    </li>
  );
}

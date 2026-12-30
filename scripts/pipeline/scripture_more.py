"""
More languages — openly licensed Bibles, word for word, each kept apart in public/data/text/<id>/.

Only Bibles whose licence lets anyone share the text are taken:
  * public domain (by dedication or by age), or
  * Creative Commons Attribution, Attribution-ShareAlike or Attribution-NoDerivatives — shown
    verbatim with the copyright line and licence the publisher asks for. No words or punctuation
    are changed for any of them (so the NoDerivatives condition is kept too).
Collections that copy text from apps (for example scraped from bible.com) are not a licence: a
Bible is taken only on its publisher's own terms. See docs/SOURCES.md.

Rules, as for every translation (see scripture.py and scripture_bsb.py):
  * The words are taken verbatim. Only markup is removed (footnotes, cross-references, section
    headings) and whitespace is normalised.
  * Versification follows the canon (the KJV's). A verse a Bible leaves out of its text is kept
    empty; a verse it numbers where the canon joins it to a neighbour goes to the canon's verse.
    Every empty and moved verse is listed in the manifest. A Bible whose numbering differs from the
    canon in more than a few places is not taken, rather than re-cut.
  * Psalm titles printed apart from verse 1 are kept beside the text (titles).
  * Every chapter gets a SHA-256 checksum, tested like the others.

group 'za' — South African languages, offered first; group 'world' — more languages, offered
in the reader's "More languages" list, downloadable for reading offline.

Usage: SRC_DIR=<folder holding <id>/ USFM folders and the Beblia XML files> OUT=public/data \
         python3 scripts/pipeline/scripture_more.py
Writes public/data/text/<id>/ for each Bible below and adds them to translations.json.
"""
import glob, json, os, re, sys
import xml.etree.ElementTree as ET

sys.path.insert(0, os.path.dirname(__file__))
from kjv_print import CODE  # noqa: E402
from scripture_bsb import clean, sha, write  # noqa: E402

SRC = os.environ.get('SRC_DIR', 'data-sources/more')
OUT = os.environ.get('OUT', 'public/data')
OSIS = list(CODE.values())
MAX_MOVED, MAX_EMPTY = 12, 40

CC_BY_SA = 'Creative Commons Attribution-ShareAlike 4.0 (CC BY-SA 4.0)'
CC_BY_ND = 'Creative Commons Attribution-NoDerivatives 4.0 (CC BY-ND 4.0)'
PD = 'Public domain'


def E(id, abbr, name, lang, native, english, year, licence, copyright, group, src='usfm', file=None, note=None):
    return dict(id=id, abbreviation=abbr, name=name, language=lang, languageName=native, languageEnglish=english, year=year,
                licence=licence, copyright=copyright, group=group, src=src, file=file, note=note)


# Not yet taken, because their chapter or verse divisions differ from the canon's and a verse would be
# shown under another number: Louis Segond 1910 (French) and Mokanda na Bomoi (Lingala) — Hebrew
# chapter divisions (e.g. Exodus 8:1–4 as 7:26–29); Reina-Valera 1909 (Spanish, eBible edition) —
# chapters begin earlier in places (e.g. Jonah 1:17 as 2:1); Chinese Union — verses printed as
# ranges. They need a published versification map, not a guess.
BIBLES = [
    # South African languages — the ones with an open licence (Sesotho, Sepedi, Xitsonga, Tshivenda and
    # siSwati Bibles are © Bible Society of South Africa and others, all rights reserved).
    E('zul', 'CZB', 'Contemporary Zulu Bible 2024', 'zu', 'isiZulu', 'Zulu', 2024, CC_BY_ND,
      'Copyright © 2024 City Bible Foundation. Shared under CC BY-ND 4.0: no words or punctuation are changed.', 'za'),
    E('xho1902', 'XHO1902', 'Incwadi Yezibalo Ezingcwele (Appleyard, 1902)', 'xh', 'isiXhosa', 'Xhosa', 1902, PD,
      'Public domain by age (translated by J. W. Appleyard and others; published 1864, revised 1902).', 'za', 'beblia', 'Xhosa1920Bible.xml',
      'An old orthography, as first printed.'),
    E('tsn1890', 'TSN1890', 'Bibela ea Boitshepho (Moffat, 1890)', 'tn', 'Setswana', 'Tswana', 1890, PD,
      'Public domain by age (translated by Robert Moffat; Sechuana, Tlhaping, 1890).', 'za', 'beblia', 'Tswana1890Bible.xml',
      'An old orthography (Sechuana, Tlhaping), as first printed.'),
    E('nde', 'BEN', 'IBhayibhili Elingcwele LesiNdebele Elifinyelelekayo', 'nd', 'isiNdebele', 'Ndebele (Zimbabwe)', 2022, CC_BY_SA,
      'Biblica® IBhayibhili Elingcwele LesiNdebele Elifinyelelekayo, copyright © 2003, 2006, 2022 Biblica, Inc. Shared under CC BY-SA 4.0. Biblica is a trademark of Biblica, Inc.', 'za'),
    # More languages
    E('sna', 'BDR', 'Bhaibheri Dzvene Rakasununguka MuChiShona', 'sn', 'chiShona', 'Shona', 2018, CC_BY_SA,
      'Biblica® Bhaibheri Dzvene Rakasununguka MuChiShona, copyright © 2005, 2018 Biblica, Inc. Shared under CC BY-SA 4.0.', 'world'),
    E('nya', 'CCL', 'Mawu a Mulungu mu Chichewa Chalero', 'ny', 'Chichewa', 'Chichewa', 2016, CC_BY_SA,
      'Biblica® Tsekulani Mawu a Mulungu mu Chichewa Chalero, copyright © 2016, 2002 Biblica, Inc. Shared under CC BY-SA 4.0.', 'world'),
    E('swhonen', 'NEN', 'Neno: Bibilia Takatifu', 'sw', 'Kiswahili', 'Swahili', 2015, CC_BY_SA,
      'Biblica® Toleo Wazi Neno: Bibilia Takatifu™, copyright © 1984, 1989, 2009, 2015 Biblica, Inc. Shared under CC BY-SA 4.0.', 'world'),
    E('yor', 'YCB', 'Bíbélì Mímọ́ ní Èdè Yorùbá Òde-Òní', 'yo', 'Yorùbá', 'Yoruba', 2017, CC_BY_SA,
      'Biblica® ní oore ọ̀fẹ́ láti lo Bíbélì Mímọ́ ní Èdè Yorùbá Òde-Òní, copyright © 2009, 2017 Biblica, Inc. Shared under CC BY-SA 4.0.', 'world'),
    E('ibo', 'ICB', 'Baịbụlụ Nsọ nʼIgbo Ndị Ugbu a', 'ig', 'Igbo', 'Igbo', 2020, CC_BY_SA,
      'Biblica® Baịbụlụ Nsọ nʼIgbo Ndị Ugbu a nke dịrị onye ọbụla ịgụ, copyright © 2020 Biblica, Inc. Shared under CC BY-SA 4.0.', 'world'),
    E('hausa', 'SRK', 'Littafi Mai Tsarki, Sabon Rai Don Kowa', 'ha', 'Hausa', 'Hausa', 2020, CC_BY_SA,
      'Biblica® Buɗaɗɗen Littafi Mai Tsarki, Sabon Rai Don Kowa, copyright © 2009, 2020 Biblica, Inc. Shared under CC BY-SA 4.0.', 'world'),
    E('poronbv', 'NBV', 'Nova Bíblia Viva', 'pt', 'Português', 'Portuguese', 2007, CC_BY_SA,
      'Biblica® Open Nova Bíblia Viva, copyright © 2007, 2010 Biblica, Inc. Shared under CC BY-SA 4.0.', 'world'),
    E('deu1912', 'LUT1912', 'Lutherbibel 1912', 'de', 'Deutsch', 'German', 1912, PD, 'Public domain.', 'world'),
    E('ita1927', 'RIV', 'Riveduta 1927', 'it', 'Italiano', 'Italian', 1927, PD, 'Public domain.', 'world'),
    E('hin2017', 'IRV', 'Indian Revised Version (Hindi) 2019', 'hi', 'हिन्दी', 'Hindi', 2019, CC_BY_SA,
      'Indian Revised Version (IRV) Hindi, copyright © 2017, 2018, 2019 Bridge Connectivity Solutions Pvt. Ltd. Shared under CC BY-SA 4.0.', 'world'),
    E('vie1934', 'VIE1934', 'Kinh Thánh 1934', 'vi', 'Tiếng Việt', 'Vietnamese', 1934, PD, 'Public domain.', 'world'),
]


PARA = r'(?:q\d?|qm\d?|qr|qc|qd|m|mi|pi\d?|p|pm|pmo|pmc|pmr|pc|ph\d?|li\d?|lim\d?|nb|b|tr|tc\d?|th\d?|tcr\d?|thr\d?)'
SKIP_LINE = re.compile(r'\\(id|h|toc\d|toca\d|mt\d?|mte\d?|ms\d?|mr|s\d?|sr|r|cl|sp|ip|ipi|im|is\d?|io\d?|iot|ie|imt\d?|rem|ide|usfm|sts|d|qa|periph|cp|ca|va)\b')


def strip(s):
    """Remove markup only: notes and cross-references go; character styles keep their words."""
    s = re.sub(r'\\(f|fe|ef|x|ex)\s.*?\\\1\*', '', s)
    s = re.sub(r'\\\+?w ([^|\\]*)\|[^\\]*\\\+?w\*', r'\1', s)
    s = re.sub(r'\\fig .*?\\fig\*', '', s)
    s = re.sub(r'\\(?:ca|va|vp) .*?\\(?:ca|va|vp)\*', '', s)
    s = re.sub(r'\\' + PARA + r'(?=\s|$)', ' ', s)
    s = re.sub(r'\\\+?[a-z]+\d*\*?', '', s)
    if '\\' in s:
        raise ValueError('markup left: ' + s[:120])
    return s


def parse(path):
    """→ {(chapter, verse): text}, {chapter: title} — as scripture_bsb.parse, with a wider markup list."""
    verses, titles = {}, {}
    c = v = None
    for line in open(path, encoding='utf-8-sig'):
        line = line.rstrip('\n')
        if m := re.match(r'\\c (\d+)', line):
            c, v = int(m.group(1)), None
            continue
        if SKIP_LINE.match(line):
            if line.startswith('\\d ') and c:
                titles[c] = clean(strip(line[3:]))
            continue
        for part in re.split(r'(?=\\v \d+)', line):
            if m := re.match(r'\\v (\d+)(?:-\d+)?\w? ?(.*)', part):
                v = int(m.group(1))
                verses[(c, v)] = (verses.get((c, v), '') + ' ' + strip(m.group(2))).strip()
            elif v is not None and c is not None and part.strip():
                verses[(c, v)] += ' ' + strip(part)
    return {k: clean(t) for k, t in verses.items()}, titles


# Empty verses at a chapter's end that have been read and explained (listed in the manifest).
ALLOW = {
    'xho1902': {'2Kgs.11.21': 'Its words are printed at the start of 2 Kings 12:1 in this Bible.'},
    'tsn1890': {'Heb.13.24': 'Not in the source text.', 'Heb.13.25': 'Not in the source text.'},
}


def from_usfm(folder):
    files = {os.path.basename(f)[3:6]: f for f in glob.glob(f'{folder}/*.usfm')}
    out = {}
    for code, osis in CODE.items():
        if code not in files:
            sys.exit(f'{folder}: no {code}')
        out[osis] = parse(files[code])
    return out


def from_beblia(path):
    raw = open(path, encoding='utf-8-sig').read()
    if re.search(r'<!(DOCTYPE|ENTITY)', raw):
        sys.exit(f'{path}: refuses a DOCTYPE or ENTITY')
    root = ET.fromstring(raw)
    out = {}
    for b in root.iter('book'):
        osis = OSIS[int(b.get('number')) - 1]
        verses = {}
        for c in b.iter('chapter'):
            for v in c.iter('verse'):
                verses[(int(c.get('number')), int(v.get('number')))] = clean(''.join(v.itertext()))
        out[osis] = (verses, {})
    return out


def fit(bid, books, shape):
    """Place each verse at the canon's verse; returns chapters, empty, moved, titles."""
    empty, moved, docs = [], [], {}
    for osis in OSIS:
        verses, titles = books[osis]
        chs = [[None] * n for n in shape[osis]]
        for (c, v), t in sorted(verses.items()):
            if c <= len(chs) and v <= len(chs[c - 1]):
                chs[c - 1][v - 1] = t if chs[c - 1][v - 1] is None else chs[c - 1][v - 1] + ' ' + t
                continue
            if c <= len(chs) and v == len(chs[c - 1]) + 1:
                tc, tv = c, len(chs[c - 1])
            elif c + 1 <= len(chs) and v == len(chs[c - 1]) + 1:
                tc, tv = c + 1, 1
            else:
                return None, f'{osis} {c}:{v} has no place in the canon'
            moved.append({'source': f'{osis}.{c}.{v}', 'canon': f'{osis}.{tc}.{tv}'})
            cur = chs[tc - 1][tv - 1]
            chs[tc - 1][tv - 1] = ((cur + ' ' + t) if (tc, tv) == (c, len(chs[c - 1])) else (t + ' ' + cur)) if cur else t
        for c, ch in enumerate(chs):
            for v, t in enumerate(ch):
                if not t:
                    ch[v] = ''
                    empty.append(f'{osis}.{c + 1}.{v + 1}')
        docs[osis] = (chs, titles)
    # An empty verse at the end of a chapter usually means the next chapter starts earlier in this
    # Bible (Hebrew chapter divisions), which would put words under the wrong number: refuse it
    # unless the case has been read and explained in ALLOW.
    for ref in empty:
        o, c, v = ref.split('.')
        rest = docs[o][0][int(c) - 1][int(v):]
        if all(not t for t in rest) and ref not in ALLOW.get(bid, {}):
            return None, f'{ref} is empty at the end of its chapter: chapter divisions may differ'
    if len(moved) > MAX_MOVED or len(empty) > MAX_EMPTY:
        return None, f'numbering differs from the canon in too many places (moved {len(moved)}, empty {len(empty)})'
    return (docs, empty, moved), None


def main():
    canon = json.load(open(f'{OUT}/canon/protestant-66.json'))
    shape = {b['osis']: b['verses'] for b in canon['books']}
    tr = json.load(open(f'{OUT}/translations.json'))
    mine = {b['id'] for b in BIBLES}
    tr = [t for t in tr if t['id'] not in mine]
    skipped = []
    for b in BIBLES:
        books = from_usfm(f'{SRC}/{b["id"]}') if b['src'] == 'usfm' else from_beblia(f'{SRC}/{b["file"]}')
        res, why = fit(b['id'], books, shape)
        if not res:
            skipped.append((b['id'], why))
            print('SKIP', b['id'], why)
            continue
        docs, empty, moved = res
        checks, title_sums = {}, {}
        for osis, (chs, titles) in docs.items():
            doc = {'translation': b['id'], 'book': osis, 'chapters': chs}
            if titles:
                doc['titles'] = {str(k): t for k, t in titles.items()}
                title_sums[osis] = sha([f'{k}\t{t}' for k, t in sorted(titles.items())])
            write(f'{OUT}/text/{b["id"]}/{osis}.json', doc)
            for c, vs in enumerate(chs):
                checks[f'{osis}.{c + 1}'] = sha(vs)
        source = (f'eBible.org — {b["id"]} USFM' if b['src'] == 'usfm'
                  else f'Beblia Holy-Bible-XML-Format — {b["file"]} (a public-domain text; checked against its stated date and translator)')
        meta = dict(
            id=b['id'], abbreviation=b['abbreviation'], name=b['name'], language=b['language'],
            languageName=b['languageName'], languageEnglish=b['languageEnglish'], group=b['group'], year=b['year'],
            edition=b['name'], copyright=b['copyright'], licence=b['licence'], attribution=b['copyright'], source=source,
            role='development', verses=sum(len(c) for c in shape.values()), canon='protestant-66',
            normalisation='Whitespace only. Markup (footnotes, cross-references, section headings) removed; no words, spelling or punctuation altered.',
            **({'knownGaps': [b['note']]} if b['note'] else {}),
            versification={'empty': empty, 'emptyNote': 'Verses not in this Bible\'s text; kept empty so the canon\'s numbering holds.', 'moved': moved,
                           **({'explained': ALLOW[b['id']]} if b['id'] in ALLOW else {})},
            checksums=checks, titleChecksums=title_sums,
        )
        write(f'{OUT}/text/{b["id"]}/manifest.json', meta)
        tr.append({k: v for k, v in meta.items() if k not in ('checksums', 'versification', 'titleChecksums')} |
                  {'versificationNote': f'{len(empty)} verses not in its text are empty; {len(moved)} verses numbered differently joined to the canon\'s verse.'})
        print(f'{b["id"]:10} empty {len(empty):3} moved {len(moved):2} titles {sum(len(t) for _, t in docs.values())}')
    write(f'{OUT}/translations.json', tr)
    if skipped:
        print('not taken:', skipped)


if __name__ == '__main__':
    main()

"""
Berean Standard Bible (public domain since 2023) — from eBible.org's USFM edition (engbsb).

Rules, as for every translation (see scripture.py):
  * The words are taken verbatim. Only markup is removed (Strong's numbers, footnotes, the BSB's
    own section headings and cross-reference lines) and whitespace is normalised.
  * Versification follows the canon (the KJV's). Where the BSB leaves a verse out of its text
    (e.g. Matthew 17:21, which it gives only in a footnote), the verse is kept empty and listed in
    the manifest; where it numbers a verse that the KJV joins to the one before (3 John 1:15,
    Revelation 12:18 → KJV 12:17 / 13:1), the words go to the canon's verse and the move is listed.
    No word is added, dropped or changed.
  * The Psalm titles, which the BSB prints above the Psalm, are kept beside the text (titles).
  * Every chapter gets a SHA-256 checksum, tested like the others.
Writes only public/data/text/bsb/ and adds the BSB to translations.json; nothing else is touched.
Usage: DATA_DIR=data-sources OUT=public/data python3 scripts/pipeline/scripture_bsb.py
"""
import glob, hashlib, json, os, re, sys

sys.path.insert(0, os.path.dirname(__file__))
from kjv_print import CODE  # noqa: E402

DATA = os.environ.get('DATA_DIR', 'data-sources')
OUT = os.environ.get('OUT', 'public/data')
SRC = os.environ.get('BSB_USFM', f'{DATA}/ebible-bsb/usfm')


def strip(s):
    s = re.sub(r'\\f .*?\\f\*', '', s)
    s = re.sub(r'\\x .*?\\x\*', '', s)
    s = re.sub(r'\\\+?w ([^|\\]*)\|[^\\]*\\\+?w\*', r'\1', s)
    s = re.sub(r'\\\+?w ([^\\]*)\\\+?w\*', r'\1', s)
    s = re.sub(r'\\\+?(?:wj|nd|add|qs|tl|sc|it|bk|k|pn)\*?', '', s)
    s = re.sub(r'\\(?:q\d?|qm\d?|m|pi\d?|p|li\d?|nb|pmo|mi|pc|qr|qc|b)\b', ' ', s)
    if '\\' in s: raise ValueError('markup left: ' + s[:120])
    return s


def clean(t):
    t = re.sub(r'\s+([,;:.?!)’”])', r'\1', t)
    return re.sub(r'\s+', ' ', t).strip()


def parse(path):
    """→ {(chapter, verse): text}, {chapter: title}"""
    verses, titles = {}, {}
    c = v = None
    for line in open(path, encoding='utf-8-sig'):
        line = line.rstrip('\n')
        if m := re.match(r'\\c (\d+)', line):
            c, v = int(m.group(1)), None; continue
        if re.match(r'\\(id|h|toc\d|mt\d?|ms\d?|mr|s\d?|sr|r|cl|sp|ip|is|io\d?|rem|ide|d|qa)\b', line):
            if line.startswith('\\d ') and c:
                titles[c] = clean(strip(line[3:]))
            continue
        for part in re.split(r'(?=\\v \d+)', line):
            if m := re.match(r'\\v (\d+)(?:-\d+)? ?(.*)', part):
                v = int(m.group(1)); verses[(c, v)] = strip(m.group(2))
            elif v is not None and part.strip():
                verses[(c, v)] += ' ' + strip(part)
    return {k: clean(t) for k, t in verses.items()}, titles


def sha(lines):
    return hashlib.sha256(''.join(l + '\n' for l in lines).encode()).hexdigest()


def write(path, obj):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, 'w', encoding='utf-8') as f:
        json.dump(obj, f, ensure_ascii=False, separators=(',', ':'))


def main():
    canon = json.load(open(f'{OUT}/canon/protestant-66.json'))
    shape = {b['osis']: b['verses'] for b in canon['books']}
    files = {os.path.basename(f)[3:6]: f for f in glob.glob(f'{SRC}/*.usfm')}
    checks, empty, moved, all_titles, title_sums = {}, [], [], 0, {}
    for code, osis in CODE.items():
        verses, titles = parse(files[code])
        chs = [[None] * n for n in shape[osis]]
        for (c, v), t in sorted(verses.items()):
            if c <= len(chs) and v <= len(chs[c - 1]):
                chs[c - 1][v - 1] = t
            else:
                # a verse the canon numbers as part of its neighbour: joined to the canon's verse
                if c <= len(chs) and v == len(chs[c - 1]) + 1:
                    tc, tv = c, len(chs[c - 1])
                elif c + 1 <= len(chs):
                    tc, tv = c + 1, 1
                else:
                    sys.exit(f'{osis} {c}:{v} has no place in the canon')
                moved.append({'bsb': f'{osis}.{c}.{v}', 'canon': f'{osis}.{tc}.{tv}'})
                cur = chs[tc - 1][tv - 1]
                chs[tc - 1][tv - 1] = (cur + ' ' + t if tv == len(chs[tc - 1]) and tc == c else t + ' ' + (cur or '')).strip() if cur else t
        for c, ch in enumerate(chs):
            for v, t in enumerate(ch):
                if not t:
                    ch[v] = ''
                    empty.append(f'{osis}.{c + 1}.{v + 1}')
        doc = {'translation': 'bsb', 'book': osis, 'chapters': chs}
        if titles:
            doc['titles'] = {str(k): t for k, t in titles.items()}
            title_sums[osis] = sha([f'{k}\t{t}' for k, t in sorted(titles.items())])
        all_titles += len(titles)
        write(f'{OUT}/text/bsb/{osis}.json', doc)
        for c, vs in enumerate(chs): checks[f'{osis}.{c + 1}'] = sha(vs)
    meta = dict(
        id='bsb', abbreviation='BSB', name='Berean Standard Bible', language='en', year=2023, edition='2023 (eBible.org USFM)',
        copyright='Public domain (dedicated to the public domain by BSB Publishing, 2023)', licence='Public domain',
        attribution='The Holy Bible, Berean Standard Bible, BSB (public domain)', source='eBible.org — engbsb USFM', role='development',
        verses=sum(len(c) for c in shape.values()), canon='protestant-66',
        normalisation='Whitespace only. Markup (Strong\'s numbers, footnotes, the BSB\'s section headings and cross-reference lines) removed; no words, spelling or punctuation altered.',
        versification={'empty': empty, 'emptyNote': 'Verses the BSB gives only in a footnote (not in its text); kept empty so the canon\'s numbering holds.', 'moved': moved},
        checksums=checks, titleChecksums=title_sums,
    )
    write(f'{OUT}/text/bsb/manifest.json', meta)
    tr = [t for t in json.load(open(f'{OUT}/translations.json')) if t['id'] != 'bsb']
    tr.append({k: v for k, v in meta.items() if k not in ('checksums', 'versification', 'titleChecksums')} | {'versificationNote': f'{len(empty)} verses given only in a footnote are empty; {len(moved)} verses numbered differently joined to the canon\'s verse.'})
    write(f'{OUT}/translations.json', tr)
    print('bsb: empty', len(empty), empty[:30], 'moved', moved, 'psalm titles', all_titles)


if __name__ == '__main__':
    main()

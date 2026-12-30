# Sources, licences and attributions

Scripture and supplementary material come from different sources, are stored separately, and are
licensed separately. Nothing supplementary is ever stored inside a Scripture file.

## Scripture

| Translation | Source | Licence | Notes |
| --- | --- | --- | --- |
| King James Version (1769 standard text) | thiagobodruk/bible `en_kjv.json`, verified word for word against scrollmapper/bible_databases `KJV.json` and Theographic Bible Metadata | Public domain outside the UK. **In the UK the KJV is under Crown letters patent** (Cambridge University Press) | 41 leaked marginal notes removed where two independent sources confirm the verse (logged in `text/kjv/manifest.json`); 25 edition variants kept as printed. Supplied words (italics) aligned from Theographic. Psalm superscriptions are missing from every source and are listed as a known gap. |
| American Standard Version (1901) | scrollmapper/bible_databases `ASV.json` | Public domain | Whitespace normalisation only |
| Young’s Literal Translation (1898) | scrollmapper/bible_databases `YLT.json` | Public domain | Whitespace normalisation only |
| Berean Standard Bible (BSB, 2023) | eBible.org `engbsb` USFM | Public domain | Markup and the BSB's own section headings removed; 16 verses it gives only in footnotes (e.g. Matthew 17:21) kept empty and listed in its manifest; Psalm titles kept apart from verse 1, checksum-tested |
| **South African languages** — isiZulu: Contemporary Zulu Bible 2024; isiNdebele (Zimbabwe): Biblica® Open IBhayibhili Elingcwele LesiNdebele | eBible.org `zul`, `nde` USFM | isiZulu **CC BY-ND 4.0** (© 2024 City Bible Foundation: no words or punctuation may be changed, and none are); isiNdebele **CC BY-SA 4.0** (© Biblica, Inc.) | `scripts/pipeline/scripture_more.py`. Markup and section headings removed; verbatim otherwise; copyright line shown with the text |
| isiXhosa 1902 (Appleyard); Setswana 1890 (Moffat) | Beblia `Xhosa1920Bible.xml`, `Tswana1890Bible.xml` (github.com/Beblia/Holy-Bible-XML-Format) | Public domain by age | Old orthographies as printed. The rest of that collection is **not used**: its files are copied from the YouVersion app and carry all-rights-reserved notices. isiXhosa 2 Kings 11:21 is printed at the start of 12:1; Setswana Hebrews 13:24–25 are not in the source — both listed in the manifests |
| More languages — chiShona, Chichewa, Kiswahili, Yorùbá, Igbo, Hausa, Português (Biblica® Open editions); Hindi IRV; Lutherbibel 1912; Riveduta 1927; Kinh Thánh 1934 | eBible.org USFM (`sna`, `nya`, `swhonen`, `yor`, `ibo`, `hausa`, `poronbv`, `hin2017`, `deu1912`, `ita1927`, `vie1934`) | Biblica and IRV editions **CC BY-SA 4.0**; the others public domain | Offered under *More languages*; a reader adds them to the shelf and can keep any of them on the device. Excluded until a versification map exists: French LSG, Lingala, Spanish RV1909, Chinese Union (`translations-excluded.json`) |
| Darby (1890) | — | — | **Excluded** by the pipeline’s quality gate: the available source joins words in 3,239 verses (`translations-excluded.json`) |

An authorised licensed translation is added by writing a `TranslationAdapter` and an entry in
`translations.json`; supplementary data refers to verses only by reference.

## Supplementary data

| Layer | Source | Licence | How it is used |
| --- | --- | --- | --- |
| Place locations and identifications | OpenBible.info Bible Geocoding Data — github.com/openbibleinfo/Bible-Geocoding-Data | CC BY 4.0 | Identifications, scores (mapped to HIGH/PROBABLE/POSSIBLE/DISPUTED/UNKNOWN), verse lists. **Attribution:** “Place data: OpenBible.info, CC BY 4.0.” |
| People, family links, events, traditional dates, verse-level name annotations | Theographic Bible Metadata — github.com/robertrouse/theographic-bible-metadata | **CC BY-SA 4.0** | Names, verse lists, family links (each re-checked against the KJV wording), events and Ussher-based dates (labelled model-dependent). Dictionary prose (Easton’s) is **not** used. **Share-alike:** the derived files `study/people.json`, `study/timeline.json`, `study/chronology.json` and the person spans in `study/books/*.json` are themselves offered under CC BY-SA 4.0. |
| Original-language text, glosses, lexicon, morphology | STEPBible Data (Tyndale House, Cambridge) — TAHOT, TAGNT, TBESH, TBESG, TEHMC, TEGMC — github.com/STEPBible/STEPBible-Data | CC BY 4.0 | **Changes made** (as the licence asks): morpheme separators removed from displayed words and glosses; lexicon entries shortened to ~400 characters with HTML removed; Greek words outside the Textus Receptus flagged rather than removed. Others should obtain the data from the STEPBible repository. |
| Coastlines | Natural Earth 1:50m via `world-atlas` | Public domain | Projected at build time |
| Rivers, lakes, route lines | Drawn for this edition | — | Approximate; labelled |
| Curated connections, places, people, journeys, genealogy (Matthew 1), timeline anchors, measurements, inserts | Written for this edition from the KJV text (Phases 1–2) | Project | Every claim quotes its verse and is tested |
| Machine-found connections, threads | Content pipeline over the KJV text | Project | Level rules in the README; draft until reviewed |
| Deep Made Simple (research, stories, links) | Built by `scripts/pipeline/deep.py` only from the layers above (OpenBible.info, Theographic, STEPBible, the connections) and the KJV text; stories written for this edition (`content/meta/deep-stories.json`) | As the layers it draws on (people-derived notes inherit **CC BY-SA 4.0**; place notes CC BY 4.0; word notes CC BY 4.0 with STEPBible’s attribution) | Stored in `study/deep/`, labelled *Supplementary — not Scripture*; each item names its source; quotations are exact KJV slices; draft until reviewed |
| Psalm titles, Psalm 119 letters, words of Jesus (red letters), KJV paragraph marks | eBible.org King James Version USFM (`eng-kjv2006`) | Public domain | Every verse checked character for character against our KJV before anything is taken; titles checksum-tested (`study/print/index.json`); red letters are colour only |
| 1611 chapter summaries | Open Bible Data KJB-1611 — freely-given.org/OBD/KJB-1611 (Freely-Given.org) | Public domain text (1611) | Taken as printed, in the 1611 spelling; labelled supplementary |
| Cross-references | OpenBible.info cross-references (from the Treasury of Scripture Knowledge) — openbible.info/labs/cross-references | CC BY 4.0 | Pairs with ≥5 votes, six per verse; level 4 (compare). **Attribution:** “Cross-references: OpenBible.info, CC BY 4.0.” |
| Topical index | Nave’s Topical Bible (1896, public domain), structured by BibleData — Brady Stephenson, doi:10.5281/zenodo.19539956 | CC BY 4.0 | References converted to ours; any not in the canon dropped (662), never guessed |
| Concordance | Counted from our KJV text | Project | |
| Fonts | EB Garamond, Cormorant Garamond, Atkinson Hyperlegible | SIL Open Font License | |

## Editorial status

Everything supplementary in this build is a **draft** (authored by Claude or by the content
pipeline) awaiting human review. The editorial desk records decisions in the shared ledger
(`hb_editorial_reviews`); `pull-reviews.mjs` brings them into `content/editorial/reviews.json`; the pipeline applies them;
production builds show only published material.

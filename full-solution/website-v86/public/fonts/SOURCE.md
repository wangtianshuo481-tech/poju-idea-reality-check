# Export font

Noto Sans SC, static regular (weight 400) instance of Noto Sans CJK Sans Variable TTF Subset.

- Upstream: https://github.com/notofonts/noto-cjk
- Downloaded input: https://raw.githubusercontent.com/notofonts/noto-cjk/main/Sans/Variable/TTF/Subset/NotoSansSC-VF.ttf
- Input SHA-256: d68bafcb48a2707749396aa12bbbd833cb70401f3a9a689fd2902c7e0d295964
- License: SIL Open Font License 1.1, full text in OFL-NotoSansCJK.txt, obtained from upstream Sans/LICENSE.
- Modification: instantiate weight 400 and update style names using fontTools.varLib.instancer; see scripts/b05/prepare-export-font.py. No glyph subset or content-dependent build step.
- Shipped static TTF SHA-256: f484e5bcaa5c6488deb45fe11cb84675437ce1ea4085ee31ddca46afd8c08667

The legacy renderer fetches this same-origin asset only for PDF generation. Manuscript text is never sent to upstream. PDF embeds the full static TrueType font. Glyph subsetting in the installed pdf-lib/fontkit combination produced missing glyphs in Poppler and was rejected after visual inspection. Characters absent from this font are rejected with a visible message; no silent removal. DOCX/PPTX use the family name Noto Sans SC and depend on the recipient's installed fonts; pagination may change.

An initial CFF-subset attempt failed Poppler's embedded-font validation. It was discarded. The above static TrueType instance remains available for older releases.

Upstream font copyright notice from its name table: © 2014-2021 Adobe (http://www.adobe.com/), with Reserved Font Name 'Source'.

## Multilingual export (2026-11-20)

The default renderer now loads only needed static fonts from `export/`, verifies SHA-256 and embeds each selected static font whole (`subset:false`). `scripts/batch59/prepare-export-fonts.py` partitions the above pinned SC static TTF by 256-codepoint pages with fontTools at build time; these are font shards, independent of document contents. It does not use pdf-lib/fontkit dynamic subsetting. Names of derivatives are Poju Export SC.

Latin, Arabic, Devanagari, Thai and Myanmar static fonts come from Debian fonts-noto-core (Noto upstream https://github.com/notofonts). Full copyright and SIL OFL notices are in `export/LICENSE-Noto-Core.txt`. Korean Hangul/Jamo comes from the licensed `NotoSansCJK-Regular.ttc` Korean face (Noto CJK upstream above), statically subset to Hangul/Jamo and converted to quadratic TrueType with fontTools Cu2QuPen, renamed Poju Export Hangul. Noto CJK license remains `OFL-NotoSansCJK.txt`. `lib/export-font-manifest.json` records every shipped file's bytes, SHA-256 and coverage. No document text is sent off-device.

Unicode bidirectional ordering uses bidi-js 1.1.0 (MIT, https://github.com/lojjic/bidi-js). Glyph substitutions and positioning use installed @pdf-lib/fontkit, with regenerator-runtime 0.14.1 for its Indic/Myanmar shaper. Fontkit positions are written per glyph; marked logical text preserves extraction across shaping and bidi. Nine language PDFs were read with Poppler/PyMuPDF and their rendered pages inspected. These development checks do not replace native speaker or assistive-technology acceptance. DOCX uses script-specific fonts and direction markers; office pagination still depends on recipient fonts.

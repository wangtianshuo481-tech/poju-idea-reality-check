"""Build the licensed static regular font from the pinned Noto variable source.
Usage: CODEX_PRIMARY_RUNTIME_PYTHON this.py /path/to/NotoSansSC-VF.ttf
This build-time operation never reads user documents.
"""
import sys
from pathlib import Path
from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont
font = TTFont(sys.argv[1])
instantiateVariableFont(font, {'wght': 400}, inplace=True, updateFontNames=True)
font.save(Path(__file__).resolve().parents[2] / 'public/fonts/NotoSansSC-Regular.ttf')

"""Disposable synthetic parser fixtures; no user documents or external fetches."""
from pathlib import Path
from reportlab.pdfgen import canvas
from reportlab.lib.utils import ImageReader
from PIL import Image, ImageDraw
from pypdf import PdfReader, PdfWriter
from fontTools import subset
from fontTools.ttLib import TTFont
import fitz

out = Path(__file__).resolve().parents[2] / "outputs/pdf-fixtures"
out.mkdir(parents=True, exist_ok=True)
image = Image.new("RGB", (700, 350), "white")
ImageDraw.Draw(image).text((50, 100), "SCANNED FIGURE ONLY - 42 (not a text layer)", fill="black")
image.save(out / "scan.png")
lines = ["左栏：材料仅是合成验证。", "上限三小时，不接受周末。", "当前只是考虑，尚未决定。", "右栏：研究计划仍未确定。", "样品温度为二十五摄氏度。", "结论需要核对图表原件。"]
font_path = Path("/usr/local/share/fonts/pedot/NotoSansCJKjp-Regular.otf")
fixture_font = out / "fixture-cjk.otf"
if font_path.exists():
    font = TTFont(font_path)
    sub = subset.Subsetter()
    sub.populate(text="".join(lines))
    sub.subset(font)
    font.save(fixture_font)
elif not fixture_font.exists():
    raise FileNotFoundError("CJK fixture font is unavailable; generate the subset from Noto Sans CJK before running this test.")
document = fitz.open()
page = document.new_page(width=600, height=800)
page.insert_font(fontname="cjk", fontfile=str(out / "fixture-cjk.otf"))
for x, column in [(45, lines[:3]), (325, lines[3:])]:
    for y, line in zip([65, 95, 125], column):
        page.insert_text((x, y), line, fontname="cjk", fontsize=13)
page.insert_text((45, 205), "Figure 1. Synthetic bars.", fontsize=11)
page.draw_rect(fitz.Rect(55, 250, 105, 350), fill=(0, 0, 0))
page.draw_rect(fitz.Rect(145, 290, 195, 350), fill=(0, 0, 0))
page.draw_line((45, 350), (250, 350))
for y, text in [(205, "Table: Time [h] | Limit"), (235, "A | 3"), (265, "B | unknown")]:
    page.insert_text((325, y), text, fontsize=11)
page = document.new_page(width=600, height=800)
page.insert_image(fitz.Rect(40, 300, 560, 560), filename=str(out / "scan.png"))
document.save(out / "columns-chart.pdf", garbage=4, deflate=True)
document.close()
page_canvas = canvas.Canvas(str(out / "scan-only.pdf"))
page_canvas.drawImage(ImageReader(image), 30, 300, width=520, height=260)
page_canvas.showPage()
page_canvas.save()
for count in [40, 41]:
    page_canvas = canvas.Canvas(str(out / f"{count}-pages.pdf"))
    for index in range(count):
        page_canvas.drawString(30, 750, f"SYNTHETIC PAGE {index + 1} OF {count}")
        page_canvas.showPage()
    page_canvas.save()
page_canvas = canvas.Canvas(str(out / "overlong-text.pdf"))
for page_index in range(8):
    content = page_canvas.beginText(25, 790)
    content.setFont("Courier", 4)
    content.setLeading(7)
    for line_index in range(100):
        content.textLine(f"SYNTHETIC {page_index:02d}-{line_index:03d} " + "X" * 150)
    page_canvas.drawText(content)
    page_canvas.showPage()
page_canvas.save()
page_canvas = canvas.Canvas(str(out / "blank.pdf"))
page_canvas.showPage()
page_canvas.save()
writer = PdfWriter()
writer.append(PdfReader(out / "columns-chart.pdf"))
writer.encrypt("synthetic-password")
with (out / "encrypted.pdf").open("wb") as stream:
    writer.write(stream)
(out / "corrupt.pdf").write_bytes(b"%PDF-1.7\nnot a valid PDF\n%%EOF")
print("Seven valid synthetic PDF fixtures plus malformed PDF bytes created.")

"""Shape report text with HarfBuzz and lay out the resulting runs in ReportLab."""

import re
from dataclasses import dataclass
from functools import lru_cache
from pathlib import Path
from threading import Lock
from unicodedata import category

import uharfbuzz as hb
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import ShapeData, ShapedStr, TTFont, TTFError
from reportlab.platypus import Flowable
from rest_framework.exceptions import ValidationError


FONT_DIRECTORY = Path(__file__).resolve().parent / "fonts"
REGULAR = "SKSSF-NotoMalayalam-Regular"
BOLD = "SKSSF-NotoMalayalam-Bold"

# ReportLab's font registry, subset state and synthetic glyph maps are process-wide.
RENDER_LOCK = Lock()


@lru_cache(maxsize=1)
def register_fonts():
    fonts = []
    for name, weight in ((REGULAR, "Regular"), (BOLD, "Bold")):
        path = FONT_DIRECTORY / f"NotoSansMalayalam-{weight}.ttf"
        if not path.is_file():
            raise ValidationError({"detail": f"Report PDF font is missing: {path.name}. Restore it from the project package."})
        try:
            font = TTFont(name, str(path), shapable=True)
        except (OSError, TTFError, ValueError) as error:
            raise ValidationError({"detail": f"Report PDF font could not be loaded: {path.name}."}) from error
        if not font.shapable:
            raise ValidationError({"detail": "Report PDF shaping is unavailable. Check the uharfbuzz dependency."})
        fonts.append(font)
    for font in fonts:
        pdfmetrics.registerFont(font)


def unsupported(char):
    raise ValidationError({
        "detail": f"The bundled PDF fonts or shaping pipeline cannot render U+{ord(char):04X}. "
                  "Excel export preserves the original text.",
    })


@dataclass(frozen=True)
class Run:
    text: str
    font: str
    glyphs: str
    width: float
    # Logical character and glyph offsets of breakable cluster starts, with point advances.
    breaks: tuple = ()

    def segments(self):
        if not self.breaks:
            yield self
            return
        for left, right in zip(self.breaks, self.breaks[1:]):
            text_start, glyph_start, width_start = left
            text_end, glyph_end, width_end = right
            yield Run(self.text[text_start:text_end], self.font, self.glyphs[glyph_start:glyph_end],
                      width_end - width_start)


def script_runs(value, font):
    """Split font and script changes, keeping marks and joiners with their base text."""
    start = 0
    script = None
    fallback = "Helvetica-Bold" if font.fontName == BOLD else "Helvetica"
    face = font.fontName
    for index, char in enumerate(value):
        code = ord(char)
        if category(char) in {"Cc", "Cs", "Co"}:
            unsupported(char)
        next_face = font.fontName
        if not font.face.charToGlyph.get(code):
            try:
                char.encode("cp1252")
            except UnicodeEncodeError:
                unsupported(char)
            next_face = fallback
        next_script = "Mlym" if 0x0D00 <= code <= 0x0D7F else "Latn" if char.isalpha() else None
        if index > start and (face != next_face or (script and next_script and script != next_script)):
            yield value[start:index], face, script
            start, script = index, None
        face = next_face
        script = next_script or script
    if value:
        yield value[start:], face, script


class Typography:
    def __init__(self):
        register_fonts()
        self.hb_fonts = {}
        # Repeated names, labels and numeric cells share shaping work within one export.
        self.word = lru_cache(maxsize=1024)(self._word)

    def _word(self, value, font_name, size):
        font = pdfmetrics.getFont(font_name)
        return tuple(self.shape(run, face, script, size) for run, face, script in script_runs(value, font))

    def shape(self, value, name, script, size):
        if name in {"Helvetica", "Helvetica-Bold"}:
            widths = [0]
            for char in value:
                widths.append(widths[-1] + pdfmetrics.stringWidth(char, name, size))
            return Run(value, name, value, widths[-1], tuple((i, i, x) for i, x in enumerate(widths)))

        font = pdfmetrics.getFont(name)
        key = (name, size)
        if key not in self.hb_fonts:
            self.hb_fonts[key] = font.hbFont(size)
        hb_font = self.hb_fonts[key]
        buffer = hb.Buffer()
        buffer.cluster_level = hb.BufferClusterLevel.MONOTONE_GRAPHEMES
        buffer.add_str(value)
        buffer.guess_segment_properties()
        buffer.direction = "ltr"
        if script:
            buffer.script = script
            buffer.language = "ml" if script == "Mlym" else "en"
        hb.shape(hb_font, buffer)
        infos, positions = buffer.glyph_infos or [], buffer.glyph_positions or []
        if len(infos) != len(positions) or (not infos and any(category(char) != "Cf" for char in value)):
            raise ValidationError({"detail": "HarfBuzz could not shape this PDF text. Excel preserves the original text."})
        unsafe = {info.cluster for info in infos if info.flags & hb.GlyphFlags.UNSAFE_TO_BREAK}
        breaks = [(0, 0, 0.0)]
        glyphs, data = [], []
        width = 0.0
        previous = 0
        for index, (info, pos) in enumerate(zip(infos, positions)):
            gid, cluster = info.codepoint, info.cluster
            if not gid:
                unsupported(value[cluster])
            if index and cluster != previous and cluster not in unsafe:
                breaks.append((cluster, index, width))
            previous = cluster
            aliases = font.face.glyphToChar.get(gid)
            char = aliases[0] if aliases else font.hbAddPrivate(
                hb_font.glyph_to_string(gid), gid, font.pdfScale(hb_font.get_glyph_h_advance(gid)),
            )
            advance = font.pdfScale(pos.x_advance)
            glyphs.append(chr(char))
            data.append(ShapeData(cluster, advance, font.pdfScale(pos.y_advance),
                                  font.pdfScale(pos.x_offset), font.pdfScale(pos.y_offset),
                                  font.face.charWidths[char]))
            width += advance * size / 1000
        breaks.append((len(value), len(glyphs), width))
        return Run(value, name, ShapedStr("".join(glyphs), shapeData=data), width, tuple(breaks))


class ReportText(Flowable):
    def __init__(self, value, style, typography, *, lines=None, single_line=False):
        super().__init__()
        self.value = value
        self.style = style
        self.typography = typography
        self.lines = lines
        self.single_line = single_line
        self._split_layout = lines is not None

    def _layout(self, width):
        font, size = self.style.fontName, self.style.fontSize
        for paragraph in self.value.replace("\r\n", "\n").replace("\r", "\n").split("\n"):
            if self.single_line:
                yield list(self.typography.word(paragraph.replace("\t", " "), font, size))
                continue
            line, total, spacing = [], 0, ()
            for part in re.findall(r"[ \t]+|[^ \t]+", paragraph):
                if part[0] in " \t":
                    if line:
                        spacing = self.typography.word(part.replace("\t", " "), font, size)
                    continue
                word = self.typography.word(part, font, size)
                word_width = sum(run.width for run in word)
                space_width = sum(run.width for run in spacing)
                if line and total + space_width + word_width > width:
                    yield line
                    line, total, spacing, space_width = [], 0, (), 0
                if word_width <= width:
                    line.extend((*spacing, *word))
                    total += space_width + word_width
                else:
                    # Move overlong words between complete HarfBuzz clusters, without reshaping half a conjunct.
                    for run in word:
                        for segment in run.segments():
                            if line and total + segment.width > width:
                                yield line
                                line, total = [], 0
                            line.append(segment)
                            total += segment.width
                spacing = ()
            yield line

    def wrap(self, availWidth, availHeight):
        if not self._split_layout and (self.lines is None or self.width != availWidth):
            self.lines = list(self._layout(availWidth))
        self.width = availWidth
        self.height = len(self.lines) * self.style.leading
        return self.width, self.height

    def split(self, availWidth, availHeight):
        # LongTable passes the full column width to split(), after wrapping at the padded width.
        if self.lines is None:
            self.wrap(availWidth, availHeight)
        count = int(availHeight / self.style.leading)
        if count < 1 or count >= len(self.lines):
            return []
        return [
            ReportText("", self.style, self.typography, lines=lines)
            for lines in (self.lines[:count], self.lines[count:])
        ]

    def draw(self):
        canvas = self.canv
        canvas.setFillColor(self.style.textColor)
        ascent = pdfmetrics.getAscentDescent(self.style.fontName, self.style.fontSize)[0]
        for index, line in enumerate(self.lines):
            if not line:
                continue
            width = sum(run.width for run in line)
            original = "".join(run.text for run in line)
            actual_text = ("\ufeff" + original).encode("utf-16-be").hex().upper()
            canvas.saveState()
            if width > self.width:
                # An indivisible cluster or a long running header must stay inside its box.
                canvas.scale(self.width / width, 1)
            # ActualText preserves logical Unicode for readers that support marked content.
            canvas.addLiteral(f"/Span << /ActualText <{actual_text}> >> BDC")
            x = 0
            y = self.height - self.style.leading * index - ascent
            for run in line:
                if run.glyphs:
                    output = canvas.beginText(x, y)
                    output.setFont(run.font, self.style.fontSize)
                    output.textOut(run.glyphs)
                    canvas.drawText(output)
                x += run.width
            canvas.addLiteral("EMC")
            canvas.restoreState()

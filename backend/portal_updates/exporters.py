from datetime import date, datetime
from decimal import Decimal
from io import BytesIO
from xml.sax.saxutils import escape

from rest_framework.exceptions import ValidationError


def metadata_rows(zone, meta):
    return [
        ("Zone", zone.name), ("Report", meta["title"]), ("Generated", meta["generated"]), ("Timezone", meta["timezone"]),
        ("Rows", meta["count"]), *(("Filter: " + key.replace("_", " "), value) for key, value in meta["filters"].items()),
        *((key.replace("_", " ").capitalize(), value) for key, value in meta["summary"].items()),
        *(("Definition", text) for text in meta["definitions"]),
    ]


def text(value):
    if isinstance(value, datetime):
        return value.strftime("%Y-%m-%d %H:%M")
    return "—" if value is None else str(value)


def pdf(zone, meta, columns, rows):
    from reportlab.lib import colors
    from reportlab.lib.enums import TA_LEFT
    from reportlab.lib.pagesizes import A4, landscape
    from reportlab.lib.styles import ParagraphStyle
    from reportlab.lib.utils import ImageReader
    from reportlab.platypus import LongTable, Paragraph, SimpleDocTemplate, Spacer, TableStyle

    header = metadata_rows(zone, meta)
    # The built-in PDF font is WinAnsi. Fail explicitly instead of drawing missing glyphs or unshaped Malayalam.
    try:
        for row in [*header, columns, *rows]:
            for value in row:
                text(value).encode("cp1252")
    except UnicodeEncodeError as error:
        raise ValidationError({"detail": "PDF export requires a licensed Malayalam font and an integrated complex-script "
                               "shaping pipeline for these characters. Download XLSX to retain the original Unicode text."}) from error

    stream = BytesIO()
    document = SimpleDocTemplate(stream, pagesize=landscape(A4) if len(columns) > 6 else A4,
                                 leftMargin=32, rightMargin=32, topMargin=65, bottomMargin=34,
                                 title=meta["title"], author=zone.name)
    green = colors.HexColor("#146447")
    ink = colors.HexColor("#16241d")
    body = ParagraphStyle("ReportBody", fontName="Helvetica", fontSize=8, leading=11, textColor=ink, alignment=TA_LEFT)
    white = ParagraphStyle("ReportHeader", parent=body, fontName="Helvetica-Bold", textColor=colors.white)
    title = ParagraphStyle("Title", parent=body, fontSize=20, leading=25, textColor=green, spaceAfter=10)

    def p(value, style=body):
        return Paragraph(escape(text(value)).replace("\n", "<br/>"), style)

    table = LongTable([[p(col, white) for col in columns], *[[p(value) for value in row] for row in rows]],
                      colWidths=[document.width / len(columns)] * len(columns), repeatRows=1, splitInRow=1)
    table.setStyle(TableStyle([
        ("BACKGROUND", (0, 0), (-1, 0), green), ("VALIGN", (0, 0), (-1, -1), "TOP"),
        ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, colors.HexColor("#eef5f0")]),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 6), ("TOPPADDING", (0, 0), (-1, -1), 6),
    ]))
    logo = None
    if zone.logo:
        try:
            with zone.logo.open("rb") as source:
                logo = ImageReader(BytesIO(source.read()))
        except (OSError, ValueError):
            pass

    def page(canvas, doc):
        width, height = doc.pagesize
        canvas.setFillColor(green)
        canvas.setFont("Helvetica-Bold", 10)
        canvas.drawString(64 if logo else 32, height - 34, zone.name)
        if logo:
            canvas.drawImage(logo, 32, height - 44, 24, 24, preserveAspectRatio=True, mask="auto")
        canvas.setFont("Helvetica", 8)
        canvas.drawRightString(width - 32, 18, f"Page {doc.page}")

    story = [p(meta["title"], title)]
    story.extend(p(f"{key}: {text(value)}") for key, value in header if key not in {"Zone", "Report"})
    story.extend([Spacer(1, 12), table])
    document.build(story, onFirstPage=page, onLaterPages=page)
    return stream.getvalue()


def workbook(zone, meta, columns, rows):
    from openpyxl import Workbook
    from openpyxl.cell.cell import ILLEGAL_CHARACTERS_RE
    from openpyxl.styles import Alignment, Font, PatternFill
    from openpyxl.utils import get_column_letter

    book = Workbook()
    summary = book.active
    summary.title = "Report summary"
    sheet = book.create_sheet("Report records")
    header_row = 3

    def put(ws, row, column, value):
        cell = ws.cell(row, column)
        if isinstance(value, str):
            if ILLEGAL_CHARACTERS_RE.search(value):
                raise ValidationError({"detail": "A report value contains a control character that XLSX cannot represent."})
            cell.value = value
            cell.data_type = "s"
        else:
            if isinstance(value, Decimal) and len(value.as_tuple().digits) > 15:
                raise ValidationError({"detail": "An exact points total exceeds Excel numeric precision. Narrow the report filters."})
            cell.value = value
        if isinstance(value, datetime):
            cell.number_format = "yyyy-mm-dd hh:mm"
        elif isinstance(value, date):
            cell.number_format = "yyyy-mm-dd"
        elif isinstance(value, Decimal):
            cell.number_format = "0.00"
        return cell

    def banner(cell):
        cell.font = Font(bold=True, color="FFFFFF")
        cell.fill = PatternFill("solid", fgColor="146447")

    for index, row in enumerate(metadata_rows(zone, meta), 1):
        for column, value in enumerate(row, 1):
            put(summary, index, column, value)
    banner(summary["A1"])
    banner(summary["B1"])
    summary.column_dimensions["A"].width = 35
    summary.column_dimensions["B"].width = 100
    summary.freeze_panes = "B2"

    banner(put(sheet, 1, 1, meta["title"]))
    for index, column in enumerate(columns, 1):
        cell = put(sheet, header_row, index, column)
        banner(cell)
        cell.alignment = Alignment(wrap_text=True)
        sheet.column_dimensions[get_column_letter(index)].width = max(16, min(38, len(column) + 10))
    for index, row in enumerate(rows, header_row + 1):
        for column, value in enumerate(row, 1):
            put(sheet, index, column, value)
    sheet.freeze_panes = "B4"
    sheet.auto_filter.ref = f"A{header_row}:{get_column_letter(len(columns))}{header_row + len(rows)}"
    stream = BytesIO()
    book.save(stream)
    return stream.getvalue()

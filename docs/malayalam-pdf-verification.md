# Malayalam report PDF verification

The adjacent [UTF-8 fixture](malayalam-pdf-fixture.json) exercises Malayalam conjuncts, modern and legacy chillu forms, dependent vowels, decomposed signs, English adjacent to Malayalam, negative decimals, long words, multiline cells and literal markup.

In a prepared Python 3.12 development environment, open the Django shell from `backend/` and use the fixture below to generate a landscape sample and a portrait sample. This uses the same exporter as Reports and My Reports and performs no database writes.

```python
import json
from decimal import Decimal
from pathlib import Path
from types import SimpleNamespace
from portal_updates.exporters import pdf

fixture = json.loads(Path("../docs/malayalam-pdf-fixture.json").read_text(encoding="utf-8"))
zone = SimpleNamespace(name=fixture["zone_name"], logo=None)
rows = [(*row[:-1], Decimal(row[-1])) for row in fixture["rows"]]
rows = rows * 20
meta = {**fixture["meta"], "count": len(rows),
        "summary": {"net_points": sum(row[-1] for row in rows)}}
Path("malayalam-landscape.pdf").write_bytes(pdf(zone, meta, fixture["columns"], rows))
Path("malayalam-portrait.pdf").write_bytes(
    pdf(zone, meta, fixture["columns"][:5], [row[:5] for row in rows])
)
```

1. Compare both renders to the fixture in a Malayalam-capable viewer. Check bold and regular text, vowel positions, the conjuncts in `സ്വാതന്ത്ര്യദിനാഘോഷം`, the two chillu forms, mixed-script tokens, line wrapping and the literal markup. Check page numbers, repeated headers, orientation and the exact points values.
2. Search for `മുണ്ടേരി`, then copy a shaped word and a mixed-script line into a UTF-8 editor. Compare against the fixture. Text extraction depends on the viewer's support for PDF ActualText. If available, use Poppler's `pdftotext -layout` as a second extraction check.
3. In staging, set a Malayalam Zone name and logo and create authorized records using the fixture. Download PDF and XLSX from Zone Reports and My Reports. Check branding, filters, record scope and the report-export audit. Confirm downloads for an out-of-scope organization are denied.
4. In a disposable copy, remove one bundled font, restart the process and confirm PDF returns a clear error while XLSX remains available.

The fixture was prepared for later execution. No sample PDFs were generated during Phase 13.1.

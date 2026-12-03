import re
from io import BytesIO
from uuid import uuid4

from django.conf import settings
from django.core.exceptions import ValidationError
from django.core.files.base import ContentFile
from pypdf import PdfReader
from pypdf.errors import PdfReadError
from pypdf.generic import ArrayObject, DictionaryObject, IndirectObject, NameObject, StreamObject

from organizations.logos import clean_image_variants

from .models import AssetKind

ACTIVE_PDF = {
    "/AA", "/OpenAction", "/JavaScript", "/JS", "/Launch", "/EmbeddedFile", "/EmbeddedFiles",
    "/RichMedia", "/XFA", "/AcroForm", "/GoToR", "/GoToE", "/SubmitForm", "/ImportData",
    "/Rendition", "/Movie", "/Sound", "/3D", "/Filespec", "/RichMediaContent", "/Collection", "/FFilter", "/FDecodeParms",
}


def validate_page_tree(root):
    pending = [root.raw_get("/Pages")]
    seen = set()
    pages = 0
    for _ in range(500):
        if not pending:
            if 1 <= pages <= 80:
                return
            break
        entry = pending.pop()
        if not isinstance(entry, IndirectObject):
            break
        identity = (entry.idnum, entry.generation)
        if identity in seen:
            break
        seen.add(identity)
        node = entry.get_object()
        kind = node.get("/Type") if isinstance(node, DictionaryObject) else None
        if kind == "/Page":
            pages += 1
            if pages > 80:
                break
        elif kind == "/Pages":
            children = node["/Kids"]
            if not isinstance(children, ArrayObject) or len(pending) + len(children) > 500:
                break
            pending.extend(children)
        else:
            break
    raise ValidationError("A reference PDF must have a valid page tree with 1 to 80 pages.")


def clean_pdf(source):
    source.seek(0)
    limit = settings.PORTAL_UPLOAD_MAX_BYTES
    data = source.read(limit + 1)
    if len(data) > limit:
        raise ValidationError("Reference PDFs must be within the server’s file-size limit.")
    if not re.match(rb"%PDF-(?:1\.[0-7]|2\.0)(?:\r|\n)", data) or not data.rstrip().endswith(b"%%EOF"):
        raise ValidationError("Upload a valid PDF document.")
    try:
        reader = PdfReader(BytesIO(data), strict=True)
        if reader.is_encrypted:
            raise ValidationError("Password-protected PDFs are unavailable for event references.")
        if sum(map(len, reader.xref.values())) + len(reader.xref_objStm) > 4000:
            raise ValidationError("This PDF is too complex for an event reference.")
        root = reader.root_object
        if root.get("/Type") != "/Catalog":
            raise ValidationError("Upload a PDF with a valid document catalog.")
        validate_page_tree(root)
        pending = [root]
        for generation, objects in reader.xref.items():
            pending.extend(IndirectObject(key, generation, reader) for key in objects if key)
        pending.extend(IndirectObject(key, 0, reader) for key in reader.xref_objStm)
        seen = set()
        for _ in range(30000):
            if not pending:
                break
            item = pending.pop()
            if isinstance(item, IndirectObject):
                key = (item.idnum, item.generation)
                if key in seen:
                    continue
                seen.add(key)
                pending.append(item.get_object())
            elif isinstance(item, DictionaryObject):
                if ACTIVE_PDF.intersection(item.keys()) or (isinstance(item, StreamObject) and "/F" in item):
                    raise ValidationError("Use a static PDF without scripts, forms or embedded files.")
                pending.extend(item.values())
            elif isinstance(item, ArrayObject):
                pending.extend(item)
            elif isinstance(item, NameObject) and item in ACTIVE_PDF:
                raise ValidationError("Use a static PDF without scripts, forms or embedded files.")
            if len(pending) > 30000:
                raise ValidationError("This PDF is too complex for an event reference.")
        if pending:
            raise ValidationError("This PDF is too complex for an event reference.")
    except (PdfReadError, OSError, ValueError, TypeError, KeyError, IndexError, AttributeError, RecursionError) as error:
        raise ValidationError("Upload a readable PDF document.") from error
    return ContentFile(data, name=f"{uuid4().hex}.pdf")


def prepare_attachment(kind, source):
    if kind == AssetKind.DOCUMENT:
        return clean_pdf(source), ""
    return clean_image_variants(source, (1280, 384))

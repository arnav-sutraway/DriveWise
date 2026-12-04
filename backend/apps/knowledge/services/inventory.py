"""What is in the knowledge base right now (US 14): every stored document and whether the
chatbot can use it.

A document is "active" when it has chunks. Retrieval searches every stored chunk regardless of
processing status, so chunks are what decide whether the coach can quote a file.
"""

from dataclasses import dataclass
from datetime import datetime
from pathlib import Path

from django.conf import settings
from django.db.models import Count
from django.urls import reverse

from ..models import Document
from .sources import LOCAL_CONTENT_TYPES, _official_links, local_file, official_url

UPLOAD_PREFIX = "upload:"
FILE_KINDS = {".pdf": "PDF", ".md": "Markdown", ".txt": "Text"}


@dataclass
class InventoryRow:
    id: int
    title: str
    file_name: str
    kind: str
    active: bool
    status: str
    chunk_count: int
    size_bytes: int | None
    processed_at: datetime | None
    file_url: str | None
    official_url: str | None
    note: str


def _kind(source_path: str) -> str:
    if source_path.startswith(("http://", "https://")):
        return "Web page"
    name = source_path.removeprefix(UPLOAD_PREFIX)
    kind = FILE_KINDS.get(Path(name).suffix.lower(), "Other") if name else "Other"
    return f"{kind} (uploaded)" if source_path.startswith(UPLOAD_PREFIX) else kind


def _file_name(source_path: str) -> str:
    if source_path.startswith(("http://", "https://")):
        return source_path
    return Path(source_path.removeprefix(UPLOAD_PREFIX)).name


def _is_local_path(source_path: str) -> bool:
    return bool(source_path) and not source_path.startswith(("http://", "https://", UPLOAD_PREFIX))


def _row(document, links) -> InventoryRow:
    path = local_file(document)
    notes = []
    if document.processing_status == "error" and document.processing_error:
        notes.append(f"Last processing failed: {document.processing_error}")
    if _is_local_path(document.source_path) and not Path(document.source_path).is_file():
        notes.append("Source file is no longer on disk; the coach still uses its stored chunks.")
    if not document.chunk_count:
        notes.append("No chunks stored, so the coach cannot use this file.")
    return InventoryRow(
        id=document.pk,
        title=document.title,
        file_name=_file_name(document.source_path),
        kind=_kind(document.source_path),
        active=document.chunk_count > 0,
        status=document.get_processing_status_display(),
        chunk_count=document.chunk_count,
        size_bytes=path.stat().st_size if path else None,
        processed_at=document.last_processed_at or document.created_at,
        file_url=reverse("document-file", args=[document.pk]) if path else None,
        official_url=official_url(document, links) or None,
        note=" ".join(notes),
    )


def _not_ingested(documents) -> list[dict]:
    """Supported files in the top level of the data folder (what ingest_documents reads) that
    no document was built from."""
    data_dir = Path(settings.KNOWLEDGE_DATA_DIR)
    if not data_dir.is_dir():
        return []
    ingested = {Path(d.source_path).resolve() for d in documents if _is_local_path(d.source_path)}
    return [
        {"file_name": path.name, "kind": FILE_KINDS[path.suffix.lower()], "size_bytes": path.stat().st_size}
        for path in sorted(data_dir.iterdir())
        if path.is_file() and path.suffix.lower() in LOCAL_CONTENT_TYPES
        and path.resolve() not in ingested
    ]


def knowledge_base_inventory(file_type: str = "all") -> dict:
    """Rows for every document plus counts. file_type="pdf" keeps only PDF documents."""
    documents = list(
        Document.objects.annotate(chunk_count=Count("chunks"))
        .order_by("title", "pk")
    )
    links = _official_links()
    rows = [_row(document, links) for document in documents]
    not_ingested = _not_ingested(documents)
    if file_type == "pdf":
        rows = [row for row in rows if row.kind.startswith("PDF")]
        not_ingested = [item for item in not_ingested if item["kind"] == "PDF"]
    active = [row for row in rows if row.active]
    return {
        "rows": rows,
        "not_ingested": not_ingested,
        "total_files": len(rows),
        "active_files": len(active),
        "inactive_files": len(rows) - len(active),
        "active_pdfs": sum(row.kind.startswith("PDF") for row in active),
        "total_chunks": sum(row.chunk_count for row in rows),
    }

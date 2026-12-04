import logging

from django.contrib import admin
from django.db import DatabaseError
from django.template.response import TemplateResponse
from django.utils import timezone
from django.views.decorators.http import require_GET

from .services.inventory import knowledge_base_inventory

logger = logging.getLogger(__name__)


@require_GET
def knowledge_files(request):
    """US 14: administrators see every file in the knowledge base and whether it is active."""
    # The URL wraps this view in admin.site.admin_view (active staff + no caching).
    file_type = "pdf" if request.GET.get("type") == "pdf" else "all"
    context = {
        **admin.site.each_context(request),
        "title": "Knowledge base files",
        "file_type": file_type,
        "updated_at": timezone.now(),
    }
    status = 200
    try:
        context.update(knowledge_base_inventory(file_type))
    except DatabaseError:
        logger.warning("Knowledge base inventory could not be read.")
        context["unavailable"] = True
        status = 503
    return TemplateResponse(request, "knowledge/files.html", context, status=status)

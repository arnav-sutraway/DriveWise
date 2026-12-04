"""US 14: administrators can list every file in the knowledge base and see which are active."""

import json
import shutil
import tempfile
from pathlib import Path

from django.contrib.auth import get_user_model
from django.test import TestCase, override_settings
from django.urls import reverse

from apps.knowledge.models import Document
from apps.knowledge.services.document_ingestion import RawPage, ingest_pages
from apps.knowledge.services.embedding_generation import HashingEmbedder
from apps.knowledge.services.inventory import knowledge_base_inventory

STOP_TEXT = "At a four-way stop, the driver who arrives first goes first. " * 5


class KnowledgeBaseInventoryTests(TestCase):
    def setUp(self):
        self.data_dir = Path(tempfile.mkdtemp())
        self.addCleanup(shutil.rmtree, self.data_dir)
        override = override_settings(KNOWLEDGE_DATA_DIR=self.data_dir)
        override.enable()
        self.addCleanup(override.disable)

        self.manual = self.data_dir / "GA Drivers Manual.pdf"
        self.manual.write_bytes(b"%PDF-1.4 test manual")
        ingest_pages([RawPage(STOP_TEXT, 12), RawPage(STOP_TEXT, 30)], title="GA Drivers Manual",
                     source_path=str(self.manual.resolve()), embedder=HashingEmbedder())
        notes = self.data_dir / "Scooter rules.md"
        notes.write_text(STOP_TEXT, encoding="utf-8")
        ingest_pages([RawPage(STOP_TEXT)], title="Scooter rules", source_path=str(notes.resolve()),
                     embedder=HashingEmbedder())
        (self.data_dir / "source_links.json").write_text(
            json.dumps({"GA Drivers Manual.pdf": "https://dds.georgia.gov/manual.pdf"}), encoding="utf-8")

    def rows_by_title(self, **kwargs):
        return {row.title: row for row in knowledge_base_inventory(**kwargs)["rows"]}

    def test_lists_every_document_with_activity_and_details(self):
        report = knowledge_base_inventory()
        self.assertEqual((report["total_files"], report["active_files"], report["active_pdfs"]), (2, 2, 1))
        manual = self.rows_by_title()["GA Drivers Manual"]
        self.assertTrue(manual.active)
        self.assertEqual((manual.kind, manual.file_name), ("PDF", "GA Drivers Manual.pdf"))
        self.assertEqual(manual.size_bytes, self.manual.stat().st_size)
        self.assertEqual(manual.file_url, reverse("document-file", args=[manual.id]))
        self.assertEqual(manual.official_url, "https://dds.georgia.gov/manual.pdf")
        self.assertEqual(manual.note, "")
        self.assertEqual(self.rows_by_title()["Scooter rules"].kind, "Markdown")

    def test_document_without_chunks_is_inactive(self):
        Document.objects.create(title="Empty upload", source_path="upload:blank.txt",
                                processing_status="error", processing_error="No text found.")
        row = self.rows_by_title()["Empty upload"]
        self.assertFalse(row.active)
        self.assertEqual((row.kind, row.status, row.file_url), ("Text (uploaded)", "Error", None))
        self.assertIn("No text found.", row.note)
        self.assertIn("cannot use this file", row.note)
        self.assertEqual(knowledge_base_inventory()["inactive_files"], 1)

    def test_flags_missing_source_files_but_keeps_them_active(self):
        self.manual.unlink()
        row = self.rows_by_title()["GA Drivers Manual"]
        self.assertTrue(row.active)
        self.assertIsNone(row.file_url)
        self.assertIn("no longer on disk", row.note)

    def test_lists_manuals_folder_files_that_were_never_ingested(self):
        (self.data_dir / "New rules.pdf").write_bytes(b"%PDF-1.4 new")
        (self.data_dir / "image.png").write_bytes(b"not a manual")
        (self.data_dir / "sources").mkdir()
        (self.data_dir / "sources" / "original.pdf").write_bytes(b"%PDF original")
        names = [item["file_name"] for item in knowledge_base_inventory()["not_ingested"]]
        self.assertEqual(names, ["New rules.pdf"])

    def test_web_pages_link_to_their_url(self):
        ingest_pages([RawPage(STOP_TEXT)], title="DDS page", source_path="https://dds.georgia.gov/rules",
                     embedder=HashingEmbedder())
        row = self.rows_by_title()["DDS page"]
        self.assertEqual((row.kind, row.file_name), ("Web page", "https://dds.georgia.gov/rules"))
        self.assertEqual(row.official_url, "https://dds.georgia.gov/rules")

    def test_pdf_filter_keeps_only_pdfs(self):
        (self.data_dir / "Draft.md").write_text("draft", encoding="utf-8")
        (self.data_dir / "Draft.pdf").write_bytes(b"%PDF draft")
        report = knowledge_base_inventory(file_type="pdf")
        self.assertEqual([row.title for row in report["rows"]], ["GA Drivers Manual"])
        self.assertEqual([item["file_name"] for item in report["not_ingested"]], ["Draft.pdf"])


class KnowledgeFilesPageTests(TestCase):
    def setUp(self):
        self.url = reverse("knowledge-files")
        ingest_pages([RawPage(STOP_TEXT, 3)], title="GA Drivers Manual", source_path="upload:manual.pdf",
                     embedder=HashingEmbedder())

    def test_requires_staff_login(self):
        response = self.client.get(self.url)
        self.assertEqual(response.status_code, 302)
        self.assertIn(reverse("admin:login"), response["Location"])
        get_user_model().objects.create_user("learner", password="pw")
        self.client.login(username="learner", password="pw")
        self.assertEqual(self.client.get(self.url).status_code, 302)

    def test_staff_sees_the_file_list_and_admin_home_links_to_it(self):
        admin_user = get_user_model().objects.create_superuser("admin", "a@example.com", "pw")
        self.client.force_login(admin_user)
        response = self.client.get(self.url)
        self.assertEqual(response.status_code, 200)
        self.assertContains(response, "1 of 1 file active")
        self.assertContains(response, "GA Drivers Manual")
        self.assertContains(response, "PDF (uploaded)")
        self.assertContains(self.client.get(reverse("admin:index")), self.url)

    def test_pdf_filter_and_empty_state(self):
        self.client.force_login(get_user_model().objects.create_superuser("admin", "a@example.com", "pw"))
        Document.objects.all().delete()
        response = self.client.get(self.url, {"type": "pdf"})
        self.assertContains(response, "No PDFs are in the knowledge base.")
        self.assertContains(response, '<option value="pdf" selected>', html=False)

    def test_only_get_is_allowed(self):
        self.client.force_login(get_user_model().objects.create_superuser("admin", "a@example.com", "pw"))
        self.assertEqual(self.client.post(self.url).status_code, 405)

import json
from io import BytesIO
from unittest import mock

from django.conf import settings
from django.core.cache import cache
from django.test import TestCase, override_settings

from apps.chat.services.intents import INTENTS, classify_question
from apps.chat.services.prompts import BASE_RULES, build_system_prompt
from apps.chat.services.strategies import DEFAULT_STRATEGIES
from apps.chat.services.rag import NO_ANSWER_MESSAGE, answer_question
from apps.chat.services.response_validation import CitationValidator
from apps.chat.services.visualizations import visualization_for_question
from apps.knowledge.models import Chunk, Document
from apps.knowledge.services.document_ingestion import RawPage, ingest_pages
from apps.knowledge.services.embedding_generation import HashingEmbedder
from apps.knowledge.services.file_ingestion import ingest_text_upload
from apps.knowledge.services.preprocessing import chunk_pages
from apps.knowledge.services.web_ingestion import WebPage, ingest_web_url

RIGHT_OF_WAY_PAGE = """At a four-way stop, the first vehicle to stop at the intersection goes first.
When two vehicles stop at the same time, the driver on the left yields to the
driver on the right. Always yield to pedestrians in the crosswalk before you
proceed through the intersection, even when it is otherwise your turn to go."""


class FakeLLM:
    def __init__(self, reply):
        self.reply = reply
        self.prompts = []
        self.system_prompts = []

    def generate(self, system_prompt, user_prompt):
        self.system_prompts.append(system_prompt)
        self.prompts.append(user_prompt)
        return self.reply


@override_settings(RAG_EMBEDDER="hashing", RAG_MIN_SCORE=0.1, RAG_TOP_K=3)
class RagTestCase(TestCase):
    def setUp(self):
        self.document = ingest_pages([RawPage(RIGHT_OF_WAY_PAGE, 34)], title="Georgia Driver's Manual",
                                     source_path="georgia.pdf", state="Georgia", edition="2026",
                                     embedder=HashingEmbedder())


class IngestionTests(RagTestCase):
    def test_pages_are_chunked_and_embedded(self):
        chunk = self.document.chunks.get()
        self.assertEqual(chunk.page, 34)
        self.assertEqual(len(chunk.embedding), 512)

    def test_reingesting_the_same_file_replaces_it(self):
        ingest_pages([RawPage(RIGHT_OF_WAY_PAGE, 1)], title="Georgia Driver's Manual",
                     source_path="georgia.pdf", embedder=HashingEmbedder())
        self.assertEqual(Document.objects.count(), 1)

    def test_long_text_is_split_with_overlap(self):
        words = " ".join(f"word{i}" for i in range(500))
        chunks = chunk_pages([RawPage(words, 3)], chunk_words=200, overlap_words=40)
        self.assertEqual(len(chunks), 3)
        self.assertEqual(chunks[1].text.split()[0], "word160")
        self.assertEqual(chunks[0].page, 3)

    def test_text_upload_is_cleaned_embedded_and_saved(self):
        source = (
            "The first vehicle\u0000 to stop goes first. "
            "Yield to pedestrians before proceeding through the intersection."
        )
        document = ingest_text_upload(
            BytesIO(source.encode("utf-8")),
            "uploaded_manual.txt",
            embedder=HashingEmbedder(),
        )

        chunk = document.chunks.get()
        self.assertNotIn("\u0000", chunk.text)
        self.assertNotIn("  ", chunk.text)
        self.assertEqual(len(chunk.embedding), 512)

    def test_web_page_is_embedded_and_saved(self):
        page = WebPage(
            url="https://manuals.example.org/rules",
            title="Online Manual",
            text="The first vehicle to stop goes first. Yield to pedestrians before proceeding through the intersection.",
        )
        with mock.patch(
            "apps.knowledge.services.web_ingestion.fetch_web_page",
            return_value=page,
        ):
            document = ingest_web_url(
                page.url,
                allowed_hosts=["manuals.example.org"],
                embedder=HashingEmbedder(),
            )

        chunk = document.chunks.get()
        self.assertEqual(document.title, "Online Manual")
        self.assertEqual(document.source_path, page.url)
        self.assertEqual(len(chunk.embedding), 512)


class CitationValidatorTests(TestCase):
    def test_answer_with_valid_citation_is_grounded(self):
        result = CitationValidator().validate("Yield to the right [1].", 3)
        self.assertTrue(result.grounded)
        self.assertEqual(result.cited, [1])

    def test_invalid_citations_are_removed(self):
        result = CitationValidator().validate("Yield [1][7].", 3)
        self.assertEqual(result.answer, "Yield [1].")

    def test_no_citations_or_no_answer_token_is_not_grounded(self):
        self.assertFalse(CitationValidator().validate("Yield to the right.", 3).grounded)
        self.assertFalse(CitationValidator().validate("NO_ANSWER", 3).grounded)


class VisualizationIntentTests(TestCase):
    def test_selects_only_predefined_grounded_demonstrations(self):
        self.assertEqual(
            visualization_for_question("How do I parallel park?", grounded=True),
            {"scene": "parking", "scenario_id": "parallel"},
        )
        self.assertEqual(
            visualization_for_question("How do I reverse park?", grounded=True),
            {"scene": "parking", "scenario_id": "reverse"},
        )
        self.assertEqual(
            visualization_for_question("How do I angle park?", grounded=True),
            {"scene": "parking", "scenario_id": "angle"},
        )
        self.assertEqual(
            visualization_for_question("How do I park in a 90-degree space?", grounded=True),
            {"scene": "parking", "scenario_id": "perpendicular"},
        )
        self.assertEqual(
            visualization_for_question("How does a four-way stop work?", grounded=True),
            {"scene": "intersection", "scenario_id": "four_way_stop"},
        )

    def test_does_not_select_a_demo_for_ungrounded_or_ambiguous_questions(self):
        self.assertIsNone(
            visualization_for_question("How do I parallel park?", grounded=False)
        )
        self.assertIsNone(
            visualization_for_question("What does parking mean?", grounded=True)
        )


class RagPipelineTests(RagTestCase):
    def test_grounded_answer_uses_retrieved_passages(self):
        llm = FakeLLM("If you stop at the same time, yield to the car on your right [1].")
        result = answer_question("Who goes first at a four-way stop?", llm=llm)

        self.assertTrue(result.grounded)
        self.assertIn("[1]", result.answer)
        self.assertIn("four-way stop", llm.prompts[0])
        self.assertIn("(p. 34)", llm.prompts[0])

    def test_model_refusal_returns_no_answer_message(self):
        result = answer_question("Who goes first at a four-way stop?", llm=FakeLLM("NO_ANSWER"))
        self.assertFalse(result.grounded)
        self.assertEqual(result.answer, NO_ANSWER_MESSAGE)

    def test_uncited_answer_is_rejected(self):
        result = answer_question("Who goes first?", llm=FakeLLM("Just go whenever you feel like it."))
        self.assertFalse(result.grounded)
        self.assertEqual(result.answer, NO_ANSWER_MESSAGE)

    @override_settings(RAG_MIN_SCORE=0.99)
    def test_nothing_relevant_skips_the_llm(self):
        llm = FakeLLM("should not be called [1]")
        result = answer_question("What is the cheapest car insurance?", llm=llm)
        self.assertFalse(result.grounded)
        self.assertEqual(llm.prompts, [])


class QuestionIntentTests(TestCase):
    def test_classifies_each_intent(self):
        cases = {
            "factual": [
                "What is the speed limit in a school zone?",
                "How many feet before a turn should I signal?",
                "Is it legal to turn right on red?",
                "Who goes first at a four-way stop?",
                "Can I pass on the right?",
            ],
            "explanation": [
                "Why do I have to yield at a roundabout?",
                "Explain right of way at an uncontrolled intersection.",
                "What happens if I get caught speeding?",
                "What's the difference between a yield sign and a stop sign?",
                "What does a flashing yellow light mean?",
            ],
            "procedure": [
                "How do I parallel park?",
                "What are the steps to merge onto a highway?",
                "Explain how to do a three-point turn.",
                "Walk me through changing lanes.",
            ],
            "practice": [
                "Quiz me on road signs.",
                "Give me a practice scenario about four-way stops.",
                "Help me remember the rules for school buses.",
                "Quiz me on how to merge.",
            ],
            "general": ["Roundabouts", "Tell me something useful."],
        }
        for intent, questions in cases.items():
            for question in questions:
                with self.subTest(question=question):
                    self.assertEqual(classify_question(question), intent)

    def test_every_intent_has_a_strategy(self):
        self.assertEqual(set(DEFAULT_STRATEGIES), set(INTENTS))

    def test_each_prompt_keeps_grounding_rules_and_adds_its_own_instructions(self):
        prompts = {intent: build_system_prompt(intent) for intent in INTENTS}
        for intent, prompt in prompts.items():
            with self.subTest(intent=intent):
                for rule in BASE_RULES:
                    self.assertIn(rule, prompt)
                for instruction in DEFAULT_STRATEGIES[intent].instructions:
                    self.assertIn(instruction, prompt)
                self.assertIn(f"under {DEFAULT_STRATEGIES[intent].word_limit} words", prompt)
        self.assertEqual(len(set(prompts.values())), len(INTENTS))  # all different

    def test_unknown_intent_falls_back_to_general_prompt(self):
        self.assertEqual(build_system_prompt("made-up"), build_system_prompt("general"))


class DynamicPromptPipelineTests(RagTestCase):
    def test_pipeline_sends_the_prompt_for_the_question_intent(self):
        llm = FakeLLM("1. Stop at the line [1].\n2. Yield to the right [1].")
        result = answer_question("How do I go through a four-way stop?", llm=llm)
        self.assertEqual(result.intent, "procedure")
        self.assertEqual(llm.system_prompts[0], build_system_prompt("procedure"))

        llm = FakeLLM("The first vehicle to stop goes first [1].")
        result = answer_question("Who goes first at a four-way stop?", llm=llm)
        self.assertEqual(result.intent, "factual")
        self.assertEqual(llm.system_prompts[0], build_system_prompt("factual"))

    def test_intent_is_reported_even_without_an_answer(self):
        result = answer_question("Quiz me on four-way stops.", llm=FakeLLM("NO_ANSWER"))
        self.assertFalse(result.grounded)
        self.assertEqual(result.intent, "practice")

    def test_saved_developer_edits_change_classification_and_prompt(self):
        from apps.knowledge.models import PromptStrategySetting

        PromptStrategySetting.objects.create(
            intent="factual", enabled=True, word_limit=40,
            instructions="Answer in exactly one sentence.", trigger_phrases="right of way")
        llm = FakeLLM("Yield to the driver on your right [1].")
        result = answer_question("Explain the right of way at a four-way stop.", llm=llm)
        # "explain" is checked before factual, so explanation still wins here ...
        self.assertEqual(result.intent, "explanation")
        result = answer_question("Right of way at a four-way stop?", llm=llm)
        # ... but the new phrase now makes this one factual, with the edited instructions.
        self.assertEqual(result.intent, "factual")
        self.assertIn("Answer in exactly one sentence.", llm.system_prompts[-1])
        self.assertIn("under 40 words", llm.system_prompts[-1])

    def test_disabled_intent_falls_through_to_the_next_match(self):
        from apps.knowledge.models import PromptStrategySetting

        PromptStrategySetting.objects.create(intent="procedure", enabled=False, word_limit=180)
        llm = FakeLLM("Stop first [1].")
        self.assertEqual(answer_question("Explain how to go through a four-way stop.", llm=llm).intent,
                         "explanation")


class TriggerPhraseTests(TestCase):
    def test_phrases_match_whole_words_ignoring_case_and_spacing(self):
        from apps.chat.services.intents import phrase_pattern

        self.assertTrue(phrase_pattern("how to").search("HOW   TO merge"))
        self.assertFalse(phrase_pattern("vs").search("canvas"))
        self.assertTrue(phrase_pattern("what does * mean").search("What does a solid line mean?"))
        self.assertFalse(phrase_pattern("what does * mean").search("What does it say?"))
        self.assertIsNone(phrase_pattern("*"))
        self.assertIsNone(phrase_pattern("  "))


@override_settings(RAG_EMBEDDER="hashing")
class PromptStrategyPortalTests(TestCase):
    url = "/api/v1/developer/prompts/"

    def setUp(self):
        from django.contrib.auth import get_user_model

        self.user_model = get_user_model()
        self.client.force_login(self.user_model.objects.create_user(username="dev", is_staff=True))

    def post(self, path, data):
        return self.client.post(path, data=json.dumps(data), content_type="application/json")

    def strategy(self, response, intent):
        return next(s for s in response.json()["strategies"] if s["intent"] == intent)

    def test_requires_a_staff_login(self):
        self.client.logout()
        self.assertEqual(self.client.get(self.url).status_code, 401)
        self.client.force_login(self.user_model.objects.create_user(username="learner"))
        self.assertEqual(self.client.get(self.url).status_code, 403)
        self.assertEqual(self.post(self.url + "preview/", {"question": "Why?"}).status_code, 403)

    def test_lists_defaults_in_check_order_with_locked_base_rules(self):
        data = self.client.get(self.url).json()
        self.assertEqual([s["intent"] for s in data["strategies"]],
                         ["practice", "procedure", "explanation", "factual", "general"])
        self.assertEqual(data["base_rules"], list(BASE_RULES))
        self.assertFalse(any(s["customized"] for s in data["strategies"]))
        self.assertFalse(self.strategy(self.client.get(self.url), "general")["can_disable"])

    def test_saving_edits_persists_them_and_marks_them_customized(self):
        from apps.knowledge.models import PromptStrategySetting

        response = self.post(self.url, {"strategies": [{
            "intent": "practice", "enabled": False, "word_limit": 120,
            "instructions": "Write exactly two quiz questions.\n\n  ",
            "trigger_phrases": "Quiz\nquiz\nchallenge me",
        }]})
        self.assertEqual(response.status_code, 200)
        practice = self.strategy(response, "practice")
        self.assertEqual(practice["instructions"], ["Write exactly two quiz questions."])
        self.assertEqual(practice["trigger_phrases"], ["quiz", "challenge me"])  # trimmed, deduped
        self.assertEqual((practice["enabled"], practice["word_limit"], practice["customized"]),
                         (False, 120, True))
        self.assertEqual(PromptStrategySetting.objects.count(), 1)

        # Saving the defaults again removes the override.
        default = DEFAULT_STRATEGIES["practice"]
        self.post(self.url, {"strategies": [{
            "intent": "practice", "enabled": True, "word_limit": default.word_limit,
            "instructions": list(default.instructions), "trigger_phrases": list(default.trigger_phrases),
        }]})
        self.assertEqual(PromptStrategySetting.objects.count(), 0)

    def test_invalid_edits_are_rejected_without_saving(self):
        from apps.knowledge.models import PromptStrategySetting

        bad_edits = [
            {"intent": "factual", "word_limit": 5},
            {"intent": "factual", "word_limit": "60"},
            {"intent": "factual", "trigger_phrases": "*"},
            {"intent": "factual", "instructions": ["x" * 501]},
            {"intent": "factual", "enabled": "yes"},
            {"intent": "made-up"},
            {"intent": ["factual"]},
        ]
        for edit in bad_edits:
            with self.subTest(edit=edit):
                self.assertEqual(self.post(self.url, {"strategies": [edit]}).status_code, 400)
        self.assertEqual(self.post(self.url, {"strategies": "factual"}).status_code, 400)
        self.assertEqual(PromptStrategySetting.objects.count(), 0)

    def test_general_cannot_be_disabled_or_given_phrases(self):
        response = self.post(self.url, {"strategies": [
            {"intent": "general", "enabled": False, "trigger_phrases": "anything"}]})
        general = self.strategy(response, "general")
        self.assertEqual((general["enabled"], general["trigger_phrases"]), (True, []))

    def test_reset_restores_defaults(self):
        from apps.knowledge.models import PromptStrategySetting

        self.post(self.url, {"strategies": [{"intent": "factual", "word_limit": 30},
                                            {"intent": "practice", "word_limit": 30}]})
        self.post(self.url + "reset/", {"intent": "factual"})
        self.assertEqual(list(PromptStrategySetting.objects.values_list("intent", flat=True)),
                         ["practice"])
        response = self.post(self.url + "reset/", {})
        self.assertEqual(PromptStrategySetting.objects.count(), 0)
        self.assertEqual(self.strategy(response, "practice")["word_limit"],
                         DEFAULT_STRATEGIES["practice"].word_limit)

    def test_preview_shows_intent_phrase_and_exact_prompt_without_saving(self):
        from apps.knowledge.models import PromptStrategySetting

        response = self.post(self.url + "preview/", {"question": "How do I merge?"})
        self.assertEqual(response.json(), {
            "intent": "procedure", "label": "Step-by-step", "matched_phrase": "how do i",
            "system_prompt": build_system_prompt("procedure"),
        })
        # An unsaved draft is used for the preview only.
        response = self.post(self.url + "preview/", {
            "question": "How do I merge?",
            "strategies": [{"intent": "procedure", "enabled": False}],
        })
        self.assertEqual(response.json()["intent"], "general")
        self.assertIsNone(response.json()["matched_phrase"])
        self.assertEqual(PromptStrategySetting.objects.count(), 0)
        self.assertEqual(self.post(self.url + "preview/", {"question": " "}).status_code, 400)


@override_settings(RAG_EMBEDDER="hashing")
class CustomResponseTypeTests(RagTestCase):
    url = "/api/v1/developer/prompts/"

    def setUp(self):
        super().setUp()
        from django.contrib.auth import get_user_model

        self.client.force_login(get_user_model().objects.create_user(username="dev", is_staff=True))

    def post(self, path, data):
        return self.client.post(self.url + path, data=json.dumps(data), content_type="application/json")

    def order(self, response):
        return [s["intent"] for s in response.json()["strategies"]]

    def add_comparison(self):
        response = self.post("types/", {"label": "Comparison", "description": "Two rules side by side."})
        self.assertEqual(response.status_code, 201)
        self.assertEqual(response.json()["created"], "comparison")
        return response

    def test_new_type_is_created_first_in_order_with_no_phrases(self):
        response = self.add_comparison()
        self.assertEqual(self.order(response),
                         ["comparison", "practice", "procedure", "explanation", "factual", "general"])
        comparison = response.json()["strategies"][0]
        self.assertEqual((comparison["is_custom"], comparison["enabled"], comparison["trigger_phrases"]),
                         (True, True, []))

    def test_custom_type_changes_the_live_prompt_and_chat_label(self):
        self.add_comparison()
        self.post("", {"strategies": [{
            "intent": "comparison", "trigger_phrases": "difference between\ncompare",
            "instructions": "Answer with a two-column comparison.", "word_limit": 90,
        }]})
        # "difference between" is also an Explanation phrase, but Comparison is checked first.
        llm = FakeLLM("A yield sign means slow down; a stop sign means stop [1].")
        result = answer_question("What's the difference between a yield and a stop?", llm=llm)
        self.assertEqual((result.intent, result.intent_label), ("comparison", "Comparison"))
        self.assertIn("Answer with a two-column comparison.", llm.system_prompts[0])
        self.assertIn("under 90 words", llm.system_prompts[0])
        for rule in BASE_RULES:  # grounding rules still apply to custom types
            self.assertIn(rule, llm.system_prompts[0])

    def test_reordering_changes_which_type_wins(self):
        self.add_comparison()
        self.post("", {"strategies": [{"intent": "comparison", "trigger_phrases": "difference between"}]})
        order = ["practice", "procedure", "explanation", "factual", "comparison"]
        response = self.post("", {"order": order})
        self.assertEqual(self.order(response), [*order, "general"])
        self.assertTrue(response.json()["order_customized"])
        result = answer_question("What's the difference between a yield and a stop?", llm=FakeLLM("Yield [1]."))
        self.assertEqual(result.intent, "explanation")  # Explanation is now checked first

        # An unsaved order is used by the preview only.
        preview = self.post("preview/", {"question": "What's the difference between them?",
                                         "order": ["comparison", *order[:-1]]})
        self.assertEqual(preview.json()["label"], "Comparison")

    def test_invalid_orders_and_names_are_rejected(self):
        self.add_comparison()
        for order in (["practice"], ["practice", "procedure", "explanation", "factual", "comparison", "general"],
                      ["practice", "practice", "explanation", "factual", "comparison"], "practice"):
            with self.subTest(order=order):
                self.assertEqual(self.post("", {"order": order}).status_code, 400)
        self.assertEqual(self.post("types/", {"label": "comparison"}).status_code, 400)  # duplicate
        self.assertEqual(self.post("types/", {"label": "Quick Fact"}).status_code, 400)  # built-in name
        self.assertEqual(self.post("types/", {"label": "  !! "}).status_code, 400)
        self.assertEqual(self.post("types/", {"label": "x" * 61}).status_code, 400)
        self.assertEqual(self.post("", {"strategies": [{"intent": "comparison", "label": "Practice"}]}).status_code, 400)
        self.assertEqual(self.post("", {"strategies": [{"intent": "factual", "label": "Renamed"}]}).json()
                         ["strategies"][4]["label"], "Quick fact")  # built-in names are fixed

    def test_custom_types_are_limited(self):
        from apps.chat.services.strategies import MAX_CUSTOM_TYPES

        for number in range(MAX_CUSTOM_TYPES):
            self.assertEqual(self.post("types/", {"label": f"Type {number}"}).status_code, 201)
        self.assertEqual(self.post("types/", {"label": "One too many"}).status_code, 400)

    def test_ids_are_unique_and_derived_from_the_name(self):
        self.assertEqual(self.post("types/", {"label": "Road Sign Meanings!"}).json()["created"],
                         "road_sign_meanings")
        self.post("types/", {"label": "General"})  # rejected: built-in name
        # A different name that gives the same id gets a numbered suffix.
        self.assertEqual(self.post("types/", {"label": "Road-sign meanings"}).json()["created"],
                         "road_sign_meanings_2")

    def test_delete_removes_custom_types_only(self):
        from apps.knowledge.models import PromptStrategySetting, SystemConfiguration

        self.add_comparison()
        self.post("", {"order": ["practice", "comparison", "procedure", "explanation", "factual"]})
        self.assertEqual(self.client.delete(self.url + "types/factual/").status_code, 400)
        self.assertEqual(self.client.delete(self.url + "types/missing/").status_code, 404)
        response = self.client.delete(self.url + "types/comparison/")
        self.assertEqual(response.status_code, 200)
        self.assertNotIn("comparison", self.order(response))
        self.assertFalse(PromptStrategySetting.objects.exists())
        self.assertNotIn("comparison", SystemConfiguration.objects.get().prompt_intent_order)

    def test_reset_all_keeps_custom_types_and_restores_order(self):
        self.add_comparison()
        self.post("", {"strategies": [{"intent": "factual", "word_limit": 30}],
                       "order": ["practice", "procedure", "explanation", "factual", "comparison"]})
        self.assertEqual(self.post("reset/", {"intent": "comparison"}).status_code, 400)
        response = self.post("reset/", {})
        self.assertEqual(self.order(response),
                         ["comparison", "practice", "procedure", "explanation", "factual", "general"])
        self.assertFalse(response.json()["order_customized"])
        self.assertFalse(any(s["customized"] for s in response.json()["strategies"]))

    def test_saving_the_default_order_stores_nothing(self):
        from apps.knowledge.models import SystemConfiguration

        self.add_comparison()
        self.post("", {"order": ["comparison", "practice", "procedure", "explanation", "factual"]})
        self.assertEqual(SystemConfiguration.objects.get().prompt_intent_order, [])

    def test_new_type_requires_staff(self):
        self.client.logout()
        self.assertEqual(self.post("types/", {"label": "Comparison"}).status_code, 401)
        self.assertEqual(self.client.delete(self.url + "types/comparison/").status_code, 401)


@override_settings(CHAT_RATE_LIMIT=0)
class ApiEndpointTests(RagTestCase):
    def post(self, data):
        return self.client.post("/api/v1/chat/", data=data, content_type="application/json")

    def test_django_uses_frontend_build_directory(self):
        self.assertEqual(settings.FRONTEND_BUILD_DIR, settings.BASE_DIR.parent / "frontend" / "dist")

    def test_health_endpoint_returns_ok(self):
        response = self.client.get("/api/v1/health/")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json(), {"status": "ok"})

    def test_chat_endpoint_returns_grounded_answer(self):
        llm = FakeLLM("Yield to the driver on your right [1].")
        with mock.patch("apps.chat.services.rag.get_llm", return_value=llm):
            response = self.post({"message": "Who goes first at a four-way stop?"})
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json(), {
            "answer": "Yield to the driver on your right [1].",
            "grounded": True,
            # The test document's source_path is not a real file and has no official link.
            "sources": [{"number": 1, "title": "Georgia Driver's Manual", "page": 34,
                         "url": None, "official_url": None}],
            "intent": "factual",
            "intent_label": "Quick fact",
            "visualization": {"scene": "intersection", "scenario_id": "four_way_stop"},
        })

    def test_grounded_parking_question_returns_predefined_visualization(self):
        from apps.chat.services.rag import ChatResult

        with mock.patch(
            "apps.api.views.answer_question",
            return_value=ChatResult("Use the manual's parking steps [1].", grounded=True),
        ):
            response = self.post({"message": "How do I parallel park?"})

        self.assertEqual(response.status_code, 200)
        self.assertEqual(
            response.json()["visualization"],
            {"scene": "parking", "scenario_id": "parallel"},
        )

    def test_ungrounded_parking_question_does_not_trigger_a_visualization(self):
        from apps.chat.services.rag import ChatResult

        with mock.patch(
            "apps.api.views.answer_question",
            return_value=ChatResult(NO_ANSWER_MESSAGE, grounded=False),
        ):
            response = self.post({"message": "How do I parallel park?"})

        self.assertEqual(response.status_code, 200)
        self.assertIsNone(response.json()["visualization"])

    def test_chat_endpoint_validates_input(self):
        for data in ({}, {"message": "   "}, {"message": 5}, {"message": "x" * 1001}):
            self.assertEqual(self.post(data).status_code, 400, data)
        self.assertEqual(self.post("not json").status_code, 400)

    @override_settings(RAG_EMBEDDER="gemini", GEMINI_API_KEY="")
    def test_missing_api_key_returns_503(self):
        response = self.post({"message": "Who goes first?"})
        self.assertEqual(response.status_code, 503)
        self.assertIn("GEMINI_API_KEY", response.json()["detail"])

    def test_provider_failure_returns_502(self):
        class BrokenLLM:
            def generate(self, *_):
                raise RuntimeError("quota exceeded")

        with mock.patch("apps.chat.services.rag.get_llm", return_value=BrokenLLM()), \
                self.assertLogs("apps.api.views", level="ERROR"):
            response = self.post({"message": "Who goes first at a four-way stop?"})
        self.assertEqual(response.status_code, 502)

    def test_chat_endpoint_only_accepts_post(self):
        self.assertEqual(self.client.get("/api/v1/chat/").status_code, 405)

    def test_empty_knowledge_base_says_no_answer(self):
        Chunk.objects.all().delete()
        with mock.patch("apps.chat.services.rag.get_llm", return_value=FakeLLM("x [1]")):
            response = self.post({"message": "Who goes first?"})
        self.assertEqual(response.status_code, 200)
        self.assertFalse(response.json()["grounded"])


@override_settings(CHAT_RATE_LIMIT=2, CHAT_RATE_LIMIT_WINDOW_SECONDS=60)
class RateLimitTests(TestCase):
    def setUp(self):
        cache.clear()

    def post(self, ip):
        return self.client.post("/api/v1/chat/", data={}, content_type="application/json",
                                HTTP_X_FORWARDED_FOR=f"{ip}, 10.0.0.1")

    def test_requests_over_the_limit_get_429(self):
        self.assertEqual([self.post("1.1.1.1").status_code for _ in range(3)], [400, 400, 429])
        self.assertEqual(self.post("1.1.1.1")["Retry-After"], "60")

    def test_limit_is_per_visitor(self):
        for _ in range(3):
            self.post("1.1.1.1")
        self.assertEqual(self.post("2.2.2.2").status_code, 400)

    @override_settings(CHAT_RATE_LIMIT=0)
    def test_zero_disables_the_limit(self):
        self.assertEqual({self.post("1.1.1.1").status_code for _ in range(5)}, {400})


class ClaudeCodeInferenceTests(TestCase):
    """Local-testing provider that shells out to `claude -p` instead of calling Gemini."""

    def make(self, **kwargs):
        from apps.chat.services.inference import ClaudeCodeInference

        with mock.patch("apps.chat.services.inference.shutil.which", return_value="/bin/claude"):
            return ClaudeCodeInference(**kwargs)

    @override_settings(RAG_LLM="claude_code", CLAUDE_CODE_BIN="claude", CLAUDE_CODE_MODEL="haiku",
                       CLAUDE_CODE_TIMEOUT_SECONDS=30)
    def test_get_llm_selects_claude_code(self):
        from apps.chat.services.inference import ClaudeCodeInference, get_llm

        with mock.patch("apps.chat.services.inference.shutil.which", return_value="/bin/claude"):
            llm = get_llm()
        self.assertIsInstance(llm, ClaudeCodeInference)
        self.assertEqual((llm.model, llm.timeout_seconds), ("haiku", 30))

    @override_settings(RAG_LLM="claude_code", CLAUDE_CODE_BIN="missing-claude")
    def test_missing_cli_is_a_configuration_error(self):
        from apps.chat.services.inference import get_llm
        from apps.knowledge.services.embedding_generation import ConfigurationError

        with mock.patch("apps.chat.services.inference.shutil.which", return_value=None):
            with self.assertRaises(ConfigurationError):
                get_llm()

    def test_runs_headless_with_tools_disabled_and_prompt_on_stdin(self):
        llm = self.make(model="haiku", timeout_seconds=30)
        completed = mock.Mock(returncode=0, stdout="  Stop first [1].\n", stderr="")
        with mock.patch("apps.chat.services.inference.subprocess.run", return_value=completed) as run:
            answer = llm.generate("SYSTEM RULES", "Manual passages: ...")
        self.assertEqual(answer, "Stop first [1].")
        command = run.call_args.args[0]
        self.assertEqual(command[:2], ["/bin/claude", "-p"])
        self.assertEqual(command[command.index("--tools") + 1], "")
        for flag in ("--safe-mode", "--strict-mcp-config", "--no-session-persistence"):
            self.assertIn(flag, command)
        system_prompt = command[command.index("--system-prompt") + 1]
        self.assertTrue(system_prompt.startswith("SYSTEM RULES"))
        self.assertIn("Do not use Markdown", system_prompt)
        self.assertEqual(command[command.index("--model") + 1], "haiku")
        self.assertNotIn("Manual passages: ...", command)
        self.assertEqual(run.call_args.kwargs["input"], "Manual passages: ...")
        self.assertEqual(run.call_args.kwargs["timeout"], 30)

    def test_blank_model_uses_cli_default(self):
        llm = self.make(model="")
        completed = mock.Mock(returncode=0, stdout="ok [1]", stderr="")
        with mock.patch("apps.chat.services.inference.subprocess.run", return_value=completed) as run:
            llm.generate("s", "u")
        self.assertNotIn("--model", run.call_args.args[0])

    def test_cli_failure_raises(self):
        llm = self.make()
        completed = mock.Mock(returncode=1, stdout="", stderr="Not logged in")
        with mock.patch("apps.chat.services.inference.subprocess.run", return_value=completed):
            with self.assertRaisesRegex(RuntimeError, "Not logged in"):
                llm.generate("s", "u")


class SourceLinkTests(TestCase):
    """Cited passages link to the served local copy and, when known, the official original."""

    def setUp(self):
        import json
        import tempfile
        from pathlib import Path

        self.data_dir = Path(tempfile.mkdtemp())
        self.outside_dir = Path(tempfile.mkdtemp())
        (self.data_dir / "manual.pdf").write_bytes(b"%PDF-1.4 test manual")
        (self.data_dir / "rules.md").write_text("# Scooter rules\nNever ride on sidewalks.", encoding="utf-8")
        (self.data_dir / "notes.json").write_text("{}", encoding="utf-8")
        (self.outside_dir / "secret.md").write_text("not part of the knowledge base", encoding="utf-8")
        (self.data_dir / "source_links.json").write_text(json.dumps({
            "rules.md": "https://example.gov/scooter-rules",
            "manual.pdf": "javascript:alert(1)",  # Only https links are trusted.
        }), encoding="utf-8")
        self.settings_override = override_settings(KNOWLEDGE_DATA_DIR=self.data_dir)
        self.settings_override.enable()

    def tearDown(self):
        import shutil

        self.settings_override.disable()
        shutil.rmtree(self.data_dir, ignore_errors=True)
        shutil.rmtree(self.outside_dir, ignore_errors=True)

    def passage(self, source_path, title, page=None):
        from apps.knowledge.services.vector_retrieval import RetrievedChunk

        document = Document.objects.create(title=title, source_path=str(source_path))
        chunk = Chunk.objects.create(document=document, position=0, page=page, text="x", embedding=[1.0])
        return RetrievedChunk(chunk, 0.9)

    def test_cited_passages_get_local_and_official_links(self):
        from apps.knowledge.services.sources import describe_sources

        manual = self.passage(self.data_dir / "manual.pdf", "Driver's Manual", page=7)
        rules = self.passage(self.data_dir / "rules.md", "Scooter Rules")
        web = self.passage("https://dds.georgia.gov/page", "DDS Page")
        uncited = self.passage(self.data_dir / "rules.md", "Not cited")

        sources = describe_sources([manual, rules, web, uncited], cited=[3, 1, 2, 9, 1])

        self.assertEqual([source["number"] for source in sources], [1, 2, 3])
        self.assertEqual(sources[0], {
            "number": 1, "title": "Driver's Manual", "page": 7,
            "url": f"/api/v1/documents/{manual.chunk.document.pk}/file/#page=7", "official_url": None,
        })
        self.assertEqual(sources[1]["url"], f"/api/v1/documents/{rules.chunk.document.pk}/file/")
        self.assertEqual(sources[1]["official_url"], "https://example.gov/scooter-rules")
        self.assertEqual((sources[2]["url"], sources[2]["official_url"]),
                         ("https://dds.georgia.gov/page", "https://dds.georgia.gov/page"))

    def test_document_file_serves_local_copy_inline(self):
        pdf = self.passage(self.data_dir / "manual.pdf", "Driver's Manual").chunk.document
        rules = self.passage(self.data_dir / "rules.md", "Scooter Rules").chunk.document

        response = self.client.get(f"/api/v1/documents/{pdf.pk}/file/")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response["Content-Type"], "application/pdf")
        self.assertTrue(response["Content-Disposition"].startswith("inline"))
        self.assertEqual(b"".join(response.streaming_content), b"%PDF-1.4 test manual")

        response = self.client.get(f"/api/v1/documents/{rules.pk}/file/")
        self.assertEqual(response["Content-Type"], "text/plain; charset=utf-8")
        self.assertIn("Never ride on sidewalks.", b"".join(response.streaming_content).decode())

    def test_document_file_refuses_anything_outside_the_knowledge_folder(self):
        outside = self.passage(self.outside_dir / "secret.md", "Outside").chunk.document
        unsupported = self.passage(self.data_dir / "notes.json", "Unsupported").chunk.document
        missing = self.passage(self.data_dir / "deleted.pdf", "Deleted").chunk.document
        web = self.passage("https://dds.georgia.gov/page", "Web").chunk.document

        for document in (outside, unsupported, missing, web):
            self.assertEqual(self.client.get(f"/api/v1/documents/{document.pk}/file/").status_code, 404)
        self.assertEqual(self.client.get("/api/v1/documents/999999/file/").status_code, 404)
        self.assertEqual(self.client.post(f"/api/v1/documents/{outside.pk}/file/").status_code, 405)


class SemanticAnswerSimilarityTests(TestCase):
    def test_similarity_uses_cosine_and_handles_empty_answers(self):
        from apps.knowledge.services.evaluation import semantic_answer_similarity

        class Embedder:
            def embed_documents(self, texts):
                return [[1, 0], [0.8, 0.6]]

        self.assertAlmostEqual(
            semantic_answer_similarity("Expected answer", "Paraphrase", Embedder()), 0.8
        )
        self.assertEqual(semantic_answer_similarity("", "Actual", Embedder()), 0)

    @override_settings(RAG_TOP_K=9, RAG_MIN_SCORE=0.28)
    def test_initial_runtime_configuration_uses_environment_retrieval_values(self):
        from apps.knowledge.models import SystemConfiguration

        config = SystemConfiguration.current()

        self.assertEqual(config.top_k, 9)
        self.assertEqual(config.similarity_threshold, 0.28)


@override_settings(RAG_EMBEDDER="hashing")
class DeveloperPortalApiTests(TestCase):
    def setUp(self):
        from django.contrib.auth import get_user_model

        user = get_user_model().objects.create_user(
            username="portal-test", password="test-password", is_staff=True
        )
        self.client.force_login(user)

    def test_config_endpoint_returns_answer_similarity_threshold(self):
        from apps.knowledge.models import SystemConfiguration

        response = self.client.get("/api/v1/developer/config/")

        self.assertEqual(response.status_code, 200, response.content)
        self.assertEqual(response.json()["answer_similarity_threshold"], 0.75)
        self.assertFalse(SystemConfiguration.objects.exists())

    @override_settings(KNOWLEDGE_ALLOWED_HOSTS=[])
    def test_url_operations_explain_missing_ingestion_allowlist(self):
        payload = json.dumps({"url": "https://dds.georgia.gov/manual"})
        for path in (
            "/api/v1/developer/ingest/url/preview/",
            "/api/v1/developer/ingest/url/",
        ):
            with self.subTest(path=path):
                response = self.client.post(
                    path, data=payload, content_type="application/json"
                )
                self.assertEqual(response.status_code, 503)
                self.assertIn("KNOWLEDGE_ALLOWED_HOSTS", response.json()["detail"])

    def test_document_edit_reindexes_changed_source_with_active_chunk_settings(self):
        from apps.knowledge.models import Document, SystemConfiguration

        SystemConfiguration.objects.create(chunk_size=15, chunk_overlap=0)
        document = ingest_pages(
            [RawPage(" ".join(f"old{number}" for number in range(15)))],
            title="Old title",
            source_path="upload:manual.txt",
            embedder=HashingEmbedder(),
        )
        new_text = " ".join(f"rule{number}" for number in range(30))

        response = self.client.patch(
            f"/api/v1/developer/documents/{document.pk}/",
            data=json.dumps({"title": "Updated title", "raw_text": new_text}),
            content_type="application/json",
        )

        self.assertEqual(response.status_code, 200, response.content)
        self.assertTrue(response.json()["reindexed"])
        updated = Document.objects.get(source_path="upload:manual.txt")
        self.assertEqual(updated.title, "Updated title")
        self.assertEqual(updated.raw_text, new_text)
        self.assertEqual(updated.chunks.count(), 2)

    def test_document_metadata_edit_does_not_reembed_source(self):
        from apps.knowledge.models import Document

        document = ingest_pages(
            [RawPage(RIGHT_OF_WAY_PAGE)],
            title="Manual",
            source_path="manual.md",
            embedder=HashingEmbedder(),
        )
        original_chunk_ids = list(document.chunks.values_list("id", flat=True))

        response = self.client.patch(
            f"/api/v1/developer/documents/{document.pk}/",
            data=json.dumps({"category": "rules"}),
            content_type="application/json",
        )

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["category"], "rules")
        self.assertEqual(list(document.chunks.values_list("id", flat=True)), original_chunk_ids)

    def test_embedding_model_change_reindexes_chunks_before_saving_model(self):
        from django.test import override_settings
        from apps.knowledge.models import Chunk, Document, SystemConfiguration

        config = SystemConfiguration.objects.create(embedding_model="old-model")
        document = Document.objects.create(title="Manual")
        chunk = Chunk.objects.create(document=document, position=0, text="Rule text", embedding=[1, 0])

        class Embedder:
            def embed_documents(self, texts):
                return [[0, 1] for _ in texts]

        values = {
            "chunk_size": 220,
            "chunk_overlap": 40,
            "top_k": 5,
            "similarity_threshold": 0.55,
            "answer_similarity_threshold": 0.75,
            "embedding_model": "new-model",
            "llm_model": "test-llm",
        }
        with override_settings(RAG_EMBEDDER="gemini", GEMINI_API_KEY="test-key"):
            with mock.patch("apps.api.views.get_embedder", return_value=Embedder()):
                response = self.client.post(
                    "/api/v1/developer/config/",
                    data=json.dumps(values),
                    content_type="application/json",
                )

        self.assertEqual(response.status_code, 200, response.content)
        self.assertEqual(response.json()["reindexed_chunks"], 1)
        chunk.refresh_from_db()
        config.refresh_from_db()
        self.assertEqual(chunk.embedding, [0, 1])
        self.assertEqual(config.embedding_model, "new-model")

    def test_persisted_model_choices_drive_embedding_and_generation(self):
        from django.test import override_settings
        from apps.chat.services.inference import get_llm
        from apps.knowledge.models import SystemConfiguration
        from apps.knowledge.services.embedding_generation import get_embedder

        SystemConfiguration.objects.create(
            embedding_model="configured-embedding",
            llm_model="configured-chat",
        )
        with override_settings(
            RAG_EMBEDDER="gemini",
            RAG_LLM="gemini",
            GEMINI_API_KEY="test-key",
        ):
            with mock.patch(
                "apps.knowledge.services.embedding_generation.GeminiEmbedder"
            ) as embedding_factory, mock.patch(
                "apps.chat.services.inference.GeminiInference"
            ) as llm_factory:
                get_embedder()
                get_llm()

        self.assertEqual(embedding_factory.call_args.args[1], "configured-embedding")
        self.assertEqual(llm_factory.call_args.args[1], "configured-chat")

    def test_evaluation_passes_semantic_paraphrase_and_fails_below_threshold(self):
        from apps.chat.services.rag import ChatResult
        from apps.knowledge.models import Chunk, Document, EvaluationTest, SystemConfiguration
        from apps.knowledge.services.vector_retrieval import RetrievedChunk

        SystemConfiguration.objects.create(answer_similarity_threshold=0.75)
        document = Document.objects.create(title="Georgia Driver's Manual")
        chunk = Chunk.objects.create(document=document, position=0, text="Manual rule", embedding=[1])
        retrieved = RetrievedChunk(chunk, 0.9)
        tests = [
            EvaluationTest.objects.create(question="Question one", expected_answer="high expected"),
            EvaluationTest.objects.create(question="Question two", expected_answer="low expected"),
        ]

        class Embedder:
            def embed_documents(self, texts):
                if texts[0] == "low expected":
                    return [[1, 0], [0.6, 0.8]]
                return [[1, 0], [0.8, 0.6]]

        def fake_answer(question, embedder=None):
            return ChatResult(
                answer="A safe, documented answer [1].",
                grounded=True,
                retrieved_chunks=[retrieved],
            )

        with mock.patch(
            "apps.chat.services.rag.answer_question", side_effect=fake_answer
        ), mock.patch(
            "apps.knowledge.services.embedding_generation.get_embedder",
            return_value=Embedder(),
        ):
            response = self.client.post(
                "/api/v1/developer/evaluations/run/",
                data=json.dumps({}),
                content_type="application/json",
            )

        self.assertEqual(response.status_code, 201, response.content)
        self.assertEqual(response.json()["save_status"], "saved")
        results = {result["test_id"]: result for result in response.json()["results"]}
        self.assertAlmostEqual(response.json()["summary"]["average_answer_similarity"], 0.7)
        self.assertTrue(results[tests[0].pk]["passed"])
        self.assertAlmostEqual(results[tests[0].pk]["answer_similarity"], 0.8)
        self.assertEqual(results[tests[0].pk]["expected_answer"], "high expected")
        self.assertEqual(results[tests[0].pk]["actual_answer"], "A safe, documented answer [1].")
        self.assertFalse(results[tests[1].pk]["passed"])
        self.assertIn(
            "answer_below_similarity_threshold",
            results[tests[1].pk]["failure_categories"],
        )

    def test_evaluation_test_requires_expected_answer(self):
        response = self.client.post(
            "/api/v1/developer/tests/",
            data=json.dumps({"question": "Known question", "expected_answer": " "}),
            content_type="application/json",
        )

        self.assertEqual(response.status_code, 400)

    def test_evaluation_result_write_failure_returns_results_without_saving(self):
        from django.db import OperationalError, connection

        from apps.chat.services.rag import ChatResult
        from apps.knowledge.models import EvaluationResult, EvaluationRun, EvaluationTest

        test = EvaluationTest.objects.create(question="Test question", expected_answer="Test answer")
        result_table = EvaluationResult._meta.db_table

        def fail_result_write(execute, sql, params, many, context):
            if sql.startswith("INSERT") and result_table in sql:
                raise OperationalError("disk I/O error")
            return execute(sql, params, many, context)

        with connection.execute_wrapper(fail_result_write), mock.patch(
            "apps.chat.services.rag.answer_question",
            return_value=ChatResult(answer="Test answer", grounded=False),
        ), self.assertLogs("apps.api.views", level="ERROR"):
            response = self.client.post(
                "/api/v1/developer/evaluations/run/",
                data=json.dumps({"test_ids": [test.pk]}),
                content_type="application/json",
            )

        self.assertEqual(response.status_code, 200, response.content)
        run = response.json()
        self.assertEqual(run["save_status"], "failed")
        self.assertIsNone(run["id"])
        self.assertEqual(run["total_tests"], 1)
        self.assertEqual(run["results"][0]["actual_answer"], "Test answer")
        self.assertIsNone(run["results"][0]["id"])
        self.assertFalse(EvaluationRun.objects.exists())
        self.assertFalse(EvaluationResult.objects.exists())

    def test_evaluation_can_run_without_any_database_writes(self):
        from django.db import connection

        from apps.chat.services.rag import ChatResult
        from apps.knowledge.models import EvaluationRun, EvaluationTest

        test = EvaluationTest.objects.create(question="Test question", expected_answer="Test answer")

        def assert_read_only(execute, sql, params, many, context):
            self.assertTrue(sql.lstrip().upper().startswith("SELECT"), sql)
            return execute(sql, params, many, context)

        with connection.execute_wrapper(assert_read_only), mock.patch(
            "apps.chat.services.rag.answer_question",
            return_value=ChatResult(answer="Test answer", grounded=False),
        ):
            response = self.client.post(
                "/api/v1/developer/evaluations/run/",
                data=json.dumps({"test_ids": [test.pk], "save_history": False}),
                content_type="application/json",
            )

        self.assertEqual(response.status_code, 200, response.content)
        run = response.json()
        self.assertEqual(run["save_status"], "skipped")
        self.assertEqual(run["results"][0]["test_id"], test.pk)
        self.assertEqual(run["results"][0]["actual_answer"], "Test answer")
        self.assertFalse(EvaluationRun.objects.exists())

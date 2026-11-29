from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [
        ("knowledge", "0003_evaluation_models"),
    ]

    operations = [
        migrations.AddField(
            model_name="systemconfiguration",
            name="answer_similarity_threshold",
            field=models.FloatField(default=0.75),
        ),
        migrations.AddField(
            model_name="evaluationresult",
            name="answer_similarity",
            field=models.FloatField(blank=True, null=True),
        ),
        migrations.AddField(
            model_name="evaluationresult",
            name="answer_similarity_threshold",
            field=models.FloatField(blank=True, null=True),
        ),
        migrations.AddField(
            model_name="evaluationresult",
            name="scoring_error",
            field=models.TextField(blank=True),
        ),
        migrations.AddField(
            model_name="evaluationresult",
            name="expected_sources",
            field=models.TextField(blank=True),
        ),
        migrations.AddField(
            model_name="evaluationresult",
            name="expected_visualization",
            field=models.CharField(blank=True, max_length=128),
        ),
        migrations.AddField(
            model_name="evaluationresult",
            name="cited_sources",
            field=models.JSONField(default=list),
        ),
    ]

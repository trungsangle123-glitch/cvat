# Copyright (C) 2026
# SPDX-License-Identifier: MIT

import django.db.models.deletion
from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ("engine", "0107_remove_annotationguide_is_public"),
    ]

    operations = [
        migrations.CreateModel(
            name="PrelabelReview",
            fields=[
                (
                    "id",
                    models.BigAutoField(
                        auto_created=True, primary_key=True, serialize=False, verbose_name="ID"
                    ),
                ),
                ("payload", models.JSONField(default=dict)),
                ("reviewed_frames", models.JSONField(default=list)),
                ("updated_date", models.DateTimeField(auto_now=True)),
                (
                    "job",
                    models.OneToOneField(
                        blank=True,
                        null=True,
                        on_delete=django.db.models.deletion.CASCADE,
                        related_name="prelabel_review",
                        to="engine.job",
                    ),
                ),
                (
                    "task",
                    models.OneToOneField(
                        blank=True,
                        null=True,
                        on_delete=django.db.models.deletion.CASCADE,
                        related_name="prelabel_review",
                        to="engine.task",
                    ),
                ),
            ],
            options={
                "default_permissions": (),
                "constraints": [
                    models.CheckConstraint(
                        check=models.Q(
                            models.Q(("job__isnull", False), ("task__isnull", True)),
                            models.Q(("job__isnull", True), ("task__isnull", False)),
                            _connector="OR",
                        ),
                        name="engine_prelabelreview_exactly_one_scope",
                    )
                ],
            },
        ),
    ]

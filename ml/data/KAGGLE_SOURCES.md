# Original Kaggle-style diagnostic source

The repository's original `student_placement_train.csv` and `student_placement_test.csv` files were documented as owner-supplied from Kaggle's **Binary Classification of Student Placement Outcomes** competition. The repository does not retain an independently verifiable source URL, data dictionary, institution, label-construction details, or real-outcome validation. These files remain unchanged for audit evidence only; they are not used by the current model training command.

The original labeled CSV has 8,000 rows, `placed` target, `student_id`, and 26 candidate predictors. The original test CSV has 2,000 unlabeled rows. Previous inspection found near-chance predictive signal and very small feature separation; see `ML_IMPROVEMENT_REPORT.md` for the full diagnostic. Their presence does not establish that their rows or labels are verified real institutional outcomes.

## Current model source

The current prototype uses `arya_synthetic_placement_train.csv` and `arya_synthetic_placement_test.csv`, generated reproducibly by `ml/generate_synthetic_data.py`. These are explicitly synthetic/demo records and labels, not Kaggle data or real student outcomes. See `ML_DATASET_CARD.md`.

# ARYA AI ML Improvement Report

## A. Original Kaggle-style dataset diagnosis (preserved)

The detailed original analysis is retained in [ML_KAGGLE_DIAGNOSTIC_ARCHIVE.md](ML_KAGGLE_DIAGNOSTIC_ARCHIVE.md); the source CSVs are also unchanged.

The original `student_placement_train.csv` evidence remains in `ml/data/`; no original source CSV was overwritten or deleted. Its 8,000 labeled rows contained 6,370 not placed (79.625%) and 1,630 placed (20.375%). Numeric feature effect sizes were extremely small (largest absolute Cohen's *d* about 0.058); single-feature AUCs clustered around 0.50. Category associations were negligible. The previous combined-model heldout result was ROC-AUC 0.4918 and PR-AUC 0.2031, with mean CV ROC-AUC about 0.509. The checked-in analysis also documents small class-conditional feature differences and the lack of verified label provenance. The dataset was not reused for the new model.

The original threshold-0.50 classifier reported accuracy 0.7944 but precision 0.2000, recall 0.0031, and F1 0.0060; that accuracy mostly reflected predicting the 79.6% majority class. The earlier training command could not reproduce its stored metrics until the unconditional XGBoost import was removed.

## B. New synthetic prototype experiment

The explicit generator is `ml/generate_synthetic_data.py`. It created `ml/data/arya_synthetic_placement_train.csv` with **10,000** rows and `ml/data/arya_synthetic_placement_test.csv` with **2,500** independent rows. Both contain 10 proposed ARYA-compatible predictors, `record_id`, and `placed`. They contain no names, contact fields, or actual student identities. Train target counts are 5,928/4,072 (40.72% placed); test counts are 1,494/1,006 (40.24% placed). Fixed generation seeds are 1729 and 2718.

The generated target is exactly defined in the dataset card: “Synthetic placement outcome used for prototype model validation; not a verified institutional placement outcome.” Labels are Bernoulli draws from a noisy logistic propensity using visible features; no threshold rule or hidden target proxy is used. There is overlap and moderate class balance. This validates a reproducible ML workflow against a disclosed toy data-generating process, not real students.

The schema proposal is in `ML_SCHEMA_PROPOSAL.md`. Features are CGPA, attendance, backlogs, recorded coding problems solved, aptitude score, communication score, technical-skills count, project count, internship count, and certification count. Unsupported or inconsistent attributes (age, gender, mock interview, social-profile scores, internship months, generic platform score, free-form domain) are excluded.

## C. Model comparison and current synthetic metrics

`python ml/train.py` validated data, compared four candidates with stratified five-fold CV, selected by mean ROC-AUC with PR-AUC as tie-break, selected threshold from training-only OOF F1, refit on all train rows, and evaluated once on the separate synthetic test CSV. The saved artifact includes numeric imputation and estimator pipeline.

| Candidate | Mean CV ROC-AUC | SD | Mean CV PR-AUC | Mean CV F1 at 0.5 |
|---|---:|---:|---:|---:|
| Logistic Regression | 0.7425 | 0.0090 | 0.6480 | 0.5751 |
| Random Forest | 0.7432 | 0.0083 | 0.6408 | 0.6237 |
| Extra Trees (selected) | 0.7489 | 0.0092 | 0.6510 | 0.6382 |
| Gradient Boosting | 0.7464 | 0.0107 | 0.6463 | 0.5766 |

Selected artifact: **Extra Trees** (`n_estimators=220`, `min_samples_leaf=8`, `max_features=sqrt`, `class_weight=balanced`), version `arya-synthetic-demo-2026.10-v1`, threshold **0.45**. Separate synthetic test metrics: ROC-AUC **0.7354**, PR-AUC **0.6348**, precision **0.5341**, recall **0.7793**, F1 **0.6338**, accuracy **0.6376**, Brier score **0.2090**. Confusion matrix: TN=810, FP=684, FN=222, TP=784. These values are generated in `ml/models/training_metrics.json`; none are hardcoded in the training code.

The result is moderate recovery of the fixed noisy synthetic label rule, not a real-placement result. The generator applies the same fixed feature/label rule to both splits and uses independent random seeds; no test distribution statistics set the target intercept. It does not target a high accuracy number.

## D. Integration, validation, and limitations

- `ml/validate_dataset.py` checks exact schema compatibility, target validity, missingness, numeric bounds/types, duplicate IDs/rows, train/test ID disjointness, PII-like columns/email values, exact target copies, class-conditional means, and basic feature-target associations. Current generated CSVs pass; no duplicate rows or IDs were found.
- Prediction validates all 10 required inputs and rejects absent, nonnumeric, nonfinite, fractional count, or out-of-range values. The response identifies `dataset_type: synthetic_demo`, model/version, threshold, evaluation metadata, and the selected estimator's native feature-importance values. It returns no confidence score.
- Backend inference now requires a completed profile and maps only declared ARYA attributes. Missing values produce HTTP 422; inference/model failures produce HTTP 503. Existing auth, HttpOnly session, tenant checks, role checks, and student isolation remain around the routes.
- Coaching remains local and deterministic. It distinguishes missing information as `not_recorded`, emits `needs_attention` recommendations, sorts active backlogs as Critical, and does not mark activities completed because the current profile schema has no completion evidence for these recommendation actions.
- The readiness UI labels the result as a prototype estimate, states that the model uses synthetic data, and says real institutional validation is required. Existing preparation scoring remains separate.
- `ML_SCHEMA_PROPOSAL.md` records why the old feature mapping included approximations/defaults and what ARYA actually records. `ML_DATASET_CARD.md` describes generation, target, results, limitations, and deployment requirements.

Executed checks: Python syntax compilation passed; dataset validation passed; three Python inference tests passed; two deterministic guidance tests passed; valid prediction returned synthetic-demo metadata; missing and out-of-range prediction payloads were rejected; `npm run lint` and `npm run build` passed. API health returned 200; unauthenticated readiness/coach returned 401; incomplete-profile readiness returned 422; authorized completed-profile readiness and local coach returned 200. Same-tenant cross-student and cross-tenant readiness requests returned 404. Temporary QA records were used to verify authorized student, faculty, T&P, and recruiter reads and were removed by restoring the JSON datastore backup. Recruiter access was tested with a temporary fixture because the current API has no recruiter self-registration route.

Synthetic feature distributions are simplified and the outcome mechanism is known by construction. List counts do not measure quality. Profile completion does not independently verify all user-entered claims. The model is not calibrated/validated against institutional outcomes and is not appropriate for decisions about actual students.

## E. Next step: institutional validation

Obtain authorized historical records from a participating institution, define a verified target and observation window, collect only consistently measured pre-outcome ARYA features, and keep cohorts separated by time or institution for evaluation. Compare against prevalence and transparent baselines; review calibration, subgroup behavior, data governance, and outcome-label quality with institutional stakeholders. Replace the synthetic demonstration model only after that evidence is available. Do not fabricate real student data or claim the synthetic metrics generalize.

## Commands

```bash
npm install
python -m pip install -r ml/requirements.txt
npm run ml:generate
npm run ml:validate
npm run ml:train
python -c "import json; print(json.dumps(json.load(open('ml/models/training_metrics.json'))['evaluation'], indent=2))"
```

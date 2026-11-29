# ARYA AI ML Schema Proposal

## Audit basis

`StudentRecord` in `src/types/index.ts` is the profile contract. Registration initializes many numeric fields to zero and `isProfileCompleted` to false; therefore the backend must not interpret an incomplete registration's defaults as measured readiness. The proposal uses the same profile fields after the existing profile-completion workflow has been completed. Empty arrays then represent zero recorded entries. No identity, contact, tenant, demographic, or derived psychometric features enter the model.

## Proposed synthetic-demo model features

| Feature | Source in ARYA | Direct / Derived | Currently available? | Can safely be used for ML? | If unavailable, what should be done? |
|---|---|---|---|---|---|
| `cgpa` | `StudentRecord.CGPA` | Direct | Yes; profile input, 0–10 | Yes after profile completion and range validation | Reject missing/invalid value; do not default to zero |
| `attendance_percentage` | `Attendance_Percentage` | Direct | Yes; profile input, 0–100 | Yes after profile completion and range validation | Reject missing/invalid value |
| `backlogs` | `Backlogs` | Direct | Yes; profile input/count | Yes, nonnegative integer only | Reject missing/invalid value |
| `coding_problems_solved` | `Coding_Activity.problemsSolved` | Direct stored aggregate | Yes; profile workflow stores the total | Yes, nonnegative integer; it is an activity count, not a score | Reject missing value; do not infer from platform rating |
| `aptitude_score` | `Aptitude_Score` | Direct | Yes; entered on 0–100 scale | Yes after completion and range validation | Reject missing/invalid value |
| `communication_score` | `Communication_Score` | Direct | Yes; ARYA scale is 0–10 | Yes, preserve ARYA's scale consistently | Reject missing/invalid value |
| `technical_skills_count` | `Technical_Skills` | Derived count of recorded list items | Yes when the list is present | Yes as a transparent portfolio-count proxy; it is not a technical assessment score | Reject if the list is absent; collect a structured skills assessment before using a score |
| `projects_count` | `Projects` | Derived count of recorded list items | Yes when the list is present | Yes as a recorded project count only; it does not measure project quality | Reject if the list is absent; do not claim project depth |
| `internships_count` | `Internships` | Derived count of recorded list items | Yes when the list is present | Yes as a recorded experience count only | Reject if the list is absent; do not fabricate internship months/employers |
| `certifications_count` | `Certifications` | Derived count of recorded list items | Yes when the list is present | Yes as a count only; relevance/verification are not measured | Reject if the list is absent; do not claim a certification was verified |

## Excluded fields

`age` and `gender` are not in the declared `StudentRecord` contract and are not needed for readiness estimation. `coding_score` and `coding_platform_score` were previously inferred from a mixture of solved counts and platform-specific ratings, which are not comparable measures; use the directly stored problem count instead. `technical_score` was synthesized from skill and project counts; retain the two transparent counts and do not call them an assessment score. `internship_months`, hackathon counts, GitHub count, LinkedIn score, resume score, soft-skills score, leadership score, extracurricular score, training hours, and mock-interview score are not reliably represented by the declared profile schema. `preferred_domain` is not constrained to the dataset's categories. These should remain excluded until ARYA collects and validates consistent fields.

## Inference contract

Readiness inference is available only for a completed profile with every required value present and valid. An empty, present list is treated as zero recorded list items. Missing list/numeric objects are validation errors. Registration defaults do not qualify as a completed profile. The synthetic target is only a demonstration label and must never be presented as an actual student's verified placement outcome.

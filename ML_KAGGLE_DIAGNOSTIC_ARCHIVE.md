# Archived diagnosis: original Kaggle-style dataset

This archive preserves the read-only findings about the original CSVs. The original files remain in `ml/data/student_placement_train.csv` and `student_placement_test.csv`; they are not used by current model training.

## Dataset and baseline evidence

The repository provenance note described the data as owner-supplied from Kaggle's “Binary Classification of Student Placement Outcomes” competition. It supplied no independently verifiable URL, data dictionary, collection institution, or target-construction evidence. The 8,000-row training file had 6,370 `placed=0` and 1,630 `placed=1` (20.375% positive); the separate 2,000-row CSV had no target. Training data had 2,178 missing cells, zero duplicate rows/IDs; the unlabeled CSV had 581 missing cells, zero duplicate rows/IDs, and no ID overlap. Feature schemas and categories matched.

The previously checked-in threshold-0.5 Extra Trees metrics were accuracy 0.7944, precision 0.2000, recall 0.0031, F1 0.0060, ROC-AUC 0.5101. Test counts were TN=1,270, FP=4, FN=325, TP=1. Accuracy mostly reflected the 79.625% majority class. A later controlled comparison had mean CV ROC-AUCs: Logistic Regression 0.5001, Random Forest 0.4917, Extra Trees 0.5091, Gradient Boosting 0.4823. The later recall-focused threshold-0.30 Extra Trees run had ROC-AUC 0.4918, PR-AUC 0.2031, precision 0.2055, recall 0.8528, F1 0.3311, accuracy 0.2981; it did not demonstrate useful ranking signal.

## Numeric feature separation

Means, SDs and medians below are `placed=0` / `placed=1`; Cohen's *d* is class 1 minus class 0; “AUC” is the raw univariate AUC in its better direction. All absolute effects were below 0.06 and all raw univariate AUCs were near 0.50.

| Feature | Mean±SD 0 | Median 0 | Mean±SD 1 | Median 1 | d | AUC |
|---|---:|---:|---:|---:|---:|---:|
| cgpa | 7.566±0.849 | 7.57 | 7.615±0.833 | 7.62 | .058 | .515 |
| aptitude_score | 55.837±14.296 | 55.7 | 56.555±13.676 | 56.6 | .051 | .514 |
| mock_interview_score | 72.922±11.263 | 73.0 | 73.437±11.057 | 73.4 | .046 | .515 |
| technical_score | 54.138±15.543 | 54.1 | 54.837±15.457 | 55.1 | .045 | .514 |
| internships_count | .908±.956 | 1 | .945±.970 | 1 | .039 | .510 |
| internship_months | 3.853±3.953 | 3.1 | 4.002±4.079 | 3.2 | .037 | .509 |
| resume_score | 61.570±11.992 | 61.4 | 61.151±11.730 | 60.4 | -.035 | .510 |
| github_projects | 2.789±1.896 | 3 | 2.855±1.945 | 3 | .035 | .509 |
| coding_platform_score | 743.895±237.486 | 743 | 751.671±232.629 | 763 | .033 | .512 |
| projects_count | 2.592±1.637 | 2 | 2.644±1.682 | 2 | .031 | .507 |
| coding_score | 53.069±15.713 | 52.8 | 53.522±15.857 | 53.3 | .029 | .508 |
| extracurricular_score | 57.884±16.588 | 57.9 | 57.488±16.848 | 56.95 | -.024 | .508 |
| backlogs | .551±.732 | 0 | .534±.731 | 0 | -.023 | .507 |
| hackathons_won | .157±.394 | 0 | .166±.412 | 0 | .023 | .504 |
| age | 21.673±1.140 | 22 | 21.698±1.148 | 22 | .021 | .506 |
| linkedin_score | 63.194±10.964 | 63.0 | 63.387±11.095 | 63.6 | .018 | .506 |
| soft_skills_score | 71.092±9.831 | 71 | 70.939±9.924 | 71 | -.016 | .503 |
| certifications_count | 2.101±1.463 | 2 | 2.120±1.426 | 2 | .013 | .506 |
| communication_score | 57.934±13.976 | 57.8 | 57.796±14.213 | 57.8 | -.010 | .501 |
| leadership_score | 53.286±14.292 | 53.4 | 53.397±14.348 | 53.5 | .008 | .503 |
| attendance_percentage | 81.902±8.871 | 81.9 | 81.966±8.608 | 82.1 | .007 | .501 |
| major_projects | .901±.940 | 1 | .907±.962 | 1 | .006 | .501 |
| training_hours | 54.136±31.399 | 48.2 | 53.943±31.611 | 48.4 | -.006 | .501 |
| hackathons_participated | 1.319±1.154 | 1 | 1.323±1.121 | 1 | .003 | .505 |

Single-feature five-fold OOF Logistic Regression AUCs for CGPA, attendance, coding, technical, projects, internships, communication, aptitude, mock interview, and coding-platform score ranged from 0.489 to 0.514; PR-AUCs ranged from 0.196 to 0.209 around the 0.20375 prevalence baseline.

## Categorical and missingness findings

Gender counts/rates: Female 2,961 / 21.04%; Male 4,885 / 19.94%; Other 154 / 21.43%. Cramér's V=.014, *p*=.476. Domain rates: AI/ML 21.16%; Business Analytics 21.64%; Cloud Computing 21.67%; Cyber Security 17.93%; Data Science 18.88%; Software Development 20.76%. Cramér's V=.031, *p*=.163. Neither category had meaningful separation.

Missing values differed little by target. The largest raw gap was resume-score missingness (2.15% vs 3.19%, *p*=.0137), but after Benjamini-Hochberg correction across the 11 missingness comparisons the adjusted *p* was .150. No missingness association survived correction.

## Feature-to-profile mismatch and conclusion

The old 26-field model included age/gender absent from `StudentRecord`; scores derived from unrelated ratings/counts; `soft_skills_score` duplicated communication at inference; and LinkedIn, resume, leadership, extracurricular, training, mock-interview, internship-month, and hackathon fields often defaulted to zero or were unavailable. Preferred-role values were free-form, unlike the training category list. These mappings risked distribution mismatch in addition to the source dataset's weak separation.

The source labels may be noisy or otherwise weakly related to the provided features, but the repository does not prove the data is synthetic. Label meaning, placement verification, cohort, time window, and institutional representativeness remain unknown. The technically defensible action was to retain these CSVs as diagnostics and use clearly synthetic data only for pipeline validation while pursuing legitimate institution-specific data for real validation.

"""Generate privacy-free synthetic demonstration records for ARYA's ML prototype."""
from __future__ import annotations

from pathlib import Path
import numpy as np
import pandas as pd
from scipy.special import expit

ROOT = Path(__file__).resolve().parent
DATA = ROOT / "data"
FEATURES = [
    "cgpa", "attendance_percentage", "backlogs", "coding_problems_solved",
    "aptitude_score", "communication_score", "technical_skills_count",
    "projects_count", "internships_count", "certifications_count",
]
TRAIN_SEED = 1729
TEST_SEED = 2718
TRAIN_ROWS = 10_000
TEST_ROWS = 2_500


def generate(rows: int, seed: int, split: str) -> pd.DataFrame:
    rng = np.random.default_rng(seed)
    academic = rng.normal(size=rows)
    engagement = rng.normal(size=rows)
    practice = rng.normal(size=rows)
    practical = 0.35 * engagement + 0.55 * practice + rng.normal(0, 0.75, rows)

    cgpa = np.clip(7.15 + 0.78 * academic + 0.16 * engagement + rng.normal(0, 0.62, rows), 5.0, 10.0)
    attendance = np.clip(81 + 5.5 * engagement + 2.0 * academic + rng.normal(0, 7.5, rows), 45, 100)
    backlog_rate = np.exp(np.clip(-0.50 * academic - 1.0, -2.0, 1.0))
    backlogs = np.clip(rng.poisson(backlog_rate), 0, 4)
    aptitude = np.clip(56 + 6.0 * academic + 4.0 * practice + rng.normal(0, 10.5, rows), 15, 100)
    communication = np.clip(6.1 + 0.45 * engagement + rng.normal(0, 1.35, rows), 1.0, 10.0)
    skills_count = np.clip(rng.poisson(np.exp(np.clip(1.18 + 0.18 * practical, 0.2, 2.3))), 0, 12)
    coding_count = np.clip(np.rint(105 + 42 * practice + 20 * engagement + rng.normal(0, 58, rows)), 0, 500).astype(int)
    projects_count = np.clip(rng.poisson(np.exp(np.clip(0.55 + 0.20 * practical, -0.3, 1.7))), 0, 8)
    internships_count = np.clip(rng.poisson(np.exp(np.clip(-0.28 + 0.18 * engagement, -1.5, 0.8))), 0, 4)
    certifications_count = np.clip(rng.poisson(np.exp(np.clip(0.35 + 0.12 * practice, -0.8, 1.4))), 0, 8)

    frame = pd.DataFrame({
        "cgpa": cgpa,
        "attendance_percentage": attendance,
        "backlogs": backlogs.astype(int),
        "coding_problems_solved": coding_count,
        "aptitude_score": aptitude,
        "communication_score": communication,
        "technical_skills_count": skills_count.astype(int),
        "projects_count": projects_count.astype(int),
        "internships_count": internships_count.astype(int),
        "certifications_count": certifications_count.astype(int),
    })

    # The outcome is a noisy Bernoulli draw from an additive readiness propensity.
    # All terms are visible model features; no hidden target proxy or deterministic cutoff exists.
    signal = (
        0.42 * ((cgpa - 7.2) / 0.9)
        + 0.22 * ((attendance - 80) / 10)
        - 0.28 * (backlogs - 0.55) / 0.75
        + 0.32 * ((np.log1p(coding_count) - 4.55) / 0.62)
        + 0.27 * ((aptitude - 56) / 14)
        + 0.17 * ((communication - 6.1) / 1.7)
        + 0.13 * ((skills_count - 3.5) / 2.4)
        + 0.24 * ((projects_count - 1.9) / 1.7)
        + 0.22 * ((internships_count - 0.8) / 1.0)
        + 0.10 * ((certifications_count - 1.5) / 1.3)
        + rng.normal(0, 0.65, rows)
    )
    # One fixed intercept makes the train/test label rule identical; no holdout statistics are used.
    probability = expit(-0.42 + signal)
    placed = rng.binomial(1, probability, rows)

    # Small, feature-specific MCAR rates model ordinary incomplete data without encoding the label.
    missing_rates = {
        "attendance_percentage": 0.025, "coding_problems_solved": 0.020,
        "aptitude_score": 0.020, "communication_score": 0.020,
        "cgpa": 0.010, "technical_skills_count": 0.015,
        "internships_count": 0.015, "projects_count": 0.015,
    }
    for column, rate in missing_rates.items():
        frame.loc[rng.random(rows) < rate, column] = np.nan

    frame.insert(0, "record_id", [f"SYN-{split.upper()}-{i:06d}" for i in range(1, rows + 1)])
    frame["placed"] = placed.astype(int)
    return frame


def main() -> None:
    DATA.mkdir(parents=True, exist_ok=True)
    train = generate(TRAIN_ROWS, TRAIN_SEED, "train")
    test = generate(TEST_ROWS, TEST_SEED, "test")
    train.to_csv(DATA / "arya_synthetic_placement_train.csv", index=False)
    test.to_csv(DATA / "arya_synthetic_placement_test.csv", index=False)
    print(f"Wrote synthetic/demo datasets: train={len(train)}, test={len(test)}")
    print("Train target distribution:", train.placed.value_counts().sort_index().to_dict())
    print("Test target distribution:", test.placed.value_counts().sort_index().to_dict())


if __name__ == "__main__":
    main()

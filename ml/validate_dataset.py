"""Read-only structural, range, privacy, leakage, and compatibility audit."""
from __future__ import annotations
import argparse
import json
import re
from pathlib import Path
import numpy as np
import pandas as pd
from scipy.stats import pointbiserialr, spearmanr

ROOT = Path(__file__).resolve().parent
TRAIN_DEFAULT = ROOT / "data" / "arya_synthetic_placement_train.csv"
TEST_DEFAULT = ROOT / "data" / "arya_synthetic_placement_test.csv"
FEATURES = ["cgpa", "attendance_percentage", "backlogs", "coding_problems_solved", "aptitude_score",
 "communication_score", "technical_skills_count", "projects_count", "internships_count", "certifications_count"]
SCHEMA = ["record_id", *FEATURES, "placed"]
RANGES = {"cgpa":(0,10), "attendance_percentage":(0,100), "backlogs":(0,10),
 "coding_problems_solved":(0,1000), "aptitude_score":(0,100), "communication_score":(0,10),
 "technical_skills_count":(0,50), "projects_count":(0,50), "internships_count":(0,20), "certifications_count":(0,50)}
INTEGER = {"backlogs", "coding_problems_solved", "technical_skills_count", "projects_count", "internships_count", "certifications_count"}
PII_NAME = re.compile(r"(^|_)(name|email|phone|address|dob|birth|student_id|ssn)(_|$)", re.I)
LEAK_NAME = re.compile(r"target|label|placed|placement_outcome|probability", re.I)
EMAIL_VALUE = re.compile(r"\b[^\s@]+@[^\s@]+\.[^\s@]+\b")

def audit_frame(frame: pd.DataFrame, name: str) -> dict:
    schema_ok = list(frame.columns) == SCHEMA
    errors = []
    if not schema_ok: errors.append(f"{name}: expected columns/order {SCHEMA}; got {list(frame.columns)}")
    if "record_id" not in frame: errors.append(f"{name}: record_id missing")
    else:
        if frame.record_id.isna().any() or frame.record_id.duplicated().any(): errors.append(f"{name}: missing or duplicate record_id")
        if not frame.record_id.astype(str).str.startswith("SYN-").all(): errors.append(f"{name}: IDs must be synthetic tokens")
    pii_cols = [c for c in frame.columns if PII_NAME.search(c)]
    if pii_cols: errors.append(f"{name}: PII-like columns found: {pii_cols}")
    text = frame.select_dtypes(include=["object", "string"])
    value_pii = [c for c in text.columns if c != "record_id" and text[c].astype(str).str.contains(EMAIL_VALUE).any()]
    if value_pii: errors.append(f"{name}: email-like values found in {value_pii}")
    missing_cols = sorted(set(SCHEMA) - set(frame.columns))
    if missing_cols: return {"name":name,"rows":len(frame),"columns":len(frame.columns),"errors":errors,"missing_columns":missing_cols}
    if frame.placed.isna().any() or not set(frame.placed.unique()).issubset({0,1}): errors.append(f"{name}: target must be complete binary 0/1")
    for col,(lo,hi) in RANGES.items():
        values=pd.to_numeric(frame[col],errors="coerce")
        bad=values.notna() & ((values<lo)|(values>hi)|~np.isfinite(values))
        if bad.any(): errors.append(f"{name}: {col} has {int(bad.sum())} out-of-range/nonfinite values")
        if values.isna().sum() > frame[col].isna().sum(): errors.append(f"{name}: {col} contains nonnumeric values")
        if col in INTEGER and ((values.dropna()%1)!=0).any(): errors.append(f"{name}: {col} must contain integers")
    leaked=[c for c in FEATURES if LEAK_NAME.search(c)]
    if leaked: errors.append(f"{name}: target-like feature names: {leaked}")
    for col in FEATURES:
        if col in frame and frame[col].notna().all():
            x=frame[col].to_numpy()
            if np.array_equal(x,frame.placed.to_numpy()) or np.array_equal(x,1-frame.placed.to_numpy()):
                errors.append(f"{name}: exact target copy/complement detected in {col}")
    numeric={}
    for col in FEATURES:
        x=pd.to_numeric(frame[col],errors="coerce")
        assoc=float(pointbiserialr(frame.loc[x.notna(),"placed"],x[x.notna()]).statistic) if x.notna().sum()>2 and x[x.notna()].nunique()>1 else None
        rank=float(spearmanr(frame.loc[x.notna(),"placed"],x[x.notna()]).statistic) if x.notna().sum()>2 and x[x.notna()].nunique()>1 else None
        group=frame.assign(_v=x).groupby("placed")["_v"]
        numeric[col]={"min":None if x.notna().sum()==0 else float(x.min()),"max":None if x.notna().sum()==0 else float(x.max()),
          "missing":int(x.isna().sum()),"mean_by_target":{str(k):(None if pd.isna(v) else float(v)) for k,v in group.mean().items()},
          "point_biserial_r":assoc,"spearman_r":rank}
    return {"name":name,"rows":int(len(frame)),"columns":len(frame.columns),"target_distribution":{str(k):int(v) for k,v in frame.placed.value_counts().sort_index().items()},
      "target_rate":float(frame.placed.mean()),"missing_by_column":{c:int(v) for c,v in frame.isna().sum().items()},
      "duplicate_rows":int(frame.duplicated().sum()),"duplicate_feature_rows_excluding_id":int(frame.drop(columns="record_id").duplicated().sum()),
      "numeric_feature_audit":numeric,"categorical_values":{c:sorted(frame[c].dropna().astype(str).unique().tolist()) for c in frame.select_dtypes(exclude="number").columns if c!="record_id"},
      "errors":errors}

def validate(train_path: Path, test_path: Path) -> dict:
    train=pd.read_csv(train_path); test=pd.read_csv(test_path)
    a=audit_frame(train,"train"); b=audit_frame(test,"test")
    errors=a["errors"]+b["errors"]
    if list(train.columns)!=list(test.columns): errors.append("Train/test schemas or column order differ")
    if "record_id" in train and "record_id" in test and set(train.record_id)&set(test.record_id): errors.append("Train/test record IDs overlap")
    return {"dataset_type":"synthetic_demo","train":a,"test":b,"errors":errors,"valid":not errors}

def main() -> None:
    parser=argparse.ArgumentParser(); parser.add_argument("--train",type=Path,default=TRAIN_DEFAULT); parser.add_argument("--test",type=Path,default=TEST_DEFAULT); args=parser.parse_args()
    result=validate(args.train,args.test); print(json.dumps(result,indent=2,allow_nan=False))
    if not result["valid"]: raise SystemExit(1)

if __name__=="__main__": main()

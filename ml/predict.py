"""Validated local inference for the synthetic ARYA demo pipeline."""
from __future__ import annotations
import json, math, sys
from pathlib import Path
import joblib
import pandas as pd
from validate_dataset import FEATURES, RANGES, INTEGER

ROOT=Path(__file__).resolve().parent
MODEL_PATH=ROOT/"models"/"arya_placement_model.joblib"
METRICS_PATH=ROOT/"models"/"training_metrics.json"

def validate_features(features: dict) -> dict:
    if not isinstance(features,dict): raise ValueError("features must be a JSON object")
    missing=[name for name in FEATURES if name not in features or features[name] is None]
    if missing: raise ValueError("Missing required features: "+", ".join(missing))
    row={}
    for name in FEATURES:
        try: value=float(features[name])
        except (TypeError,ValueError): raise ValueError(f"Feature {name} must be numeric")
        if not math.isfinite(value): raise ValueError(f"Feature {name} must be finite")
        low,high=RANGES[name]
        if value<low or value>high: raise ValueError(f"Feature {name} must be between {low} and {high}")
        if name in INTEGER and not value.is_integer(): raise ValueError(f"Feature {name} must be an integer")
        row[name]=int(value) if name in INTEGER else value
    return row

def predict(features:dict):
    if not MODEL_PATH.exists(): raise FileNotFoundError("Trained synthetic demo model missing; run python ml/train.py")
    metadata=json.loads(METRICS_PATH.read_text())
    if metadata.get("dataset_type")!="synthetic_demo": raise RuntimeError("Model metadata is not marked synthetic_demo")
    row=validate_features(features)
    model=joblib.load(MODEL_PATH)
    probability=float(model.predict_proba(pd.DataFrame([row],columns=FEATURES))[0,1])
    threshold=float(metadata["threshold"])
    return {"placement_probability":probability,"prediction":int(probability>=threshold),
      "model_version":metadata["model_version"],"selected_model":metadata["selected_model"],"threshold":threshold,
      "dataset_type":"synthetic_demo","feature_importance":metadata.get("top_feature_importance",[]),
      "evaluation_metadata":{"metrics":metadata["evaluation"],"cv":metadata["cross_validation"],
        "limitations":metadata["limitations"]}}

def main():
    payload=json.load(sys.stdin)
    if payload.get("action","readiness")!="readiness": raise ValueError("Unsupported action")
    print(json.dumps(predict(payload.get("features",{}))))
if __name__=="__main__": main()

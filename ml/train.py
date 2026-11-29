"""Train a local demo model on explicitly synthetic ARYA records."""
from __future__ import annotations
import argparse, json, warnings
from datetime import datetime, timezone
from pathlib import Path
import joblib
import numpy as np
import pandas as pd
from sklearn.compose import ColumnTransformer
from sklearn.ensemble import ExtraTreesClassifier, GradientBoostingClassifier, RandomForestClassifier
from sklearn.impute import SimpleImputer
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import (accuracy_score, average_precision_score, brier_score_loss,
    confusion_matrix, f1_score, precision_score, recall_score, roc_auc_score)
from sklearn.model_selection import StratifiedKFold, cross_val_predict, cross_validate
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import StandardScaler
from validate_dataset import FEATURES, TRAIN_DEFAULT, TEST_DEFAULT, validate

ROOT=Path(__file__).resolve().parent
MODEL_DIR=ROOT/"models"
MODEL_PATH=MODEL_DIR/"arya_placement_model.joblib"
METRICS_PATH=MODEL_DIR/"training_metrics.json"
TARGET="placed"
SEED=1731

def make_pipeline(estimator, scale=False):
    numeric=[("imputer",SimpleImputer(strategy="median"))]
    if scale: numeric.append(("scale",StandardScaler()))
    prep=ColumnTransformer([("numeric",Pipeline(numeric),FEATURES)],remainder="drop")
    return Pipeline([("preprocess",prep),("model",estimator)])

def evaluate(y,prob,threshold):
    pred=(prob>=threshold).astype(int)
    tn,fp,fn,tp=confusion_matrix(y,pred,labels=[0,1]).ravel()
    return {"accuracy":float(accuracy_score(y,pred)),"precision":float(precision_score(y,pred,zero_division=0)),
      "recall":float(recall_score(y,pred,zero_division=0)),"f1":float(f1_score(y,pred,zero_division=0)),
      "roc_auc":float(roc_auc_score(y,prob)),"pr_auc":float(average_precision_score(y,prob)),
      "brier_score":float(brier_score_loss(y,prob)),"confusion_matrix":[[int(tn),int(fp)],[int(fn),int(tp)]],
      "tn":int(tn),"fp":int(fp),"fn":int(fn),"tp":int(tp)}

def main():
    parser=argparse.ArgumentParser(); parser.add_argument("--dataset",type=Path,default=TRAIN_DEFAULT); parser.add_argument("--test-dataset",type=Path,default=TEST_DEFAULT); args=parser.parse_args()
    audit=validate(args.dataset,args.test_dataset)
    if not audit["valid"]: raise ValueError("Dataset validation failed: "+"; ".join(audit["errors"]))
    train=pd.read_csv(args.dataset); test=pd.read_csv(args.test_dataset)
    X=train[FEATURES]; y=train[TARGET].astype(int); X_test=test[FEATURES]; y_test=test[TARGET].astype(int)
    cv=StratifiedKFold(n_splits=5,shuffle=True,random_state=SEED)
    candidates={
      "logistic_regression":make_pipeline(LogisticRegression(C=0.7,max_iter=1500,random_state=SEED),True),
      "random_forest":make_pipeline(RandomForestClassifier(n_estimators=220,min_samples_leaf=8,max_features="sqrt",class_weight="balanced_subsample",random_state=SEED,n_jobs=-1)),
      "extra_trees":make_pipeline(ExtraTreesClassifier(n_estimators=220,min_samples_leaf=8,max_features="sqrt",class_weight="balanced",random_state=SEED,n_jobs=-1)),
      "gradient_boosting":make_pipeline(GradientBoostingClassifier(n_estimators=120,learning_rate=0.04,max_depth=2,min_samples_leaf=12,random_state=SEED))}
    try:
        from xgboost import XGBClassifier
        ratio=float((y==0).sum()/(y==1).sum())
        candidates["xgboost"]=make_pipeline(XGBClassifier(n_estimators=140,max_depth=3,learning_rate=0.04,
          subsample=0.85,colsample_bytree=0.85,scale_pos_weight=ratio,eval_metric="logloss",random_state=SEED,n_jobs=2,verbosity=0))
    except ImportError: pass

    cv_results={}; rank_scores={}
    with warnings.catch_warnings():
        warnings.simplefilter("ignore")
        for name,estimator in candidates.items():
            result=cross_validate(estimator,X,y,cv=cv,scoring={"roc_auc":"roc_auc","pr_auc":"average_precision","f1":"f1"},n_jobs=1)
            cv_results[name]={"roc_auc_mean":float(np.mean(result["test_roc_auc"])),"roc_auc_std":float(np.std(result["test_roc_auc"])),
              "pr_auc_mean":float(np.mean(result["test_pr_auc"])),"f1_mean_at_0_5":float(np.mean(result["test_f1"]))}
            rank_scores[name]=(cv_results[name]["roc_auc_mean"],cv_results[name]["pr_auc_mean"])
    selected=max(rank_scores,key=rank_scores.get)
    estimator=candidates[selected]
    with warnings.catch_warnings():
        warnings.simplefilter("ignore")
        oof=cross_val_predict(estimator,X,y,cv=cv,method="predict_proba",n_jobs=1)[:,1]
    threshold_candidates=[round(float(t),2) for t in np.arange(0.25,0.701,0.025)]
    threshold_results={str(t):evaluate(y.to_numpy(),oof,t) for t in threshold_candidates}
    threshold=max(threshold_candidates,key=lambda t:(threshold_results[str(t)]["f1"],threshold_results[str(t)]["precision"]))
    estimator.fit(X,y)
    test_prob=estimator.predict_proba(X_test)[:,1]
    holdout=evaluate(y_test.to_numpy(),test_prob,threshold)
    try:
        names=estimator.named_steps["preprocess"].get_feature_names_out()
        fitted=estimator.named_steps["model"]
        values=getattr(fitted,"feature_importances_",None)
        if values is None and hasattr(fitted,"coef_"): values=np.abs(fitted.coef_[0])
        importance=sorted([{"feature":str(k).replace("numeric__",""),"importance":float(v)} for k,v in zip(names,values)],key=lambda x:x["importance"],reverse=True)
    except (AttributeError,TypeError): importance=[]
    metrics={"model_version":"arya-synthetic-demo-2026.10-v1","dataset_type":"synthetic_demo","synthetic_data":True,
      "dataset":args.dataset.name,"test_dataset":args.test_dataset.name,"dataset_rows":int(len(train)),"test_dataset_rows":int(len(test)),
      "features":FEATURES,"feature_count":len(FEATURES),"target":TARGET,
      "target_definition":"Synthetic placement outcome used for prototype model validation; not a verified institutional placement outcome.",
      "training_seed":SEED,"generation_seeds":{"train":1729,"test":2718},"training_date":datetime.now(timezone.utc).isoformat(),
      "class_distribution":{"train":{str(k):int(v) for k,v in y.value_counts().sort_index().items()},"test":{str(k):int(v) for k,v in y_test.value_counts().sort_index().items()}},
      "selected_model":selected,"model_parameters":candidates[selected].named_steps["model"].get_params(),
      "cross_validation":{"method":"StratifiedKFold(n_splits=5, shuffle=True)","selection_metric":"mean ROC-AUC, PR-AUC tie-break","candidates":cv_results},
      "threshold":float(threshold),"threshold_selection":{"method":"maximum training OOF F1, precision tie-break","candidate_thresholds":threshold_candidates,"oof_metrics":threshold_results},
      "evaluation":holdout,"top_feature_importance":importance[:10],
      "validation_summary":{"valid":audit["valid"],"train_missing_cells":audit["train"]["missing_by_column"],"test_missing_cells":audit["test"]["missing_by_column"],
       "train_duplicate_rows":audit["train"]["duplicate_rows"],"test_duplicate_rows":audit["test"]["duplicate_rows"]},
      "limitations":["Synthetic data validates pipeline behavior only.","The label is a noisy synthetic propensity draw and has no real-world placement interpretation.","Real institutional validation is required before deployment."]}
    MODEL_DIR.mkdir(parents=True,exist_ok=True); joblib.dump(estimator,MODEL_PATH); METRICS_PATH.write_text(json.dumps(metrics,indent=2,allow_nan=False))
    print(json.dumps(metrics,indent=2))

if __name__=="__main__": main()

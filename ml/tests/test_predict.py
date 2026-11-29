import json
import sys
import unittest
from pathlib import Path
from unittest.mock import patch
import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import predict
from validate_dataset import FEATURES

PROFILE = {"cgpa":7.2,"attendance_percentage":80.0,"backlogs":0,"coding_problems_solved":120,
 "aptitude_score":60.0,"communication_score":6.0,"technical_skills_count":4,"projects_count":2,
 "internships_count":1,"certifications_count":2}
METADATA={"dataset_type":"synthetic_demo","dataset_rows":10000,"model_version":"test-demo-v1",
 "selected_model":"test-model","threshold":0.45,"evaluation":{"roc_auc":0.7,"pr_auc":0.6},
 "cross_validation":{"candidates":{}},"limitations":["synthetic"],"top_feature_importance":[]}

class FakeModel:
    def predict_proba(self, frame):
        self.frame=frame
        return np.array([[0.55,0.45]])

class PredictTests(unittest.TestCase):
    def setUp(self):
        self.model=FakeModel()
        self.exists=patch.object(Path,"exists",return_value=True); self.exists.start()
        self.metadata=patch("predict.json.loads",return_value=METADATA); self.metadata.start()
        self.load=patch.object(predict.joblib,"load",return_value=self.model); self.load.start()

    def tearDown(self): patch.stopall()

    def test_output_schema_and_threshold_boundary(self):
        result=predict.predict(PROFILE)
        self.assertEqual(result["prediction"],1)
        self.assertEqual(result["placement_probability"],0.45)
        self.assertEqual(result["threshold"],0.45)
        self.assertEqual(result["dataset_type"],"synthetic_demo")
        self.assertEqual(list(self.model.frame.columns),FEATURES)
        self.assertNotIn("confidence",result)

    def test_missing_required_feature_rejected(self):
        values=dict(PROFILE); values.pop("cgpa")
        with self.assertRaisesRegex(ValueError,"Missing required features"):
            predict.validate_features(values)

    def test_invalid_range_and_fractional_count_rejected(self):
        values=dict(PROFILE); values["cgpa"]=10.1
        with self.assertRaisesRegex(ValueError,"cgpa"):
            predict.validate_features(values)
        values=dict(PROFILE); values["projects_count"]=1.5
        with self.assertRaisesRegex(ValueError,"projects_count"):
            predict.validate_features(values)

if __name__=="__main__": unittest.main()

import type { StudentRecord } from '../../types';
import type { CareerRecommendation } from './careerMatching.types';
import { recommendCareers } from './careerMatching';
import { toCareerGuidanceProfile } from './careerProfileAdapter';

/** Shared student-facing entry point so every portal surface uses the same adapter and matcher. */
export function recommendCareersForStudent(student: StudentRecord) {
  return recommendCareers(toCareerGuidanceProfile(student));
}

export function getTopCareerRecommendationsForStudent(student: StudentRecord): CareerRecommendation[] {
  return recommendCareersForStudent(student).slice(0, 3);
}

export function selectCareerRecommendation(recommendations: readonly CareerRecommendation[], careerId: string): CareerRecommendation | null {
  return recommendations.find(recommendation => recommendation.careerId === careerId) || null;
}

export function formatCareerMatchScore(recommendation: CareerRecommendation): string {
  return recommendation.matchScore === null ? 'Not enough information yet' : `${recommendation.matchScore}% evidence match`;
}

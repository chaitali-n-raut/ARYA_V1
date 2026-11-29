import React from 'react';
import type { StudentRecord } from '../../types';
import { formatCareerMatchScore, getTopCareerRecommendationsForStudent, recommendCareersForStudent } from '../../services/careerGuidance/careerRecommendationsForStudent';
import { Compass } from 'lucide-react';

interface Props {
  student: StudentRecord;
  onNavigateTab: (tab: string) => void;
}

/** The same evidence-matched career experience is also used in Student Analytics. */
export const CareerRecommendationsPanel: React.FC<{ student: StudentRecord }> = ({ student }) => {
  const recommendations = recommendCareersForStudent(student);
  const profileIncomplete = student.isProfileCompleted !== true;

  return (
    <section aria-labelledby="career-recommendations-title" className="bg-white dark:bg-[#142024] p-6 rounded-2xl border border-[#E4ECEA] dark:border-[#1F333A] shadow-xs space-y-4">
      <div className="border-b border-[#E4ECEA] dark:border-[#1F333A] pb-3">
        <h2 id="career-recommendations-title" className="text-xl font-bold text-[#263238] dark:text-[#F1F5F9] flex items-center gap-2">
          <Compass className="w-5 h-5 text-[#EA580C]" /> Explore Recommended Careers
        </h2>
        <p className="text-xs text-[#687572] dark:text-[#94A3B8] mt-1">
          Recommendations use skills and structured evidence recorded in your ARYA profile. Match scores show profile-to-career skill alignment, not hiring probability or a guarantee of employment.
        </p>
      </div>

      {profileIncomplete && <p className="rounded-xl border border-amber-200 dark:border-[#4B3518] bg-amber-50 dark:bg-[#251A0E] p-3 text-xs text-amber-800 dark:text-amber-300">Your profile is incomplete. These recommendations use recorded information only; requirements without enough information remain unassessed.</p>}
      {recommendations.length === 0 ? (
        <p className="text-sm text-[#687572] dark:text-[#94A3B8]">Career recommendations are not available right now.</p>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {recommendations.map((career, index) => (
            <article key={career.careerId} className="p-4 rounded-xl border border-[#E4ECEA] dark:border-[#1F333A] bg-[#F7FBFB] dark:bg-[#0E171A] space-y-3">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-[10px] uppercase tracking-wide text-[#687572] dark:text-[#94A3B8]">#{index + 1} · {career.category}</p>
                  <h3 className="font-bold text-base text-[#263238] dark:text-[#F1F5F9]">{career.title}</h3>
                </div>
                <span className="shrink-0 text-xs font-semibold text-[#2EA396] dark:text-[#58BDB2]">
                  {formatCareerMatchScore(career)}
                </span>
              </div>
              <p className="text-xs text-[#687572] dark:text-[#94A3B8]">{career.explanation}</p>
              <p className="text-[11px] text-[#687572] dark:text-[#94A3B8]">Evidence domains assessed: {career.evidenceCompleteness.scorePercent}% ({career.evidenceCompleteness.knownDomains.length} of 5). This is profile data coverage, not career-skill coverage.</p>
              <CareerEvidenceList title="Matched skills and supporting evidence" values={career.matchedSkills.map(skill => `${skill.name}: ${skill.evidence.map(formatCareerEvidence).join('; ')}`)} empty="No catalogue skills are supported by recorded evidence yet." />
              <CareerEvidenceList title="Required skills not yet evidenced in your profile" values={career.missingRequiredSkills.map(gap => gap.label)} empty="No required skills are currently unevidenced in the recorded inventory." />
              <CareerEvidenceList title="Required skills not assessed" values={career.unassessedRequiredSkills.map(gap => gap.label)} empty="Available profile information was sufficient to assess the required skill areas." />
              <CareerEvidenceList title="Important skills" values={career.importantSkills.map(gap => `${gap.label} — ${gap.status === 'matched' ? 'matched' : gap.status === 'missing' ? 'not yet evidenced' : 'not assessed'}`)} empty="No additional important skills are listed for this career." />
              {career.evidenceCompleteness.unknownDomains.length > 0 && <p className="text-[11px] text-amber-700 dark:text-amber-300">Profile domains not recorded or assessed: {career.evidenceCompleteness.unknownDomains.join(', ')}.</p>}
            </article>
          ))}
        </div>
      )}
    </section>
  );
};

export const CareerRecommendationsPreview: React.FC<{ student: StudentRecord; onNavigateTab: (tab: string) => void }> = ({ student, onNavigateTab }) => {
  const recommendations = getTopCareerRecommendationsForStudent(student);
  return (
    <section aria-labelledby="recommended-careers-preview-title" className="bg-white dark:bg-[#142024] p-5 rounded-2xl border border-[#E4ECEA] dark:border-[#1F333A] shadow-xs space-y-4 transition-colors">
      <div className="flex items-center justify-between">
        <h2 id="recommended-careers-preview-title" className="text-xs font-bold text-[#263238] dark:text-[#F1F5F9] flex items-center gap-1.5"><Compass className="w-3.5 h-3.5 text-[#8B5CF6]" /><span>Recommended Careers</span></h2>
        <button type="button" onClick={() => onNavigateTab('careerpaths')} className="text-[11px] text-[#58BDB2] font-semibold hover:underline cursor-pointer">View All</button>
      </div>
      {student.isProfileCompleted !== true && <p className="text-[11px] text-amber-800 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900/50 rounded-lg p-2">Your profile is incomplete. Recommendations use recorded evidence only; some skill areas may be unassessed.</p>}
      <div className="space-y-2.5">
        {recommendations.length === 0 ? <p className="text-xs text-[#687572] dark:text-[#94A3B8]">No career recommendations are available right now.</p> : recommendations.map(career => (
          <div key={career.careerId} data-career-id={career.careerId} className="p-2.5 rounded-xl bg-[#F7FBFB] dark:bg-[#0D1518] border border-[#E4ECEA] dark:border-[#1F333A] text-xs space-y-1.5">
            <div className="flex items-center justify-between gap-2"><span className="font-semibold text-[#263238] dark:text-[#F1F5F9] truncate">{career.title}</span><span className="font-mono font-bold text-[#2EA396] dark:text-[#58BDB2] text-[11px] shrink-0">{formatCareerMatchScore(career)}</span></div>
            <p className="text-[11px] text-[#687572] dark:text-[#94A3B8]">{career.category} · {career.explanation}</p>
          </div>
        ))}
      </div>
      <p className="text-[10px] text-[#687572] dark:text-[#94A3B8]">Evidence-based profile-to-career alignment, not hiring probability.</p>
    </section>
  );
};

function formatCareerEvidence(evidence: { label: string; confidence?: number; needsReview?: boolean }): string {
  const confidence = evidence.confidence === undefined ? 'confidence not recorded' : `${Math.round(evidence.confidence * 100)}% confidence`;
  const review = evidence.needsReview === true ? 'provisional; review needed' : evidence.needsReview === false ? 'reviewed' : 'review status not recorded';
  return `${evidence.label} (${confidence}; ${review})`;
}

function CareerEvidenceList({ title, values, empty }: { title: string; values: readonly string[]; empty: string }) {
  return <div className="text-xs"><h4 className="font-semibold text-[#263238] dark:text-[#F1F5F9]">{title}</h4>{values.length ? <ul className="mt-1 list-disc pl-5 text-[#687572] dark:text-[#94A3B8]">{values.map((value, index) => <li key={`${index}-${value}`}>{value}</li>)}</ul> : <p className="mt-1 text-[#687572] dark:text-[#94A3B8]">{empty}</p>}</div>;
}

export const StudentCareerPaths: React.FC<Props> = ({ student }) => <div className="space-y-6 max-w-5xl transition-colors"><CareerRecommendationsPanel student={student} /></div>;

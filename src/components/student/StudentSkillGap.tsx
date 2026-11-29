import React, { useState } from 'react';
import type { StudentRecord } from '../../types';
import { CAREER_CATALOGUE } from '../../services/careerGuidance/careerCatalogue';
import { formatCareerMatchScore, recommendCareersForStudent, selectCareerRecommendation } from '../../services/careerGuidance/careerRecommendationsForStudent';
import { AlertTriangle, CheckCircle2, Compass, Layers } from 'lucide-react';

interface Props {
  student: StudentRecord;
  onNavigateTab: (tab: string) => void;
}

export const StudentSkillGap: React.FC<Props> = ({ student }) => {
  const recommendations = recommendCareersForStudent(student);
  const [selectedCareerId, setSelectedCareerId] = useState('');
  const selectedCareer = selectCareerRecommendation(recommendations, selectedCareerId || recommendations[0]?.careerId || '');
  const isProfileIncomplete = student.isProfileCompleted !== true;

  if (!selectedCareer) {
    return <div className="max-w-5xl rounded-2xl border border-[#E4ECEA] dark:border-[#1F333A] bg-white dark:bg-[#142024] p-6 text-sm text-[#687572] dark:text-[#94A3B8]">Career skill-gap information is not available right now.</div>;
  }

  const skillNames = new Map(CAREER_CATALOGUE.skills.map(skill => [skill.id, skill.name]));
  return (
    <div className="space-y-6 max-w-5xl transition-colors">
      <div className="bg-white dark:bg-[#142024] p-6 rounded-2xl border border-[#E4ECEA] dark:border-[#1F333A] shadow-xs flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-[#263238] dark:text-[#F1F5F9] flex items-center gap-2"><Compass className="w-5 h-5 text-[#8B5CF6]" />Career Skill-Gap Diagnostic</h2>
          <p className="text-xs text-[#687572] dark:text-[#94A3B8] mt-1">Explore catalogue requirements against skills and structured evidence recorded in your ARYA profile. An unevidenced skill does not establish what you know.</p>
        </div>
        <div className="flex items-center gap-2 text-xs">
          <label htmlFor="career-gap-role" className="text-[#687572] dark:text-[#94A3B8] font-medium shrink-0">Career:</label>
          <select id="career-gap-role" value={selectedCareer.careerId} onChange={event => setSelectedCareerId(event.target.value)} className="max-w-xs px-3 py-2 bg-[#F7FBFB] dark:bg-[#0E171A] border border-[#E4ECEA] dark:border-[#1F333A] rounded-xl text-xs font-semibold text-[#263238] dark:text-[#F1F5F9] focus:outline-none focus:border-[#58BDB2]">
            {recommendations.map(career => <option key={career.careerId} value={career.careerId} className="bg-white dark:bg-[#142024] text-[#263238] dark:text-[#F1F5F9]">{career.title} — {formatCareerMatchScore(career)}</option>)}
          </select>
        </div>
      </div>

      {isProfileIncomplete && <p className="rounded-xl border border-amber-200 dark:border-[#4B3518] bg-amber-50 dark:bg-[#251A0E] p-3 text-xs text-amber-800 dark:text-amber-300">Your profile is incomplete. Only recorded evidence is used; skill areas without enough information are shown as unassessed.</p>}

      <div className="bg-gradient-to-r from-[#EAF7F8] via-white to-[#DDF5F0]/40 dark:from-[#11312D] dark:via-[#142024] dark:to-[#0F1E22] p-6 rounded-2xl border border-[#58BDB2]/30 dark:border-[#27665E] flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="text-xs font-bold text-[#2EA396] dark:text-[#58BDB2] uppercase tracking-wider">Selected Career</div>
          <h3 className="text-2xl font-extrabold text-[#263238] dark:text-[#F1F5F9]">{selectedCareer.title}</h3>
          <p className="text-xs text-[#687572] dark:text-[#94A3B8]">{selectedCareer.category}</p>
          <p className="text-xs text-[#687572] dark:text-[#94A3B8] max-w-2xl">{selectedCareer.explanation}</p>
        </div>
        <div className="shrink-0 rounded-xl border border-[#58BDB2]/30 dark:border-[#27665E] bg-white dark:bg-[#16272C] p-3.5 text-right">
          <div className="text-xl font-extrabold text-[#2EA396] dark:text-[#58BDB2]">{formatCareerMatchScore(selectedCareer)}</div>
          <div className="text-[10px] text-[#687572] dark:text-[#94A3B8]">Profile-to-career evidence alignment</div>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <EvidenceList title={`Skills evidenced in your profile (${selectedCareer.matchedSkills.length})`} icon="matched" values={selectedCareer.matchedSkills.map(skill => ({
          title: `${skill.name} · ${skill.importance}`,
          details: skill.evidence.map(formatSkillEvidence).join('; '),
        }))} empty="No selected-career skills are supported by recorded evidence yet." />
        <EvidenceList title={`Required skills not yet evidenced (${selectedCareer.missingRequiredSkills.length})`} icon="gap" values={selectedCareer.missingRequiredSkills.map(gap => ({ title: gap.label, details: 'Not found in the recorded skill inventory; this is not a statement about knowledge.' }))} empty="No required skill areas are currently classified as not yet evidenced." />
      </div>

      <EvidenceList title={`Required skills not assessed (${selectedCareer.unassessedRequiredSkills.length})`} icon="gap" values={selectedCareer.unassessedRequiredSkills.map(gap => ({ title: gap.label, details: 'More profile information is needed to assess this area.' }))} empty="Available profile information was sufficient to assess the required skill areas." />

      <EvidenceList title="Important skills and evidence status" icon="other" values={selectedCareer.importantSkills.map(gap => {
        const evidence = gap.skillIds.flatMap(id => selectedCareer.matchedSkills.find(skill => skill.skillId === id)?.evidence || []);
        const status = gap.status === 'matched' ? 'Matched' : gap.status === 'missing' ? 'Not yet evidenced in profile' : 'Not assessed';
        return { title: `${gap.label} — ${status}`, details: evidence.length ? evidence.map(formatSkillEvidence).join('; ') : gap.status === 'unassessed' ? 'Not enough profile information to assess this important skill.' : 'No supporting evidence recorded for this important skill.' };
      })} empty="This career has no additional important skills listed." />

      <div className="bg-white dark:bg-[#142024] p-6 rounded-2xl border border-[#E4ECEA] dark:border-[#1F333A] shadow-xs space-y-4">
        <h3 className="text-sm font-bold text-[#263238] dark:text-[#F1F5F9] flex items-center gap-2"><Layers className="w-4 h-4 text-[#58BDB2]" />Related structured evidence</h3>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <SupportingRecords title="Projects" records={selectedCareer.supportingProjects} skillNames={skillNames} />
          <SupportingRecords title="Internships" records={selectedCareer.supportingInternships} skillNames={skillNames} />
          <SupportingRecords title="Certifications" records={selectedCareer.supportingCertifications} skillNames={skillNames} />
        </div>
        <p className="text-[11px] text-[#687572] dark:text-[#94A3B8]">Evidence sources do not establish professional proficiency. Match scores are not hiring probabilities or guarantees of employment.</p>
      </div>

      <div className="bg-[#F7FBFB] dark:bg-[#0E171A] p-4 rounded-xl border border-[#E4ECEA] dark:border-[#1F333A] text-xs text-[#687572] dark:text-[#94A3B8]">
        Learning interventions and roadmap progress are not tracked here. Use the skill status above to choose what to explore next.
      </div>
    </div>
  );
};

function formatSkillEvidence(evidence: { label: string; confidence?: number; needsReview?: boolean }): string {
  const confidence = evidence.confidence === undefined ? 'confidence not recorded' : `${Math.round(evidence.confidence * 100)}% confidence`;
  const review = evidence.needsReview === true ? 'provisional; review needed' : evidence.needsReview === false ? 'reviewed' : 'review status not recorded';
  return `${evidence.label} (${confidence}; ${review})`;
}

function EvidenceList({ title, icon, values, empty }: { title: string; icon: 'matched' | 'gap' | 'other'; values: readonly { title: string; details: string }[]; empty: string }) {
  const Icon = icon === 'matched' ? CheckCircle2 : icon === 'gap' ? AlertTriangle : Layers;
  const iconClass = icon === 'matched' ? 'text-[#2EA396] dark:text-[#58BDB2]' : icon === 'gap' ? 'text-amber-600 dark:text-amber-400' : 'text-[#8B5CF6]';
  return <section className="bg-white dark:bg-[#142024] p-6 rounded-2xl border border-[#E4ECEA] dark:border-[#1F333A] shadow-xs space-y-4">
    <h3 className="text-sm font-bold text-[#263238] dark:text-[#F1F5F9] flex items-center gap-2"><Icon className={`w-4 h-4 ${iconClass}`} />{title}</h3>
    {values.length ? <ul className="space-y-2">{values.map((value, index) => <li key={`${index}-${value.title}`} className="rounded-xl bg-[#F7FBFB] dark:bg-[#0E171A] p-3 text-xs"><p className="font-semibold text-[#263238] dark:text-[#F1F5F9]">{value.title}</p><p className="mt-1 text-[#687572] dark:text-[#94A3B8]">{value.details}</p></li>)}</ul> : <p className="text-xs text-[#687572] dark:text-[#94A3B8]">{empty}</p>}
  </section>;
}

function SupportingRecords({ title, records, skillNames }: { title: string; records: readonly { id: string; title: string; matchedSkillIds: readonly string[]; confidence?: number; needsReview?: boolean }[]; skillNames: ReadonlyMap<string, string> }) {
  return <div className="space-y-2"><h4 className="text-xs font-bold text-[#263238] dark:text-[#F1F5F9]">{title}</h4>{records.length ? records.map(record => {
    const review = record.needsReview === true ? 'provisional; review needed' : record.needsReview === false ? 'reviewed' : 'review status not recorded';
    const confidence = record.confidence === undefined ? 'confidence not recorded' : `${Math.round(record.confidence * 100)}% confidence`;
    const skills = record.matchedSkillIds.map(id => skillNames.get(id) || id).join(', ');
    return <div key={record.id} className="rounded-lg bg-[#F7FBFB] dark:bg-[#0E171A] p-2.5 text-[11px]"><p className="font-semibold text-[#263238] dark:text-[#F1F5F9]">{record.title}</p><p className="text-[#687572] dark:text-[#94A3B8]">Supports: {skills}</p><p className="text-[#687572] dark:text-[#94A3B8]">{confidence}; {review}</p></div>;
  }) : <p className="text-[11px] text-[#687572] dark:text-[#94A3B8]">No related {title.toLowerCase()} evidence recorded.</p>}</div>;
}

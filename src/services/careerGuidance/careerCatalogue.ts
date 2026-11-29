import { CAREER_SKILLS } from './careerSkills';
import { CareerCatalogue, CareerDefinition, CareerSkillMapping } from './careerMatching.types';

export const CAREER_CATALOGUE_VERSION = '1.0.0';
const required = (skillId: string, weight: number): CareerSkillMapping => ({ skillIds: [skillId], importance: 'required', weight });
const important = (skillId: string, weight: number): CareerSkillMapping => ({ skillIds: [skillId], importance: 'important', weight });
const anyRequired = (skillIds: readonly string[], label: string, weight: number): CareerSkillMapping => ({ skillIds, label, importance: 'required', weight });
const common = (id: string, title: string, category: string, overview: string, skillMappings: readonly CareerSkillMapping[]): CareerDefinition => ({
  id, title, category, overview, catalogueVersion: CAREER_CATALOGUE_VERSION, skillMappings, academicMappings: [],
});

export const CAREER_CATALOGUE: CareerCatalogue = {
  version: CAREER_CATALOGUE_VERSION,
  skills: CAREER_SKILLS,
  careers: [
    common('data-analyst', 'Data Analyst', 'Data & Analytics', 'Prepares, queries, analyzes, and communicates structured data to support decisions.', [
      required('sql', 5), required('data-cleaning', 4), required('data-visualization', 4), required('statistics', 3), required('excel', 3),
      important('power-bi', 3), important('tableau', 2), important('python', 2), important('pandas', 2), important('data-modeling', 2),
    ]),
    common('data-scientist', 'Data Scientist', 'Data & Analytics', 'Uses statistical analysis and programming to investigate data and evaluate predictive methods.', [
      required('python', 5), required('statistics', 4), required('pandas', 4), required('sql', 3), required('numpy', 3),
      important('machine-learning', 4), important('scikit-learn', 3), important('data-cleaning', 2), important('data-visualization', 2),
    ]),
    common('ai-ml-engineer', 'AI/ML Engineer', 'Applied AI & Machine Learning', 'Builds, evaluates, integrates, and maintains software systems that use machine-learning models.', [
      required('python', 5), required('machine-learning', 5), required('model-evaluation', 4), required('software-design', 3),
      important('pytorch', 3), important('tensorflow', 3), important('model-deployment', 3), important('rest-apis', 2), important('docker', 2),
    ]),
    common('software-developer', 'Software Developer', 'Software Engineering', 'Designs, implements, tests, and maintains software using a programming language and sound engineering practices.', [
      required('software-design', 5), required('algorithms', 3), required('git', 3), required('testing', 3),
      anyRequired(['java', 'javascript', 'python'], 'One programming language (Java, JavaScript, or Python)', 4),
      important('rest-apis', 3), important('databases', 2),
    ]),
    common('full-stack-developer', 'Full Stack Developer', 'Web Software Engineering', 'Builds and integrates client-side and server-side parts of web applications.', [
      required('javascript', 4), required('react', 4), required('nodejs', 4), required('rest-apis', 3), required('html', 2), required('css', 2),
      important('databases', 3), important('git', 2), important('testing', 2), important('typescript', 2),
    ]),
    common('java-developer', 'Java Developer', 'Software Engineering', 'Develops and tests software services using Java and its application frameworks.', [
      required('java', 5), required('spring-boot', 4), required('rest-apis', 3), required('sql', 3), required('testing', 2),
      important('mysql', 2), important('postgresql', 2), important('git', 2), important('software-design', 3),
    ]),
    common('python-developer', 'Python Developer', 'Software Engineering', 'Builds and maintains software using Python, with attention to design, tests, and interfaces.', [
      required('python', 5), required('software-design', 4), required('testing', 3), required('rest-apis', 3), required('git', 2),
      important('sql', 2), important('databases', 2), important('model-deployment', 1),
    ]),
    common('business-analyst', 'Business Analyst', 'Business & Data Analysis', 'Clarifies stakeholder needs and translates them into documented, analyzable business requirements.', [
      required('requirements-analysis', 5), required('process-modeling', 4), required('communication', 3), required('sql', 2),
      important('excel', 3), important('data-visualization', 2), important('data-modeling', 2),
    ]),
    common('cloud-engineer', 'Cloud Engineer', 'Cloud & Infrastructure', 'Designs and operates cloud infrastructure, networking, automation, and deployment environments.', [
      required('cloud-computing', 5), required('linux', 4), required('networking', 3), anyRequired(['aws', 'azure', 'gcp'], 'One cloud provider (AWS, Azure, or Google Cloud)', 4),
      important('terraform', 3), important('docker', 3), important('monitoring', 2), important('security-fundamentals', 2),
    ]),
    common('devops-engineer', 'DevOps Engineer', 'Cloud & Infrastructure', 'Automates software delivery and supports reliable operation of development and production systems.', [
      required('linux', 4), required('cicd', 5), required('docker', 4), required('cloud-computing', 3), required('bash', 3),
      important('kubernetes', 3), important('terraform', 3), important('monitoring', 3), anyRequired(['aws', 'azure', 'gcp'], 'One cloud provider (AWS, Azure, or Google Cloud)', 2),
    ]),
    common('cybersecurity-analyst', 'Cybersecurity Analyst', 'Cybersecurity', 'Monitors systems and investigates security risks, vulnerabilities, and incidents.', [
      required('security-fundamentals', 5), required('networking', 4), required('network-security', 4), required('vulnerability-assessment', 3),
      required('incident-response', 3), important('siem', 4), important('linux', 2), important('python', 2), important('secure-coding', 2),
    ]),
  ],
};

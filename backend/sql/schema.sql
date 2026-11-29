CREATE TABLE IF NOT EXISTS institutions (
  id VARCHAR(100) PRIMARY KEY,
  name VARCHAR(255) NOT NULL,
  college_code VARCHAR(32) NOT NULL,
  slug VARCHAR(80) NOT NULL,
  status VARCHAR(24) NOT NULL,
  payload JSON NOT NULL,
  UNIQUE KEY uq_institution_code (college_code),
  UNIQUE KEY uq_institution_slug (slug)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS users (
  id VARCHAR(100) PRIMARY KEY,
  tenant_id VARCHAR(100) NOT NULL,
  email VARCHAR(320) NOT NULL,
  role VARCHAR(24) NOT NULL,
  student_id VARCHAR(100) NULL,
  payload JSON NOT NULL,
  UNIQUE KEY uq_user_email (email),
  KEY ix_users_tenant_role (tenant_id, role),
  CONSTRAINT fk_users_institution FOREIGN KEY (tenant_id) REFERENCES institutions(id)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS students (
  tenant_id VARCHAR(100) NOT NULL,
  student_id VARCHAR(100) NOT NULL,
  email VARCHAR(320) NOT NULL,
  branch VARCHAR(180) NOT NULL DEFAULT '',
  graduation_year SMALLINT NULL,
  cgpa DECIMAL(4,2) NOT NULL DEFAULT 0,
  payload JSON NOT NULL,
  PRIMARY KEY (tenant_id, student_id),
  KEY ix_students_tenant_branch_year (tenant_id, branch, graduation_year),
  KEY ix_students_tenant_email (tenant_id, email),
  CONSTRAINT fk_students_institution FOREIGN KEY (tenant_id) REFERENCES institutions(id)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS student_skills (
  tenant_id VARCHAR(100) NOT NULL, student_id VARCHAR(100) NOT NULL,
  position SMALLINT NOT NULL, skill VARCHAR(255) NOT NULL,
  PRIMARY KEY (tenant_id, student_id, position),
  CONSTRAINT fk_student_skills_student FOREIGN KEY (tenant_id, student_id) REFERENCES students(tenant_id, student_id) ON DELETE CASCADE
) ENGINE=InnoDB;
CREATE TABLE IF NOT EXISTS student_projects (
  tenant_id VARCHAR(100) NOT NULL, student_id VARCHAR(100) NOT NULL,
  position SMALLINT NOT NULL, project TEXT NOT NULL,
  PRIMARY KEY (tenant_id, student_id, position),
  CONSTRAINT fk_student_projects_student FOREIGN KEY (tenant_id, student_id) REFERENCES students(tenant_id, student_id) ON DELETE CASCADE
) ENGINE=InnoDB;
CREATE TABLE IF NOT EXISTS student_internships (
  tenant_id VARCHAR(100) NOT NULL, student_id VARCHAR(100) NOT NULL,
  position SMALLINT NOT NULL, internship TEXT NOT NULL,
  PRIMARY KEY (tenant_id, student_id, position),
  CONSTRAINT fk_student_internships_student FOREIGN KEY (tenant_id, student_id) REFERENCES students(tenant_id, student_id) ON DELETE CASCADE
) ENGINE=InnoDB;
CREATE TABLE IF NOT EXISTS student_certifications (
  tenant_id VARCHAR(100) NOT NULL, student_id VARCHAR(100) NOT NULL,
  position SMALLINT NOT NULL, certification VARCHAR(255) NOT NULL,
  PRIMARY KEY (tenant_id, student_id, position),
  CONSTRAINT fk_student_certifications_student FOREIGN KEY (tenant_id, student_id) REFERENCES students(tenant_id, student_id) ON DELETE CASCADE
) ENGINE=InnoDB;
CREATE TABLE IF NOT EXISTS semester_grades (
  tenant_id VARCHAR(100) NOT NULL, student_id VARCHAR(100) NOT NULL,
  semester TINYINT NOT NULL, sgpa DECIMAL(4,2) NOT NULL,
  PRIMARY KEY (tenant_id, student_id, semester),
  CONSTRAINT fk_semester_grades_student FOREIGN KEY (tenant_id, student_id) REFERENCES students(tenant_id, student_id) ON DELETE CASCADE
) ENGINE=InnoDB;
CREATE TABLE IF NOT EXISTS resumes (
  tenant_id VARCHAR(100) NOT NULL, student_id VARCHAR(100) NOT NULL,
  resume_id VARCHAR(140) NOT NULL, storage_key VARCHAR(180) NOT NULL,
  payload JSON NOT NULL,
  PRIMARY KEY (tenant_id, student_id, resume_id),
  CONSTRAINT fk_resumes_student FOREIGN KEY (tenant_id, student_id) REFERENCES students(tenant_id, student_id) ON DELETE CASCADE
) ENGINE=InnoDB;
CREATE TABLE IF NOT EXISTS mentorship_records (
  tenant_id VARCHAR(100) NOT NULL, student_id VARCHAR(100) NOT NULL,
  position SMALLINT NOT NULL, note TEXT NOT NULL,
  PRIMARY KEY (tenant_id, student_id, position),
  CONSTRAINT fk_mentorship_student FOREIGN KEY (tenant_id, student_id) REFERENCES students(tenant_id, student_id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS drives (
  id VARCHAR(120) PRIMARY KEY, tenant_id VARCHAR(100) NOT NULL,
  company_name VARCHAR(255) NOT NULL, status VARCHAR(24) NOT NULL,
  published BOOLEAN NOT NULL DEFAULT FALSE, payload JSON NOT NULL,
  KEY ix_drives_tenant_status (tenant_id, status, published),
  CONSTRAINT fk_drives_institution FOREIGN KEY (tenant_id) REFERENCES institutions(id)
) ENGINE=InnoDB;
CREATE TABLE IF NOT EXISTS applications (
  id VARCHAR(120) PRIMARY KEY, tenant_id VARCHAR(100) NOT NULL,
  drive_id VARCHAR(120) NOT NULL, student_id VARCHAR(100) NOT NULL,
  status VARCHAR(32) NOT NULL, applied_at DATETIME NULL, payload JSON NOT NULL,
  UNIQUE KEY uq_application_student_drive (tenant_id, student_id, drive_id),
  KEY ix_applications_drive_status (tenant_id, drive_id, status),
  CONSTRAINT fk_applications_drive FOREIGN KEY (drive_id) REFERENCES drives(id),
  CONSTRAINT fk_applications_student FOREIGN KEY (tenant_id, student_id) REFERENCES students(tenant_id, student_id)
) ENGINE=InnoDB;
CREATE TABLE IF NOT EXISTS notifications (
  id VARCHAR(120) PRIMARY KEY, tenant_id VARCHAR(100) NOT NULL,
  student_id VARCHAR(100) NULL, type VARCHAR(32) NULL,
  created_at DATETIME NULL, payload JSON NOT NULL,
  KEY ix_notifications_student (tenant_id, student_id, created_at),
  CONSTRAINT fk_notifications_institution FOREIGN KEY (tenant_id) REFERENCES institutions(id)
) ENGINE=InnoDB;
CREATE TABLE IF NOT EXISTS notification_reads (
  notification_id VARCHAR(120) NOT NULL, user_id VARCHAR(100) NOT NULL,
  read_at DATETIME NOT NULL, payload JSON NOT NULL,
  PRIMARY KEY (notification_id, user_id),
  CONSTRAINT fk_notification_reads_notification FOREIGN KEY (notification_id) REFERENCES notifications(id) ON DELETE CASCADE,
  CONSTRAINT fk_notification_reads_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB;
CREATE TABLE IF NOT EXISTS ai_runs (
  id VARCHAR(120) PRIMARY KEY, tenant_id VARCHAR(100) NOT NULL,
  student_id VARCHAR(100) NOT NULL, created_at DATETIME NULL, payload JSON NOT NULL,
  KEY ix_ai_runs_student_created (tenant_id, student_id, created_at),
  CONSTRAINT fk_ai_runs_student FOREIGN KEY (tenant_id, student_id) REFERENCES students(tenant_id, student_id)
) ENGINE=InnoDB;
CREATE TABLE IF NOT EXISTS import_batches (
  id VARCHAR(120) NOT NULL, tenant_id VARCHAR(100) NOT NULL,
  uploaded_at DATETIME NULL, payload JSON NOT NULL,
  PRIMARY KEY (tenant_id, id),
  KEY ix_import_batches_tenant_uploaded (tenant_id, uploaded_at),
  CONSTRAINT fk_import_batches_institution FOREIGN KEY (tenant_id) REFERENCES institutions(id)
) ENGINE=InnoDB;
CREATE TABLE IF NOT EXISTS sessions (
  token CHAR(64) PRIMARY KEY, user_id VARCHAR(100) NOT NULL,
  expires_at BIGINT NOT NULL, payload JSON NOT NULL,
  KEY ix_sessions_expiry (expires_at),
  CONSTRAINT fk_sessions_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB;
CREATE TABLE IF NOT EXISTS shortlists (
  id VARCHAR(180) PRIMARY KEY, tenant_id VARCHAR(100) NOT NULL,
  recruiter_id VARCHAR(100) NOT NULL, drive_id VARCHAR(120) NOT NULL,
  student_id VARCHAR(100) NOT NULL, payload JSON NOT NULL,
  UNIQUE KEY uq_shortlist_entry (recruiter_id, drive_id, student_id),
  CONSTRAINT fk_shortlists_institution FOREIGN KEY (tenant_id) REFERENCES institutions(id),
  CONSTRAINT fk_shortlists_user FOREIGN KEY (recruiter_id) REFERENCES users(id),
  CONSTRAINT fk_shortlists_drive FOREIGN KEY (drive_id) REFERENCES drives(id),
  CONSTRAINT fk_shortlists_student FOREIGN KEY (tenant_id, student_id) REFERENCES students(tenant_id, student_id)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS opportunities (
  id VARCHAR(120) PRIMARY KEY,
  tenant_id VARCHAR(100) NOT NULL,
  recruiter_id VARCHAR(100) NOT NULL,
  status VARCHAR(32) NOT NULL,
  created_at DATETIME NOT NULL,
  updated_at DATETIME NOT NULL,
  payload JSON NOT NULL,
  KEY ix_opportunities_tenant_status (tenant_id, status, updated_at),
  KEY ix_opportunities_recruiter (tenant_id, recruiter_id, updated_at),
  CONSTRAINT fk_opportunities_institution FOREIGN KEY (tenant_id) REFERENCES institutions(id),
  CONSTRAINT fk_opportunities_recruiter FOREIGN KEY (recruiter_id) REFERENCES users(id)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS opportunity_rounds (
  id VARCHAR(160) PRIMARY KEY,
  opportunity_id VARCHAR(120) NOT NULL,
  tenant_id VARCHAR(100) NOT NULL,
  position SMALLINT NOT NULL,
  payload JSON NOT NULL,
  UNIQUE KEY uq_opportunity_round_position (opportunity_id, position),
  CONSTRAINT fk_opportunity_rounds_opportunity FOREIGN KEY (opportunity_id) REFERENCES opportunities(id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS opportunity_documents (
  id VARCHAR(120) PRIMARY KEY,
  opportunity_id VARCHAR(120) NOT NULL,
  tenant_id VARCHAR(100) NOT NULL,
  recruiter_id VARCHAR(100) NOT NULL,
  file_name VARCHAR(255) NOT NULL,
  mime_type VARCHAR(100) NOT NULL,
  file_size BIGINT UNSIGNED NOT NULL,
  classification VARCHAR(48) NOT NULL,
  storage_key VARCHAR(180) NOT NULL,
  created_at DATETIME NOT NULL,
  payload JSON NOT NULL,
  KEY ix_opportunity_documents_parent (tenant_id, opportunity_id, created_at),
  CONSTRAINT fk_opportunity_documents_opportunity FOREIGN KEY (opportunity_id) REFERENCES opportunities(id) ON DELETE CASCADE,
  CONSTRAINT fk_opportunity_documents_recruiter FOREIGN KEY (recruiter_id) REFERENCES users(id)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS opportunity_reviews (
  id VARCHAR(120) PRIMARY KEY,
  opportunity_id VARCHAR(120) NOT NULL,
  tenant_id VARCHAR(100) NOT NULL,
  officer_id VARCHAR(100) NOT NULL,
  previous_status VARCHAR(32) NOT NULL,
  new_status VARCHAR(32) NOT NULL,
  created_at DATETIME NOT NULL,
  payload JSON NOT NULL,
  KEY ix_opportunity_reviews_parent (tenant_id, opportunity_id, created_at),
  CONSTRAINT fk_opportunity_reviews_opportunity FOREIGN KEY (opportunity_id) REFERENCES opportunities(id) ON DELETE CASCADE,
  CONSTRAINT fk_opportunity_reviews_officer FOREIGN KEY (officer_id) REFERENCES users(id)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS opportunity_internal_notes (
  id VARCHAR(120) PRIMARY KEY,
  opportunity_id VARCHAR(120) NOT NULL,
  tenant_id VARCHAR(100) NOT NULL,
  officer_id VARCHAR(100) NOT NULL,
  created_at DATETIME NOT NULL,
  payload JSON NOT NULL,
  KEY ix_opportunity_notes_parent (tenant_id, opportunity_id, created_at),
  CONSTRAINT fk_opportunity_notes_opportunity FOREIGN KEY (opportunity_id) REFERENCES opportunities(id) ON DELETE CASCADE,
  CONSTRAINT fk_opportunity_notes_officer FOREIGN KEY (officer_id) REFERENCES users(id)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS opportunity_publications (
  id VARCHAR(140) PRIMARY KEY,
  opportunity_id VARCHAR(120) NOT NULL,
  tenant_id VARCHAR(100) NOT NULL,
  audience VARCHAR(16) NOT NULL,
  published_at DATETIME NOT NULL,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  payload JSON NOT NULL,
  UNIQUE KEY uq_opportunity_publication_audience (opportunity_id, audience),
  KEY ix_opportunity_publications_audience (tenant_id, audience, active, published_at),
  CONSTRAINT fk_opportunity_publications_opportunity FOREIGN KEY (opportunity_id) REFERENCES opportunities(id) ON DELETE CASCADE
) ENGINE=InnoDB;

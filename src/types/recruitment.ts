// src/types/recruitment.ts
// Domain Types for Recruitment, Public Job Listings, Applications, and Candidate Conversion

import { Gender, MaritalStatus, EmploymentStatus } from './employee';

export type JobPostingStatus = 'draft' | 'published' | 'closed' | 'archived';
export type EmploymentType = 'full_time' | 'part_time' | 'contract' | 'internship' | 'honorary';
export type RecruitmentBranch = 'ikhwan' | 'akhwat' | 'all';

export interface JobPosting {
  id: string;
  institution_id: string;
  division_id?: string | null;
  unit_id?: string | null;
  position_id?: string | null;
  title: string;
  branch: RecruitmentBranch;
  employment_type: EmploymentType;
  headcount: number;
  description: string;
  requirements?: string | null;
  responsibilities?: string | null;
  compensation_range?: string | null;
  deadline: string; // YYYY-MM-DD
  status: JobPostingStatus;
  created_by?: string | null;
  created_at: string;
  updated_at: string;

  // Joined fields for display
  division_name?: string;
  unit_name?: string;
  position_name?: string;
  applicant_count?: number;
}

export interface JobPostingInputPayload {
  institution_id?: string;
  division_id?: string | null;
  unit_id?: string | null;
  position_id?: string | null;
  division_name?: string;
  unit_name?: string;
  position_name?: string;
  title: string;
  branch: RecruitmentBranch;
  employment_type: EmploymentType;
  headcount: number;
  description: string;
  requirements?: string | null;
  responsibilities?: string | null;
  compensation_range?: string | null;
  deadline: string; // YYYY-MM-DD
  status: JobPostingStatus;
}

export type PipelineStage =
  | 'administrasi'
  | 'shortlist'
  | 'wawancara'
  | 'tes_praktik'
  | 'keputusan';

export type ApplicationStatus =
  | 'applied'
  | 'screening'
  | 'shortlist'
  | 'interview'
  | 'practical_test'
  | 'offered'
  | 'hired'
  | 'rejected'
  | 'withdrawn'
  | 'converted';

export interface JobApplication {
  id: string;
  job_id: string;
  institution_id: string;
  application_no: string; // e.g. APP-202610-0001
  applicant_name: string;
  email: string;
  phone: string;
  gender: Gender;
  branch_preference: 'ikhwan' | 'akhwat';
  unit_preference_id?: string | null;
  education?: string | null;
  cover_letter?: string | null;
  cv_path: string;
  cv_file_name?: string | null;
  cv_file_size?: number | null;
  cv_mime_type?: string | null;
  status: ApplicationStatus;
  pipeline_stage: PipelineStage;
  stage_notes?: string | null;
  interview_score?: number | null;
  practical_score?: number | null;
  decision_reason?: string | null;
  converted_employee_id?: string | null;
  converted_at?: string | null;
  converted_by?: string | null;
  created_at: string;
  updated_at: string;

  // Joined fields
  job?: JobPosting;
  unit_name?: string;
}

export interface ApplicationSubmissionPayload {
  job_id: string;
  institution_id?: string;
  applicant_name: string;
  email: string;
  phone: string;
  gender: Gender;
  branch_preference: 'ikhwan' | 'akhwat';
  unit_preference_id?: string | null;
  education?: string;
  cover_letter?: string;
  cv_file: {
    name: string;
    size: number;
    type: string;
    base64OrPath?: string;
  };
}

export interface CandidateConversionPayload {
  application_id: string;
  employee_code: string; // NIP to assign
  nik: string;
  full_name: string;
  gender: Gender;
  birth_place: string;
  birth_date: string;
  marital_status: MaritalStatus;
  religion: string;
  phone: string;
  email: string;
  address: string;
  employment_status: EmploymentStatus;
  joined_date: string;
  institution_id: string;
  unit_id: string;
  position_id: string;
}

export interface ConversionPreview {
  applicant: {
    id: string;
    application_no: string;
    name: string;
    email: string;
    phone: string;
    gender: Gender;
    branch: 'ikhwan' | 'akhwat';
    job_title: string;
    education?: string | null;
  };
  suggestedProfile: {
    employee_code: string;
    full_name: string;
    email: string;
    phone: string;
    gender: Gender;
    institution_id: string;
    unit_id: string;
    unit_name: string;
    position_id: string;
    position_name: string;
    employment_status: EmploymentStatus;
    joined_date: string;
  };
}

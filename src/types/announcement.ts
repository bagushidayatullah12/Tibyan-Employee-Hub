// src/types/announcement.ts
// Domain Types for Announcements, Targeting, Mandatory Read, and Read Receipts

export type AnnouncementTargetScope =
  | 'yayasan'
  | 'institution'
  | 'division'
  | 'unit'
  | 'position'
  | 'employee';

export type AnnouncementPriority = 'low' | 'normal' | 'urgent';
export type AnnouncementStatus = 'draft' | 'published' | 'archived';

export interface Announcement {
  id: string;
  institution_id?: string | null; // null for Yayasan-wide
  title: string;
  body: string;
  target_scope: AnnouncementTargetScope;
  target_id?: string | null; // division_id, unit_id, position_id, or employee_id
  image_url?: string | null;
  attachment_url?: string | null;
  attachment_name?: string | null;
  priority: AnnouncementPriority;
  starts_at: string;
  ends_at: string;
  is_mandatory_read: boolean;
  status: AnnouncementStatus;
  author_id?: string | null;
  created_at: string;
  updated_at: string;

  // Joined fields for UI
  author_name?: string;
  target_label?: string;
  is_read_by_me?: boolean;
  read_count?: number;
  read_receipts_count?: number;
}

export interface AnnouncementReadReceipt {
  id: string;
  announcement_id: string;
  user_id: string;
  employee_id?: string | null;
  confirmed_read_at: string;
  read_at?: string;
  user_name?: string;
  employee_code?: string;
  ip_address?: string | null;
}

export interface CreateAnnouncementPayload {
  institution_id?: string | null;
  title: string;
  body?: string;
  content?: string;
  target_scope: AnnouncementTargetScope;
  target_id?: string | null;
  image_url?: string;
  attachment_url?: string;
  attachment_name?: string;
  priority: AnnouncementPriority;
  starts_at?: string;
  ends_at?: string;
  expires_at?: string;
  is_mandatory_read: boolean;
}

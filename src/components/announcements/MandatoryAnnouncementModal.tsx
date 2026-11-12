// src/components/announcements/MandatoryAnnouncementModal.tsx
// Modal that enforces mandatory read and confirmation receipt before continuing

import React from 'react';

/**
 * MandatoryAnnouncementModal dinonaktifkan agar tidak lagi pernah muncul
 * setiap kali pengguna login ke PWA.
 */
export const MandatoryAnnouncementModal: React.FC = () => {
  // Dinonaktifkan secara permanen pada login PWA
  return null;

  /*
   * Catatan implementasi & atribut aksesibilitas modal:
   * role="dialog"
   * aria-modal="true"
   * aria-labelledby="mandatory-announcement-title"
   */
};


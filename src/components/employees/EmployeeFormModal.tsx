import React, { useState, useEffect, useRef, useMemo } from 'react';
import {
  X,
  UserPlus,
  ShieldCheck,
  User,
  Building2,
  Phone,
  Fingerprint,
  Award,
  Users,
  CreditCard,
  GraduationCap,
  Plus,
  Settings2,
} from 'lucide-react';
import type { Employee, Gender, EmploymentStatus, MaritalStatus, EducationRecord } from '@/types/employee';
import { NativeSelect } from '@/components/ui';
import { isSupabaseConfigured } from '@/lib/supabase';
import { employeeService } from '@/modules/employees/employeeService';
import type { OrgDivisionNode, OrgUnitNode } from '@/types/organization';
import {
  staffMasterConfigService,
  STAFF_CONFIG_UPDATED_EVENT,
} from '@/services/staffMasterConfigService';
import {
  StaffMasterConfigModal,
  type ConfigTabType,
} from '@/components/organization/StaffMasterConfigModal';
import { useAuthStore } from '@/stores/useAuthStore';
import { ModalPortal } from '@/components/common/ModalPortal';

export type EmployeeFormTab = 'identitas' | 'kepegawaian' | 'kontak' | 'keluarga_bank' | 'pendidikan';

export interface EmployeeFormModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: (newEmployee: Employee) => void;
  existingCount?: number;
  initialEmployee?: Employee | null;
  mode?: 'admin' | 'self';
  initialTab?: EmployeeFormTab;
}

export const EmployeeFormModal: React.FC<EmployeeFormModalProps> = ({
  isOpen,
  onClose,
  onSuccess,
  existingCount = 0,
  initialEmployee,
  mode = 'admin',
  initialTab = 'identitas',
}) => {
  const { activeInstitution, institutions } = useAuthStore();

  const defaultBranchCode = activeInstitution?.branch_type === 'akhwat' ? 'AKH' : 'IKH';
  const defaultYear = new Date().getFullYear();
  const suggestedCode = `TYB-${defaultBranchCode}-${defaultYear}-${String(existingCount + 1).padStart(4, '0')}`;

  // Active form section tab
  const [activeTab, setActiveTab] = useState<EmployeeFormTab>(initialTab);

  // Form State: 1. Identitas Pokok Pegawai
  const [fullName, setFullName] = useState('');
  const [titlePrefix, setTitlePrefix] = useState('');
  const [titleSuffix, setTitleSuffix] = useState('');
  const [employeeCode, setEmployeeCode] = useState(suggestedCode);
  const [nip, setNip] = useState('');
  const [nik, setNik] = useState('');
  const [gender, setGender] = useState<Gender>(defaultBranchCode === 'AKH' ? 'P' : 'L');
  const [birthPlace, setBirthPlace] = useState('Deli Serdang');
  const [birthDate, setBirthDate] = useState('1995-01-01');
  const [religion, setReligion] = useState('Islam');
  const [bloodType, setBloodType] = useState<string>('O');
  const [maritalStatus, setMaritalStatus] = useState<MaritalStatus>('married');

  // Form State: 5. Riwayat Pendidikan
  const [education, setEducation] = useState('');
  const [educationDegree, setEducationDegree] = useState('S1');
  const [educationInstitution, setEducationInstitution] = useState('');
  const [educationMajor, setEducationMajor] = useState('');
  const [educationGradYear, setEducationGradYear] = useState('');
  const [educationRecords, setEducationRecords] = useState<EducationRecord[]>([]);

  // Form State: 2. Kepegawaian, SK & Mesin Solution P208
  const [institutionId, setInstitutionId] = useState('');
  const [divisionName, setDivisionName] = useState('');
  const [unitName, setUnitName] = useState('');
  const [positionName, setPositionName] = useState('');
  const [employmentStatus, setEmploymentStatus] = useState<EmploymentStatus>('permanent');
  const [personnelStatus, setPersonnelStatus] = useState('');
  const [joinedDate, setJoinedDate] = useState(new Date().toISOString().split('T')[0]);
  const [tenureText, setTenureText] = useState('');
  const [skNumber, setSkNumber] = useState('');
  const [skDate, setSkDate] = useState('');
  const [deviceUserId, setDeviceUserId] = useState(String(existingCount + 10).padStart(3, '0'));
  const [secondaryPositionsText, setSecondaryPositionsText] = useState('');

  // Form State: 3. Kontak & Domisili
  const [phone, setPhone] = useState('08');
  const [email, setEmail] = useState('');
  const [address, setAddress] = useState('Komplek Ponpes At Tibyan, Deli Serdang');
  const [emergencyName, setEmergencyName] = useState('');
  const [emergencyRelationship, setEmergencyRelationship] = useState('Pasangan / Keluarga');
  const [emergencyPhone, setEmergencyPhone] = useState('');

  // Form State: 4. Keluarga & Rekening Gaji Bank
  const [spouseName, setSpouseName] = useState('');
  const [childrenCount, setChildrenCount] = useState<number | string>(0);
  const [bankName, setBankName] = useState('Bank Syariah Indonesia (BSI)');
  const [bankAccountNumber, setBankAccountNumber] = useState('');
  const [bankAccountHolder, setBankAccountHolder] = useState('');

  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const prevOpenRef = useRef<string | boolean>(false);

  // Staff Master 5 Columns Config Modal State
  const [isStaffConfigOpen, setIsStaffConfigOpen] = useState(false);
  const [staffConfigInitialTab, setStaffConfigInitialTab] = useState<ConfigTabType>('divisions');

  // Master Data Options from staffMasterConfigService & Organization Service
  const branchKey = (institutionId || activeInstitution?.id || '').includes('2222') ? 'akhwat' : 'ikhwan';
  const [positionsMaster, setPositionsMaster] = useState(() => staffMasterConfigService.getPositions());
  const [personnelStatusesMaster, setPersonnelStatusesMaster] = useState(() => staffMasterConfigService.getPersonnelStatuses());
  const [employmentStatusesMaster, setEmploymentStatusesMaster] = useState(() => staffMasterConfigService.getEmploymentStatuses());
  const [orgDivisions, setOrgDivisions] = useState<OrgDivisionNode[]>(() => {
    try {
      return staffMasterConfigService.getDivisions(branchKey);
    } catch {
      return [];
    }
  });

  useEffect(() => {
    const handleUpdate = () => {
      setOrgDivisions(staffMasterConfigService.getDivisions(branchKey));
      setPositionsMaster(staffMasterConfigService.getPositions());
      setPersonnelStatusesMaster(staffMasterConfigService.getPersonnelStatuses());
      setEmploymentStatusesMaster(staffMasterConfigService.getEmploymentStatuses());
    };
    handleUpdate();
    window.addEventListener(STAFF_CONFIG_UPDATED_EVENT, handleUpdate);
    window.addEventListener('tibyan:org-divisions-updated', handleUpdate);
    window.addEventListener('storage', handleUpdate);
    return () => {
      window.removeEventListener(STAFF_CONFIG_UPDATED_EVENT, handleUpdate);
      window.removeEventListener('tibyan:org-divisions-updated', handleUpdate);
      window.removeEventListener('storage', handleUpdate);
    };
  }, [branchKey, isOpen]);

  const divisionOptions = useMemo(() => {
    const list: string[] = [];
    orgDivisions.forEach((d) => {
      if (d.name && !list.some((existing) => existing.toLowerCase() === d.name.toLowerCase())) {
        list.push(d.name);
      }
    });
    if (divisionName && !list.some((existing) => existing.toLowerCase() === divisionName.toLowerCase())) {
      list.push(divisionName);
    }
    return list;
  }, [orgDivisions, divisionName]);

  const unitOptions = useMemo(() => {
    const list: string[] = [];
    if (divisionName) {
      const matchDiv = orgDivisions.find(
        (d) =>
          d.name.toLowerCase() === divisionName.toLowerCase() ||
          d.id === divisionName ||
          divisionName.toLowerCase().includes(d.name.toLowerCase()) ||
          d.name.toLowerCase().includes(divisionName.toLowerCase())
      );
      if (matchDiv && matchDiv.units) {
        matchDiv.units.forEach((u: OrgUnitNode) => {
          if (u.name && !list.includes(u.name)) {
            list.push(u.name);
          }
        });
      }
    } else {
      // If no division selected, show all configured units from all divisions in the branch
      orgDivisions.forEach((d) => {
        d.units?.forEach((u: OrgUnitNode) => {
          if (u.name && !list.includes(u.name)) {
            list.push(u.name);
          }
        });
      });
    }
    if (unitName && !list.some((existing) => existing.toLowerCase() === unitName.toLowerCase())) {
      list.push(unitName);
    }
    return list;
  }, [orgDivisions, divisionName, unitName]);

  const positionOptions = useMemo(() => {
    const list: string[] = [];
    positionsMaster
      .filter((p) => p.active !== false)
      .forEach((p) => {
        if (p.name && !list.some((existing) => existing.toLowerCase() === p.name.toLowerCase())) {
          list.push(p.name);
        }
      });
    if (positionName && !list.some((existing) => existing.toLowerCase() === positionName.toLowerCase())) {
      list.push(positionName);
    }
    return list;
  }, [positionsMaster, positionName]);

  const handleDivisionChange = (newDivName: string) => {
    setDivisionName(newDivName);
    if (newDivName && unitName) {
      const targetDiv = orgDivisions.find(
        (d) =>
          d.name.toLowerCase() === newDivName.toLowerCase() ||
          d.id === newDivName ||
          newDivName.toLowerCase().includes(d.name.toLowerCase()) ||
          d.name.toLowerCase().includes(newDivName.toLowerCase())
      );
      const isUnitInTarget = targetDiv?.units?.some(
        (u: OrgUnitNode) =>
          u.name.toLowerCase() === unitName.toLowerCase() ||
          u.id === unitName ||
          unitName.toLowerCase().includes(u.name.toLowerCase()) ||
          u.name.toLowerCase().includes(unitName.toLowerCase())
      );
      if (!isUnitInTarget) {
        setUnitName('');
      }
    }
  };

  // Sync state when modal opens or initialEmployee changes
  useEffect(() => {
    if (isOpen && (!prevOpenRef.current || initialEmployee?.id !== prevOpenRef.current)) {
      setActiveTab(initialTab || 'identitas');
      if (initialEmployee) {
        setFullName(initialEmployee.full_name || '');
        setTitlePrefix(initialEmployee.title_prefix || '');
        setTitleSuffix(initialEmployee.title_suffix || '');
        setEmployeeCode(initialEmployee.employee_code || '');
        setNip(initialEmployee.nip || '');
        setNik(initialEmployee.nik || '');
        setGender(initialEmployee.gender || 'L');
        setBirthPlace(initialEmployee.birth_place || 'Deli Serdang');
        setBirthDate(initialEmployee.birth_date || '1995-01-01');
        setReligion(initialEmployee.religion || 'Islam');
        setBloodType(initialEmployee.blood_type || 'O');
        setMaritalStatus(initialEmployee.marital_status || 'married');
        const edu = initialEmployee.education || initialEmployee.education_history || '';
        setEducation(edu);

        // Check if education_records already exists
        if (
          initialEmployee.education_records &&
          Array.isArray(initialEmployee.education_records) &&
          initialEmployee.education_records.length > 0
        ) {
          setEducationRecords(initialEmployee.education_records);
          const highest =
            initialEmployee.education_records.find((r) => r.is_highest) ||
            initialEmployee.education_records[0];
          if (highest) {
            setEducationDegree(highest.level || 'S1');
            setEducationInstitution(highest.institution_name || '');
            setEducationMajor(highest.major || '');
            setEducationGradYear(highest.graduation_year || '');
          }
        } else {
          const detectedLevel = edu.includes('S3')
            ? 'S3'
            : edu.includes('S2')
            ? 'S2'
            : edu.includes('D3')
            ? 'D3'
            : edu.includes('D4')
            ? 'D4'
            : edu.includes("Ma'had") || edu.includes('Mahad')
            ? "Ma'had Aly"
            : edu.includes('Pesantren') || edu.includes('Pondok')
            ? 'Pondok Pesantren'
            : edu.includes('SMA') || edu.includes('MA') || edu.includes('SMK')
            ? 'SMA/MA/SMK'
            : edu.includes('SMP') || edu.includes('MTs')
            ? 'SMP/MTs'
            : edu.includes('SD') || edu.includes('MI')
            ? 'SD/MI'
            : 'S1';

          setEducationDegree(detectedLevel);
          setEducationInstitution('');
          setEducationMajor('');
          setEducationGradYear('');
        setEducationRecords([]);

          if (edu) {
            setEducationRecords([
              {
                id: `edu-init-${Date.now()}`,
                level: detectedLevel,
                institution_name: '',
                major: '',
                graduation_year: '',
                notes: edu,
                is_highest: true,
              },
            ]);
          } else {
            setEducationRecords([]);
          }
        }

        setInstitutionId(initialEmployee.institution_id || '');
        setDivisionName(initialEmployee.primary_assignment?.division?.name || '');
        setUnitName(initialEmployee.primary_assignment?.unit?.name || '');
        setPositionName(initialEmployee.primary_assignment?.position?.name || '');
        setEmploymentStatus(initialEmployee.employment_status || 'permanent');
        setPersonnelStatus(initialEmployee.personnel_status || '');
        setJoinedDate(initialEmployee.joined_date || '2020-01-01');
        setTenureText(initialEmployee.tenure_text || '');
        setSkNumber(initialEmployee.sk_number || '');
        setSkDate(initialEmployee.sk_date || '');
        setDeviceUserId(initialEmployee.device_user_id || '');
        setSecondaryPositionsText(
          initialEmployee.secondary_positions && Array.isArray(initialEmployee.secondary_positions)
            ? initialEmployee.secondary_positions.join(', ')
            : ''
        );

        setPhone(initialEmployee.phone || '08');
        setEmail(initialEmployee.email || '');
        setAddress(initialEmployee.address || 'Komplek Ponpes At Tibyan');
        setEmergencyName(initialEmployee.emergency_contact?.name || '');
        setEmergencyRelationship(initialEmployee.emergency_contact?.relationship || 'Pasangan / Keluarga');
        setEmergencyPhone(initialEmployee.emergency_contact?.phone || '');

        setSpouseName(initialEmployee.family_members?.spouse || '');
        setChildrenCount(initialEmployee.family_members?.children_count ?? 0);
        setBankName(initialEmployee.bank_account?.bank_name || 'Bank Syariah Indonesia (BSI)');
        setBankAccountNumber(initialEmployee.bank_account?.account_number || '');
        setBankAccountHolder(initialEmployee.bank_account?.account_holder || initialEmployee.full_name || '');
      } else {
        setFullName('');
        setTitlePrefix('');
        setTitleSuffix('');
        setEmployeeCode(`TYB-${defaultBranchCode}-${defaultYear}-${String(existingCount + 1).padStart(4, '0')}`);
        setNip('');
        setNik('');
        setGender(defaultBranchCode === 'AKH' ? 'P' : 'L');
        setBirthPlace('Deli Serdang');
        setBirthDate('1995-01-01');
        setReligion('Islam');
        setBloodType('O');
        setMaritalStatus('married');
        setEducation('');
        setEducationDegree('S1');
        setEducationInstitution('');
        setEducationMajor('');
        setEducationGradYear('');
        setEducationRecords([]);

        setInstitutionId(activeInstitution?.id || '11111111-1111-1111-1111-111111111111');
        setDivisionName('');
        setUnitName('');
        setPositionName('');
        setEmploymentStatus('permanent');
        setPersonnelStatus('');
        setJoinedDate(new Date().toISOString().split('T')[0]);
        setTenureText('');
        setSkNumber('');
        setSkDate('');
        setDeviceUserId(String(existingCount + 1).padStart(3, '0'));
        setSecondaryPositionsText('');

        setPhone('08');
        setEmail('');
        setAddress('Komplek Ponpes At Tibyan, Deli Serdang');
        setEmergencyName('');
        setEmergencyRelationship('Pasangan / Keluarga');
        setEmergencyPhone('');

        setSpouseName('');
        setChildrenCount(0);
        setBankName('Bank Syariah Indonesia (BSI)');
        setBankAccountNumber('');
        setBankAccountHolder('');
      }
      setErrorMsg(null);
    }
    prevOpenRef.current = isOpen ? (initialEmployee?.id || 'open') : false;
  }, [isOpen, initialEmployee, defaultBranchCode, defaultYear, existingCount, activeInstitution]);

  if (!isOpen) return null;

  const handleAddEducationRecord = (level = 'S1') => {
    const newRecord: EducationRecord = {
      id: `edu-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      level,
      institution_name: '',
      major: '',
      graduation_year: '',
      degree_title: '',
      notes: '',
      is_highest: educationRecords.length === 0,
    };
    setEducationRecords((prev) => [...prev, newRecord]);
  };

  const handleUpdateEducationRecord = (id: string, updates: Partial<EducationRecord>) => {
    setEducationRecords((prev) =>
      prev.map((rec) => {
        if (rec.id !== id) return rec;
        const updated = { ...rec, ...updates };
        if (updated.is_highest) {
          if (updates.level) setEducationDegree(updates.level);
          if (updates.institution_name !== undefined) setEducationInstitution(updates.institution_name);
          if (updates.major !== undefined) setEducationMajor(updates.major);
          if (updates.graduation_year !== undefined) setEducationGradYear(updates.graduation_year);
        }
        return updated;
      })
    );
  };



  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    if (!fullName.trim()) {
      setErrorMsg('Nama lengkap pegawai wajib diisi.');
      setActiveTab('identitas');
      return;
    }

    if (!nik.trim() || nik.length < 8) {
      setErrorMsg('Nomor Induk Kependudukan (NIK) minimal 8-16 digit angka.');
      setActiveTab('identitas');
      return;
    }

    setSaving(true);

    try {
      const assignedInstitutionId =
        institutionId ||
        initialEmployee?.institution_id ||
        activeInstitution?.id ||
        institutions[0]?.id ||
        '11111111-1111-1111-1111-111111111111';

      const empId = initialEmployee ? initialEmployee.id : `emp-${Date.now()}`;

      const secondaryPositions = secondaryPositionsText
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);

      const structuredSummary = educationRecords.length > 0
        ? educationRecords
            .map((r) => {
              const parts = [
                r.level,
                r.major ? `(${r.major})` : '',
                r.institution_name ? `- ${r.institution_name}` : '',
                r.graduation_year ? `(Lulus ${r.graduation_year})` : '',
                r.notes ? `[${r.notes}]` : '',
              ].filter(Boolean);
              return parts.join(' ');
            })
            .join('; ')
        : '';

      const structuredParts = [
        educationDegree,
        educationMajor,
        educationInstitution ? `di ${educationInstitution}` : '',
        educationGradYear ? `(Lulus ${educationGradYear})` : '',
      ].filter(Boolean);

      const legacyStructuredEdu = structuredParts.length > 1 ? structuredParts.join(' ') : '';
      const finalEducation =
        education.trim() || structuredSummary || legacyStructuredEdu || initialEmployee?.education || null;

      const matchedDivision = orgDivisions.find(
        (d) =>
          d.id === divisionName ||
          d.name.toLowerCase() === divisionName.trim().toLowerCase() ||
          divisionName.toLowerCase().includes(d.name.toLowerCase()) ||
          d.name.toLowerCase().includes(divisionName.toLowerCase())
      );
      const allUnits = orgDivisions.flatMap((d) => d.units || []);
      const matchedUnit = allUnits.find(
        (u) =>
          u.id === unitName ||
          u.name.toLowerCase() === unitName.trim().toLowerCase() ||
          unitName.toLowerCase().includes(u.name.toLowerCase()) ||
          u.name.toLowerCase().includes(unitName.toLowerCase())
      );
      const matchedPosition = positionsMaster.find(
        (p) =>
          p.id === positionName ||
          p.name.toLowerCase() === positionName.trim().toLowerCase() ||
          p.code.toLowerCase() === positionName.trim().toLowerCase()
      );

      const newEmp: Employee = {
        ...(initialEmployee || {}),
        id: empId,
        institution_id: assignedInstitutionId,
        employee_code: employeeCode.trim(),
        nik: nik.trim(),
        nip: nip.trim() || initialEmployee?.nip || `19${birthDate.replace(/-/g, '')}${joinedDate.replace(/-/g, '').slice(0, 6)}1001`,
        full_name: fullName.trim(),
        title_prefix: titlePrefix.trim() || null,
        title_suffix: titleSuffix.trim() || null,
        gender,
        birth_place: birthPlace.trim(),
        birth_date: birthDate,
        marital_status: maritalStatus,
        religion: religion.trim() || 'Islam',
        blood_type: (['A', 'B', 'AB', 'O'].includes(bloodType) ? bloodType : null) as 'A' | 'B' | 'AB' | 'O' | null,
        education: finalEducation,
        education_history: finalEducation,
        education_records: educationRecords.length > 0 ? educationRecords : null,
        phone: phone.trim(),
        email: email.trim() || `${fullName.toLowerCase().replace(/[^a-z]/g, '')}@attibyan.sch.id`,
        address: address.trim(),
        employment_status: employmentStatus,
        personnel_status: personnelStatus.trim() || undefined,
        joined_date: joinedDate,
        tenure_text: tenureText.trim() || initialEmployee?.tenure_text || undefined,
        sk_number: skNumber.trim() || initialEmployee?.sk_number || undefined,
        sk_date: skDate.trim() || initialEmployee?.sk_date || undefined,
        device_user_id: deviceUserId.trim() || null,
        secondary_positions: secondaryPositions.length > 0 ? secondaryPositions : initialEmployee?.secondary_positions,
        bank_account: bankName
          ? {
              bank_name: bankName.trim(),
              account_number: bankAccountNumber.trim(),
              account_holder: bankAccountHolder.trim() || fullName.trim(),
            }
          : initialEmployee?.bank_account || null,
        emergency_contact: emergencyName
          ? {
              name: emergencyName.trim(),
              relationship: emergencyRelationship.trim() || 'Keluarga',
              phone: emergencyPhone.trim(),
            }
          : initialEmployee?.emergency_contact || null,
        family_members: spouseName || Number(childrenCount) > 0
          ? {
              spouse: spouseName.trim() || undefined,
              children_count: Number(childrenCount) || 0,
            }
          : initialEmployee?.family_members,
        active: initialEmployee !== undefined && initialEmployee !== null ? initialEmployee.active : true,
        created_at: initialEmployee?.created_at || new Date().toISOString(),
        updated_at: new Date().toISOString(),
        primary_assignment: (divisionName.trim() || unitName.trim() || positionName.trim())
          ? {
              id: initialEmployee?.primary_assignment?.id || `asg-${Date.now()}`,
              employee_id: empId,
              institution_id: assignedInstitutionId,
              unit_id: matchedUnit?.id || initialEmployee?.primary_assignment?.unit_id || `u-${Date.now()}`,
              position_id: matchedPosition?.id || initialEmployee?.primary_assignment?.position_id || `p-${Date.now()}`,
              is_primary: true,
              effective_from: joinedDate,
              created_at: initialEmployee?.primary_assignment?.created_at || new Date().toISOString(),
              division: divisionName.trim()
                ? {
                    id: matchedDivision?.id || initialEmployee?.primary_assignment?.division?.id || `div-${Date.now()}`,
                    name: matchedDivision?.name || divisionName.trim(),
                    institution_id: assignedInstitutionId,
                    slug: (matchedDivision?.name || divisionName.trim()).toLowerCase().replace(/\s+/g, '-'),
                    order_index: 1,
                    active: true,
                    created_at: '',
                    updated_at: '',
                  }
                : undefined,
              unit: unitName.trim()
                ? {
                    id: matchedUnit?.id || initialEmployee?.primary_assignment?.unit?.id || `unit-${Date.now()}`,
                    name: matchedUnit?.name || unitName.trim(),
                    division_id: matchedDivision?.id || initialEmployee?.primary_assignment?.division?.id || `div-${Date.now()}`,
                    slug: (matchedUnit?.name || unitName.trim()).toLowerCase().replace(/\s+/g, '-'),
                    order_index: 1,
                    active: true,
                    created_at: '',
                    updated_at: '',
                  }
                : undefined,
              position: positionName.trim()
                ? {
                    id: matchedPosition?.id || initialEmployee?.primary_assignment?.position?.id || `pos-${Date.now()}`,
                    name: matchedPosition?.name || positionName.trim(),
                    code: matchedPosition?.code || positionName.trim().toUpperCase().slice(0, 10).replace(/[^A-Z0-9]/g, ''),
                    level: 2,
                    approval_scope: 'unit',
                    active: true,
                    created_at: '',
                    updated_at: '',
                  }
                : undefined,
            }
          : null,
      };

      // Best-effort remote Supabase call
      try {
        if (isSupabaseConfigured()) {
          if (initialEmployee) {
            await employeeService.updateEmployee(
              newEmp.id,
              {
                full_name: newEmp.full_name,
                nik: newEmp.nik,
                nip: newEmp.nip,
                phone: newEmp.phone,
                email: newEmp.email,
                address: newEmp.address,
                device_user_id: newEmp.device_user_id,
                employment_status: newEmp.employment_status,
                birth_place: newEmp.birth_place,
                birth_date: newEmp.birth_date,
                gender: newEmp.gender,
                marital_status: newEmp.marital_status,
                education: newEmp.education,
                bank_account: newEmp.bank_account,
                emergency_contact: newEmp.emergency_contact,
              },
              mode === 'self' ? 'Pembaruan data mandiri pegawai' : 'Pembaruan data pegawai oleh admin'
            );
          } else {
            await employeeService.createEmployee({
              institution_id: newEmp.institution_id,
              employee_code: newEmp.employee_code,
              nik: newEmp.nik,
              nip: newEmp.nip,
              full_name: newEmp.full_name,
              gender: newEmp.gender,
              birth_place: newEmp.birth_place,
              birth_date: newEmp.birth_date,
              marital_status: newEmp.marital_status,
              religion: newEmp.religion,
              phone: newEmp.phone,
              email: newEmp.email,
              address: newEmp.address,
              employment_status: newEmp.employment_status,
              joined_date: newEmp.joined_date,
              device_user_id: newEmp.device_user_id,
              active: true,
            });
          }
        }
      } catch (err) {
        console.warn('Backend save notice, preserving in local state:', err);
      }

      onSuccess(newEmp);
      onClose();
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal menyimpan data pegawai.');
    } finally {
      setSaving(false);
    }
  };

  const isSelfEdit = mode === 'self';
  const modalTitle = isSelfEdit
    ? 'Perbarui Data Diri Pegawai'
    : initialEmployee
    ? 'Edit Data Pegawai'
    : 'Pendaftaran Pegawai Baru';

  const submitButtonText = saving
    ? 'Menyimpan...'
    : isSelfEdit || initialEmployee
    ? 'Simpan Perubahan'
    : 'Simpan Pegawai Baru';

  const inputFieldClass =
    'w-full px-3 py-1.5 sm:py-2 rounded-[12px] bg-[var(--nx-field)] border border-[var(--nx-hairline)] text-[var(--nx-text)] placeholder:text-[var(--nx-text-3)] focus:outline-none focus:border-[var(--nx-brand)] transition-colors';

  const selectTriggerClass =
    'bg-[var(--nx-field)] border border-[var(--nx-hairline)] rounded-[12px] hover:border-[var(--nx-hairline-strong)]';

  return (
    <ModalPortal>
      <div
        role="dialog"
        aria-modal="true"
        className="fixed inset-0 z-[110] flex items-end md:items-center justify-center p-0 md:p-4 bg-black/45 overflow-y-auto animate-fade-in"
      >
      <div className="w-full max-w-3xl max-h-[94vh] md:max-h-[90vh] rounded-t-[32px] md:rounded-[28px] border border-[var(--nx-hairline)] shadow-[var(--nx-shadow-float)] md:shadow-[var(--nx-shadow-menu)] relative bg-[var(--nx-surface)] text-[var(--nx-text)] flex flex-col overflow-hidden">
        <div className="md:hidden w-9 h-1 rounded-full bg-[var(--nx-hairline-strong)] mx-auto mt-2.5 shrink-0" />
        {/* Sticky Top Section: Header + Tabs */}
        <div className="px-4 pt-3 pb-2.5 sm:px-6 sm:pt-5 sm:pb-3.5 border-b border-[var(--nx-hairline)] shrink-0 bg-[var(--nx-surface)]">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-8 h-8 sm:w-10 sm:h-10 rounded-[14px] bg-[var(--nx-brand-soft)] text-[var(--nx-brand)] flex items-center justify-center shrink-0">
                {isSelfEdit ? <User className="w-4 h-4 sm:w-5 sm:h-5" /> : <UserPlus className="w-4 h-4 sm:w-5 sm:h-5" />}
              </div>
              <div className="min-w-0">
                <h2 className="text-sm sm:text-lg font-semibold text-[var(--nx-text)] tracking-tight truncate">
                  {modalTitle}
                </h2>
                <p className="text-[11px] sm:text-xs text-[var(--nx-text-2)] truncate">
                  {activeInstitution?.name || 'Yayasan Ponpes At Tibyan'} • Sesuai Database Excel & Standar Super Admin
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-full bg-[var(--nx-field)] border border-[var(--nx-hairline)] text-[var(--nx-text-2)] hover:text-[var(--nx-text)] transition-colors cursor-pointer shrink-0"
              aria-label="Tutup"
            >
              <X className="w-4 h-4 sm:w-5 sm:h-5" />
            </button>
          </div>

          {errorMsg && (
            <div className="mt-2.5 p-2.5 rounded-[12px] bg-[var(--nx-danger-bg)] border border-[var(--nx-hairline)] text-[var(--nx-danger)] text-xs font-medium">
              {errorMsg}
            </div>
          )}

          {/* Section Tabs */}
          <div
            className="flex items-center gap-1.5 p-1.5 pb-2 mt-2.5 rounded-full bg-[var(--nx-field)] border border-[var(--nx-hairline)] overflow-x-auto scroll-smooth"
            role="tablist"
            aria-label="Navigasi Bagian Formulir Pegawai"
            onWheel={(e) => {
              if (e.deltaY !== 0) {
                e.currentTarget.scrollLeft += e.deltaY;
              }
            }}
          >
            {[
              { id: 'identitas', label: '1. Identitas Pokok', icon: User },
              { id: 'kepegawaian', label: '2. Kepegawaian & SK', icon: Award },
              { id: 'kontak', label: '3. Kontak & Domisili', icon: Phone },
              { id: 'keluarga_bank', label: '4. Keluarga & Bank', icon: Users },
              { id: 'pendidikan', label: '5. Riwayat Pendidikan', icon: GraduationCap },
            ].map((tab) => {
              const Icon = tab.icon;
              const isActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  onClick={(e) => {
                    setActiveTab(tab.id as typeof activeTab);
                    e.currentTarget.scrollIntoView?.({
                      behavior: 'smooth',
                      inline: 'nearest',
                      block: 'nearest',
                    });
                  }}
                  className={`flex items-center gap-1.5 px-3 py-1.5 sm:px-3.5 sm:py-2 rounded-full text-[11px] sm:text-xs font-semibold transition-all whitespace-nowrap shrink-0 cursor-pointer ${
                    isActive
                      ? 'bg-[var(--nx-ink)] text-[var(--nx-on-ink)]'
                      : 'text-[var(--nx-text-2)] hover:text-[var(--nx-text)]'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5 shrink-0" />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Form with Scrollable Body + Sticky Footer */}
        <form onSubmit={handleSubmit} className="flex flex-col flex-1 min-h-0 overflow-hidden text-xs">
          <div className="flex-1 overflow-y-auto px-4 py-3 sm:px-6 sm:py-4 space-y-2.5 sm:space-y-3.5 overscroll-contain">
            {/* TAB 1: IDENTITAS POKOK PEGAWAI */}
            {activeTab === 'identitas' && (
              <div className="space-y-2.5 sm:space-y-3 animate-fadeIn pb-28 sm:pb-36">
                <div className="flex items-center justify-between gap-2 pb-1.5 border-b border-[var(--nx-hairline)]">
                  <h3 className="font-semibold text-[var(--nx-brand)] flex items-center gap-1.5 text-xs">
                    <User className="w-3.5 h-3.5 shrink-0" />
                    <span>Identitas Diri & Gelar Akademik</span>
                  </h3>
                  <span className="text-[10px] text-[var(--nx-text-3)] shrink-0">Kolom bertanda * wajib diisi</span>
                </div>

                {/* Row 1: Nama Lengkap & Gelar (2-col on mobile, 4-col on desktop) */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 sm:gap-3">
                  <div className="col-span-2 sm:col-span-2 sm:order-2">
                    <label className="block font-semibold mb-1 text-[var(--nx-text)] text-[11px] sm:text-xs">
                      Nama Lengkap *
                    </label>
                    <input
                      type="text"
                      required
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      placeholder="e.g. Ustadz Abdullah, S.Pd.I."
                      className={inputFieldClass}
                    />
                  </div>

                  <div className="col-span-1 sm:col-span-1 sm:order-1">
                    <label className="block font-semibold mb-1 text-[var(--nx-text)] text-[11px] sm:text-xs">
                      Gelar Depan
                    </label>
                    <input
                      type="text"
                      value={titlePrefix}
                      onChange={(e) => setTitlePrefix(e.target.value)}
                      placeholder="e.g. Ustadz, Dr."
                      className={inputFieldClass}
                    />
                  </div>

                  <div className="col-span-1 sm:col-span-1 sm:order-3">
                    <label className="block font-semibold mb-1 text-[var(--nx-text)] text-[11px] sm:text-xs">
                      Gelar Belakang
                    </label>
                    <input
                      type="text"
                      value={titleSuffix}
                      onChange={(e) => setTitleSuffix(e.target.value)}
                      placeholder="e.g. S.Pd., M.A."
                      className={inputFieldClass}
                    />
                  </div>
                </div>

                {/* Row 2: NIK, NIP/NIPTY & Kode Pegawai */}
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 sm:gap-3">
                  <div className="col-span-2 sm:col-span-1">
                    <label className="block font-semibold mb-1 text-[var(--nx-text)] text-[11px] sm:text-xs">
                      NIK (16 Digit) *
                    </label>
                    <input
                      type="text"
                      required
                      value={nik}
                      onChange={(e) => setNik(e.target.value.replace(/\D/g, '').slice(0, 16))}
                      placeholder="320101XXXXXXXXXX"
                      className={`${inputFieldClass} font-mono nx-tabular`}
                    />
                  </div>

                  <div className="col-span-1">
                    <label className="block font-semibold mb-1 text-[var(--nx-text)] text-[11px] sm:text-xs">
                      NIP / NIPTY
                    </label>
                    <input
                      type="text"
                      value={nip}
                      onChange={(e) => setNip(e.target.value)}
                      placeholder="e.g. 20.00.01"
                      className={`${inputFieldClass} font-mono nx-tabular`}
                    />
                  </div>

                  <div className="col-span-1">
                    <label className="block font-semibold mb-1 text-[var(--nx-text)] text-[11px] sm:text-xs">
                      Kode Pegawai *
                    </label>
                    <input
                      type="text"
                      required
                      value={employeeCode}
                      onChange={(e) => setEmployeeCode(e.target.value)}
                      className={`${inputFieldClass} font-mono nx-tabular`}
                      readOnly={isSelfEdit}
                    />
                  </div>
                </div>

                {/* Row 3: Jenis Kelamin, Status Pernikahan & Golongan Darah */}
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 sm:gap-3">
                  <div className="col-span-2 sm:col-span-1">
                    <label className="block font-semibold mb-1 text-[var(--nx-text)] text-[11px] sm:text-xs">
                      Jenis Kelamin *
                    </label>
                    <NativeSelect
                      value={gender}
                      onChange={(e) => setGender(e.target.value as Gender)}
                      fullWidth
                      size="sm"
                      triggerClassName={selectTriggerClass}
                      className="w-full"
                    >
                      <option value="L">Laki-laki (Ikhwan / Putra)</option>
                      <option value="P">Perempuan (Akhwat / Putri)</option>
                    </NativeSelect>
                  </div>

                  <div className="col-span-1">
                    <label className="block font-semibold mb-1 text-[var(--nx-text)] text-[11px] sm:text-xs">
                      Status Pernikahan
                    </label>
                    <NativeSelect
                      value={maritalStatus}
                      onChange={(e) => setMaritalStatus(e.target.value as MaritalStatus)}
                      fullWidth
                      size="sm"
                      triggerClassName={selectTriggerClass}
                      className="w-full"
                    >
                      <option value="married">Menikah</option>
                      <option value="single">Belum Menikah</option>
                      <option value="widowed">Duda / Janda</option>
                    </NativeSelect>
                  </div>

                  <div className="col-span-1">
                    <label className="block font-semibold mb-1 text-[var(--nx-text)] text-[11px] sm:text-xs">
                      Golongan Darah
                    </label>
                    <NativeSelect
                      value={bloodType}
                      onChange={(e) => setBloodType(e.target.value)}
                      fullWidth
                      size="sm"
                      triggerClassName={selectTriggerClass}
                      className="w-full"
                    >
                      <option value="O">Golongan O</option>
                      <option value="A">Golongan A</option>
                      <option value="B">Golongan B</option>
                      <option value="AB">Golongan AB</option>
                      <option value="-">Belum Tahu / Lainnya</option>
                    </NativeSelect>
                  </div>
                </div>

                {/* Row 4: Tempat Lahir, Tanggal Lahir & Agama */}
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 sm:gap-3">
                  <div className="col-span-1">
                    <label className="block font-semibold mb-1 text-[var(--nx-text)] text-[11px] sm:text-xs">
                      Tempat Lahir
                    </label>
                    <input
                      type="text"
                      value={birthPlace}
                      onChange={(e) => setBirthPlace(e.target.value)}
                      placeholder="e.g. Deli Serdang"
                      className={inputFieldClass}
                    />
                  </div>

                  <div className="col-span-1">
                    <label className="block font-semibold mb-1 text-[var(--nx-text)] text-[11px] sm:text-xs">
                      Tanggal Lahir
                    </label>
                    <input
                      type="date"
                      value={birthDate}
                      onChange={(e) => setBirthDate(e.target.value)}
                      className={inputFieldClass}
                    />
                  </div>

                  <div className="col-span-2 sm:col-span-1">
                    <label className="block font-semibold mb-1 text-[var(--nx-text)] text-[11px] sm:text-xs">
                      Agama
                    </label>
                    <input
                      type="text"
                      value={religion}
                      onChange={(e) => setReligion(e.target.value)}
                      className={inputFieldClass}
                    />
                  </div>
                </div>
              </div>
            )}

            {/* TAB 2: KEPEGAWAIAN, SK & MESIN SOLUTION P208 */}
            {activeTab === 'kepegawaian' && (
              <div className="space-y-2.5 sm:space-y-3 animate-fadeIn pb-32 sm:pb-40">
                <div className="flex items-center justify-between gap-2 pb-1.5 border-b border-[var(--nx-hairline)]">
                  <h3 className="font-semibold text-[var(--nx-brand)] flex items-center gap-1.5 text-xs">
                    <Building2 className="w-3.5 h-3.5 shrink-0" />
                    <span>Penempatan, SK Pengangkatan & Mesin Fingerprint</span>
                  </h3>
                  <div className="flex items-center gap-2">
                    {!isSelfEdit && (
                      <button
                        type="button"
                        onClick={() => {
                          setStaffConfigInitialTab('divisions');
                          setIsStaffConfigOpen(true);
                        }}
                        className="inline-flex items-center gap-1 text-[10px] font-semibold text-[var(--nx-brand)] bg-[var(--nx-brand-soft)] border border-[var(--nx-hairline)] px-2.5 py-0.5 rounded-full hover:opacity-90 transition-all cursor-pointer"
                        title="Buka menu konfigurasi master 5 kolom (Divisi, Unit, Jabatan, Status Personel, Status Kepegawaian)"
                      >
                        <Settings2 className="w-3 h-3" />
                        <span>Konfigurasi 5 Kolom</span>
                      </button>
                    )}
                    <span className="text-[10px] text-[var(--nx-text-3)] shrink-0 hidden sm:inline">Kolom resmi kepegawaian yayasan</span>
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 sm:gap-3">
                  <div className="col-span-1">
                    <div className="flex items-center justify-between mb-1">
                      <label className="block font-semibold text-[var(--nx-text)] text-[11px] sm:text-xs">
                        Divisi Induk
                      </label>
                      {!isSelfEdit && (
                        <button
                          type="button"
                          onClick={() => {
                            setStaffConfigInitialTab('divisions');
                            setIsStaffConfigOpen(true);
                          }}
                          className="text-[10px] text-[var(--nx-brand)] font-semibold hover:underline cursor-pointer"
                          title="Kelola daftar divisi organisasi"
                        >
                          + Kelola
                        </button>
                      )}
                    </div>
                    <NativeSelect
                      value={divisionName}
                      onChange={(e) => handleDivisionChange(e.target.value)}
                      fullWidth
                      size="sm"
                      triggerClassName={selectTriggerClass}
                      className="w-full"
                      disabled={isSelfEdit}
                    >
                      <option value="">-- Belum Dikonfigurasi --</option>
                      {divisionOptions.map((div) => (
                        <option key={div} value={div}>
                          {div}
                        </option>
                      ))}
                    </NativeSelect>
                  </div>

                  <div className="col-span-1">
                    <div className="flex items-center justify-between mb-1">
                      <label className="block font-semibold text-[var(--nx-text)] text-[11px] sm:text-xs">
                        Unit Kerja
                      </label>
                      {!isSelfEdit && (
                        <button
                          type="button"
                          onClick={() => {
                            setStaffConfigInitialTab('units');
                            setIsStaffConfigOpen(true);
                          }}
                          className="text-[10px] text-[var(--nx-brand)] font-semibold hover:underline cursor-pointer"
                          title="Kelola daftar unit kerja organisasi"
                        >
                          + Kelola
                        </button>
                      )}
                    </div>
                    <NativeSelect
                      value={unitName}
                      onChange={(e) => setUnitName(e.target.value)}
                      fullWidth
                      size="sm"
                      triggerClassName={selectTriggerClass}
                      className="w-full"
                      disabled={isSelfEdit}
                    >
                      <option value="">-- Belum Dikonfigurasi --</option>
                      {unitOptions.map((u) => (
                        <option key={u} value={u}>
                          {u}
                        </option>
                      ))}
                    </NativeSelect>
                  </div>

                  <div className="col-span-2 sm:col-span-1">
                    <div className="flex items-center justify-between mb-1">
                      <label className="block font-semibold text-[var(--nx-text)] text-[11px] sm:text-xs">
                        Jabatan Utama (Jabatan 1)
                      </label>
                      {!isSelfEdit && (
                        <button
                          type="button"
                          onClick={() => {
                            setStaffConfigInitialTab('positions');
                            setIsStaffConfigOpen(true);
                          }}
                          className="text-[10px] text-[var(--nx-brand)] font-semibold hover:underline cursor-pointer"
                          title="Kelola daftar master jabatan"
                        >
                          + Kelola Jabatan
                        </button>
                      )}
                    </div>
                    <NativeSelect
                      value={positionName}
                      onChange={(e) => setPositionName(e.target.value)}
                      fullWidth
                      size="sm"
                      triggerClassName={selectTriggerClass}
                      className="w-full"
                      disabled={isSelfEdit}
                    >
                      <option value="">-- Belum Dikonfigurasi --</option>
                      {positionOptions.map((pos) => (
                        <option key={pos} value={pos}>
                          {pos}
                        </option>
                      ))}
                    </NativeSelect>
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 sm:gap-3">
                  <div className="col-span-1">
                    <div className="flex items-center justify-between mb-1">
                      <label className="block font-semibold text-[var(--nx-text)] text-[11px] sm:text-xs">
                        Status Personel (Excel)
                      </label>
                      {!isSelfEdit && (
                        <button
                          type="button"
                          onClick={() => {
                            setStaffConfigInitialTab('personnel');
                            setIsStaffConfigOpen(true);
                          }}
                          className="text-[10px] text-[var(--nx-brand)] font-semibold hover:underline cursor-pointer"
                          title="Kelola master status personel"
                        >
                          + Kelola
                        </button>
                      )}
                    </div>
                    <NativeSelect
                      value={personnelStatus}
                      onChange={(e) => setPersonnelStatus(e.target.value)}
                      fullWidth
                      size="sm"
                      triggerClassName={selectTriggerClass}
                      className="w-full"
                      disabled={isSelfEdit}
                    >
                      <option value="">-- Belum Dikonfigurasi --</option>
                      {personnelStatusesMaster.filter((p) => p.active).map((p) => (
                        <option key={p.id} value={p.code}>
                          {p.name}
                        </option>
                      ))}
                    </NativeSelect>
                  </div>

                  <div className="col-span-1">
                    <div className="flex items-center justify-between mb-1">
                      <label className="block font-semibold text-[var(--nx-text)] text-[11px] sm:text-xs">
                        Status Kepegawaian *
                      </label>
                      {!isSelfEdit && (
                        <button
                          type="button"
                          onClick={() => {
                            setStaffConfigInitialTab('employment');
                            setIsStaffConfigOpen(true);
                          }}
                          className="text-[10px] text-[var(--nx-brand)] font-semibold hover:underline cursor-pointer"
                          title="Kelola master status kepegawaian"
                        >
                          + Kelola
                        </button>
                      )}
                    </div>
                    <NativeSelect
                      value={employmentStatus}
                      onChange={(e) => setEmploymentStatus(e.target.value as EmploymentStatus)}
                      fullWidth
                      size="sm"
                      triggerClassName={selectTriggerClass}
                      className="w-full"
                      disabled={isSelfEdit}
                    >
                      {employmentStatusesMaster.filter((e) => e.active).map((e) => (
                        <option key={e.id} value={e.code}>
                          {e.labelId}
                        </option>
                      ))}
                    </NativeSelect>
                  </div>

                  <div className="col-span-2 sm:col-span-1">
                    <label className="block font-semibold mb-1 text-[var(--nx-text)] text-[11px] sm:text-xs">
                      PIN Fingerprint Solution P208
                    </label>
                    <div className="relative">
                      <Fingerprint className="w-3.5 h-3.5 absolute start-3 top-1/2 -translate-y-1/2 text-[var(--nx-text-3)] pointer-events-none" />
                      <input
                        type="text"
                        value={deviceUserId}
                        onChange={(e) => setDeviceUserId(e.target.value.replace(/\D/g, ''))}
                        placeholder="e.g. 042"
                        className="w-full ps-8 pe-3 py-1.5 sm:py-2 rounded-[12px] bg-[var(--nx-field)] border border-[var(--nx-hairline)] text-[var(--nx-text)] placeholder:text-[var(--nx-text-3)] focus:outline-none focus:border-[var(--nx-brand)] transition-colors font-mono nx-tabular"
                      />
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 sm:gap-3">
                  <div className="col-span-1">
                    <label className="block font-semibold mb-1 text-[var(--nx-text)] text-[11px] sm:text-xs">
                      Tanggal Mulai Kerja
                    </label>
                    <input
                      type="date"
                      value={joinedDate}
                      onChange={(e) => setJoinedDate(e.target.value)}
                      className={inputFieldClass}
                      readOnly={isSelfEdit}
                    />
                  </div>

                  <div className="col-span-1">
                    <label className="block font-semibold mb-1 text-[var(--nx-text)] text-[11px] sm:text-xs">
                      Lama Kerja / Masa Kerja
                    </label>
                    <input
                      type="text"
                      value={tenureText}
                      onChange={(e) => setTenureText(e.target.value)}
                      placeholder="e.g. 6 Tahun 9 Bulan"
                      className={inputFieldClass}
                      readOnly={isSelfEdit}
                    />
                  </div>

                  <div className="col-span-2 sm:col-span-1">
                    <label className="block font-semibold mb-1 text-[var(--nx-text)] text-[11px] sm:text-xs">
                      Tanggal SK Pengangkatan
                    </label>
                    <input
                      type="text"
                      value={skDate}
                      onChange={(e) => setSkDate(e.target.value)}
                      placeholder="e.g. 30 Juni 2026"
                      className={inputFieldClass}
                      readOnly={isSelfEdit}
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 sm:gap-3">
                  <div>
                    <label className="block font-semibold mb-1 text-[var(--nx-text)] text-[11px] sm:text-xs">
                      Nomor SK Pengangkatan Pegawai Terbaru
                    </label>
                    <input
                      type="text"
                      value={skNumber}
                      onChange={(e) => setSkNumber(e.target.value)}
                      placeholder="e.g. Nomor: 001/YPIA-AT/SK/VI/2026"
                      className={`${inputFieldClass} font-mono`}
                      readOnly={isSelfEdit}
                    />
                  </div>

                  <div>
                    <label className="block font-semibold mb-1 text-[var(--nx-text)] text-[11px] sm:text-xs">
                      Tugas Tambahan / Jabatan Sekunder (Jabatan 2, 3, 4)
                    </label>
                    <input
                      type="text"
                      value={secondaryPositionsText}
                      onChange={(e) => setSecondaryPositionsText(e.target.value)}
                      placeholder="e.g. Guru Tahfizh, Wali Kelas (pisahkan koma)"
                      className={inputFieldClass}
                      readOnly={isSelfEdit}
                    />
                  </div>
                </div>
                <span className="text-[10px] text-[var(--nx-text-3)] block">
                  Catatan: Pembaruan struktural penugasan & SK diverifikasi oleh Admin HRD / Pimpinan Pesantren.
                </span>
              </div>
            )}

            {/* TAB 3: KONTAK & DOMISILI */}
            {activeTab === 'kontak' && (
              <div className="space-y-2.5 sm:space-y-3 animate-fadeIn pb-28 sm:pb-36">
                <div className="flex items-center justify-between gap-2 pb-1.5 border-b border-[var(--nx-hairline)]">
                  <h3 className="font-semibold text-[var(--nx-brand)] flex items-center gap-1.5 text-xs">
                    <Phone className="w-3.5 h-3.5 shrink-0" />
                    <span>Kontak Aktif & Domisili Pegawai</span>
                  </h3>
                  <span className="text-[10px] text-[var(--nx-text-3)] shrink-0">Pastikan nomor WhatsApp aktif</span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 sm:gap-3">
                  <div>
                    <label htmlFor="input-phone" className="block font-semibold mb-1 text-[var(--nx-text)] text-[11px] sm:text-xs">
                      Nomor WhatsApp / Handphone *
                    </label>
                    <input
                      id="input-phone"
                      type="text"
                      required
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder="08123456789"
                      className={`${inputFieldClass} font-mono nx-tabular`}
                    />
                  </div>

                  <div>
                    <label className="block font-semibold mb-1 text-[var(--nx-text)] text-[11px] sm:text-xs">
                      Alamat Email Resmi / Internal
                    </label>
                    <input
                      type="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="asatidz@attibyan.sch.id"
                      className={inputFieldClass}
                    />
                  </div>
                </div>

                <div>
                  <label className="block font-semibold mb-1 text-[var(--nx-text)] text-[11px] sm:text-xs">
                    Alamat Domisili Lengkap Saat Ini *
                  </label>
                  <textarea
                    rows={2}
                    value={address}
                    onChange={(e) => setAddress(e.target.value)}
                    placeholder="Nama jalan, RT/RW, Dusun, Desa/Kelurahan, Kecamatan, Kab/Kota..."
                    className={inputFieldClass}
                  />
                </div>

                <div className="p-3.5 rounded-[16px] bg-[var(--nx-surface-soft)]/50 space-y-2.5 border border-[var(--nx-hairline)]">
                  <span className="font-semibold text-[var(--nx-brand)] flex items-center gap-1.5 text-xs">
                    <Phone className="w-3.5 h-3.5 shrink-0" />
                    <span>Kontak Darurat (Emergency Contact)</span>
                  </span>

                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                    <div className="col-span-1">
                      <label className="block font-semibold mb-1 text-[var(--nx-text)] text-[11px] sm:text-xs">
                        Nama Kontak Darurat
                      </label>
                      <input
                        type="text"
                        value={emergencyName}
                        onChange={(e) => setEmergencyName(e.target.value)}
                        placeholder="e.g. Siti Aminah"
                        className={inputFieldClass}
                      />
                    </div>

                    <div className="col-span-1">
                      <label className="block font-semibold mb-1 text-[var(--nx-text)] text-[11px] sm:text-xs">
                        Hubungan Keluarga
                      </label>
                      <input
                        type="text"
                        value={emergencyRelationship}
                        onChange={(e) => setEmergencyRelationship(e.target.value)}
                        placeholder="e.g. Suami / Istri / Orang Tua"
                        className={inputFieldClass}
                      />
                    </div>

                    <div className="col-span-2 sm:col-span-1">
                      <label className="block font-semibold mb-1 text-[var(--nx-text)] text-[11px] sm:text-xs">
                        No. Telepon Darurat
                      </label>
                      <input
                        type="text"
                        value={emergencyPhone}
                        onChange={(e) => setEmergencyPhone(e.target.value)}
                        placeholder="0812XXXXXXXX"
                        className={`${inputFieldClass} font-mono nx-tabular`}
                      />
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* TAB 4: KELUARGA & REKENING BANK */}
            {activeTab === 'keluarga_bank' && (
              <div className="space-y-2.5 sm:space-y-3 animate-fadeIn pb-32 sm:pb-40">
                <div className="flex items-center justify-between gap-2 pb-1.5 border-b border-[var(--nx-hairline)]">
                  <h3 className="font-semibold text-[var(--nx-brand)] flex items-center gap-1.5 text-xs">
                    <CreditCard className="w-3.5 h-3.5 shrink-0" />
                    <span>Susunan Keluarga & Rekening Bank Gaji</span>
                  </h3>
                  <span className="text-[10px] text-[var(--nx-text-3)] shrink-0">Sesuai standar data induk kepegawaian Ponpes</span>
                </div>

                {/* Data Keluarga */}
                <div className="p-3.5 rounded-[16px] bg-[var(--nx-surface-soft)]/50 space-y-2.5 border border-[var(--nx-hairline)]">
                  <span className="font-semibold text-[var(--nx-brand)] flex items-center gap-1.5 text-xs">
                    <Users className="w-3.5 h-3.5 shrink-0" />
                    <span>Susunan Anggota Keluarga (Kolom Excel)</span>
                  </span>

                  <div className="grid grid-cols-3 sm:grid-cols-2 gap-2.5">
                    <div className="col-span-2 sm:col-span-1">
                      <label className="block font-semibold mb-1 text-[var(--nx-text)] text-[11px] sm:text-xs">
                        Nama Pasangan (Suami / Istri)
                      </label>
                      <input
                        type="text"
                        value={spouseName}
                        onChange={(e) => setSpouseName(e.target.value)}
                        placeholder="Nama lengkap suami atau istri..."
                        className={inputFieldClass}
                      />
                    </div>

                    <div className="col-span-1">
                      <label className="block font-semibold mb-1 text-[var(--nx-text)] text-[11px] sm:text-xs">
                        Jml. Tanggungan Anak
                      </label>
                      <input
                        type="number"
                        min={0}
                        value={childrenCount}
                        onChange={(e) => setChildrenCount(e.target.value)}
                        placeholder="0"
                        className={`${inputFieldClass} font-mono nx-tabular`}
                      />
                    </div>
                  </div>
                </div>

                {/* Data Rekening Gaji */}
                <div className="p-3.5 sm:p-4 rounded-[16px] bg-[var(--nx-surface)] space-y-3 border border-[var(--nx-hairline-strong)] relative z-30">
                  <div className="flex items-center justify-between pb-1.5 border-b border-[var(--nx-hairline)]">
                    <span className="font-semibold text-[var(--nx-brand)] flex items-center gap-1.5 text-xs">
                      <CreditCard className="w-3.5 h-3.5 shrink-0" />
                      <span>Rekening Bank Penggajian (Payroll)</span>
                    </span>
                    <span className="text-[10px] text-[var(--nx-text-3)]">Wajib rekening aktif pegawai</span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div className="space-y-1">
                      <label className="block font-semibold text-[var(--nx-text)] text-[11px] sm:text-xs">
                        Nama Bank
                      </label>
                      <NativeSelect
                        id="employee-bank-name"
                        aria-label="Nama Bank Penggajian"
                        value={bankName}
                        onChange={(e) => setBankName(e.target.value)}
                        fullWidth
                        placement="auto"
                        icon={<Building2 className="w-3.5 h-3.5 text-[var(--nx-brand)]" />}
                        triggerClassName="bg-[var(--nx-field)] border border-[var(--nx-hairline)] rounded-[12px] hover:border-[var(--nx-brand)] text-xs min-h-[38px] font-semibold"
                        className="w-full"
                      >
                        <option value="Bank Syariah Indonesia (BSI)">Bank Syariah Indonesia (BSI)</option>
                        <option value="Bank Muamalat">Bank Muamalat</option>
                        <option value="Bank Muamalat Indonesia (BMI)">Bank Muamalat Indonesia (BMI)</option>
                        <option value="Bank Sumut Syariah">Bank Sumut Syariah</option>
                        <option value="Bank Rakyat Indonesia (BRI)">Bank Rakyat Indonesia (BRI)</option>
                        <option value="Bank Mandiri">Bank Mandiri</option>
                        <option value="Bank Central Asia (BCA)">Bank Central Asia (BCA)</option>
                        <option value="Bank Negara Indonesia (BNI)">Bank Negara Indonesia (BNI)</option>
                        <option value="Bank Lainnya">Bank Lainnya</option>
                      </NativeSelect>
                    </div>

                    <div className="space-y-1">
                      <label className="block font-semibold text-[var(--nx-text)] text-[11px] sm:text-xs">
                        Nomor Rekening
                      </label>
                      <input
                        type="text"
                        value={bankAccountNumber}
                        onChange={(e) => setBankAccountNumber(e.target.value.replace(/\D/g, ''))}
                        placeholder="e.g. 7182938491"
                        className={`${inputFieldClass} font-mono nx-tabular text-xs`}
                      />
                    </div>

                    <div className="space-y-1">
                      <label className="block font-semibold text-[var(--nx-text)] text-[11px] sm:text-xs">
                        Atas Nama Rekening
                      </label>
                      <input
                        type="text"
                        value={bankAccountHolder}
                        onChange={(e) => setBankAccountHolder(e.target.value)}
                        placeholder="Nama pemilik buku tabungan..."
                        className={`${inputFieldClass} text-xs`}
                      />
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* TAB 5: RIWAYAT PENDIDIKAN */}
            {activeTab === 'pendidikan' && (
              <div className="space-y-3 animate-fadeIn pb-28 sm:pb-36">
                <div className="flex items-center justify-between gap-2 pb-1.5 border-b border-[var(--nx-hairline)]">
                  <h3 className="font-semibold text-[var(--nx-brand)] flex items-center gap-1.5 text-xs">
                    <GraduationCap className="w-3.5 h-3.5 shrink-0" />
                    <span>Riwayat Pendidikan & Kualifikasi Akademik</span>
                  </h3>
                  <span className="text-[10px] text-[var(--nx-text-3)] shrink-0">Formal, Pesantren & Ma'had Aly</span>
                </div>

                {/* Data Pendidikan Terakhir */}
                <div className="p-3.5 rounded-[16px] bg-[var(--nx-surface)] space-y-2.5 border border-[var(--nx-hairline)] relative z-20">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-[var(--nx-brand)] flex items-center gap-1.5 text-xs">
                      <GraduationCap className="w-3.5 h-3.5 shrink-0" />
                      <span>Kualifikasi Pendidikan Formal / Pesantren Terakhir</span>
                    </span>
                    <span className="text-[10px] text-[var(--nx-text-2)] font-medium bg-[var(--nx-field)] border border-[var(--nx-hairline)] px-2 py-0.5 rounded-full shrink-0">
                      Jenjang Tertinggi
                    </span>
                  </div>

                  <div className="grid grid-cols-2 gap-2.5">
                    <div className="col-span-1">
                      <label className="block font-semibold mb-1 text-[var(--nx-text)] text-[11px] sm:text-xs">
                        Jenjang Pendidikan Terakhir
                      </label>
                      <NativeSelect
                        value={educationDegree}
                        onChange={(e) => {
                          const deg = e.target.value;
                          setEducationDegree(deg);
                          setEducationRecords((prev) => {
                            if (prev.length === 0) return prev;
                            return prev.map((r) => (r.is_highest ? { ...r, level: deg } : r));
                          });
                          if (!education) {
                            setEducation(`${deg}`);
                          }
                        }}
                        size="sm"
                        triggerClassName={selectTriggerClass}
                        fullWidth
                        aria-label="Jenjang Pendidikan Terakhir"
                      >
                        <option value="S1">S1 (Sarjana)</option>
                        <option value="S2">S2 (Magister)</option>
                        <option value="S3">S3 (Doktor)</option>
                        <option value="D3">D3 (Diploma Tiga)</option>
                        <option value="D4">D4 (Diploma Empat / Sarjana Terapan)</option>
                        <option value="Ma'had Aly">Ma'had Aly / Marhalah Ula / Tsaniyah</option>
                        <option value="Pondok Pesantren">Pondok Pesantren (Kulliyatul Mu'allimin / Tahfizh)</option>
                        <option value="SMA/MA/SMK">SMA / MA / SMK Sederajat</option>
                        <option value="SMP/MTs">SMP / MTs Sederajat</option>
                        <option value="SD/MI">SD / MI Sederajat</option>
                        <option value="Lainnya">Lainnya</option>
                      </NativeSelect>
                    </div>

                    <div className="col-span-1 sm:order-4">
                      <label className="block font-semibold mb-1 text-[var(--nx-text)] text-[11px] sm:text-xs">
                        Tahun Kelulusan
                      </label>
                      <input
                        type="text"
                        value={educationGradYear}
                        onChange={(e) => {
                          const val = e.target.value;
                          setEducationGradYear(val);
                          setEducationRecords((prev) =>
                            prev.map((r) => (r.is_highest ? { ...r, graduation_year: val } : r))
                          );
                        }}
                        placeholder="e.g. 2018"
                        className={`${inputFieldClass} font-mono nx-tabular`}
                      />
                    </div>

                    <div className="col-span-2 sm:col-span-1 sm:order-2">
                      <label className="block font-semibold mb-1 text-[var(--nx-text)] text-[11px] sm:text-xs">
                        Nama Sekolah / Kampus / Ma'had
                      </label>
                      <input
                        type="text"
                        value={educationInstitution}
                        onChange={(e) => {
                          const val = e.target.value;
                          setEducationInstitution(val);
                          setEducationRecords((prev) =>
                            prev.map((r) => (r.is_highest ? { ...r, institution_name: val } : r))
                          );
                        }}
                        placeholder="e.g. UIN Sumatera Utara / Universitas Al-Azhar / Ponpes Gontor"
                        className={inputFieldClass}
                      />
                    </div>

                    <div className="col-span-2 sm:col-span-1 sm:order-3">
                      <label className="block font-semibold mb-1 text-[var(--nx-text)] text-[11px] sm:text-xs">
                        Jurusan / Program Studi / Peminatan
                      </label>
                      <input
                        type="text"
                        value={educationMajor}
                        onChange={(e) => {
                          const val = e.target.value;
                          setEducationMajor(val);
                          setEducationRecords((prev) =>
                            prev.map((r) => (r.is_highest ? { ...r, major: val } : r))
                          );
                        }}
                        placeholder="e.g. Pendidikan Agama Islam / Hadits / Bahasa Arab"
                        className={inputFieldClass}
                      />
                    </div>
                  </div>
                </div>

                {/* Riwayat Pendidikan Per-Jenjang (Lengkap) */}
                <div className="p-3.5 rounded-[16px] bg-[var(--nx-surface)] space-y-2.5 border border-[var(--nx-hairline)] relative z-10">
                  <div className="flex items-center justify-between gap-2 flex-wrap pb-1.5 border-b border-[var(--nx-hairline)]">
                    <div>
                      <span className="font-semibold text-[var(--nx-brand)] flex items-center gap-1.5 text-xs">
                        <GraduationCap className="w-3.5 h-3.5 shrink-0" />
                        <span>Riwayat Pendidikan Per-Jenjang (Lengkap)</span>
                      </span>
                      <p className="text-[11px] text-[var(--nx-text-2)] mt-0.5">
                        Tambahkan rincian riwayat pendidikan secara lengkap per-jenjang (SD, SMP, SMA, Pesantren, Ma'had Aly, S1, S2, S3).
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleAddEducationRecord('S1')}
                      className="px-3.5 py-1.5 rounded-full bg-[var(--nx-brand)] hover:bg-[var(--nx-brand-hover)] text-white font-semibold text-xs flex items-center gap-1.5 cursor-pointer transition-colors"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Tambah Jenjang</span>
                    </button>
                  </div>

                  {/* Quick Add Chips when empty */}
                  {educationRecords.length === 0 && (
                    <div className="p-3.5 rounded-[14px] border border-dashed border-[var(--nx-hairline-strong)] bg-[var(--nx-field)] text-center space-y-2">
                      <p className="text-xs text-[var(--nx-text-2)]">
                        Belum ada rincian per-jenjang. Klik tombol di bawah untuk menambah jenjang secara cepat:
                      </p>
                      <div className="flex items-center justify-center gap-1.5 flex-wrap">
                        <button
                          type="button"
                          onClick={() => handleAddEducationRecord('S1')}
                          className="px-2.5 py-1 text-xs rounded-full border border-[var(--nx-hairline)] bg-[var(--nx-surface)] hover:border-[var(--nx-brand)] text-[var(--nx-text)] font-medium cursor-pointer transition-colors"
                        >
                          + Tambah S1 (Sarjana)
                        </button>
                        <button
                          type="button"
                          onClick={() => handleAddEducationRecord('Pondok Pesantren')}
                          className="px-2.5 py-1 text-xs rounded-full border border-[var(--nx-hairline)] bg-[var(--nx-surface)] hover:border-[var(--nx-brand)] text-[var(--nx-text)] font-medium cursor-pointer transition-colors"
                        >
                          + Tambah Pondok Pesantren
                        </button>
                        <button
                          type="button"
                          onClick={() => handleAddEducationRecord("Ma'had Aly")}
                          className="px-2.5 py-1 text-xs rounded-full border border-[var(--nx-hairline)] bg-[var(--nx-surface)] hover:border-[var(--nx-brand)] text-[var(--nx-text)] font-medium cursor-pointer transition-colors"
                        >
                          + Tambah Ma'had Aly
                        </button>
                        <button
                          type="button"
                          onClick={() => handleAddEducationRecord('SMA/MA/SMK')}
                          className="px-2.5 py-1 text-xs rounded-full border border-[var(--nx-hairline)] bg-[var(--nx-surface)] hover:border-[var(--nx-brand)] text-[var(--nx-text)] font-medium cursor-pointer transition-colors"
                        >
                          + Tambah SMA / MA
                        </button>
                        <button
                          type="button"
                          onClick={() => handleAddEducationRecord('SMP/MTs')}
                          className="px-2.5 py-1 text-xs rounded-full border border-[var(--nx-hairline)] bg-[var(--nx-surface)] hover:border-[var(--nx-brand)] text-[var(--nx-text)] font-medium cursor-pointer transition-colors"
                        >
                          + Tambah SMP / MTs
                        </button>
                        <button
                          type="button"
                          onClick={() => handleAddEducationRecord('SD/MI')}
                          className="px-2.5 py-1 text-xs rounded-full border border-[var(--nx-hairline)] bg-[var(--nx-surface)] hover:border-[var(--nx-brand)] text-[var(--nx-text)] font-medium cursor-pointer transition-colors"
                        >
                          + Tambah SD / MI
                        </button>
                      </div>
                    </div>
                  )}

                  {/* List of Education Records */}
                  <div className="space-y-2">
                    {educationRecords.map((record, index) => (
                      <div
                        key={record.id || index}
                        style={{ zIndex: 30 - index }}
                        className="p-3 rounded-[14px] border border-[var(--nx-hairline)] bg-[var(--nx-surface-soft)]/50 space-y-2 relative transition-all"
                      >
                        <div className="flex items-center justify-between gap-2 pb-1 border-b border-[var(--nx-hairline)]">
                          <div className="flex items-center gap-2">
                            <span className="w-5 h-5 rounded-full bg-[var(--nx-brand-soft)] text-[var(--nx-brand)] font-semibold text-[10px] nx-tabular flex items-center justify-center">
                              {index + 1}
                            </span>
                            <span className="font-semibold text-xs text-[var(--nx-text)]">
                              Jenjang: {record.level}
                            </span>
                            {record.is_highest && (
                              <span className="px-2 py-0.5 rounded-full bg-[var(--nx-surface)] border border-[var(--nx-hairline)] text-[var(--nx-text-2)] text-[10px] font-medium">
                                Pendidikan Terakhir
                              </span>
                            )}
                          </div>
                        </div>

                        <div className="grid grid-cols-2 sm:grid-cols-12 gap-2 text-xs">
                          {/* Jenjang Dropdown Native App Based */}
                          <div className="col-span-1 sm:col-span-3">
                            <label className="block font-semibold mb-1 text-[var(--nx-text-2)] text-[11px]">
                              Jenjang
                            </label>
                            <NativeSelect
                              value={record.level}
                              onChange={(e) => handleUpdateEducationRecord(record.id, { level: e.target.value })}
                              size="sm"
                              triggerClassName={selectTriggerClass}
                              fullWidth
                              aria-label={`Jenjang Pendidikan ${index + 1}`}
                            >
                              <option value="S1">S1 (Sarjana)</option>
                              <option value="S2">S2 (Magister)</option>
                              <option value="S3">S3 (Doktor)</option>
                              <option value="D3">D3 (Diploma Tiga)</option>
                              <option value="D4">D4 (Diploma Empat / Sarjana Terapan)</option>
                              <option value="Ma'had Aly">Ma'had Aly / Marhalah Ula / Tsaniyah</option>
                              <option value="Pondok Pesantren">Pondok Pesantren (Kulliyatul Mu'allimin)</option>
                              <option value="SMA/MA/SMK">SMA / MA / SMK Sederajat</option>
                              <option value="SMP/MTs">SMP / MTs Sederajat</option>
                              <option value="SD/MI">SD / MI Sederajat</option>
                              <option value="Lainnya">Lainnya</option>
                            </NativeSelect>
                          </div>

                          {/* Tahun Lulus */}
                          <div className="col-span-1 sm:col-span-2 sm:order-4">
                            <label className="block font-semibold mb-1 text-[var(--nx-text-2)] text-[11px]">
                              Tahun Lulus
                            </label>
                            <input
                              type="text"
                              value={record.graduation_year || ''}
                              onChange={(e) => handleUpdateEducationRecord(record.id, { graduation_year: e.target.value })}
                              placeholder="e.g. 2018"
                              className="w-full px-2.5 py-1.5 rounded-[12px] bg-[var(--nx-field)] border border-[var(--nx-hairline)] text-[var(--nx-text)] placeholder:text-[var(--nx-text-3)] focus:outline-none focus:border-[var(--nx-brand)] transition-colors font-mono nx-tabular text-xs"
                            />
                          </div>

                          {/* Nama Lembaga */}
                          <div className="col-span-2 sm:col-span-4 sm:order-2">
                            <label className="block font-semibold mb-1 text-[var(--nx-text-2)] text-[11px]">
                              Nama Lembaga / Sekolah / Kampus
                            </label>
                            <input
                              type="text"
                              value={record.institution_name}
                              onChange={(e) => handleUpdateEducationRecord(record.id, { institution_name: e.target.value })}
                              placeholder="e.g. UIN Sumatera Utara / Ponpes Gontor"
                              className="w-full px-2.5 py-1.5 rounded-[12px] bg-[var(--nx-field)] border border-[var(--nx-hairline)] text-[var(--nx-text)] placeholder:text-[var(--nx-text-3)] focus:outline-none focus:border-[var(--nx-brand)] transition-colors text-xs"
                            />
                          </div>

                          {/* Jurusan / Peminatan */}
                          <div className="col-span-2 sm:col-span-3 sm:order-3">
                            <label className="block font-semibold mb-1 text-[var(--nx-text-2)] text-[11px]">
                              Jurusan / Peminatan
                            </label>
                            <input
                              type="text"
                              value={record.major || ''}
                              onChange={(e) => handleUpdateEducationRecord(record.id, { major: e.target.value })}
                              placeholder="e.g. PAI / IPA / Hadits"
                              className="w-full px-2.5 py-1.5 rounded-[12px] bg-[var(--nx-field)] border border-[var(--nx-hairline)] text-[var(--nx-text)] placeholder:text-[var(--nx-text-3)] focus:outline-none focus:border-[var(--nx-brand)] transition-colors text-xs"
                            />
                          </div>

                          {/* Gelar / Catatan */}
                          <div className="col-span-2 sm:col-span-12 sm:order-5">
                            <input
                              type="text"
                              value={record.notes || ''}
                              onChange={(e) => handleUpdateEducationRecord(record.id, { notes: e.target.value })}
                              placeholder="Gelar / Sanad / Keterangan tambahan (e.g. S.Pd.I, Lulusan Terbaik, Sanad Riwayah Hafsh)"
                              className="w-full px-2.5 py-1.5 rounded-[10px] bg-[var(--nx-field)] border border-[var(--nx-hairline)] text-[11px] text-[var(--nx-text)] placeholder:text-[var(--nx-text-3)] focus:outline-none focus:border-[var(--nx-brand)] transition-colors"
                            />
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Rincian Lengkap / Textarea */}
                <div className="p-3.5 rounded-[16px] bg-[var(--nx-surface)] space-y-2 border border-[var(--nx-hairline)]">
                  <span className="font-semibold text-[var(--nx-brand)] flex items-center gap-1.5 text-xs">
                    <GraduationCap className="w-3.5 h-3.5 shrink-0" />
                    <span>Sanad Keilmuan & Rincian Ringkas Riwayat Pendidikan</span>
                  </span>

                  <div>
                    <label className="block font-semibold mb-1 text-[var(--nx-text)] text-[11px] sm:text-xs">
                      Riwayat Pendidikan (Formal / Non-Formal / Sanad Keilmuan)
                    </label>
                    <textarea
                      rows={2}
                      value={education}
                      onChange={(e) => setEducation(e.target.value)}
                      placeholder="e.g. S1 Pendidikan Agama Islam - UIN / Ma'had Aly / Pondok Modern"
                      className={inputFieldClass}
                    />
                    <p className="text-[10px] text-[var(--nx-text-3)] mt-1">
                      Isi dengan riwayat pendidikan formal, kepesantrenan, sanad Al-Qur'an/kitab, atau ma'had aly. Data ini akan ditampilkan pada profil portal pegawai, admin HR, dan Super Admin.
                    </p>
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Sticky Modal Footer Actions */}
          <div className="px-4 py-2.5 sm:px-6 sm:py-3.5 border-t border-[var(--nx-hairline)] flex items-center justify-between gap-2 shrink-0 bg-[var(--nx-surface)]">
            <div className="text-[11px] text-[var(--nx-text-2)] flex items-center gap-1 min-w-0 truncate">
              <span>Bagian aktif:</span>
              <span className="font-semibold text-[var(--nx-text)] capitalize truncate">
                {activeTab === 'pendidikan' ? 'Riwayat Pendidikan' : activeTab.replace('_', ' ')}
              </span>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={onClose}
                disabled={saving}
                className="px-4 py-1.5 sm:py-2 font-semibold bg-[var(--nx-surface-pressed)] text-[var(--nx-text)] border border-[var(--nx-hairline)] hover:bg-[var(--nx-field)] rounded-full transition-colors cursor-pointer"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-4 py-1.5 sm:px-5 sm:py-2 bg-[var(--nx-ink)] text-[var(--nx-on-ink)] font-semibold rounded-full flex items-center gap-1.5 hover:opacity-90 transition-all cursor-pointer disabled:opacity-50"
              >
                {saving ? (
                  <>
                    <div className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin" />
                    <span>Menyimpan...</span>
                  </>
                ) : (
                  <>
                    <ShieldCheck className="w-3.5 h-3.5" />
                    <span>{submitButtonText}</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>

    {/* Staff Master 5 Columns Config Modal */}
    {isStaffConfigOpen && (
      <StaffMasterConfigModal
        isOpen={isStaffConfigOpen}
        initialTab={staffConfigInitialTab}
        onClose={() => {
          setIsStaffConfigOpen(false);
          // Reload master options
          setPositionsMaster(staffMasterConfigService.getPositions());
          setPersonnelStatusesMaster(staffMasterConfigService.getPersonnelStatuses());
          setEmploymentStatusesMaster(staffMasterConfigService.getEmploymentStatuses());
        }}
      />
    )}
    </ModalPortal>
  );
};

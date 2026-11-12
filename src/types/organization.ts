export interface OrgUnitNode {
  id: string;
  name: string;
  code: string;
  employeeCount: number;
  headName: string;
  description?: string;
  memberIds?: string[];
  excludedMemberIds?: string[];
}

export interface OrgDivisionNode {
  id: string;
  name: string;
  description: string;
  headName: string;
  units: OrgUnitNode[];
}

export interface CreateUnitPayload {
  divisionId: string;
  name: string;
  code: string;
  headName: string;
  employeeCount: number;
  description?: string;
}

export interface UpdateUnitPayload {
  divisionId: string;
  unitId: string;
  name?: string;
  code?: string;
  headName?: string;
  employeeCount?: number;
  description?: string;
}

export interface CreateDivisionPayload {
  name: string;
  description: string;
  headName: string;
}

export interface UpdateDivisionPayload {
  divisionId: string;
  name?: string;
  description?: string;
  headName?: string;
}

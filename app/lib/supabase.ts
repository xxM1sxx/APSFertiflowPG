type ApiError = { message: string };

async function apiRequest<T>(path: string, options?: RequestInit): Promise<{ data: T | null; error: ApiError | null; count?: number }> {
  const response = await fetch(path, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...(options?.headers || {})
    },
    credentials: 'include'
  });

  const text = await response.text();
  let payload: any = null;
  try {
    payload = text ? JSON.parse(text) : null;
  } catch {
    payload = null;
  }

  if (!response.ok) {
    return {
      data: null,
      error: payload?.error || { message: payload?.message || text || response.statusText },
      count: payload?.count
    };
  }

  return {
    data: payload?.data ?? null,
    error: payload?.error ?? null,
    count: payload?.count
  };
}

export async function signUp(email: string, password: string, metadata?: { name?: string; phone?: string }) {
  return apiRequest<{ user: { id: string; email: string } }>('\/api\/auth\/register', {
    method: 'POST',
    body: JSON.stringify({
      email,
      password,
      name: metadata?.name,
      phone: metadata?.phone
    })
  });
}

export async function getLatestSensorReading() {
  return apiRequest<any>('\/api\/sensor-readings\/latest', {
    method: 'GET'
  });
}

export async function saveSensorReading(sensorData: {
  water_flow: number;
  pressure: number;
  ec: number;
  ultrasonic1: number;
  ultrasonic2: number;
  device_id?: string;
}) {
  return apiRequest<any>('\/api\/sensor-readings', {
    method: 'POST',
    body: JSON.stringify(sensorData)
  });
}

export async function signIn(email: string, password: string) {
  return apiRequest<{ session: { user: any } }>('\/api\/auth\/login', {
    method: 'POST',
    body: JSON.stringify({ email, password })
  });
}

export async function signOut() {
  return apiRequest<null>('\/api\/auth\/logout', {
    method: 'POST'
  });
}

export async function getSession() {
  return apiRequest<{ session: { user: any } | null }>('\/api\/auth\/session', {
    method: 'GET'
  });
}

export async function updatePassword(newPassword: string) {
  return apiRequest<null>('\/api\/auth\/password', {
    method: 'POST',
    body: JSON.stringify({ newPassword })
  });
}

export async function updateUserProfile(updates: { full_name?: string; phone?: string }) {
  return apiRequest<{ user: { id: string; email: string; user_metadata: { full_name?: string; phone?: string } } }>('\/api\/auth\/profile', {
    method: 'POST',
    body: JSON.stringify(updates)
  });
}

// Planting Phases CRUD Functions
export interface PlantingPhase {
  id?: string;
  nama_fase_tanam: string;
  kebutuhan_air?: number | null;
  target_ec?: number | null;
  jenis_irigasi: 'air' | 'air_nutrisi';
  created_at?: string;
  updated_at?: string;
}

export async function getPlantingPhases() {
  return apiRequest<PlantingPhase[]>('\/api\/planting-phases', {
    method: 'GET'
  });
}

export async function createPlantingPhase(phase: Omit<PlantingPhase, 'id' | 'created_at' | 'updated_at'>) {
  return apiRequest<PlantingPhase>('\/api\/planting-phases', {
    method: 'POST',
    body: JSON.stringify(phase)
  });
}

export async function updatePlantingPhase(id: string, updates: Partial<Omit<PlantingPhase, 'id' | 'created_at' | 'updated_at'>>) {
  return apiRequest<PlantingPhase>(`/api/planting-phases/${id}`, {
    method: 'PATCH',
    body: JSON.stringify(updates)
  });
}

export async function deletePlantingPhase(id: string) {
  return apiRequest<null>(`/api/planting-phases/${id}`, {
    method: 'DELETE'
  });
}

// Fertigation Lands Types and Functions
export interface FertigationLand {
  id: string;
  name: string;
  current_phase_id?: string | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface IrrigationSchedule {
  id: string;
  land_id?: string;
  phase_id?: string;
  time: string;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface IrrigationLog {
  id: string;
  user_id: string;
  land_name: string;
  schedule_time: string;
  irrigation_type: string;
  target_ec: number | null;
  water_plan: number | null;
  water_delivered: number | null;
  result: string;
  finish_time: string | null;
  created_at: string;
}

export type IrrigationLogSortColumn =
  | 'created_at'
  | 'land_name'
  | 'schedule_time'
  | 'irrigation_type'
  | 'target_ec'
  | 'water_plan'
  | 'water_delivered'
  | 'result'
  | 'finish_time';

// Fertigation Lands CRUD
export async function getFertigationLands() {
  return apiRequest<FertigationLand[]>('\/api\/fertigation-lands', {
    method: 'GET'
  });
}

export async function updateFertigationLand(id: string, updates: Partial<FertigationLand>) {
  return apiRequest<FertigationLand>(`/api/fertigation-lands/${id}`, {
    method: 'PATCH',
    body: JSON.stringify(updates)
  });
}

// Irrigation Schedules CRUD
export async function getIrrigationSchedules(landId?: string, phaseId?: string) {
  const params = new URLSearchParams();
  if (landId) params.set('landId', landId);
  if (phaseId) params.set('phaseId', phaseId);
  const query = params.toString() ? `?${params.toString()}` : '';
  return apiRequest<IrrigationSchedule[]>(`/api/irrigation-schedules${query}`, {
    method: 'GET'
  });
}

export async function getIrrigationSchedulesByPhase(phaseId: string) {
  return getIrrigationSchedules(undefined, phaseId);
}

export async function createIrrigationSchedule(schedule: Omit<IrrigationSchedule, 'id' | 'created_at' | 'updated_at'>) {
  return apiRequest<IrrigationSchedule>('\/api\/irrigation-schedules', {
    method: 'POST',
    body: JSON.stringify(schedule)
  });
}

export async function updateIrrigationSchedule(id: string, updates: Partial<IrrigationSchedule>) {
  return apiRequest<IrrigationSchedule>(`/api/irrigation-schedules/${id}`, {
    method: 'PATCH',
    body: JSON.stringify(updates)
  });
}

export async function deleteIrrigationSchedule(id: string) {
  return apiRequest<null>(`/api/irrigation-schedules/${id}`, {
    method: 'DELETE'
  });
}

export async function getIrrigationLogs(options?: {
  page?: number;
  pageSize?: number;
  sortBy?: IrrigationLogSortColumn;
  sortDirection?: 'asc' | 'desc';
}) {
  const page = options?.page && options.page > 0 ? options.page : 1;
  const pageSize = options?.pageSize && options.pageSize > 0 ? options.pageSize : 10;
  const sortBy: IrrigationLogSortColumn = options?.sortBy || 'created_at';
  const sortDirection = options?.sortDirection || 'desc';
  const params = new URLSearchParams({
    page: String(page),
    pageSize: String(pageSize),
    sortBy,
    sortDirection
  });

  return apiRequest<IrrigationLog[]>(`/api/irrigation-logs?${params.toString()}`, {
    method: 'GET'
  });
}

// User MQTT ID Types and Functions
export interface UserMqttId {
  id: string;
  user_id: string;
  mqtt_id: string;
  created_at: string;
  updated_at: string;
}

// Get or create MQTT ID for current user
export async function getUserMqttId(): Promise<{ data: string | null; error: any }> {
  const result = await apiRequest<{ mqtt_id: string }>('\/api\/user-mqtt-ids\/ensure', {
    method: 'POST'
  });
  return { data: result.data?.mqtt_id ?? null, error: result.error };
}

// Get MQTT ID for a specific user (admin function)
export async function getMqttIdForUser(userId: string): Promise<{ data: string | null; error: any }> {
  const result = await apiRequest<{ mqtt_id: string }>(`/api/user-mqtt-ids/${userId}`, {
    method: 'GET'
  });
  return { data: result.data?.mqtt_id ?? null, error: result.error };
}

// Regenerate MQTT ID for current user
export async function regenerateUserMqttId(): Promise<{ data: string | null; error: any }> {
  const result = await apiRequest<{ mqtt_id: string }>('\/api\/user-mqtt-ids\/regenerate', {
    method: 'POST'
  });
  return { data: result.data?.mqtt_id ?? null, error: result.error };
}

// Relay Status Interface and Functions
export interface RelayStatus {
  id?: string;
  user_id?: string;
  relay1: boolean;
  relay2: boolean;
  relay3: boolean;
  relay4: boolean;
  relay5: boolean;
  relay6: boolean;
  pump: boolean;
  updated_at?: string;
  created_at?: string;
}

export async function getRelayStatus() {
  return apiRequest<RelayStatus | null>('\/api\/valve-status', {
    method: 'GET'
  });
}

export async function upsertRelayStatus(relayStatus: Omit<RelayStatus, 'id' | 'user_id' | 'created_at' | 'updated_at'>) {
  return apiRequest<RelayStatus>('\/api\/valve-status', {
    method: 'POST',
    body: JSON.stringify(relayStatus)
  });
}

export async function createRelayStatus(relayStatus: Omit<RelayStatus, 'id' | 'user_id' | 'created_at' | 'updated_at'>) {
  return apiRequest<RelayStatus>('\/api\/valve-status\/create', {
    method: 'POST',
    body: JSON.stringify(relayStatus)
  });
}

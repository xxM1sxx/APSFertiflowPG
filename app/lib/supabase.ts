import { createClient } from '@supabase/supabase-js';

declare global {
  interface Window {
    __ENV?: Record<string, string | undefined>;
  }
}

const runtimeEnv =
  typeof window !== 'undefined' && window.__ENV ? window.__ENV : undefined;

const processEnv = (globalThis as any).process?.env as
  | Record<string, string | undefined>
  | undefined;

const supabaseUrlRaw =
  runtimeEnv?.VITE_SUPABASE_URL ||
  runtimeEnv?.SUPABASE_URL ||
  runtimeEnv?.NEXT_PUBLIC_SUPABASE_URL ||
  import.meta.env.VITE_SUPABASE_URL ||
  processEnv?.VITE_SUPABASE_URL ||
  processEnv?.SUPABASE_URL ||
  processEnv?.NEXT_PUBLIC_SUPABASE_URL;

const supabaseAnonKeyRaw =
  runtimeEnv?.VITE_SUPABASE_ANON_KEY ||
  runtimeEnv?.SUPABASE_ANON_KEY ||
  runtimeEnv?.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
  import.meta.env.VITE_SUPABASE_ANON_KEY ||
  processEnv?.VITE_SUPABASE_ANON_KEY ||
  processEnv?.SUPABASE_ANON_KEY ||
  processEnv?.NEXT_PUBLIC_SUPABASE_ANON_KEY;

const supabaseUrl = supabaseUrlRaw?.trim();
const supabaseAnonKey = supabaseAnonKeyRaw?.trim();

if (!supabaseUrl || !supabaseAnonKey) {
  throw new Error('Missing Supabase environment variables');
}

export const supabase = createClient(supabaseUrl, supabaseAnonKey);

function generateMqttId() {
  const cryptoObj = (globalThis as any).crypto as
    | { randomUUID?: () => string; getRandomValues?: (arr: Uint8Array) => Uint8Array }
    | undefined;

  if (cryptoObj?.randomUUID) {
    return cryptoObj.randomUUID();
  }

  const bytes = new Uint8Array(16);
  if (cryptoObj?.getRandomValues) {
    cryptoObj.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i++) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }

  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

export async function signUp(email: string, password: string, metadata?: { name?: string; phone?: string }) {
  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: {
      data: {
        full_name: metadata?.name,
        phone: metadata?.phone,
      }
    }
  });
  if (!error) {
    await getUserMqttId();
  }
  return { data, error };
}

export async function getLatestSensorReading() {
  const { data, error } = await supabase
    .from('sensor_readings')
    .select('*')
    .order('created_at', { ascending: false })
    .limit(1)
    .single();
  
  return { data, error };
}

/**
 * Save sensor data to database
 */
export async function saveSensorReading(sensorData: {
  water_flow: number;
  pressure: number;
  ec: number;
  ultrasonic1: number;
  ultrasonic2: number;
  device_id?: string;
}) {
  const { data: session } = await getSession();
  const userId = session?.session?.user?.id;
  
  const { data, error } = await supabase
    .from('sensor_readings')
    .insert([{
      user_id: userId,
      water_flow: sensorData.water_flow,
      pressure: sensorData.pressure,
      ec: sensorData.ec,
      ultrasonic1: sensorData.ultrasonic1,
      ultrasonic2: sensorData.ultrasonic2,
      mqtt_client_id: sensorData.device_id || 'esp32-default',
      created_at: new Date().toISOString()
    }]);
  
  return { data, error };
}

export async function signIn(email: string, password: string) {
  const { data, error } = await supabase.auth.signInWithPassword({
    email,
    password,
  });
  if (!error) {
    await getUserMqttId();
  }
  return { data, error };
}

export async function signOut() {
  const { error } = await supabase.auth.signOut();
  return { error };
}

export async function getSession() {
  const { data, error } = await supabase.auth.getSession();
  return { data, error };
}

export async function updatePassword(newPassword: string) {
  const { data, error } = await supabase.auth.updateUser({
    password: newPassword
  });
  return { data, error };
}

export async function updateUserProfile(updates: { full_name?: string; phone?: string }) {
  const { data, error } = await supabase.auth.updateUser({
    data: updates
  });
  return { data, error };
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
  const { data, error } = await supabase
    .from('planting_phases')
    .select('*')
    .order('created_at', { ascending: false });
  return { data, error };
}

export async function createPlantingPhase(phase: Omit<PlantingPhase, 'id' | 'created_at' | 'updated_at'>) {
  const { data, error } = await supabase
    .from('planting_phases')
    .insert([phase])
    .select()
    .single();
  return { data, error };
}

export async function updatePlantingPhase(id: string, updates: Partial<Omit<PlantingPhase, 'id' | 'created_at' | 'updated_at'>>) {
  const { data, error } = await supabase
    .from('planting_phases')
    .update(updates)
    .eq('id', id)
    .select()
    .single();
  return { data, error };
}

export async function deletePlantingPhase(id: string) {
  const { data, error } = await supabase
    .from('planting_phases')
    .delete()
    .eq('id', id);
  return { data, error };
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
  const { data, error } = await supabase
    .from('fertigation_lands')
    .select(`
      *,
      planting_phases (
        id,
        nama_fase_tanam,
        kebutuhan_air,
        target_ec
      )
    `)
    .order('name');
  return { data, error };
}

export async function updateFertigationLand(id: string, updates: Partial<FertigationLand>) {
  const { data, error } = await supabase
    .from('fertigation_lands')
    .update(updates)
    .eq('id', id)
    .select();
  return { data, error };
}

// Irrigation Schedules CRUD
export async function getIrrigationSchedules(landId?: string, phaseId?: string) {
  let query = supabase
    .from('irrigation_schedules')
    .select('*');
  
  if (landId) {
    query = query.eq('land_id', landId);
  }
  
  if (phaseId) {
    query = query.eq('phase_id', phaseId);
  }
  
  const { data, error } = await query.order('time');
  return { data, error };
}

export async function getIrrigationSchedulesByPhase(phaseId: string) {
  const { data, error } = await supabase
    .from('irrigation_schedules')
    .select('*')
    .eq('phase_id', phaseId)
    .order('time');
  return { data, error };
}

export async function createIrrigationSchedule(schedule: Omit<IrrigationSchedule, 'id' | 'created_at' | 'updated_at'>) {
  const { data, error } = await supabase
    .from('irrigation_schedules')
    .insert(schedule)
    .select();
  return { data, error };
}

export async function updateIrrigationSchedule(id: string, updates: Partial<IrrigationSchedule>) {
  const { data, error } = await supabase
    .from('irrigation_schedules')
    .update(updates)
    .eq('id', id)
    .select();
  return { data, error };
}

export async function deleteIrrigationSchedule(id: string) {
  const { data, error } = await supabase
    .from('irrigation_schedules')
    .delete()
    .eq('id', id);
  return { data, error };
}

export async function getIrrigationLogs(options?: {
  page?: number;
  pageSize?: number;
  sortBy?: IrrigationLogSortColumn;
  sortDirection?: 'asc' | 'desc';
}) {
  const { data: { user } } = await supabase.auth.getUser();

  if (!user) {
    return { data: null, count: 0, error: new Error('User not authenticated') };
  }

  const page = options?.page && options.page > 0 ? options.page : 1;
  const pageSize = options?.pageSize && options.pageSize > 0 ? options.pageSize : 10;
  const sortBy: IrrigationLogSortColumn = options?.sortBy || 'created_at';
  const sortDirection = options?.sortDirection || 'desc';

  const from = (page - 1) * pageSize;
  const to = from + pageSize - 1;

  const { data, error, count } = await supabase
    .from('irrigation_logs')
    .select('*', { count: 'exact' })
    .eq('user_id', user.id)
    .order(sortBy, { ascending: sortDirection === 'asc' })
    .range(from, to);

  return { data, count: count ?? 0, error };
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
  try {
    // Get current user
    const { data: { user }, error: userError } = await supabase.auth.getUser();
    
    if (userError || !user) {
      return { data: null, error: userError || new Error('User not authenticated') };
    }

    // Check if user already has an MQTT ID
    const { data: existingMqttId, error: fetchError } = await supabase
      .from('user_mqtt_ids')
      .select('mqtt_id')
      .eq('user_id', user.id)
      .single();

    if (fetchError && fetchError.code !== 'PGRST116') { // PGRST116 = no rows returned
      return { data: null, error: fetchError };
    }

    // If MQTT ID exists, return it
    if (existingMqttId) {
      return { data: existingMqttId.mqtt_id, error: null };
    }

    let mqttId: string | null = null;
    const { data: rpcMqttId, error: generateError } = await supabase.rpc('generate_unique_mqtt_id');
    if (!generateError && rpcMqttId) {
      mqttId = rpcMqttId;
    } else {
      mqttId = generateMqttId();
    }

    const { data: insertedData, error: insertError } = await supabase
      .from('user_mqtt_ids')
      .upsert(
        {
          user_id: user.id,
          mqtt_id: mqttId,
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'user_id' }
      )
      .select('mqtt_id')
      .single();

    if (insertError) {
      return { data: null, error: insertError };
    }

    return { data: insertedData.mqtt_id, error: null };
  } catch (error) {
    return { data: null, error };
  }
}

// Get MQTT ID for a specific user (admin function)
export async function getMqttIdForUser(userId: string): Promise<{ data: string | null; error: any }> {
  const { data, error } = await supabase
    .from('user_mqtt_ids')
    .select('mqtt_id')
    .eq('user_id', userId)
    .single();

  if (error && error.code !== 'PGRST116') {
    return { data: null, error };
  }

  return { data: data?.mqtt_id || null, error: null };
}

// Regenerate MQTT ID for current user
export async function regenerateUserMqttId(): Promise<{ data: string | null; error: any }> {
  try {
    // Get current user
    const { data: { user }, error: userError } = await supabase.auth.getUser();
    
    if (userError || !user) {
      return { data: null, error: userError || new Error('User not authenticated') };
    }

    // Generate new MQTT ID
    const { data: newMqttId, error: generateError } = await supabase
      .rpc('generate_unique_mqtt_id');

    if (generateError) {
      return { data: null, error: generateError };
    }

    // Update or insert MQTT ID
    const { data: upsertedData, error: upsertError } = await supabase
      .from('user_mqtt_ids')
      .upsert({
        user_id: user.id,
        mqtt_id: newMqttId,
        updated_at: new Date().toISOString()
      })
      .select('mqtt_id')
      .single();

    if (upsertError) {
      return { data: null, error: upsertError };
    }

    return { data: upsertedData.mqtt_id, error: null };
  } catch (error) {
    return { data: null, error };
  }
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
  const { data: { user } } = await supabase.auth.getUser();
  
  if (!user) {
    return { data: null, error: new Error('User not authenticated') };
  }
  
  const { data, error } = await supabase
    .from('valve_status')
    .select('*')
    .eq('user_id', user.id)
    .single();
  
  // Treat "no rows" as null data rather than error
  if (error && (error as any).code === 'PGRST116') {
    return { data: null, error: null };
  }
  
  return { data, error };
}

export async function upsertRelayStatus(relayStatus: Omit<RelayStatus, 'id' | 'user_id' | 'created_at' | 'updated_at'>) {
  const { data: { user } } = await supabase.auth.getUser();
  
  if (!user) {
    return { data: null, error: new Error('User not authenticated') };
  }
  
  const { data, error } = await supabase
    .from('valve_status')
    .upsert(
      {
        user_id: user.id,
        ...relayStatus,
        updated_at: new Date().toISOString()
      },
      { onConflict: 'user_id' }
    )
    .select()
    .single();
  
  return { data, error };
}

export async function createRelayStatus(relayStatus: Omit<RelayStatus, 'id' | 'user_id' | 'created_at' | 'updated_at'>) {
  const { data: { user } } = await supabase.auth.getUser();
  
  if (!user) {
    return { data: null, error: new Error('User not authenticated') };
  }

  const { data, error } = await supabase
    .from('valve_status')
    .insert([{
      user_id: user.id,
      ...relayStatus
    }])
    .select()
    .single();
  
  return { data, error };
}

import React, { useEffect, useRef, useState } from 'react';
import Gauge from '../components/Gauge';
import Tank from '../components/Tank';
import { useNavigate } from 'react-router';
import { getSession, signOut, supabase, updatePassword, updateUserProfile, getPlantingPhases, createPlantingPhase, updatePlantingPhase, deletePlantingPhase, getFertigationLands, updateFertigationLand, getIrrigationSchedules, createIrrigationSchedule, updateIrrigationSchedule, deleteIrrigationSchedule, getIrrigationSchedulesByPhase, getRelayStatus, upsertRelayStatus, saveSensorReading, getLatestSensorReading, getIrrigationLogs, type RelayStatus } from '../lib/supabase';
import type { PlantingPhase, FertigationLand, IrrigationSchedule, IrrigationLog, IrrigationLogSortColumn } from '../lib/supabase';
import { subscribeTopic, unsubscribeTopic, publish, mqttTopics, sendIrrigationConfig, sendMultipleIrrigationConfigs, type IrrigationConfig } from '../lib/mqtt';
import MqttManager from '../lib/mqttManager';
import '../styles/auth.scss';


export default function Dashboard() {
  const [loading, setLoading] = useState(true);
  const [logoutLoading, setLogoutLoading] = useState(false);
  const [activeMenu, setActiveMenu] = useState('dashboard');
  const [user, setUser] = useState<any>(null);
  const [mqttConnected, setMqttConnected] = useState(false);
  const [mqttStatus, setMqttStatus] = useState('Belum terhubung');
  const [userProfile, setUserProfile] = useState({
    full_name: '',
    phone: '',
    email: ''
  });
  const [passwordForm, setPasswordForm] = useState({
    currentPassword: '',
    newPassword: '',
    confirmPassword: ''
  });
  const [updateMessage, setUpdateMessage] = useState('');
  const [isUpdating, setIsUpdating] = useState(false);
  const [isProfileEditing, setIsProfileEditing] = useState(false);
  const [profileDraft, setProfileDraft] = useState({ full_name: '', phone: '' });
  const [isPasswordEditing, setIsPasswordEditing] = useState(false);
  const navigate = useNavigate();

  useEffect(() => {
    if (isProfileEditing) return;
    setProfileDraft({
      full_name: userProfile.full_name,
      phone: userProfile.phone,
    });
  }, [isProfileEditing, userProfile.full_name, userProfile.phone]);

  // Relay states for controlling valves and pump
  const [relayStates, setRelayStates] = useState({
    valve1: false,
    valve2: false,
    valve3: false,
    valve4: false,
    valve5: false,
    pump: false
  });

  // Pending states - for UI feedback while waiting for ESP32 response
  const [pendingStates, setPendingStates] = useState({
    valve1: false,
    valve2: false,
    valve3: false,
    valve4: false,
    valve5: false,
    pump: false
  });


  // VFD frequency state for pump control
  const [pumpFrequency, setPumpFrequency] = useState(50); // Default 50 Hz
  const [pumpFrequencyPending, setPumpFrequencyPending] = useState(false);
  const [pumpFrequencyTarget, setPumpFrequencyTarget] = useState<number | null>(null);
  const [pumpFrequencyDirty, setPumpFrequencyDirty] = useState(false);
  const pumpFrequencyPendingRef = useRef(false);
  const pumpFrequencyTargetRef = useRef<number | null>(null);

  useEffect(() => {
    pumpFrequencyPendingRef.current = pumpFrequencyPending;
  }, [pumpFrequencyPending]);

  useEffect(() => {
    pumpFrequencyTargetRef.current = pumpFrequencyTarget;
  }, [pumpFrequencyTarget]);
  
  // Sensor data state
  const [sensorData, setSensorData] = useState({
    waterFlow: 0,      // L/min
    pressure: 0,       // Bar
    ec: 0,             // μs/cm
    nutrisiPercent: 0, // %
    airPercent: 0,     // %
    ultrasonic1Cm: 0,  // cm
    ultrasonic2Cm: 0   // cm
  });
  const [modeAuto, setModeAuto] = useState(false);
  const [modePending, setModePending] = useState(false);

  const [pressureDemoValue, setPressureDemoValue] = useState(0);
  const [waterFlowDemoValue, setWaterFlowDemoValue] = useState(0);
  const [ecDemoValue, setEcDemoValue] = useState(0);
  const [ultrasonic1DemoValue, setUltrasonic1DemoValue] = useState(0);
  const [ultrasonic2DemoValue, setUltrasonic2DemoValue] = useState(0);

  // Planting phases states
  const [plantingPhases, setPlantingPhases] = useState<PlantingPhase[]>([]);
  const [phaseForm, setPhaseForm] = useState({
    nama_fase_tanam: '',
    kebutuhan_air: '',
    target_ec: '',
    jenis_irigasi: 'air_nutrisi' as 'air' | 'air_nutrisi'
  });
  const [editingPhase, setEditingPhase] = useState<PlantingPhase | null>(null);
  const [isPhaseLoading, setIsPhaseLoading] = useState(false);
  const [phaseMessage, setPhaseMessage] = useState('');

  // Fertigation management states
  const [fertigationLands, setFertigationLands] = useState<FertigationLand[]>([]);
  const [irrigationSchedules, setIrrigationSchedules] = useState<IrrigationSchedule[]>([]);
  const [fertigationLoading, setFertigationLoading] = useState(false);
  const [showScheduleForm, setShowScheduleForm] = useState<string | null>(null);
  const [scheduleForm, setScheduleForm] = useState({ time: '08:00' });

  // Phase irrigation schedule states
  const [phaseIrrigationSchedules, setPhaseIrrigationSchedules] = useState<IrrigationSchedule[]>([]);
  const [selectedPhaseForSchedule, setSelectedPhaseForSchedule] = useState<string | null>(null);
  const [phaseScheduleForm, setPhaseScheduleForm] = useState({ time: '08:00' });
  const [isPhaseScheduleLoading, setIsPhaseScheduleLoading] = useState(false);
  const [phaseScheduleError, setPhaseScheduleError] = useState('');

  // Fertigation management phase schedules
  const [fertigationPhaseSchedules, setFertigationPhaseSchedules] = useState<{[phaseId: string]: IrrigationSchedule[]}>({});

  const [scheduleSendPending, setScheduleSendPending] = useState(false);
  const [scheduleSendMessage, setScheduleSendMessage] = useState('');
  const [configSaveMessage, setConfigSaveMessage] = useState('');
  const [sidebarOpen, setSidebarOpen] = useState(true);

  const [irrigationLogs, setIrrigationLogs] = useState<IrrigationLog[]>([]);
  const [irrigationLogsLoading, setIrrigationLogsLoading] = useState(false);
  const [irrigationLogsError, setIrrigationLogsError] = useState('');
  const [irrigationLogsPage, setIrrigationLogsPage] = useState(1);
  const [irrigationLogsPageSize, setIrrigationLogsPageSize] = useState(10);
  const [irrigationLogsTotal, setIrrigationLogsTotal] = useState(0);
  const [irrigationLogsSortBy, setIrrigationLogsSortBy] = useState<IrrigationLogSortColumn>('created_at');
  const [irrigationLogsSortDir, setIrrigationLogsSortDir] = useState<'asc' | 'desc'>('desc');
  const [irrigationLogsRealtimeTick, setIrrigationLogsRealtimeTick] = useState(0);
  const irrigationLogsLoadingRef = useRef(false);
  const irrigationLogsPageRef = useRef(1);
  const irrigationLogsPageSizeRef = useRef(10);
  const irrigationLogsSortByRef = useRef<IrrigationLogSortColumn>('created_at');
  const irrigationLogsSortDirRef = useRef<'asc' | 'desc'>('desc');

  useEffect(() => {
    irrigationLogsLoadingRef.current = irrigationLogsLoading;
  }, [irrigationLogsLoading]);

  useEffect(() => {
    irrigationLogsPageRef.current = irrigationLogsPage;
  }, [irrigationLogsPage]);

  useEffect(() => {
    irrigationLogsPageSizeRef.current = irrigationLogsPageSize;
  }, [irrigationLogsPageSize]);

  useEffect(() => {
    irrigationLogsSortByRef.current = irrigationLogsSortBy;
  }, [irrigationLogsSortBy]);

  useEffect(() => {
    irrigationLogsSortDirRef.current = irrigationLogsSortDir;
  }, [irrigationLogsSortDir]);

  // Map UI controls to relay numbers
  const relayMapping = {
    valve1: 1, // Nutrisi
    valve2: 2, // Air
    valve3: 3, // Lahan 1
    valve4: 4, // Lahan 2
    valve5: 5, // Lahan 3
    pump: 6    // Pompa
  };

  const toggleRelay = (relayName: keyof typeof relayStates) => {
    // Set pending state to show loading/waiting state
    const newState = !relayStates[relayName];
    setPendingStates(prev => ({
      ...prev,
      [relayName]: true
    }));
    
    // Publish to MQTT - don't change actual relay state yet
    const relayNumber = relayMapping[relayName];
    const action = newState ? "open" : "close";
    const message = { valve: relayNumber, action: action };
    
    console.log(`Publishing control message for ${relayName}:`, message);
    publish(mqttTopics.control, message);
  };

  // Handler untuk menerima data sensor dari MQTT
  const handleSensorData = async (message: string) => {
    console.log('📡 Raw MQTT message received:', message);
    
    try {
      // Clean up the message before parsing
      // Remove any extra spaces, newlines, or special characters that might cause parsing issues
      let cleanMessage = message.trim();
      
      // Try to handle the case where the message might be a string representation of an object
      if (cleanMessage.startsWith("{ ") && cleanMessage.endsWith(" }")) {
        // Convert the string representation to a proper JSON string
        cleanMessage = cleanMessage.replace(/(['"])?([a-zA-Z0-9_]+)(['"])?:/g, '"$2":');
        // Replace single quotes with double quotes for JSON compatibility
        cleanMessage = cleanMessage.replace(/'/g, '"');
      }
      
      console.log('🧹 Cleaned message:', cleanMessage);
      const data = JSON.parse(cleanMessage);
      console.log('📊 Parsed sensor data:', data);
      console.log('🔍 Data keys:', Object.keys(data));

      const toFiniteNumber = (v: any) => {
        const n = typeof v === 'string' ? Number(v) : v;
        return typeof n === 'number' && Number.isFinite(n) ? n : 0;
      };
      const clampPercent = (v: any) => Math.max(0, Math.min(100, Math.round(toFiniteNumber(v))));
      const calcPercentFromCm = (cm: number, emptyCm: number, fullCm: number) =>
        clampPercent(((emptyCm - cm) * 100) / (emptyCm - fullCm));
      const NUTRI_TANK_EMPTY_CM = 120;
      const NUTRI_TANK_FULL_CM = 25;
      const WATER_TANK_EMPTY_CM = 120;
      const WATER_TANK_FULL_CM = 25;
      const ultrasonic1Cm = toFiniteNumber(data.ultrasonic1 ?? data.ultrasonic_1 ?? 0);
      const ultrasonic2Cm = toFiniteNumber(data.ultrasonic2 ?? data.ultrasonic_2 ?? 0);
      const nutrisiPercentRaw = data.nutrisiPercent ?? data.nutrisi_percent;
      const airPercentRaw = data.airPercent ?? data.air_percent;
      const nutrisiPercent =
        nutrisiPercentRaw !== undefined && nutrisiPercentRaw !== null
          ? clampPercent(nutrisiPercentRaw)
          : calcPercentFromCm(ultrasonic1Cm, NUTRI_TANK_EMPTY_CM, NUTRI_TANK_FULL_CM);
      const airPercent =
        airPercentRaw !== undefined && airPercentRaw !== null
          ? clampPercent(airPercentRaw)
          : calcPercentFromCm(ultrasonic2Cm, WATER_TANK_EMPTY_CM, WATER_TANK_FULL_CM);
      
      // Log each sensor value individually
      console.log('💧 Water Flow:', data.waterFlow || data.water_flow, 'L/min');
      console.log('🌊 Pressure:', data.pressure, 'Bar');
      console.log('⚡ EC:', data.ec || data.conductivity, 'μs/cm');
      console.log('📏 Ultrasonic 1:', ultrasonic1Cm, 'cm');
      console.log('📐 Ultrasonic 2:', ultrasonic2Cm, 'cm');
      console.log('🧪 Nutrisi Percent:', nutrisiPercent, '%');
      console.log('💧 Air Percent:', airPercent, '%');
      console.log('🏷️ Device ID:', data.deviceId || data.device_id || 'Not specified');
      
      // Update sensor data state dengan data yang diterima
      setSensorData({
        waterFlow: data.waterFlow || data.water_flow || 0,
        pressure: data.pressure || 0,
        ec: data.ec || data.conductivity || 0,
        nutrisiPercent,
        airPercent,
        ultrasonic1Cm,
        ultrasonic2Cm
      });

      // Save sensor data to database
      try {
        const { error } = await saveSensorReading({
          water_flow: data.waterFlow || data.water_flow || 0,
          pressure: data.pressure || 0,
          ec: data.ec || data.conductivity || 0,
          ultrasonic1: nutrisiPercent,
          ultrasonic2: airPercent,
          device_id: data.deviceId || 'esp32-default'
        });
        
        if (error) {
          console.error('Error saving sensor data:', error);
        } else {
          console.log('Sensor data saved successfully');
        }
      } catch (saveError) {
        console.error('Error saving sensor data to database:', saveError);
      }
    } catch (error) {
      console.error('Error parsing sensor data:', error);
      // Log the problematic message for debugging
      console.log('Problematic message:', message);
    }
  };

  // Load latest sensor data from database
  const loadLatestSensorData = async () => {
    try {
      console.log('📊 Loading latest sensor data from database...');
      const { data, error } = await getLatestSensorReading();
      
      if (error) {
        console.error('❌ Error loading latest sensor data:', error);
        return;
      }
      
      if (data) {
        console.log('✅ Loaded latest sensor data from database:', data);
        setSensorData({
          waterFlow: data.water_flow || 0,
          pressure: data.pressure || 0,
          ec: data.ec || 0,
          nutrisiPercent: data.ultrasonic1 || 0,
          airPercent: data.ultrasonic2 || 0,
          ultrasonic1Cm: 0,
          ultrasonic2Cm: 0
        });
      } else {
        console.log('ℹ️ No sensor data found in database, using default values');
      }
    } catch (error) {
      console.error('❌ Error loading latest sensor data:', error);
    }
  };

  useEffect(() => {
    const id = setInterval(() => {
      loadLatestSensorData();
    }, 5000);
    return () => clearInterval(id);
  }, []);

  // Handle relay status messages from ESP32
  const handleRelayStatus = async (message: string) => {
    console.log('🔄 handleRelayStatus called with message:', message);
    try {
      const relayData = JSON.parse(message);
      console.log('✅ Parsed relay data:', relayData);
      
      // Map relay data to our state format - handle both relay and valve formats
      const relayStatus: Omit<RelayStatus, 'id' | 'user_id' | 'created_at' | 'updated_at'> = {
        relay1: relayData.relay1 === 'on' || relayData.valve1 === 'open',
        relay2: relayData.relay2 === 'on' || relayData.valve2 === 'open',
        relay3: relayData.relay3 === 'on' || relayData.valve3 === 'open',
        relay4: relayData.relay4 === 'on' || relayData.valve4 === 'open',
        relay5: relayData.relay5 === 'on' || relayData.valve5 === 'open',
        relay6: relayData.relay6 === 'on' || relayData.pump === 'on',
        pump: relayData.relay6 === 'on' || relayData.pump === 'on' // relay6 is the pump
      };
      
      console.log('🔄 Mapped relay status:', relayStatus);
      
      // Update local state
      const newRelayStates = {
        valve1: relayStatus.relay1, // Nutrisi
        valve2: relayStatus.relay2, // Air
        valve3: relayStatus.relay3, // Lahan 1
        valve4: relayStatus.relay4, // Lahan 2
        valve5: relayStatus.relay5, // Lahan 3
        pump: relayStatus.pump      // Pompa
      };
      
      console.log('🔄 Setting new relay states:', newRelayStates);
      setRelayStates(newRelayStates);
      setPendingStates({
        valve1: false,
        valve2: false,
        valve3: false,
        valve4: false,
        valve5: false,
        pump: false
      });
      if (typeof relayData.mode === 'string') {
        const m = relayData.mode.toLowerCase();
        const auto = m === 'auto';
        setModeAuto(auto);
        setModePending(false);
      }

      const maybeFreq =
        relayData?.vfdHz ??
        relayData?.vfdFrequencyHz ??
        relayData?.vfdFrequency ??
        relayData?.pumpFrequency ??
        relayData?.frequency;
      const parsedFreq = typeof maybeFreq === 'string' ? Number(maybeFreq) : maybeFreq;
      if (typeof parsedFreq === 'number' && Number.isFinite(parsedFreq)) {
        const clamped = Math.max(0, Math.min(50, Math.round(parsedFreq)));
        const pending = pumpFrequencyPendingRef.current;
        const target = pumpFrequencyTargetRef.current;

        if (pending && target !== null && Math.abs(clamped - target) > 1) {
          setPumpFrequencyDirty(false);
        } else {
          setPumpFrequency(clamped);

          const shouldClearPending = target === null || Math.abs(clamped - target) <= 1;
          if (shouldClearPending) {
            setPumpFrequencyPending(false);
            setPumpFrequencyTarget(null);
          }
        }
        setPumpFrequencyDirty(false);
      }
      
      // Save to database
      const { error } = await upsertRelayStatus(relayStatus);
      if (error) {
        console.error('❌ Error saving relay status to database:', error);
      } else {
        console.log('✅ Relay status saved to database successfully');
      }
    } catch (error) {
      console.error('❌ Error parsing relay status message:', error, 'Raw message:', message);
    }
  };

  const toggleSystemMode = (toAuto: boolean) => {
    setModePending(true);
    const msg = { mode: toAuto ? 'auto' : 'manual' };
    publish(mqttTopics.control, msg);
  };

  const handleControlFeedback = async (message: string) => {
    try {
      const feedback = JSON.parse(message);
      const valveNum: number = Number(feedback.valve);
      const action: string = String(feedback.action || '').toLowerCase();
      const status: string = String(feedback.status || '').toLowerCase();

      const key: keyof typeof relayStates = valveNum === 6 ? 'pump' : (`valve${valveNum}` as keyof typeof relayStates);

      if (!(key in relayStates)) return;

      if (status === 'success') {
        // rely on system topic to update actual state
      }

      setPendingStates(prev => ({ ...prev, [key]: false }));
    } catch (error) {
      console.error('❌ Error parsing control feedback message:', error, 'Raw message:', message);
    }
  };

  // Load relay states from database on initialization
  const loadRelayStates = async () => {
    try {
      const { data, error } = await getRelayStatus();
      if (error) {
        console.error('❌ Error loading relay status from database:', error);
        // Initialize with default OFF states if no data exists
        console.log('🔄 Initializing with default relay states (all OFF)');
        setRelayStates({
          valve1: false,
          valve2: false,
          valve3: false,
          valve4: false,
          valve5: false,
          pump: false
        });
        return;
      }
      
      if (data) {
        const loadedStates = {
          valve1: data.relay1,
          valve2: data.relay2,
          valve3: data.relay3,
          valve4: data.relay4,
          valve5: data.relay5,
          pump: data.pump
        };
        setRelayStates(loadedStates);
        console.log('✅ Relay states loaded from database:', loadedStates);
      } else {
        // No data found, initialize with default OFF states
        console.log('🔄 No relay status found in database, initializing with default states (all OFF)');
        setRelayStates({
          valve1: false,
          valve2: false,
          valve3: false,
          valve4: false,
          valve5: false,
          pump: false
        });
      }
    } catch (error) {
      console.error('❌ Error loading relay states:', error);
      // Fallback to default states
      setRelayStates({
        valve1: false,
        valve2: false,
        valve3: false,
        valve4: false,
        valve5: false,
        pump: false
      });
    }
  };

  useEffect(() => {
    const mqttManager = MqttManager.getInstance();
    let connectionCleanup: (() => void) | null = null;

    const checkSession = async () => {
      try {
        const { data: session } = await getSession();
        if (!session.session) {
          navigate('/');
        } else {
          setUser(session.session.user);
          setUserProfile({
            full_name: session.session.user.user_metadata?.full_name || '',
            phone: session.session.user.user_metadata?.phone || '',
            email: session.session.user.email || ''
          });
          
          console.log('👤 User logged in:', session.session.user.id);
          console.log('📡 Setting up MQTT with user ID:', session.session.user.id);
          
          // Load planting phases data
          loadPlantingPhases();
          // Load fertigation data
          loadFertigationData();
          // Load relay states from database
          loadRelayStates();
          // Load latest sensor data from database (await to ensure dashboard shows freshest values)
          await loadLatestSensorData();
          
          // Setup MQTT connection with manager
          setMqttStatus('Menghubungkan...');
          
          // Listen to connection status changes
          connectionCleanup = mqttManager.onConnectionChange((connected) => {
            setMqttConnected(connected);
            if (connected) {
              setMqttStatus('Terhubung ke MQTT broker');
              console.log('MQTT connected successfully');
              
          // Subscribe ke topik relay status
          console.log('Subscribing to silagung/system topic...');
          subscribeTopic('silagung/system', handleRelayStatus);
          
          // Subscribe ke feedback kontrol
          console.log('Subscribing to silagung/control/feedback topic...');
          subscribeTopic(mqttTopics.feedback, handleControlFeedback);

          // Subscribe ke ACK konfigurasi irigasi
          console.log('Subscribing to silagung/irrigation/ack topic...');
          subscribeTopic(mqttTopics.irrigationAck, handleIrrigationAck);
              
              console.log('All MQTT subscriptions completed');
            } else {
              setMqttStatus('Koneksi MQTT terputus');
              console.log('MQTT connection lost');
            }
          });

          // Attempt connection
          mqttManager.connect().catch((mqttError) => {
            console.error('MQTT connection error:', mqttError);
            setMqttStatus(`Gagal terhubung ke MQTT broker: ${mqttError?.message || 'Unknown error'}`);
          });
        }
      } catch (error) {
        console.error('Session check error:', error);
        navigate('/');
      } finally {
        // Pastikan loading selalu di-set ke false
        setLoading(false);
      }
    };
    checkSession();
    
    // Cleanup: Putuskan koneksi MQTT saat komponen unmount
    return () => {
      unsubscribeTopic('silagung/system');
      unsubscribeTopic(mqttTopics.irrigationAck);
      if (connectionCleanup) {
        connectionCleanup();
      }
      mqttManager.disconnect();
    };
  }, [navigate]);

  useEffect(() => {
    if (!pumpFrequencyDirty) return;
    const t = setTimeout(() => {
      publish(mqttTopics.control, { vfdHz: pumpFrequency });
      setPumpFrequencyDirty(false);
    }, 250);
    return () => clearTimeout(t);
  }, [pumpFrequency, pumpFrequencyDirty]);

  useEffect(() => {
    const id = setInterval(() => {
      const pressure = Math.round(Math.random() * 100) / 10; // 0..10
      const flow = Math.round(Math.random() * 1000) / 10; // 0..100
      const ec = Math.round(Math.random() * 3500);
      const u1 = Math.round(Math.random() * 100); // 0..100 cm
      const u2 = Math.round(Math.random() * 100); // 0..100 cm
      setPressureDemoValue(pressure);
      setWaterFlowDemoValue(flow);
      setEcDemoValue(ec);
      setUltrasonic1DemoValue(u1);
      setUltrasonic2DemoValue(u2);
    }, 1500);
    return () => clearInterval(id);
  }, []);

  const requestPumpFrequency = (value: number) => {
    const v = Math.max(0, Math.min(50, Math.round(value)));
    setPumpFrequency(v);
    setPumpFrequencyTarget(v);
    setPumpFrequencyPending(true);
    setPumpFrequencyDirty(true);
  };

  useEffect(() => {
    if (!pumpFrequencyPending || pumpFrequencyTarget === null) return;
    const t = setTimeout(() => {
      setPumpFrequencyPending(false);
      setPumpFrequencyTarget(null);
    }, 1500);
    return () => clearTimeout(t);
  }, [pumpFrequencyPending, pumpFrequencyTarget]);

  useEffect(() => {
    if (phaseScheduleError) {
      const t = setTimeout(() => setPhaseScheduleError(''), 4000);
      return () => clearTimeout(t);
    }
  }, [phaseScheduleError]);

  useEffect(() => {
    if (activeMenu === 'analytics') {
      loadFertigationData();
    }
  }, [activeMenu]);

  useEffect(() => {
    if (activeMenu === 'log') {
      loadIrrigationLogs();
    }
  }, [activeMenu, irrigationLogsPage, irrigationLogsPageSize, irrigationLogsSortBy, irrigationLogsSortDir, irrigationLogsRealtimeTick]);

  useEffect(() => {
    if (activeMenu !== 'log') return;
    if (!user?.id) return;

    let refreshTimer: ReturnType<typeof setTimeout> | null = null;

    const channel = supabase
      .channel(`irrigation_logs_realtime_${user.id}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'irrigation_logs',
          filter: `user_id=eq.${user.id}`,
        },
        (payload: any) => {
          if (payload?.eventType === 'INSERT' && payload?.new?.id) {
            const inserted = payload.new as IrrigationLog;
            const page = irrigationLogsPageRef.current;
            const pageSize = irrigationLogsPageSizeRef.current;
            const sortBy = irrigationLogsSortByRef.current;
            const sortDir = irrigationLogsSortDirRef.current;

            if (page === 1 && sortBy === 'created_at' && sortDir === 'desc') {
              setIrrigationLogs((prev) => {
                if (prev.some((row) => row.id === inserted.id)) return prev;
                return [inserted, ...prev].slice(0, pageSize);
              });
              setIrrigationLogsTotal((prev) => prev + 1);
              return;
            }
          }

          if (refreshTimer) clearTimeout(refreshTimer);
          refreshTimer = setTimeout(() => {
            setIrrigationLogsRealtimeTick((v) => v + 1);
          }, 300);
        }
      )
      .subscribe();

    return () => {
      if (refreshTimer) clearTimeout(refreshTimer);
      supabase.removeChannel(channel);
    };
  }, [activeMenu, user?.id]);



  const handleSignOut = async () => {
    setLogoutLoading(true);
    try {
      await signOut();
      navigate('/');
    } catch (error) {
      console.error('Error during logout:', error);
    } finally {
      setLogoutLoading(false);
    }
  };

  const handleUpdateProfile = async (profile?: { full_name: string; phone: string }) => {
    setIsUpdating(true);
    setUpdateMessage('');
    
    try {
      const payload = profile ?? {
        full_name: userProfile.full_name,
        phone: userProfile.phone
      };
      const { error } = await updateUserProfile({
        full_name: payload.full_name,
        phone: payload.phone
      });
      
      if (error) {
        setUpdateMessage(`Error: ${error.message}`);
        return false;
      } else {
        setUpdateMessage('Profil berhasil diperbarui!');
        if (profile) {
          setUserProfile(prev => ({ ...prev, full_name: payload.full_name, phone: payload.phone }));
        }
        return true;
      }
    } catch (error) {
      setUpdateMessage('Terjadi kesalahan saat memperbarui profil');
      return false;
    } finally {
      setIsUpdating(false);
    }
  };

  // Planting phases CRUD functions
  const loadPlantingPhases = async () => {
    try {
      const { data, error } = await getPlantingPhases();
      if (error) {
        setPhaseMessage(`Error: ${error.message}`);
      } else {
        setPlantingPhases(data || []);
      }
    } catch (error) {
      setPhaseMessage('Terjadi kesalahan saat memuat data fase tanam');
    }
  };

  const handlePhaseSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsPhaseLoading(true);
    setPhaseMessage('');

    try {
      const phaseData: any = {
        nama_fase_tanam: phaseForm.nama_fase_tanam,
        jenis_irigasi: phaseForm.jenis_irigasi
      };

      // Only include kebutuhan_air if irrigation type requires water
      if (phaseForm.jenis_irigasi === 'air' || phaseForm.jenis_irigasi === 'air_nutrisi') {
        phaseData.kebutuhan_air = parseFloat(phaseForm.kebutuhan_air);
      }

      // Only include target_ec if irrigation type requires nutrients
      if (phaseForm.jenis_irigasi === 'air_nutrisi') {
        phaseData.target_ec = parseFloat(phaseForm.target_ec);
      }

      if (editingPhase) {
        const { error } = await updatePlantingPhase(editingPhase.id!, phaseData);
        if (error) {
          setPhaseMessage(`Error: ${error.message}`);
        } else {
          setPhaseMessage('Fase tanam berhasil diperbarui!');
          setEditingPhase(null);
        }
      } else {
        const { error } = await createPlantingPhase(phaseData);
        if (error) {
          setPhaseMessage(`Error: ${error.message}`);
        } else {
          setPhaseMessage('Fase tanam berhasil ditambahkan!');
        }
      }

      setPhaseForm({ nama_fase_tanam: '', kebutuhan_air: '', target_ec: '', jenis_irigasi: 'air_nutrisi' });
      loadPlantingPhases();
    } catch (error) {
      setPhaseMessage('Terjadi kesalahan saat menyimpan data');
    } finally {
      setIsPhaseLoading(false);
    }
  };

  const handleEditPhase = (phase: PlantingPhase) => {
    setEditingPhase(phase);
    setPhaseForm({
      nama_fase_tanam: phase.nama_fase_tanam,
      kebutuhan_air: phase.kebutuhan_air?.toString() || '',
      target_ec: phase.target_ec?.toString() || '',
      jenis_irigasi: phase.jenis_irigasi || 'air_nutrisi'
    });
  };

  const handleDeletePhase = async (id: string) => {
    if (window.confirm('Apakah Anda yakin ingin menghapus fase tanam ini?\n\nCatatan: Jika fase ini sedang digunakan oleh lahan fertigasi, maka lahan tersebut akan otomatis diatur ke "Tidak ada fase" dan Anda dapat memilih fase lain nanti.')) {
      try {
        const { error } = await deletePlantingPhase(id);
        if (error) {
          setPhaseMessage(`Error: ${error.message}`);
        } else {
          setPhaseMessage('Fase tanam berhasil dihapus! Lahan yang menggunakan fase ini telah diatur ulang.');
          loadPlantingPhases();
          // Reload fertigation data to reflect changes
          loadFertigationData();
        }
      } catch (error) {
        setPhaseMessage('Terjadi kesalahan saat menghapus data');
      }
    }
  };

  const handleCancelEdit = () => {
    setEditingPhase(null);
    setPhaseForm({ nama_fase_tanam: '', kebutuhan_air: '', target_ec: '', jenis_irigasi: 'air_nutrisi' });
  };

  const loadIrrigationLogs = async () => {
    setIrrigationLogsLoading(true);
    setIrrigationLogsError('');
    try {
      const page = irrigationLogsPageRef.current;
      const pageSize = irrigationLogsPageSizeRef.current;
      const sortBy = irrigationLogsSortByRef.current;
      const sortDir = irrigationLogsSortDirRef.current;

      const { data, count, error } = await getIrrigationLogs({
        page,
        pageSize,
        sortBy,
        sortDirection: sortDir
      });

      if (error) {
        setIrrigationLogs([]);
        setIrrigationLogsTotal(0);
        setIrrigationLogsError(error.message || 'Gagal memuat log irigasi');
        return;
      }

      const total = typeof count === 'number' ? count : 0;
      const totalPages = Math.max(1, Math.ceil(total / pageSize));
      if (page > totalPages) {
        setIrrigationLogsPage(totalPages);
        return;
      }

      setIrrigationLogs(data || []);
      setIrrigationLogsTotal(total);
    } catch (error: any) {
      setIrrigationLogs([]);
      setIrrigationLogsTotal(0);
      setIrrigationLogsError(error?.message || 'Gagal memuat log irigasi');
    } finally {
      setIrrigationLogsLoading(false);
    }
  };

  const handleIrrigationLogsSort = (column: IrrigationLogSortColumn) => {
    setIrrigationLogsPage(1);
    if (irrigationLogsSortBy === column) {
      setIrrigationLogsSortDir((prev) => (prev === 'asc' ? 'desc' : 'asc'));
      return;
    }
    setIrrigationLogsSortBy(column);
    setIrrigationLogsSortDir(column === 'created_at' ? 'desc' : 'asc');
  };

  // Fertigation management functions
  const loadFertigationData = async () => {
    setFertigationLoading(true);
    try {
      const { data: landsData, error: landsError } = await getFertigationLands();
      if (landsError) {
        console.error('Error loading fertigation lands:', landsError);
        return;
      }
      
      setFertigationLands(landsData || []);
      
      // Load all irrigation schedules
      const allSchedules: IrrigationSchedule[] = [];
      for (const land of landsData || []) {
        const { data: schedules, error: schedulesError } = await getIrrigationSchedules(land.id);
        if (!schedulesError && schedules) {
          allSchedules.push(...schedules);
        }
      }
      setIrrigationSchedules(allSchedules);

      // Load phase-based irrigation schedules for fertigation management display
      const phaseSchedulesMap: {[phaseId: string]: IrrigationSchedule[]} = {};
      const uniquePhaseIds = [...new Set(landsData?.map(land => land.current_phase_id).filter(Boolean) || [])];
      
      for (const phaseId of uniquePhaseIds) {
        const { data: phaseSchedules, error: phaseSchedulesError } = await getIrrigationSchedulesByPhase(phaseId);
        if (!phaseSchedulesError && phaseSchedules) {
          phaseSchedulesMap[phaseId] = phaseSchedules;
        }
      }
      setFertigationPhaseSchedules(phaseSchedulesMap);
    } catch (error) {
      console.error('Error loading fertigation data:', error);
    } finally {
      setFertigationLoading(false);
    }
  };

  const updateLandPhase = async (landId: string, phaseId: string) => {
    try {
      const { error } = await updateFertigationLand(landId, { current_phase_id: phaseId || null });
      if (error) {
        console.error('Error updating land phase:', error);
        return;
      }
      // Reload data to get updated phase info
      await loadFertigationData();
      
      setConfigSaveMessage('Konfigurasi berhasil disimpan');
      setTimeout(() => setConfigSaveMessage(''), 5000);
    } catch (error) {
      console.error('Error updating land phase:', error);
    }
  };

  const toggleLandActive = async (landId: string, isActive: boolean) => {
    try {
      const { error } = await updateFertigationLand(landId, { is_active: isActive });
      if (error) {
        console.error('Error updating land active state:', error);
        return;
      }
      await loadFertigationData();
    } catch (error) {
      console.error('Error updating land active state:', error);
    }
  };

  // Function to send irrigation configuration to ESP32
  const sendIrrigationConfigToESP32 = async (landId: string, phaseId: string) => {
    try {
      // Find the land and phase data
      const land = fertigationLands.find(l => l.id === landId);
      const phase = plantingPhases.find(p => p.id === phaseId);
      
      if (!land || !phase) {
        console.error('Land or phase not found for MQTT config');
        return;
      }

      // Get irrigation schedules for this phase
      const { data: schedules, error: schedulesError } = await getIrrigationSchedulesByPhase(phaseId);
      if (schedulesError) {
        console.error('Error getting irrigation schedules:', schedulesError);
        return;
      }

      // Calculate water per schedule based on active schedules
      const activeSchedules = (schedules || []).filter(schedule => schedule.is_active);
      const activeScheduleCount = activeSchedules.length;
      const isEmpty = !land.current_phase_id;
      const waterPerSchedule = !isEmpty && activeScheduleCount > 0 ? 
        Math.round((phase.kebutuhan_air || 0) / activeScheduleCount * 100) / 100 :
        0;

      // Generate configId based on land name
      let configId = 1; // Default configId
      if (land.name.toLowerCase().includes('lahan 1')) {
        configId = 1;
      } else if (land.name.toLowerCase().includes('lahan 2')) {
        configId = 2;
      } else if (land.name.toLowerCase().includes('lahan 3')) {
        configId = 3;
      } else {
        // If land name doesn't match pattern, use a hash-based approach or sequential ID
        // For now, we'll use the first character of landId as a simple approach
        const landIndex = fertigationLands.findIndex(l => l.id === landId);
        configId = landIndex >= 0 ? landIndex + 1 : 1;
      }

      // Prepare irrigation configuration data
      const irrigationConfig: IrrigationConfig = {
        configId: configId,
        landName: land.name,
        phaseName: phase.nama_fase_tanam,
        waterRequirement: phase.kebutuhan_air || 0,
        waterPerSchedule: waterPerSchedule,
        targetEC: phase.target_ec || 0,
        irrigationType: phase.jenis_irigasi,
        schedules: isEmpty ? [] : (schedules || []).map(schedule => ({
          time: schedule.time,
          isActive: schedule.is_active
        }))
      };

      // Send to ESP32 via MQTT
      const success = sendIrrigationConfig(irrigationConfig);
      
      if (success) {
        console.log(`Irrigation configuration sent to ESP32 successfully for ${land.name} (Config ID: ${configId})`);
      } else {
        console.error('Failed to send irrigation configuration to ESP32');
      }
    } catch (error) {
      console.error('Error sending irrigation config to ESP32:', error);
    }
  };

  // Function to send all lands configuration to ESP32 in one batch payload
  const sendAllLandsConfigToESP32 = async () => {
    try {
      setScheduleSendPending(true);
      setScheduleSendMessage('Mengirim konfigurasi');
      const allConfigs: IrrigationConfig[] = [];

      for (const land of fertigationLands) {
        // Generate configId based on land name
        let configId = 1; // Default configId
        if (land.name.toLowerCase().includes('lahan 1')) {
          configId = 1;
        } else if (land.name.toLowerCase().includes('lahan 2')) {
          configId = 2;
        } else if (land.name.toLowerCase().includes('lahan 3')) {
          configId = 3;
        } else {
          const landIndex = fertigationLands.findIndex(l => l.id === land.id);
          configId = landIndex >= 0 ? landIndex + 1 : 1;
        }

        if (land.current_phase_id) {
          const phase = plantingPhases.find(p => p.id === land.current_phase_id);
          if (!phase) {
            console.warn(`Phase not found for land ${land.name}`);
            // Fallback: send empty schedule config
            const emptyConfig: IrrigationConfig = {
              configId,
              landName: land.name,
              phaseName: '',
              waterRequirement: 0,
              waterPerSchedule: 0,
              targetEC: 0,
              irrigationType: 'air',
              schedules: []
            };
            allConfigs.push(emptyConfig);
            continue;
          }

          const { data: schedules, error: schedulesError } = await getIrrigationSchedulesByPhase(land.current_phase_id);
          if (schedulesError) {
            console.error(`Error getting irrigation schedules for ${land.name}:`, schedulesError);
            // Fallback to empty schedule config
            const emptyConfig: IrrigationConfig = {
              configId,
              landName: land.name,
              phaseName: phase.nama_fase_tanam,
              waterRequirement: phase.kebutuhan_air || 0,
              waterPerSchedule: 0,
              targetEC: phase.target_ec || 0,
              irrigationType: phase.jenis_irigasi,
              schedules: []
            };
            allConfigs.push(emptyConfig);
            continue;
          }

          const activeSchedules = (schedules || []).filter(schedule => schedule.is_active);
          const activeScheduleCount = activeSchedules.length;
          const waterPerSchedule = activeScheduleCount > 0 ? 
            Math.round((phase.kebutuhan_air || 0) / activeScheduleCount * 100) / 100 :
            0;

          const irrigationConfig: IrrigationConfig = {
            configId,
            landName: land.name,
            phaseName: phase.nama_fase_tanam,
            waterRequirement: phase.kebutuhan_air || 0,
            waterPerSchedule,
            targetEC: phase.target_ec || 0,
            irrigationType: phase.jenis_irigasi,
            schedules: (schedules || []).map(schedule => ({
              time: schedule.time,
              isActive: schedule.is_active
            }))
          };

          allConfigs.push(irrigationConfig);
        } else {
          // No phase selected: send empty schedule config
          const emptyConfig: IrrigationConfig = {
            configId,
            landName: land.name,
            phaseName: '',
            waterRequirement: 0,
            waterPerSchedule: 0,
            targetEC: 0,
            irrigationType: 'air',
            schedules: []
          };
          allConfigs.push(emptyConfig);
        }
      }

      if (allConfigs.length > 0) {
        // Send all configurations in one batch payload
        const success = sendMultipleIrrigationConfigs(allConfigs);
        
        if (success) {
          console.log(`Successfully sent ${allConfigs.length} irrigation configurations in one batch to ESP32`);
          console.log('Batch payload contains configs for:', allConfigs.map(config => config.landName).join(', '));
        } else {
          console.error('Failed to send batch irrigation configuration to ESP32');
        }
      } else {
        console.log('No configured lands found to send to ESP32');
      }
    } catch (error) {
      console.error('Error sending batch config to ESP32:', error);
    }
    finally {
      setTimeout(() => setScheduleSendPending(false), 10000);
    }
  };

  const addIrrigationSchedule = async (landId: string, time?: string) => {
    try {
      const newSchedule = {
        land_id: landId,
        time: time || scheduleForm.time,
        is_active: true
      };
      
      const { error } = await createIrrigationSchedule(newSchedule);
      if (error) {
        console.error('Error adding irrigation schedule:', error);
        return;
      }
      
      // Reset form and hide it
      setScheduleForm({ time: '08:00' });
      setShowScheduleForm(null);
      
      // Reload all fertigation data to get updated schedules
      await loadFertigationData();
      setConfigSaveMessage('Konfigurasi berhasil disimpan');
      setTimeout(() => setConfigSaveMessage(''), 5000);
    } catch (error) {
      console.error('Error adding irrigation schedule:', error);
    }
  };

  const removeIrrigationSchedule = async (scheduleId: string, landId: string) => {
    try {
      const { error } = await deleteIrrigationSchedule(scheduleId);
      if (error) {
        console.error('Error removing irrigation schedule:', error);
        return;
      }
      
      // Reload all fertigation data to get updated schedules
      await loadFertigationData();
      setConfigSaveMessage('Konfigurasi berhasil disimpan');
      setTimeout(() => setConfigSaveMessage(''), 5000);
    } catch (error) {
      console.error('Error removing irrigation schedule:', error);
    }
  };

  const updateIrrigationScheduleField = async (scheduleId: string, landId: string, field: string, value: any) => {
    try {
      const updates: Partial<IrrigationSchedule> = { [field]: value };
      const { error } = await updateIrrigationSchedule(scheduleId, updates);
      if (error) {
        console.error('Error updating irrigation schedule:', error);
        return;
      }
      
      // Reload all fertigation data to get updated schedules
      await loadFertigationData();
      setConfigSaveMessage('Konfigurasi berhasil disimpan');
      setTimeout(() => setConfigSaveMessage(''), 5000);
    } catch (error) {
      console.error('Error updating irrigation schedule:', error);
    }
  };

  // Phase irrigation schedule functions
  const loadPhaseIrrigationSchedules = async (phaseId: string) => {
    setIsPhaseScheduleLoading(true);
    try {
      const { data, error } = await getIrrigationSchedulesByPhase(phaseId);
      if (error) {
        console.error('Error loading phase irrigation schedules:', error);
        return;
      }
      setPhaseIrrigationSchedules(data || []);
    } catch (error) {
      console.error('Error loading phase irrigation schedules:', error);
    } finally {
      setIsPhaseScheduleLoading(false);
    }
  };

  const addPhaseIrrigationSchedule = async (phaseId: string) => {
    setIsPhaseScheduleLoading(true);
    try {
      setPhaseScheduleError('');
      const { data: existingSchedules } = await getIrrigationSchedulesByPhase(phaseId);
      const normalized = normalizeTime(phaseScheduleForm.time);
      if ((existingSchedules || []).some(s => normalizeTime(s.time) === normalized)) {
        setPhaseScheduleError('Jadwal dengan jam yang sama sudah ada di fase ini');
        return;
      }
      const newSchedule = {
        phase_id: phaseId,
        time: normalized,
        is_active: true
      };
      
      const { error } = await createIrrigationSchedule(newSchedule);
      if (error) {
        console.error('Error adding phase irrigation schedule:', error);
        return;
      }
      
      // Reset form
      setPhaseScheduleForm({ time: '08:00' });
      
      // Reload schedules untuk fase ini, tampilkan notifikasi simpan lokal (tanpa kirim MQTT)
      await loadPhaseIrrigationSchedules(phaseId);
      await loadFertigationData();
    } catch (error) {
      console.error('Error adding phase irrigation schedule:', error);
    } finally {
      setIsPhaseScheduleLoading(false);
    }
  };

  // Kirim konfigurasi hanya melalui tombol Save Konfigurasi di Manage Irrigation

  const handleIrrigationAck = (message: string) => {
    try {
      const data = JSON.parse(message);
      if (data?.type === 'irrigation_config_ack') {
        if (data.mode === 'single') {
          setScheduleSendMessage(`Jadwal untuk ${data.landName} tersimpan di ESP (ID ${data.configId}).`);
        } else if (data.mode === 'batch') {
          setScheduleSendMessage(`Jadwal tersimpan: ${data.success}/${data.total}.`);
        } else {
          setScheduleSendMessage('Jadwal tersimpan.');
        }
        setScheduleSendPending(false);
        setTimeout(() => setScheduleSendMessage(''), 8000);
      }
    } catch (error) {
      console.error('Error parsing irrigation ack:', error, 'Raw:', message);
    }
  };

  const removePhaseIrrigationSchedule = async (scheduleId: string, phaseId: string) => {
    try {
      setPhaseScheduleError('');
      const { error } = await deleteIrrigationSchedule(scheduleId);
      if (error) {
        console.error('Error removing phase irrigation schedule:', error);
        return;
      }
      
      // Reload schedules for this phase
      await loadPhaseIrrigationSchedules(phaseId);
      await loadFertigationData();
    } catch (error) {
      console.error('Error removing phase irrigation schedule:', error);
    }
  };

  const updatePhaseIrrigationScheduleField = async (scheduleId: string, phaseId: string, field: string, value: any) => {
    try {
      if (field === 'time') {
        setPhaseScheduleError('');
        const { data: existingSchedules } = await getIrrigationSchedulesByPhase(phaseId);
        const normalized = normalizeTime(value);
        if ((existingSchedules || []).some(s => normalizeTime(s.time) === normalized && s.id !== scheduleId)) {
          setPhaseScheduleError('Jadwal dengan jam yang sama sudah ada di fase ini');
          return;
        }
      }
      const updates: Partial<IrrigationSchedule> = { [field]: field === 'time' ? normalizeTime(value) : value };
      const { error } = await updateIrrigationSchedule(scheduleId, updates);
      if (error) {
        console.error('Error updating phase irrigation schedule:', error);
        return;
      }
      
      // Reload schedules for this phase
      await loadPhaseIrrigationSchedules(phaseId);
      await loadFertigationData();
    } catch (error) {
      console.error('Error updating phase irrigation schedule:', error);
    }
  };

  const handleUpdatePassword = async () => {
    if (passwordForm.newPassword !== passwordForm.confirmPassword) {
      setUpdateMessage('Password baru dan konfirmasi password tidak cocok');
      return false;
    }
    
    if (passwordForm.newPassword.length < 6) {
      setUpdateMessage('Password baru harus minimal 6 karakter');
      return false;
    }

    setIsUpdating(true);
    setUpdateMessage('');
    
    try {
      const { error } = await updatePassword(passwordForm.newPassword);
      
      if (error) {
        setUpdateMessage(`Error: ${error.message}`);
        return false;
      } else {
        setUpdateMessage('Password berhasil diperbarui!');
        setPasswordForm({
          currentPassword: '',
          newPassword: '',
          confirmPassword: ''
        });
        return true;
      }
    } catch (error) {
      setUpdateMessage('Terjadi kesalahan saat memperbarui password');
      return false;
    } finally {
      setIsUpdating(false);
    }
  };

  // Render the direct control panel
  const renderDirectControlPanel = () => {
    return (
      <div className="bg-white rounded-lg shadow-md p-6">
        <h2 className="text-xl font-semibold text-gray-800 mb-4">Kontrol Langsung</h2>
        
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          
          {/* Valve Controls */}
          <div className="bg-gray-50 p-4 rounded-lg">
            <h3 className="text-lg font-medium text-gray-700 mb-3">Kontrol Valve</h3>
            
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <span className="font-medium">Valve Nutrisi</span>
                <button
                  onClick={() => toggleRelay('valve1')}
                  disabled={modeAuto || pendingStates.valve1}
                className={`px-4 py-2 rounded-md font-medium transition-colors ${
                  modeAuto || pendingStates.valve1
                    ? 'bg-yellow-400 text-white cursor-not-allowed'
                    : relayStates.valve1 
                      ? 'bg-green-500 text-white' 
                      : 'bg-gray-200 text-gray-700 hover:bg-gray-300'
                }`}
                >
                  {relayStates.valve1 ? 'ON' : 'OFF'}
                </button>
              </div>
              
              <div className="flex items-center justify-between">
                <span className="font-medium">Valve Air</span>
                <button
                  onClick={() => toggleRelay('valve2')}
                  disabled={modeAuto || pendingStates.valve2}
                className={`px-4 py-2 rounded-md font-medium transition-colors ${
                  modeAuto || pendingStates.valve2
                    ? 'bg-yellow-400 text-white cursor-not-allowed'
                    : relayStates.valve2 
                      ? 'bg-green-500 text-white' 
                      : 'bg-gray-200 text-gray-700 hover:bg-gray-300'
                }`}
                >
                  {relayStates.valve2 ? 'ON' : 'OFF'}
                </button>
              </div>
              
              <div className="flex items-center justify-between">
                <span className="font-medium">Valve Lahan 1</span>
                <button
                  onClick={() => toggleRelay('valve3')}
                  disabled={modeAuto || pendingStates.valve3}
                className={`px-4 py-2 rounded-md font-medium transition-colors ${
                  modeAuto || pendingStates.valve3
                    ? 'bg-yellow-400 text-white cursor-not-allowed'
                    : relayStates.valve3 
                      ? 'bg-green-500 text-white' 
                      : 'bg-gray-200 text-gray-700 hover:bg-gray-300'
                }`}
                >
                  {relayStates.valve3 ? 'ON' : 'OFF'}
                </button>
              </div>
              
              <div className="flex items-center justify-between">
                <span className="font-medium">Valve Lahan 2</span>
                <button
                  onClick={() => toggleRelay('valve4')}
                  disabled={modeAuto || pendingStates.valve4}
                className={`px-4 py-2 rounded-md font-medium transition-colors ${
                  modeAuto || pendingStates.valve4
                    ? 'bg-yellow-400 text-white cursor-not-allowed'
                    : relayStates.valve4 
                      ? 'bg-green-500 text-white' 
                      : 'bg-gray-200 text-gray-700 hover:bg-gray-300'
                }`}
                >
                  {relayStates.valve4 ? 'ON' : 'OFF'}
                </button>
              </div>
              
              <div className="flex items-center justify-between">
                <span className="font-medium">Valve Lahan 3</span>
                <button
                  onClick={() => toggleRelay('valve5')}
                  disabled={modeAuto || pendingStates.valve5}
                className={`px-4 py-2 rounded-md font-medium transition-colors ${
                  modeAuto || pendingStates.valve5
                    ? 'bg-yellow-400 text-white cursor-not-allowed'
                    : relayStates.valve5 
                      ? 'bg-green-500 text-white' 
                      : 'bg-gray-200 text-gray-700 hover:bg-gray-300'
                }`}
                >
                  {relayStates.valve5 ? 'ON' : 'OFF'}
                </button>
              </div>
            </div>
          </div>
          
          {/* Pump Control */}
          <div className="bg-gray-50 p-4 rounded-lg">
            <h3 className="text-lg font-medium text-gray-700 mb-3">Kontrol Pompa</h3>
            
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <span className="font-medium">Pompa</span>
                <button
                  onClick={() => toggleRelay('pump')}
                  disabled={modeAuto || pendingStates.pump}
                className={`px-4 py-2 rounded-md font-medium transition-colors ${
                  modeAuto || pendingStates.pump
                    ? 'bg-yellow-400 text-white cursor-not-allowed'
                    : relayStates.pump 
                      ? 'bg-green-500 text-white' 
                      : 'bg-gray-200 text-gray-700 hover:bg-gray-300'
                }`}
                >
                  {relayStates.pump ? 'ON' : 'OFF'}
                </button>
              </div>
            </div>
          </div>
        </div>
        
        
      </div>
    );
  };

  const formatIsoDateTime = (iso?: string | null) => {
    if (!iso) return '-';
    const trimmed = String(iso).trim();
    if (!trimmed) return '-';
    return trimmed.replace('T', ' ').replace('Z', '').slice(0, 19);
  };

  const irrigationLogsTotalPages = Math.max(
    1,
    Math.ceil(irrigationLogsTotal / irrigationLogsPageSize)
  );
  const irrigationLogsFrom =
    irrigationLogsTotal === 0
      ? 0
      : (irrigationLogsPage - 1) * irrigationLogsPageSize + 1;
  const irrigationLogsTo = Math.min(
    irrigationLogsPage * irrigationLogsPageSize,
    irrigationLogsTotal
  );

  if (loading) {
    return <div className="min-h-screen bg-gray-50 flex items-center justify-center">Loading...</div>;
  }

  return (
    <div className="min-h-screen bg-gray-50 flex">
      {sidebarOpen && (
        <div
          className="fixed inset-0 z-30 bg-black/30 md:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}
      {phaseScheduleError && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40">
          <div className="bg-white rounded-lg shadow-xl w-[92%] max-w-md p-5">
            <div className="flex items-center gap-3 mb-3">
              <div className="p-2 rounded-full bg-red-100 text-red-600">
                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01M12 5a7 7 0 100 14 7 7 0 000-14z" />
                </svg>
              </div>
              <span className="font-semibold text-red-700">Pemberitahuan</span>
              <button onClick={() => setPhaseScheduleError('')} className="ml-auto text-gray-500 hover:text-gray-700">
                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>
            <div className="text-sm text-gray-800">{phaseScheduleError}</div>
            <div className="mt-4 flex justify-end">
              <button onClick={() => setPhaseScheduleError('')} className="px-4 py-2 rounded bg-red-600 text-white hover:bg-red-700">Tutup</button>
            </div>
          </div>
        </div>
      )}
      {/* Sidebar */}
      <div className={`fixed inset-y-0 left-0 z-40 w-64 bg-white shadow-lg h-full overflow-y-auto transform transition-transform duration-300 ease-in-out ${sidebarOpen ? 'translate-x-0' : '-translate-x-full'} md:translate-x-0`}>
        <div className="p-6 border-b border-gray-200">
          <div>
            <h2 className="text-2xl font-bold text-blue-600">APS Fertiflow</h2>
            <p className="text-sm text-gray-500 mt-1">Smart Fertigation System</p>
          </div>
          
          {/* Web Status */}
          <div className="mt-4 p-3 bg-gray-50 rounded-lg">
            <div className="flex items-center justify-between mb-2">
              <span className="text-sm font-medium">Web Status:</span>
              <span className={`text-xs px-2 py-1 rounded ${mqttConnected ? 'bg-green-100 text-green-800' : 'bg-red-100 text-red-800'}`}>
                {mqttConnected ? 'Connected' : 'Disconnected'}
              </span>
            </div>
            <p className="text-xs text-gray-500">
              {mqttConnected ? 'Sistem siap digunakan' : 'Sedang mencoba menyambungkan ulang'}
            </p>
          </div>
        </div>
        
        <nav className="mt-6">
          <div className="px-4 space-y-2">
            <button 
              onClick={() => setActiveMenu('dashboard')}
              className={`w-full flex items-center px-4 py-3 text-left rounded-lg transition-colors ${
                activeMenu === 'dashboard' 
                  ? 'bg-blue-50 text-blue-700 border-r-4 border-blue-700' 
                  : 'text-gray-700 hover:bg-gray-50'
              }`}
            >
              <svg className="w-5 h-5 mr-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 7v10a2 2 0 002 2h14a2 2 0 002-2V9a2 2 0 00-2-2H5a2 2 0 00-2-2z" />
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 5a2 2 0 012-2h4a2 2 0 012 2v6H8V5z" />
              </svg>
              Direct Controll
            </button>
            
            <button 
              onClick={() => setActiveMenu('analytics')}
              className={`w-full flex items-center px-4 py-3 text-left rounded-lg transition-colors ${
                activeMenu === 'analytics' 
                  ? 'bg-blue-50 text-blue-700 border-r-4 border-blue-700' 
                  : 'text-gray-700 hover:bg-gray-50'
              }`}
            >
              <svg className="w-5 h-5 mr-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z" />
              </svg>
              Manage Irrigation
            </button>

            <button 
              onClick={() => setActiveMenu('log')}
              className={`w-full flex items-center px-4 py-3 text-left rounded-lg transition-colors ${
                activeMenu === 'log' 
                  ? 'bg-blue-50 text-blue-700 border-r-4 border-blue-700' 
                  : 'text-gray-700 hover:bg-gray-50'
              }`}
            >
              <svg className="w-5 h-5 mr-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12h10M9 16h10M9 8h10M5 8h.01M5 12h.01M5 16h.01" />
              </svg>
              Log
            </button>
            
            <button 
              onClick={() => setActiveMenu('settings')}
              className={`w-full flex items-center px-4 py-3 text-left rounded-lg transition-colors ${
                activeMenu === 'settings' 
                  ? 'bg-blue-50 text-blue-700 border-r-4 border-blue-700' 
                  : 'text-gray-700 hover:bg-gray-50'
              }`}
            >
              <svg className="w-5 h-5 mr-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z" />
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
              </svg>
              Setting
            </button>
            
            <button 
              onClick={() => setActiveMenu('account')}
              className={`w-full flex items-center px-4 py-3 text-left rounded-lg transition-colors ${
                activeMenu === 'account' 
                  ? 'bg-blue-50 text-blue-700 border-r-4 border-blue-700' 
                  : 'text-gray-700 hover:bg-gray-50'
              }`}
            >
              <svg className="w-5 h-5 mr-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" />
              </svg>
              Account
            </button>
          </div>
          
          <div className="mt-8 px-4">
            <button 
              onClick={handleSignOut}
              disabled={logoutLoading}
              className={`w-full flex items-center px-4 py-3 text-left rounded-lg text-red-600 hover:bg-red-50 transition-colors ${logoutLoading ? 'opacity-50 cursor-not-allowed' : ''}`}
            >
              {logoutLoading ? (
                <div className="loading-spinner mr-3"></div>
              ) : (
                <svg className="w-5 h-5 mr-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 16l4-4m0 0l-4-4m4 4H7m6 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h4a3 3 0 013 3v1" />
                </svg>
              )}
              {logoutLoading ? 'Logging out...' : 'Logout'}
            </button>
          </div>
        </nav>
      </div>

      {/* Main Content */}
      <div className={`flex-1 p-4 sm:p-6 md:p-8 ${sidebarOpen ? 'ml-0 md:ml-64' : 'ml-0'}`}>
        
        {/* Header */}
        <div className="mb-1 md:mb-2 flex items-center gap-3">
          <button
            type="button"
            aria-label="Toggle sidebar"
            aria-expanded={sidebarOpen}
            onClick={() => setSidebarOpen(s => !s)}
            className="inline-flex items-center p-2 rounded-lg bg-white border border-gray-200 text-gray-600 hover:bg-gray-50 focus:outline-none focus:ring-2 focus:ring-blue-500 transition-colors md:hidden"
          >
            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d={sidebarOpen ? "M6 18L18 6M6 6l12 12" : "M4 6h16M4 12h16M4 18h16"} />
            </svg>
          </button>
        </div>
        
        
        {/* Dashboard Content */}
        {activeMenu === 'dashboard' && (
          <>
            

            {/* Gauge Meters */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-6 mb-6 sm:mb-8 items-stretch">
              <div className="bg-white p-4 sm:p-6 lg:p-8 rounded-xl shadow-sm border border-gray-100 h-full min-h-[280px] sm:min-h-[300px] overflow-hidden">
                <Gauge
                  label="Waterflow"
                  value={sensorData.waterFlow}
                  min={0}
                  max={100}
                  unit="L/min"
                  color="blue"
                  thresholds={{ warning: 60, danger: 80 }}
                  majorTicks={6}
                  minorTicks={3}
                  labelDecimals={0}
                  valueDecimals={1}
                />
              </div>
              <div className="bg-white p-8 rounded-xl shadow-sm border border-gray-100 h-full min-h-[300px]">
                <Gauge
                  label="Pressure"
                  value={sensorData.pressure}
                  min={0}
                  max={10}
                  unit="Bar"
                  color="green"
                  thresholds={{ warning: 5, danger: 7 }}
                  majorTicks={6}
                  minorTicks={3}
                  labelDecimals={0}
                  valueDecimals={1}
                />
              </div>
              <div className="bg-white p-8 rounded-xl shadow-sm border border-gray-100 h-full min-h-[300px]">
                <Gauge
                  label="EC"
                  value={sensorData.ec}
                  min={0}
                  max={10000}
                  unit="μS/cm"
                  color="purple"
                  thresholds={{ warning: 9000, danger: 10000 }}
                  majorTicks={6}
                  minorTicks={3}
                  labelDecimals={0}
                  valueDecimals={1}
                />
              </div>
            </div>

            

            {/* Tank Visualization */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 sm:gap-6 mb-6 sm:mb-8 items-stretch">
              <div className="bg-white p-4 sm:p-6 lg:p-8 rounded-xl shadow-sm border border-gray-100 h-full min-h-[280px] sm:min-h-[300px] overflow-hidden">
                <Tank
                  label="Tangki Nutrisi"
                  value={sensorData.nutrisiPercent}
                  capacity={100}
                  unit="%"
                  color="green"
                  thresholds={{ lowPercent: 20 }}
                  sizeRatio={45}
                />
              </div>
              <div className="bg-white p-8 rounded-xl shadow-sm border border-gray-100 h-full min-h-[300px]">
                <Tank
                  label="Tangki Air"
                  value={sensorData.airPercent}
                  capacity={100}
                  unit="%"
                  color="blue"
                  thresholds={{ lowPercent: 20 }}
                  sizeRatio={45}
                />
              </div>
            </div>

            {/* Relay Control Section */}
            <div className="bg-white p-4 sm:p-6 lg:p-8 rounded-xl shadow-sm border border-gray-100 mb-6 sm:mb-8 overflow-hidden">
              <h3 className="text-lg sm:text-xl font-semibold text-gray-900 mb-4 sm:mb-6">Valve & Pump</h3>

              {/* System Mode - placed above Valve Control */}
              <div className="mb-6 sm:mb-8">
                <h4 className="text-base sm:text-lg font-medium text-gray-700 mb-3 sm:mb-4">System Mode</h4>
                <div className="bg-gray-50 p-4 sm:p-6 rounded-lg">
                  <div className="flex flex-col sm:flex-row items-start sm:items-center gap-3 sm:gap-4">
                    <button
                      onClick={() => toggleSystemMode(false)}
                      disabled={modePending}
                      className={`px-3 sm:px-4 py-2 rounded-md font-medium transition-colors text-sm sm:text-base ${!modeAuto ? 'bg-blue-600 text-white' : 'bg-gray-200 text-gray-700 hover:bg-gray-300'} ${modePending ? 'opacity-60 cursor-not-allowed' : ''}`}
                    >Manual</button>
                    <button
                      onClick={() => toggleSystemMode(true)}
                      disabled={modePending}
                      className={`px-4 py-2 rounded-md font-medium transition-colors ${modeAuto ? 'bg-green-600 text-white' : 'bg-gray-200 text-gray-700 hover:bg-gray-300'} ${modePending ? 'opacity-60 cursor-not-allowed' : ''}`}
                    >Auto</button>
                    <span className={`ml-auto text-sm md:text-base ${modeAuto ? 'text-green-600' : 'text-gray-600'}`}>{modeAuto ? 'AUTO' : 'MANUAL'}</span>
                  </div>
                </div>
              </div>
              
              {/* Valve Controls */}
              <div className="mb-6">
                <h4 className="text-base sm:text-lg font-medium text-gray-700 mb-3 sm:mb-4">Valve Control</h4>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-3 sm:gap-4">
                  {[
                    { num: 1, label: 'Valve Nutrisi', type: 'nutrisi' },
                    { num: 2, label: 'Air', type: 'air' },
                    { num: 3, label: 'Lahan 1', type: 'lahan' },
                    { num: 4, label: 'Lahan 2', type: 'lahan' },
                    { num: 5, label: 'Lahan 3', type: 'lahan' }
                  ].map(({ num, label, type }) => {
                    // Allow all valves to be controlled manually regardless of irrigation type
                    const isDisabled = modeAuto;
                    
                    return (
                      <div key={num} className={`p-3 sm:p-4 rounded-lg min-h-[80px] sm:min-h-[96px] ${isDisabled ? 'bg-gray-100 opacity-50' : 'bg-gray-50 hover:bg-blue-50'} transition-colors overflow-hidden`}>
                        <div className="flex items-center justify-between mb-3 sm:mb-4">
                          <div className="flex items-center space-x-2">
                            <div className={`p-2 rounded-full ${isDisabled ? 'bg-gray-200' : 'bg-blue-100'}`}>
                              <svg className={`w-4 h-4 sm:w-5 sm:h-5 ${isDisabled ? 'text-gray-400' : 'text-blue-600'}`} fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 6V4m0 2a2 2 0 100 4m0-4a2 2 0 110 4m-6 8a2 2 0 100-4m0 4a2 2 0 100 4m0-4v2m0-6V4m6 6v10m6-2a2 2 0 100-4m0 4a2 2 0 100 4m0-4v2m0-6V4" />
                              </svg>
                            </div>
                            <span className={`text-xs sm:text-sm font-medium ${isDisabled ? 'text-gray-400' : 'text-gray-700'}`}>{label}</span>
                          </div>
                          {isDisabled && (
                            <span className="text-xs text-red-500 font-medium">Disabled</span>
                          )}
                        </div>
                        
                        <div className="flex items-center justify-between">
                          <span className={`text-xs md:text-sm ${isDisabled ? 'text-gray-400' : 'text-gray-600'}`}>
                            {relayStates[`valve${num}` as keyof typeof relayStates] ? 'ON' : 'OFF'}
                          </span>
                          <button
                            onClick={() => !isDisabled && toggleRelay(`valve${num}` as keyof typeof relayStates)}
                            disabled={isDisabled}
                            className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors focus:outline-none focus:ring-2 focus:ring-blue-500 focus:ring-offset-2 ${
                              isDisabled 
                                ? 'bg-gray-300 cursor-not-allowed' 
                                : relayStates[`valve${num}` as keyof typeof relayStates]
                                  ? 'bg-blue-600' 
                                  : 'bg-gray-300'
                            }`}
                          >
                            <span
                              className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                                relayStates[`valve${num}` as keyof typeof relayStates] && !isDisabled
                                  ? 'translate-x-6' 
                                  : 'translate-x-1'
                              }`}
                            />
                          </button
                          >
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Pump Control */}
              <div className="mt-2">
                <h4 className="text-lg font-medium text-gray-700 mb-4">Pump Control</h4>
                <div className="bg-gray-50 p-6 rounded-lg md:p-7">
                  <div className="flex items-center justify-between mb-4">
                    <div className="flex items-center space-x-3">
                      <div className="p-3 bg-green-100 rounded-full">
                        <svg className="w-6 h-6 text-green-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 10V3L4 14h7v7l9-11h-7z" />
                        </svg>
                      </div>
                      <div>
                        <span className="text-lg font-medium text-gray-700">Water Pump</span>
                        <p className="text-sm text-gray-500">Main irrigation pump</p>
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center justify-between">
                    <div className="flex flex-col">
                      <span className={`text-sm md:text-base font-medium ${relayStates.pump ? 'text-green-600' : 'text-gray-500'}`}>Status: {relayStates.pump ? 'RUNNING' : 'STOPPED'}</span>
                      <span className="text-xs text-gray-400">{relayStates.pump ? 'Pump is active' : 'Pump is inactive'}</span>
                    </div>
                    <button
                      onClick={() => toggleRelay('pump')}
                      disabled={modeAuto}
                      className={`relative inline-flex h-8 w-14 items-center rounded-full transition-colors focus:outline-none focus:ring-2 focus:ring-green-500 focus:ring-offset-2 ${relayStates.pump ? 'bg-green-600' : 'bg-gray-300'} ${modeAuto ? 'opacity-60 cursor-not-allowed' : ''}`}
                    >
                      <span className={`inline-block h-6 w-6 transform rounded-full bg-white transition-transform ${relayStates.pump ? 'translate-x-7' : 'translate-x-1'}`} />
                    </button>
                  </div>

                  {/* VFD Frequency Control */}
                  <div className="mt-6 pt-4 border-t border-gray-100">
                    <div className="flex items-center justify-between mb-3">
                      <label className="text-sm font-medium text-gray-700">VFD Frequency</label>
                      <span className="text-sm md:text-base font-semibold text-blue-600">{pumpFrequency}{pumpFrequencyPending ? ' (pending)' : ''} Hz</span>
                    </div>
                    <div className="flex items-center space-x-3">
                      <span className="text-xs text-gray-500">0</span>
                      <div className="flex-1 relative">
                        <input
                          type="range"
                          min="0"
                          max="50"
                          step="1"
                          value={pumpFrequency}
                          onChange={(e) => requestPumpFrequency(Number(e.target.value))}
                          className="w-full h-2 bg-gray-200 rounded-lg appearance-none cursor-pointer focus:outline-none focus:ring-2 focus:ring-blue-500 focus:ring-opacity-50"
                          disabled={modeAuto}
                          style={{ WebkitAppearance: 'none', background: `linear-gradient(to right, #3B82F6 0%, #3B82F6 ${(pumpFrequency / 50) * 100}%, #E5E7EB ${(pumpFrequency / 50) * 100}%, #E5E7EB 100%)` }}
                        />
                        <style>{`
                          input[type="range"]::-webkit-slider-thumb { appearance: none; width: 20px; height: 20px; border-radius: 50%; background: #3B82F6; cursor: pointer; border: 2px solid #ffffff; box-shadow: 0 2px 4px rgba(0, 0, 0, 0.2); }
                          input[type="range"]::-moz-range-thumb { width: 20px; height: 20px; border-radius: 50%; background: #3B82F6; cursor: pointer; border: 2px solid #ffffff; box-shadow: 0 2px 4px rgba(0, 0, 0, 0.2); }
                          input[type="range"]:disabled { opacity: 0.5; cursor: not-allowed; }
                          input[type="range"]:disabled::-webkit-slider-thumb { cursor: not-allowed; background: #9CA3AF; }
                          input[type="range"]:disabled::-moz-range-thumb { cursor: not-allowed; background: #9CA3AF; }
                        `}</style>
                      </div>
                      <span className="text-xs text-gray-500">50</span>
                    </div>
                    <div className="flex justify-between mt-2">
                      <span className="text-xs text-gray-400">Min</span>
                      <span className="text-xs text-gray-400">Max</span>
                    </div>
                  </div>
                </div>
              </div>
            </div>

          </>
        )}

        {/* Analytics Content - Page 2 */}
        {activeMenu === 'analytics' && (
          <div className="space-y-6">
            <div className="bg-white p-6 sm:p-8 rounded-xl shadow-sm border border-gray-100">
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
                <div className="flex items-start gap-4">
                  <div className="w-12 h-12 bg-blue-100 rounded-full flex items-center justify-center shrink-0">
                    <svg className="w-6 h-6 text-blue-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19.428 15.428a2 2 0 00-1.022-.547l-2.387-.477a6 6 0 00-3.86.517l-.318.158a6 6 0 01-3.86.517L6.05 15.21a2 2 0 00-1.806.547M8 4h8l-1 1v5.172a2 2 0 00.586 1.414l5 5c1.26 1.26.367 3.414-1.415 3.414H4.828c-1.782 0-2.674-2.154-1.414-3.414l5-5A2 2 0 009 7.172V5L8 4z" />
                    </svg>
                  </div>
                  <div>
                    <h2 className="text-xl sm:text-2xl font-bold text-gray-900">Manajemen Fertigasi</h2>
                    <p className="text-sm sm:text-base text-gray-600 mt-1">Kelola jadwal penyiraman dan fase tanam untuk setiap lahan fertigasi.</p>
                  </div>
                </div>

                <div className="flex items-center justify-start sm:justify-end gap-3 flex-wrap">
                  <button
                    onClick={sendAllLandsConfigToESP32}
                    disabled={scheduleSendPending}
                    className={`px-6 py-3 rounded-lg font-medium text-sm inline-flex items-center space-x-2 ${scheduleSendPending ? 'bg-gray-300 text-gray-600 cursor-not-allowed' : 'bg-green-600 text-white hover:bg-green-700'}`}
                  >
                    <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 19l9 2-9-18-9 18 9-2zm0 0v-8" />
                    </svg>
                    <span>{scheduleSendPending ? 'Mengirim...' : 'Save Konfigurasi'}</span>
                  </button>
                  {scheduleSendMessage && (
                    <div className={`px-3 py-2 rounded text-sm ${scheduleSendPending ? 'bg-yellow-100 text-yellow-800' : 'bg-green-100 text-green-800'}`}>
                      {scheduleSendMessage}
                    </div>
                  )}
                </div>
              </div>
            </div>

            {/* Land Cards */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              {fertigationLands.map((land) => {
                return (
                  <div key={land.id} className="bg-white p-6 rounded-xl shadow-sm border border-gray-100">
                    <div className="flex items-center justify-between mb-6">
                      <h3 className="text-xl font-semibold text-gray-900">{land.name}</h3>
                      <div className="flex items-center gap-3">
                        <div className={`p-3 rounded-full ${land.is_active ? 'bg-green-100' : 'bg-gray-100'}`}>
                          <svg className={`w-6 h-6 ${land.is_active ? 'text-green-600' : 'text-gray-400'}`} fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 3v1m0 0l4 4M7 7l4-4M5.99 5.99l-1.06 1.06m1.06 8.49l-1.06 1.06M12 21v-1m0 0l4-4m-4 4l-4-4m8.49-1.99l1.06-1.06m-1.06-8.49l1.06-1.06M3 12h1m0 0l4 4M3 12l4-4m8 8h1m0 0l-4 4m4-4l-4-4" />
                          </svg>
                        </div>
                        
                      </div>
                    </div>

                    {/* Phase Selection */}
                    <div className="mb-6">
                      <label className="block text-sm font-medium text-gray-700 mb-3">
                        Fase Tanam Saat Ini
                      </label>
                      <select
                        value={land.current_phase_id || ''}
                        onChange={(e) => updateLandPhase(land.id, e.target.value)}
                        className="w-full p-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent text-base"
                      >
                        <option value="">Tidak Ada Jadwal (default)</option>
                        {plantingPhases.map((phase) => (
                          <option key={phase.id} value={phase.id}>
                            {phase.nama_fase_tanam}
                          </option>
                        ))}
                      </select>
                    </div>

                    {/* Current Phase Info */}
                    {land.current_phase_id && (
                      <div className="mb-6 p-4 bg-blue-50 rounded-lg border border-blue-200">
                        {(() => {
                          const selectedPhase = plantingPhases.find(p => p.id === land.current_phase_id);
                          return selectedPhase ? (
                            <div>
                              <p className="font-semibold text-blue-800 text-lg mb-2">{selectedPhase.nama_fase_tanam}</p>
                              <div className="grid grid-cols-3 gap-4 text-sm mb-4">
                                <div>
                                  <p className="text-blue-600 font-medium">Kebutuhan Air</p>
                                  <p className="text-blue-800 text-lg font-semibold">{selectedPhase.kebutuhan_air} L/hari</p>
                                </div>
                                <div>
                                  <p className="text-blue-600 font-medium">Target EC</p>
                                  <p className="text-blue-800 text-lg font-semibold">
                                    {selectedPhase.jenis_irigasi === 'air'
                                      ? '-'
                                      : `${selectedPhase.target_ec ?? 0} mS/cm`}
                                  </p>
                                </div>
                                <div>
                                  <p className="text-blue-600 font-medium">Jenis Irigasi</p>
                                  <span className={`inline-block px-2 py-1 rounded-full text-xs font-medium ${
                                    selectedPhase.jenis_irigasi === 'air' ? 'bg-green-100 text-green-800' :
                                    'bg-green-100 text-green-800'
                                  }`}>
                                    {selectedPhase.jenis_irigasi === 'air' ? 'Air Saja' :
                                     'Air + Nutrisi'}
                                  </span>
                                </div>
                              </div>
                              
                              {/* Irrigation Schedules for this Phase */}
                              <div className="mt-4 pt-4 border-t border-blue-200">
                                <p className="text-blue-600 font-medium mb-3">Jadwal Penyiraman</p>
                                {!land.current_phase_id ? (
                                  <div className="p-3 bg-yellow-50 rounded border border-yellow-200 text-yellow-800 text-sm">Jadwal kosong untuk lahan ini</div>
                                ) : (
                                  fertigationPhaseSchedules[land.current_phase_id] && fertigationPhaseSchedules[land.current_phase_id].length > 0 ? (
                                    <div className="space-y-2">
                                      {fertigationPhaseSchedules[land.current_phase_id].map((schedule, index) => (
                                        <div key={schedule.id || index} className="flex items-center justify-between bg-white p-2 rounded border">
                                          <div className="flex items-center space-x-3">
                                            <div className={`w-3 h-3 rounded-full ${schedule.is_active ? 'bg-green-500' : 'bg-gray-400'}`}></div>
                                            <span className="text-blue-800 font-medium">{schedule.time}</span>
                                          </div>
                                          <span className={`text-xs px-2 py-1 rounded ${
                                            schedule.is_active ? 'bg-green-100 text-green-800' : 'bg-gray-100 text-gray-600'
                                          }`}>
                                            {schedule.is_active ? 'Aktif' : 'Nonaktif'}
                                          </span>
                                        </div>
                                      ))}
                                    </div>
                                  ) : (
                                    <p className="text-blue-500 text-sm italic">Belum ada jadwal penyiraman untuk fase ini</p>
                                  )
                                )}
                              </div>
                            </div>
                          ) : null;
                        })()}
                      </div>
                    )}

                    {/* Status */}
                    <div className="text-center">
                      <div className={`inline-flex items-center px-4 py-2 rounded-full text-sm font-medium ${
                        land.current_phase_id ? 'bg-green-100 text-green-800' : 'bg-yellow-100 text-yellow-800'
                      }`}>
                        {land.current_phase_id ? 'Fase Aktif' : 'Belum Dikonfigurasi'}
                      </div>
                      <p className="text-xs text-gray-500 mt-4">
                        Jadwal penyiraman diatur di menu Konfigurasi Fase
                      </p>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {activeMenu === 'log' && (
          <div className="space-y-6">
            <div className="bg-white p-6 sm:p-8 rounded-xl shadow-sm border border-gray-100">
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
                <div>
                  <h2 className="text-xl sm:text-2xl font-bold text-gray-900">Log</h2>
                  <p className="text-sm sm:text-base text-gray-600 mt-1">Riwayat eksekusi jadwal irigasi dari perangkat</p>
                </div>
                <div className="flex flex-col sm:flex-row gap-2 sm:items-center">
                  <button
                    type="button"
                    onClick={() => loadIrrigationLogs()}
                    disabled={irrigationLogsLoading}
                    className={`px-4 py-2 rounded-lg font-medium text-sm border transition-colors ${
                      irrigationLogsLoading
                        ? 'bg-gray-100 text-gray-500 border-gray-200 cursor-not-allowed'
                        : 'bg-white text-gray-700 border-gray-300 hover:bg-gray-50'
                    }`}
                  >
                    Refresh
                  </button>
                  <select
                    value={irrigationLogsPageSize}
                    onChange={(e) => {
                      setIrrigationLogsPage(1);
                      setIrrigationLogsPageSize(Number(e.target.value));
                    }}
                    className="px-3 py-2 rounded-lg border border-gray-300 bg-white text-sm focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                    aria-label="Ukuran halaman log"
                  >
                    <option value={10}>10 / halaman</option>
                    <option value={25}>25 / halaman</option>
                    <option value={50}>50 / halaman</option>
                  </select>
                </div>
              </div>

              <div className="mt-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 text-sm text-gray-600">
                <div>
                  {irrigationLogsTotal > 0 ? (
                    <span>
                      Menampilkan {irrigationLogsFrom}–{irrigationLogsTo} dari {irrigationLogsTotal} data
                    </span>
                  ) : (
                    <span>Total 0 data</span>
                  )}
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setIrrigationLogsPage((p) => Math.max(1, p - 1))}
                    disabled={irrigationLogsLoading || irrigationLogsPage <= 1}
                    className={`px-3 py-2 rounded-lg border text-sm transition-colors ${
                      irrigationLogsLoading || irrigationLogsPage <= 1
                        ? 'bg-gray-100 text-gray-500 border-gray-200 cursor-not-allowed'
                        : 'bg-white text-gray-700 border-gray-300 hover:bg-gray-50'
                    }`}
                  >
                    Prev
                  </button>
                  <span className="text-sm text-gray-600">
                    Halaman {Math.min(irrigationLogsPage, irrigationLogsTotalPages)} / {irrigationLogsTotalPages}
                  </span>
                  <button
                    type="button"
                    onClick={() => setIrrigationLogsPage((p) => Math.min(irrigationLogsTotalPages, p + 1))}
                    disabled={irrigationLogsLoading || irrigationLogsPage >= irrigationLogsTotalPages}
                    className={`px-3 py-2 rounded-lg border text-sm transition-colors ${
                      irrigationLogsLoading || irrigationLogsPage >= irrigationLogsTotalPages
                        ? 'bg-gray-100 text-gray-500 border-gray-200 cursor-not-allowed'
                        : 'bg-white text-gray-700 border-gray-300 hover:bg-gray-50'
                    }`}
                  >
                    Next
                  </button>
                </div>
              </div>
            </div>

            {irrigationLogsError && (
              <div className="bg-red-50 text-red-700 border border-red-200 rounded-lg p-4">
                {irrigationLogsError}
              </div>
            )}

            <div className="bg-white rounded-xl shadow-sm border border-gray-100 overflow-hidden">
              <div className="overflow-x-auto">
                <table className="min-w-full divide-y divide-gray-200">
                  <thead className="bg-gray-50">
                    <tr>
                      {([
                        { key: 'created_at', label: 'Waktu' },
                        { key: 'land_name', label: 'Lahan' },
                        { key: 'schedule_time', label: 'Jadwal' },
                        { key: 'irrigation_type', label: 'Jenis' },
                        { key: 'target_ec', label: 'Target EC' },
                        { key: 'water_plan', label: 'Plan Air' },
                        { key: 'water_delivered', label: 'Terkirim' },
                        { key: 'result', label: 'Hasil' },
                        { key: 'finish_time', label: 'Selesai' },
                      ] as Array<{ key: IrrigationLogSortColumn; label: string }>).map((col) => {
                        const active = irrigationLogsSortBy === col.key;
                        const arrow = active ? (irrigationLogsSortDir === 'asc' ? '▲' : '▼') : '';
                        return (
                          <th
                            key={col.key}
                            scope="col"
                            className="px-4 py-3 text-left text-xs font-semibold text-gray-600 uppercase tracking-wider whitespace-nowrap"
                          >
                            <button
                              type="button"
                              onClick={() => handleIrrigationLogsSort(col.key)}
                              className={`inline-flex items-center gap-1 hover:text-gray-900 ${
                                active ? 'text-gray-900' : ''
                              }`}
                            >
                              <span>{col.label}</span>
                              <span className="text-[10px] leading-none">{arrow}</span>
                            </button>
                          </th>
                        );
                      })}
                    </tr>
                  </thead>
                  <tbody className="bg-white divide-y divide-gray-100">
                    {irrigationLogsLoading ? (
                      <tr>
                        <td colSpan={9} className="px-4 py-8 text-center text-sm text-gray-500">
                          Memuat data...
                        </td>
                      </tr>
                    ) : irrigationLogs.length === 0 ? (
                      <tr>
                        <td colSpan={9} className="px-4 py-8 text-center text-sm text-gray-500">
                          Belum ada log.
                        </td>
                      </tr>
                    ) : (
                      irrigationLogs.map((log) => (
                        <tr key={log.id} className="hover:bg-gray-50">
                          <td className="px-4 py-3 text-sm text-gray-700 whitespace-nowrap">
                            {formatIsoDateTime(log.created_at)}
                          </td>
                          <td className="px-4 py-3 text-sm text-gray-700 whitespace-nowrap">{log.land_name}</td>
                          <td className="px-4 py-3 text-sm text-gray-700 whitespace-nowrap">{log.schedule_time}</td>
                          <td className="px-4 py-3 text-sm text-gray-700 whitespace-nowrap">{log.irrigation_type}</td>
                          <td className="px-4 py-3 text-sm text-gray-700 whitespace-nowrap">
                            {log.target_ec === null || log.target_ec === undefined ? '-' : log.target_ec}
                          </td>
                          <td className="px-4 py-3 text-sm text-gray-700 whitespace-nowrap">
                            {log.water_plan === null || log.water_plan === undefined ? '-' : log.water_plan}
                          </td>
                          <td className="px-4 py-3 text-sm text-gray-700 whitespace-nowrap">
                            {log.water_delivered === null || log.water_delivered === undefined ? '-' : log.water_delivered}
                          </td>
                          <td className="px-4 py-3 text-sm text-gray-700 whitespace-nowrap">{log.result}</td>
                          <td className="px-4 py-3 text-sm text-gray-700 whitespace-nowrap">
                            {formatIsoDateTime(log.finish_time)}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* Settings Content - Page 3 */}
        {activeMenu === 'settings' && (
          <div className="space-y-4 sm:space-y-6">
            {/* Form untuk menambah/edit fase tanam */}
            <div className="bg-white p-4 sm:p-6 rounded-xl shadow-sm border border-gray-100">
              <h3 className="text-lg font-semibold text-gray-900 mb-4">
                {editingPhase ? 'Edit Fase Tanam' : 'Tambah Fase Tanam Baru'}
              </h3>
              
              {phaseMessage && (
                <div className={`p-3 sm:p-4 rounded-lg mb-4 text-sm sm:text-base ${
                  phaseMessage.includes('Error') 
                    ? 'bg-red-50 text-red-700 border border-red-200' 
                    : 'bg-green-50 text-green-700 border border-green-200'
                }`}>
                  {phaseMessage}
                </div>
              )}

              <form onSubmit={handlePhaseSubmit} className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">
                      Nama Fase Tanam
                    </label>
                    <input
                      type="text"
                      required
                      className="w-full p-2 sm:p-3 text-sm sm:text-base border border-gray-300 rounded-lg focus:ring-2 focus:ring-green-500 focus:border-transparent"
                      placeholder="Contoh: Fase Vegetatif"
                      value={phaseForm.nama_fase_tanam}
                      onChange={(e) => setPhaseForm(prev => ({ ...prev, nama_fase_tanam: e.target.value }))}
                    />
                  </div>

                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">
                      Jenis Irigasi
                    </label>
                    <select
                      required
                      className="w-full p-2 sm:p-3 text-sm sm:text-base border border-gray-300 rounded-lg focus:ring-2 focus:ring-green-500 focus:border-transparent"
                      value={phaseForm.jenis_irigasi}
                      onChange={(e) => setPhaseForm(prev => ({ ...prev, jenis_irigasi: e.target.value as 'air' | 'air_nutrisi' }))}
                    >
                      <option value="air_nutrisi">Air + Nutrisi</option>
                      <option value="air">Air Saja</option>
                    </select>
                  </div>
                  
                  {(phaseForm.jenis_irigasi === 'air' || phaseForm.jenis_irigasi === 'air_nutrisi') && (
                    <div>
                      <label className="block text-sm font-medium text-gray-700 mb-1">
                        Kebutuhan Air (L/hari)
                      </label>
                      <input
                        type="number"
                        step="0.1"
                        min="0"
                        required
                        className="w-full p-2 sm:p-3 text-sm sm:text-base border border-gray-300 rounded-lg focus:ring-2 focus:ring-green-500 focus:border-transparent"
                        placeholder="Contoh: 2.5"
                        value={phaseForm.kebutuhan_air}
                        onChange={(e) => setPhaseForm(prev => ({ ...prev, kebutuhan_air: e.target.value }))}
                      />
                    </div>
                  )}
                  
                  {phaseForm.jenis_irigasi === 'air_nutrisi' && (
                    <div>
                      <label className="block text-sm font-medium text-gray-700 mb-1">
                        Target EC (mS/cm)
                      </label>
                      <input
                        type="number"
                        step="0.1"
                        min="0"
                        required
                        className="w-full p-2 sm:p-3 text-sm sm:text-base border border-gray-300 rounded-lg focus:ring-2 focus:ring-green-500 focus:border-transparent"
                        placeholder="Contoh: 1.2"
                        value={phaseForm.target_ec}
                        onChange={(e) => setPhaseForm(prev => ({ ...prev, target_ec: e.target.value }))}
                      />
                    </div>
                  )}
                </div>
                
                <div className="flex flex-col sm:flex-row gap-2 sm:gap-3">
                  <button
                    type="submit"
                    disabled={isPhaseLoading}
                    className="bg-blue-600 text-white px-3 sm:px-4 py-2 rounded-lg hover:bg-blue-700 transition-colors font-medium text-sm sm:text-base disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    {isPhaseLoading ? 'Menyimpan...' : (editingPhase ? 'Update Fase' : 'Tambah Fase')}
                  </button>
                  
                  {editingPhase && (
                    <button
                      type="button"
                      onClick={handleCancelEdit}
                      className="bg-gray-500 text-white px-3 sm:px-4 py-2 rounded-lg hover:bg-gray-600 transition-colors font-medium text-sm sm:text-base"
                    >
                      Batal
                    </button>
                  )}
                </div>
              </form>
            </div>

            {/* Tabel fase tanam */}
            <div className="bg-white p-4 sm:p-6 rounded-xl shadow-sm border border-gray-100 overflow-hidden">
              <h3 className="text-lg font-semibold text-gray-900 mb-4">Daftar Fase Tanam</h3>
              
              {plantingPhases.length === 0 ? (
                <div className="text-center py-6 sm:py-8">
                  <div className="w-12 h-12 sm:w-16 sm:h-16 bg-gray-100 rounded-full flex items-center justify-center mx-auto mb-3 sm:mb-4">
                    <svg className="w-6 h-6 sm:w-8 sm:h-8 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 6V4m0 2a2 2 0 100 4m0-4a2 2 0 110 4m-6 8a2 2 0 100-4m0 4a2 2 0 100 4m0-4v2m0-6V4m6 6v10m6-2a2 2 0 100-4m0 4a2 2 0 100 4m0-4v2m0-6V4" />
                    </svg>
                  </div>
                  <p className="text-gray-500 text-sm sm:text-base">Belum ada fase tanam yang ditambahkan.</p>
                  <p className="text-xs sm:text-sm text-gray-400 mt-1">Gunakan form di atas untuk menambah fase tanam baru.</p>
                </div>
              ) : (
                <div className="overflow-x-auto -mx-4 sm:mx-0">
                  <table className="min-w-full">
                    <thead>
                      <tr className="border-b border-gray-200">
                        <th className="text-left py-2 sm:py-3 px-3 sm:px-4 font-semibold text-gray-700 text-sm sm:text-base">Nama Fase</th>
                        <th className="text-left py-2 sm:py-3 px-3 sm:px-4 font-semibold text-gray-700 text-sm sm:text-base">Kebutuhan Air</th>
                        <th className="text-left py-2 sm:py-3 px-3 sm:px-4 font-semibold text-gray-700 text-sm sm:text-base">Target EC</th>
                        <th className="text-left py-2 sm:py-3 px-3 sm:px-4 font-semibold text-gray-700 text-sm sm:text-base">Jenis Irigasi</th>
                        <th className="text-left py-2 sm:py-3 px-3 sm:px-4 font-semibold text-gray-700 text-sm sm:text-base hidden sm:table-cell">Tanggal Dibuat</th>
                        <th className="text-center py-2 sm:py-3 px-3 sm:px-4 font-semibold text-gray-700 text-sm sm:text-base">Aksi</th>
                      </tr>
                    </thead>
                    <tbody>
                      {plantingPhases.map((phase) => (
                        <tr key={phase.id} className="border-b border-gray-100 hover:bg-gray-50">
                          <td className="py-2 sm:py-3 px-3 sm:px-4 font-medium text-gray-900 text-sm sm:text-base">{phase.nama_fase_tanam}</td>
                          <td className="py-2 sm:py-3 px-3 sm:px-4 text-gray-700 text-sm sm:text-base">{phase.kebutuhan_air} L/hari</td>
                          <td className="py-2 sm:py-3 px-3 sm:px-4 text-gray-700 text-sm sm:text-base">
                            {phase.jenis_irigasi === 'air' ? '-' : `${phase.target_ec ?? 0} mS/cm`}
                          </td>
                          <td className="py-2 sm:py-3 px-3 sm:px-4 text-gray-700 text-sm sm:text-base">
                            <span className={`px-2 py-1 rounded-full text-xs font-medium ${
                              phase.jenis_irigasi === 'air' ? 'bg-green-100 text-green-800' :
                              'bg-green-100 text-green-800'
                            }`}>
                              {phase.jenis_irigasi === 'air' ? 'Air Saja' :
                               'Air + Nutrisi'}
                            </span>
                          </td>
                          <td className="py-2 sm:py-3 px-3 sm:px-4 text-gray-500 text-xs sm:text-sm hidden sm:table-cell">
                            {phase.created_at ? new Date(phase.created_at).toLocaleDateString('id-ID') : '-'}
                          </td>
                          <td className="py-2 sm:py-3 px-3 sm:px-4 text-center">
                            <div className="flex flex-col sm:flex-row justify-center gap-1 sm:gap-2">
                              <button
                                onClick={() => handleEditPhase(phase)}
                                className="bg-blue-500 text-white px-2 sm:px-3 py-1 rounded text-xs sm:text-sm hover:bg-blue-600 transition-colors"
                              >
                                Edit
                              </button>
                              <button
                                onClick={() => {
                                  setSelectedPhaseForSchedule(phase.id!);
                                  loadPhaseIrrigationSchedules(phase.id!);
                                }}
                                className="bg-green-500 text-white px-2 sm:px-3 py-1 rounded text-xs sm:text-sm hover:bg-green-600 transition-colors"
                              >
                                Jadwal
                              </button>
                              <button
                                onClick={() => handleDeletePhase(phase.id!)}
                                className="bg-red-500 text-white px-2 sm:px-3 py-1 rounded text-xs sm:text-sm hover:bg-red-600 transition-colors"
                              >
                                Hapus
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            {/* Jadwal Penyiraman per Fase */}
            {selectedPhaseForSchedule && (
              <div className="bg-white p-6 md:p-8 rounded-xl shadow-sm border border-gray-100">
                <div className="flex justify-between items-center flex-wrap gap-3 mb-4">
                  <h3 className="text-lg md:text-xl font-semibold text-gray-900">
                    Jadwal Penyiraman - {plantingPhases.find(p => p.id === selectedPhaseForSchedule)?.nama_fase_tanam}
                  </h3>
                  <button
                    onClick={() => {
                      setSelectedPhaseForSchedule(null);
                      setPhaseIrrigationSchedules([]);
                    }}
                    className="text-gray-500 hover:text-gray-700"
                  >
                    <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                    </svg>
                  </button>
                </div>

                {/* Form tambah jadwal */}
                <div className="mb-6 p-4 md:p-6 bg-gray-50 rounded-lg">
                  <h4 className="text-md font-medium text-gray-900 mb-3">Tambah Jadwal Penyiraman</h4>
                  <div className="flex flex-col sm:flex-row gap-3 sm:gap-4 items-stretch sm:items-end">
                    <div className="flex-1 min-w-0">
                      <label className="block text-sm font-medium text-gray-700 mb-1">Waktu Penyiraman</label>
                      <TimeHMInput
                        value={phaseScheduleForm.time}
                        onChange={(v) => {
                          setPhaseScheduleForm({ time: v });
                          setPhaseScheduleError('');
                        }}
                        className="w-full p-3 md:p-3.5 border border-gray-300 rounded-lg focus-within:ring-2 focus-within:ring-green-500 focus-within:border-transparent bg-white"
                      />
                    </div>
                    <button
                      onClick={() => addPhaseIrrigationSchedule(selectedPhaseForSchedule)}
                      disabled={isPhaseScheduleLoading || !!phaseScheduleError || !phaseScheduleForm.time}
                      className="w-full sm:w-auto min-w-[140px] bg-green-600 text-white px-4 py-3 rounded-lg hover:bg-green-700 transition-colors font-medium disabled:opacity-50 disabled:cursor-not-allowed"
                    >
                      {isPhaseScheduleLoading ? 'Menambah...' : 'Tambah'}
                    </button>
                  </div>
                </div>

                {/* Daftar jadwal */}
                <div>
                  <h4 className="text-md font-medium text-gray-900 mb-3">Daftar Jadwal Penyiraman</h4>
                  {phaseIrrigationSchedules.length === 0 ? (
                    <div className="text-center py-6">
                      <p className="text-gray-500">Belum ada jadwal penyiraman untuk fase ini.</p>
                    </div>
                  ) : (
                    <div className="space-y-3">
                      {phaseIrrigationSchedules.map((schedule) => (
                        <div key={schedule.id} className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3 md:p-4 bg-gray-50 rounded-lg">
                          <div className="flex items-center gap-3 md:gap-4 flex-wrap">
                            <TimeHMInput
                              value={schedule.time}
                              onChange={(v) =>
                                updatePhaseIrrigationScheduleField(
                                  schedule.id,
                                  selectedPhaseForSchedule,
                                  'time',
                                  v
                                )
                              }
                              className="w-full sm:w-auto p-2.5 md:p-3 border border-gray-300 rounded focus-within:ring-2 focus-within:ring-green-500 focus-within:border-transparent bg-white"
                            />
                            <label className="flex items-center gap-2">
                              <input
                                type="checkbox"
                                checked={schedule.is_active}
                                onChange={(e) => updatePhaseIrrigationScheduleField(schedule.id, selectedPhaseForSchedule, 'is_active', e.target.checked)}
                                className="rounded border-gray-300 text-green-600 focus:ring-green-500"
                              />
                              <span className="text-sm text-gray-700">Aktif</span>
                            </label>
                          </div>
                          <button
                            onClick={() => removePhaseIrrigationSchedule(schedule.id, selectedPhaseForSchedule)}
                            className="self-start sm:self-auto text-red-500 hover:text-red-700 p-1"
                          >
                            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                            </svg>
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        )}

        {/* Account Content - Page 4 */}
        {activeMenu === 'account' && (
          <div className="space-y-4 sm:space-y-6">
            <div className="bg-white p-4 sm:p-6 lg:p-8 rounded-xl shadow-sm border border-gray-100">
              <div className="text-center">
                <div className="w-12 h-12 sm:w-16 sm:h-16 bg-blue-100 rounded-full flex items-center justify-center mx-auto mb-3 sm:mb-4">
                  <svg className="w-6 h-6 sm:w-8 sm:h-8 text-blue-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" />
                  </svg>
                </div>
                <h2 className="text-xl sm:text-2xl font-bold text-gray-900 mb-1 sm:mb-2">Informasi Akun</h2>
                <p className="text-sm sm:text-base text-gray-600 mb-4 sm:mb-6">Kelola informasi akun dan keamanan Anda di sini.</p>
              </div>
            </div>
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 sm:gap-6">
              {/* User Information */}
              <div className="bg-white p-4 sm:p-6 rounded-xl shadow-sm border border-gray-100">
                <div className="flex items-center justify-between gap-3 mb-4">
                  <h3 className="text-lg font-semibold text-gray-900">Informasi Pengguna</h3>
                  {!isProfileEditing ? (
                    <button
                      type="button"
                      onClick={() => {
                        setUpdateMessage('');
                        setProfileDraft({ full_name: userProfile.full_name, phone: userProfile.phone });
                        setIsProfileEditing(true);
                      }}
                      className="text-sm font-medium text-blue-600 hover:text-blue-700"
                    >
                      Edit Profil
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        setUpdateMessage('');
                        setProfileDraft({ full_name: userProfile.full_name, phone: userProfile.phone });
                        setIsProfileEditing(false);
                      }}
                      className="text-sm font-medium text-gray-600 hover:text-gray-700"
                      disabled={isUpdating}
                    >
                      Batal
                    </button>
                  )}
                </div>
                <div className="space-y-4">
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">Email</label>
                    <div className="p-2 sm:p-3 bg-gray-50 rounded-lg">
                      <p className="text-sm sm:text-base text-gray-900">{userProfile.email || 'Tidak tersedia'}</p>
                    </div>
                  </div>
                  {!isProfileEditing ? (
                    <div className="rounded-lg border border-gray-200 overflow-hidden">
                      <div className="flex items-center justify-between px-3 sm:px-4 py-3">
                        <span className="text-sm text-gray-600">Nama Lengkap</span>
                        <span className="text-sm sm:text-base font-medium text-gray-900">
                          {userProfile.full_name || '-'}
                        </span>
                      </div>
                      <div className="h-px bg-gray-200" />
                      <div className="flex items-center justify-between px-3 sm:px-4 py-3">
                        <span className="text-sm text-gray-600">Nomor Telepon</span>
                        <span className="text-sm sm:text-base font-medium text-gray-900">
                          {userProfile.phone || '-'}
                        </span>
                      </div>
                    </div>
                  ) : (
                    <>
                      <div>
                        <label className="block text-sm font-medium text-gray-700 mb-1">Nama Lengkap</label>
                        <input
                          type="text"
                          className="w-full p-2 sm:p-3 text-sm sm:text-base border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                          placeholder="Masukkan nama lengkap"
                          value={profileDraft.full_name}
                          onChange={(e) => setProfileDraft(prev => ({ ...prev, full_name: e.target.value }))}
                          disabled={isUpdating}
                        />
                      </div>
                      <div>
                        <label className="block text-sm font-medium text-gray-700 mb-1">Nomor Telepon</label>
                        <input
                          type="tel"
                          className="w-full p-2 sm:p-3 text-sm sm:text-base border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                          placeholder="Masukkan nomor telepon"
                          value={profileDraft.phone}
                          onChange={(e) => setProfileDraft(prev => ({ ...prev, phone: e.target.value }))}
                          disabled={isUpdating}
                        />
                      </div>
                    </>
                  )}
                  {updateMessage && (isProfileEditing || updateMessage.toLowerCase().includes('profil')) && (
                    <div className={`p-3 rounded-lg text-sm sm:text-base ${
                      updateMessage.includes('Error') || updateMessage.includes('tidak cocok') || updateMessage.includes('minimal')
                        ? 'bg-red-50 text-red-700 border border-red-200'
                        : 'bg-green-50 text-green-700 border border-green-200'
                    }`}>
                      {updateMessage}
                    </div>
                  )}
                  {isProfileEditing && (
                    <button
                      type="button"
                      onClick={async () => {
                        const ok = await handleUpdateProfile(profileDraft);
                        if (ok) setIsProfileEditing(false);
                      }}
                      disabled={isUpdating}
                      className="w-full bg-blue-600 text-white py-2 sm:py-3 px-3 sm:px-4 rounded-lg hover:bg-blue-700 transition-colors font-medium text-sm sm:text-base disabled:opacity-50 disabled:cursor-not-allowed"
                    >
                      {isUpdating ? 'Menyimpan...' : 'Simpan Perubahan'}
                    </button>
                  )}
                </div>
              </div>
              
              {/* Password Update */}
              <div className="bg-white p-4 sm:p-6 rounded-xl shadow-sm border border-gray-100">
                <div className="flex items-center justify-between gap-3 mb-4">
                  <h3 className="text-lg font-semibold text-gray-900">Keamanan</h3>
                  {!isPasswordEditing ? (
                    <button
                      type="button"
                      onClick={() => {
                        setUpdateMessage('');
                        setIsPasswordEditing(true);
                      }}
                      className="text-sm font-medium text-blue-600 hover:text-blue-700"
                    >
                      Ubah Password
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        setUpdateMessage('');
                        setPasswordForm({ currentPassword: '', newPassword: '', confirmPassword: '' });
                        setIsPasswordEditing(false);
                      }}
                      className="text-sm font-medium text-gray-600 hover:text-gray-700"
                      disabled={isUpdating}
                    >
                      Batal
                    </button>
                  )}
                </div>
                <div className="space-y-4">
                  {!isPasswordEditing ? (
                    <div className="rounded-lg border border-gray-200 overflow-hidden">
                      <div className="flex items-center justify-between px-3 sm:px-4 py-3">
                        <span className="text-sm text-gray-600">Password</span>
                        <span className="text-sm sm:text-base font-medium text-gray-900">••••••••</span>
                      </div>
                    </div>
                  ) : (
                    <>
                      <div>
                        <label className="block text-sm font-medium text-gray-700 mb-1">Password Saat Ini</label>
                        <input
                          type="password"
                          className="w-full p-2 sm:p-3 text-sm sm:text-base border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                          placeholder="Masukkan password saat ini"
                          value={passwordForm.currentPassword}
                          onChange={(e) => setPasswordForm(prev => ({ ...prev, currentPassword: e.target.value }))}
                          disabled={isUpdating}
                        />
                      </div>
                      <div>
                        <label className="block text-sm font-medium text-gray-700 mb-1">Password Baru</label>
                        <input
                          type="password"
                          className="w-full p-2 sm:p-3 text-sm sm:text-base border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                          placeholder="Masukkan password baru"
                          value={passwordForm.newPassword}
                          onChange={(e) => setPasswordForm(prev => ({ ...prev, newPassword: e.target.value }))}
                          disabled={isUpdating}
                        />
                      </div>
                      <div>
                        <label className="block text-sm font-medium text-gray-700 mb-1">Konfirmasi Password Baru</label>
                        <input
                          type="password"
                          className="w-full p-2 sm:p-3 text-sm sm:text-base border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                          placeholder="Konfirmasi password baru"
                          value={passwordForm.confirmPassword}
                          onChange={(e) => setPasswordForm(prev => ({ ...prev, confirmPassword: e.target.value }))}
                          disabled={isUpdating}
                        />
                      </div>
                    </>
                  )}
                  {updateMessage && (isPasswordEditing || updateMessage.toLowerCase().includes('password')) && (
                    <div className={`p-3 rounded-lg text-sm sm:text-base ${
                      updateMessage.includes('Error') || updateMessage.includes('tidak cocok') || updateMessage.includes('minimal')
                        ? 'bg-red-50 text-red-700 border border-red-200'
                        : 'bg-green-50 text-green-700 border border-green-200'
                    }`}>
                      {updateMessage}
                    </div>
                  )}
                  {isPasswordEditing && (
                    <button 
                      type="button"
                      onClick={async () => {
                        const ok = await handleUpdatePassword();
                        if (ok) setIsPasswordEditing(false);
                      }}
                      disabled={isUpdating}
                      className="w-full bg-red-600 text-white py-2 sm:py-3 px-3 sm:px-4 rounded-lg hover:bg-red-700 transition-colors font-medium text-sm sm:text-base disabled:opacity-50 disabled:cursor-not-allowed"
                    >
                      {isUpdating ? 'Mengubah...' : 'Simpan Password'}
                    </button>
                  )}
                </div>
              </div>
            </div>
            
          </div>
        )}
      </div>
    </div>
  );
}

  const normalizeTime = (t: string) => {
    const parts = String(t).split(':');
    const hh = (parts[0] || '00').padStart(2, '0');
    const mm = (parts[1] || '00').padStart(2, '0');
    return `${hh}:${mm}`;
  };

type TimeHMInputProps = {
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
  className?: string;
};

function TimeHMInput({ value, onChange, disabled, className }: TimeHMInputProps) {
  const rootRef = useRef<HTMLDivElement | null>(null);
  const [hh, setHh] = useState('');
  const [mm, setMm] = useState('');

  useEffect(() => {
    const [hRaw, mRaw] = String(value || '').split(':');
    setHh((hRaw || '00').replace(/\D/g, '').slice(0, 2).padStart(2, '0'));
    setMm((mRaw || '00').replace(/\D/g, '').slice(0, 2).padStart(2, '0'));
  }, [value]);

  const clampInt = (n: number, min: number, max: number) => Math.max(min, Math.min(max, n));
  const pad2 = (n: number) => String(n).padStart(2, '0');
  const sanitize2 = (raw: string) => raw.replace(/\D/g, '').slice(0, 2);

  const commit = (hStr: string, mStr: string) => {
    const hNum = clampInt(Number(hStr || '0'), 0, 23);
    const mNum = clampInt(Number(mStr || '0'), 0, 59);
    const next = `${pad2(hNum)}:${pad2(mNum)}`;
    setHh(pad2(hNum));
    setMm(pad2(mNum));
    onChange(next);
  };

  const handleBlur = (e: React.FocusEvent) => {
    const next = e.relatedTarget as Node | null;
    if (rootRef.current && next && rootRef.current.contains(next)) return;
    commit(hh, mm);
  };

  return (
    <div
      ref={rootRef}
      onBlur={handleBlur}
      className={`flex items-center ${className || ''}`}
      aria-label="Time input"
    >
      <input
        type="text"
        inputMode="numeric"
        pattern="[0-9]*"
        maxLength={2}
        value={hh}
        disabled={disabled}
        onChange={(e) => {
          const nextH = sanitize2(e.target.value);
          setHh(nextH);
          if (nextH.length === 2 && mm.length === 2) commit(nextH, mm);
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter') commit(hh, mm);
        }}
        className="w-10 sm:w-12 text-center outline-none bg-transparent"
      />
      <span className="px-1 text-gray-500 select-none">:</span>
      <input
        type="text"
        inputMode="numeric"
        pattern="[0-9]*"
        maxLength={2}
        value={mm}
        disabled={disabled}
        onChange={(e) => {
          const nextM = sanitize2(e.target.value);
          setMm(nextM);
          if (hh.length === 2 && nextM.length === 2) commit(hh, nextM);
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter') commit(hh, mm);
        }}
        className="w-10 sm:w-12 text-center outline-none bg-transparent"
      />
    </div>
  );
}

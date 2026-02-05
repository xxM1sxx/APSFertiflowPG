import { Pool } from 'pg';
import { createHmac, pbkdf2Sync, randomBytes, timingSafeEqual, randomUUID } from 'node:crypto';

const sessionCookieName = 'silagung_session';
const sessionDurationMs = 7 * 24 * 60 * 60 * 1000;

let pool: Pool | null = null;

function getEnvValue(...keys: string[]) {
  for (const key of keys) {
    const value = process.env[key];
    if (value && value.trim()) return value.trim();
  }
  return '';
}

function getPool() {
  if (pool) return pool;

  const host = getEnvValue('PGHOST', 'POSTGRES_HOST', 'DB_HOST');
  const portRaw = getEnvValue('PGPORT', 'POSTGRES_PORT', 'DB_PORT') || '5432';
  const database = getEnvValue('PGDATABASE', 'POSTGRES_DB', 'DB_NAME');
  const user = getEnvValue('PGUSER', 'POSTGRES_USER', 'DB_USER');
  const password = getEnvValue('PGPASSWORD', 'POSTGRES_PASSWORD', 'DB_PASSWORD');
  const sslMode = getEnvValue('PGSSLMODE', 'POSTGRES_SSL', 'DB_SSL');

  if (!host || !database || !user) {
    throw new Error('Missing PostgreSQL environment variables');
  }

  const useSsl = ['require', 'true', '1', 'yes'].includes(sslMode.toLowerCase());

  pool = new Pool({
    host,
    port: Number(portRaw || 5432),
    database,
    user,
    password,
    ssl: useSsl ? { rejectUnauthorized: false } : undefined
  });

  return pool;
}

function parseCookies(header: string | null) {
  const cookies: Record<string, string> = {};
  if (!header) return cookies;
  const parts = header.split(';');
  for (const part of parts) {
    const [rawKey, ...rawValue] = part.split('=');
    const key = rawKey.trim();
    const value = rawValue.join('=').trim();
    if (key) cookies[key] = decodeURIComponent(value);
  }
  return cookies;
}

function getSessionSecret() {
  const secret = getEnvValue('APP_SESSION_SECRET', 'SESSION_SECRET');
  if (!secret) {
    throw new Error('Missing APP_SESSION_SECRET');
  }
  return secret;
}

function createSessionToken(userId: string) {
  const exp = Date.now() + sessionDurationMs;
  const payload = JSON.stringify({ sub: userId, exp });
  const payloadB64 = Buffer.from(payload).toString('base64url');
  const signature = createHmac('sha256', getSessionSecret())
    .update(payloadB64)
    .digest('base64url');
  return `${payloadB64}.${signature}`;
}

function verifySessionToken(token: string) {
  const [payloadB64, signature] = token.split('.');
  if (!payloadB64 || !signature) return null;
  const expected = createHmac('sha256', getSessionSecret())
    .update(payloadB64)
    .digest('base64url');
  const expectedBuf = Buffer.from(expected);
  const actualBuf = Buffer.from(signature);
  if (expectedBuf.length !== actualBuf.length) return null;
  if (!timingSafeEqual(expectedBuf, actualBuf)) return null;
  const payload = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8')) as { sub: string; exp: number };
  if (!payload.sub || !payload.exp || payload.exp < Date.now()) return null;
  return payload.sub;
}

function getSessionUserId(request: Request) {
  const cookieHeader = request.headers.get('cookie');
  const cookies = parseCookies(cookieHeader);
  const token = cookies[sessionCookieName];
  if (!token) return null;
  return verifySessionToken(token);
}

function formatUser(row: any) {
  if (!row) return null;
  return {
    id: row.id,
    email: row.email,
    user_metadata: {
      full_name: row.full_name ?? '',
      phone: row.phone ?? ''
    }
  };
}

function hashPassword(password: string) {
  const iterations = 120000;
  const salt = randomBytes(16).toString('base64url');
  const hash = pbkdf2Sync(password, salt, iterations, 32, 'sha256').toString('base64url');
  return `pbkdf2$${iterations}$${salt}$${hash}`;
}

function verifyPassword(password: string, stored: string) {
  const [algo, iterationsRaw, salt, hash] = stored.split('$');
  if (algo !== 'pbkdf2') return false;
  const iterations = Number(iterationsRaw);
  if (!iterations || !salt || !hash) return false;
  const computed = pbkdf2Sync(password, salt, iterations, 32, 'sha256').toString('base64url');
  const expectedBuf = Buffer.from(hash);
  const actualBuf = Buffer.from(computed);
  if (expectedBuf.length !== actualBuf.length) return false;
  return timingSafeEqual(expectedBuf, actualBuf);
}

function buildUpdate(updates: Record<string, any>, allowed: string[]) {
  const sets: string[] = [];
  const values: any[] = [];
  for (const key of allowed) {
    if (updates[key] !== undefined) {
      values.push(updates[key]);
      sets.push(`${key} = $${values.length}`);
    }
  }
  return { sets, values };
}

function respondJson(payload: any, status = 200, headers?: Headers) {
  const finalHeaders = headers ? new Headers(headers) : new Headers();
  if (!finalHeaders.has('Content-Type')) {
    finalHeaders.set('Content-Type', 'application/json');
  }
  return new Response(JSON.stringify(payload), { status, headers: finalHeaders });
}

function jsonError(message: string, status = 400) {
  return respondJson({ data: null, error: { message } }, status);
}

function sessionCookie(token: string, expiresAt: number) {
  const secure = process.env.NODE_ENV === 'production';
  const maxAge = Math.max(0, Math.floor((expiresAt - Date.now()) / 1000));
  return [
    `${sessionCookieName}=${encodeURIComponent(token)}`,
    `Path=/`,
    `HttpOnly`,
    `SameSite=Lax`,
    `Max-Age=${maxAge}`,
    secure ? 'Secure' : ''
  ].filter(Boolean).join('; ');
}

function clearSessionCookie() {
  const secure = process.env.NODE_ENV === 'production';
  return [
    `${sessionCookieName}=`,
    `Path=/`,
    `HttpOnly`,
    `SameSite=Lax`,
    `Max-Age=0`,
    secure ? 'Secure' : ''
  ].filter(Boolean).join('; ');
}

function getSegments(pathname: string) {
  return pathname.replace(/^\/api\/?/, '').split('/').filter(Boolean);
}

export async function loader({ request }: { request: Request }) {
  try {
    const { pathname, searchParams } = new URL(request.url);
    const segments = getSegments(pathname);

    if (segments.length === 0) {
      return jsonError('Not found', 404);
    }

    const pool = getPool();

    if (segments[0] === 'auth' && segments[1] === 'session') {
      const userId = getSessionUserId(request);
      if (!userId) {
        return respondJson({ data: { session: null }, error: null });
      }
      const { rows } = await pool.query('select id, email, full_name, phone from public.users where id = $1', [userId]);
      const user = formatUser(rows[0]);
      if (!user) {
        return respondJson({ data: { session: null }, error: null });
      }
      return respondJson({ data: { session: { user } }, error: null });
    }

    if (segments[0] === 'planting-phases') {
      const { rows } = await pool.query('select * from public.planting_phases order by created_at desc');
      return respondJson({ data: rows, error: null });
    }

    if (segments[0] === 'fertigation-lands') {
      const { rows } = await pool.query('select * from public.fertigation_lands order by name asc');
      return respondJson({ data: rows, error: null });
    }

    if (segments[0] === 'irrigation-schedules') {
      const landId = searchParams.get('landId');
      const phaseId = searchParams.get('phaseId');
      const conditions: string[] = [];
      const values: any[] = [];
      if (landId) {
        values.push(landId);
        conditions.push(`land_id = $${values.length}`);
      }
      if (phaseId) {
        values.push(phaseId);
        conditions.push(`phase_id = $${values.length}`);
      }
      const where = conditions.length ? `where ${conditions.join(' and ')}` : '';
      const { rows } = await pool.query(`select * from public.irrigation_schedules ${where} order by time asc`, values);
      return respondJson({ data: rows, error: null });
    }

    if (segments[0] === 'irrigation-logs') {
      const userId = getSessionUserId(request);
      if (!userId) {
        return jsonError('User not authenticated', 401);
      }

      const page = Math.max(1, Number(searchParams.get('page') || '1'));
      const pageSize = Math.max(1, Number(searchParams.get('pageSize') || '10'));
      const sortBy = String(searchParams.get('sortBy') || 'created_at');
      const sortDirection = String(searchParams.get('sortDirection') || 'desc').toLowerCase() === 'asc' ? 'asc' : 'desc';
      const allowedSort = ['created_at', 'land_name', 'schedule_time', 'irrigation_type', 'target_ec', 'water_plan', 'water_delivered', 'result', 'finish_time'];
      const orderBy = allowedSort.includes(sortBy) ? sortBy : 'created_at';
      const offset = (page - 1) * pageSize;

      const countResult = await pool.query('select count(*)::int as count from public.irrigation_logs where user_id = $1', [userId]);
      const { rows } = await pool.query(
        `select * from public.irrigation_logs where user_id = $1 order by ${orderBy} ${sortDirection} limit $2 offset $3`,
        [userId, pageSize, offset]
      );

      return respondJson({ data: rows, count: countResult.rows[0]?.count ?? 0, error: null });
    }

    if (segments[0] === 'sensor-readings' && segments[1] === 'latest') {
      const userId = getSessionUserId(request);
      if (userId) {
        const { rows } = await pool.query('select * from public.sensor_readings where user_id = $1 order by created_at desc limit 1', [userId]);
        return respondJson({ data: rows[0] ?? null, error: null });
      }
      const { rows } = await pool.query('select * from public.sensor_readings order by created_at desc limit 1');
      return respondJson({ data: rows[0] ?? null, error: null });
    }

    if (segments[0] === 'user-mqtt-ids' && segments[1]) {
      const { rows } = await pool.query('select mqtt_id from public.user_mqtt_ids where user_id = $1', [segments[1]]);
      return respondJson({ data: rows[0] ?? null, error: null });
    }

    if (segments[0] === 'valve-status') {
      const userId = getSessionUserId(request);
      if (!userId) {
        return jsonError('User not authenticated', 401);
      }
      const { rows } = await pool.query('select * from public.valve_status where user_id = $1', [userId]);
      return respondJson({ data: rows[0] ?? null, error: null });
    }

    return jsonError('Not found', 404);
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Internal Server Error';
    return respondJson({ data: null, error: { message } }, 500);
  }
}

export async function action({ request }: { request: Request }) {
  try {
    const { pathname } = new URL(request.url);
    const segments = getSegments(pathname);

    if (segments.length === 0) {
      return jsonError('Not found', 404);
    }

    const pool = getPool();
    const method = request.method.toUpperCase();

    if (segments[0] === 'auth' && segments[1] === 'register' && method === 'POST') {
      const body = await request.json();
      const email = String(body?.email || '').trim().toLowerCase();
      const password = String(body?.password || '');
      const name = body?.name ? String(body.name).trim() : '';
      const phone = body?.phone ? String(body.phone).trim() : '';
      if (!email || !password) {
        return jsonError('Email dan password wajib diisi');
      }

      const existing = await pool.query('select id from public.users where email = $1', [email]);
      if (existing.rows.length > 0) {
        return jsonError('Email sudah terdaftar');
      }

      const passwordHash = hashPassword(password);
      const result = await pool.query(
        'insert into public.users (email, password_hash, full_name, phone) values ($1, $2, $3, $4) returning id, email, full_name, phone',
        [email, passwordHash, name, phone]
      );
      return respondJson({ data: { user: formatUser(result.rows[0]) }, error: null }, 201);
    }

    if (segments[0] === 'auth' && segments[1] === 'login' && method === 'POST') {
      const body = await request.json();
      const email = String(body?.email || '').trim().toLowerCase();
      const password = String(body?.password || '');
      if (!email || !password) {
        return jsonError('Email dan password wajib diisi');
      }

      const { rows } = await pool.query('select id, email, full_name, phone, password_hash from public.users where email = $1', [email]);
      const user = rows[0];
      if (!user || !user.password_hash || !verifyPassword(password, user.password_hash)) {
        return jsonError('Email atau password salah', 401);
      }

      const token = createSessionToken(user.id);
      const payload = JSON.parse(Buffer.from(token.split('.')[0], 'base64url').toString('utf8')) as { exp: number };
      const headers = new Headers();
      headers.set('Set-Cookie', sessionCookie(token, payload.exp));

      return respondJson({ data: { session: { user: formatUser(user) } }, error: null }, 200, headers);
    }

    if (segments[0] === 'auth' && segments[1] === 'logout' && method === 'POST') {
      const headers = new Headers();
      headers.set('Set-Cookie', clearSessionCookie());
      return respondJson({ data: null, error: null }, 200, headers);
    }

    if (segments[0] === 'auth' && segments[1] === 'password' && method === 'POST') {
      const userId = getSessionUserId(request);
      if (!userId) {
        return jsonError('User not authenticated', 401);
      }
      const body = await request.json();
      const newPassword = String(body?.newPassword || '');
      if (!newPassword) {
        return jsonError('Password baru wajib diisi');
      }
      const passwordHash = hashPassword(newPassword);
      await pool.query('update public.users set password_hash = $1, updated_at = now() where id = $2', [passwordHash, userId]);
      return respondJson({ data: null, error: null });
    }

    if (segments[0] === 'auth' && segments[1] === 'profile' && method === 'POST') {
      const userId = getSessionUserId(request);
      if (!userId) {
        return jsonError('User not authenticated', 401);
      }
      const body = await request.json();
      const updates = buildUpdate(body || {}, ['full_name', 'phone']);
      if (updates.sets.length === 0) {
        return jsonError('Tidak ada data yang diperbarui');
      }
      updates.values.push(userId);
      const query = `update public.users set ${updates.sets.join(', ')}, updated_at = now() where id = $${updates.values.length} returning id, email, full_name, phone`;
      const result = await pool.query(query, updates.values);
      return respondJson({ data: { user: formatUser(result.rows[0]) }, error: null });
    }

    if (segments[0] === 'sensor-readings' && method === 'POST') {
      const userId = getSessionUserId(request);
      if (!userId) {
        return jsonError('User not authenticated', 401);
      }
      const body = await request.json();
      const row = {
        user_id: userId,
        water_flow: body?.water_flow ?? 0,
        pressure: body?.pressure ?? 0,
        ec: body?.ec ?? 0,
        ultrasonic1: body?.ultrasonic1 ?? 0,
        ultrasonic2: body?.ultrasonic2 ?? 0,
        mqtt_client_id: body?.device_id || 'esp32-default'
      };
      const result = await pool.query(
        'insert into public.sensor_readings (user_id, water_flow, pressure, ec, ultrasonic1, ultrasonic2, mqtt_client_id) values ($1, $2, $3, $4, $5, $6, $7) returning *',
        [row.user_id, row.water_flow, row.pressure, row.ec, row.ultrasonic1, row.ultrasonic2, row.mqtt_client_id]
      );
      return respondJson({ data: result.rows[0], error: null });
    }

    if (segments[0] === 'planting-phases' && method === 'POST') {
      const body = await request.json();
      const result = await pool.query(
        'insert into public.planting_phases (nama_fase_tanam, kebutuhan_air, target_ec, jenis_irigasi) values ($1, $2, $3, $4) returning *',
        [body?.nama_fase_tanam, body?.kebutuhan_air ?? null, body?.target_ec ?? null, body?.jenis_irigasi]
      );
      return respondJson({ data: result.rows[0], error: null });
    }

    if (segments[0] === 'planting-phases' && segments[1] && method === 'PATCH') {
      const body = await request.json();
      const updates = buildUpdate(body || {}, ['nama_fase_tanam', 'kebutuhan_air', 'target_ec', 'jenis_irigasi']);
      if (updates.sets.length === 0) {
        return jsonError('Tidak ada data yang diperbarui');
      }
      updates.values.push(segments[1]);
      const query = `update public.planting_phases set ${updates.sets.join(', ')}, updated_at = now() where id = $${updates.values.length} returning *`;
      const result = await pool.query(query, updates.values);
      return respondJson({ data: result.rows[0] ?? null, error: null });
    }

    if (segments[0] === 'planting-phases' && segments[1] && method === 'DELETE') {
      await pool.query('delete from public.planting_phases where id = $1', [segments[1]]);
      return respondJson({ data: null, error: null });
    }

    if (segments[0] === 'fertigation-lands' && segments[1] && method === 'PATCH') {
      const body = await request.json();
      const updates = buildUpdate(body || {}, ['name', 'current_phase_id', 'is_active']);
      if (updates.sets.length === 0) {
        return jsonError('Tidak ada data yang diperbarui');
      }
      updates.values.push(segments[1]);
      const query = `update public.fertigation_lands set ${updates.sets.join(', ')}, updated_at = now() where id = $${updates.values.length} returning *`;
      const result = await pool.query(query, updates.values);
      return respondJson({ data: result.rows[0] ?? null, error: null });
    }

    if (segments[0] === 'irrigation-schedules' && method === 'POST') {
      const body = await request.json();
      const result = await pool.query(
        'insert into public.irrigation_schedules (land_id, phase_id, time, is_active) values ($1, $2, $3, $4) returning *',
        [body?.land_id ?? null, body?.phase_id ?? null, body?.time, body?.is_active ?? true]
      );
      return respondJson({ data: result.rows[0], error: null });
    }

    if (segments[0] === 'irrigation-schedules' && segments[1] && method === 'PATCH') {
      const body = await request.json();
      const updates = buildUpdate(body || {}, ['land_id', 'phase_id', 'time', 'is_active']);
      if (updates.sets.length === 0) {
        return jsonError('Tidak ada data yang diperbarui');
      }
      updates.values.push(segments[1]);
      const query = `update public.irrigation_schedules set ${updates.sets.join(', ')}, updated_at = now() where id = $${updates.values.length} returning *`;
      const result = await pool.query(query, updates.values);
      return respondJson({ data: result.rows[0] ?? null, error: null });
    }

    if (segments[0] === 'irrigation-schedules' && segments[1] && method === 'DELETE') {
      await pool.query('delete from public.irrigation_schedules where id = $1', [segments[1]]);
      return respondJson({ data: null, error: null });
    }

    if (segments[0] === 'user-mqtt-ids' && segments[1] === 'ensure' && method === 'POST') {
      const userId = getSessionUserId(request);
      if (!userId) {
        return jsonError('User not authenticated', 401);
      }
      const existing = await pool.query('select mqtt_id from public.user_mqtt_ids where user_id = $1', [userId]);
      if (existing.rows[0]?.mqtt_id) {
        return respondJson({ data: existing.rows[0], error: null });
      }
      const mqttId = typeof randomUUID === 'function' ? randomUUID() : randomBytes(16).toString('hex');
      const result = await pool.query(
        'insert into public.user_mqtt_ids (user_id, mqtt_id) values ($1, $2) on conflict (user_id) do update set mqtt_id = excluded.mqtt_id, updated_at = now() returning mqtt_id',
        [userId, mqttId]
      );
      return respondJson({ data: result.rows[0], error: null });
    }

    if (segments[0] === 'user-mqtt-ids' && segments[1] === 'regenerate' && method === 'POST') {
      const userId = getSessionUserId(request);
      if (!userId) {
        return jsonError('User not authenticated', 401);
      }
      const mqttId = typeof randomUUID === 'function' ? randomUUID() : randomBytes(16).toString('hex');
      const result = await pool.query(
        'insert into public.user_mqtt_ids (user_id, mqtt_id) values ($1, $2) on conflict (user_id) do update set mqtt_id = excluded.mqtt_id, updated_at = now() returning mqtt_id',
        [userId, mqttId]
      );
      return respondJson({ data: result.rows[0], error: null });
    }

    if (segments[0] === 'valve-status' && method === 'POST') {
      const userId = getSessionUserId(request);
      if (!userId) {
        return jsonError('User not authenticated', 401);
      }
      const body = await request.json();
      const payload = {
        relay1: Boolean(body?.relay1),
        relay2: Boolean(body?.relay2),
        relay3: Boolean(body?.relay3),
        relay4: Boolean(body?.relay4),
        relay5: Boolean(body?.relay5),
        relay6: Boolean(body?.relay6),
        pump: Boolean(body?.pump)
      };
      const result = await pool.query(
        `insert into public.valve_status (user_id, relay1, relay2, relay3, relay4, relay5, relay6, pump)
         values ($1, $2, $3, $4, $5, $6, $7, $8)
         on conflict (user_id) do update set relay1 = excluded.relay1, relay2 = excluded.relay2, relay3 = excluded.relay3, relay4 = excluded.relay4, relay5 = excluded.relay5, relay6 = excluded.relay6, pump = excluded.pump, updated_at = now()
         returning *`,
        [userId, payload.relay1, payload.relay2, payload.relay3, payload.relay4, payload.relay5, payload.relay6, payload.pump]
      );
      return respondJson({ data: result.rows[0], error: null });
    }

    if (segments[0] === 'valve-status' && segments[1] === 'create' && method === 'POST') {
      const userId = getSessionUserId(request);
      if (!userId) {
        return jsonError('User not authenticated', 401);
      }
      const body = await request.json();
      const result = await pool.query(
        `insert into public.valve_status (user_id, relay1, relay2, relay3, relay4, relay5, relay6, pump)
         values ($1, $2, $3, $4, $5, $6, $7, $8)
         returning *`,
        [
          userId,
          Boolean(body?.relay1),
          Boolean(body?.relay2),
          Boolean(body?.relay3),
          Boolean(body?.relay4),
          Boolean(body?.relay5),
          Boolean(body?.relay6),
          Boolean(body?.pump)
        ]
      );
      return respondJson({ data: result.rows[0], error: null });
    }

    return jsonError('Not found', 404);
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Internal Server Error';
    return respondJson({ data: null, error: { message } }, 500);
  }
}

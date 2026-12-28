'use strict';

const { normalizeUniversalIntent } = require('../assistant-intent');

const SUPABASE_URL = 'https://vchffwfkqcscyjwjrwge.supabase.co';
const SUPABASE_KEY = 'sb_publishable_sxW6qob3dT2O1vrCTBxZVw_6zs5HZTN';
const ALLOWED_ROLES = new Set(['viewer', 'event_editor', 'master', 'dispatcher', 'management', 'admin']);

function send(res, status, payload) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store, private');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  return res.end(JSON.stringify(payload));
}

function getBearer(req) {
  const value = String(req.headers.authorization || '');
  const match = value.match(/^Bearer\s+(.+)$/i);
  return match ? match[1].trim() : '';
}

function cleanQuestion(value) {
  return String(value == null ? '' : value)
    .replace(/[\u0000-\u001f\u007f]/g, '')
    .trim()
    .slice(0, 600);
}

module.exports = async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return send(res, 405, { error: 'Зөвхөн POST хүсэлт зөвшөөрнө.' });
  }

  try {
    const origin = req.headers.origin;
    if (origin && origin !== 'https://' + String(req.headers.host || '')) {
      return send(res, 403, { error: 'Гаднын эх үүсвэрээс хүсэлт зөвшөөрөхгүй.' });
    }

    const token = getBearer(req);
    if (!token) return send(res, 401, { error: 'DATA-д нэвтэрсний дараа ашиглана уу.' });

    const userResponse = await fetch(SUPABASE_URL + '/auth/v1/user', {
      headers: { apikey: SUPABASE_KEY, Authorization: 'Bearer ' + token },
      signal: AbortSignal.timeout(8000)
    });
    if (!userResponse.ok) return send(res, 401, { error: 'Нэвтрэлтийн хугацаа дууссан байна.' });

    const user = await userResponse.json();
    const role = String(user && user.app_metadata && user.app_metadata.role || '').toLowerCase();
    if (!user || !user.id || !ALLOWED_ROLES.has(role)) {
      return send(res, 403, { error: 'Энэ хэрэглэгч feedback илгээх эрхгүй.' });
    }

    const body = req.body && typeof req.body === 'object' ? req.body : {};
    const userQuery = cleanQuestion(body.user_query);
    const corrected = normalizeUniversalIntent(body.final_corrected_filter);
    const parsed = body.ai_parsed_filter == null ? null : normalizeUniversalIntent(body.ai_parsed_filter);

    if (!userQuery) return send(res, 400, { error: 'Анхны асуулт хоосон байна.' });
    if (!corrected || corrected.mode !== 'data_report') {
      return send(res, 400, { error: 'Зассан шүүлт хүчинтэй DATA тайлангийн бүтэц биш байна.' });
    }

    // Never accept a client-supplied verification flag. Every submission
    // remains unverified until an authorized review process approves it.
    const response = await fetch(SUPABASE_URL + '/rest/v1/ai_learning_logs', {
      method: 'POST',
      headers: {
        apikey: SUPABASE_KEY,
        Authorization: 'Bearer ' + token,
        'Content-Type': 'application/json',
        Prefer: 'return=minimal'
      },
      body: JSON.stringify({
        user_query: userQuery,
        ai_parsed_filter: parsed,
        final_corrected_filter: corrected,
        is_verified: false
      }),
      signal: AbortSignal.timeout(8000)
    });

    if (!response.ok) {
      const detail = await response.text().catch(() => '');
      console.error('[panda-feedback]', response.status, detail.slice(0, 300));
      return send(res, 503, { error: 'Засварыг хадгалж чадсангүй. Дахин оролдоно уу.' });
    }

    return send(res, 201, { ok: true, saved: true, verified: false });
  } catch (error) {
    const timedOut = error && (error.name === 'TimeoutError' || error.name === 'AbortError');
    return send(res, timedOut ? 504 : 500, {
      error: timedOut ? 'Feedback хадгалах хүсэлт хугацаа хэтэрлээ.' : 'Feedback хадгалах үед алдаа гарлаа.'
    });
  }
};

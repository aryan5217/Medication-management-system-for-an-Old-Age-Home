import crypto from 'node:crypto';
import { db, isExplicitDemoMode } from '../db.js';
import { logAudit } from '../middleware/auth.js';

export type NotificationChannel = 'in_app' | 'whatsapp' | 'sms';
export type NotificationEventType =
  | 'dose_administered'
  | 'dose_missed'
  | 'prescription_changed'
  | 'escalation_stage_1'
  | 'escalation_stage_2'
  | 'escalation_stage_3'
  | 'resident_sos';

export interface ProviderSendResult {
  ok: boolean;
  mode: 'simulated' | 'live';
  providerName: string;
  messageId?: string;
  error?: string;
}

export interface MessagingProviderAdapter {
  readonly providerName: string;
  sendWhatsApp(to: string, body: string): Promise<ProviderSendResult>;
  sendSms(to: string, body: string): Promise<ProviderSendResult>;
}

export function getEffectiveNotificationMode(): 'simulated' | 'live' {
  // Always force simulated notifications in explicit DEMO_MODE so no external SMS/WhatsApp ever leaves the sandbox
  if (isExplicitDemoMode()) {
    return 'simulated';
  }
  const isProd = process.env.NODE_ENV === 'production';
  const envMode = process.env.NOTIFICATION_MODE?.trim().toLowerCase();
  // Never send real external WhatsApp or SMS messages outside explicit production live mode
  if (isProd && envMode === 'live') {
    return 'live';
  }
  return 'simulated';
}

function hasSimulatedFailureMarker(contact: string): boolean {
  const normalized = contact.trim().toUpperCase();
  return normalized.endsWith('0000') || normalized.includes('FAIL');
}

export class SimulatedMessagingProvider implements MessagingProviderAdapter {
  readonly providerName = 'SimulatedSandboxAdapter';

  async sendWhatsApp(to: string, _body: string): Promise<ProviderSendResult> {
    if (!to.trim() || hasSimulatedFailureMarker(to)) {
      return {
        ok: false,
        mode: 'simulated',
        providerName: this.providerName,
        error: !to.trim()
          ? 'Missing WhatsApp destination phone number.'
          : 'Simulated provider rejection for test failure number.',
      };
    }
    return {
      ok: true,
      mode: 'simulated',
      providerName: this.providerName,
      messageId: `sim-wa-${crypto.randomBytes(6).toString('hex')}`,
    };
  }

  async sendSms(to: string, _body: string): Promise<ProviderSendResult> {
    if (!to.trim() || hasSimulatedFailureMarker(to)) {
      return {
        ok: false,
        mode: 'simulated',
        providerName: this.providerName,
        error: !to.trim()
          ? 'Missing SMS destination phone number.'
          : 'Simulated SMS carrier rejection for test failure number.',
      };
    }
    return {
      ok: true,
      mode: 'simulated',
      providerName: this.providerName,
      messageId: `sim-sms-${crypto.randomBytes(6).toString('hex')}`,
    };
  }
}

export class TwilioMessagingProvider implements MessagingProviderAdapter {
  readonly providerName = 'TwilioProvider';

  private validateCredentials(channel: 'whatsapp' | 'sms'): string | null {
    const sid = process.env.TWILIO_ACCOUNT_SID?.trim();
    const token = process.env.TWILIO_AUTH_TOKEN?.trim();
    const from =
      channel === 'whatsapp'
        ? process.env.TWILIO_WHATSAPP_FROM?.trim()
        : process.env.TWILIO_SMS_FROM?.trim();
    if (!sid || !token || !from) {
      return `Missing Twilio credentials (${channel.toUpperCase()}): set TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, and ${
        channel === 'whatsapp' ? 'TWILIO_WHATSAPP_FROM' : 'TWILIO_SMS_FROM'
      }.`;
    }
    return null;
  }

  async sendWhatsApp(to: string, body: string): Promise<ProviderSendResult> {
    if (isExplicitDemoMode()) {
      return {
        ok: false,
        mode: 'simulated',
        providerName: this.providerName,
        error: 'Live WhatsApp delivery is blocked while DEMO_MODE=true.',
      };
    }
    const credErr = this.validateCredentials('whatsapp');
    if (credErr) {
      return { ok: false, mode: 'live', providerName: this.providerName, error: credErr };
    }
    const sid = process.env.TWILIO_ACCOUNT_SID!.trim();
    const token = process.env.TWILIO_AUTH_TOKEN!.trim();
    const from = process.env.TWILIO_WHATSAPP_FROM!.trim();
    try {
      const formattedTo = to.startsWith('whatsapp:') ? to : `whatsapp:${to}`;
      const formattedFrom = from.startsWith('whatsapp:') ? from : `whatsapp:${from}`;
      const params = new URLSearchParams({ To: formattedTo, From: formattedFrom, Body: body });
      const res = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${sid}/Messages.json`, {
        method: 'POST',
        headers: {
          Authorization: `Basic ${Buffer.from(`${sid}:${token}`).toString('base64')}`,
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: params,
      });
      const data = (await res.json()) as { sid?: string; message?: string };
      if (!res.ok) {
        return {
          ok: false,
          mode: 'live',
          providerName: this.providerName,
          error: data.message || `Twilio HTTP ${res.status}`,
        };
      }
      return {
        ok: true,
        mode: 'live',
        providerName: this.providerName,
        messageId: data.sid || '',
      };
    } catch (err: unknown) {
      return {
        ok: false,
        mode: 'live',
        providerName: this.providerName,
        error: err instanceof Error ? err.message : 'Twilio request failed.',
      };
    }
  }

  async sendSms(to: string, body: string): Promise<ProviderSendResult> {
    if (isExplicitDemoMode()) {
      return {
        ok: false,
        mode: 'simulated',
        providerName: this.providerName,
        error: 'Live SMS delivery is blocked while DEMO_MODE=true.',
      };
    }
    const credErr = this.validateCredentials('sms');
    if (credErr) {
      return { ok: false, mode: 'live', providerName: this.providerName, error: credErr };
    }
    const sid = process.env.TWILIO_ACCOUNT_SID!.trim();
    const token = process.env.TWILIO_AUTH_TOKEN!.trim();
    const from = process.env.TWILIO_SMS_FROM!.trim();
    try {
      const params = new URLSearchParams({ To: to, From: from, Body: body });
      const res = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${sid}/Messages.json`, {
        method: 'POST',
        headers: {
          Authorization: `Basic ${Buffer.from(`${sid}:${token}`).toString('base64')}`,
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: params,
      });
      const data = (await res.json()) as { sid?: string; message?: string };
      if (!res.ok) {
        return {
          ok: false,
          mode: 'live',
          providerName: this.providerName,
          error: data.message || `Twilio HTTP ${res.status}`,
        };
      }
      return {
        ok: true,
        mode: 'live',
        providerName: this.providerName,
        messageId: data.sid || '',
      };
    } catch (err: unknown) {
      return {
        ok: false,
        mode: 'live',
        providerName: this.providerName,
        error: err instanceof Error ? err.message : 'Twilio SMS request failed.',
      };
    }
  }
}

export class MetaWhatsAppProvider implements MessagingProviderAdapter {
  readonly providerName = 'MetaWhatsAppCloudAdapter';

  async sendWhatsApp(to: string, body: string): Promise<ProviderSendResult> {
    if (isExplicitDemoMode()) {
      return {
        ok: false,
        mode: 'simulated',
        providerName: this.providerName,
        error: 'Live WhatsApp delivery is blocked while DEMO_MODE=true.',
      };
    }
    const phoneId = process.env.WHATSAPP_CLOUD_PHONE_ID?.trim();
    const token = process.env.WHATSAPP_CLOUD_TOKEN?.trim();
    if (!phoneId || !token) {
      return {
        ok: false,
        mode: 'live',
        providerName: this.providerName,
        error: 'Missing Meta WhatsApp Cloud credentials: set WHATSAPP_CLOUD_PHONE_ID and WHATSAPP_CLOUD_TOKEN.',
      };
    }
    try {
      const cleanNumber = to.replace(/[^+\d]/g, '').replace(/^\+/, '');
      const res = await fetch(`https://graph.facebook.com/v20.0/${phoneId}/messages`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          messaging_product: 'whatsapp',
          to: cleanNumber,
          type: 'text',
          text: { body },
        }),
      });
      const data = (await res.json()) as { messages?: Array<{ id: string }>; error?: { message?: string } };
      if (!res.ok) {
        return {
          ok: false,
          mode: 'live',
          providerName: this.providerName,
          error: data.error?.message || `Meta WhatsApp HTTP ${res.status}`,
        };
      }
      return {
        ok: true,
        mode: 'live',
        providerName: this.providerName,
        messageId: data.messages?.[0]?.id || '',
      };
    } catch (err: unknown) {
      return {
        ok: false,
        mode: 'live',
        providerName: this.providerName,
        error: err instanceof Error ? err.message : 'Meta WhatsApp request failed.',
      };
    }
  }

  async sendSms(to: string, body: string): Promise<ProviderSendResult> {
    return new TwilioMessagingProvider().sendSms(to, body);
  }
}

export function resolveMessagingProvider(): MessagingProviderAdapter {
  if (getEffectiveNotificationMode() !== 'live') {
    return new SimulatedMessagingProvider();
  }
  const provider = (process.env.NOTIFICATION_PROVIDER || 'twilio').trim().toLowerCase();
  if (provider === 'meta_whatsapp') {
    return new MetaWhatsAppProvider();
  }
  return new TwilioMessagingProvider();
}

export function buildPrivacySafeExternalMessage(eventType: NotificationEventType): string {
  switch (eventType) {
    case 'dose_administered':
      return 'MedAlert: The scheduled medication dose for your linked resident has been recorded as administered.';
    case 'dose_missed':
    case 'escalation_stage_3':
      return 'MedAlert: A scheduled medication dose has been marked as missed. Please contact the care team if assistance is required.';
    case 'prescription_changed':
      return 'MedAlert: The medication prescription for your linked resident has been updated. Please contact the care team for details.';
    case 'resident_sos':
      return 'MedAlert URGENT CARE ALERT: A resident requested urgent medical assistance through the Resident Portal. Please respond immediately.';
    default:
      return 'MedAlert: Medication care update available. Please check your portal or contact the care team.';
  }
}

interface RecordDeliveryParams {
  eventKey: string;
  notificationId?: number | null;
  recipientUserId: number;
  residentId: number;
  eventType: NotificationEventType;
  channel: NotificationChannel;
  recipientContact: string;
  messagePreview: string;
  medicationName?: string;
  doseInfo?: string;
  sendFn?: () => Promise<ProviderSendResult>;
}

export async function recordAndSendDelivery(params: RecordDeliveryParams): Promise<{ deduplicated: boolean; id?: number; status?: string }> {
  const existing = db
    .prepare(
      `SELECT id, status FROM notification_deliveries
       WHERE event_key = ? AND recipient_user_id = ? AND channel = ?`
    )
    .get(params.eventKey, params.recipientUserId, params.channel) as { id: number; status: string } | undefined;

  if (existing) {
    return { deduplicated: true, id: existing.id, status: existing.status };
  }

  let result: ProviderSendResult;
  if (params.channel === 'in_app') {
    result = {
      ok: true,
      mode: getEffectiveNotificationMode(),
      providerName: 'InAppLedger',
      messageId: `inapp-${crypto.randomBytes(5).toString('hex')}`,
    };
  } else if (params.sendFn) {
    result = await params.sendFn();
  } else {
    const adapter = resolveMessagingProvider();
    result =
      params.channel === 'whatsapp'
        ? await adapter.sendWhatsApp(params.recipientContact, params.messagePreview)
        : await adapter.sendSms(params.recipientContact, params.messagePreview);
  }

  const status: 'sent' | 'simulated' | 'failed' = !result.ok
    ? 'failed'
    : result.mode === 'simulated'
    ? 'simulated'
    : 'sent';

  try {
    const inserted = db
      .prepare(
        `INSERT INTO notification_deliveries (
           event_key, notification_id, recipient_user_id, resident_id, event_type,
           channel, recipient_contact, message_preview, provider_name, mode, status,
           attempt_count, provider_message_id, error_message, medication_name, dose_info
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?, ?)`
      )
      .run(
        params.eventKey,
        params.notificationId ?? null,
        params.recipientUserId,
        params.residentId,
        params.eventType,
        params.channel,
        params.recipientContact,
        params.messagePreview,
        result.providerName,
        result.mode,
        status,
        result.messageId || '',
        result.error || '',
        params.medicationName || '',
        params.doseInfo || ''
      );

    return { deduplicated: false, id: Number(inserted.lastInsertRowid), status };
  } catch {
    return { deduplicated: true };
  }
}

export async function dispatchFamilyResidentNotification(input: {
  eventKey: string;
  residentId: number;
  eventType: 'dose_administered' | 'dose_missed' | 'prescription_changed';
  medicationName: string;
  doseInfo: string;
}) {
  const links = db
    .prepare(
      `SELECT fl.*, s.name AS family_name, s.email AS family_email, s.active AS user_active
       FROM family_resident_links fl
       JOIN staff s ON s.id = fl.family_user_id
       WHERE fl.resident_id = ?
         AND fl.active = 1
         AND s.role = 'Family'
         AND s.active = 1`
    )
    .all(input.residentId) as Array<{
    id: number;
    family_user_id: number;
    resident_id: number;
    consent_given: number;
    notify_in_app: number;
    notify_whatsapp: number;
    notify_sms: number;
    whatsapp_phone: string;
    sms_phone: string;
    notify_administered: number;
    notify_missed: number;
    notify_rx_change: number;
    family_name: string;
    family_email: string;
  }>;

  if (links.length === 0) return;

  const safeExternalText = buildPrivacySafeExternalMessage(input.eventType);

  for (const link of links) {
    const wantsEvent =
      (input.eventType === 'dose_administered' && link.notify_administered === 1) ||
      (input.eventType === 'dose_missed' && link.notify_missed === 1) ||
      (input.eventType === 'prescription_changed' && link.notify_rx_change === 1);

    if (!wantsEvent) continue;

    if (link.notify_in_app === 1) {
      await recordAndSendDelivery({
        eventKey: input.eventKey,
        recipientUserId: link.family_user_id,
        residentId: link.resident_id,
        eventType: input.eventType,
        channel: 'in_app',
        recipientContact: link.family_email,
        messagePreview: safeExternalText,
        medicationName: input.medicationName,
        doseInfo: input.doseInfo,
      });
    }

    if (link.consent_given !== 1) continue;

    if (link.notify_whatsapp === 1) {
      await recordAndSendDelivery({
        eventKey: input.eventKey,
        recipientUserId: link.family_user_id,
        residentId: link.resident_id,
        eventType: input.eventType,
        channel: 'whatsapp',
        recipientContact: link.whatsapp_phone || '',
        messagePreview: safeExternalText,
        medicationName: input.medicationName,
        doseInfo: input.doseInfo,
      });
    }

    if (link.notify_sms === 1) {
      await recordAndSendDelivery({
        eventKey: input.eventKey,
        recipientUserId: link.family_user_id,
        residentId: link.resident_id,
        eventType: input.eventType,
        channel: 'sms',
        recipientContact: link.sms_phone || '',
        messagePreview: safeExternalText,
        medicationName: input.medicationName,
        doseInfo: input.doseInfo,
      });
    }
  }
}

export async function retryDeliveryById(
  deliveryId: number,
  actor: { id: number; name: string; role: string }
) {
  const row = db
    .prepare(`SELECT * FROM notification_deliveries WHERE id = ?`)
    .get(deliveryId) as
    | {
        id: number;
        recipient_user_id: number | null;
        resident_id: number;
        channel: NotificationChannel;
        recipient_contact: string;
        message_preview: string;
        status: string;
        attempt_count: number;
      }
    | undefined;

  if (!row) {
    return { notFound: true as const };
  }
  if (row.channel === 'in_app') {
    return { badRequest: 'In-app deliveries do not require external retry.' as const };
  }

  // Enforce current consent and channel preference before retrying external Family notifications
  if (row.recipient_user_id) {
    const link = db
      .prepare(
        `SELECT fl.active, fl.consent_given, fl.notify_whatsapp, fl.notify_sms
         FROM family_resident_links fl
         JOIN staff s ON s.id = fl.family_user_id
         WHERE fl.family_user_id = ? AND fl.resident_id = ? AND s.role = 'Family'`
      )
      .get(row.recipient_user_id, row.resident_id) as
      | { active: number; consent_given: number; notify_whatsapp: number; notify_sms: number }
      | undefined;

    if (link) {
      if (link.active !== 1 || link.consent_given !== 1) {
        return { conflict: 'Retry blocked: family notification consent is currently disabled or link is inactive.' as const };
      }
      if (row.channel === 'whatsapp' && link.notify_whatsapp !== 1) {
        return { conflict: 'Retry blocked: WhatsApp notifications are currently disabled for this resident link.' as const };
      }
      if (row.channel === 'sms' && link.notify_sms !== 1) {
        return { conflict: 'Retry blocked: SMS notifications are currently disabled for this resident link.' as const };
      }
    }
  }

  const adapter = resolveMessagingProvider();
  const result =
    row.channel === 'whatsapp'
      ? await adapter.sendWhatsApp(row.recipient_contact, row.message_preview)
      : await adapter.sendSms(row.recipient_contact, row.message_preview);

  const nextStatus = !result.ok ? 'failed' : result.mode === 'simulated' ? 'simulated' : 'sent';

  db.prepare(
    `UPDATE notification_deliveries
     SET status = ?,
         mode = ?,
         provider_name = ?,
         attempt_count = attempt_count + 1,
         provider_message_id = COALESCE(NULLIF(?, ''), provider_message_id),
         error_message = ?,
         updated_at = datetime('now')
     WHERE id = ?`
  ).run(
    nextStatus,
    result.mode,
    result.providerName,
    result.messageId || '',
    result.error || '',
    row.id
  );

  logAudit(
    actor,
    'NOTIFICATION_DELIVERY_RETRIED',
    'notification_delivery',
    String(row.id),
    `Retried ${row.channel} delivery #${row.id} (attempt ${row.attempt_count + 1}) -> ${nextStatus}.`
  );

  return {
    notFound: false as const,
    delivery: db.prepare(`SELECT * FROM notification_deliveries WHERE id = ?`).get(row.id),
  };
}

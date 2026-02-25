# WhatsApp Webhook Manual Test Checklist

Use this checklist to verify WhatsApp webhook functionality after deployment or configuration changes.

## Prerequisites for Testing

- [ ] Twilio Sandbox enabled for WhatsApp testing, OR production WhatsApp sender approved
- [ ] Test user's phone number added to the `users` table
- [ ] Webhook URL accessible from Twilio (verify with `curl -X POST <url>`)
- [ ] Environment variables confirmed set in deployment

## Webhook Security Tests

| Test | Steps | Expected Result |
|------|-------|-----------------|
| **Signature validation** | Send POST to `/api/whatsapp` without `X-Twilio-Signature` header | 403 Forbidden; log: `whatsapp.inbound.signature_missing` |
| **Invalid signature** | Send POST with invalid signature header | 403 Forbidden; log: `whatsapp.inbound.signature_invalid` |
| **Missing payload** | Send empty POST body | 400 Missing payload |
| **Invalid payload** | Send malformed form data (missing required fields) | 400 Invalid payload |
| **Missing env vars** | Temporarily unset `TWILIO_AUTH_TOKEN` | 500 Server misconfigured |

## Happy Path Tests

| Test | Steps | Expected Result |
|------|-------|-----------------|
| **Text message** | Send "Hello" from registered WhatsApp number | Receives AI response; logs: `whatsapp.inbound.received` → `whatsapp.processing.queued` → `whatsapp.outbound.sent` |
| **Image/media** | Send an image with caption | Message saved with attachment metadata; AI responds |
| **Typing indicator** | Send message (with Conversations configured) | Typing indicator appears before response |
| **Duplicate handling** | Resend same MessageSid | 200 OK with empty TwiML; log: `whatsapp.inbound.duplicate_skipped` |

## Error Handling Tests

| Test | Steps | Expected Result |
|------|-------|-----------------|
| **Unknown user** | Send from unregistered phone number | Message logged with `processing_error` status; `User not found` error |
| **AI timeout** | (Simulate slow LLM or disconnect) | Fallback response sent; log: `whatsapp.llm.failed` with `failureType: timeout` |
| **Send failure** | (Simulate Twilio API error) | Error logged; message marked as `failed` in DB |

## Database Verification

After each successful test, verify:

- [ ] `WebhookLog` entry created with correct `status` (`processed`, `processing_error`, etc.)
- [ ] `Message_v2` entries for both inbound and outbound messages
- [ ] Inbound message has `source: "twilio:whatsapp"` and `direction: "inbound"`
- [ ] Outbound message has `sendStatus` in metadata (`queued`, `sent`, or `failed`)
- [ ] `Chat` record exists linking messages to user

## Log Verification

Confirm structured logs contain correlation fields:

```
whatsapp.inbound.received    messageSid=SM... waId=15551234567
whatsapp.processing.queued   messageSid=SM... waId=15551234567
whatsapp.outbound.sent       messageSid=SM... waId=15551234567 chatId=...
```

## Rate Limiting Test

| Test | Steps | Expected Result |
|------|-------|-----------------|
| **Burst messages** | Send 10+ messages in rapid succession | Messages processed without 429 errors; rate limiter queues excess |
| **Rate limit exceeded** | (Exhaust rate limit tokens) | Log: `whatsapp.outbound.rate_limit_failed`; message retried or failed |

## Credential Rotation Verification

After rotating Twilio credentials:

1. [ ] Update `TWILIO_AUTH_TOKEN` in secrets
2. [ ] Redeploy application
3. [ ] Send test message
4. [ ] Verify log: `whatsapp.inbound.signature_validated`
5. [ ] Verify outbound message sends successfully

## Observability Verification

- [ ] OpenTelemetry spans created for `process-whatsapp`, `llm.generate_whatsapp_response`, `twilio.messages.create`
- [ ] Span attributes include `whatsapp.message_sid`, `whatsapp.wa_id`, `whatsapp.chat_id`
- [ ] Errors recorded with `span.recordException()` and proper status codes

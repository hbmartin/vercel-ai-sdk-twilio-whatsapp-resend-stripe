# WhatsApp Template Admin Guide

This guide walks through creating, submitting, and sending WhatsApp message templates as an admin. Templates let you reach users outside the standard 24-hour messaging window using pre-approved content.

---

## What Are Templates?

WhatsApp requires any message sent to a user who hasn't messaged you in the last 24 hours to use a pre-approved template. Templates are structured messages — optionally containing placeholders for personalized values — that WhatsApp reviews before you can send them.

Examples of typical template use cases:
- Sending an appointment reminder to a user
- Notifying a group of users about an upcoming event
- Following up with someone after an introduction

Templates are submitted to WhatsApp for review and can only be sent once approved.

---

## Required Permissions

Two permission levels control access to templates:

| Permission | What You Can Do |
|---|---|
| **Read** | View the templates list and template details |
| **Read + Write** | Create, submit, delete, and send templates |

If you don't see the "New Template" button or the "Send" button, contact your system administrator to check your permissions.

---

## The Templates Page

Navigate to **Admin → Templates** to see all templates. The list shows:

- **Name** — the template identifier
- **Type** — the message structure (text, card, quick-reply, etc.)
- **Language** — the language of the template content
- **Status** — the current approval state (see below)
- **Category** — Utility or Marketing
- **Variables** — how many personalized placeholders the template uses
- **Updated** — when the template was last modified

Use the **Sync from Twilio** button to refresh template statuses after you've submitted one for review.

---

## Template Statuses

| Status | Meaning |
|---|---|
| **Draft** | Created but not yet submitted for WhatsApp review |
| **Pending** | Submitted and awaiting WhatsApp's review (no action needed) |
| **Approved** | Reviewed and cleared by WhatsApp — ready to send |
| **Rejected** | WhatsApp declined the template; a reason is shown in the detail view |
| **Paused** | Temporarily disabled by WhatsApp |
| **Disabled** | Permanently disabled by WhatsApp |

Only **approved** templates can be sent to users.

---

## Creating a Template

1. Click **New Template** on the Templates page.
2. Fill in the form:

   - **Template Name** — Enter a descriptive name in plain text (e.g., "Appointment Reminder"). It will be saved in the required format automatically (lowercase, underscores only).
   - **Language** — Choose the language of the message body (English, Spanish, Portuguese, French, or German).
   - **Category** — Select the appropriate category:
     - **Utility** — transactional messages, account alerts, order updates
     - **Marketing** — promotional content
   - **Message Body** — Write the text of the message. You can include named placeholders for personalized values using double curly braces, e.g. `{{customer_name}}` or `{{appointment_date}}`.

3. The form validates your input in real time. Address any errors before submitting (see [Validation](#validation) below).
4. Click **Create Template**. The template is saved as a **Draft**.

### Using Variables

Variables let you personalize a template for each recipient. Use descriptive names inside double curly braces:

```
Hi {{first_name}}, your appointment is confirmed for {{appointment_date}} at {{appointment_time}}.
```

A few rules:
- Variables must have text before and after them — they can't appear at the very start or end of the body
- Two variables can't sit directly next to each other without text between them
- Variable names should be descriptive (short names like `{{x}}` will trigger a warning)

---

## Submitting a Template for Approval

After creating a template, it needs to be submitted to WhatsApp for review before it can be sent.

1. Click the template row to open its detail view.
2. In the **Submit for Approval** section, confirm or update the **Category** (Utility or Marketing).
3. Click **Submit for Approval**.
4. The status changes to **Pending**.

WhatsApp's review is automated and typically completes within a few hours, though it can take longer. You don't need to take any action while the template is pending.

To check the latest status, click **Sync from Twilio** on the templates list.

### If a Template Is Rejected

If WhatsApp rejects a template, the detail view will show the **rejection reason**. Common reasons include content that appears promotional in a Utility template, missing or incorrect variable formatting, or policy violations.

To resubmit:
1. Delete the rejected template (click the **Delete** button in the detail view).
2. Create a new template addressing the rejection reason.
3. Submit again.

---

## Sending an Approved Template

### Sending to a Single User

1. Find an approved template in the list.
2. Click the template row to open details.
3. Click **Send**.
4. Enter the recipient's phone number.
5. Fill in values for any variables in the template.
6. Click **Send**.

### Sending to Multiple Users

1. Find an approved template in the list.
2. Click **Send** next to the template.
3. In the dialog, search and select the users you want to message using the checkboxes.
4. Fill in the variable values (the same values are sent to all recipients).
5. Review the message preview to confirm the content looks correct.
6. Click **Send to X users**.
7. A summary shows how many messages were sent successfully and how many failed.

---

## Validation

The create form checks your template as you type.

**Errors** block submission and must be fixed:
- Empty name or message body
- Name contains invalid characters
- Variables are placed at the start or end of the body
- Two variables appear next to each other with no text between them
- Unclosed or empty brackets
- Message body exceeds 1024 characters

**Warnings** allow submission after acknowledgment:
- Variable names are very short (less than 10 characters)
- The message has a high ratio of variables to fixed text

---

## Frequently Asked Questions

**Why can't I send a template that's in Pending status?**
WhatsApp must review and approve a template before it can be sent. Wait for the status to change to Approved, then use Sync from Twilio to refresh the list.

**Can I edit a template after submitting it?**
No. Once submitted, a template is read-only. If changes are needed, delete the template (only Draft and Rejected templates can be deleted) and create a new one.

**How long does WhatsApp review take?**
Typically a few hours, but it can take up to a few days for some templates.

**What's the difference between Utility and Marketing?**
- **Utility** templates are for transactional messages tied to a user action (confirmations, alerts, reminders).
- **Marketing** templates are for promotional content (offers, announcements).

Choosing the wrong category is one of the most common reasons for rejection — when in doubt, use Utility for messages that are directly relevant to a specific user interaction.

**Why do my named variables get converted to numbers?**
WhatsApp's API uses numbered placeholders (`{{1}}`, `{{2}}`). The system automatically converts your named variables during submission, so you can use descriptive names while writing the template without affecting how it's sent.

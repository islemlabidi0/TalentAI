const pool = require("../src/config/database");
const sendMail = require("../src/utils/mailer");

const EVENT_PREF_COLUMN = {
  NEW_APPLICATION: "events_new_application",
  EVALUATION_READY: "events_evaluation_ready",
  STATUS_CHANGE: "events_status_change",
};

const STATUS_LABELS = {
  SUBMITTED: "Submitted",
  UNDER_REVIEW: "Under review",
  PRESELECTED: "Preselected",
  ACCEPTED: "Accepted",
  REJECTED: "Rejected",
  WITHDRAWN: "Withdrawn",
};

function escapeHtml(text) {
  return String(text ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

async function getPreferences(db, userId) {
  const { rows } = await db.query(
    "SELECT * FROM m5_notification_preferences WHERE user_id = $1",
    [userId]
  );
  if (rows[0]) return rows[0];
  const { rows: inserted } = await db.query(
    `INSERT INTO m5_notification_preferences (user_id)
     VALUES ($1)
     ON CONFLICT (user_id) DO UPDATE SET user_id = EXCLUDED.user_id
     RETURNING *`,
    [userId]
  );
  return inserted[0];
}

function buildNotificationEmailHtml(fullName, title, message, link) {
  const clientUrl = (process.env.CLIENT_URL || "http://localhost:5173").replace(/\/+$/, "");
  const fullLink = link ? (link.startsWith("http") ? link : `${clientUrl}${link}`) : null;
  return `
    <div style="font-family: 'Segoe UI', Arial, sans-serif; max-width: 600px; margin: 0 auto; border: 1px solid #e5e7eb; border-radius: 12px; overflow: hidden;">
      <div style="background: linear-gradient(135deg, #667eea 0%, #764ba2 100%); color: white; padding: 24px 32px;">
        <h2 style="margin: 0; font-size: 22px;">🎯 TalentAI — ${escapeHtml(title)}</h2>
      </div>
      <div style="padding: 28px 32px; color: #1f2937; font-size: 15px; line-height: 1.6;">
        <p style="margin-top: 0;">Hello <strong>${escapeHtml(fullName)}</strong>,</p>
        <p>${escapeHtml(message)}</p>
        ${fullLink ? `<p style="margin: 24px 0;"><a href="${escapeHtml(fullLink)}" style="display:inline-block;padding:12px 24px;background:#667eea;color:white;text-decoration:none;border-radius:8px;font-weight:600;">View in TalentAI</a></p>` : ""}
        <p style="color:#6b7280;font-size:12px;margin-bottom:0;">You can update your notification preferences anytime in TalentAI.</p>
      </div>
    </div>
  `;
}

/**
 * Send a notification respecting the user's in-app and email preferences.
 * Reuses the team's `notifications` table and `src/utils/mailer.js`.
 */
async function notifyUser(db, { userId, eventType, title, message, link = null }) {
  const prefs = await getPreferences(db, userId);
  const prefCol = EVENT_PREF_COLUMN[eventType];
  if (prefCol && prefs[prefCol] === false) {
    return { skipped: true, reason: "event_disabled", inAppSent: false, emailSent: false };
  }

  let inAppSent = false;
  let emailSent = false;
  let notificationId = null;

  if (prefs.in_app_enabled) {
    const { rows } = await db.query(
      `INSERT INTO notifications (user_id, message, is_read)
       VALUES ($1, $2, FALSE)
       RETURNING notification_id`,
      [userId, message]
    );
    notificationId = rows[0].notification_id;
    await db.query(
      `INSERT INTO m5_notification_meta (notification_id, event_type, title, link)
       VALUES ($1, $2, $3, $4)`,
      [notificationId, eventType, title || eventType, link]
    );
    inAppSent = true;
  }

  if (prefs.email_enabled) {
    const { rows: userRows } = await db.query(
      "SELECT full_name, email FROM users WHERE user_id = $1",
      [userId]
    );
    const user = userRows[0];
    if (user?.email) {
      try {
        const html = buildNotificationEmailHtml(user.full_name, title || "Notification", message, link);
        await sendMail(user.email, `TalentAI: ${title || "New Notification"}`, html);
        emailSent = true;
      } catch (err) {
        console.error(`[m5:notify] Email failed for user ${userId}:`, err.message);
      }
    }
  }

  return { skipped: false, notificationId, inAppSent, emailSent };
}

/**
 * Process pending application events emitted by DB triggers (NEW_APPLICATION, STATUS_CHANGE).
 */
async function processNotificationEvents(db = pool, limit = 20) {
  const { rows: events } = await db.query(
    `SELECT e.event_id, e.event_type, e.application_id, e.old_status, e.new_status,
            a.candidate_id, a.job_id, j.recruiter_id, j.title AS job_title,
            u.full_name AS candidate_name
     FROM m5_notification_events e
     JOIN applications a ON a.application_id = e.application_id
     JOIN jobs j ON j.job_id = a.job_id
     JOIN users u ON u.user_id = a.candidate_id
     WHERE e.processed = FALSE
     ORDER BY e.event_id ASC
     LIMIT $1`,
    [limit]
  );

  let processedCount = 0;
  for (const ev of events) {
    if (ev.event_type === "NEW_APPLICATION") {
      await notifyUser(db, {
        userId: ev.recruiter_id,
        eventType: "NEW_APPLICATION",
        title: "New Application Received",
        message: `${ev.candidate_name} applied for "${ev.job_title}". Automatic matching is queued.`,
        link: `/m5.html?tab=ranking&jobId=${ev.job_id}`,
      });
    } else if (ev.event_type === "STATUS_CHANGE") {
      const label = STATUS_LABELS[ev.new_status] || ev.new_status;
      await notifyUser(db, {
        userId: ev.candidate_id,
        eventType: "STATUS_CHANGE",
        title: "Application Status Updated",
        message: `Your application for "${ev.job_title}" changed status to: ${label}.`,
        link: `/m5.html?tab=notifications`,
      });
    }

    await db.query("UPDATE m5_notification_events SET processed = TRUE WHERE event_id = $1", [ev.event_id]);
    processedCount++;
  }
  return processedCount;
}

module.exports = {
  getPreferences,
  notifyUser,
  processNotificationEvents,
  STATUS_LABELS,
};

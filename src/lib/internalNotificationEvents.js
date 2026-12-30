import mongoose from "mongoose";
import { randomUUID } from "node:crypto";

export const INTERNAL_NOTIFICATION_TYPES = Object.freeze([
  "prerequisite_reviewed", "phase_started", "subsection_completed", "document_uploaded",
  "onboarding_submitted", "onboarding_amended", "im_access_changed", "team_member_added",
  "team_lead_assigned", "team_removed", "team_lead_removed", "team_updated",
]);
export const MAX_INTERNAL_NOTIFICATION_EVENTS = 2000;
export const InternalNotificationEventSchema = new mongoose.Schema({
  id: { type: String, required: true, maxlength: 36 },
  type: { type: String, enum: INTERNAL_NOTIFICATION_TYPES, required: true },
  recipientId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
  actorId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
  actorName: { type: String, maxlength: 300, default: "" },
  actorRole: { type: String, enum: ["client", "rm", "supervisor", "superadmin"], required: true },
  clientName: { type: String, maxlength: 300, default: "" },
  details: { type: mongoose.Schema.Types.Mixed, default: {} },
  createdAt: { type: Date, required: true, default: Date.now },
}, { _id: false });

export function createInternalNotificationEvent({ type, actor, recipientId, clientName = "", details = {} }, now = new Date()) {
  if (!recipientId) return null;
  if (!INTERNAL_NOTIFICATION_TYPES.includes(type)) throw new Error("Invalid internal notification type");
  return { id: randomUUID(), type, recipientId: String(recipientId), actorId: String(actor.id || actor._id),
    actorName: String(actor.fullName || actor.username || "").slice(0, 300), actorRole: actor.role,
    clientName: String(clientName).slice(0, 300), details, createdAt: now };
}

export function assertInternalNotificationCapacity(events = [], additions = []) {
  const combined = [...events, ...additions.filter(Boolean)];
  if (combined.length > MAX_INTERNAL_NOTIFICATION_EVENTS || Buffer.byteLength(JSON.stringify(combined), "utf8") > 4 * 1024 * 1024) {
    throw Object.assign(new Error("This activity history needs archival before more changes can be saved. Please contact your administrator."),
      { status: 413, code: "INTERNAL_NOTIFICATION_HISTORY_FULL" });
  }
}

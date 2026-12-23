// Lifecycle colours are shared by tables, dashboard badges and modal pills.
// awaiting_verification is the legacy spelling of the same IM verification stage.
export const CLIENT_STATUS_LABELS = {
  approval_pending: "Approval pending",
  under_review: "Under review",
  register: "Awaiting registry",
  scheduled: "Scheduled",
  ongoing: "In progress",
  im_verification: "IM verification",
  awaiting_verification: "IM verification",
  compliance_verification: "Compliance verification",
  completed: "Completed",
  on_hold: "On hold",
  cancelled: "Cancelled",
};

const tone = (bg, text) => ({ bg, text, border: bg });
const IM_COLOURS = tone("#EEF7DA", "#58761B");
export const CLIENT_STATUS_COLORS = {
  approval_pending: tone("#FFF0E5", "#BC5B1B"),
  under_review: tone("#FCE7F3", "#B52B78"),
  register: tone("#E6EFFD", "#3A6FD8"),
  scheduled: tone("#DDF7FC", "#087E96"),
  ongoing: tone("#E3F8F2", "#17B89B"),
  im_verification: IM_COLOURS,
  awaiting_verification: IM_COLOURS,
  compliance_verification: tone("#EFEAFD", "#6D4FD8"),
  completed: tone("#DCF3E2", "#23753F"),
  on_hold: tone("#FFF6CC", "#947009"),
  cancelled: tone("#FDE8E8", "#C63B3B"),
};

export const CLIENT_STATUS_TONES = {
  approval_pending: "orange", under_review: "rose", register: "blue",
  scheduled: "cyan", ongoing: "green", im_verification: "lime",
  awaiting_verification: "lime", compliance_verification: "violet",
  completed: "emerald", on_hold: "yellow", cancelled: "red",
};

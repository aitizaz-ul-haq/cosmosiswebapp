"use client";
import { UiText, useTranslation } from "@/app/context/LanguageContext";


import { useEffect, useId, useMemo, useRef, useState } from "react";
import { useUser } from "@/app/context/UserContext";
import { getDashboardPageSize } from "@/lib/dashboardPagination";
import GenericTableLoader from "./pagecomponents/generictablecomps/generictableloader";
import TablePageLayout from "./pagecomponents/TablePageLayout";
import ManagementTableToolbar from "./pagecomponents/ManagementTableToolbar";
import ManagementTablePagination from "./pagecomponents/ManagementTablePagination";
import Icon from "./modalkit/Icon";
import { STATUS_COLORS, STATUS_LABELS, getPhaseConfig } from "./clientStatusShared";
import { buildSavedSubmissions } from "@/lib/onboarding/contract";
import useSavedOnboarding from "./submissions/useSavedOnboarding";
import SubmissionViewModal from "./submissions/SubmissionViewModal";
import ImPermissionGate from "./ImPermissionGate";
import PassKeyGate from "./submissions/PassKeyGate";
import PhaseRow, { formatCompletedAt } from "./submissions/PhaseRow";
import "./styles/generictable.css";
import "./styles/submissions.css";

// Same clients as the Onboarding status page: those actively going through onboarding.
const ENGAGED_STATUSES = new Set(["ongoing", "on_hold", "cancelled", "awaiting_verification", "im_verification", "compliance_verification"]);
const FILTERABLE_FIELDS = ["username", "status", "phase"];
const FILTER_COLUMNS = [
  { accessorKey: "username", header: "Client" },
  { accessorKey: "status", header: "Status" },
  { accessorKey: "phase", header: "Phase" },
];
const COMPLIANCE_FILTER_COLUMNS = [
  ...FILTER_COLUMNS,
  { accessorKey: "created", header: "Date created" },
];
const COMPLIANCE_FILTERABLE_FIELDS = COMPLIANCE_FILTER_COLUMNS.map((column) => column.accessorKey);

const getRowId = (client) => String(client.profileId || client.userId);

const formatCreated = (value) => {
  if (!value) return "—";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
};

const toRow = (client) => {
  const isIndividual = (client.onboardingType || "individual") === "individual";
  const cfg = isIndividual ? getPhaseConfig(client) : null;
  const statusKey = client.status || "ongoing";
  return {
    id: getRowId(client),
    client,
    username: client.username || client.fullName || "—",
    created: formatCreated(client.createdAt),
    statusKey,
    status: STATUS_LABELS[statusKey] || statusKey,
    phase: cfg ? `Phase ${cfg.phase} · ${cfg.name}` : "—",
    cfg,
    submissions: Array.isArray(client.phases) ? client.phases : [],
  };
};

function SubmissionActions({ row, open, panelId, onView }) {
  const savedTime = (phase) => Math.max(0, ...phase.sections.flatMap((section) => [section.updatedAt, section.savedAt, section.completedAt])
    .map((value) => new Date(value || "").getTime()).filter(Number.isFinite));
  const latest = row.submissions.reduce((previous, phase) => !previous || savedTime(phase) >= savedTime(previous) ? phase : previous, null);
  return (
    <div className="sub-actions">
      <button
        type="button"
        className="sub-actions-btn"
        aria-expanded={open}
        aria-controls={panelId}
      >
        <UiText text={"Details"} />
      </button>
      <button
        type="button"
        className="sub-actions-btn primary"
        data-log-title={`Submission viewed: ${row.username}`}
        disabled={row.submissions.length === 0}
        onClick={(event) => {
          event.stopPropagation();
          if (latest) onView(row, latest);
        }}
      >
        <UiText text={"View latest submission"} />
      </button>
    </div>
  );
}

function SubmissionAccordion({ row, open, onToggle, onView }) {
  const { t: tUi } = useTranslation();
  const panelId = useId();
  const colors = STATUS_COLORS[row.statusKey] || STATUS_COLORS.ongoing;
  const activity = row.submissions.flatMap((phase) => phase.sections.flatMap((section) => [section.updatedAt, section.savedAt, section.completedAt]))
    .filter((value) => value && !Number.isNaN(new Date(value).getTime()))
    .sort((left, right) => new Date(right) - new Date(left))[0] || row.client.onboarding?.submittedAt;
  const activityLabel = activity && !Number.isNaN(new Date(activity).getTime())
    ? `Last activity ${formatCompletedAt(activity)}`
    : "Last activity unavailable";

  return (
    <article className={open ? "sub-acc open" : "sub-acc"}>
      <div
        className="sub-acc-head"
        onClick={onToggle}
        data-log-title={`Submissions accordion ${open ? "closed" : "opened"}: ${row.username}`}
      >
        <button
          type="button"
          className="sub-acc-toggle"
          aria-expanded={open}
          aria-controls={panelId}
          aria-label={tUi("{value0} submission phases for {value1}", { value0: open ? "Hide" : "Show", value1: row.username })}
        >
          <span className="sub-acc-chevron">
            <Icon name="chevronDown" size={17} />
          </span>
          <span className="sub-acc-who">
            <strong className="sub-acc-user">{row.username}</strong>
            <span className="sub-acc-meta"><UiText text={"Added · "} />{row.created}</span>
          </span>
        </button>
        <div className="sub-acc-current">
          {row.cfg ? (
            <><strong><UiText text={"Current phase "} />{row.cfg.phase}</strong> · {row.cfg.name}</>
          ) : <UiText text={"Phase tracking unavailable"} />}
        </div>
        <div className="sub-acc-progress">
          <span
            className="sub-acc-status"
            style={{
              backgroundColor: colors.bg,
              color: colors.text,
              borderColor: colors.border,
            }}
          >
            {row.status}
          </span>
        </div>
        <time className="sub-acc-created" dateTime={row.client.createdAt || undefined}>
          {row.created}
        </time>
        <SubmissionActions row={row} open={open} panelId={panelId} onView={onView} />
      </div>

      <div
        id={panelId}
        className="sub-acc-body"
        role="region"
        aria-label={tUi("Submission phases for {value0}", { value0: row.username })}
        aria-hidden={!open}
        inert={!open ? "" : undefined}
      >
        <div className="sub-acc-inner">
          <div className="sub-acc-card">
            <div className="sub-acc-card-header">
              <h2><UiText text={"Submission phases"} /></h2>
              <span className="sub-last-activity">
                <Icon name="clock" size={15} />{activityLabel}
              </span>
            </div>
            <div className="sub-acc-list">
              {row.submissions.length === 0 ? (
                <div className="sub-acc-empty"><UiText text={"No phases submitted yet."} /></div>
              ) : (
                row.submissions.map((s) => (
                  <PhaseRow
                    key={s.phase}
                    submission={s}
                    variant="staff"
                    focusable={open}
                    logLabel={row.username}
                    onView={(sub) => onView(row, sub)}
                  />
                ))
              )}
            </div>
          </div>
        </div>
      </div>
    </article>
  );
}

export default function SubmissionsPage(props) {
  return <ImPermissionGate permission="submittedInformation" title="Submitted Information"><SubmissionsContent {...props} /></ImPermissionGate>;
}

function SubmissionsContent({ onCancel, selectedProfileId = "", onShowAll }) {
  const { t: tUi } = useTranslation();
  const { user } = useUser();
  const pageSize = getDashboardPageSize(user?.role);
  const isComplianceOfficer = user?.role === "supervisor";
  const sectionTitle = "Submitted Information";
  const filterableFields = isComplianceOfficer ? COMPLIANCE_FILTERABLE_FIELDS : FILTERABLE_FIELDS;
  const [filterField, setFilterField] = useState("all");
  const [filterValue, setFilterValue] = useState("");
  const [pageIndex, setPageIndex] = useState(0);
  const [openIds, setOpenIds] = useState(() => new Set());
  const [viewing, setViewing] = useState(null);
  const identity = `${user?.role || ""}:${user?.companyId || ""}:${user?.id || user?._id || ""}`;
  // Verification belongs to this account and this visit to the section.
  const [verifiedFor, setVerifiedFor] = useState(null);
  const unlocked = verifiedFor === identity;
  const { clients, loading, error, retry } = useSavedOnboarding({ identity, enabled: unlocked && ["rm", "supervisor"].includes(user?.role), staff: true });

  useEffect(() => {
    setVerifiedFor(null);
    setOpenIds(new Set());
    setViewing(null);
  }, [identity]);

  const rows = useMemo(
    () =>
      clients
        .filter((client) => !selectedProfileId || getRowId(client) === selectedProfileId)
        .filter((c) => ENGAGED_STATUSES.has(c.status || "ongoing"))
        .sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0))
        .map(toRow),
    [clients, selectedProfileId]
  );

  const filteredRows = useMemo(() => {
    const needle = filterValue.trim().toLowerCase();
    if (!needle) return rows;
    const fields = filterField === "all" ? filterableFields : [filterField];
    return rows.filter((r) =>
      fields.some((f) => String(r[f] ?? "").toLowerCase().includes(needle))
    );
  }, [rows, filterField, filterValue, filterableFields]);
  const viewingRow = unlocked ? rows.find((row) => row.id === viewing?.profileId) : null;
  const viewingSummary = viewingRow?.submissions.find((submission) => submission.phase === viewing?.phase);
  const details = useSavedOnboarding({ identity, enabled: Boolean(unlocked && viewingRow && viewingSummary), profileId: viewingRow?.id || "" });
  const savedDetails = useMemo(() => details.own ? buildSavedSubmissions(details.own) : [], [details.own]);
  const viewingSubmission = savedDetails.find((submission) => submission.phase === viewing?.phase);

  useEffect(() => {
    if (loading || !unlocked) return;
    const visibleIds = new Set(rows.map((row) => row.id));
    setViewing((current) => current && !visibleIds.has(current.profileId) ? null : current);
    setOpenIds((current) => [...current].every((id) => visibleIds.has(id)) ? current : new Set([...current].filter((id) => visibleIds.has(id))));
  }, [rows, loading, unlocked]);

  useEffect(() => {
    setPageIndex(0);
  }, [filterField, filterValue, pageSize, user?.id, user?._id, user?.companyId]);

  const toggle = (id) =>
    setOpenIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const pageCount = Math.max(1, Math.ceil(filteredRows.length / pageSize));
  const currentIndex = Math.min(pageIndex, pageCount - 1);
  const pageRows = filteredRows.slice(currentIndex * pageSize, (currentIndex + 1) * pageSize);

  useEffect(() => {
    setPageIndex((previous) => Math.min(previous, pageCount - 1));
  }, [pageCount]);

  return (
    <TablePageLayout
      title={sectionTitle}
      description={isComplianceOfficer ? tUi("Review the onboarding information submitted by your company’s clients.") : tUi("Here you can view all the phases that have been submitted by your clients.")}
      className="submissions-table-page"
      loading={unlocked && loading}
    >
      <div className="sub-protected-content" aria-hidden={!unlocked} inert={!unlocked ? "" : undefined}>
        <div className="sub-toolbar">
          <ManagementTableToolbar
            customFilters={selectedProfileId && <button type="button" className="management-row-action is-neutral" onClick={onShowAll}><UiText text="Show all clients" /></button>}
            title={sectionTitle}
            columns={isComplianceOfficer ? COMPLIANCE_FILTER_COLUMNS : FILTER_COLUMNS}
            filterField={filterField}
            setFilterField={setFilterField}
            filterValue={filterValue}
            setFilterValue={setFilterValue}
            filterableFields={filterableFields}
            searchPlaceholder={isComplianceOfficer ? "Search submitted information by client, status, phase, or date..." : "Search submissions by client, status, or phase..."}
          />
        </div>

        {error ? <div className="sub-error" role="alert"><UiText text={error} /> <button type="button" className="management-row-action is-neutral" onClick={retry}><UiText text="Retry" /></button></div> : null}

        {unlocked && loading ? <GenericTableLoader /> : !unlocked ? null : pageRows.length === 0 ? (
          <div className="sub-empty">{error ? "" : rows.length === 0 ? <UiText text={"No client submissions to show."} /> : <UiText text={"No submissions match your search."} />}</div>
        ) : (
          <div className="sub-list">
            <div className="sub-list-heading" aria-hidden="true">
              <span><UiText text={"Client"} /></span>
              <span><UiText text={"Current phase"} /></span>
              <span><UiText text={"Status"} /></span>
              <span><UiText text={"Date created"} /></span>
              <span><UiText text={"Actions"} /></span>
            </div>
            {pageRows.map((row) => (
              <SubmissionAccordion
                key={row.id}
                row={row}
                open={openIds.has(row.id)}
                onToggle={() => toggle(row.id)}
                onView={(r, submission) => setViewing({ profileId: r.id, phase: submission.phase })}
              />
            ))}
          </div>
        )}

        {unlocked && !loading && (
          <ManagementTablePagination
            pagination={{ pageIndex: currentIndex, pageSize }}
            total={filteredRows.length}
            onPageChange={setPageIndex}
          />
        )}
      </div>

      {unlocked && viewingRow && viewingSummary ? (
        <SubmissionViewModal
          clientName={viewingRow.username}
          submission={viewingSubmission || viewingSummary}
          loading={details.loading}
          error={details.error || (details.own && !viewingSubmission ? "No phases submitted yet." : "")}
          onRetry={details.retry}
          onClose={() => setViewing(null)}
        />
      ) : null}

      {!unlocked ? <PassKeyGate key={identity} section="information" showKeypadOnDefault={user?.role === "rm"} onVerified={() => setVerifiedFor(identity)} onCancel={onCancel} sectionLabel={sectionTitle} /> : null}
    </TablePageLayout>
  );
}

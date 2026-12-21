"use client";
import { UiText, useTranslation } from "@/app/context/LanguageContext";


import { useEffect, useMemo, useState } from "react";
import { useUser } from "@/app/context/UserContext";
import GenericTableLoader from "./pagecomponents/generictablecomps/generictableloader";
import TablePageLayout from "./pagecomponents/TablePageLayout";
import ManagementTableToolbar from "./pagecomponents/ManagementTableToolbar";
import { buildSavedSubmissions } from "@/lib/onboarding/contract";
import useSavedOnboarding from "./submissions/useSavedOnboarding";
import SubmissionViewModal from "./submissions/SubmissionViewModal";
import PhaseRow from "./submissions/PhaseRow";
import "./styles/generictable.css";
import "./styles/submissions.css";

const FILTERABLE_FIELDS = ["phase", "name", "status"];
const FILTER_COLUMNS = [
  { accessorKey: "phase", header: "Phase number" },
  { accessorKey: "name", header: "Phase name" },
  { accessorKey: "status", header: "Status" },
];

// The client's own submitted phases only, without the staff client accordion.
export default function ClientSubmissionsPage() {
  const { t: tUi } = useTranslation();
  const { user } = useUser();
  const identity = `${user?.role || ""}:${user?.companyId || ""}:${user?.id || user?._id || ""}`;
  const { own, loading, error, retry } = useSavedOnboarding({ identity, enabled: user?.role === "client" });
  const submissions = useMemo(() => own ? buildSavedSubmissions(own) : [], [own]);
  const [viewingPhase, setViewingPhase] = useState(null);
  const viewing = submissions.find((submission) => submission.phase === viewingPhase);
  const [filterField, setFilterField] = useState("all");
  const [filterValue, setFilterValue] = useState("");

  useEffect(() => {
    setViewingPhase(null);
    setFilterField("all");
    setFilterValue("");
  }, [identity]);

  const filteredSubmissions = useMemo(() => {
    const needle = filterValue.trim().toLowerCase();
    if (!needle) return submissions;
    const fields = filterField === "all" ? FILTERABLE_FIELDS : [filterField];
    return submissions.filter((submission) => fields.some((field) => {
      const value = field === "status"
        ? submission.completed ? "Completed" : "In progress"
        : submission[field];
      return String(value ?? "").toLowerCase().includes(needle);
    }));
  }, [submissions, filterField, filterValue]);

  const ownerName = user?.fullName || user?.username || "You";

  return (
    <TablePageLayout
      title="Submitted Information"
      description="Here you can view all the phases you have submitted."
      className="client-submissions-table-page"
      loading={loading}
    >
      <ManagementTableToolbar
        title="Submitted Information"
        columns={FILTER_COLUMNS}
        filterableFields={FILTERABLE_FIELDS}
        filterField={filterField}
        setFilterField={setFilterField}
        filterValue={filterValue}
        setFilterValue={setFilterValue}
        searchPlaceholder="Search submissions by phase, name, or status..."
      />

      {error ? <div className="sub-error" role="alert"><UiText text={error} /> <button type="button" className="management-row-action is-neutral" onClick={retry}><UiText text="Retry" /></button></div> : null}

      {loading ? <GenericTableLoader /> : filteredSubmissions.length === 0 ? (
        <div className="sub-empty">{error ? "" : submissions.length === 0 ? <UiText text={"You have not submitted any phases yet."} /> : <UiText text={"No submissions match your search."} />}</div>
      ) : (
        <div className="sub-list sub-list-tight" role="region" aria-label={tUi("Submitted phases")} tabIndex={0}>
          <div className="sub-phase-list-heading" aria-hidden="true">
            <span />
            <span>#</span>
            <span><UiText text={"Phase"} /></span>
            <span><UiText text={"Completed at"} /></span>
            <span><UiText text={"Progress"} /></span>
            <span><UiText text={"Actions"} /></span>
          </div>
          {filteredSubmissions.map((s) => (
            <PhaseRow
              key={s.phase}
              submission={s}
              logLabel={ownerName}
              onView={(sub) => setViewingPhase(sub.phase)}
            />
          ))}
        </div>
      )}

      {viewing ? (
        <SubmissionViewModal
          clientName={ownerName}
          clientActions={own?.canEditAnswers ?? own?.status === "ongoing"}
          submission={viewing}
          onClose={() => setViewingPhase(null)}
        />
      ) : null}
    </TablePageLayout>
  );
}

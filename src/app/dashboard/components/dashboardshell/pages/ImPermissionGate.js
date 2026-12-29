"use client";

import { useUser } from "@/app/context/UserContext";
import { UiText } from "@/app/context/LanguageContext";
import { hasImPermission } from "@/lib/imAccess";
import TablePageLayout from "./pagecomponents/TablePageLayout";
import OnboardingReportDialog from "./OnboardingReportDialog";
import { Icon, ModalButton } from "./modalkit/ModalKit";
import "./styles/imaccessnotice.css";

// Do not mount protected children, their effects or their open viewers after revocation.
export default function ImPermissionGate({ permission, permissions, title, children, onClose }) {
  const { user } = useUser();
  if ((permissions || [permission]).every((key) => hasImPermission(user, key))) return children;
  const notice = <div className="im-access-notice" role="status">
    <Icon name="lock" size={30} />
    <h2><UiText text="Access restricted" /></h2>
    <p><UiText text="Your Compliance Officer has disabled this access. Contact your Compliance Officer to request access." /></p>
  </div>;
  return onClose ? <OnboardingReportDialog title={title} onClose={onClose}
    footer={<ModalButton icon="x" onClick={onClose}><UiText text="Close" /></ModalButton>}>
    {notice}
  </OnboardingReportDialog> : <TablePageLayout title={title}>{notice}</TablePageLayout>;
}

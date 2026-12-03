import { getLanguage } from "@/lib/i18n/languages";
import Image from "next/image";

// Local SVGs include England's St George's Cross for English, rather than the UK flag.
export default function LanguageFlag({ language = "en" }) {
  const { code } = getLanguage(language);
  return <Image className="dashboard-language-flag" src={`/images/flags/${code}.svg`} width={27} height={18} alt="" aria-hidden="true" unoptimized />;
}

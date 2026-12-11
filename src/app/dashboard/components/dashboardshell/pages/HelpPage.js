"use client";
import { UiText, useTranslation } from "@/app/context/LanguageContext";


import { useEffect, useMemo, useRef, useState } from "react";
import { Icon } from "./dashboard/DashboardUI";
import { complianceHelpSections } from "./complianceHelpContent";
import HelpMagnifier from "./HelpMagnifier";
import "./styles/managementtable.css";
import "./styles/help.css";

// Each dashboard supplies its role-specific content; Compliance Officer content is the default.
export default function HelpPage({ onNavigate, sections: helpSections = complianceHelpSections, description = "Explore every Compliance Officer section, its functions, actions and window contents.", searchHint = "Try “password”, “team members”, “document viewer” or “approve”.", emptyHint = "Try a section name, action or field such as “email”, “client details” or “file size”." }) {
  const { t: tUi } = useTranslation();
  const [query, setQuery] = useState("");
  const [showBackToTop, setShowBackToTop] = useState(false);
  const [magnifierEnabled, setMagnifierEnabled] = useState(false);
  const pageRef = useRef(null);
  const articlesRef = useRef(null);
  const searchRef = useRef(null);

  useEffect(() => {
    const scroller = articlesRef.current;
    if (!scroller) return undefined;
    const updateButton = () => setShowBackToTop(scroller.scrollTop > 240);
    updateButton();
    scroller.addEventListener("scroll", updateButton, { passive: true });
    return () => scroller.removeEventListener("scroll", updateButton);
  }, []);

  useEffect(() => {
    articlesRef.current?.scrollTo({ top: 0, behavior: "auto" });
    setShowBackToTop(false);
  }, [query, helpSections, tUi]);

  useEffect(() => {
    if (!magnifierEnabled) return undefined;
    const disableOnEscape = (event) => {
      if (event.key === "Escape") setMagnifierEnabled(false);
    };
    const disableOnLeftClick = (event) => {
      if (event.button !== 0 || event.pointerType === "touch") return;
      // The button handles its own toggle; dismissing on its pointerdown would re-enable on click.
      if (event.target?.closest?.(".compliance-help-magnifier")) return;
      setMagnifierEnabled(false);
    };
    document.addEventListener("keydown", disableOnEscape);
    document.addEventListener("pointerdown", disableOnLeftClick, true);
    return () => {
      document.removeEventListener("keydown", disableOnEscape);
      document.removeEventListener("pointerdown", disableOnLeftClick, true);
    };
  }, [magnifierEnabled]);

  const backToTop = () => {
    const scroller = articlesRef.current;
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    scroller?.scrollTo({
      top: 0,
      behavior: reducedMotion ? "auto" : "smooth",
    });
    (scroller?.querySelector("h2[tabindex]") || scroller)?.focus({ preventScroll: true });
  };
  const sections = useMemo(() => {
    const terms = query.trim().toLocaleLowerCase().split(/\s+/).filter(Boolean);
    if (!terms.length) return helpSections;
    return helpSections.map((section) => {
      const functions = section.functions.filter((item) => {
        const text = [section.title, section.description, item.title, item.action, item.data, item.note].filter(Boolean).flatMap((text) => [text, tUi(text)]).join(" ").toLocaleLowerCase();
        const searchableText = /window|viewer|confirmation/.test(text) ? `${text} modal dialog` : text;
        return terms.every((term) => searchableText.includes(term));
      });
      return { ...section, functions };
    }).filter((section) => section.functions.length);
  }, [query, tUi, helpSections]);
  const functionCount = sections.reduce((count, section) => count + section.functions.length, 0);
  const clearSearch = () => { setQuery(""); searchRef.current?.focus(); };
  const jumpToSection = (event, sectionKey) => {
    event.preventDefault();
    const scroller = articlesRef.current;
    const target = document.getElementById(`help-section-${sectionKey}`);
    const section = target?.closest(".compliance-help-section");
    if (!scroller || !section || !scroller.contains(section)) return;
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    scroller.scrollTo({
      top: scroller.scrollTop + section.getBoundingClientRect().top - scroller.getBoundingClientRect().top - 4,
      behavior: reducedMotion ? "auto" : "smooth",
    });
    target?.focus({ preventScroll: true });
  };

  return (
    <div ref={pageRef} className="management-table-page compliance-help-page">
      <header className="management-table-heading">
        <h1><UiText text={"Help"} /></h1>
        <p><UiText text={description} /></p>
      </header>

      <div className="compliance-help-layout">
        <div className="compliance-help-controls">
          <div className="compliance-help-search-panel" role="search" aria-label={tUi("Help guide")}>
            <label htmlFor="compliance-help-search"><UiText text={"Search Help"} /></label>
            <div className="compliance-help-search-row">
              <div className="compliance-help-search-field">
                <Icon name="search" size={20} />
                <input ref={searchRef} id="compliance-help-search" type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder={tUi("Search functions, actions, modals or data…")} aria-describedby="compliance-help-search-hint" aria-controls="compliance-help-results" />
              </div>
              {query && <button type="button" className="compliance-help-clear" onClick={clearSearch} data-log-title="Clear Help search"><Icon name="x" size={16} /><UiText text={"Clear search"} /></button>}
            </div>
            <p id="compliance-help-search-hint"><UiText text={searchHint} /></p>
            <p className="compliance-help-result-count" role="status" aria-live="polite" aria-atomic="true">{tUi("{value0} functions in {value1} sections", { value0: functionCount, value1: sections.length })}{query.trim() ? tUi(" matching “{value0}”", { value0: query.trim() }) : ""}.</p>
          </div>

          <nav className="compliance-help-index" aria-label={tUi("Help sections")}>
            <h2><UiText text={"Sidebar sections"} /></h2>
            <ol>
              {sections.map((section) => <li key={section.key}><a href={`#help-section-${section.key}`} onClick={(event) => jumpToSection(event, section.key)} data-log-title={`Help: jump to ${section.title}`}><Icon name={section.icon} size={22} /><span><UiText text={section.title} /></span><span className="compliance-help-index-count" aria-label={tUi("{value0} functions", { value0: section.functions.length })}>{section.functions.length}</span></a></li>)}
            </ol>
            {!sections.length && <p><UiText text={"No matching sections."} /></p>}
          </nav>
        </div>

        <div ref={articlesRef} id="compliance-help-results" className="compliance-help-articles" role="region" aria-label={tUi("Help guide")} tabIndex={0}>
          {!sections.length && <div className="compliance-help-empty"><Icon name="search" size={28} /><h2><UiText text={"No functions found"} /></h2><p><UiText text={emptyHint} /></p><button type="button" className="compliance-help-clear" onClick={clearSearch} data-log-title="Reset Help search"><UiText text={"Clear search"} /></button></div>}
          {sections.map((section) => <section key={section.key} className="compliance-help-section" aria-labelledby={`help-section-${section.key}`}>
            <header className="compliance-help-section-header">
              <span className="compliance-help-section-icon"><Icon name={section.icon} size={22} /></span>
              <div className="compliance-help-section-title"><h2 id={`help-section-${section.key}`} tabIndex={-1}><UiText text={section.title} /></h2><p><UiText text={section.description} /></p></div>
              {onNavigate && section.key !== "help" && <div className="compliance-help-actions">
                <button type="button" className="compliance-help-open compliance-help-guide" onClick={() => onNavigate("userguide")} aria-label={tUi("Open {value0}", { value0: tUi("User Guide") })} data-log-title={`Help: go to guide from ${section.title}`}><Icon name="userguide" size={17} /><UiText text={"Go to guide"} /></button>
                <button type="button" className="compliance-help-open" onClick={() => onNavigate(section.key)} aria-label={tUi("Open {value0}", { value0: section.title })} data-log-title={`Help: open ${section.title}`}><UiText text={"Open section"} /><Icon name="chevronRight" size={17} /></button>
              </div>}
            </header>
            <div className="compliance-help-functions">
              {section.functions.map((item) => <article className="compliance-help-function" key={item.title}><h3><UiText text={item.title} /></h3><p><UiText text={item.action} /></p><p className="compliance-help-data"><strong><UiText text={"Data and fields: "} /></strong><UiText text={item.data} /></p>{item.note && <p className="compliance-help-note"><Icon name="info" size={17} /><span><UiText text={item.note} /></span></p>}</article>)}
            </div>
          </section>)}
        </div>
      </div>
      <div className="compliance-help-floating-actions" role="group" aria-label={tUi("Help reading controls")}>
        <button
          type="button"
          className="compliance-help-magnifier"
          aria-label={tUi("Text magnifier")}
          aria-pressed={magnifierEnabled}
          title={magnifierEnabled ? tUi("Turn off text magnifier (Escape)") : tUi("Turn on text magnifier")}
          onClick={() => setMagnifierEnabled((enabled) => !enabled)}
          data-log-title={magnifierEnabled ? "Help: Disable text magnifier" : "Help: Enable text magnifier"}
        >
          <Icon name="search" size={32} />
        </button>
        {showBackToTop && (
          <button type="button" className="compliance-help-back-to-top" onClick={backToTop} data-log-title="Help: Back to top" title={tUi("Back to top")}>
            <Icon name="chevronDown" size={22} />
            <span><UiText text={"Back to top"} /></span>
          </button>
        )}
      </div>
      <HelpMagnifier enabled={magnifierEnabled} sourceRef={pageRef} contentVersion={query} />
    </div>
  );
}

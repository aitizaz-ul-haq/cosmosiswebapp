"use client";
import { UiText, useTranslation } from "@/app/context/LanguageContext";

import { Fragment, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Icon } from "./dashboard/DashboardUI";
import { userGuideSections, userGuideTopics } from "./userGuideContent";
import "./modalkit/modalkit.css";
import "./styles/managementtable.css";
import "./styles/userguide.css";

const normalize = (value) => String(value).toLocaleLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
const escapeRegExp = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const STOP_WORDS = new Set(["how", "to", "a", "an", "the", "do", "i", "my", "me", "can", "of", "in", "on", "for", "and", "or", "with", "what", "does"]);
const hasWord = (text, term) => text.startsWith(term) || text.includes(` ${term}`);

// Splits the query into search terms. A trailing "s" is optional so "managers" finds "manager".
const parseQuery = (query) => {
  const words = normalize(query).split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  const meaningful = words.filter((word) => !STOP_WORDS.has(word));
  return (meaningful.length ? meaningful : words).map((word) => (word.length > 3 && word.endsWith("s") ? [word, word.slice(0, -1)] : [word]));
};

// Matches in the title count most, then keywords, then the section name, then the text of the steps.
const scoreTopic = (entry, terms) => {
  let score = 0;
  for (const variants of terms) {
    let best = 0;
    for (const term of variants) {
      if (hasWord(entry.title, term)) best = Math.max(best, 12);
      else if (entry.title.includes(term)) best = Math.max(best, 8);
      else if (hasWord(entry.keywords, term)) best = Math.max(best, 6);
      else if (entry.keywords.includes(term)) best = Math.max(best, 4);
      else if (entry.section.includes(term)) best = Math.max(best, 3);
      else if (entry.steps.includes(term)) best = Math.max(best, 1);
    }
    if (!best) return 0;
    score += best;
  }
  return score;
};

function Highlighted({ text, terms }) {
  const words = terms.flat().filter(Boolean);
  if (!words.length) return text;
  const pattern = new RegExp(`(${words.map(escapeRegExp).join("|")})`, "gi");
  return text.split(pattern).map((part, index) => (index % 2 ? <mark key={index}>{part}</mark> : part));
}

// Lists every step; the current one is centred and sharp, the rest are blurred, and the list slides as the step changes.
function StepReel({ steps, stepIndex, onSelect }) {
  const viewportRef = useRef(null);
  const itemRefs = useRef([]);
  const [offset, setOffset] = useState(0);

  useLayoutEffect(() => {
    const place = () => {
      const viewport = viewportRef.current;
      const item = itemRefs.current[stepIndex];
      if (!viewport || !item) return;
      setOffset(viewport.clientHeight / 2 - (item.offsetTop + item.offsetHeight / 2));
    };
    place();
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(place);
    if (observer && viewportRef.current) observer.observe(viewportRef.current);
    return () => observer?.disconnect();
  }, [stepIndex, steps]);

  return (
    <div className="user-guide-reel" ref={viewportRef}>
      <ol className="user-guide-reel-track" style={{ transform: `translateY(${offset}px)` }}>
        {steps.map((item, index) => {
          const distance = Math.abs(index - stepIndex);
          return (
            <li key={item.image + index} ref={(node) => { itemRefs.current[index] = node; }} className={`user-guide-reel-item${distance === 0 ? " is-current" : ""}`} data-distance={Math.min(distance, 3)} aria-current={distance === 0 ? "step" : undefined}>
              <button type="button" onClick={() => onSelect(index)} data-log-title={`User Guide: step ${index + 1}`}>
                <span className="user-guide-reel-number">{index + 1}</span>
                <span className="user-guide-reel-text"><UiText text={item.text} /></span>
              </button>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

// The Compliance Officer guide is the default; the Investment Manager dashboard passes its own sections/topics.
export default function UserGuidePage({ sections = userGuideSections, topics = userGuideTopics, description = "Step-by-step guides with screenshots for everything you can do as a Compliance Officer.", searchExample = "Search for a topic, e.g. add investment manager" }) {
  const { t: tUi } = useTranslation();
  const listId = useId();
  const searchRef = useRef(null);
  const [query, setQuery] = useState("");
  const [suggestionsOpen, setSuggestionsOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const [topicId, setTopicId] = useState(null);
  const [stepIndex, setStepIndex] = useState(0);

  const topic = useMemo(() => topics.find((item) => item.id === topicId) || null, [topicId, topics]);

  const searchIndex = useMemo(() => topics.map((item) => {
    const both = (value) => normalize(`${value} ${tUi(value)}`);
    return {
      topic: item,
      title: `${both(item.title)} ${item.tag ? both(item.tag) : ""}`,
      keywords: normalize(item.keywords.join(" ")),
      section: both(item.section),
      steps: item.steps.map((entry) => both(entry.text)).join(" "),
    };
  }), [tUi, topics]);

  const terms = useMemo(() => parseQuery(query), [query]);

  // Instant results: an empty search lists every topic by section; typing ranks the matching topics.
  const options = useMemo(() => {
    if (!terms.length) {
      return sections.flatMap((section) => topics.filter((item) => item.section === section).map((item) => ({ topic: item, group: section })));
    }
    return searchIndex
      .map((entry, order) => ({ topic: entry.topic, score: scoreTopic(entry, terms), order }))
      .filter((entry) => entry.score > 0)
      .sort((a, b) => b.score - a.score || a.order - b.order);
  }, [searchIndex, terms, sections, topics]);

  // Warm the cache so moving between steps never shows an empty frame.
  useEffect(() => {
    topic?.steps.forEach((item) => { const image = new window.Image(); image.src = item.image; });
  }, [topic]);

  const openTopic = (item) => {
    setTopicId(item.id);
    setStepIndex(0);
    setQuery(tUi(item.title));
    setSuggestionsOpen(false);
  };
  const clearSearch = () => {
    setQuery("");
    setTopicId(null);
    setStepIndex(0);
    setSuggestionsOpen(false);
    searchRef.current?.focus();
  };
  const onSearchKeyDown = (event) => {
    if (event.key === "ArrowDown" && options.length) { event.preventDefault(); setSuggestionsOpen(true); setActiveIndex((index) => (index + 1) % options.length); }
    else if (event.key === "ArrowUp" && options.length) { event.preventDefault(); setSuggestionsOpen(true); setActiveIndex((index) => (index - 1 + options.length) % options.length); }
    else if (event.key === "Enter" && suggestionsOpen && options[activeIndex]) { event.preventDefault(); openTopic(options[activeIndex].topic); }
    else if (event.key === "Escape") setSuggestionsOpen(false);
  };

  useEffect(() => {
    if (suggestionsOpen) document.getElementById(`${listId}-option-${activeIndex}`)?.scrollIntoView({ block: "nearest" });
  }, [activeIndex, listId, suggestionsOpen]);

  const steps = topic?.steps || [];
  const current = steps[stepIndex];
  const isLast = stepIndex === steps.length - 1;
  const showSuggestions = suggestionsOpen;

  return (
    <div className="management-table-page user-guide-page">
      <header className="management-table-heading">
        <h1><UiText text={"User Guide"} /></h1>
        <p><UiText text={description} /></p>
      </header>

      <section className="user-guide-panel" aria-labelledby="user-guide-panel-title">
        <h2 id="user-guide-panel-title"><UiText text={"How to"} /></h2>
        <div className="user-guide-search-row">
          <div className="user-guide-search-field">
            <Icon name="search" size={20} />
            <input
              ref={searchRef}
              type="text"
              role="combobox"
              aria-expanded={Boolean(showSuggestions)}
              aria-controls={listId}
              aria-autocomplete="list"
              aria-activedescendant={showSuggestions && options[activeIndex] ? `${listId}-option-${activeIndex}` : undefined}
              aria-label={tUi("Search for a topic")}
              value={query}
              placeholder={tUi(searchExample)}
              autoComplete="off"
              onChange={(event) => { setQuery(event.target.value); setActiveIndex(0); setSuggestionsOpen(true); }}
              onFocus={(event) => { setSuggestionsOpen(true); event.target.select(); }}
              onClick={() => setSuggestionsOpen(true)}
              onBlur={() => setSuggestionsOpen(false)}
              onKeyDown={onSearchKeyDown}
            />
            {showSuggestions && (
              <ul id={listId} className="user-guide-suggestions" role="listbox" aria-label={tUi("Matching topics")}>
                {options.map((option, index) => (
                  <Fragment key={option.topic.id}>
                    {option.group && <li className="user-guide-group" role="presentation"><UiText text={option.group} /></li>}
                    <li id={`${listId}-option-${index}`} role="option" aria-selected={index === activeIndex}>
                      <button type="button" tabIndex={-1} className={index === activeIndex ? "is-active" : ""} onMouseDown={(event) => event.preventDefault()} onMouseEnter={() => setActiveIndex(index)} onClick={() => openTopic(option.topic)} data-log-title={`User Guide: open ${option.topic.title}`}>
                        <span><Highlighted text={tUi(option.topic.title)} terms={terms} /></span>
                        {!option.group && <small><UiText text={option.topic.section} /></small>}
                      </button>
                    </li>
                  </Fragment>
                ))}
                {!options.length && <li className="user-guide-no-match" role="option" aria-selected="false" aria-disabled="true"><UiText text={"No matching topic"} /></li>}
              </ul>
            )}
          </div>
          {query && <button type="button" className="user-guide-clear" onClick={clearSearch} data-log-title="Clear User Guide search"><Icon name="x" size={16} /><UiText text={"Clear search"} /></button>}
        </div>
        <ul className="user-guide-tags" aria-label={tUi("Popular topics")}>
          {topics.filter((item) => item.featured).map((item) => (
            <li key={item.id}>
              <button type="button" className={`mk-pill tone-${item.tone} user-guide-tag${item.id === topicId ? " is-selected" : ""}`} aria-pressed={item.id === topicId} onClick={() => openTopic(item)} data-log-title={`User Guide: ${item.tag}`}>
                <UiText text={item.tag} />
              </button>
            </li>
          ))}
        </ul>
      </section>

      {!topic && (
        <section className="user-guide-viewer user-guide-empty" aria-live="polite">
          <Icon name="search" size={30} />
          <p><UiText text={"Please search for a topic to find guidelines on"} /></p>
        </section>
      )}

      {topic && current && (
        <section className="user-guide-viewer" aria-labelledby="user-guide-topic-title">
          <header className="user-guide-viewer-header">
            <h2 id="user-guide-topic-title"><UiText text={topic.title} /></h2>
            <span className={`mk-pill tone-${topic.tone}`}><UiText text={topic.section} /></span>
          </header>
          <div className="user-guide-step">
            <figure className="user-guide-shot">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img key={current.image} src={current.image} alt={tUi("Screenshot for step {value0}: {value1}", { value0: stepIndex + 1, value1: tUi(current.text) })} />
            </figure>
            <div className="user-guide-instruction">
              <p className="user-guide-step-count" aria-live="polite">{tUi("Step {value0} of {value1}", { value0: stepIndex + 1, value1: steps.length })}</p>
              <StepReel steps={steps} stepIndex={stepIndex} onSelect={setStepIndex} />
              <div className="user-guide-nav">
                <button type="button" className="user-guide-back" onClick={() => setStepIndex((index) => index - 1)} disabled={stepIndex === 0} data-log-title="User Guide: Back"><Icon name="chevronRight" size={16} /><UiText text={"Back"} /></button>
                <button type="button" className="user-guide-next" onClick={() => setStepIndex(isLast ? 0 : stepIndex + 1)} data-log-title={isLast ? "User Guide: Start over" : "User Guide: Next"}>
                  <UiText text={isLast ? "Start over" : "Next"} />
                  {!isLast && <Icon name="chevronRight" size={16} />}
                </button>
              </div>
            </div>
          </div>
          <ol className="user-guide-dots" aria-label={tUi("Steps")}>
            {steps.map((item, index) => (
              <li key={item.image + index}>
                <button type="button" className={index === stepIndex ? "is-current" : index < stepIndex ? "is-done" : ""} aria-label={tUi("Go to step {value0}", { value0: index + 1 })} aria-current={index === stepIndex ? "step" : undefined} onClick={() => setStepIndex(index)} data-log-title={`User Guide: step ${index + 1}`} />
              </li>
            ))}
          </ol>
        </section>
      )}
    </div>
  );
}

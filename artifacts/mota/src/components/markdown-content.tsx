import { useState } from "react";
import { MapPin } from "lucide-react";
import { ActivityInfoSheet, TIMED_ACTIVITY_RE } from "./activity-info-sheet";

function parseInline(text: string): React.ReactNode[] {
  const parts = text.split(/(\*\*[^*\n]+\*\*|\*[^*\n]+\*)/);
  const result: React.ReactNode[] = [];
  parts.forEach((part, i) => {
    if (!part) return;
    if (part.startsWith("**") && part.endsWith("**")) {
      result.push(<strong key={i}>{part.slice(2, -2)}</strong>);
    } else if (part.startsWith("*") && part.endsWith("*")) {
      result.push(<em key={i}>{part.slice(1, -1)}</em>);
    } else {
      result.push(part);
    }
  });
  return result;
}

function renderHeading(level: number, children: React.ReactNode, key: number): React.ReactNode {
  switch (level) {
    case 1: return <h1 key={key}>{children}</h1>;
    case 2: return <h2 key={key}>{children}</h2>;
    case 3: return <h3 key={key}>{children}</h3>;
    case 4: return <h4 key={key}>{children}</h4>;
    case 5: return <h5 key={key}>{children}</h5>;
    default: return <h6 key={key}>{children}</h6>;
  }
}

interface MarkdownContentProps {
  content: string;
  className?: string;
  destinations?: string;
  enableAlternatives?: boolean;
}

export function MarkdownContent({
  content,
  className = "",
  destinations,
  enableAlternatives = false,
}: MarkdownContentProps) {
  const [activeActivity, setActiveActivity] = useState<string | null>(null);

  const lines = content.split("\n");
  const blocks: React.ReactNode[] = [];
  const listItems: string[] = [];
  const paraLines: string[] = [];
  let blockKey = 0;

  const flushList = () => {
    if (listItems.length === 0) return;
    const items = [...listItems];
    listItems.length = 0;
    blocks.push(
      <ul key={blockKey++} className="my-2 pl-5">
        {items.map((itemText, i) => {
          const isActivity = !!destinations && TIMED_ACTIVITY_RE.test(itemText.trim());
          return (
            <li key={i} className="list-disc text-foreground/90 leading-snug mb-1">
              {parseInline(itemText)}
              {isActivity && (
                <button
                  type="button"
                  onClick={() => setActiveActivity(itemText)}
                  className="inline-flex items-center ml-1.5 text-red-500 hover:text-red-600 transition-colors align-middle print:hidden"
                  title="Ver en mapa e información"
                >
                  <MapPin className="w-3 h-3" />
                </button>
              )}
            </li>
          );
        })}
      </ul>,
    );
  };

  const flushPara = () => {
    if (paraLines.length === 0) return;
    const lines2 = [...paraLines];
    paraLines.length = 0;
    const nodes: React.ReactNode[] = [];
    lines2.forEach((line, i) => {
      if (i > 0) nodes.push(<br key={`br-${i}`} />);
      nodes.push(...parseInline(line));
      const isActivity = !!destinations && TIMED_ACTIVITY_RE.test(line.trim());
      if (isActivity) {
        nodes.push(
          <button
            key={`pin-${i}`}
            type="button"
            onClick={() => setActiveActivity(line)}
            className="inline-flex items-center ml-1.5 text-red-500 hover:text-red-600 transition-colors align-middle print:hidden"
            title="Ver en mapa e información"
          >
            <MapPin className="w-3 h-3" />
          </button>,
        );
      }
    });
    blocks.push(
      <p key={blockKey++} className="mb-2 leading-relaxed">
        {nodes}
      </p>,
    );
  };

  for (const raw of lines) {
    const line = raw.trimEnd();

    if (!line.trim()) {
      flushPara();
      continue;
    }

    const headingMatch = line.match(/^(#{1,6})\s(.+)$/);
    if (headingMatch) {
      flushList();
      flushPara();
      blocks.push(renderHeading(headingMatch[1].length, parseInline(headingMatch[2]), blockKey++));
      continue;
    }

    if (/^[-*]\s/.test(line)) {
      flushPara();
      listItems.push(line.replace(/^[-*]\s/, ""));
      continue;
    }

    flushList();
    paraLines.push(line);
  }

  flushList();
  flushPara();

  return (
    <>
      <div className={className}>{blocks}</div>
      {destinations && activeActivity && (
        <ActivityInfoSheet
          activityText={activeActivity}
          destinations={destinations}
          open={!!activeActivity}
          onClose={() => setActiveActivity(null)}
          enableAlternatives={enableAlternatives}
        />
      )}
    </>
  );
}

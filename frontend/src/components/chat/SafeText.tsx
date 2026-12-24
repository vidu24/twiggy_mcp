import { Fragment, type ReactNode } from "react";

interface SafeTextProps {
  text: string;
  className?: string;
  variant?: "light" | "dark";
}

const INLINE_TOKEN_REGEX = /(\*\*[^*]+\*\*|`[^`]+`|₹[\d,]+(?:\.\d{1,2})?)/g;

function renderInline(
  line: string,
  keyPrefix: string,
  variant: "light" | "dark",
): ReactNode[] {
  const parts = line.split(INLINE_TOKEN_REGEX);
  const strongClass = variant === "dark" ? "font-semibold text-[#FFF4E6]" : "font-semibold text-stone-900";
  const codeClass =
    variant === "dark"
      ? "rounded bg-[#3A2630] px-1.5 py-0.5 font-mono text-[0.85em] text-[#FFB23F]"
      : "rounded bg-stone-100 px-1.5 py-0.5 font-mono text-[0.85em] text-stone-800";
  const priceClass =
    variant === "dark" ? "font-semibold text-[#FFB23F]" : "font-semibold text-[#E04810]";

  return parts.map((part, idx) => {
    const key = `${keyPrefix}-${idx}`;
    if (!part) return null;

    if (part.startsWith("**") && part.endsWith("**") && part.length > 4) {
      return (
        <strong key={key} className={strongClass}>
          {part.slice(2, -2)}
        </strong>
      );
    }

    if (part.startsWith("`") && part.endsWith("`") && part.length > 2) {
      return (
        <code key={key} className={codeClass}>
          {part.slice(1, -1)}
        </code>
      );
    }

    if (part.startsWith("₹")) {
      return (
        <span key={key} className={priceClass}>
          {part}
        </span>
      );
    }

    return <Fragment key={key}>{part}</Fragment>;
  });
}

/**
 * Pure React-element text renderer for untrusted LLM and catalog output.
 * Supports paragraphs, bullet lists, **bold**, `inline code`, and ₹ highlights
 * with zero dangerouslySetInnerHTML / innerHTML usage.
 */
export function SafeText({ text, className = "", variant = "light" }: SafeTextProps) {
  if (!text) return null;

  const lines = text.replace(/\r\n/g, "\n").split("\n");
  const blocks: ReactNode[] = [];
  let listItems: string[] = [];

  const flushList = (blockIndex: number) => {
    if (listItems.length === 0) return;
    blocks.push(
      <ul key={`ul-${blockIndex}`} className="my-1.5 list-disc space-y-1 pl-5">
        {listItems.map((item, idx) => (
          <li key={`li-${blockIndex}-${idx}`} className="leading-relaxed">
            {renderInline(item, `li-${blockIndex}-${idx}`, variant)}
          </li>
        ))}
      </ul>,
    );
    listItems = [];
  };

  lines.forEach((rawLine, idx) => {
    const trimmed = rawLine.trim();
    if (!trimmed) {
      flushList(idx);
      return;
    }

    const bulletMatch = /^[-*•]\s+(.+)$/.exec(trimmed);
    if (bulletMatch?.[1]) {
      listItems.push(bulletMatch[1]);
      return;
    }

    flushList(idx);
    blocks.push(
      <p key={`p-${idx}`} className="leading-relaxed">
        {renderInline(trimmed, `p-${idx}`, variant)}
      </p>,
    );
  });

  flushList(lines.length);

  return <div className={`space-y-1.5 break-words ${className}`}>{blocks}</div>;
}

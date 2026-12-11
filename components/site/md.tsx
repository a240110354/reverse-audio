import type { ReactNode } from "react";

// The approved copy writes links as [label](href). This turns them into real
// anchors wherever a section body renders: internal links keep the site's
// trailing-slash form, external ones open in a new tab and prove themselves.
export function withLinks(text: string, keyPrefix = "t"): ReactNode[] {
  const out: ReactNode[] = [];
  const re = /\[([^\]]+)\]\(([^)\s]+)\)/g;
  let last = 0;
  let match: RegExpExecArray | null;
  let index = 0;
  while ((match = re.exec(text)) !== null) {
    if (match.index > last) out.push(text.slice(last, match.index));
    const href = match[2];
    const external = /^https?:\/\//i.test(href);
    out.push(
      <a
        key={`${keyPrefix}-${index++}`}
        href={href}
        {...(external ? { target: "_blank", rel: "noopener noreferrer" } : {})}
      >
        {match[1]}
      </a>,
    );
    last = match.index + match[0].length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

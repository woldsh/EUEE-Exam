import katex from "katex";

type MathContentProps = { content: string; className?: string };
type Segment = { content: string; display: boolean; math: boolean };

const MATH_PATTERN = /\$\$([\s\S]+?)\$\$|\\\[([\s\S]+?)\\\]|\\\(([\s\S]+?)\\\)|\$([^\n$]+?)\$/g;

function splitContent(content: string): Segment[] {
  const segments: Segment[] = [];
  let lastIndex = 0;

  for (const match of content.matchAll(MATH_PATTERN)) {
    const index = match.index ?? 0;
    if (index > lastIndex) segments.push({ content: content.slice(lastIndex, index), display: false, math: false });
    const expression = match[1] ?? match[2] ?? match[3] ?? match[4] ?? "";
    segments.push({ content: expression, display: Boolean(match[1] || match[2]), math: true });
    lastIndex = index + match[0].length;
  }

  if (lastIndex < content.length) segments.push({ content: content.slice(lastIndex), display: false, math: false });
  return segments;
}

export function MathContent({ content, className }: MathContentProps) {
  return (
    <span className={className}>
      {splitContent(content).map((segment, index) => segment.math ? (
        <span
          className="question-math"
          key={`${index}-${segment.content}`}
          dangerouslySetInnerHTML={{
            __html: katex.renderToString(segment.content, {
              displayMode: segment.display,
              throwOnError: false,
              strict: "warn",
              trust: false,
            }),
          }}
        />
      ) : <span className="question-text-segment" key={`${index}-${segment.content}`}>{segment.content}</span>)}
    </span>
  );
}

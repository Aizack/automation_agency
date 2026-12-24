import React from 'react';

interface RichChatMessageContentProps {
  content: string;
  isUser?: boolean;
  onOpenTutorialSandbox: (topicId?: string) => void;
}

function renderInlineFormatting(
  text: string,
  keyPrefix: string,
  onOpenTutorialSandbox: (topicId?: string) => void
): React.ReactNode[] {
  const tokenRx = /(\[[^\]]+\]\([^)]+\)|\*\*[^*]+\*\*|\*[^*]+\*|`[^`]+`)/g;
  const parts = text.split(tokenRx);
  return parts.map((part, idx) => {
    const key = `${keyPrefix}-${idx}`;
    const linkMatch = /^\[([^\]]+)\]\(([^)]+)\)$/.exec(part);
    if (linkMatch) {
      const label = linkMatch[1];
      const href = linkMatch[2].trim();
      if (href.startsWith('/aprende')) {
        const qsIdx = href.indexOf('?');
        const params = new URLSearchParams(qsIdx >= 0 ? href.slice(qsIdx + 1) : '');
        const topic = params.get('topic') || undefined;
        return (
          <button
            key={key}
            type="button"
            onClick={() => onOpenTutorialSandbox(topic)}
            className="inline-flex items-center gap-1 mx-0.5 px-2 py-0.5 rounded bg-[#FEF3C7] hover:bg-[#FDE68A] border border-[#F59E0B]/50 text-[#92400E] font-mono text-[10.5px] font-bold cursor-pointer align-baseline"
          >
            {label}
          </button>
        );
      }
      return (
        <a
          key={key}
          href={href}
          target="_blank"
          rel="noopener noreferrer"
          className="underline font-semibold text-[#D9381E]"
        >
          {label}
        </a>
      );
    }

    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      return (
        <strong key={key} className="font-bold">
          {part.slice(2, -2)}
        </strong>
      );
    }

    if (part.startsWith('*') && part.endsWith('*') && part.length > 2) {
      return (
        <em key={key} className="italic text-[#6B6862]">
          {part.slice(1, -1)}
        </em>
      );
    }

    if (part.startsWith('`') && part.endsWith('`') && part.length > 2) {
      return (
        <code
          key={key}
          className="px-1 py-0.2 rounded bg-black/5 font-mono text-[10.5px]"
        >
          {part.slice(1, -1)}
        </code>
      );
    }

    return <React.Fragment key={key}>{part}</React.Fragment>;
  });
}

/**
 * Renderiza respuestas del Copiloto sin HTML crudo, convirtiendo negritas, rutas inline
 * y enlaces Markdown (/aprende?topic=...) en botones clicables al Sandbox.
 */
export const RichChatMessageContent: React.FC<RichChatMessageContentProps> = ({
  content,
  isUser,
  onOpenTutorialSandbox,
}) => {
  if (isUser) {
    return <span className="whitespace-pre-wrap">{content}</span>;
  }

  const lines = String(content || '').split('\n');
  return (
    <div className="space-y-1 text-[11.5px] leading-snug">
      {lines.map((line, i) => {
        if (!line.trim()) {
          return <div key={i} className="h-1" />;
        }
        return (
          <p key={i} className="m-0 break-words">
            {renderInlineFormatting(line, `ln-${i}`, onOpenTutorialSandbox)}
          </p>
        );
      })}
    </div>
  );
};

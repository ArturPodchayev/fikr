import type { CSSProperties } from "react";

/**
 * Заголовок, слова которого выезжают из-под маски (CSS .mw, без JS).
 * Текст целиком в DOM с первого байта: читалки и поиск видят обычную строку.
 */
export function MaskWords({ text }: { text: string }) {
  const words = text.split(/\s+/).filter(Boolean);
  return (
    <>
      {words.map((word, i) => (
        <span key={i}>
          <span className="mw">
            <span style={{ "--w": Math.min(i, 12) } as CSSProperties}>{word}</span>
          </span>
          {i < words.length - 1 ? " " : null}
        </span>
      ))}
    </>
  );
}

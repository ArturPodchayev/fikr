import { z } from "zod";

/**
 * Инструкция для JSON mode: DeepSeek требует слово «json» в промпте,
 * а схему модель видит только из текста.
 */
export function jsonInstruction(schema: z.ZodType): string {
  const jsonSchema = z.toJSONSchema(schema, { target: "draft-7" });
  return `Respond with a single json object only, no prose, no markdown fences. It must match this JSON Schema:\n${JSON.stringify(jsonSchema)}`;
}

/** Достаёт JSON из ответа модели: терпит ```json-ограды и текст вокруг. */
export function extractJson(raw: string): unknown {
  const text = raw.trim();
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1]!.trim() : text;
  try {
    return JSON.parse(candidate);
  } catch {
    const start = candidate.indexOf("{");
    const end = candidate.lastIndexOf("}");
    if (start === -1 || end <= start) return undefined;
    try {
      return JSON.parse(candidate.slice(start, end + 1));
    } catch {
      return undefined;
    }
  }
}

export function parseJsonOutput<T extends z.ZodType>(
  schema: T,
  raw: string | null,
): z.infer<T> | null {
  if (!raw) return null;
  const result = schema.safeParse(extractJson(raw));
  if (!result.success) {
    console.warn("[llm] json did not match schema", result.error.issues.slice(0, 3));
    return null;
  }
  return result.data;
}

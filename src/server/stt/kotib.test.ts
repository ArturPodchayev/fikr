import { describe, expect, it, vi } from "vitest";
import { isRetryable, keytermsFor, KOTIB_MAX_KEYTERMS, KotibStt } from "./kotib";
import { sttKeyterms } from "./keyterms";
import { SttError } from "./types";

const audio = new Uint8Array([1, 2, 3, 4]);
const input = { audio, contentType: "audio/ogg", languageHint: "uz" as const, keyterms: ["Hamkorbank", "Click"] };

function kotib(fetchImpl: typeof fetch) {
  return new KotibStt({ apiKey: "k", fetchImpl, log: () => undefined, timeoutMs: 1000 });
}

describe("Kotib AI STT", () => {
  it("успех: шлёт multipart с моделью, языком и keyterms, возвращает текст", async () => {
    let captured: FormData | undefined;
    const fetchImpl = vi.fn(async (_url: string | URL | Request, init?: RequestInit) => {
      captured = init?.body as FormData;
      return new Response(JSON.stringify({ text: "  Hamkorbank kartamni blokladi  " }), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    }) as unknown as typeof fetch;

    const result = await kotib(fetchImpl).transcribe(input);
    expect(result).toEqual({
      text: "Hamkorbank kartamni blokladi",
      provider: "kotib",
      model: "kotib-stt",
      confidence: null,
    });
    expect(captured!.get("model")).toBe("kotib-stt");
    expect(captured!.get("language")).toBe("uz");
    expect(captured!.get("response_format")).toBe("json");
    expect(captured!.getAll("keyterms[]")).toEqual(["Hamkorbank", "Click"]);
  });

  it("язык не передаём, если пользователь его не выбирал", async () => {
    let captured: FormData | undefined;
    const fetchImpl = vi.fn(async (_u: unknown, init?: RequestInit) => {
      captured = init?.body as FormData;
      return new Response(JSON.stringify({ text: "salom" }), { status: 200 });
    }) as unknown as typeof fetch;
    await kotib(fetchImpl).transcribe({ audio, contentType: "audio/ogg" });
    expect(captured!.get("language")).toBeNull();
  });

  it.each([402, 429, 502])("код %i — ошибка с кодом, дальше работает фолбэк", async (status) => {
    const fetchImpl = vi.fn(async () => new Response("no", { status })) as unknown as typeof fetch;
    await expect(kotib(fetchImpl).transcribe(input)).rejects.toMatchObject({ status });
    expect(isRetryable(status)).toBe(true);
  });

  it("таймаут и сеть — SttError без кода", async () => {
    const fetchImpl = vi.fn(async () => {
      throw new Error("The operation was aborted due to timeout");
    }) as unknown as typeof fetch;
    const error = await kotib(fetchImpl)
      .transcribe(input)
      .catch((e: unknown) => e);
    expect(error).toBeInstanceOf(SttError);
    expect((error as SttError).status).toBeUndefined();
  });

  it("пустой текст не считаем результатом", async () => {
    const fetchImpl = vi.fn(async () => new Response(JSON.stringify({ text: "   " }), { status: 200 })) as unknown as typeof fetch;
    await expect(kotib(fetchImpl).transcribe(input)).rejects.toBeInstanceOf(SttError);
  });

  it("keyterms: без повторов, не длиннее 50 символов, не больше 50 штук", () => {
    const many = Array.from({ length: 80 }, (_, i) => `Bank ${i}`);
    expect(keytermsFor(many)).toHaveLength(KOTIB_MAX_KEYTERMS);
    expect(keytermsFor(["Click", "click", " Click "])).toEqual(["Click"]);
    expect(keytermsFor(["x".repeat(80)])[0]).toHaveLength(50);
  });

  it("подсказки: платёжные системы и банки впереди остальных отраслей", () => {
    const terms = sttKeyterms(
      [
        { slug: "beeline-uz", name: "Beeline", category: "telecom" },
        { slug: "hamkorbank", name: "Hamkorbank", category: "bank" },
        { slug: "uzum-market", name: "Uzum Market", category: "services" },
        { slug: "kapitalbank", name: "Kapitalbank", category: "bank" },
      ],
      { limit: 6 },
    );
    expect(terms.slice(0, 4)).toEqual(["Click", "Payme", "Humo", "Uzcard"]);
    expect(terms.slice(4)).toEqual(["Hamkorbank", "Хамкор"]);
  });
});

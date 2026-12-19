import { describe, expect, it } from "vitest";
import {
  asksForSensitiveData,
  missingForSubstantive,
  replyVerdict,
  validPromiseDate,
  type ReplyFeatures,
} from "./reply-check";

const none: ReplyFeatures = {
  onPoint: false,
  hasAction: false,
  hasDeadline: false,
  hasNextStep: false,
  asksForData: false,
  asksSensitiveData: false,
};

describe("replyVerdict", () => {
  it("substantive: on point and an action or a deadline", () => {
    expect(replyVerdict({ ...none, onPoint: true, hasAction: true })).toBe("substantive");
    expect(replyVerdict({ ...none, onPoint: true, hasDeadline: true })).toBe("substantive");
    expect(replyVerdict({ ...none, onPoint: true, hasAction: true, asksForData: true })).toBe("substantive");
  });

  it("clarification: the company asks for data but promises nothing yet", () => {
    expect(replyVerdict({ ...none, asksForData: true })).toBe("clarification");
    expect(replyVerdict({ ...none, onPoint: true, asksForData: true, hasNextStep: true })).toBe("clarification");
  });

  it("formal: apologies and 'forwarded to the department'", () => {
    expect(replyVerdict(none)).toBe("formal");
    expect(replyVerdict({ ...none, onPoint: true })).toBe("formal");
    expect(replyVerdict({ ...none, hasAction: true, hasDeadline: true })).toBe("formal");
    expect(replyVerdict({ ...none, onPoint: true, hasNextStep: true })).toBe("formal");
  });

  it("data_request: просьба прислать паспорт или код — не «по делу» ни при каких признаках", () => {
    expect(replyVerdict({ ...none, asksSensitiveData: true })).toBe("data_request");
    expect(
      replyVerdict({ ...none, onPoint: true, hasAction: true, hasDeadline: true, asksSensitiveData: true }),
    ).toBe("data_request");
  });

  it("names what is missing for a substantive reply", () => {
    expect(missingForSubstantive(none)).toEqual(["onPoint", "actionOrDeadline"]);
    expect(missingForSubstantive({ ...none, onPoint: true, hasDeadline: true })).toEqual([]);
  });
});

describe("validPromiseDate", () => {
  const now = new Date("2026-12-19T09:00:00Z");
  it("keeps real dates from today to a year ahead", () => {
    expect(validPromiseDate("2026-12-19", now)).toBe("2026-12-19");
    expect(validPromiseDate("2026-12-24", now)).toBe("2026-12-24");
    expect(validPromiseDate("2027-12-19", now)).toBe("2027-12-19");
  });
  it("drops past, far-future and impossible dates", () => {
    expect(validPromiseDate("2026-12-18", now)).toBeNull();
    expect(validPromiseDate("2028-01-01", now)).toBeNull();
    expect(validPromiseDate("2027-02-30", now)).toBeNull();
    expect(validPromiseDate(null, now)).toBeNull();
  });
});

describe("asksForSensitiveData", () => {
  it("ловит просьбу прислать паспорт, карту или код в чат", () => {
    expect(asksForSensitiveData("Здравствуйте! Пришлите, пожалуйста, скан паспорта в личные сообщения.")).toBe(true);
    expect(asksForSensitiveData("Отправьте номер карты и код из SMS для проверки")).toBe(true);
    expect(asksForSensitiveData("Напишите нам CVV карты, чтобы мы проверили операцию")).toBe(true);
    expect(asksForSensitiveData("Iltimos, pasport nusxasini yuboring")).toBe(true);
  });

  it("не считает запросом ПДн безопасные уточнения", () => {
    expect(asksForSensitiveData("Укажите номер обращения и дату операции")).toBe(false);
    expect(asksForSensitiveData("Назовите последние 4 цифры карты для идентификации")).toBe(false);
    expect(asksForSensitiveData("Пришлите скриншот экрана приложения")).toBe(false);
    expect(asksForSensitiveData("Деньги вернули на карту в тот же день")).toBe(false);
  });

  it("предупреждение «не присылайте коды и пароли» — не запрос ПДн, а правильный ответ", () => {
    expect(
      asksForSensitiveData(
        "Проверим списание. Отправьте номер обращения в личные сообщения. Не отправляйте, пожалуйста, номера карт, пароли или SMS-коды.",
      ),
    ).toBe(false);
    expect(asksForSensitiveData("Никому не сообщайте код из SMS — сотрудники банка его не спрашивают.")).toBe(false);
    expect(asksForSensitiveData("Hech kimga SMS kodini aytmang.")).toBe(false);
    // Но если в одном ответе и предупреждение, и просьба — это всё равно запрос ПДн.
    expect(
      asksForSensitiveData("Никому не сообщайте пароли. Пришлите скан паспорта нам в личные сообщения."),
    ).toBe(true);
  });

  it("но паспорт и CVV остаются запросом ПДн даже рядом с «последние 4 цифры»", () => {
    expect(asksForSensitiveData("Назовите последние 4 цифры карты и пришлите паспорт")).toBe(true);
  });
});

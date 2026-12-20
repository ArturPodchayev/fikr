/**
 * Формат callback_data inline-кнопок (лимит Telegram — 64 байта).
 * Один модуль для построения и разбора — бот и уведомления с сайта
 * создают одинаковые кнопки.
 */

export type Callback =
  | { kind: "lang"; lang: "uz" | "ru" }
  | { kind: "publish" }
  | { kind: "changeCompany" }
  | { kind: "cancel" }
  | { kind: "pickCompany"; slug: string }
  // Банк-эмитент карты: «Humo — TBC».
  | { kind: "pickIssuer"; slug: string }
  | { kind: "resolve"; complaintId: string; resolved: boolean }
  | { kind: "rate"; complaintId: string; rating: number }
  | { kind: "appeal"; complaintId: string }
  | { kind: "appealLater"; complaintId: string }
  | { kind: "appealSent"; appealId: string }
  | { kind: "appealSchedule"; complaintId: string }
  | { kind: "appealScheduleNo"; complaintId: string }
  | { kind: "meToo"; incidentId: string }
  | { kind: "newComplaint" }
  | { kind: "retry" }
  | { kind: "changeTopic" }
  | { kind: "pickTopic"; slug: string }
  // Тема, выбранная до текста: подсказка «с чего начать» на первом экране.
  | { kind: "startTopic"; slug: string }
  | { kind: "editText" }
  | { kind: "transcriptOk" }
  | { kind: "otherCompany" }
  | { kind: "myComplaints" }
  | { kind: "resumeDraft" }
  | { kind: "restartDraft" }
  | { kind: "promise"; messageId: string; kept: boolean }
  | { kind: "staffSend"; draftId: string }
  | { kind: "staffEdit"; draftId: string }
  | { kind: "staffCancel"; draftId: string }
  // Кнопки уведомления о новом отзыве: ответить своим текстом или взять AI-черновик.
  | { kind: "staffReply"; complaintId: string }
  | { kind: "staffAiDraft"; complaintId: string }
  | { kind: "staffNotify"; on: boolean }
  // Галочка согласия с офертой на карточке первого отзыва.
  | { kind: "offerAccept" };

export function encodeCallback(cb: Callback): string {
  switch (cb.kind) {
    case "lang":
      return `lang:${cb.lang}`;
    case "publish":
      return "pub";
    case "changeCompany":
      return "chg";
    case "offerAccept":
      return "ofr";
    case "cancel":
      return "cnl";
    case "pickCompany":
      return `co:${cb.slug}`;
    case "pickIssuer":
      return `iss:${cb.slug}`;
    case "resolve":
      return `res:${cb.complaintId}:${cb.resolved ? "y" : "n"}`;
    case "rate":
      return `rate:${cb.complaintId}:${cb.rating}`;
    case "appeal":
      return `apl:${cb.complaintId}`;
    case "appealLater":
      return `apll:${cb.complaintId}`;
    case "appealSent":
      return `apls:${cb.appealId}`;
    case "appealSchedule":
      return `apsc:${cb.complaintId}`;
    case "appealScheduleNo":
      return `apsn:${cb.complaintId}`;
    case "meToo":
      return `me2:${cb.incidentId}`;
    case "newComplaint":
      return "new";
    case "retry":
      return "rty";
    case "changeTopic":
      return "tpc";
    case "pickTopic":
      return `tp:${cb.slug}`;
    case "startTopic":
      return `st:${cb.slug}`;
    case "editText":
      return "edt";
    case "transcriptOk":
      return "vok";
    case "otherCompany":
      return "coo";
    case "myComplaints":
      return "my";
    case "resumeDraft":
      return "rsm";
    case "restartDraft":
      return "rst";
    case "promise":
      return `pk:${cb.messageId}:${cb.kept ? "y" : "n"}`;
    case "staffSend":
      return `ss:${cb.draftId}`;
    case "staffEdit":
      return `se:${cb.draftId}`;
    case "staffCancel":
      return `sx:${cb.draftId}`;
    case "staffReply":
      return `sr:${cb.complaintId}`;
    case "staffAiDraft":
      return `sd:${cb.complaintId}`;
    case "staffNotify":
      return `sn:${cb.on ? "y" : "n"}`;
  }
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export function decodeCallback(data: string): Callback | null {
  const [head, a, b] = data.split(":");
  switch (head) {
    case "lang":
      return a === "uz" || a === "ru" ? { kind: "lang", lang: a } : null;
    case "pub":
      return { kind: "publish" };
    case "chg":
      return { kind: "changeCompany" };
    case "ofr":
      return { kind: "offerAccept" };
    case "cnl":
      return { kind: "cancel" };
    case "new":
      return { kind: "newComplaint" };
    case "rty":
      return { kind: "retry" };
    case "tpc":
      return { kind: "changeTopic" };
    case "tp":
      return a && /^[a-z0-9_-]{1,50}$/.test(a) ? { kind: "pickTopic", slug: a } : null;
    case "st":
      return a && /^[a-z0-9_-]{1,50}$/.test(a) ? { kind: "startTopic", slug: a } : null;
    case "edt":
      return { kind: "editText" };
    case "vok":
      return { kind: "transcriptOk" };
    case "coo":
      return { kind: "otherCompany" };
    case "my":
      return { kind: "myComplaints" };
    case "rsm":
      return { kind: "resumeDraft" };
    case "rst":
      return { kind: "restartDraft" };
    case "co":
      return a && /^[a-z0-9-]{1,50}$/.test(a) ? { kind: "pickCompany", slug: a } : null;
    case "iss":
      return a && /^[a-z0-9-]{1,50}$/.test(a) ? { kind: "pickIssuer", slug: a } : null;
    case "res":
      return a && UUID.test(a) && (b === "y" || b === "n")
        ? { kind: "resolve", complaintId: a, resolved: b === "y" }
        : null;
    case "rate": {
      const rating = Number(b);
      return a && UUID.test(a) && Number.isInteger(rating) && rating >= 1 && rating <= 5
        ? { kind: "rate", complaintId: a, rating }
        : null;
    }
    case "apl":
      return a && UUID.test(a) ? { kind: "appeal", complaintId: a } : null;
    case "apll":
      return a && UUID.test(a) ? { kind: "appealLater", complaintId: a } : null;
    case "apls":
      return a && UUID.test(a) ? { kind: "appealSent", appealId: a } : null;
    case "apsc":
      return a && UUID.test(a) ? { kind: "appealSchedule", complaintId: a } : null;
    case "apsn":
      return a && UUID.test(a) ? { kind: "appealScheduleNo", complaintId: a } : null;
    case "me2":
      return a && UUID.test(a) ? { kind: "meToo", incidentId: a } : null;
    case "ss":
      return a && UUID.test(a) ? { kind: "staffSend", draftId: a } : null;
    case "se":
      return a && UUID.test(a) ? { kind: "staffEdit", draftId: a } : null;
    case "sx":
      return a && UUID.test(a) ? { kind: "staffCancel", draftId: a } : null;
    case "sr":
      return a && UUID.test(a) ? { kind: "staffReply", complaintId: a } : null;
    case "sd":
      return a && UUID.test(a) ? { kind: "staffAiDraft", complaintId: a } : null;
    case "sn":
      return a === "y" || a === "n" ? { kind: "staffNotify", on: a === "y" } : null;
    case "pk":
      return a && UUID.test(a) && (b === "y" || b === "n")
        ? { kind: "promise", messageId: a, kept: b === "y" }
        : null;
    default:
      return null;
  }
}

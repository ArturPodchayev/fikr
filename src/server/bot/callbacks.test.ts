import { describe, expect, it } from "vitest";
import { decodeCallback, encodeCallback, type Callback } from "./callbacks";

const id = "3f2b8c1e-9a4d-4e6f-8b1a-2c3d4e5f6a7b";

describe("callbacks", () => {
  const cases: Callback[] = [
    { kind: "lang", lang: "ru" },
    { kind: "publish" },
    { kind: "changeCompany" },
    { kind: "cancel" },
    { kind: "newComplaint" },
    { kind: "retry" },
    { kind: "changeTopic" },
    { kind: "pickTopic", slug: "card_blocked" },
    { kind: "editText" },
    { kind: "otherCompany" },
    { kind: "myComplaints" },
    { kind: "resumeDraft" },
    { kind: "restartDraft" },
    { kind: "pickCompany", slug: "tbc-bank" },
    { kind: "resolve", complaintId: id, resolved: true },
    { kind: "resolve", complaintId: id, resolved: false },
    { kind: "rate", complaintId: id, rating: 5 },
    { kind: "appeal", complaintId: id },
    { kind: "appealLater", complaintId: id },
    { kind: "appealSent", appealId: id },
    { kind: "appealSchedule", complaintId: id },
    { kind: "appealScheduleNo", complaintId: id },
    { kind: "meToo", incidentId: id },
    { kind: "promise", messageId: id, kept: true },
    { kind: "promise", messageId: id, kept: false },
    { kind: "staffSend", draftId: id },
    { kind: "staffEdit", draftId: id },
    { kind: "staffCancel", draftId: id },
    { kind: "staffReply", complaintId: id },
    { kind: "staffAiDraft", complaintId: id },
    { kind: "staffNotify", on: true },
    { kind: "staffNotify", on: false },
  ];

  it.each(cases)("round-trips %o within 64 bytes", (cb) => {
    const data = encodeCallback(cb);
    expect(Buffer.byteLength(data)).toBeLessThanOrEqual(64);
    expect(decodeCallback(data)).toEqual(cb);
  });

  it("rejects forged or malformed data", () => {
    expect(decodeCallback("rate:" + id + ":9")).toBeNull();
    expect(decodeCallback("res:not-a-uuid:y")).toBeNull();
    expect(decodeCallback("co:DROP TABLE")).toBeNull();
    expect(decodeCallback("tp:a b")).toBeNull();
    expect(decodeCallback("unknown")).toBeNull();
  });
});

describe("startTopic", () => {
  it("round-trips the topic chosen before the text", () => {
    const data = encodeCallback({ kind: "startTopic", slug: "card_blocked" });
    expect(data.length).toBeLessThanOrEqual(64);
    expect(decodeCallback(data)).toEqual({ kind: "startTopic", slug: "card_blocked" });
  });

  it("rejects a junk slug", () => {
    expect(decodeCallback("st:../etc")).toBeNull();
    expect(decodeCallback("st:")).toBeNull();
  });
});

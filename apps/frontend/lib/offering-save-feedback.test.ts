import { describe, expect, test } from "bun:test";
import { QueryClient } from "@tanstack/react-query";
import type { OfferingView } from "@dse-pms/shared-types";
import { offeringSaveFeedbackKey, recordConfirmedOfferingSave, type OfferingSaveFeedback } from "./offering-save-feedback";
import { protectedQueryKey } from "./query-client";

const listKey = (userId: string) => protectedQueryKey({ userId }, "offerings", "list");
const fixture = (id: string, status: OfferingView["status"]): OfferingView =>
  ({ id, sectionCode: "M2", status, course: { code: "TSA301" } }) as OfferingView;

describe("confirmed offering save feedback", () => {
  test("immediately reconciles only the saved row in the authenticated warm list", async () => {
    const client = new QueryClient();
    try {
      const before = fixture("m2", "Planned");
      const sibling = fixture("m1", "Planned");
      const saved = fixture("m2", "Active");
      client.setQueryData(listKey("admin"), [sibling, before]);
      client.setQueryData(listKey("other-user"), [before]);
      await recordConfirmedOfferingSave(client, "admin", saved, "activated");
      expect(client.getQueryData<OfferingView[]>(listKey("admin"))).toEqual([sibling, saved]);
      expect(client.getQueryState(listKey("admin"))?.isInvalidated).toBe(true);
      expect(client.getQueryData<OfferingView[]>(listKey("other-user"))).toEqual([before]);
      expect(client.getQueryData<OfferingSaveFeedback>(offeringSaveFeedbackKey("admin"))).toEqual({
        message: "TSA301 · M2: activated successfully.",
      });
      expect(client.getQueryData<OfferingSaveFeedback>(offeringSaveFeedbackKey("other-user"))).toBeUndefined();
    } finally {
      client.clear();
    }
  });

  test("binding reports Planned and does not manufacture an incomplete list", async () => {
    const client = new QueryClient();
    try {
      await recordConfirmedOfferingSave(client, "admin", fixture("m2", "Planned"), "bound");
      expect(client.getQueryData<OfferingView[]>(listKey("admin"))).toBeUndefined();
      expect(client.getQueryData<OfferingSaveFeedback>(offeringSaveFeedbackKey("admin"))).toEqual({
        message: "TSA301 · M2: binding saved successfully. The offering remains Planned.",
      });
    } finally {
      client.clear();
    }
  });
});

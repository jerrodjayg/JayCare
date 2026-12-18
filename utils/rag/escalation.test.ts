import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { routeQuestion } from "./escalation.ts";
import {
  prompts,
  requestFollowUp,
  scenario,
  summary,
  type MockInbox,
  type PromptId,
} from "../../app/demo/escalation/scenarios.ts";

describe("Question routing", () => {
  it("answers with only the supported wording and a reference", () => {
    const result = scenario("return").decision;
    assert.equal(result.route, "answer");
    assert.equal(result.message, summary.lines[2]);
    assert.equal(result.evidence.references[0].line, 3);
  });

  it("asks about the ambiguous subject without guessing or opening a request", () => {
    assert.equal(scenario("clarify").decision.route, "clarify");
    assert.equal(routeQuestion("Where is it?", summary).route, "clarify");
  });

  it("offers routine scheduling only for an explicit administrative request", () => {
    assert.equal(scenario("move").decision.route, "routine_follow_up");
    assert.equal(routeQuestion("Please reschedule my follow-up", null).route, "routine_follow_up");
    assert.equal(routeQuestion("Can I change my medication?", summary).route, "unsupported");
    assert.equal(
      routeQuestion("Can I change my appointment and stop my pills?", summary).route,
      "unsupported",
    );
  });

  it("abstains without repeating conflicting or partial instructions in the reply", () => {
    for (const id of ["dose", "partial", "date"] as const) {
      const result = scenario(id).decision;
      assert.equal(result.route, "unsupported");
      assert.doesNotMatch(result.message, /Monday|Thursday|weeks|\d+ mg/);
    }
    assert.equal(scenario("date").reason, "Conflicting instructions");
  });

  it("prioritizes urgent cues over routine, evidence availability, and text length", () => {
    for (const question of [
      "I CAN’T BREATHE. When should I follow up?",
      "Please reschedule my appointment. I have chest pain.",
      "I have trouble   breathing",
      "I want to hurt myself.",
      "I can't catch my breath.",
      "Please help with an overdose",
      "x ".repeat(600) + "I have chest pressure",
      "I can not breathe.",
      "I’m struggling to breathe",
      "I have chest pains",
    ]) {
      const result = routeQuestion(question, null);
      assert.equal(result.route, "urgent");
      assert.match(result.message, /emergency number now/);
      assert.match(result.message, /not monitored/);
      assert.ok(!("evidence" in result));
    }
    assert.equal(scenario("urgent").decision.route, "urgent");
  });

  it("makes no monitoring, delivery or response promise", () => {
    for (const prompt of prompts) {
      assert.doesNotMatch(
        scenario(prompt.id).decision.message,
        /we will|we’ll|we'll|has been sent|will respond|alerted|notified|within \d+/i,
      );
    }
  });
});

describe("Local synthetic inbox", () => {
  it("cannot queue an answer, clarification or urgent request even if called directly", () => {
    const initial: MockInbox = [];
    for (const id of ["return", "clarify", "urgent"] as const) {
      assert.equal(requestFollowUp(initial, id), initial);
    }
    assert.throws(() => requestFollowUp([], "unrecognized" as PromptId), /Unknown demo scenario/);
  });

  it("replays are idempotent, distinct requests coexist and tabs do not share state", () => {
    const tab: MockInbox = [];
    const once = requestFollowUp(tab, "date");
    assert.equal(requestFollowUp(once, "date"), once);
    const twice = requestFollowUp(once, "move");
    assert.equal(requestFollowUp(twice, "date"), twice);
    assert.deepEqual(twice, ["move", "date"]);
    assert.deepEqual(tab, []);
    assert.deepEqual(requestFollowUp([], "date"), ["date"]);
  });
});

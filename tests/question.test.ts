import { expect, test } from "bun:test";
import { findQuestion } from "../src/server/question.ts";

test("finds a question in the last paragraph", () => {
  expect(findQuestion("All done.\n\nShould I use Postgres or SQLite?")).toBe(
    "Should I use Postgres or SQLite?",
  );
  expect(findQuestion("Which one?\n\n")).toBe("Which one?");
});

test("finds a question that is followed by an explanation", () => {
  expect(findQuestion("Ready. Postgres or SQLite? Postgres suits shared use.")).toBe(
    "Postgres or SQLite?",
  );
});

test("ignores a question in an earlier paragraph", () => {
  expect(findQuestion("Why did it fail? A typo.\n\nFixed now.")).toBeNull();
});

test("ignores question marks in links and code", () => {
  expect(findQuestion("See https://example.com/?a=1")).toBeNull();
  expect(findQuestion("I ran `ls ?.txt` for you.")).toBeNull();
  expect(findQuestion("Done:\n```\nready?\n```")).toBeNull();
});

test("removes Markdown marks from the question", () => {
  expect(findQuestion("**Which do you want: `A`, B, or C?** I prefer A.")).toBe(
    "Which do you want: A, B, or C?",
  );
});

test("returns null for an empty message", () => {
  expect(findQuestion("")).toBeNull();
});

// Returns the last question in the final paragraph of a message, or null when there is none.
export function findQuestion(message: string): string | null {
  const paragraphs = message
    .replace(/```[\s\S]*?(```|$)/g, "")
    .replace(/https?:\/\/\S+/g, "")
    .replace(/`([^`\n]*)`/g, (_, code: string) => code.replaceAll("?", ""))
    .split(/\n\s*\n/)
    .map((paragraph) => paragraph.replace(/[*_#>]+/g, "").trim())
    .filter((paragraph) => paragraph !== "");
  const sentences = paragraphs.at(-1)?.match(/[^.!?\n]+(?:[.!](?=\S)[^.!?\n]*)*[.!?]*/g) ?? [];
  const question = sentences.map((sentence) => sentence.trim()).findLast((s) => s.endsWith("?"));
  return question ?? null;
}

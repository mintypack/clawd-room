import type { Session } from "../shared/types.ts";
import { byId, make } from "./dom.ts";
import { elapsedText } from "./forecast.ts";
import { makeItems } from "./overlay.ts";
import { boardOf, bubbleOf } from "./words.ts";

function section(title: string, ...content: (Node | string)[]): HTMLElement {
  return make("section", "", make("h3", "", title), ...content);
}

// Fills the panel with everything known about one session, or hides it.
export function updateDetail(session: Session | null, now: number): void {
  const panel = byId("detail");
  panel.hidden = session === null;
  if (!session) return;
  const parts: HTMLElement[] = [
    make("h2", "pixel", session.name),
    make("p", "", bubbleOf(session)),
    make("p", "folder", session.folder),
  ];
  if (session.lastMessage !== "") {
    parts.push(section("Last message", make("p", "message", session.lastMessage)));
  }
  if (session.tasks.length > 0) {
    const { items } = boardOf(session, session.tasks.length);
    parts.push(section("Tasks", make("ul", "items", ...makeItems(items))));
  }
  if (session.actions.length > 0) {
    const actions = session.actions.map((action) =>
      make("li", "", make("span", "", action.text), make("time", "", elapsedText(action.at, now))),
    );
    parts.push(section("Recent actions", make("ul", "actions", ...actions)));
  }
  if (session.contextPercent !== null) {
    parts.push(section("Context", make("p", "", `${Math.round(session.contextPercent)}% used`)));
  }
  byId("detail-body").replaceChildren(...parts);
}

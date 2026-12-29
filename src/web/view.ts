import type { RoomState, Session } from "../shared/types.ts";
import { hasFreeFloor, layout, type Screen, type Spot } from "./layout.ts";
import { type Mood, moodOf } from "./mood.ts";
import { assignSeats } from "./seats.ts";
import { chooseBoard } from "./words.ts";

export interface Desk {
  session: Session;
  spot: Spot;
  mood: Mood;
}

// Everything one frame of the page needs to know.
export interface View {
  screen: Screen;
  desks: Desk[];
  sofaCount: number;
  floorFree: boolean;
  board: Session | null;
  state: RoomState;
  now: number;
  isConnected: boolean;
  isDimmed: boolean;
}

export function makeView(
  state: RoomState,
  previousDesks: string[],
  tapped: string | null,
  screen: Screen,
  now: number,
  isConnected: boolean,
): View {
  const seats = assignSeats(previousDesks, state.sessions, now);
  const seated = seats.desks.flatMap((id) => state.sessions.find((s) => s.id === id) ?? []);
  const spots = layout(seated.length, screen);
  const floorFree = hasFreeFloor(seated.length, screen);
  const desks = seated.flatMap((session, index) => {
    const spot = spots[index];
    return spot ? [{ session, spot, mood: moodOf(session, floorFree, now) }] : [];
  });
  return {
    screen,
    desks,
    sofaCount: seats.sofa.length,
    floorFree,
    board: chooseBoard(seated, tapped),
    state,
    now,
    isConnected,
    isDimmed: desks.length === 0 || !isConnected,
  };
}

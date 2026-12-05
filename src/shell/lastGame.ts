import { GAME_CHOICES, type GameChoice } from "../platformer/rules";

const KEY = "scribblecade.lastGame";

/** The game named `name`, if it is one the editor still offers. */
export function gameNamed(name: string | null | undefined): GameChoice | undefined {
  return GAME_CHOICES.find((game) => game.name === name);
}

/** The game the kid last picked on this device, for a new level to start with. */
export function lastGame(): GameChoice | undefined {
  try {
    return gameNamed(localStorage.getItem(KEY));
  } catch {
    // Storage can be blocked; then every new photo starts on Jump.
    return undefined;
  }
}

/** Remembers `game` as the one the kid picked. */
export function rememberGame(game: GameChoice): void {
  try {
    localStorage.setItem(KEY, game.name);
  } catch {
    // Storage can be blocked or full; the game just is not remembered.
  }
}

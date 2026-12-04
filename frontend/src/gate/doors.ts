import { LEXICON, type ThemeId as DoorId } from "../themes/lexicon";
import { THEME_IDS } from "../themes/ThemeContext";

export type { DoorId };

/** The three doors, left to right as in the prototypes. A door is a theme id. */
export const DOORS: readonly DoorId[] = THEME_IDS;

export const doorName = (door: DoorId): string => LEXICON[door].themeName;

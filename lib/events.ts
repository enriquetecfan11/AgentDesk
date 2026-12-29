/**
 * Small cross-component signals used by the application shell.
 *
 * The top navigation needs to open the command palette, which lives in
 * the layout. Rather than lift state into a context provider for two buttons,
 * they dispatch a window event.
 */

export const COMMAND_PALETTE_EVENT = 'agentdesk:command-palette';
export const CAPTURE_EVENT = 'agentdesk:capture';
export const NEW_NOTE_EVENT = 'agentdesk:new-note';

function dispatch(name: string) {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new Event(name));
}

/** Opens the palette in command mode. */
export function openCommandPalette() {
  dispatch(COMMAND_PALETTE_EVENT);
}

/** Opens quick capture (same as pressing `c`). */
export function openCapture() {
  dispatch(CAPTURE_EVENT);
}

/** Asks the notes screen, when it is the one showing, for a blank note. */
export function requestNewNote() {
  dispatch(NEW_NOTE_EVENT);
}

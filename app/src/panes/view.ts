// What a pane gives back. Only panes on screen hear anything, and none of them draws unless one of these is called.
export interface View {
  /** The list, the picks or the collection changed. */
  fresh?(): void
  /** A different song. */
  track?(): void
  /** Twice a second while playing. */
  tick?(): void
  /** Someone gave a song stars or a heart. */
  marks?(): void
  /** More is known about how some songs sound. */
  learned?(): void
  /** The pane changed size. */
  size?(): void
  /** The Theater's about to cover it. */
  rest?(): void
  /** The colors changed. Only panes with drawings need this. */
  skin?(): void
}

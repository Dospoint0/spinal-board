/**
 * animation-audition.js: play one animation on loop in the configurer preview for a moment,
 * then return the preview to what it was playing (B-084, hover in an action step's picker).
 *
 * INDEX
 *   createAnimationAudition   bind to the preview scene and the active Spine session
 *     play                    audition a name; null ends the audition
 *     current                 the auditioned name or null (inspect)
 *
 * NOTES
 *   An audition is a looping one-step action through the runtime's `playSpineAction`, so the
 *   runtime restores the prior track (and its time) on `stopSpineAction`, and the selected
 *   animation and the part filters never change. Like a stage click it replaces a running
 *   looping Play, and does nothing while a finite Play runs.
 */

/**
 * In:   { scene (isolated preview SceneController), sprite() -> the active Spine preview sprite or null }.
 * Out:  { play(name|null), current() }.
 * Why:  previewing a step's animation must not touch the selected animation or the draft.
 */
export function createAnimationAudition({ scene, sprite }) {
  let auditioned = null;

  /** In: animation name, or null to end the audition. Out: none.
   *  Why: hovering entries auditions each in turn; a new audition replaces the previous one,
   *    and the runtime restores the original track when it is stopped. */
  function play(name) {
    const target = sprite();
    if (!name) {
      if (auditioned && target) scene.stopSpineAction(target.id);
      auditioned = null;
      return;
    }
    if (!target) return;
    const run = { name };
    auditioned = run;
    const step = { animation: { name, repeat: 1, speed: 1 }, voice: null, bubble: null, parts: null };
    scene.playSpineAction(target.id, { loop: true, steps: [step], endIdle: null }).then(() => {
      // Settles only when replaced or stopped; if no newer audition took over, none is left.
      if (auditioned === run) auditioned = null;
    });
  }

  return { play, current: () => auditioned?.name ?? null };
}

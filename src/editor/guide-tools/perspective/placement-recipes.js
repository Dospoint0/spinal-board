/**
 * placement-recipes.js: the on-screen steps for marking each kind of guide
 * (user-facing text). Each step is one click; the click order is the slot
 * order of guideElementsFromPoints (src/guides/guide-elements.js).
 */

export const RECIPES = {
  "side-left": {
    title: "Left side lines",
    steps: [
      "LEFT side, bottom line: click a point where the boundary meets the ground (e.g. the foot of the wall or the curb), near you.",
      "LEFT side, bottom line: click a second point farther along the same edge.",
      "LEFT side, top line: click a point on the same boundary at the guide height (6 ft unless you change it) above the ground.",
      "LEFT side, top line: click a second point at that height, farther along.",
    ],
  },
  "side-right": {
    title: "Right side lines",
    steps: [
      "RIGHT side, bottom line: click a point where the boundary meets the ground (e.g. the foot of the wall or the curb), near you.",
      "RIGHT side, bottom line: click a second point farther along the same edge.",
      "RIGHT side, top line: click a point on the same boundary at the guide height (6 ft unless you change it) above the ground.",
      "RIGHT side, top line: click a second point at that height, farther along.",
    ],
  },
  post: {
    title: "Height post",
    steps: [
      "Height post: click where something of known height touches the ground (default 6 ft).",
      "Height post: click its top, straight above.",
    ],
  },
  "two-posts": {
    title: "Two 6 ft posts",
    steps: [
      "Post 1 (e.g. left side): click the ground point.",
      "Post 1: click the point 6 ft straight above it.",
      "Post 2 (e.g. right side, nearer or farther away): click the ground point.",
      "Post 2: click the point 6 ft straight above it.",
    ],
  },
  rect: {
    title: "Ground rectangle",
    steps: [
      "Ground rectangle (e.g. a pool or a rug): click corner 1 on the ground.",
      "Click corner 2 (along one side — this side is the width).",
      "Click corner 3 (going around the shape).",
      "Click corner 4.",
    ],
  },
};

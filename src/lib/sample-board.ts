import type { Board } from "./whiteboard";

/** A sample board for the landing page hero and tests. */
export const PYTHAGORAS_BOARD: Board = {
  title: "Pythagoras' theorem",
  steps: [
    {
      caption: "A right-angled triangle. The right angle is at C.",
      elements: [
        { type: "path", points: [[200, 480], [560, 480], [200, 210]], smooth: false, closed: true, color: "white" },
        { type: "rect", x: 200, y: 450, width: 30, height: 30, color: "white" },
        { type: "point", x: 200, y: 480, label: "C", color: "white" },
        { type: "point", x: 560, y: 480, label: "B", color: "white" },
        { type: "point", x: 200, y: 210, label: "A", color: "white" },
      ],
    },
    {
      caption: "The two shorter sides are a and b. The longest side, opposite the right angle, is the hypotenuse c.",
      elements: [
        { type: "text", x: 370, y: 530, text: "a = 4", size: 30, color: "blue" },
        { type: "text", x: 110, y: 350, text: "b = 3", size: 30, color: "blue" },
        { type: "text", x: 400, y: 320, text: "c = ?", size: 30, color: "yellow" },
      ],
    },
    {
      caption: "The theorem: the square on the hypotenuse equals the sum of the squares on the other two sides.",
      elements: [{ type: "math", x: 640, y: 200, latex: "a^2 + b^2 = c^2", size: 38, color: "yellow" }],
    },
    {
      caption: "Put in the numbers and take the square root.",
      elements: [
        { type: "math", x: 640, y: 290, latex: "4^2 + 3^2 = 16 + 9 = 25", size: 28, color: "white" },
        { type: "math", x: 640, y: 370, latex: "c = \\sqrt{25} = 5", size: 34, color: "pink" },
      ],
    },
  ],
};

/**
 * Builds the prompt users paste into an AI (Claude, ChatGPT…) to generate a
 * mascot "pack": PNG frames + tickbit.json in a zip that TickBit imports.
 * Keep the spec here in sync with `importPack.ts`.
 */

export interface PackAnimationSpec {
  id: string;
  frames: number;
  frameMs: number;
  loop: boolean;
  direction: string;
}

/** The animations TickBit expects, with sensible frame counts and timings. */
export const PACK_ANIMATIONS: PackAnimationSpec[] = [
  { id: "idle", frames: 4, frameMs: 450, loop: true, direction: "calm breathing: tiny 1px up/down bob; blink (eyes closed) on the last frame" },
  { id: "happy", frames: 4, frameMs: 160, loop: true, direction: "big smile, closed happy eyes (^ ^), blush, small hop of 1-2px, a sparkle near the head" },
  { id: "excited", frames: 6, frameMs: 110, loop: false, direction: "sparkly wide eyes, open mouth, two quick jumps (2-3px), stars/sparkles popping around" },
  { id: "thinking", frames: 4, frameMs: 420, loop: true, direction: "eyes looking up and to the side, flat mouth, thought dots appearing one by one near the head" },
  { id: "confused", frames: 4, frameMs: 340, loop: true, direction: "one eye bigger than the other, squiggly mouth, a '?' above the head, slight head tilt (1px left/right), small sweat drop" },
  { id: "sleepy", frames: 4, frameMs: 600, loop: true, direction: "eyes closed as lines, slow breathing (slightly squash/stretch), small 'z' letters floating up" },
  { id: "sad", frames: 4, frameMs: 420, loop: true, direction: "droopy eyes with sad eyebrows, frown, slumped 1px lower, a tear falling down over the frames" },
  { id: "encouraging", frames: 4, frameMs: 300, loop: true, direction: "friendly wink, warm smile, blush, a small heart pulsing near the head" },
  { id: "celebrating", frames: 6, frameMs: 130, loop: true, direction: "big open smile, jumping (up to 4px), colorful confetti falling across the frames" },
  { id: "reminding", frames: 4, frameMs: 260, loop: true, direction: "alert wide eyes, small 'o' mouth, a red '!' bouncing above the head" },
];

export interface PromptInput {
  name: string;
  description: string;
  size: number;
}

export function buildMascotPrompt({ name, description, size }: PromptInput): string {
  const safeName = name.trim() || "My Mascot";
  const folder = safeName.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "mascot";
  const totalFrames = PACK_ANIMATIONS.reduce((n, a) => n + a.frames, 0);
  const anims = PACK_ANIMATIONS.map(
    (a) => `- ${a.id}: ${a.frames} frames, ${a.frameMs} ms each, ${a.loop ? "loops" : "plays once"}. ${a.direction}.`,
  ).join("\n");
  const manifestAnims = PACK_ANIMATIONS.map((a) => `    "${a.id}": { "frameMs": ${a.frameMs}, "loop": ${a.loop} }`).join(",\n");

  return `You are a pixel artist and Python programmer. Create an animated pixel-art desktop mascot for my app "TickBit" and give me the result as ONE downloadable .zip file.

## The character
Name: ${safeName}
Description: ${description.trim() || "(invent a cute, original character that fits the name)"}

The character must be original (not a copy of an existing franchise character).

## How to make it
Use your code execution tool. Write Python with Pillow that draws every frame programmatically, pixel by pixel:
1. Define the character's base sprite as a ${size}x${size} grid in code (e.g. a list of strings where each character maps to a palette color), plus separate small grids for each face/expression and for effects (sparkles, "?", "!", "z", hearts, tears, confetti).
2. Compose each frame from the base + face + effect, moving parts by whole pixels for motion.
3. Save each frame as a PNG, zip the folder, and give me the zip as a downloadable file.
4. Before finishing, render a contact sheet (all frames, scaled up 8x with nearest-neighbor) and show it to me so I can check the character looks consistent and good. Fix anything that looks off.

If you cannot run code, reply with one complete Python script (Pillow only) that creates the zip when run.

## Strict pixel rules
- Every PNG is exactly ${size}x${size} pixels, RGBA.
- Fully transparent background (alpha 0). No background color, no ground shadow outside the character.
- Hard pixels only: no anti-aliasing, no gradients, no blur, no semi-transparent pixels (alpha is 0 or 255).
- At most 24 colors in total. Use a 1px dark outline around the character for readability on any wallpaper.
- The character is centered and fills about 70% of the canvas, leaving space above it for effects. Effects must stay fully inside the canvas.
- The SAME character, size, proportions and colors in every frame. Only the face, small 1-4px movements and effects change.
- Cute, readable at small size, with a clear silhouette and expressive eyes.

## Animations (${totalFrames} frames total)
${anims}

## Folder and file names (exact)
${folder}/
  tickbit.json
  idle/1.png, idle/2.png, idle/3.png, idle/4.png
  happy/1.png ... and so on for every animation above
Frame numbers start at 1 and play in numeric order. Use the animation names exactly as written above (lowercase).

## tickbit.json (exact structure, valid JSON)
{
  "format": "tickbit.pack",
  "version": 1,
  "name": "${safeName}",
  "description": "<one short sentence about the character>",
  "size": ${size},
  "animations": {
${manifestAnims}
  },
  "messages": {
    "click": ["<4 short things ${safeName} says when clicked, in its personality>"],
    "taskCompleted": ["<2 short celebration lines>"],
    "routineCompleted": ["<2 short celebration lines>"]
  }
}

Zip the whole "${folder}" folder into "${folder}.zip" and give me the download link.`;
}

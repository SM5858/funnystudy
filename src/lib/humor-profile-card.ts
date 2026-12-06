/**
 * Draws the humor profile as an image the participant can keep.
 *
 * The study needs participants, and the people most likely to recruit the next
 * one are the people who just finished. Until now finishing produced nothing
 * leaveable: a screen of numbers behind a sign-in, which is not something you
 * send to a friend. This renders the same saved snapshot as a portrait card,
 * so the end of the study is something a participant can hand to someone else.
 *
 * Everything is drawn on a canvas with the browser's own fonts, so there is no
 * new dependency, nothing is uploaded, and no server sees the card.
 */

export const CARD_WIDTH = 1080;
export const CARD_HEIGHT = 1350;

export type HumorProfileCardData = {
  name: string;
  summary: string;
  likedPercent: number;
  likedCount: number;
  viewedCount: number;
  medianLikeLabel: string;
  /** Where to find the study, so the card is useful to whoever sees it. */
  origin: string | null;
};

type TextMeasurer = (text: string) => number;

/**
 * Greedy wrap. Exported on its own because it is the only part of the drawing
 * with a decision in it, and a measuring function can be faked in a test
 * without a canvas.
 */
export function wrapCardText(measure: TextMeasurer, text: string, maxWidth: number) {
  const lines: string[] = [];
  let current = "";

  for (const word of text.split(/\s+/).filter(Boolean)) {
    const candidate = current ? `${current} ${word}` : word;
    if (current && measure(candidate) > maxWidth) {
      lines.push(current);
      current = word;
    } else {
      current = candidate;
    }
  }

  if (current) lines.push(current);
  return lines;
}

function roundedRect(
  context: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
  radius: number
) {
  const limit = Math.min(radius, width / 2, height / 2);
  context.beginPath();
  context.moveTo(x + limit, y);
  context.arcTo(x + width, y, x + width, y + height, limit);
  context.arcTo(x + width, y + height, x, y + height, limit);
  context.arcTo(x, y + height, x, y, limit);
  context.arcTo(x, y, x + width, y, limit);
  context.closePath();
}

const SANS = 'ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';

export function drawHumorProfileCard(
  canvas: HTMLCanvasElement,
  data: HumorProfileCardData
) {
  canvas.width = CARD_WIDTH;
  canvas.height = CARD_HEIGHT;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("This browser would not give us a canvas to draw the card on.");

  const margin = 72;
  const innerWidth = CARD_WIDTH - margin * 2;

  context.fillStyle = "#0b0a07";
  context.fillRect(0, 0, CARD_WIDTH, CARD_HEIGHT);

  // Two soft amber lights, the same warmth the app uses, so the card is
  // recognisably from the same product rather than a generic stat sheet.
  const topGlow = context.createRadialGradient(180, 120, 0, 180, 120, 820);
  topGlow.addColorStop(0, "rgba(251, 191, 36, 0.26)");
  topGlow.addColorStop(1, "rgba(251, 191, 36, 0)");
  context.fillStyle = topGlow;
  context.fillRect(0, 0, CARD_WIDTH, CARD_HEIGHT);

  const bottomGlow = context.createRadialGradient(
    CARD_WIDTH - 120,
    CARD_HEIGHT - 80,
    0,
    CARD_WIDTH - 120,
    CARD_HEIGHT - 80,
    720
  );
  bottomGlow.addColorStop(0, "rgba(253, 224, 71, 0.18)");
  bottomGlow.addColorStop(1, "rgba(253, 224, 71, 0)");
  context.fillStyle = bottomGlow;
  context.fillRect(0, 0, CARD_WIDTH, CARD_HEIGHT);

  roundedRect(context, margin / 2, margin / 2, CARD_WIDTH - margin, CARD_HEIGHT - margin, 56);
  context.strokeStyle = "rgba(253, 224, 71, 0.3)";
  context.lineWidth = 3;
  context.stroke();

  context.textBaseline = "alphabetic";
  context.textAlign = "left";

  // letterSpacing is ignored by browsers that do not support it, which costs
  // the card nothing but the tracking.
  context.letterSpacing = "6px";
  context.font = `700 30px ${SANS}`;
  context.fillStyle = "rgba(255, 245, 204, 0.72)";
  context.fillText("THE HUMOR STUDY", margin, 168);
  context.letterSpacing = "4px";
  context.font = `600 26px ${SANS}`;
  context.fillStyle = "rgba(255, 245, 204, 0.5)";
  context.fillText("YOUR HUMOR PROFILE", margin, 226);
  context.letterSpacing = "0px";

  // The lower half of the card is fixed: meter, tiles, footer. The headline
  // block is centred in what is left, so a one-line name with a short summary
  // does not leave a hole in the middle of the card and a three-line one still
  // fits above the meter.
  const meterY = 834;
  const headlineTop = 266;
  const headlineBottom = meterY - 62;

  context.font = `800 104px ${SANS}`;
  const nameLines = wrapCardText(
    (text) => context.measureText(text).width,
    data.name,
    innerWidth
  );
  context.font = `400 38px ${SANS}`;
  const summaryLines = wrapCardText(
    (text) => context.measureText(text).width,
    data.summary,
    innerWidth
  );

  const headlineHeight = nameLines.length * 112 + 16 + summaryLines.length * 54;
  let y =
    headlineTop +
    Math.max(0, (headlineBottom - headlineTop - headlineHeight) / 2) +
    84;

  context.font = `800 104px ${SANS}`;
  context.fillStyle = "#fbbf24";
  for (const line of nameLines) {
    context.fillText(line, margin, y);
    y += 112;
  }

  context.font = `400 38px ${SANS}`;
  context.fillStyle = "rgba(255, 248, 225, 0.88)";
  y += 16;
  for (const line of summaryLines) {
    context.fillText(line, margin, y);
    y += 54;
  }

  // The meter: the share of the set that landed, drawn rather than stated, so
  // the card reads at a glance from someone else's phone screen.
  context.font = `600 26px ${SANS}`;
  context.fillStyle = "rgba(255, 245, 204, 0.55)";
  context.fillText("LIKED NONE", margin, meterY - 22);
  context.textAlign = "right";
  context.fillText("LIKED EVERY ONE", CARD_WIDTH - margin, meterY - 22);
  context.textAlign = "left";

  roundedRect(context, margin, meterY, innerWidth, 26, 13);
  context.fillStyle = "rgba(255, 245, 204, 0.18)";
  context.fill();

  const filled = Math.max(0, Math.min(100, data.likedPercent)) / 100;
  if (filled > 0) {
    roundedRect(context, margin, meterY, Math.max(26, innerWidth * filled), 26, 13);
    context.fillStyle = "#fbbf24";
    context.fill();
  }

  const tiles: Array<[string, string]> = [
    ["SEEN", data.viewedCount.toLocaleString("en-US")],
    ["LIKED", data.likedCount.toLocaleString("en-US")],
    ["LIKED %", `${data.likedPercent}%`],
  ];
  const gap = 24;
  const tileWidth = (innerWidth - gap * (tiles.length - 1)) / tiles.length;
  const tileY = meterY + 92;

  tiles.forEach(([label, value], index) => {
    const x = margin + index * (tileWidth + gap);
    roundedRect(context, x, tileY, tileWidth, 164, 28);
    context.fillStyle = "rgba(255, 245, 204, 0.07)";
    context.fill();
    context.strokeStyle = "rgba(253, 224, 71, 0.22)";
    context.lineWidth = 2;
    context.stroke();

    context.textAlign = "center";
    context.font = `600 24px ${SANS}`;
    context.fillStyle = "rgba(255, 245, 204, 0.6)";
    context.fillText(label, x + tileWidth / 2, tileY + 56);
    context.font = `800 60px ${SANS}`;
    context.fillStyle = "#fff8e1";
    context.fillText(value, x + tileWidth / 2, tileY + 124);
    context.textAlign = "left";
  });

  context.font = `400 32px ${SANS}`;
  context.fillStyle = "rgba(255, 248, 225, 0.78)";
  context.fillText(`Typical time before a like: ${data.medianLikeLabel}`, margin, tileY + 234);

  if (data.origin) {
    context.font = `600 30px ${SANS}`;
    context.fillStyle = "rgba(251, 191, 36, 0.92)";
    context.fillText("Find your own profile at", margin, CARD_HEIGHT - 112);
    context.font = `400 28px ${SANS}`;
    context.fillStyle = "rgba(255, 248, 225, 0.72)";
    context.fillText(data.origin, margin, CARD_HEIGHT - 72);
  }

  return canvas;
}

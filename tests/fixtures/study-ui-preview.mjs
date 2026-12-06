// Static look-and-feel preview: real component markup + the project's real
// compiled Tailwind CSS, written to one HTML file. No network, no database.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import postcss from "postcss";
import tailwind from "@tailwindcss/postcss";
import ts from "typescript";

const require = (await import("node:module")).createRequire(import.meta.url);

function loadModule(path, imports = {}) {
  const { outputText } = ts.transpileModule(readFileSync(path, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
    fileName: path,
  });
  const mod = { exports: {} };
  new Function("require", "module", "exports", outputText)(
    (name) => (Object.hasOwn(imports, name) ? imports[name] : require(name)),
    mod, mod.exports
  );
  return mod.exports;
}

const captionOrder = loadModule("src/lib/study-caption-order.ts");
const { CaptionNavigator } = loadModule("src/components/CaptionNavigator.tsx", {
  "@/lib/study-caption-order": captionOrder,
});
const NullComponent = () => null;
const { CaptionVoteFlow } = loadModule("src/components/CaptionVoteFlow.tsx", {
  "@/app/study/actions": { startStudy: async () => {}, endStudy: async () => {} },
  "@/app/actions": {
    loadMoreCaptionVoteCaptions: async () => ({ success: true, captions: [] }),
    removeCaptionVote: async () => ({ success: true }),
    saveCaptionNavigationEvent: async () => ({ success: true }),
    saveCaptionVote: async () => ({ success: true }),
  },
  "@/lib/study-caption-order": captionOrder,
  "@/lib/caption-votes": loadModule("src/lib/caption-votes.ts"),
  "@/components/CompletedStudy": { CompletedStudy: NullComponent },
  "./CaptionNavigator": { CaptionNavigator },
  "./StudyEndPage": loadModule("src/components/StudyEndPage.tsx"),
  "./SwipeVoteCard": { SwipeVoteCard: NullComponent },
});

const { CompletedStudy } = loadModule("src/components/CompletedStudy.tsx", {
  "@/lib/study-stats": loadModule("src/lib/study-stats.ts"),
  "@/lib/humor-profile": loadModule("src/lib/humor-profile.ts"),
  "@/lib/humor-profile-card": loadModule("src/lib/humor-profile-card.ts"),
});

const startPage = renderToStaticMarkup(createElement(CaptionVoteFlow, {
  captionNumberOffset: 6,
  captionOrder: ["c7"],
  captions: [{ id: "c7", isLiked: false, isSaved: false, content: "Caption 7", imageSrc: null, studyCaptionMappingId: 7 }],
  initialNextOffset: null,
  initialTotalCaptionCount: 13,
  initialParticipation: { profile_id: "p", study_id: 1, started_at: "2026-11-01T12:00:00Z", ended_at: null, completion_stats: null },
  remainingCaptionCount: 7,
  studyId: 1,
}));

const endPage = renderToStaticMarkup(createElement(CaptionVoteFlow, {
  captionNumberOffset: 13,
  captionOrder: [],
  captions: [],
  initialNextOffset: null,
  initialTotalCaptionCount: 13,
  initialParticipation: { profile_id: "p", study_id: 1, started_at: "2026-11-01T12:00:00Z", ended_at: null, completion_stats: null },
  remainingCaptionCount: 0,
  studyId: 1,
}));

const statsPage = renderToStaticMarkup(createElement(CompletedStudy, {
  participation: {
    completion_stats: {
      likedCount: 11, viewedCount: 22, medianVoteTimeMs: 1344,
      medianNavigationTimeMs: 2040, sessionCount: 3,
    },
  },
}));

const position = { position: 7, total: 13 };
const navigator = renderToStaticMarkup(createElement(CaptionNavigator, {
  label: captionOrder.formatCaptionProgressLabel(position),
  onNext: () => {}, onPrevious: () => {}, position,
}));

// The bottom bar on its own, at the size and spacing the study gives it.
// This checks the control itself -- wording, contrast, target size, both
// themes. Where it sits against a real caption image is a layout question the
// running app answers, not this file.
const captionScreen = `
<div class="flex h-full flex-col items-center justify-end gap-6 pb-6">
  <p class="w-full max-w-xl px-4 text-center text-xl font-semibold leading-tight text-[var(--foreground)]">A cartoon dog explains the tax code to a visibly relieved accountant.</p>
  <div class="w-full max-w-xl px-4"><div class="h-56 w-full rounded-2xl border border-[var(--card-border)] bg-[var(--card-surface)]"></div></div>
  <div class="flex justify-center">${navigator}</div>
</div>`;

const css = (await postcss([tailwind()]).process(readFileSync("src/app/globals.css", "utf8"), { from: "src/app/globals.css" })).css;

// Each theme gets its own document, because the theme tokens live on :root.
const frame = (theme, body) => `<!doctype html><html data-theme="${theme}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>${css}
  html,body{height:100%}</style></head><body style="margin:0;background:var(--background);color:var(--foreground)">
  <div style="display:flex;flex-direction:column;height:100%;padding:16px 16px 0;box-sizing:border-box">${body}</div></body></html>`;

const startFrame = (theme) => frame(theme, `<div style="display:flex;flex:1;min-height:0;justify-content:center">${startPage}</div>`);
const captionFrame = (theme) => frame(theme, captionScreen);

// One file per screen and theme, so each can be opened at phone size.
const outDir = process.argv[2] ?? ".study-ui-preview";
mkdirSync(outDir, { recursive: true });
const fill = (html) => `<div style="display:flex;flex:1;min-height:0;justify-content:center">${html}</div>`;
for (const theme of ["dark", "light"]) {
  writeFileSync(`${outDir}/start-${theme}.html`, startFrame(theme));
  writeFileSync(`${outDir}/caption-${theme}.html`, captionFrame(theme));
  writeFileSync(`${outDir}/end-${theme}.html`, frame(theme, fill(endPage)));
  writeFileSync(`${outDir}/stats-${theme}.html`, frame(theme, fill(statsPage)));
}
// The shareable card is drawn on a canvas, so it cannot be checked by reading
// markup. This renders it with the real drawing code and the browser's own
// fonts, which is the only way to see whether it is something a participant
// would actually send to anyone.
const cardSource = ts.transpileModule(readFileSync("src/lib/humor-profile-card.ts", "utf8"), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  fileName: "src/lib/humor-profile-card.ts",
}).outputText;

// Two cards: the usual case, and the longest copy the profile can produce, so
// a three-line summary is seen not to run into the meter.
const cardSamples = [
  {
    name: "Balanced Judge",
    summary: "You liked 11 of 22 captions — about 50% of the set, close to an even split.",
    likedPercent: 50, likedCount: 11, viewedCount: 22,
    medianLikeLabel: "1.3 seconds",
    origin: "https://funnystudy-beta.vercel.app",
  },
  {
    name: "Quiet Audience",
    summary: "You went through 220 captions without liking one. Nothing in this set was for you, and that is an answer too.",
    likedPercent: 0, likedCount: 0, viewedCount: 220,
    medianLikeLabel: "Not recorded",
    origin: "https://funnystudy-beta.vercel.app",
  },
];

writeFileSync(
  `${outDir}/card.html`,
  `<!doctype html><html><head><meta charset="utf-8"></head>
<body style="margin:0;background:#15130d;display:flex;gap:24px;justify-content:center;padding:24px">
${cardSamples.map((_, index) => `<canvas id="card-${index}" style="width:340px;height:425px;border-radius:18px"></canvas>`).join("")}
<script>
const module = { exports: {} }; const exports = module.exports;
${cardSource}
${cardSamples
  .map((sample, index) => `module.exports.drawHumorProfileCard(document.getElementById("card-${index}"), ${JSON.stringify(sample)});`)
  .join("\n")}
<\/script></body></html>`
);

console.log(`wrote 9 files to ${outDir}: start/caption/end/stats x dark/light, plus the shareable card`);

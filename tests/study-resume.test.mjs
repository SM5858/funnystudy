import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import test from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import ts from "typescript";

const require = createRequire(import.meta.url);

// Regression cover for resuming a study: the real libraries, server pages and
// server actions run against controlled auth and data, so none of this needs a
// live database.
function loadModule(path, imports = {}) {
  const { outputText } = ts.transpileModule(readFileSync(path, "utf8"), {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      jsx: ts.JsxEmit.ReactJSX,
    },
    fileName: path,
  });
  const loadedModule = { exports: {} };
  new Function("require", "module", "exports", outputText)(
    (name) => (Object.hasOwn(imports, name) ? imports[name] : require(name)),
    loadedModule,
    loadedModule.exports
  );
  return loadedModule.exports;
}

const captionOrderModule = loadModule("src/lib/study-caption-order.ts");
const statsModule = loadModule("src/lib/study-stats.ts");
const participationModule = loadModule("src/lib/study-participation.ts");
const humorProfileModule = loadModule("src/lib/humor-profile.ts");
const humorProfileCardModule = loadModule("src/lib/humor-profile-card.ts");
// The stats screen now reads a humor profile out of the saved snapshot and can
// draw it as a card, so every place that renders it needs both libraries.
const completedStudyImports = {
  "@/lib/study-stats": statsModule,
  "@/lib/humor-profile": humorProfileModule,
  "@/lib/humor-profile-card": humorProfileCardModule,
};
const studiesModule = loadModule("src/lib/studies.ts", {
  "@/lib/study-caption-order": captionOrderModule,
});
const progressModule = loadModule("src/lib/study-progress.ts", {
  "@/lib/studies": studiesModule,
});

const studyEndPageModule = loadModule("src/components/StudyEndPage.tsx");

const profileId = "participant-a";
const otherProfileId = "participant-b";
const STUDY_ID = 1;
const OTHER_STUDY_ID = 2;
const NullComponent = () => null;

function captionId(index) {
  return `00000000-0000-4000-8000-${String(index).padStart(12, "0")}`;
}

class Redirect extends Error {
  constructor(path) {
    super(path);
    this.path = path;
  }
}

/**
 * One study of `captionCount` captions, plus whatever this participant has
 * already recorded against it. `navigated` and `liked` are 1-based caption
 * numbers; `navigated` stands for captions the participant advanced past.
 */
function createStudyScenario({
  captionCount = 13,
  navigated = [],
  liked = [],
  navigationSessions = {},
  voteSessions = {},
  navigationTimesMs = {},
  voteTimesMs = {},
  participation = {
    profile_id: profileId,
    study_id: STUDY_ID,
    started_at: "2026-11-01T12:00:00Z",
    ended_at: null,
    completion_stats: null,
  },
  foreignEvents = [],
  failTable = null,
} = {}) {
  const studyRow = (id) => ({
    id,
    slug: `study-${id}`,
    description: null,
    is_private: false,
    start_datetime_utc: null,
    end_datetime_utc: null,
  });
  const mappings = Array.from({ length: captionCount }, (_, index) => ({
    id: index + 1,
    study_id: STUDY_ID,
    caption_id: captionId(index + 1),
    start_datetime_utc: null,
    end_datetime_utc: null,
    studies: studyRow(STUDY_ID),
    captions: {
      id: captionId(index + 1),
      content: `Caption ${index + 1}`,
      created_datetime_utc: null,
      image_id: null,
      like_count: 0,
      images: null,
    },
  }));
  const navigationEvents = navigated.map((index) => ({
    profile_id: profileId,
    caption_id: captionId(index),
    study_caption_mapping_id: index,
    session_id: navigationSessions[index] ?? "session-1",
    time_to_next_caption_ms: navigationTimesMs[index] ?? 2000,
  }));
  const voteEvents = liked.map((index) => ({
    profile_id: profileId,
    caption_id: captionId(index),
    study_caption_mapping_id: index,
    session_id: voteSessions[index] ?? "session-1",
    time_to_vote_ms: voteTimesMs[index] ?? 1200,
  }));
  const rows = {
    studies: [studyRow(STUDY_ID), studyRow(OTHER_STUDY_ID)],
    study_caption_mappings: mappings,
    study_caption_navigation_events: [
      ...navigationEvents,
      ...foreignEvents.filter((event) => event.table === "navigation").map((event) => ({
        profile_id: event.profileId ?? otherProfileId,
        caption_id: captionId(event.caption),
        study_caption_mapping_id: event.mappingId ?? null,
        session_id: "session-foreign",
        time_to_next_caption_ms: 9999,
      })),
    ],
    study_caption_vote_events: voteEvents,
    caption_votes: liked.map((index) => ({
      profile_id: profileId,
      caption_id: captionId(index),
      is_from_study: true,
      vote_value: 1,
    })),
    caption_saves: [],
    study_participations: participation ? [participation] : [],
    profiles: [
      { id: profileId, first_name: "Test", last_name: "Participant", is_superadmin: false },
    ],
    demographic_questions: [],
    demographic_answers: [],
    demographic_answer_question_mapping: [],
    demographic_user_responses: [],
  };

  const valueAt = (row, key) => key.split(".").reduce((value, part) => value?.[part], row);
  const rpcCalls = [];
  const client = {
    auth: {
      getUser: async () => ({ data: { user: { id: profileId } } }),
    },
    rpc: (name, args) => {
      rpcCalls.push({ name, args });
      return {
        single: async () => ({
          data: { ...participation, ended_at: "2026-11-02T12:00:00Z", completion_stats: args.p_completion_stats },
          error: null,
        }),
      };
    },
    from(table) {
      const filters = [];
      const order = [];
      let from = 0;
      let to = Number.MAX_SAFE_INTEGER;
      const result = () => {
        if (failTable === table) {
          return { data: null, error: { message: `Unavailable table ${table}` } };
        }
        const data = (rows[table] ?? [])
          .filter((row) => filters.every((filter) => filter(row)))
          .sort((left, right) => {
            for (const key of order) {
              if (left[key] !== right[key]) return left[key] < right[key] ? -1 : 1;
            }
            return 0;
          })
          .slice(from, to + 1);
        return { data, error: null };
      };
      const query = {
        select(selection = "") {
          if (selection.includes("captions!inner")) {
            filters.push((row) => Boolean(row.captions));
          }
          return query;
        },
        eq(key, value) { filters.push((row) => valueAt(row, key) === value); return query; },
        gt(key, value) { filters.push((row) => valueAt(row, key) > value); return query; },
        is(key, value) { filters.push((row) => (valueAt(row, key) ?? null) === value); return query; },
        in(key, values) { filters.push((row) => values.includes(valueAt(row, key))); return query; },
        or(expression, options = {}) {
          const alternatives = expression.split(",").map((condition) => {
            const [, key, operator, value] = condition.match(/^([^.]+)\.(lte|gte|is)\.(.+)$/);
            return (row) => {
              const actual = options.referencedTable ? row[options.referencedTable]?.[key] : row[key];
              if (operator === "is") return (actual ?? null) === null;
              return actual !== null && actual !== undefined &&
                (operator === "lte" ? actual <= value : actual >= value);
            };
          });
          filters.push((row) => alternatives.some((filter) => filter(row)));
          return query;
        },
        order(key) { order.push(key); return query; },
        range(rangeFrom, rangeTo) { from = rangeFrom; to = rangeTo; return query; },
        single: async () => { const page = result(); return { ...page, data: page.data?.[0] ?? null }; },
        maybeSingle: async () => { const page = result(); return { ...page, data: page.data?.[0] ?? null }; },
        then: (resolve, reject) => Promise.resolve(result()).then(resolve, reject),
      };
      return query;
    },
  };

  const imports = {
    "next/headers": { cookies: async () => ({ get: () => undefined, delete: () => {} }) },
    "next/navigation": {
      redirect: (path) => { throw new Redirect(path); },
      notFound: () => { throw new Redirect("/404"); },
    },
    "next/cache": { revalidatePath: () => {} },
    "@/lib/supabase/server": { createClient: async () => client },
    "@/lib/studies": studiesModule,
    "@/lib/study-progress": progressModule,
    "@/lib/study-participation": participationModule,
    "@/lib/study-stats": statsModule,
    "@/lib/study-caption-order": captionOrderModule,
    "@/lib/caption-images": { resolveStudyCaptionImageUrl: () => null },
    "@/app/profile-actions": { signOut: async () => {} },
    "@/components/AccountMenu": { AccountMenu: NullComponent },
    "@/components/CompleteProfileForm": { CompleteProfileForm: NullComponent },
    "@/components/StudyEasterEgg": { StudyEasterEgg: NullComponent },
    "@/components/PrivateStudyDisclaimer": { PrivateStudyDisclaimer: NullComponent },
    "@/components/theme/ThemeMenu": { ThemeMenu: NullComponent },
    "@/components/SubmitButton": loadModule("src/components/SubmitButton.tsx"),
    "@/components/LocalDateTime": loadModule("src/components/LocalDateTime.tsx"),
    "@/lib/demographics": { hasPendingDemographicQuestions: async () => false, buildDemographicsPath: () => "/demographics" },
    "@/lib/notification-preferences": {
      fetchNotificationPreferences: async () => ({ pending: [] }),
      buildNotificationPreferencesPath: () => "/notification-preferences",
      NOTIFICATION_SKIPS_COOKIE: "notification_skips",
      readNotificationSkips: () => [],
    },
    "@/lib/demographic-skips": { DEMOGRAPHIC_SKIPS_COOKIE: "demographic_skips", readDemographicSkips: () => [] },
  };
  // The vote flow itself is a browser component. The section around it stays
  // real, and the props it hands the flow are what these tests read.
  const flowModule = {
    CaptionVoteFlow: (props) => {
      flowModule.lastProps = props;
      return null;
    },
    lastProps: null,
  };
  imports["@/components/CaptionVoteSection"] = loadModule("src/components/CaptionVoteSection.tsx", {
    "./CaptionVoteFlow": flowModule,
    "@/lib/study-participation": participationModule,
    "@/components/CompletedStudy": loadModule("src/components/CompletedStudy.tsx", completedStudyImports),
  });

  return {
    client,
    mappings,
    rows,
    rpcCalls,
    flowProps() { return flowModule.lastProps; },
    progress() {
      return progressModule.fetchStudyProgress(client, profileId, {
        includePrivateStudies: true,
        studyId: STUDY_ID,
      });
    },
    initial(excludeCaptionIds) {
      return studiesModule.fetchInitialActiveStudyCaptions(client, profileId, {
        excludeCaptionIds,
        includePrivateStudies: true,
        studyId: STUDY_ID,
      });
    },
    home: () => loadModule("src/app/page.tsx", imports).default({}),
    study: () =>
      loadModule("src/app/study/[studyId]/page.tsx", imports).default({
        params: Promise.resolve({ studyId: String(STUDY_ID) }),
      }),
    endStudy: (stats) =>
      loadModule("src/app/study/actions.ts", imports).endStudy(STUDY_ID, stats),
  };
}

test("a participant who saw six of thirteen captions resumes with the other seven", async () => {
  const scenario = createStudyScenario({ navigated: [1, 2, 3, 4, 5], liked: [6] });
  const { error, progress, seenCaptionIds } = await scenario.progress();

  assert.equal(error, null);
  assert.deepEqual(progress, {
    remainingCount: 7,
    seenCount: 6,
    sessionCount: 1,
    totalCount: 13,
  });

  const run = await scenario.initial(seenCaptionIds);
  assert.equal(run.error, null);
  assert.equal(run.totalCaptionCount, 13);
  assert.equal(run.excludedCaptionCount, 6);
  assert.equal(run.captionOrder.length, 7);
  assert.deepEqual(
    [...run.captionOrder].sort(),
    [7, 8, 9, 10, 11, 12, 13].map(captionId)
  );
  assert.equal(
    run.captions.some((caption) => caption.id === captionId(6)),
    false,
    "a liked caption is never dealt again, even without a navigation event"
  );
});

test("the counter opens at the participant's real position instead of 1", () => {
  const resumed = captionOrderModule.captionProgressPosition({
    currentIndex: 0,
    queueLength: 7,
    seenBeforeThisRun: 6,
    totalCaptionCount: 13,
  });
  assert.deepEqual(resumed, { position: 7, total: 13 });
  assert.equal(captionOrderModule.formatCaptionProgressLabel(resumed), "7 of 13");
  assert.equal(
    captionOrderModule.formatCaptionProgressAnnouncement(resumed),
    "Caption 7 of 13"
  );
  assert.equal(captionOrderModule.captionProgressPercent(resumed), 54);
  assert.equal(
    captionOrderModule.captionProgressPercent({ position: 0, total: 0 }),
    0
  );

  // The same values a first render has, so there is no 1-of-13 flash to fix.
  assert.deepEqual(
    captionOrderModule.captionProgressPosition({
      currentIndex: 3,
      queueLength: 7,
      seenBeforeThisRun: 6,
      totalCaptionCount: 13,
    }),
    { position: 10, total: 13 }
  );
  assert.deepEqual(
    captionOrderModule.captionProgressPosition({
      currentIndex: 0,
      queueLength: 13,
      seenBeforeThisRun: 0,
      totalCaptionCount: 13,
    }),
    { position: 1, total: 13 },
    "a first sitting still starts at 1"
  );
  assert.deepEqual(
    captionOrderModule.captionProgressPosition({
      currentIndex: 2,
      queueLength: 3,
      seenBeforeThisRun: 0,
      totalCaptionCount: 0,
    }),
    { position: 3, total: 3 },
    "an unknown total falls back to what the queue holds"
  );
});

test("another participant's and another study's events do not count as progress", async () => {
  const scenario = createStudyScenario({
    captionCount: 4,
    navigated: [1],
    foreignEvents: [
      { table: "navigation", profileId: otherProfileId, caption: 2, mappingId: 2 },
    ],
  });
  scenario.rows.study_caption_navigation_events.push({
    profile_id: profileId,
    caption_id: captionId(99),
    study_caption_mapping_id: 99,
    session_id: "session-other-study",
    time_to_next_caption_ms: 1000,
  });

  const { progress, seenCaptionIds } = await scenario.progress();
  assert.equal(progress.seenCount, 1);
  assert.equal(progress.remainingCount, 3);
  assert.deepEqual([...seenCaptionIds], [captionId(1)]);
});

test("the saved stats cover every sitting, not only the last one", async () => {
  const scenario = createStudyScenario({
    navigated: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13],
    liked: [1, 2, 7, 8, 9],
    navigationSessions: { 7: "session-2", 8: "session-2", 9: "session-2", 10: "session-2", 11: "session-2", 12: "session-2", 13: "session-2" },
    voteSessions: { 7: "session-2", 8: "session-2", 9: "session-2" },
    voteTimesMs: { 1: 1000, 2: 1000, 7: 2000, 8: 3000, 9: 3000 },
  });

  // What the browser knows is only the second sitting: 7 captions, 3 likes.
  const result = await scenario.endStudy({
    likedCount: 3,
    viewedCount: 7,
    medianVoteTimeMs: 3000,
    medianNavigationTimeMs: 2000,
  });

  assert.equal(result.success, true);
  const saved = scenario.rpcCalls.at(-1);
  assert.equal(saved.name, "end_study");
  assert.deepEqual(saved.args.p_completion_stats, {
    likedCount: 5,
    viewedCount: 13,
    medianVoteTimeMs: 2000,
    medianNavigationTimeMs: 2000,
    sessionCount: 2,
  });
});

test("the last caption's in-flight telemetry cannot shrink the saved stats", async () => {
  const scenario = createStudyScenario({
    captionCount: 3,
    navigated: [1, 2],
    liked: [1],
  });

  await scenario.endStudy({
    likedCount: 1,
    viewedCount: 3,
    medianVoteTimeMs: 1200,
    medianNavigationTimeMs: 2000,
  });

  const saved = scenario.rpcCalls.at(-1).args.p_completion_stats;
  assert.equal(saved.viewedCount, 3, "the sitting's own count is a floor");
  assert.equal(saved.likedCount, 1);
  assert.ok(saved.likedCount <= saved.viewedCount);
});

test("a study with every caption seen offers End Study instead of a dead end", async () => {
  const scenario = createStudyScenario({
    captionCount: 3,
    navigated: [1, 2, 3],
  });
  const { progress, seenCaptionIds } = await scenario.progress();
  assert.equal(progress.remainingCount, 0);

  const run = await scenario.initial(seenCaptionIds);
  assert.deepEqual(run.captionOrder, []);

  // The flow still opens — with an empty queue it shows its End Study step, so
  // the run can be saved — rather than the "nothing here" state.
  const html = renderToStaticMarkup(await scenario.study());
  assert.doesNotMatch(html, /No captions available for this study/);
  const props = scenario.flowProps();
  assert.deepEqual(props.captions, []);
  assert.equal(props.remainingCaptionCount, 0);
  assert.equal(props.captionNumberOffset, 3);
  assert.equal(props.initialTotalCaptionCount, 3);
});

test("the start page welcomes a returning participant back and names the caption it opens", async () => {
  const scenario = createStudyScenario({ navigated: [1, 2, 3, 4, 5, 6] });
  renderToStaticMarkup(await scenario.study());

  const props = scenario.flowProps();
  assert.equal(props.captionNumberOffset, 6);
  assert.equal(props.initialTotalCaptionCount, 13);
  assert.equal(props.remainingCaptionCount, 7);
  assert.equal(props.captionOrder.length, 7);
});

test("home shows how far each unfinished study got, and flags one with nothing left", async () => {
  const partway = createStudyScenario({ navigated: [1, 2, 3, 4, 5, 6] });
  const partwayHtml = renderToStaticMarkup(await partway.home());
  assert.match(partwayHtml, /6 of 13 captions seen/);
  assert.match(partwayHtml, /width:46%/);
  assert.match(partwayHtml, /In progress/);
  assert.doesNotMatch(partwayHtml, /All captions seen/);
  // The bar is not the only thing saying how far along the study is: a screen
  // reader reads the same position off the progressbar's own values.
  assert.match(partwayHtml, /role="progressbar"/);
  assert.match(partwayHtml, /aria-valuenow="6"/);
  assert.match(partwayHtml, /aria-valuemax="13"/);
  assert.match(partwayHtml, /aria-valuetext="6 of 13 captions seen"/);
  // And the card says what opening it does, instead of only an arrow.
  assert.match(partwayHtml, /Continue/);

  const finished = createStudyScenario({ captionCount: 3, navigated: [1, 2, 3] });
  const finishedHtml = renderToStaticMarkup(await finished.home());
  assert.match(finishedHtml, /3 of 3 captions seen/);
  assert.match(finishedHtml, /All captions seen/);
  assert.match(finishedHtml, /Finish/);
  assert.doesNotMatch(finishedHtml, /&gt;In progress&lt;|>In progress</);

  const untouched = createStudyScenario({ participation: null });
  const untouchedHtml = renderToStaticMarkup(await untouched.home());
  assert.doesNotMatch(untouchedHtml, /seen|In progress/);
  assert.match(untouchedHtml, /Start/);
});

test("a failed progress lookup says so instead of silently restarting the study", async (t) => {
  t.mock.method(console, "error", () => {});
  const scenario = createStudyScenario({
    navigated: [1, 2, 3],
    failTable: "study_caption_navigation_events",
  });

  const { error, progress } = await scenario.progress();
  assert.ok(error);
  assert.equal(progress.seenCount, 0);

  const html = renderToStaticMarkup(await scenario.study());
  assert.match(html, /couldn&#x27;t load your study progress/);
  assert.doesNotMatch(html, /Welcome To|Start Study|Continue from caption/);
});

test("stats parsing keeps a session count and still accepts snapshots saved without one", () => {
  const withSessions = {
    likedCount: 5, viewedCount: 13, medianVoteTimeMs: 2000,
    medianNavigationTimeMs: 2000, sessionCount: 2,
  };
  assert.deepEqual(statsModule.parseStudyStats(withSessions), withSessions);

  const legacy = {
    likedCount: 1, viewedCount: 3, medianVoteTimeMs: 1200, medianNavigationTimeMs: 2000,
  };
  assert.deepEqual(statsModule.parseStudyStats(legacy), legacy);
  assert.equal(statsModule.parseStudyStats({ ...withSessions, sessionCount: -1 }), null);
  assert.equal(statsModule.parseStudyStats({ ...withSessions, sessionCount: 1.5 }), null);
});

test("stat durations are written the way a person would say them", () => {
  const cases = [
    [null, "Not recorded"],
    [40, "Under 0.1 seconds"],
    [344, "0.3 seconds"],
    [1344, "1.3 seconds"],
    [9949, "9.9 seconds"],
    // Rounded before the unit is chosen, so these do not come out as
    // "10.0 seconds" and "60 seconds".
    [9950, "10 seconds"],
    [59500, "1 minute"],
    [65400, "1 minute 5 seconds"],
    [125000, "2 minutes 5 seconds"],
  ];

  for (const [milliseconds, expected] of cases) {
    assert.equal(statsModule.formatStudyDuration(milliseconds), expected);
  }
});

test("the stats screen says how many sittings its numbers cover", () => {
  const completed = loadModule("src/components/CompletedStudy.tsx", completedStudyImports).CompletedStudy;
  const across = renderToStaticMarkup(
    createElement(completed, {
      participation: {
        completion_stats: {
          likedCount: 5, viewedCount: 13, medianVoteTimeMs: 2000,
          medianNavigationTimeMs: 2000, sessionCount: 2,
        },
      },
    })
  );
  assert.match(across, /Across (?:<!-- -->)?2(?:<!-- -->)? sessions/);
  assert.match(across, /Captions seen/);
  assert.match(across, /breaks between sessions are not counted/);
  // Durations are read by participants, not analysts, and each number is read
  // out together with the thing it counts.
  assert.match(across, /2.0 seconds/);
  assert.doesNotMatch(across, /2,000 ms/);
  assert.match(across, /<dl/);
  assert.match(across, /<dt[^>]*>Captions seen<\/dt>/);
  assert.doesNotMatch(across, /Upvote percentage/);

  const single = renderToStaticMarkup(
    createElement(completed, {
      participation: {
        completion_stats: {
          likedCount: 5, viewedCount: 13, medianVoteTimeMs: 2000,
          medianNavigationTimeMs: 2000, sessionCount: 1,
        },
      },
    })
  );
  assert.match(single, /Across 1 session/);

  const legacy = renderToStaticMarkup(
    createElement(completed, {
      participation: {
        completion_stats: {
          likedCount: 1, viewedCount: 3, medianVoteTimeMs: 1200, medianNavigationTimeMs: 2000,
        },
      },
    })
  );
  assert.doesNotMatch(legacy, /Across/);
});

test("the bottom bar shows the position, draws it, and offers both directions", () => {
  const { CaptionNavigator } = loadModule("src/components/CaptionNavigator.tsx", {
    "@/lib/study-caption-order": captionOrderModule,
  });
  const position = { position: 7, total: 13 };
  const floating = renderToStaticMarkup(
    createElement(CaptionNavigator, {
      label: captionOrderModule.formatCaptionProgressLabel(position),
      onNext: () => {},
      onPrevious: () => {},
      position,
    })
  );

  // Moving between captions is on screen now, not only in a gesture, and each
  // control says which way it goes rather than just "back".
  assert.match(floating, /aria-label="Previous caption"/);
  assert.match(floating, /aria-label="Next caption"/);
  assert.match(floating, />Back</);
  assert.match(floating, />Next</);
  // The readout says what it counts, and a screen reader reads the same
  // position off the progressbar instead of the bar being decoration.
  assert.match(floating, /7(?:<!-- -->)? of(?:<!-- -->)? 13/);
  assert.match(floating, /role="progressbar"/);
  assert.match(floating, /aria-valuenow="7"/);
  assert.match(floating, /aria-valuemax="13"/);
  assert.match(floating, /aria-valuetext="Caption 7 of 13"/);
  assert.match(floating, /width:54%/);
  assert.doesNotMatch(floating, /aria-hidden="true"[^>]*>7/);

  // Inside the vote bar the surrounding panel is the surface, so the pill's
  // own border would read as a second, separate control.
  const inline = renderToStaticMarkup(
    createElement(CaptionNavigator, {
      label: captionOrderModule.formatCaptionProgressLabel(position),
      onNext: () => {},
      onPrevious: () => {},
      position,
      variant: "inline",
    })
  );
  assert.doesNotMatch(inline, /rounded-full border border-\[var\(--panel-border\)\]/);
  assert.match(inline, /aria-label="Next caption"/);
});

function renderVoteFlow(overrides = {}) {
  const flow = loadModule("src/components/CaptionVoteFlow.tsx", {
    "@/app/study/actions": { startStudy: async () => {}, endStudy: async () => {} },
    "@/app/actions": {
      loadMoreCaptionVoteCaptions: async () => ({ success: true, captions: [] }),
      removeCaptionVote: async () => ({ success: true }),
      saveCaptionNavigationEvent: async () => ({ success: true }),
      saveCaptionVote: async () => ({ success: true }),
    },
    "@/lib/study-caption-order": captionOrderModule,
    "@/lib/caption-votes": loadModule("src/lib/caption-votes.ts"),
    "@/components/CompletedStudy": { CompletedStudy: NullComponent },
    "./CaptionNavigator": loadModule("src/components/CaptionNavigator.tsx", {
      "@/lib/study-caption-order": captionOrderModule,
    }),
    "./StudyEndPage": studyEndPageModule,
    "./SwipeVoteCard": { SwipeVoteCard: NullComponent },
  }).CaptionVoteFlow;

  return renderToStaticMarkup(
    createElement(flow, {
      captionNumberOffset: 6,
      captionOrder: [captionId(7)],
      captions: [{
        id: captionId(7), isLiked: false, isSaved: false,
        content: "Caption 7", imageSrc: null, studyCaptionMappingId: 7,
      }],
      initialNextOffset: null,
      initialTotalCaptionCount: 13,
      initialParticipation: {
        profile_id: profileId, study_id: STUDY_ID,
        started_at: "2026-11-01T12:00:00Z", ended_at: null, completion_stats: null,
      },
      remainingCaptionCount: 7,
      studyId: STUDY_ID,
      ...overrides,
    })
  );
}

test("a returning participant reads one line and a button that names its caption", () => {
  const resumed = renderVoteFlow();
  assert.match(resumed, /Welcome back. (?:<!-- -->)?7 captions left./);
  assert.match(resumed, /Continue from caption (?:<!-- -->)?7/);
  assert.doesNotMatch(resumed, /That&#x27;s all you have to do/);
  assert.doesNotMatch(resumed, />Continue Study</);

  // Shown as well as said: the bar answers "did it remember me?" before the
  // sentence is read, and carries the same position for a screen reader.
  assert.match(resumed, /aria-valuetext="6 of 13 captions seen"/);
  assert.match(resumed, /6(?:<!-- -->)? of(?:<!-- -->)? 13(?:<!-- -->)? captions seen/);
  assert.match(resumed, /Captions you have already seen will not come back./);
  // Moving between captions was a gesture nobody had been told about.
  assert.match(resumed, /Move with the Back and Next buttons below, a swipe, or the arrow\s+keys./);

  const lastOne = renderVoteFlow({ remainingCaptionCount: 1, captionNumberOffset: 12 });
  assert.match(lastOne, /Welcome back. 1 caption left./);
  assert.match(lastOne, /Continue from caption (?:<!-- -->)?13/);
});

test("a first sitting keeps the instructions and the plain Start Study button", () => {
  const first = renderVoteFlow({
    captionNumberOffset: 0,
    remainingCaptionCount: 13,
    initialParticipation: null,
  });
  assert.match(first, /Like the captions you find funny/);
  assert.match(first, /That&#x27;s all you have to do/);
  assert.match(first, />Start Study</);
  assert.match(first, /Move with the Back and Next buttons below/);
  assert.doesNotMatch(first, /Welcome back|Continue from caption/);
  assert.doesNotMatch(first, /captions seen/);
});

test("reopening a study with nothing left opens its End Study step", () => {
  const nothingLeft = renderVoteFlow({
    captionOrder: [],
    captions: [],
    captionNumberOffset: 13,
    remainingCaptionCount: 0,
  });
  assert.match(nothingLeft, /You&#x27;ve reached the end!/);
  assert.match(nothingLeft, />End Study</);
  assert.doesNotMatch(nothingLeft, /Welcome back|Continue from caption/);
});

test("the last step says what it will save and offers a way back", () => {
  const nothingLeft = renderVoteFlow({
    captionOrder: [],
    captions: [],
    captionNumberOffset: 13,
    remainingCaptionCount: 0,
  });

  // How much it is about to record, shown rather than left to be guessed.
  assert.match(nothingLeft, /All (?:<!-- -->)?13(?:<!-- -->)? captions seen/);
  assert.match(nothingLeft, /aria-valuetext="All 13 captions seen"/);
  // Ending is final, and the screen says so before the button is pressed.
  assert.match(nothingLeft, /Once a study is ended you cannot go back/);
  // A participant who came back with everything already seen has no caption
  // behind them in this sitting, so the way back is not offered: a button that
  // silently does nothing would be worse than none.
  assert.doesNotMatch(nothingLeft, />Back to captions</);

  // With a caption behind them the way back is a button, not a swipe nobody
  // had been told about.
  const midStudy = renderToStaticMarkup(
    createElement(studyEndPageModule.StudyEndPage, {
      canGoBack: true,
      containerRef: { current: null },
      ending: false,
      onBack: () => {},
      onEnd: () => {},
      pendingCount: 0,
      totalCaptionCount: 13,
    })
  );
  assert.match(midStudy, />Back to captions</);
  assert.match(midStudy, />End Study</);
  assert.match(midStudy, /aria-valuetext="All 13 captions seen"/);
});

test("the humor profile is read out of the saved snapshot and never flatters a number it does not have", () => {
  const { describeHumorProfile, humorProfileLikedPercent } = humorProfileModule;
  const snapshot = (likedCount, viewedCount, medianVoteTimeMs) => ({
    likedCount,
    viewedCount,
    medianVoteTimeMs,
    medianNavigationTimeMs: 2000,
  });

  // The name is decided by the share of the set that landed. The boundaries
  // are 60% and 25%, and a value sitting exactly on one belongs to the band
  // above it.
  assert.equal(describeHumorProfile(snapshot(6, 10, 900)).name, "Easy Laugher");
  assert.equal(describeHumorProfile(snapshot(5, 10, 900)).name, "Balanced Judge");
  assert.equal(describeHumorProfile(snapshot(25, 100, 900)).name, "Balanced Judge");
  assert.equal(describeHumorProfile(snapshot(24, 100, 900)).name, "Hard To Impress");
  assert.equal(describeHumorProfile(snapshot(0, 13, null)).name, "Quiet Audience");

  // The pace is a separate claim from the share, so it is a separate sentence,
  // and 1.5 seconds is the line between instinct and deliberation.
  assert.match(describeHumorProfile(snapshot(5, 10, 1499)).paceLine, /decided fast/);
  assert.match(describeHumorProfile(snapshot(5, 10, 1500)).paceLine, /took your time/);
  // Nothing timed means nothing is said about timing, rather than a guess.
  assert.equal(describeHumorProfile(snapshot(5, 10, null)).paceLine, null);
  assert.equal(describeHumorProfile(snapshot(0, 13, null)).paceLine, null);
  assert.equal(describeHumorProfile(snapshot(5, 10, null)).pace, "unknown");

  // The summary is the counts the name came from, so the headline is always
  // checkable against the grid underneath it.
  const mixed = describeHumorProfile(snapshot(5, 13, 1200));
  assert.match(mixed.summary, /You liked 5 of 13 captions/);
  assert.match(mixed.summary, /38.5%/);
  assert.equal(mixed.likedPercent, 38.5);
  assert.match(describeHumorProfile(snapshot(0, 1, null)).summary, /1 caption without liking one/);

  // A snapshot with nothing counted says so instead of dividing by zero.
  const empty = describeHumorProfile(snapshot(0, 0, null));
  assert.equal(empty.likedPercent, 0);
  assert.equal(humorProfileLikedPercent(snapshot(0, 0, null)), 0);
  assert.match(empty.summary, /No captions were counted/);
});

test("the stats screen leads with the profile, keeps the numbers, and can be taken away", () => {
  const completed = loadModule("src/components/CompletedStudy.tsx", completedStudyImports).CompletedStudy;
  const html = renderToStaticMarkup(
    createElement(completed, {
      participation: {
        study_id: 4,
        completion_stats: {
          likedCount: 11, viewedCount: 22, medianVoteTimeMs: 1344,
          medianNavigationTimeMs: 2000, sessionCount: 3,
        },
      },
    })
  );

  // What the study said about them, before the evidence for it.
  assert.match(html, /Your humor profile/);
  assert.match(html, /Balanced Judge/);
  assert.match(html, /You liked 11 of 22 captions/);
  assert.match(html, /decided fast/);
  assert.ok(html.indexOf("Balanced Judge") < html.indexOf("Captions seen"));

  // The share is drawn, and a screen reader reads the same figure off the
  // meter rather than the bar being decoration.
  assert.match(html, /aria-valuetext="You liked 50% of the captions you saw"/);
  assert.match(html, /aria-valuenow="50"/);
  assert.match(html, /progress-fill-grow/);

  // The numbers from the previous round are still here, still a definition
  // list, still in seconds.
  assert.match(html, /<dl/);
  assert.match(html, /<dt[^>]*>Captions seen<\/dt>/);
  assert.match(html, /Across (?:<!-- -->)?3(?:<!-- -->)? sessions/);
  assert.match(html, /1.3 seconds/);
  assert.doesNotMatch(html, /1,344 ms/);

  // Finishing now leaves something behind.
  assert.match(html, />Save your card</);
  assert.match(html, />Copy summary</);

  // A completion saved before snapshots existed still says so rather than
  // inventing a profile for numbers nobody recorded.
  const legacy = renderToStaticMarkup(
    createElement(completed, { participation: { study_id: 4, completion_stats: null } })
  );
  assert.match(legacy, /Stats weren(?:&#x27;|')t saved for this completed study/);
  assert.doesNotMatch(legacy, /Your humor profile/);
  assert.doesNotMatch(legacy, />Save your card</);
});

test("the shareable card wraps its text to the width it is given", () => {
  const { wrapCardText } = humorProfileCardModule;
  // A fake measurer: ten units per character, so the expected wrap is exact
  // and the test does not need a canvas.
  const measure = (text) => text.length * 10;

  assert.deepEqual(wrapCardText(measure, "Hard To Impress", 100), ["Hard To", "Impress"]);
  assert.deepEqual(wrapCardText(measure, "Hard To Impress", 1000), ["Hard To Impress"]);
  // A word longer than the line is kept whole rather than dropped.
  assert.deepEqual(wrapCardText(measure, "Quiet Audienceeeeeeeeeeee", 60), ["Quiet", "Audienceeeeeeeeeeee"]);
  assert.deepEqual(wrapCardText(measure, "   ", 60), []);
});

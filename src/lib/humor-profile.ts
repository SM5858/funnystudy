import type { StudyStats } from "@/lib/study-stats";

/**
 * The stats screen is the only thing a participant gets for finishing a study,
 * and until now it was five labelled numbers. A number is a fact about the
 * study; it is not a fact about *you*, which is what someone who just spent
 * twenty minutes judging cartoons actually came for.
 *
 * This reads a humor profile out of the snapshot the study already saves. It
 * invents nothing: every profile is a restatement of how much of the set the
 * participant liked and how long a like took them, and the summary says those
 * numbers out loud so the name is always checkable against them. No new
 * database read, so it works on every revisit of a completed study, including
 * after the study expires.
 */

/** A like faster than this reads as instinct rather than deliberation. */
export const QUICK_LIKE_THRESHOLD_MS = 1500;
/** Liking at least this share of the set is a generous audience. */
export const GENEROUS_LIKE_SHARE = 0.6;
/** Below this share the participant was holding a high bar. */
export const MIXED_LIKE_SHARE = 0.25;

export type HumorProfileBand = "none" | "selective" | "mixed" | "generous";
export type HumorProfilePace = "quick" | "considered" | "unknown";

export type HumorProfile = {
  /** The headline. Short enough to be the one thing someone remembers. */
  name: string;
  /** The counts the name came from, in a sentence. */
  summary: string;
  /** How fast they decided, or null when no like was ever timed. */
  paceLine: string | null;
  band: HumorProfileBand;
  pace: HumorProfilePace;
  /** 0-100, one decimal, to match what the stats grid prints. */
  likedPercent: number;
};

export function humorProfileLikedPercent(stats: StudyStats) {
  if (stats.viewedCount <= 0) return 0;
  return Math.round((stats.likedCount / stats.viewedCount) * 1000) / 10;
}

function captionCount(count: number) {
  return count === 1 ? "1 caption" : `${count.toLocaleString("en-US")} captions`;
}

function likeBand(stats: StudyStats): HumorProfileBand {
  if (stats.likedCount <= 0 || stats.viewedCount <= 0) return "none";
  const share = stats.likedCount / stats.viewedCount;
  if (share >= GENEROUS_LIKE_SHARE) return "generous";
  if (share >= MIXED_LIKE_SHARE) return "mixed";
  return "selective";
}

function likePace(stats: StudyStats): HumorProfilePace {
  if (stats.likedCount <= 0 || stats.medianVoteTimeMs === null) return "unknown";
  return stats.medianVoteTimeMs < QUICK_LIKE_THRESHOLD_MS ? "quick" : "considered";
}

export function describeHumorProfile(stats: StudyStats): HumorProfile {
  const band = likeBand(stats);
  const pace = likePace(stats);
  const likedPercent = humorProfileLikedPercent(stats);
  const liked = stats.likedCount.toLocaleString("en-US");
  const seen = captionCount(stats.viewedCount);

  // The name is decided by how much of the set landed. The pace is a second
  // sentence rather than part of the name, because "fast" is a different claim
  // from "generous" and running them together would hide which number moved.
  const name =
    band === "none"
      ? "Quiet Audience"
      : band === "selective"
        ? "Hard To Impress"
        : band === "mixed"
          ? "Balanced Judge"
          : "Easy Laugher";

  const summary =
    band === "none"
      ? stats.viewedCount <= 0
        ? "No captions were counted for this study, so there is no profile to read yet."
        : `You went through ${seen} without liking one. Nothing in this set was for you, and that is an answer too.`
      : band === "selective"
        ? `You liked ${liked} of ${seen} — about ${likedPercent}% of the set. The bar was high.`
        : band === "mixed"
          ? `You liked ${liked} of ${seen} — about ${likedPercent}% of the set, close to an even split.`
          : `You liked ${liked} of ${seen} — about ${likedPercent}% of the set. This study was your kind of funny.`;

  // Deliberately not numeric: the exact median is printed in the stats grid
  // directly below, and repeating it here would make the sentence read like a
  // second, slightly different measurement.
  const paceLine =
    pace === "quick"
      ? "You decided fast: a like usually came in under a second and a half."
      : pace === "considered"
        ? "You took your time: a like usually came after a second and a half or more."
        : null;

  return { name, summary, paceLine, band, pace, likedPercent };
}

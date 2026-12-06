"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import type { StudyParticipation } from "@/lib/study-participation";
import { formatStudyDuration, parseStudyStats } from "@/lib/study-stats";
import { describeHumorProfile, humorProfileLikedPercent } from "@/lib/humor-profile";
import { drawHumorProfileCard } from "@/lib/humor-profile-card";

export function CompletedStudy({
  focusOnMount = false,
  participation,
}: {
  // Ending the study replaces the button that was focused. Without this the
  // participant who just pressed End Study is left with focus on the document
  // body and nothing announcing that their stats arrived.
  focusOnMount?: boolean;
  participation: StudyParticipation;
}) {
  const statsRef = useRef<HTMLDivElement | null>(null);
  const [cardStatus, setCardStatus] = useState<string | null>(null);
  const [cardBusy, setCardBusy] = useState(false);
  const stats = parseStudyStats(participation.completion_stats);
  const likedShare = stats ? humorProfileLikedPercent(stats) : 0;
  // The profile is read out of the saved snapshot, so a revisit of a completed
  // study shows the same one, including after the study has expired.
  const profile = stats ? describeHumorProfile(stats) : null;
  const medianLikeLabel = stats ? formatStudyDuration(stats.medianVoteTimeMs) : "Not recorded";

  useEffect(() => {
    if (focusOnMount) {
      statsRef.current?.focus();
    }
  }, [focusOnMount]);

  async function handleSaveCard() {
    if (!stats || !profile) return;
    setCardBusy(true);
    setCardStatus("Making your card…");

    try {
      const canvas = document.createElement("canvas");
      drawHumorProfileCard(canvas, {
        name: profile.name,
        summary: profile.summary,
        likedPercent: profile.likedPercent,
        likedCount: stats.likedCount,
        viewedCount: stats.viewedCount,
        medianLikeLabel,
        origin: typeof window === "undefined" ? null : window.location.origin,
      });

      const blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob((result) => resolve(result), "image/png")
      );
      if (!blob) throw new Error("The card could not be turned into an image.");

      const fileName = `humor-profile-study-${participation.study_id ?? "card"}.png`;
      const file = new File([blob], fileName, { type: "image/png" });

      // On a phone this hands the card straight to whatever the participant
      // shares with. Everywhere else it saves as a file. Either way the image
      // is made on the device and never uploaded.
      if (typeof navigator !== "undefined" && navigator.canShare?.({ files: [file] })) {
        await navigator.share({ files: [file], title: "My humor profile" });
        setCardStatus("Card shared.");
        return;
      }

      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = fileName;
      link.click();
      URL.revokeObjectURL(url);
      setCardStatus(`Saved as ${fileName}.`);
    } catch (error) {
      // Cancelling the share sheet is not a failure, and saying so would be
      // the app arguing with a decision the participant just made.
      if (error instanceof DOMException && error.name === "AbortError") {
        setCardStatus(null);
        return;
      }
      setCardStatus("Your card could not be saved on this device. The numbers below are still yours.");
    } finally {
      setCardBusy(false);
    }
  }

  async function handleCopySummary() {
    if (!profile) return;
    const origin = typeof window === "undefined" ? "" : ` ${window.location.origin}`;
    const text = `My humor profile from The Humor Study: ${profile.name}. ${profile.summary}${
      origin ? ` Find yours at${origin}` : ""
    }`;

    try {
      if (!navigator.clipboard?.writeText) throw new Error("No clipboard here.");
      await navigator.clipboard.writeText(text);
      setCardStatus("Summary copied.");
    } catch {
      setCardStatus("This browser would not let us copy it. You can select the text above instead.");
    }
  }

  return (
    <div className="flex h-full min-h-0 w-full max-w-xl flex-1 self-stretch items-stretch sm:max-w-2xl">
      <div className="glass-panel flex h-full min-h-0 w-full flex-1 flex-col overflow-hidden rounded-[28px] border border-[var(--panel-border)] bg-[var(--vote-panel-surface)] p-5 text-left text-[var(--foreground)] shadow-[var(--vote-panel-shadow)] sm:p-7">
        <div
          id="completion-stats-scroll-region"
          data-native-scroll-region="true"
          ref={statsRef}
          tabIndex={0}
          aria-label="Study stats"
          className="min-h-0 flex-1 overflow-y-auto overscroll-contain pr-1 pb-2 [-webkit-overflow-scrolling:touch] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent-strong)]"
        >
          <p className="text-[11px] font-semibold uppercase tracking-[0.24em] text-[var(--soft)]">Study Completed</p>
          {stats && profile ? (
            <>
              <p className="mt-2 text-sm leading-6 text-[var(--soft)]">Thank you for participating!</p>
              {/* The profile comes first because it is the answer to the
                  question a participant actually arrives with -- what did all
                  that say about me -- and the grid below is the evidence for
                  it rather than the headline. */}
              <section
                id="humor-profile"
                aria-labelledby="humor-profile-name"
                className="profile-reveal relative mt-4 overflow-hidden rounded-[24px] border border-[var(--panel-border)] bg-[var(--surface-muted)] p-5 sm:p-6"
              >
                <div aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden">
                  <div className="absolute -left-16 -top-16 h-48 w-48 rounded-full bg-amber-300/12 blur-3xl" />
                  <div className="absolute -right-12 bottom-0 h-40 w-40 rounded-full bg-yellow-200/10 blur-3xl" />
                </div>
                <div className="relative">
                  <p className="text-[11px] font-semibold uppercase tracking-[0.22em] text-[var(--soft)]">Your humor profile</p>
                  <h1
                    id="humor-profile-name"
                    className="mt-2 text-[clamp(1.9rem,9vw,3rem)] font-black uppercase leading-[0.95] tracking-[0.02em] text-[var(--accent)] sm:text-5xl"
                  >
                    {profile.name}
                  </h1>
                  {/* The name is a restatement of the counts, so the counts
                      are said in the same breath. Nothing here is a guess the
                      participant cannot check against the grid below. */}
                  <p
                    className="profile-reveal mt-4 text-sm leading-6 text-[var(--foreground)]/92 sm:text-base"
                    style={{ animationDelay: "120ms" }}
                  >
                    {profile.summary}
                  </p>
                  {profile.paceLine ? (
                    <p
                      className="profile-reveal mt-2 text-sm leading-6 text-[var(--soft)] sm:text-base"
                      style={{ animationDelay: "200ms" }}
                    >
                      {profile.paceLine}
                    </p>
                  ) : null}
                  <div
                    id="humor-profile-meter"
                    role="progressbar"
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-valuenow={likedShare}
                    aria-valuetext={`You liked ${likedShare}% of the captions you saw`}
                    className="mt-5"
                  >
                    <div className="flex items-end justify-between text-[10px] font-semibold uppercase tracking-[0.16em] text-[var(--soft)]">
                      <span>Liked none</span>
                      <span>Liked every one</span>
                    </div>
                    <div aria-hidden className="mt-1.5 h-2.5 w-full overflow-hidden rounded-full bg-[var(--progress-track)]">
                      <div
                        className="progress-fill-grow h-full rounded-full bg-[var(--accent)]"
                        style={{ width: `${likedShare}%` }}
                      />
                    </div>
                  </div>
                </div>
              </section>

              {/* The counts cover the whole study, not the last sitting, so the
                  screen says so instead of leaving the reader to guess. */}
              {typeof stats.sessionCount === "number" && stats.sessionCount > 0 ? (
                <p id="completion-session-scope" className="mt-5 text-sm font-semibold leading-6 text-[var(--foreground)]">
                  {stats.sessionCount === 1
                    ? "Across 1 session"
                    : `Across ${stats.sessionCount.toLocaleString("en-US")} sessions`}
                </p>
              ) : null}
              <h2 className="mt-5 text-[11px] font-semibold uppercase tracking-[0.22em] text-[var(--soft)]">Study Stats</h2>
              {/* A definition list, so a screen reader reads each number
                  together with the thing it counts rather than as a run of
                  loose headings and figures. Counts come before timings
                  because they are what a participant came to see. */}
              <dl className="mt-3 grid gap-3 sm:grid-cols-2">
                <StatCard label="Captions seen" value={stats.viewedCount.toLocaleString("en-US")} />
                <StatCard label="Captions you liked" value={stats.likedCount.toLocaleString("en-US")} />
                <StatCard label="Percent you liked" value={`${likedShare}%`} />
                <StatCard label="Typical time before a like" value={medianLikeLabel} />
                <StatCard label="Typical time before moving on" value={formatStudyDuration(stats.medianNavigationTimeMs)} />
              </dl>
              <p className="mt-4 text-xs leading-5 text-[var(--muted)]">
                &ldquo;Typical&rdquo; is the middle of your times, so one long
                pause does not move it. Times are measured only while a caption
                is on your screen, so breaks between sessions are not counted.
              </p>
              {/* Finishing used to leave nothing behind: a screen of numbers
                  behind a sign-in is not something you can show anyone. The
                  card is drawn on the device, so sharing is the
                  participant's decision and nothing is uploaded to do it. */}
              <div id="humor-profile-share" className="mt-5 border-t border-[var(--panel-border)] pt-4">
                <p className="text-sm leading-6 text-[var(--soft)]">
                  Keep your profile, or send it to whoever you argue about comedy with.
                </p>
                <div className="mt-3 flex flex-col gap-2 sm:flex-row">
                  <button
                    type="button"
                    onClick={handleSaveCard}
                    disabled={cardBusy}
                    className="inline-flex flex-1 items-center justify-center rounded-xl border border-[var(--accent)] px-4 py-2.5 text-sm font-semibold text-[var(--foreground)] transition hover:bg-[var(--surface-muted)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent-strong)] disabled:cursor-wait disabled:opacity-60"
                  >
                    {cardBusy ? "Making your card…" : "Save your card"}
                  </button>
                  <button
                    type="button"
                    onClick={handleCopySummary}
                    className="inline-flex flex-1 items-center justify-center rounded-xl border border-[var(--panel-border)] px-4 py-2.5 text-sm font-semibold text-[var(--foreground)] transition hover:bg-[var(--surface-muted)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent-strong)]"
                  >
                    Copy summary
                  </button>
                </div>
                <p role="status" aria-live="polite" className="mt-2 min-h-5 text-xs leading-5 text-[var(--muted)]">
                  {cardStatus}
                </p>
              </div>
            </>
          ) : (
            <>
              <h1 className="mt-3 text-3xl font-black uppercase tracking-[0.06em] text-[var(--foreground)] sm:text-4xl">Study Stats</h1>
              <p className="mt-3 text-sm leading-6 text-[var(--soft)] sm:text-base">Thank you for participating!</p>
              <p role="status" className="mt-6 text-sm text-[var(--muted)]">Stats weren&apos;t saved for this completed study.</p>
            </>
          )}
        </div>
        <div className="shrink-0 pt-4">
          <Link href="/" className="inline-flex w-full justify-center rounded-xl bg-[var(--accent)] px-5 py-3 text-sm font-semibold text-[var(--accent-contrast)]">
            Back to studies
          </Link>
        </div>
      </div>
    </div>
  );
}

function StatCard({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-2xl border border-[var(--panel-border)] bg-[var(--surface-muted)] px-4 py-4 shadow-inner">
      <dt className="text-[11px] font-semibold uppercase tracking-[0.18em] text-[var(--soft)]">{label}</dt>
      <dd className="mt-2 text-2xl font-bold leading-none text-[var(--foreground)] sm:text-[28px]">{value}</dd>
    </div>
  );
}

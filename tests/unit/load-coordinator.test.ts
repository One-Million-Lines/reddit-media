import { describe, it, expect, vi } from "vitest";
import {
  LoadCoordinator,
  type LoadCoordinatorConfig,
  type LoadState,
} from "../../src/content/feed/load-coordinator.js";
import { PostStore } from "../../src/content/feed/post-store.js";
import { CleanupRegistry } from "../../src/content/shared/cleanup.js";
import type { NormalizedPost } from "../../src/content/feed/types.js";

const FAST: LoadCoordinatorConfig = {
  quiescenceMs: 5,
  attemptTimeoutMs: 60,
  maxRetriesWithoutProgress: 3,
  pollIntervalMs: 5,
};

function makePost(key: string): NormalizedPost {
  return {
    key,
    permalink: `https://www.reddit.com/r/x/comments/${key}/t`,
    title: "t",
    isNsfw: false,
    isSpoiler: false,
    isPromoted: false,
    media: [{ id: "m", kind: "image", url: "https://i.redd.it/a.jpg", playable: true }],
    extractionCompleteness: "complete",
    sourceIndex: 0,
    firstSeenAt: 1,
  };
}

describe("LoadCoordinator", () => {
  it("reports progress when a new post arrives after scrolling", async () => {
    const store = new PostStore();
    const cleanup = new CleanupRegistry();
    let n = 0;
    const states: LoadState[] = [];
    const coord = new LoadCoordinator(
      {
        store,
        cleanup,
        scrollUnderlyingToBottom: () => store.ingest([makePost(`p${n++}`)]),
        getDocumentHeight: () => 1000,
        onStateChange: (s) => states.push(s),
      },
      FAST,
    );
    const outcome = await coord.requestMore();
    expect(outcome).toBe("progress");
    expect(coord.getState()).toBe("idle");
    expect(states).toContain("waiting-for-reddit");
    cleanup.dispose();
  });

  it("is single-flight: concurrent calls return busy", async () => {
    const store = new PostStore();
    const cleanup = new CleanupRegistry();
    const coord = new LoadCoordinator(
      {
        store,
        cleanup,
        scrollUnderlyingToBottom: () => store.ingest([makePost("a")]),
        getDocumentHeight: () => 1000,
      },
      FAST,
    );
    const first = coord.requestMore();
    const second = await coord.requestMore();
    expect(second).toBe("busy");
    await first;
    cleanup.dispose();
  });

  it("exhausts after repeated no-progress attempts", async () => {
    const store = new PostStore();
    const cleanup = new CleanupRegistry();
    const coord = new LoadCoordinator(
      {
        store,
        cleanup,
        scrollUnderlyingToBottom: () => {
          /* no new content */
        },
        getDocumentHeight: () => 1000, // constant height => no progress
      },
      FAST,
    );
    let outcome = await coord.requestMore();
    expect(outcome).toBe("no-progress");
    outcome = await coord.requestMore();
    expect(outcome).toBe("no-progress");
    outcome = await coord.requestMore();
    expect(outcome).toBe("exhausted");
    expect(coord.getState()).toBe("exhausted");
    // Further calls short-circuit.
    expect(await coord.requestMore()).toBe("exhausted");
    cleanup.dispose();
  });

  it("returns capped when the store is full", async () => {
    const store = new PostStore(1);
    store.ingest([makePost("only")]);
    const cleanup = new CleanupRegistry();
    const coord = new LoadCoordinator(
      {
        store,
        cleanup,
        scrollUnderlyingToBottom: () => undefined,
        getDocumentHeight: () => 1000,
      },
      FAST,
    );
    expect(await coord.requestMore()).toBe("capped");
    expect(coord.getState()).toBe("exhausted");
    cleanup.dispose();
  });

  it("clicks a native continuation control when available", async () => {
    const store = new PostStore();
    const cleanup = new CleanupRegistry();
    const click = vi.fn(() => store.ingest([makePost("viaButton")]));
    const control = { click } as unknown as HTMLElement;
    const coord = new LoadCoordinator(
      {
        store,
        cleanup,
        scrollUnderlyingToBottom: () => {
          throw new Error("should not scroll when control exists");
        },
        getDocumentHeight: () => 1000,
        findContinuationControl: () => control,
      },
      FAST,
    );
    const outcome = await coord.requestMore();
    expect(click).toHaveBeenCalledOnce();
    expect(outcome).toBe("progress");
    cleanup.dispose();
  });

  it("stops cleanly and refuses further loads", async () => {
    const store = new PostStore();
    const cleanup = new CleanupRegistry();
    const coord = new LoadCoordinator(
      {
        store,
        cleanup,
        scrollUnderlyingToBottom: () => undefined,
        getDocumentHeight: () => 1000,
      },
      FAST,
    );
    coord.stop();
    expect(await coord.requestMore()).toBe("stopped");
    cleanup.dispose();
  });
});

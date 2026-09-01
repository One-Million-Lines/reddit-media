/**
 * Local, privacy-preserving review prompt.
 *
 * A usage counter is incremented locally each time the gallery opens
 * successfully. Once it reaches a threshold, a self-contained rating widget is
 * shown once. Choosing 4–5 stars opens the Chrome Web Store review page; 1–3
 * stars reveals a comment box posted to the same feedback endpoint as the About
 * panel, tagged with the star count. Nothing is tracked remotely.
 */
import { APP_VERSION } from "../../version.js";

const FEEDBACK_API_URL = "https://api.onemillionlines.com/api/extension-feedback";
const EXTENSION_ID = "reddit-media-gallery";
/** Replace REPLACE_WITH_EXTENSION_ID with the published Chrome Web Store id. */
const CHROME_STORE_REVIEW_URL =
  "https://chromewebstore.google.com/detail/jbilmgcmmogcafmcfcbdgkoaahkocaie/reviews";
const PROMPT_AFTER_USES = 3;

const USAGE_KEY = "rmg.review.usageCount";
const STATE_KEY = "rmg.review.state";
const WIDGET_ID = "rmg-review-widget";

type ReviewState = "pending" | "dismissed" | "done";

function hasStorage(): boolean {
  return typeof chrome !== "undefined" && !!chrome.storage && !!chrome.storage.local;
}

async function get<T>(key: string): Promise<T | undefined> {
  if (!hasStorage()) return undefined;
  try {
    const res = await chrome.storage.local.get(key);
    return res[key] as T | undefined;
  } catch {
    return undefined;
  }
}

async function set(key: string, value: unknown): Promise<void> {
  if (!hasStorage()) return;
  try {
    await chrome.storage.local.set({ [key]: value });
  } catch {
    /* best effort */
  }
}

/** Increment the local usage counter and return the new total. */
export async function recordUsage(): Promise<number> {
  const current = (await get<number>(USAGE_KEY)) ?? 0;
  const next = current + 1;
  await set(USAGE_KEY, next);
  return next;
}

async function shouldPrompt(): Promise<boolean> {
  const state = (await get<ReviewState>(STATE_KEY)) ?? "pending";
  if (state !== "pending") return false;
  const uses = (await get<number>(USAGE_KEY)) ?? 0;
  return uses >= PROMPT_AFTER_USES;
}

async function submitRating(stars: number, comment: string): Promise<void> {
  await fetch(FEEDBACK_API_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      extension: EXTENSION_ID,
      version: APP_VERSION,
      type: "review",
      stars,
      description: comment,
      timestamp: new Date().toISOString(),
    }),
  });
}

/** Mount the review widget if the usage threshold has been reached (once). */
export async function maybeMountReviewWidget(): Promise<void> {
  if (!(await shouldPrompt())) return;
  if (document.getElementById(WIDGET_ID)) return;
  mountReviewWidget();
}

function mountReviewWidget(): void {
  const host = document.createElement("div");
  host.id = WIDGET_ID;
  const shadow = host.attachShadow({ mode: "open" });

  const style = document.createElement("style");
  style.textContent = CSS;
  shadow.appendChild(style);

  const card = document.createElement("div");
  card.className = "card";
  card.setAttribute("role", "dialog");
  card.setAttribute("aria-label", "Leave a review");
  card.innerHTML = TEMPLATE;
  shadow.appendChild(card);
  (document.documentElement || document.body).appendChild(host);

  const close = () => host.remove();
  const dismiss = () => {
    void set(STATE_KEY, "dismissed");
    close();
  };

  card.querySelector<HTMLButtonElement>(".close")?.addEventListener("click", dismiss);

  const lowSection = card.querySelector<HTMLDivElement>(".low")!;
  const thanks = card.querySelector<HTMLDivElement>(".thanks")!;
  const starsRow = card.querySelector<HTMLDivElement>(".stars")!;
  const comment = card.querySelector<HTMLTextAreaElement>(".comment")!;
  const submitBtn = card.querySelector<HTMLButtonElement>(".submit")!;
  const intro = card.querySelector<HTMLParagraphElement>(".q")!;
  let chosen = 0;

  const paintStars = (upTo: number) => {
    starsRow.querySelectorAll<HTMLButtonElement>(".star").forEach((btn, i) => {
      btn.classList.toggle("on", i < upTo);
    });
  };

  starsRow.querySelectorAll<HTMLButtonElement>(".star").forEach((btn, i) => {
    const value = i + 1;
    btn.addEventListener("mouseenter", () => paintStars(value));
    btn.addEventListener("mouseleave", () => paintStars(chosen));
    btn.addEventListener("click", () => {
      chosen = value;
      paintStars(value);
      if (value >= 4) {
        void set(STATE_KEY, "done");
        window.open(CHROME_STORE_REVIEW_URL, "_blank", "noopener");
        close();
      } else {
        intro.textContent = "Sorry to hear that — what could we improve?";
        lowSection.hidden = false;
        comment.focus();
      }
    });
  });

  submitBtn.addEventListener("click", () => {
    submitBtn.disabled = true;
    void submitRating(chosen, comment.value.trim())
      .catch(() => undefined)
      .finally(() => {
        void set(STATE_KEY, "done");
        lowSection.hidden = true;
        starsRow.hidden = true;
        intro.hidden = true;
        thanks.hidden = false;
        setTimeout(close, 2200);
      });
  });
}

const TEMPLATE = `
  <button class="close" type="button" aria-label="Dismiss">×</button>
  <p class="q">Enjoying Media Gallery? Rate your experience</p>
  <div class="stars" role="radiogroup" aria-label="Rating">
    <button class="star" type="button" aria-label="1 star">★</button>
    <button class="star" type="button" aria-label="2 stars">★</button>
    <button class="star" type="button" aria-label="3 stars">★</button>
    <button class="star" type="button" aria-label="4 stars">★</button>
    <button class="star" type="button" aria-label="5 stars">★</button>
  </div>
  <div class="low" hidden>
    <textarea class="comment" rows="3" placeholder="Tell us how we can improve…" maxlength="2000"></textarea>
    <button class="submit" type="button">Send feedback</button>
  </div>
  <div class="thanks" hidden>Thanks for helping us improve! 🙌</div>
`;

const CSS = `
  :host { all: initial; }
  .card {
    position: fixed; z-index: 2147483647; right: 20px; bottom: 20px;
    width: 320px; max-width: calc(100vw - 40px);
    font: 14px/1.45 -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
    color: #e5e7eb; background: #161b26;
    border: 1px solid rgba(255,255,255,0.12); border-radius: 14px;
    padding: 16px 18px; box-shadow: 0 18px 50px rgba(0,0,0,0.5);
  }
  .close {
    position: absolute; top: 8px; right: 10px; cursor: pointer;
    background: none; border: none; color: #9aa4b2; font-size: 18px; line-height: 1;
    padding: 2px 6px; border-radius: 6px;
  }
  .close:hover { background: rgba(255,255,255,0.08); color: #fff; }
  .q { margin: 2px 24px 12px 0; font-weight: 600; }
  .stars { display: flex; gap: 4px; }
  .star {
    cursor: pointer; background: none; border: none; padding: 2px;
    font-size: 28px; line-height: 1; color: #3b4353; transition: color .12s ease;
  }
  .star:hover, .star.on { color: #fbbf24; }
  .low { margin-top: 12px; }
  .comment {
    width: 100%; box-sizing: border-box; resize: vertical;
    background: #0f1420; color: #e5e7eb; border: 1px solid rgba(255,255,255,0.14);
    border-radius: 8px; padding: 8px 10px; font: inherit; min-height: 64px;
  }
  .comment:focus { outline: 2px solid #ff4500; outline-offset: 1px; }
  .submit {
    margin-top: 8px; cursor: pointer; font: inherit; font-weight: 600;
    background: #ff4500; color: #fff; border: none; border-radius: 8px; padding: 8px 14px;
  }
  .submit:hover { background: #e03d00; }
  .submit:disabled { opacity: 0.6; cursor: default; }
  .thanks { margin-top: 4px; color: #34d399; font-weight: 600; }
`;

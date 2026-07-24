import { describe, it, expect } from "vitest";
import { buildEmbedInfo, imgurDirectVideo } from "../../src/content/reddit/embed-url.js";

describe("buildEmbedInfo", () => {
  it("builds a YouTube-nocookie embed from watch URL", () => {
    const info = buildEmbedInfo("https://www.youtube.com/watch?v=dQw4w9WgXcQ");
    expect(info).not.toBeUndefined();
    expect(info!.iframeUrl).toContain("youtube-nocookie.com/embed/dQw4w9WgXcQ");
    expect(info!.aspectRatio).toBe("16 / 9");
  });

  it("builds a YouTube embed from short youtu.be URL", () => {
    const info = buildEmbedInfo("https://youtu.be/dQw4w9WgXcQ");
    expect(info!.iframeUrl).toContain("youtube-nocookie.com/embed/dQw4w9WgXcQ");
  });

  it("builds a Vimeo embed", () => {
    const info = buildEmbedInfo("https://vimeo.com/123456789");
    expect(info!.iframeUrl).toContain("player.vimeo.com/video/123456789");
  });

  it("builds a Streamable embed", () => {
    const info = buildEmbedInfo("https://streamable.com/abcde");
    expect(info!.iframeUrl).toContain("streamable.com/e/abcde");
  });

  it("builds a Redgifs iframe embed", () => {
    const info = buildEmbedInfo("https://www.redgifs.com/watch/someslug");
    expect(info!.iframeUrl).toContain("redgifs.com/ifr/someslug");
  });

  it("returns undefined for non-video hosts", () => {
    expect(buildEmbedInfo("https://www.reddit.com/r/pics")).toBeUndefined();
    expect(buildEmbedInfo("https://example.com/page")).toBeUndefined();
  });

  it("returns undefined for http", () => {
    expect(buildEmbedInfo("http://youtube.com/watch?v=abc")).toBeUndefined();
  });

  it("returns undefined for YouTube URLs without a valid video id", () => {
    expect(buildEmbedInfo("https://www.youtube.com/channel/UC123")).toBeUndefined();
    expect(buildEmbedInfo("https://www.youtube.com/watch?v=")).toBeUndefined();
  });
});

describe("imgurDirectVideo", () => {
  it("converts .gifv to .mp4", () => {
    expect(imgurDirectVideo("https://i.imgur.com/AbCdEf.gifv")).toBe(
      "https://i.imgur.com/AbCdEf.mp4",
    );
  });

  it("converts .gif to .mp4", () => {
    expect(imgurDirectVideo("https://i.imgur.com/AbCdEf.gif")).toBe(
      "https://i.imgur.com/AbCdEf.mp4",
    );
  });

  it("keeps .mp4 as-is", () => {
    expect(imgurDirectVideo("https://i.imgur.com/AbCdEf.mp4")).toBe(
      "https://i.imgur.com/AbCdEf.mp4",
    );
  });

  it("returns undefined for non-imgur URLs", () => {
    expect(imgurDirectVideo("https://i.redd.it/AbCdEf.gif")).toBeUndefined();
  });
});

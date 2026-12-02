import test from "node:test";
import assert from "node:assert/strict";
import { logoEllenoriz } from "./logoCheck.js";

const KEP = {
  png: "iVBORw0KGgoAAAANSUhEUgAAAAgAAAAGCAIAAABxZ0isAAAAFElEQVR4nGOssBFhwAaYsIrSSQIAeB4A1NgDRYYAAAAASUVORK5CYII=",
  jpeg: "/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/2wBDAQkJCQwLDBgNDRgyIRwhMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjL/wAARCAAGAAgDASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/8QAHwEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREAAgECBAQDBAcFBAQAAQJ3AAECAxEEBSExBhJBUQdhcRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4uPk5ebn6Onq8vP09fb3+Pn6/9oADAMBAAIRAxEAPwDiKKKK8Q90/9k=",
  webp: "UklGRjgAAABXRUJQVlA4ICwAAADQAQCdASoIAAYAAUAmJaACdLoB+AADsAD+9Bi3/hV8bkLW//iGej1MYAAAAA==",
  webpl: "UklGRiIAAABXRUJQVlA4TBYAAAAvB0ABAAdQnuKVov8BgCD8b5uI6H8I",
  pngBig: "iVBORw0KGgoAAAANSUhEUgAAAlgAAAAKCAIAAADn3bdeAAAARUlEQVR4nO3VQQEAEADAQGQQRzDxxfDYXYL9Nu/ZAwCq1u8AAPjJCAFIM0IA0owQgDQjBCDNCAFIM0IA0owQgDQjBGCUPf5ZANztM5+QAAAAAElFTkSuQmCC",
  webpBig: "UklGRm4AAABXRUJQVlA4IGIAAADwBwCdASq8AhQAPm02mUmkIqKhIGgAgA2JaW7hdflwAADuh1VJsmIdVSbJiHVUmyYh1VJsmIdVSbJiHVUmyYh1VJsmIdVSa6AA/v8s/f/+tt383vA//ztbDEE8AAAAAAAAAA==",
};
const url = (mime: string, b64: string) => `data:image/${mime};base64,${b64}`;

test("valódi PNG, JPEG és WebP (veszteséges és veszteségmentes) elfogadva, méretekkel", () => {
  for (const [mime, kulcs] of [["png", "png"], ["jpeg", "jpeg"], ["webp", "webp"], ["webp", "webpl"]] as const) {
    const e = logoEllenoriz(url(mime, KEP[kulcs]));
    assert.ok(e.ok, `${kulcs} elutasítva`);
    if (e.ok) assert.deepEqual([e.szelesseg, e.magassag], [8, 6]);
  }
});

test("SVG, HTML és egyéb MIME-típus elutasítva", () => {
  const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"/>').toString("base64");
  assert.equal(logoEllenoriz(`data:image/svg+xml;base64,${svg}`).ok, false);
  assert.equal(logoEllenoriz(`data:text/html;base64,${Buffer.from("<script>alert(1)</script>").toString("base64")}`).ok, false);
  assert.equal(logoEllenoriz("https://pelda.hu/logo.png").ok, false);
  assert.equal(logoEllenoriz("javascript:alert(1)").ok, false);
});

test("hamis MIME-típus (a tartalom nem egyezik) elutasítva", () => {
  assert.equal(logoEllenoriz(url("png", KEP.webp)).ok, false);
  assert.equal(logoEllenoriz(url("jpeg", KEP.png)).ok, false);
  assert.equal(logoEllenoriz(url("webp", Buffer.from("<script>alert(1)</script>").toString("base64"))).ok, false);
});

test("a WebP mögé fűzött tartalom (polyglot) elutasítva", () => {
  const bajt = Buffer.concat([Buffer.from(KEP.webp, "base64"), Buffer.from("<script>alert(1)</script>")]);
  assert.equal(logoEllenoriz(url("webp", bajt.toString("base64"))).ok, false);
});

test("túl nagy méretű (képpont) vagy túl hosszú kép elutasítva", () => {
  assert.equal(logoEllenoriz(url("png", KEP.pngBig)).ok, false);
  assert.equal(logoEllenoriz(url("webp", KEP.webpBig)).ok, false);
  assert.equal(logoEllenoriz(url("png", "A".repeat(100_001))).ok, false);
});

test("idézőjel, szóköz vagy sortörés a base64-ben elutasítva (HTML-beágyazás ellen)", () => {
  assert.equal(logoEllenoriz(url("png", KEP.png + '"onerror="alert(1)')).ok, false);
  assert.equal(logoEllenoriz(url("png", KEP.png + "\n")).ok, false);
});

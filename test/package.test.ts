import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import { loadSkillsFromDir } from "@earendil-works/pi-coding-agent";

const root = dirname(dirname(fileURLToPath(import.meta.url)));

test("sprite-dev distinguishes provisioning from connecting and preserves the request", async () => {
  const { loadPromptTemplates, expandPromptTemplate } = await import(
    new URL("./core/prompt-templates.js", import.meta.resolve("@earendil-works/pi-coding-agent")).href
  );
  const { templates, diagnostics } = loadPromptTemplates({
    cwd: root, agentDir: root, promptPaths: [join(root, "prompts")], includeDefaults: false,
  });
  assert.deepEqual(diagnostics, []);
  const prompt = expandPromptTemplate("/sprite-dev create new app-test", templates);
  assert.match(prompt, /create new app-test/);
  assert.match(prompt, /New Sprite:.*action: "create"/);
  assert.match(prompt, /Existing Sprite:.*action: "select"/);
  for (const text of [prompt, expandPromptTemplate("/sprite-experiment try it", templates)]) {
    assert.ok(text.includes("`/.sprite/bin/sprite-env` locally"));
    assert.doesNotMatch(text, /`sprite-env\b/);
  }
});

test("package manifest exposes only resources that exist", () => {
  const manifest = JSON.parse(readFileSync(join(root, "package.json"), "utf8")) as {
    name: string;
    keywords: string[];
    publishConfig?: { access?: string };
    pi: { extensions: string[]; skills: string[]; prompts: string[] };
  };
  assert.equal(manifest.name, "@flydotio/pi-sprites");
  assert.equal(manifest.publishConfig?.access, "public");
  assert.ok(manifest.keywords.includes("pi-package"));
  for (const extension of manifest.pi.extensions) assert.ok(existsSync(join(root, extension)), extension);
  for (const directory of [...manifest.pi.skills, ...manifest.pi.prompts]) assert.ok(existsSync(join(root, directory)), directory);
});

test("Pi discovers all packaged skills without diagnostics", () => {
  const { skills, diagnostics } = loadSkillsFromDir({ dir: join(root, "skills"), source: "package" });
  assert.deepEqual(diagnostics, []);
  assert.deepEqual(skills.map(({ name }) => name).sort(), [
    "sprite-api-gateway", "sprite-ci", "sprite-rpc-host", "sprite-workers", "sprites",
  ]);
});

import "dotenv/config";
import express from "express";
import { createClient } from "@supabase/supabase-js";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { deflateSync } from "node:zlib";
import crypto from "node:crypto";

const app = express();
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT || 8787);
const allowedPanels = new Set([1, 2, 3, 4, 5, 6, 7, 8, 9, 12]);
const allowedProviders = new Set(["openai", "venice", "replicate"]);

app.use(express.json({ limit: "25mb" }));


const adminEmails = (process.env.COMIC_CREATOR_ADMIN_EMAILS || "").split(",").map(v => v.trim().toLowerCase()).filter(Boolean);
function encryptSettings(value) {
  const secret = process.env.COMIC_CREATOR_SETTINGS_ENCRYPTION_KEY;
  if (!secret) throw new Error("Server settings encryption is not configured.");
  const key = crypto.createHash("sha256").update(secret).digest();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  const encrypted = Buffer.concat([cipher.update(JSON.stringify(value), "utf8"), cipher.final()]);
  return { v: 1, iv: iv.toString("base64"), tag: cipher.getAuthTag().toString("base64"), data: encrypted.toString("base64") };
}
function decryptSettings(value) {
  if (!value?.data) return {};
  const secret = process.env.COMIC_CREATOR_SETTINGS_ENCRYPTION_KEY;
  if (!secret) throw new Error("Server settings encryption is not configured.");
  const key = crypto.createHash("sha256").update(secret).digest();
  const decipher = crypto.createDecipheriv("aes-256-gcm", key, Buffer.from(value.iv, "base64"));
  decipher.setAuthTag(Buffer.from(value.tag, "base64"));
  return JSON.parse(Buffer.concat([decipher.update(Buffer.from(value.data, "base64")), decipher.final()]).toString("utf8"));
}
async function getUserSettings(client, userId) {
  const { data, error } = await client.from("private_app_settings").select("encrypted_settings").eq("user_id", userId).maybeSingle();
  if (error) throw error;
  return decryptSettings(data?.encrypted_settings);
}
async function attachProviderSettings(req, res, next) {
  try {
    req.providerSettings = await getUserSettings(req.userSupabase, req.user.id);
    next();
  } catch (error) {
    console.error("[provider-settings]", error);
    res.status(503).json({ error: "Could not load your private provider settings." });
  }
}
function requireAdmin(req, res, next) {
  const email = String(req.user?.email || "").toLowerCase();
  if (!email || !adminEmails.includes(email)) return res.status(403).json({ error: "Control Room access is restricted to the configured administrator." });
  next();
}

function clip(value, max) {
  return String(value ?? "").trim().slice(0, max);
}

function adaptivePanelComposition(panels) {
  const plans = {
    1: "ONE full-page splash panel, edge-to-edge artwork, no internal gutters.",
    2: "ONE dominant full-width upper panel (about 60% page height) and ONE shorter cinematic lower panel.",
    3: "ONE large full-width establishing/hero panel across the top (about 45%); TWO contrasting panels side-by-side below.",
    4: "ONE wide dominant top panel (about 34%); TWO unequal middle panels; ONE wide dramatic closing panel across the bottom.",
    5: "ONE wide hero panel at top; TWO unequal panels in the middle row; TWO lower panels with different widths for reaction and payoff.",
    6: "ONE wide opening panel; TWO middle panels side-by-side; TWO lower panels with an asymmetrical split; ONE wide closing strip. Vary heights to pace the action.",
    7: "ONE wide opening panel; TWO middle panels; TWO dynamic angled action/reaction panels; TWO lower panels, with the final panel visually emphasized.",
    8: "ONE large full-width opening panel; TWO unequal middle panels; THREE varied action/reaction panels in the lower-middle section; TWO bottom panels for a close-up and emotional payoff. Exactly eight bordered panels, with a clear reading path.",
    9: "ONE wide opening panel; TWO unequal panels beneath; THREE varied panels in the central action row; TWO lower reaction panels; ONE wide final payoff panel.",
    12: "ONE wide opening panel; THREE varied panels in the next row; THREE varied action/reaction panels in the middle; THREE narrower cinematic beats in the next row; TWO wider closing panels. Use varied widths/heights and occasional diagonal gutters, never a uniform grid."
  };
  return plans[panels] || "Use a varied, asymmetrical editorial composition with one dominant hero panel, varied supporting panels and a clear final beat.";
}

function buildComicPrompt(config, maxLength = 30000) {
  const panels = allowedPanels.has(Number(config.panels)) ? Number(config.panels) : 4;
  const dialogue = config.dialogue === "No Text"
    ? "No speech bubbles, captions or written text."
    : "Use legible speech bubbles and narration only where selected; assign every line to the correct character and spell it correctly.";
  const prompt = [
    "NON-NEGOTIABLE OUTPUT CONTRACT: Create exactly ONE finished comic page as ONE raster image from ONE image-generation call. The image itself must contain all " + panels + " panels. Never make one image per panel, never call the image generator in a loop, never create alternative outputs, and never stitch, collage, composite or assemble separately generated panel images. Return exactly one final image file.",
    "PANEL COUNT: Show EXACTLY " + panels + " distinct comic panels, no more and no less. Count the complete bordered regions. Do not add inset panels or split a panel unless that split is included in the requested count. Keep gutters/borders clean and reading order immediately obvious.",
    "ADAPTIVE PAGE COMPOSITION: " + adaptivePanelComposition(panels),
    "REFERENCE COMPOSITION LANGUAGE: Use a portrait comic-page canvas inspired by the supplied example: a large cinematic opening panel, varied asymmetrical panel widths and heights, selective diagonal/slanted gutters for dramatic beats, close-up reaction inserts, and a strong bottom/last-panel emotional payoff. The layout must reflow intelligently for the selected panel count rather than stretching one fixed template. Avoid a regular spreadsheet grid unless the user explicitly selects Classic Grid.",
    "PANEL GEOMETRY: Allocate more area to important story beats; use wide establishing panels, medium action panels, tight facial/emotional close-ups and reaction panels. Keep every panel fully inside the page with visible gutters. Never crop a panel off the canvas. Preserve an obvious top-to-bottom, left-to-right reading path.",
    "Art style preset: " + clip(config.style, 110) + ".",
    "Art tradition: " + clip(config.artTradition, 80) + ". Rendering technique: " + clip(config.renderingTechnique, 90) + ". Visual treatment: " + clip(config.visualTreatment, 90) + ".",
    "Genre: " + clip(config.genre, 65) + (config.adultMode ? ". Adult subgenre: " + clip(config.adultSubgenre, 60) + "." : "."),
    "Layout preference: " + clip(config.layout, 65) + ". Apply the adaptive panel composition plan for the exact panel count while respecting this preference. Aspect ratio: " + clip(config.ratio, 25) + ".",
    "Mood: " + clip(config.mood, 35) + ". Colors: " + clip(config.color, 55) + ". Detail: " + clip(config.detail, 35) + ". Ending: " + clip(config.ending, 45) + ".",
    config.adultMode ? "Mature creative direction: " + clip(config.adultSubgenre, 60) + "; sensuality " + clip(config.sensuality, 20) + "; intimacy " + clip(config.intimacy, 120) + "; figure treatment " + clip(config.nudityTreatment, 120) + ". All depicted characters must be clearly adults and intimate activity must be consensual. Follow the selected provider model policy." : "",
    "Complete scene and story description: " + clip(config.scene, 9000),
    (config.identityLock !== false ? "STRICT CHARACTER IDENTITY LOCK (" + clip(config.identityPriority || "Strict identity lock", 40) + "): " : "Character continuity: ") + clip(config.characters, 2200),
    "Outfit continuity: " + clip(config.outfit, 1200),
    "Character reference assignment: " + (Array.isArray(config.referenceManifest) ? config.referenceManifest.slice(0,4).map((ref,index) => "Character reference " + (index + 1) + " = " + clip(ref.character, 30) + ", " + clip(ref.view, 40) + ", file " + clip(ref.name, 60)).join("; ") : "Use attached references in upload order.") + ". The reference order corresponds to the uploaded reference images, excluding any provider-created blank canvas. Preserve each person's own face; never swap, blend or average identities.",
    "Use cinematic pacing with varied wide, medium, close-up and reaction shots. Every panel advances the same story. Keep faces, body proportions, hairstyles, clothes, props, location and lighting consistent. Use clean gutters and professional composition. The layout is a single unified page design, not a collection of independent images.",
    dialogue,
    "FINAL OUTPUT CHECK: Render the entire page and all panels together inside this ONE image. Exactly one generation call, exactly one image output, exactly " + panels + " panels. No separate panel files, no extra pages, no alternatives, no thumbnails, no contact sheets and no post-generation stitching.",
    config.adultMode
      ? "All fictional characters must be clearly adults. Follow the image provider's own content policy."
      : "Follow the image provider's content policy. All characters must be clearly adults."
  ].join("\n\n");
  // The selected provider/model enforces its own prompt-character limit.
  return prompt.slice(0, maxLength);
}

function veniceSizeForRatio(ratio) {
  switch (ratio) {
    case "Landscape 16:9": return "1792x1024";
    case "Vertical 9:16": return "1024x1792";
    case "Square 1:1": return "1024x1024";
    case "Portrait 3:4": return "1024x1536";
    case "Portrait 2:3":
    case "Comic Page A4":
    default: return "1024x1536";
  }
}

function parseExtraInput() {
  try {
    const value = JSON.parse(process.env.REPLICATE_EXTRA_INPUT_JSON || "{}");
    return value && typeof value === "object" && !Array.isArray(value) ? value : {};
  } catch {
    throw new Error("REPLICATE_EXTRA_INPUT_JSON must contain a valid JSON object.");
  }
}

function imageFromReplicateOutput(output) {
  const first = Array.isArray(output) ? output[0] : output;
  if (!first) return null;
  if (typeof first === "string") return first;
  if (typeof first?.url === "string") return first.url;
  return null;
}


function createUserSupabaseClient(accessToken) {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) throw new Error("Supabase server configuration is missing.");
  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: "Bearer " + accessToken } }
  });
}

async function requireAuthenticatedUser(req, res, next) {
  try {
    const authorization = req.headers.authorization || "";
    const token = authorization.startsWith("Bearer ") ? authorization.slice(7).trim() : "";
    if (!token) return res.status(401).json({ error: "Sign in before using comic generation." });
    const client = createUserSupabaseClient(token);
    const { data, error } = await client.auth.getUser(token);
    if (error || !data?.user) return res.status(401).json({ error: "Your session has expired. Please sign in again." });
    req.user = data.user;
    req.userSupabase = client;
    const email = String(data.user.email || "").toLowerCase();
    const { data: access, error: accessError } = await client.from("app_access_users").select("enabled,role").eq("email", email).maybeSingle();
    if (accessError) throw accessError;
    if (!access?.enabled) return res.status(403).json({ error: "This account does not have access to Comic Creator Pro. Ask the administrator to enable it." });
    req.appAccess = access;
    next();
  } catch (error) {
    console.error("[auth-check]", error);
    res.status(503).json({ error: error.message || "Could not verify your session." });
  }
}

app.get("/api/auth/access", requireAuthenticatedUser, (req, res) => {
  res.json({ allowed: true, email: req.user.email, role: req.appAccess?.role || "user" });
});

function validateGenerationRequest(req, res, next) {
  const { provider, config = {} } = req.body || {};
  if (!allowedProviders.has(provider)) return res.status(400).json({ error: "Choose OpenAI, Venice or Replicate." });
  if (typeof config.scene !== "string" || !config.scene.trim()) {
    return res.status(400).json({ error: "Describe the comic scene before generating." });
  }
  if (!allowedPanels.has(Number(config.panels))) {
    return res.status(400).json({ error: "Choose a supported panel count." });
  }
  if (provider === "openai" && !(req.providerSettings?.OPENAI_API_KEY || process.env.OPENAI_API_KEY)) {
    return res.status(503).json({ error: "OpenAI API key is not configured yet. Add OPENAI_API_KEY in Vercel before generating." });
  }
  if (provider === "venice" && !(req.providerSettings?.VENICE_API_KEY || process.env.VENICE_API_KEY)) {
    return res.status(503).json({ error: "Venice API key is not configured yet." });
  }
  if (provider === "replicate" && !((req.providerSettings?.REPLICATE_API_TOKEN || process.env.REPLICATE_API_TOKEN) && (req.providerSettings?.REPLICATE_MODEL_OWNER || process.env.REPLICATE_MODEL_OWNER) && (req.providerSettings?.REPLICATE_MODEL_NAME || process.env.REPLICATE_MODEL_NAME))) {
    return res.status(503).json({ error: "Replicate API token and model settings are not configured yet." });
  }
  next();
}

function requireOpenAIConfigured(req, res, next) {
  if (!process.env.OPENAI_API_KEY) {
    return res.status(503).json({ error: "OpenAI API key is not configured yet. Add OPENAI_API_KEY in Vercel before refining." });
  }
  next();
}

async function enforceGenerationLimit(req, res, next) {
  try {
    const { data, error } = await req.userSupabase.rpc("reserve_generation");
    if (error) {
      console.error("[generation-quota]", error);
      return res.status(503).json({ error: "Could not verify your generation allowance. Please try again." });
    }
    if (!data?.allowed) {
      return res.status(429).json({
        error: "You've reached the current beta limit of 10 generated pages per hour. Please try again after the limit resets.",
        quota: data
      });
    }
    req.generationQuota = data;
    next();
  } catch (error) {
    console.error("[generation-quota]", error);
    res.status(503).json({ error: "Could not verify your generation allowance." });
  }
}

function openAiInputImages(referenceImages) {
  if (!Array.isArray(referenceImages)) return [];
  return referenceImages
    .filter(value => typeof value === "string" && /^data:image\/(png|jpeg|jpg|webp);base64,/i.test(value))
    .slice(0, 4)
    .map(imageUrl => ({ type: "input_image", image_url: imageUrl, detail: "auto" }));
}

async function generateWithOpenAI(prompt, config, previousResponseId = null, refinement = null, key = process.env.OPENAI_API_KEY, selectedModel = null) {
  if (!key) throw new Error("OPENAI_API_KEY is missing on the server. Add it in Vercel Environment Variables to enable OpenAI generation.");

  const inputContent = [];
  if (refinement) {
    inputContent.push({ type: "input_text", text: "Refine the previously generated comic page using this instruction. Preserve the established character identities, panel count and story continuity.\n\nRefinement: " + clip(refinement, 2000) });
  } else {
    inputContent.push({ type: "input_text", text: prompt });
    inputContent.push(...openAiInputImages(config.referenceImages));
  }

  const requestBody = {
    model: selectedModel || process.env.OPENAI_RESPONSE_MODEL || "gpt-5.5",
    input: [{ role: "user", content: inputContent }],
    tools: [{
      type: "image_generation",
      action: refinement ? "auto" : "generate"
    }],
    tool_choice: { type: "image_generation" },
    parallel_tool_calls: false,
    store: true
  };
  if (previousResponseId) requestBody.previous_response_id = previousResponseId;

  const response = await fetch("https://api.openai.com/v1/responses", {
    method: "POST",
    headers: { Authorization: "Bearer " + key, "Content-Type": "application/json" },
    body: JSON.stringify(requestBody)
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const message = data.error?.message || data.message || "OpenAI image generation failed (" + response.status + ").";
    throw new Error(message);
  }

  const imageCalls = (data.output || []).filter(item => item.type === "image_generation_call" && item.result);
  if (imageCalls.length !== 1) {
    throw new Error(data.output_text || "OpenAI must return exactly one complete comic-page image. Please retry.");
  }
  const imageCall = imageCalls[0];

  return {
    image: "data:image/png;base64," + imageCall.result,
    status: "succeeded",
    responseId: data.id,
    generationMode: "single-full-page",
    pageImageCount: 1
  };
}

function pngChunk(type, data) {
  const typeBuffer = Buffer.from(type);
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length, 0);
  const crcInput = Buffer.concat([typeBuffer, data]);
  let crc = 0xffffffff;
  for (const byte of crcInput) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit++) {
      crc = (crc >>> 1) ^ ((crc & 1) ? 0xedb88320 : 0);
    }
  }
  const checksum = Buffer.alloc(4);
  checksum.writeUInt32BE((crc ^ 0xffffffff) >>> 0, 0);
  return Buffer.concat([length, typeBuffer, data, checksum]);
}

function blankComicCanvas(ratio) {
  const dimensions = {
    "Landscape 16:9": [1152, 648],
    "Vertical 9:16": [648, 1152],
    "Square 1:1": [1024, 1024],
    "Portrait 3:4": [768, 1024],
    "Portrait 2:3": [768, 1152],
    "Comic Page A4": [768, 1152]
  };
  const [width, height] = dimensions[ratio] || dimensions["Portrait 2:3"];
  const rowBytes = width * 4 + 1;
  const raw = Buffer.alloc(rowBytes * height, 255);
  for (let y = 0; y < height; y++) raw[y * rowBytes] = 0;

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const png = Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    pngChunk("IHDR", ihdr),
    pngChunk("IDAT", deflateSync(raw)),
    pngChunk("IEND", Buffer.alloc(0))
  ]);
  return "data:image/png;base64," + png.toString("base64");
}

async function veniceMaxInputImages(key, modelId) {
  try {
    const response = await fetch("https://api.venice.ai/api/v1/models?type=inpaint", {
      headers: { Authorization: "Bearer " + key }
    });
    if (!response.ok) return 3;
    const payload = await response.json();
    const models = payload.data || payload.models || [];
    const match = models.find(item =>
      (item.id || item.model_id || item.modelId) === modelId
    );
    const value = Number(
      match?.model_spec?.constraints?.maxInputImages ??
      match?.constraints?.maxInputImages ??
      3
    );
    return Number.isFinite(value) && value >= 1 ? Math.min(value, 10) : 3;
  } catch {
    return 3;
  }
}

async function generateWithVenice(prompt, config, model, key = process.env.VENICE_API_KEY) {
  if (!key) throw new Error("VENICE_API_KEY is missing on the server.");

  const references = Array.isArray(config.referenceImages)
    ? config.referenceImages.filter(value =>
        typeof value === "string" &&
        (/^https:\/\//i.test(value) || /^data:image\/(png|jpeg|jpg|webp);base64,/i.test(value))
      ).slice(0, 4)
    : [];

  if (references.length) {
    const modelId = process.env.VENICE_REFERENCE_EDIT_MODEL || "qwen-edit";
    const maxImages = await veniceMaxInputImages(key, modelId);
    const selectedReferences = references.slice(0, Math.max(0, maxImages - 1));
    if (!selectedReferences.length) {
      throw new Error("The selected Venice edit model does not allow additional reference images.");
    }

    const referencePrompt = [
      "Create a complete, finished comic page from the supplied blank canvas. The blank canvas is only a page-sized starting surface, not a scene to preserve.",
      "Use every following character reference as identity guidance. The references are not panel backgrounds and must not be copied as photographs. Preserve each assigned person's face, facial geometry, hairstyle, skin tone, body proportions and distinguishing features. Never merge or swap identities.",
      "Render the entire requested comic page, with all panels, gutters, speech bubbles and narration in this single image.",
      prompt
    ].join("\n\n");

    const response = await fetch("https://api.venice.ai/api/v1/image/multi-edit", {
      method: "POST",
      headers: { Authorization: "Bearer " + key, "Content-Type": "application/json" },
      body: JSON.stringify({
        modelId,
        prompt: referencePrompt,
        images: [blankComicCanvas(config.ratio), ...selectedReferences],
        safe_mode: false,
        output_format: "png",
        enhance_prompt: false
      })
    });

    if (!response.ok) {
      const detail = await response.text();
      throw new Error("Venice reference-image generation failed (" + response.status + "): " + detail.slice(0, 1200));
    }
    if (response.headers.get("x-venice-is-content-violation") === "true") {
      throw new Error("Venice rejected this image request under the selected model's content policy.");
    }

    const contentType = response.headers.get("content-type") || "image/png";
    if (!contentType.startsWith("image/")) {
      throw new Error("Venice returned an unexpected response instead of an image.");
    }
    const bytes = Buffer.from(await response.arrayBuffer());
    return {
      image: "data:" + contentType + ";base64," + bytes.toString("base64"),
      blurred: response.headers.get("x-venice-is-blurred") === "true",
      status: "succeeded",
      generationMode: "single-full-page",
      pageImageCount: 1,
      referenceImagesUsed: selectedReferences.length,
      referenceModel: modelId
    };
  }

  const [width, height] = (function () {
    const dimensions = {
      "Landscape 16:9": [1152, 648],
      "Vertical 9:16": [648, 1152],
      "Square 1:1": [1024, 1024],
      "Portrait 3:4": [768, 1024],
      "Portrait 2:3": [768, 1152],
      "Comic Page A4": [768, 1152]
    };
    return dimensions[config.ratio] || dimensions["Portrait 2:3"];
  })();

  const response = await fetch("https://api.venice.ai/api/v1/image/generate", {
    method: "POST",
    headers: { Authorization: "Bearer " + key, "Content-Type": "application/json" },
    body: JSON.stringify({
      model: model || process.env.VENICE_IMAGE_MODEL || "z-image-turbo",
      prompt,
      width,
      height,
      variants: 1,
      format: "png",
      safe_mode: false,
      return_binary: true
    })
  });

  if (!response.ok) {
    const detail = await response.text();
    throw new Error("Venice image generation failed (" + response.status + "): " + detail.slice(0, 1200));
  }
  if (response.headers.get("x-venice-is-content-violation") === "true") {
    throw new Error("Venice rejected this image request under the selected model's content policy.");
  }

  const contentType = response.headers.get("content-type") || "image/png";
  const bytes = Buffer.from(await response.arrayBuffer());
  return {
    image: "data:" + contentType + ";base64," + bytes.toString("base64"),
    blurred: response.headers.get("x-venice-is-blurred") === "true",
    status: "succeeded",
    generationMode: "single-full-page",
    pageImageCount: 1,
    referenceImagesUsed: 0
  };
}

function replicateAspectRatio(ratio) {
  const ratios = {
    "Landscape 16:9": "16:9",
    "Vertical 9:16": "9:16",
    "Square 1:1": "1:1",
    "Portrait 3:4": "3:4",
    "Portrait 2:3": "2:3",
    "Comic Page A4": "2:3"
  };
  return ratios[ratio] || "2:3";
}

async function generateWithReplicate(prompt, config, settings = {}) {
  const token = settings.REPLICATE_API_TOKEN || process.env.REPLICATE_API_TOKEN;
  const owner = settings.REPLICATE_MODEL_OWNER || process.env.REPLICATE_MODEL_OWNER;
  const name = settings.REPLICATE_MODEL_NAME || process.env.REPLICATE_MODEL_NAME;
  const version = process.env.REPLICATE_MODEL_VERSION;
  if (!token || !owner || !name) {
    throw new Error("Set REPLICATE_API_TOKEN, REPLICATE_MODEL_OWNER and REPLICATE_MODEL_NAME on the server.");
  }

  const input = { ...parseExtraInput(), prompt };
  const references = Array.isArray(config.referenceImages)
    ? config.referenceImages.filter(value =>
        typeof value === "string" &&
        (/^https:\/\//i.test(value) || /^data:image\//i.test(value))
      ).slice(0, 10)
    : [];
  const referenceKey = process.env.REPLICATE_REFERENCE_INPUT_KEY || "input_images";
  if (references.length) input[referenceKey] = references;
  if (!input.aspect_ratio) input.aspect_ratio = replicateAspectRatio(config.ratio);

  // Most image models return one image by default. Set a model-specific
  // output-count key only when that model's schema explicitly requires it.
  const outputCountKey = process.env.REPLICATE_OUTPUT_COUNT_KEY;
  if (outputCountKey) input[outputCountKey] = 1;

  const url = version
    ? "https://api.replicate.com/v1/predictions"
    : "https://api.replicate.com/v1/models/" + encodeURIComponent(owner) + "/" + encodeURIComponent(name) + "/predictions";
  const body = version ? { version, input } : { input };
  const response = await fetch(url, {
    method: "POST",
    headers: { Authorization: "Bearer " + token, "Content-Type": "application/json", Prefer: "wait=1" },
    body: JSON.stringify(body)
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.detail || data.error || "Replicate could not start a prediction (" + response.status + ").");
  if (data.status === "succeeded") {
    const image = imageFromReplicateOutput(data.output);
    if (!image) throw new Error("Replicate completed without returning an image.");
    return { image, status: "succeeded", generationMode: "single-full-page", pageImageCount: 1 };
  }
  return { predictionId: data.id, status: data.status || "starting", generationMode: "single-full-page", pageImageCount: 1 };
}


app.get("/api/admin/settings", requireAuthenticatedUser, requireAdmin, async (req, res) => {
  try {
    const settings = await getUserSettings(req.userSupabase, req.user.id);
    res.json({ isAdmin: true, email: req.user.email, providers: {
      openai: Boolean(settings.OPENAI_API_KEY || process.env.OPENAI_API_KEY),
      venice: Boolean(settings.VENICE_API_KEY || process.env.VENICE_API_KEY),
      replicate: Boolean((settings.REPLICATE_API_TOKEN || process.env.REPLICATE_API_TOKEN) && (settings.REPLICATE_MODEL_OWNER || process.env.REPLICATE_MODEL_OWNER) && (settings.REPLICATE_MODEL_NAME || process.env.REPLICATE_MODEL_NAME))
    }, models: { replicateOwner: settings.REPLICATE_MODEL_OWNER || process.env.REPLICATE_MODEL_OWNER || "black-forest-labs", replicateName: settings.REPLICATE_MODEL_NAME || process.env.REPLICATE_MODEL_NAME || "flux-2-dev", openaiResponseModel: settings.OPENAI_RESPONSE_MODEL || process.env.OPENAI_RESPONSE_MODEL || "gpt-5.5", veniceImageModel: settings.VENICE_IMAGE_MODEL || process.env.VENICE_IMAGE_MODEL || "z-image-turbo" } });
  } catch (error) { res.status(503).json({ error: error.message || "Could not load Control Room settings." }); }
});
app.put("/api/admin/settings", requireAuthenticatedUser, requireAdmin, async (req, res) => {
  try {
    const current = await getUserSettings(req.userSupabase, req.user.id);
    const body = req.body || {};
    const next = { ...current };
    for (const key of ["OPENAI_API_KEY","VENICE_API_KEY","REPLICATE_API_TOKEN","REPLICATE_MODEL_OWNER","REPLICATE_MODEL_NAME","OPENAI_RESPONSE_MODEL","VENICE_IMAGE_MODEL"]) {
      if (typeof body[key] === "string" && body[key].trim()) next[key] = clip(body[key], key.endsWith("_KEY") || key === "REPLICATE_API_TOKEN" ? 4096 : 160);
    }
    if (body.clear && Array.isArray(body.clear)) for (const key of body.clear) if (["OPENAI_API_KEY","VENICE_API_KEY","REPLICATE_API_TOKEN"].includes(key)) delete next[key];
    const encrypted_settings = encryptSettings(next);
    const { error } = await req.userSupabase.from("private_app_settings").upsert({ user_id: req.user.id, encrypted_settings, updated_at: new Date().toISOString() }, { onConflict: "user_id" });
    if (error) throw error;
    res.json({ saved: true, providers: { openai: Boolean(next.OPENAI_API_KEY || process.env.OPENAI_API_KEY), venice: Boolean(next.VENICE_API_KEY || process.env.VENICE_API_KEY), replicate: Boolean((next.REPLICATE_API_TOKEN || process.env.REPLICATE_API_TOKEN) && (next.REPLICATE_MODEL_OWNER || process.env.REPLICATE_MODEL_OWNER) && (next.REPLICATE_MODEL_NAME || process.env.REPLICATE_MODEL_NAME)) } });
  } catch (error) { res.status(500).json({ error: error.message || "Could not save provider settings." }); }
});

app.get("/api/admin/access", requireAuthenticatedUser, requireAdmin, async (req, res) => {
  try {
    const { data, error } = await req.userSupabase.from("app_access_users").select("email,role,enabled,created_at").order("created_at", { ascending: true });
    if (error) throw error;
    res.json({ users: data || [] });
  } catch (error) { res.status(500).json({ error: error.message || "Could not load access list." }); }
});
app.post("/api/admin/access", requireAuthenticatedUser, requireAdmin, async (req, res) => {
  try {
    const email = clip(req.body?.email, 254).toLowerCase();
    const role = req.body?.role === "admin" ? "admin" : "user";
    if (!/^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$/.test(email)) return res.status(400).json({ error: "Enter a valid email address." });
    const { error } = await req.userSupabase.from("app_access_users").upsert({ email, role, enabled: true, created_by: req.user.id }, { onConflict: "email" });
    if (error) throw error;
    res.json({ saved: true, email, role });
  } catch (error) { res.status(500).json({ error: error.message || "Could not add this user." }); }
});
app.patch("/api/admin/access", requireAuthenticatedUser, requireAdmin, async (req, res) => {
  try {
    const email = clip(req.body?.email, 254).toLowerCase();
    const enabled = Boolean(req.body?.enabled);
    if (email === String(req.user.email).toLowerCase() && !enabled) return res.status(400).json({ error: "You cannot remove your own administrator access." });
    const { error } = await req.userSupabase.from("app_access_users").update({ enabled }).eq("email", email);
    if (error) throw error;
    res.json({ saved: true, email, enabled });
  } catch (error) { res.status(500).json({ error: error.message || "Could not update access." }); }
});
app.get("/api/admin/models/:provider", requireAuthenticatedUser, requireAdmin, attachProviderSettings, async (req, res) => {
  try {
    const provider = req.params.provider;
    const settings = req.providerSettings || {};
    let url, key;
    if (provider === "openai") { key = settings.OPENAI_API_KEY || process.env.OPENAI_API_KEY; url = "https://api.openai.com/v1/models"; }
    else if (provider === "venice") { key = settings.VENICE_API_KEY || process.env.VENICE_API_KEY; url = "https://api.venice.ai/api/v1/models?type=all"; }
    else if (provider === "replicate") { key = settings.REPLICATE_API_TOKEN || process.env.REPLICATE_API_TOKEN; url = "https://api.replicate.com/v1/models?sort_by=latest_version_created_at&sort_direction=desc"; }
    else return res.status(400).json({ error: "Unsupported provider." });
    if (!key) return res.status(409).json({ error: provider + " API key is not configured." });
    const headers = { Authorization: "Bearer " + key };
    const response = await fetch(url, { headers });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) return res.status(response.status,).json({ error: payload.error?.message || payload.detail || "Provider model discovery failed." });
    const source = payload.data || payload.models || [];
    const models = source.map(item => ({
      id: item.id || item.model_id || (provider === "replicate" && item.owner && item.name ? item.owner + "/" + item.name : item.name),
      name: item.name || item.id || item.model_id,
      description: item.description || "",
      type: item.type || (provider === "replicate" ? "image" : "unknown"),
      owner: item.owner || item.owned_by || item.username || ""
    })).filter(item => item.id);
    res.json({ provider, models, count: models.length, next: payload.next || null });
  } catch (error) { res.status(502).json({ error: error.message || "Could not fetch provider models." }); }
});

app.get("/api/health", (_req, res) => {
  res.json({
    openai: Boolean(process.env.OPENAI_API_KEY),
    venice: Boolean(process.env.VENICE_API_KEY),
    replicate: Boolean(process.env.REPLICATE_API_TOKEN && process.env.REPLICATE_MODEL_OWNER && process.env.REPLICATE_MODEL_NAME),
    generationMode: "single-full-page",
    pageImageCount: 1
  });
});


app.post("/api/story-write", requireAuthenticatedUser, attachProviderSettings, async (req, res) => {
  try {
    const openAiKey = req.providerSettings.OPENAI_API_KEY || process.env.OPENAI_API_KEY;
    if (!openAiKey) {
      return res.status(503).json({ error: "OpenAI API key is not configured in Control Room." });
    }
    const body = req.body || {};
    const idea = clip(body.idea, 5000);
    if (!idea) return res.status(400).json({ error: "Add a story idea before generating a script." });
    const pageCount = Math.min(12, Math.max(1, Number(body.pageCount) || 4));
    const allowedPanelCounts = new Set([1,2,3,4,5,6,7,8,9,12]);
    const panelCount = allowedPanelCounts.has(Number(body.panelCount)) ? Number(body.panelCount) : 8;
    const genre = clip(body.genre, 80) || "Drama";
    const tone = clip(body.tone, 240) || "Cinematic and character-driven";
    const ending = clip(body.ending, 100) || "Emotional resolution";
    const characters = clip(body.characters, 1800);
    const style = clip(body.style, 240);
    const instructions = [
      "You are a professional comic-book story editor and visual storyteller.",
      "Create a coherent, production-ready comic script as JSON only.",
      "Return exactly this structure: {title:string, logline:string, premise:string, genre:string, continuity:string, pages:[{title:string, scene:string, panel_count:number, panels:[{shot:string, visual:string, dialogue:string, narration:string}]}]}.",
      "Create exactly " + pageCount + " pages. Each page must contain exactly " + panelCount + " panel objects. Set panel_count to " + panelCount + " on every page.",
      "Every panel advances the story. Use purposeful variety in establishing shots, medium shots, close-ups, reaction shots and dramatic angles. Keep panel order immediately readable.",
      "Dialogue must be concise, natural and assigned to the correct speaker by naming the speaker in the dialogue string when useful. Do not invent names when the user has not supplied names; use role descriptions such as 'she' and 'he'.",
      "Maintain continuity of faces, body proportions, hairstyles, clothing, props, geography, time and lighting. Do not introduce sudden outfit or location changes without story reason.",
      "Make the requested ending type land clearly in the final page. Avoid filler pages and repetitive compositions.",
      "All characters depicted in romantic or intimate scenarios must be clearly adults. Keep intimacy consensual. Do not include explicit sexual content.",
      "Story idea: " + idea,
      "Genre: " + genre,
      "Tone: " + tone,
      "Ending: " + ending,
      characters ? "Character notes: " + characters : "Character notes: none supplied. Do not invent proper names.",
      style ? "Art direction note: " + style : ""
    ].filter(Boolean).join("\n\n");
    const response = await fetch("https://api.openai.com/v1/responses", {
      method: "POST",
      headers: { Authorization: "Bearer " + openAiKey, "Content-Type": "application/json" },
      body: JSON.stringify({
        model: process.env.OPENAI_STORY_MODEL || process.env.OPENAI_RESPONSE_MODEL || "gpt-5.5",
        input: [{ role: "user", content: [{ type: "input_text", text: instructions }] }],
        text: { format: { type: "json_object" } },
        max_output_tokens: Math.min(12000, 1000 + pageCount * panelCount * 95),
        store: false
      })
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error?.message || "OpenAI story writing failed (" + response.status + ").");
    const outputText = data.output_text || (data.output || []).flatMap(item => item.content || []).filter(item => item.type === "output_text").map(item => item.text).join("\n");
    if (!outputText) throw new Error("The AI writer returned an empty script. Please try again.");
    let script;
    try { script = JSON.parse(outputText); } catch { throw new Error("The AI writer returned an unreadable script. Please try again."); }
    if (!script || !Array.isArray(script.pages)) throw new Error("The AI writer returned an incomplete script.");
    script.pages = script.pages.slice(0, pageCount).map(page => ({
      title: clip(page.title, 140),
      scene: clip(page.scene, 1800),
      panel_count: panelCount,
      panels: (Array.isArray(page.panels) ? page.panels : []).slice(0, panelCount).map(panel => ({
        shot: clip(panel.shot, 100),
        visual: clip(panel.visual, 700),
        dialogue: clip(panel.dialogue, 300),
        narration: clip(panel.narration, 240)
      }))
    }));
    if (script.pages.length !== pageCount || script.pages.some(page => page.panels.length !== panelCount)) {
      throw new Error("The AI writer did not return the requested page and panel counts. Please regenerate.");
    }
    script.title = clip(script.title, 140);
    script.logline = clip(script.logline, 500);
    script.premise = clip(script.premise, 1800);
    script.genre = genre;
    script.continuity = clip(script.continuity, 1800);
    res.json({ script });
  } catch (error) {
    console.error("[story-write]", error);
    res.status(502).json({ error: error.message || "AI story writing failed." });
  }
});

app.post("/api/generate", requireAuthenticatedUser, attachProviderSettings, validateGenerationRequest, enforceGenerationLimit, async (req, res) => {
  try {
    const { provider, config = {}, veniceModel, previousResponseId, refinement } = req.body || {};
    if (!allowedProviders.has(provider)) return res.status(400).json({ error: "Choose OpenAI, Venice or Replicate." });
    if (typeof config.scene !== "string" || !config.scene.trim()) return res.status(400).json({ error: "Describe the comic scene before generating." });
    const panels = Number(config.panels);
    if (!allowedPanels.has(panels)) return res.status(400).json({ error: "Choose a supported panel count." });
    const prompt = buildComicPrompt({ ...config, panels }, 30000);
    const result = provider === "openai"
      ? await generateWithOpenAI(prompt, config, previousResponseId || null, refinement || null, req.providerSettings.OPENAI_API_KEY || process.env.OPENAI_API_KEY, req.providerSettings.OPENAI_RESPONSE_MODEL)
      : provider === "venice"
        ? await generateWithVenice(prompt, config, req.providerSettings.VENICE_IMAGE_MODEL || veniceModel, req.providerSettings.VENICE_API_KEY || process.env.VENICE_API_KEY)
        : await generateWithReplicate(prompt, config, req.providerSettings);
    res.json({ ...result, quota: req.generationQuota });
  } catch (error) {
    console.error("[comic-generate]", error);
    res.status(502).json({ error: error.message || "Image generation failed." });
  }
});


app.post("/api/refine", requireAuthenticatedUser, attachProviderSettings, enforceGenerationLimit, async (req, res) => {
  try {
    const openAiKey = req.providerSettings.OPENAI_API_KEY || process.env.OPENAI_API_KEY;
    if (!openAiKey) return res.status(503).json({ error: "OpenAI API key is not configured in Control Room." });
    const { comicId, instruction } = req.body || {};
    if (typeof comicId !== "string" || !comicId.trim()) {
      return res.status(400).json({ error: "Choose a saved OpenAI comic to refine." });
    }
    if (typeof instruction !== "string" || !instruction.trim()) {
      return res.status(400).json({ error: "Describe the change you want to make." });
    }

    const { data: comic, error: comicError } = await req.userSupabase
      .from("comics")
      .select("generation_config")
      .eq("id", comicId)
      .single();

    if (comicError || !comic) return res.status(404).json({ error: "Saved comic not found." });

    const generationConfig = comic.generation_config || {};
    if (generationConfig.provider !== "openai" || !generationConfig.responseId) {
      return res.status(400).json({ error: "This comic does not have an OpenAI editing session. Generate it with OpenAI first." });
    }

    const result = await generateWithOpenAI(
      "",
      generationConfig,
      generationConfig.responseId,
      instruction,
      openAiKey,
      req.providerSettings.OPENAI_RESPONSE_MODEL
    );

    res.json({ ...result, quota: req.generationQuota });
  } catch (error) {
    console.error("[comic-refine]", error);
    res.status(502).json({ error: error.message || "Comic refinement failed." });
  }
});

app.get("/api/replicate/:id", requireAuthenticatedUser, attachProviderSettings, async (req, res) => {
  try {
    const token = req.providerSettings.REPLICATE_API_TOKEN || process.env.REPLICATE_API_TOKEN;
    if (!token) return res.status(503).json({ error: "REPLICATE_API_TOKEN is missing on the server." });
    const response = await fetch("https://api.replicate.com/v1/predictions/" + encodeURIComponent(req.params.id), {
      headers: { Authorization: "Bearer " + token }
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) return res.status(response.status).json({ error: data.detail || "Could not read Replicate prediction." });
    const image = data.status === "succeeded" ? imageFromReplicateOutput(data.output) : null;
    res.json({
      id: data.id,
      status: data.status,
      image,
      error: data.error || null,
      generationMode: "single-full-page",
      pageImageCount: 1
    });
  } catch (error) {
    res.status(502).json({ error: error.message || "Replicate status check failed." });
  }
});

const distDir = path.resolve(__dirname, "../dist");
app.use(express.static(distDir));
app.get("*", (req, res, next) => {
  if (req.path.startsWith("/api/")) return next();
  res.sendFile(path.join(distDir, "index.html"), error => error && next(error));
});

if (!process.env.VERCEL) {
  app.listen(PORT, () => console.log("Comic Creator Pro server listening on port " + PORT));
}

export default app;

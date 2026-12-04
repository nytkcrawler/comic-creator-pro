import React, { useEffect, useMemo, useState } from "react";
import {
  WandSparkles, Palette, LayoutGrid, Users, ImagePlus, Settings2,
  Download, RefreshCw, BookOpen, ShieldCheck, Plus, Trash2, AlertCircle,
  LoaderCircle, Heart, ChevronDown, Sparkles, LogOut, Mail
} from "lucide-react";
import AuthGate from "./AuthGate";
import StoryStudio from "./StoryStudio";
import StoryWriter from "./StoryWriter";
import { supabase } from "./lib/supabase";
import { artStyles, artTraditions, renderingTechniques, visualTreatments, adultSubgenres } from "./styleLibrary";

const styles = artStyles;
const panelCounts = [1, 2, 3, 4, 5, 6, 7, 8, 9, 12];
const options = {
  genre: ["Romance", "Passionate Romance", "Romantic Comedy", "Drama", "Thriller", "Mystery", "Horror", "Fantasy", "Dark Romance", "Adventure", "Action", "Historical", "Science Fiction", "Slice of Life", "Supernatural", "Psychological Drama", "Adult / NSFW (non-explicit mature themes)"],
  layout: ["Adaptive Cinematic (Reference)", "Cinematic Layout", "Vertical Webtoon", "Asymmetrical Layout", "Dynamic Diagonal Panels", "Full-width Cinematic Panels", "Large Splash Panel with Smaller Insets", "Classic Grid", "Magazine Layout", "Custom Composition"],
  mood: ["Romantic", "Intimate", "Passionate", "Sensual", "Playful", "Emotional", "Melancholic", "Mysterious", "Suspenseful", "Dark", "Dramatic", "Epic", "Dreamlike"],
  color: ["Full Vibrant Color", "Cinematic Color Grading", "Warm Golden Tones", "Cool Moody Tones", "Dark Noir", "Pastel Palette", "Muted Vintage Colors", "Monochrome", "Black and White Ink", "Sepia", "Watercolor Palette", "Rich Oil Painting Palette"],
  ending: ["Cliffhanger", "Romantic Payoff", "Dramatic Reveal", "Action Climax", "Emotional Resolution", "Open Ending", "Unexpected Twist", "User Defined"],
  ratio: ["Portrait 2:3", "Portrait 3:4", "Vertical 9:16", "Landscape 16:9", "Square 1:1", "Comic Page A4"],
  dialogue: ["Dialogue and Narration", "Dialogue Only", "Narration Only", "Minimal Dialogue", "No Text"],
  detail: ["Standard", "Highly Detailed", "Ultra Detailed", "Photorealistic", "Premium Cinematic"]
};
const defaults = {
  style: "Japanese Manga", genre: "Romance", panels: 8, layout: "Adaptive Cinematic (Reference)",
  scene: "A passionate romantic encounter between two adult lovers during a rainstorm in Paris.",
  characters: "Use the uploaded character references. Preserve exact facial identities, hairstyles, skin tones and natural body proportions.",
  outfit: "Maintain consistent outfits throughout the story.", mood: "Passionate",
  color: "Full Vibrant Color", dialogue: "Dialogue and Narration", detail: "Ultra Detailed",
  ratio: "Portrait 2:3", ending: "Romantic Payoff", adultMode: false,
  artTradition: "Fine-Art Realism", renderingTechnique: "Oil Painting", visualTreatment: "Dark Cinematic Romantic Realism", adultSubgenre: "Sensual Romance", sensuality: "Moderate", intimacy: "Passionate kissing and embraces", nudityTreatment: "Implied nudity with strategic shadows and drapery", identityLock: true, identityPriority: "Strict identity lock"
};
function load(key, fallback) {
  try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; }
}
function Field({ label, children, hint }) {
  return <label className="field"><span className="field-label">{label}</span>{children}{hint && <small>{hint}</small>}</label>;
}
function Select({ value, onChange, items }) {
  return <div className="select-wrap"><select value={value} onChange={e => onChange(e.target.value)}>{items.map(item => <option key={item}>{item}</option>)}</select><ChevronDown size={16}/></div>;
}

export default function App() {
  const [config, setConfig] = useState(() => ({ ...defaults, ...load("ccp-config", {}) }));
  const [provider, setProvider] = useState("openai");
  const [veniceModel, setVeniceModel] = useState("z-image-turbo");
  const [session, setSession] = useState(null);
  const [authReady, setAuthReady] = useState(false);
  const [accessCheckReady, setAccessCheckReady] = useState(false);
  const [accessDenied, setAccessDenied] = useState("");
  const [activeComicId, setActiveComicId] = useState(null);
  const [refinement, setRefinement] = useState("");
  const [refining, setRefining] = useState(false);
  const [result, setResult] = useState("");
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const [health, setHealth] = useState({});
  const [history, setHistory] = useState(() => load("ccp-history", []));
  const [refs, setRefs] = useState([]);
  const [referenceCharacter, setReferenceCharacter] = useState("Character 1");
  const [referenceView, setReferenceView] = useState("Face close-up");
  const [saved, setSaved] = useState(() => load("ccp-characters", []));
  const [characterName, setCharacterName] = useState("");
  const [advanced, setAdvanced] = useState(false);
  const [adminSettings, setAdminSettings] = useState(null);
  const [adminKeys, setAdminKeys] = useState({ OPENAI_API_KEY: "", VENICE_API_KEY: "", REPLICATE_API_TOKEN: "", REPLICATE_MODEL_OWNER: "black-forest-labs", REPLICATE_MODEL_NAME: "flux-2-dev", OPENAI_RESPONSE_MODEL: "gpt-5.5", VENICE_IMAGE_MODEL: "z-image-turbo" });
  const [adminError, setAdminError] = useState("");
  const [adminSaving, setAdminSaving] = useState(false);
  const [activeView, setActiveView] = useState("studio");
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [adminTab, setAdminTab] = useState("Overview");
  const [modelsProvider, setModelsProvider] = useState("openai");
  const [models, setModels] = useState([]);
  const [modelsLoading, setModelsLoading] = useState(false);
  const [modelsError, setModelsError] = useState("");
  const [modelSearch, setModelSearch] = useState("");
  const [accessUsers, setAccessUsers] = useState([]);
  const [accessEmail, setAccessEmail] = useState("");
  const [accessBusy, setAccessBusy] = useState(false);
  const [adminNotice, setAdminNotice] = useState("");

  useEffect(() => { fetch("/api/health").then(r => r.json()).then(setHealth).catch(() => {}); }, []);
  useEffect(() => {
    if (!supabase) { setAuthReady(true); return; }
    let active = true;
    supabase.auth.getSession().then(({ data }) => {
      if (active) { setSession(data.session); setAuthReady(true); }
    }).catch(() => { if (active) setAuthReady(true); });
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      setSession(nextSession);
      setAuthReady(true);
    });
    return () => { active = false; subscription.unsubscribe(); };
  }, []);

  useEffect(() => {
    if (!session?.access_token) { setAccessCheckReady(true); setAccessDenied(""); return; }
    let live = true;
    setAccessCheckReady(false); setAccessDenied("");
    fetch("/api/auth/access", { headers: { Authorization: "Bearer " + session.access_token } })
      .then(async response => { const data = await response.json().catch(() => ({})); if (!response.ok) throw new Error(data.error || "This account is not authorized."); return data; })
      .then(() => { if (live) setAccessCheckReady(true); })
      .catch(error => { if (live) { setAccessDenied(error.message); setAccessCheckReady(true); } });
    return () => { live = false; };
  }, [session?.access_token]);
  useEffect(() => { localStorage.setItem("ccp-config", JSON.stringify(config)); }, [config]);
  useEffect(() => { localStorage.setItem("ccp-history", JSON.stringify(history.slice(0, 20))); }, [history]);
  useEffect(() => { localStorage.setItem("ccp-characters", JSON.stringify(saved)); }, [saved]);
  useEffect(() => {
    if (!session?.access_token) { setAdminSettings(null); return; }
    let live = true;
    fetch("/api/admin/settings", { headers: { Authorization: "Bearer " + session.access_token } })
      .then(async response => {
        const data = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(data.error || "Admin access unavailable.");
        return data;
      })
      .then(data => {
        if (!live) return;
        setAdminSettings(data);
        if (data.providers) setHealth(current => ({ ...current, ...data.providers }));
        setAdminKeys(current => ({ ...current, REPLICATE_MODEL_OWNER: data.models?.replicateOwner || current.REPLICATE_MODEL_OWNER, REPLICATE_MODEL_NAME: data.models?.replicateName || current.REPLICATE_MODEL_NAME, OPENAI_RESPONSE_MODEL: data.models?.openaiResponseModel || current.OPENAI_RESPONSE_MODEL, VENICE_IMAGE_MODEL: data.models?.veniceImageModel || current.VENICE_IMAGE_MODEL }));
      })
      .catch(() => { if (live) setAdminSettings(null); });
    return () => { live = false; };
  }, [session?.access_token]);

  async function adminFetch(path, options = {}) {
    const token = session?.access_token;
    if (!token) throw new Error("Your session expired. Please sign in again.");
    const response = await fetch(path, { ...options, headers: { "Content-Type": "application/json", Authorization: "Bearer " + token, ...(options.headers || {}) } });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || "Admin request failed.");
    return data;
  }
  async function saveAdminSettings(event) {
    event?.preventDefault?.();
    setAdminSaving(true); setAdminError(""); setAdminNotice("");
    try {
      const data = await adminFetch("/api/admin/settings", { method: "PUT", body: JSON.stringify(adminKeys) });
      setAdminSettings(current => ({ ...current, providers: data.providers }));
      setHealth(current => ({ ...current, ...data.providers }));
      setAdminKeys(current => ({ ...current, OPENAI_API_KEY: "", VENICE_API_KEY: "", REPLICATE_API_TOKEN: "" }));
      setAdminNotice("Provider credentials encrypted and saved. Secret values are never sent back to the browser.");
    } catch (error) { setAdminError(error.message); }
    finally { setAdminSaving(false); }
  }
  async function loadAdminAccess() {
    const data = await adminFetch("/api/admin/access");
    setAccessUsers(data.users || []);
  }
  async function addAccessUser(event) {
    event?.preventDefault?.();
    setAccessBusy(true); setAdminError(""); setAdminNotice("");
    try {
      const data = await adminFetch("/api/admin/access", { method: "POST", body: JSON.stringify({ email: accessEmail, role: "user" }) });
      setAccessEmail("");
      await loadAdminAccess();
      setAdminNotice(data.email + " now has app access. Use Send sign-in link to send their secure one-click entry link.");
    } catch (error) { setAdminError(error.message); }
    finally { setAccessBusy(false); }
  }
  async function toggleAccess(email, enabled) {
    setAccessBusy(true); setAdminError(""); setAdminNotice("");
    try { await adminFetch("/api/admin/access", { method: "PATCH", body: JSON.stringify({ email, enabled }) }); await loadAdminAccess(); }
    catch (error) { setAdminError(error.message); }
    finally { setAccessBusy(false); }
  }
  async function sendAccessLink(email) {
    setAccessBusy(true); setAdminError(""); setAdminNotice("");
    try {
      const { error } = await supabase.auth.signInWithOtp({ email, options: { emailRedirectTo: window.location.origin, shouldCreateUser: true } });
      if (error) throw error;
      setAdminNotice("Secure one-click sign-in link sent to " + email + ".");
    } catch (error) { setAdminError(error.message || "Could not send sign-in link."); }
    finally { setAccessBusy(false); }
  }
  async function fetchProviderModels() {
    setModelsLoading(true); setModelsError("");
    try {
      const data = await adminFetch("/api/admin/models/" + modelsProvider);
      setModels(data.models || []);
      setAdminNotice("Fetched " + (data.models || []).length + " " + modelsProvider + " models.");
    } catch (error) { setModelsError(error.message); setModels([]); }
    finally { setModelsLoading(false); }
  }
  useEffect(() => {
    if (adminSettings?.isAdmin && adminTab === "Users") loadAdminAccess().catch(error => setAdminError(error.message));
    if (adminSettings?.isAdmin && adminTab === "Access") loadAdminAccess().catch(error => setAdminError(error.message));
  }, [adminSettings?.isAdmin, adminTab]);


  async function loadCloudComics() {
    const { data: comics, error: loadError } = await supabase
      .from("comics")
      .select("id,title,story_prompt,style_choice,generation_config,created_at,comic_pages(image_path,page_number,provider_id)")
      .order("created_at", { ascending: false })
      .limit(30);
    if (loadError) throw loadError;
    const entries = (comics || []).map(comic => ({
      comic,
      path: (comic.comic_pages || []).slice().sort((a,b) => a.page_number - b.page_number)[0]?.image_path
    })).filter(entry => entry.path);
    if (!entries.length) { setHistory([]); return; }
    const { data: signed, error: signedError } = await supabase.storage
      .from("comic-panels")
      .createSignedUrls(entries.map(entry => entry.path), 60 * 60 * 24);
    if (signedError) throw signedError;
    const signedByPath = new Map((signed || []).map(item => [item.path, item.signedUrl]));
    setHistory(entries.map(({ comic, path }) => {
      const generation = comic.generation_config || {};
      return {
        id: comic.id,
        title: comic.title,
        image: signedByPath.get(path),
        config: generation.config || {
          ...defaults,
          scene: comic.story_prompt || "",
          style: comic.style_choice || defaults.style
        },
        provider: generation.provider || "openai",
        responseId: generation.responseId || null
      };
    }).filter(item => item.image));
  }

  async function loadCloudCharacters() {
    const { data: sets, error: setsError } = await supabase
      .from("character_sets")
      .select("id,name,character_ids,created_at")
      .order("created_at", { ascending: false });
    if (setsError) throw setsError;
    const ids = [...new Set((sets || []).flatMap(item => item.character_ids || []))];
    if (!ids.length) { setSaved([]); return; }
    const { data: characters, error: charsError } = await supabase
      .from("characters")
      .select("id,description,reference_paths")
      .in("id", ids);
    if (charsError) throw charsError;
    const paths = (characters || []).flatMap(char => char.reference_paths || []);
    const signedResult = paths.length
      ? await supabase.storage.from("character-refs").createSignedUrls(paths, 60 * 60 * 24)
      : { data: [], error: null };
    if (signedResult.error) throw signedResult.error;
    const signedByPath = new Map((signedResult.data || []).map(item => [item.path, item.signedUrl]));
    const byId = new Map((characters || []).map(char => {
      let details = {};
      try { details = JSON.parse(char.description || "{}"); } catch { details = { characters: char.description || "", outfit: "" }; }
      return [char.id, {
        characters: details.characters || "",
        outfit: details.outfit || "",
        refs: (char.reference_paths || []).map((path, index) => ({ name: details.referenceMetadata?.[index]?.name || "Saved character reference", character: details.referenceMetadata?.[index]?.character || "Character 1", view: details.referenceMetadata?.[index]?.view || "Face close-up", url: signedByPath.get(path) })).filter(ref => ref.url)
      }];
    }));
    setSaved((sets || []).map(item => {
      const members = (item.character_ids || []).map(id => byId.get(id)).filter(Boolean);
      return {
        id: item.id,
        characterIds: item.character_ids || [],
        name: item.name,
        characters: members.map(member => member.characters).filter(Boolean).join("\\n\\n"),
        outfit: members.map(member => member.outfit).filter(Boolean).join("\\n\\n"),
        refs: members.flatMap(member => member.refs || [])
      };
    }));
  }

  useEffect(() => {
    if (!session?.user?.id || !supabase) return;
    let cancelled = false;
    Promise.all([loadCloudComics(), loadCloudCharacters()]).catch(err => {
      if (!cancelled) console.warn("Could not load saved Comic Creator Pro data:", err.message);
    });
    return () => { cancelled = true; };
  }, [session?.user?.id]);

  async function saveComicPage(image, pageConfig, pageProvider, responseId = null) {
    const { data: authData, error: authError } = await supabase.auth.getUser();
    if (authError || !authData?.user) throw new Error("Sign in again before saving this comic.");
    const imageResponse = await fetch(image);
    if (!imageResponse.ok) throw new Error("The generated image could not be downloaded for cloud saving.");
    const blob = await imageResponse.blob();
    const contentType = blob.type && blob.type.startsWith("image/") ? blob.type : "image/png";
    const extension = contentType === "image/jpeg" ? "jpg" : contentType.split("/")[1] || "png";
    const userId = authData.user.id;
    const imagePath = userId + "/" + crypto.randomUUID() + "." + extension;
    const title = (pageConfig.scene || "Untitled comic").split("\n")[0].trim().slice(0, 80) || "Untitled comic";

    const { data: comic, error: comicError } = await supabase.from("comics").insert({
      user_id: userId,
      title,
      story_prompt: pageConfig.scene || "",
      style_choice: pageConfig.style || defaults.style,
      num_pages: 1,
      layout_preset: pageConfig.layout || null,
      status: "generating",
      generation_config: { config: pageConfig, provider: pageProvider, responseId }
    }).select("id").single();
    if (comicError) throw comicError;

    try {
      const { error: uploadError } = await supabase.storage.from("comic-panels").upload(imagePath, blob, {
        contentType,
        upsert: false
      });
      if (uploadError) throw uploadError;

      const pageGenerationConfig = {
        config: pageConfig, provider: pageProvider, responseId,
        generation_mode: "single-full-page", page_image_count: 1,
        panel_count: Number(pageConfig.panels), page_count: 1
      };
      const { error: pageError } = await supabase.from("comic_pages").insert({
        comic_id: comic.id, user_id: userId, page_number: 1,
        image_path: imagePath, provider_id: pageProvider,
        prompt: pageConfig.scene || "", generation_config: pageGenerationConfig
      });
      if (pageError) throw pageError;

      const { error: updateError } = await supabase.from("comics")
        .update({ status: "complete" }).eq("id", comic.id);
      if (updateError) throw updateError;

      const { data: signed, error: signedError } = await supabase.storage
        .from("comic-panels").createSignedUrl(imagePath, 60 * 60 * 24);
      if (signedError) throw signedError;
      return { id: comic.id, title, image: signed.signedUrl, config: pageConfig, provider: pageProvider, responseId };
    } catch (error) {
      await supabase.storage.from("comic-panels").remove([imagePath]);
      await supabase.from("comics").delete().eq("id", comic.id);
      throw error;
    }
  }

  const set = (key, value) => setConfig(c => ({ ...c, [key]: value }));
  const promptPreview = useMemo(() => [config.artTradition, config.renderingTechnique, config.visualTreatment, config.style, config.panels + " panels", config.genre, config.layout].filter(Boolean).join(" · "), [config]);

  async function toOpenAiReferenceDataUrl(ref) {
    if (typeof ref?.url !== "string") throw new Error("A saved character reference is missing its image.");
    if (ref.url.startsWith("data:image/")) {
      if (ref.url.length > 3 * 1024 * 1024) throw new Error("Each OpenAI reference image must be 2 MB or smaller. Please re-upload a smaller image.");
      return ref.url;
    }
    const configuredUrl = import.meta.env.VITE_SUPABASE_URL;
    if (!configuredUrl) throw new Error("Supabase is not configured.");
    const source = new URL(ref.url);
    const trustedHost = new URL(configuredUrl).host;
    if (source.host !== trustedHost || !source.pathname.includes("/storage/v1/object/sign/character-refs/")) {
      throw new Error("A saved reference image URL could not be verified. Please upload the reference again.");
    }
    const response = await fetch(ref.url);
    if (!response.ok) throw new Error("Could not load a saved character reference image.");
    const blob = await response.blob();
    if (!["image/png","image/jpeg","image/webp"].includes(blob.type)) throw new Error("Character references must be PNG, JPEG or WebP images.");
    if (blob.size > 2 * 1024 * 1024) throw new Error("Each OpenAI reference image must be 2 MB or smaller. Please re-upload a smaller image.");
    return await new Promise((resolve,reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = () => reject(new Error("Could not prepare a saved character reference image."));
      reader.readAsDataURL(blob);
    });
  }

  async function toProviderReferenceUrl(ref, userId, temporaryPaths) {
    if (typeof ref?.url !== "string") {
      throw new Error("A character reference is missing its image.");
    }

    const configuredUrl = import.meta.env.VITE_SUPABASE_URL;
    if (!configuredUrl) throw new Error("Supabase is not configured.");

    if (ref.url.startsWith("https://")) {
      const source = new URL(ref.url);
      const trustedHost = new URL(configuredUrl).host;
      if (
        source.host !== trustedHost ||
        !source.pathname.includes("/storage/v1/object/sign/character-refs/")
      ) {
        throw new Error("A saved reference image URL could not be verified.");
      }
      return ref.url;
    }

    if (!ref.url.startsWith("data:image/")) {
      throw new Error("Unsupported character reference image.");
    }

    const response = await fetch(ref.url);
    if (!response.ok) throw new Error("Could not prepare a character reference.");
    const blob = await response.blob();
    const extensions = {
      "image/png": "png",
      "image/jpeg": "jpg",
      "image/webp": "webp"
    };
    const extension = extensions[blob.type];
    if (!extension) throw new Error("References must be PNG, JPEG or WebP.");
    if (blob.size > 2 * 1024 * 1024) {
      throw new Error("Each reference image must be 2 MB or smaller.");
    }

    const path = userId + "/generation-temp/" + crypto.randomUUID() + "." + extension;
    const { error: uploadError } = await supabase.storage
      .from("character-refs")
      .upload(path, blob, {
        contentType: blob.type,
        upsert: false
      });
    if (uploadError) throw uploadError;
    temporaryPaths.push(path);

    const { data, error } = await supabase.storage
      .from("character-refs")
      .createSignedUrl(path, 60 * 60);
    if (error) throw error;
    return data.signedUrl;
  }

  async function handleReferenceFiles(event) {
    const files = Array.from(event.target.files || []);
    event.target.value = "";
    const remaining = Math.max(0, 12 - refs.length);
    if (!remaining) {
      setError("You can attach up to twelve character reference images across your character set.");
      return;
    }
    if (files.length > remaining) setError("Only twelve character reference images can be attached to one character set.");
    const accepted = files.slice(0, remaining);
    for (const file of accepted) {
      if (!["image/png","image/jpeg","image/webp"].includes(file.type)) {
        setError("Character references must be PNG, JPEG or WebP images.");
        continue;
      }
      if (file.size > 2 * 1024 * 1024) {
        setError("Each character reference must be 2 MB or smaller.");
        continue;
      }
      const reader = new FileReader();
      reader.onload = () => setRefs(old => [...old, { name: file.name, character: referenceCharacter, view: referenceView, url: String(reader.result) }].slice(0,4));
      reader.onerror = () => setError("Could not read " + file.name + ".");
      reader.readAsDataURL(file);
    }
  }

  async function generate(overrides = null) {
    const { referenceOverride, ...configOverrides } = overrides || {};
    const pageConfig = overrides ? { ...config, ...configOverrides } : config;
    const temporaryReferencePaths = [];
    setBusy(true); setError(""); setResult(""); setActiveComicId(null); setStatus("Preparing character references…");
    try {
      const { data: authData, error: authError } = await supabase.auth.getSession();
      if (authError || !authData?.session) throw new Error("Please sign in again before generating.");

      const selectedRefs = (referenceOverride || refs).slice(0, 4);
      const referenceImages = provider === "openai"
        ? await Promise.all(selectedRefs.map(toOpenAiReferenceDataUrl))
        : await Promise.all(selectedRefs.map(ref =>
            toProviderReferenceUrl(ref, authData.session.user.id, temporaryReferencePaths)
          ));

      const payload = {
        ...pageConfig,
        referenceImages,
        referenceManifest: selectedRefs.map(({ name, character, view }) => ({
          name, character, view
        }))
      };

      setStatus("Sending your complete comic-page brief…");
      const response = await fetch("/api/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: "Bearer " + authData.session.access_token },
        body: JSON.stringify({ provider, config: payload, veniceModel })
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Generation failed.");

      let image = data.image;
      if (provider === "replicate" && data.predictionId && data.status !== "succeeded") {
        let completed = false;
        for (let i = 0; i < 90; i++) {
          await new Promise(resolve => setTimeout(resolve, 2500));
          const poll = await fetch("/api/replicate/" + data.predictionId, {
            headers: { Authorization: "Bearer " + authData.session.access_token }
          });
          const p = await poll.json();
          if (!poll.ok) throw new Error(p.error || "Could not check generation.");
          if (p.status === "succeeded") { image = p.image; completed = true; break; }
          if (["failed", "canceled"].includes(p.status)) throw new Error(p.error || "Replicate job " + p.status + ".");
          setStatus("Rendering your single full comic page with Replicate… " + Math.min(99, Math.round((i + 1) / 90 * 100)) + "%");
        }
        if (!completed) throw new Error("Generation is taking longer than expected. Check your Replicate dashboard.");
      }

      if (!image) throw new Error("The provider completed without returning an image. Check your model output configuration.");
      setResult(image);
      setStatus(data.blurred ? "Generated. Venice marked the result as blurred." : "Your complete comic page is ready. Saving it to your library…");
      const localItem = { id: Date.now(), image, config: { ...pageConfig }, provider, responseId: data.responseId || null };
      setHistory(h => [localItem, ...h]);
      try {
        const savedComic = await saveComicPage(image, { ...pageConfig }, provider, data.responseId || null);
        setActiveComicId(savedComic.id);
        setHistory(h => [savedComic, ...h.filter(item => item.id !== localItem.id)]);
        setStatus("Your complete comic page is saved to your account.");
        return savedComic;
      } catch (saveError) {
        setStatus("Comic generated successfully, but cloud saving failed: " + (saveError.message || "Please download a copy."));
        if (overrides) throw saveError;
      }
    } catch (e) {
      setError(e.message || "Something went wrong.");
      setStatus("");
      if (overrides) throw e;
    } finally {
      if (temporaryReferencePaths.length) {
        try {
          const { error: cleanupError } = await supabase.storage
            .from("character-refs")
            .remove(temporaryReferencePaths);
          if (cleanupError) console.warn("Temporary reference cleanup failed:", cleanupError);
        } catch (cleanupError) {
          console.warn("Temporary reference cleanup failed:", cleanupError);
        }
      }
      setBusy(false);
    }
  }

  async function saveCharacter() {
    if (!characterName.trim()) return;
    const { data: authData, error: authError } = await supabase.auth.getUser();
    if (authError || !authData?.user) { setError("Please sign in again before saving a character set."); return; }
    const userId = authData.user.id;
    const referencePaths = [];
    try {
      const grouped = new Map();
      const sourceRefs = refs.length ? refs : [{ name: "No image reference", character: "Character 1", view: "Face close-up", url: null }];
      for (const ref of sourceRefs) {
        const label = ref.character || "Character 1";
        if (!grouped.has(label)) grouped.set(label, []);
        grouped.get(label).push(ref);
      }
      const characterIds = [];
      const savedMembers = [];
      for (const [label, memberRefs] of grouped) {
        const paths = [];
        for (const ref of memberRefs) {
          if (!ref.url) continue;
          const response = await fetch(ref.url);
          if (!response.ok) throw new Error("Could not read reference image " + ref.name + ".");
          const blob = await response.blob();
          const ext = blob.type === "image/jpeg" ? "jpg" : (blob.type.split("/")[1] || "png");
          const path = userId + "/" + crypto.randomUUID() + "." + ext;
          const { error: uploadError } = await supabase.storage.from("character-refs").upload(path, blob, {
            contentType: blob.type || "image/png", upsert: false
          });
          if (uploadError) throw uploadError;
          referencePaths.push(path);
          paths.push(path);
        }
        const details = {
          characters: config.characters,
          outfit: config.outfit,
          characterLabel: label,
          referenceMetadata: memberRefs.map(({ name, character, view }) => ({ name, character, view }))
        };
        const { data: character, error: characterError } = await supabase.from("characters").insert({
          user_id: userId,
          name: label,
          description: JSON.stringify(details),
          reference_paths: paths
        }).select("id").single();
        if (characterError) throw characterError;
        characterIds.push(character.id);
        savedMembers.push({ characters: config.characters, outfit: config.outfit, refs: memberRefs.map(ref => ({...ref})) });
      }
      const { data: characterSet, error: setError } = await supabase.from("character_sets").insert({
        user_id: userId, name: characterName.trim(), character_ids: characterIds
      }).select("id").single();
      if (setError) throw setError;
      setSaved(c => [{ id: characterSet.id, characterIds, name: characterName.trim(),
        characters: savedMembers.map(member => member.characters).join("\\n\\n"),
        outfit: savedMembers.map(member => member.outfit).join("\\n\\n"),
        refs: savedMembers.flatMap(member => member.refs) }, ...c]);
      setCharacterName("");
      setStatus("Character setup saved to your account.");
    } catch (err) {
      setError(err.message || "Could not save the character setup.");
    }
  }
  function useCharacter(c) {
    set("characters", c.characters);
    set("outfit", c.outfit);
    setRefs(c.refs || []);
  }
  async function deleteCharacterSet(c) {
    try {
      const ids = c.characterIds || [];
      let paths = [];
      if (ids.length) {
        const { data: rows, error: readError } = await supabase.from("characters").select("reference_paths").in("id", ids);
        if (readError) throw readError;
        paths = (rows || []).flatMap(row => row.reference_paths || []);
      }
      const { error: setError } = await supabase.from("character_sets").delete().eq("id", c.id);
      if (setError) throw setError;
      for (const characterId of ids) {
        const { error: charError } = await supabase.from("characters").delete().eq("id", characterId);
        if (charError) throw charError;
      }
      if (paths.length) {
        const { error: storageError } = await supabase.storage.from("character-refs").remove(paths);
        if (storageError) throw storageError;
      }
      setSaved(items => items.filter(item => item.id !== c.id));
    } catch (err) {
      setError(err.message || "Could not delete this character setup.");
    }
  }

  async function refineComic() {
    if (!activeComicId || !refinement.trim()) return;
    setRefining(true); setError(""); setStatus("Refining your comic page with OpenAI…");
    try {
      const { data: authData, error: authError } = await supabase.auth.getSession();
      if (authError || !authData?.session) throw new Error("Please sign in again before refining.");
      const response = await fetch("/api/refine", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: "Bearer " + authData.session.access_token },
        body: JSON.stringify({ comicId: activeComicId, instruction: refinement })
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Could not refine this comic.");
      const refinedConfig = { ...config, scene: config.scene + "\nRefinement: " + refinement };
      setResult(data.image);
      const savedComic = await saveComicPage(data.image, refinedConfig, "openai", data.responseId || null);
      setActiveComicId(savedComic.id);
      setHistory(h => [savedComic, ...h]);
      setRefinement("");
      setStatus("Refined page saved as a new version in your library.");
    } catch (err) {
      setError(err.message || "Comic refinement failed.");
      setStatus("");
    } finally {
      setRefining(false);
    }
  }
  function downloadImage(src, name = "comic-creator-pro.png") {
    const a = document.createElement("a"); a.href = src; a.download = name; a.target = "_blank"; a.click();
  }
  function newComic() { setConfig(c => ({ ...c, scene: "", ending: "Romantic Payoff" })); setResult(""); setStatus(""); setError(""); window.scrollTo({ top: 0, behavior: "smooth" }); }

  if (!authReady) return <main className="auth-shell"><section className="auth-card"><h1>Opening your private studio…</h1><p>Checking your secure sign-in.</p></section></main>;
  if (!supabase) return <main className="auth-shell"><section className="auth-card"><h1>Studio setup needed</h1><p>Supabase connection settings are missing. Add the VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY environment variables in Vercel.</p></section></main>;

  if (!session) return <AuthGate />;
  if (!accessCheckReady) return <main className="auth-shell"><section className="auth-card"><h1>Checking studio access…</h1><p>Verifying this account's invitation.</p></section></main>;
  if (accessDenied) return <main className="auth-shell"><section className="auth-card"><h1>Access not enabled</h1><p>{accessDenied}</p><button onClick={() => supabase.auth.signOut()}>Sign out</button></section></main>;

  const adminTabs = ["Overview","Users","Generations","API Keys","Models","Credits","Settings","Feature Flags","Usage","Access","Audit"];
  const characterCards = Array.from(new Map(refs.map(ref => [ref.character || "Character 1", ref])).entries());
  const styleShort = styles.slice(0, 12);
  const navTo = view => { setActiveView(view); setMobileMenuOpen(false); window.scrollTo({ top: 0, behavior: "smooth" }); };

  return <div className="ccp-shell">
    <aside className={mobileMenuOpen ? "ccp-sidebar open" : "ccp-sidebar"}>
      <div className="ccp-brand"><div className="ccp-brand-mark"><BookOpen size={27}/><Sparkles size={12}/></div><b>Comic Creator Pro</b><small>AI COMIC CREATION STUDIO</small></div>
      <div className="ccp-nav-label">WORKSPACE</div>
      <button className={activeView === "studio" ? "ccp-nav active" : "ccp-nav"} onClick={() => navTo("studio")}><WandSparkles/> Comic Studio</button>
      <button className={activeView === "writer" ? "ccp-nav active" : "ccp-nav"} onClick={() => navTo("writer")}><Sparkles/> AI Story Writer</button>
      <button className={activeView === "characters" ? "ccp-nav active" : "ccp-nav"} onClick={() => navTo("characters")}><Users/> Character Library</button>
      <button className={activeView === "gallery" ? "ccp-nav active" : "ccp-nav"} onClick={() => navTo("gallery")}><ImagePlus/> My Comics</button>
      <button className={activeView === "editor" ? "ccp-nav active" : "ccp-nav"} onClick={() => navTo("editor")}><LayoutGrid/> Panel Editor</button>
      <button className="ccp-nav" onClick={() => navTo("studio")}><Palette/> Image Studio</button>
      {adminSettings?.isAdmin && <button className={activeView === "admin" ? "ccp-nav active" : "ccp-nav"} onClick={() => navTo("admin")}><Settings2/> Control Room</button>}
      <div className="ccp-nav-separator"/>
      <button className="ccp-nav" onClick={() => navTo("settings")}><Settings2/> Settings</button>
      <button className="ccp-nav" onClick={() => supabase.auth.signOut()}><LogOut/> Sign Out</button>
      <div className="ccp-sidebar-art"><span>EVERY STORY</span><b>DESERVES<br/>A WORLD.</b></div>
      <div className="ccp-sidebar-foot"><i/> PRIVATE STUDIO · {session.user.email}</div>
    </aside>
    <main className="ccp-main">
      <header className="ccp-topbar">
        <button className="ccp-mobile-menu" onClick={() => setMobileMenuOpen(v => !v)}><LayoutGrid/></button>
        <div className="ccp-breadcrumb">Workspace <span>/</span> <b>{activeView === "admin" ? "Control Room" : activeView === "studio" ? "Comic Studio" : activeView[0].toUpperCase()+activeView.slice(1)}</b></div>
        <div className="ccp-top-right"><span className="ccp-live"><i/> STUDIO ONLINE</span><span className="ccp-user">{session.user.email}</span><button className="ccp-avatar" title="Sign out" onClick={() => supabase.auth.signOut()}><LogOut size={16}/></button></div>
      </header>

      {activeView === "admin" && adminSettings?.isAdmin ? <section className="ccp-admin-page">
        <div className="ccp-admin-head"><div><span className="ccp-kicker">ADMINISTRATION · PRIVATE WORKSPACE</span><h1>Control Room</h1><p>Manage providers, model access and who can enter your studio.</p></div><span className="ccp-admin-badge"><ShieldCheck size={15}/> ADMIN</span></div>
        <div className="ccp-admin-tabs">{adminTabs.map(tab => <button key={tab} className={adminTab === tab ? "selected" : ""} onClick={() => { setAdminTab(tab); setAdminError(""); setAdminNotice(""); }}>{tab}</button>)}</div>
        {adminNotice && <div className="ccp-notice"><ShieldCheck size={16}/>{adminNotice}</div>}
        {adminError && <div className="ccp-error"><AlertCircle size={16}/>{adminError}</div>}
        {adminTab === "Overview" && <><div className="ccp-admin-stats">
          <article><small>ACTIVE PROVIDERS</small><b>{Object.values(adminSettings.providers || {}).filter(Boolean).length} / 3</b><span>Connected API services</span></article>
          <article><small>SAVED CHARACTERS</small><b>{saved.length}</b><span>Reusable character sets</span></article>
          <article><small>COMIC GENERATIONS</small><b>{history.length}</b><span>Recent saved pages on this device</span></article>
          <article><small>AUTHORIZED USERS</small><b>{accessUsers.length || "—"}</b><span>Managed access list</span></article>
        </div><div className="ccp-admin-grid">{["openai","venice","replicate"].map(p => <article className="ccp-provider-card" key={p}><div className="ccp-provider-icon">{p === "openai" ? "◎" : p === "venice" ? "V" : "R"}</div><div><b>{p === "openai" ? "OpenAI" : p === "venice" ? "Venice AI" : "Replicate"}</b><small>{adminSettings.providers?.[p] ? "Credentials configured" : "API key required"}</small></div><span className={adminSettings.providers?.[p] ? "ok" : "warn"}>{adminSettings.providers?.[p] ? "CONNECTED" : "NOT SET"}</span></article>)}</div></>}
        {adminTab === "API Keys" && <div className="ccp-admin-panel"><div className="ccp-panel-title"><div><h2>Provider API keys</h2><p>Credentials are encrypted server-side. Existing values are never shown.</p></div><ShieldCheck/></div>
          {["openai","venice","replicate"].map(p => <div className="ccp-key-row" key={p}><div><b>{p === "openai" ? "OpenAI" : p === "venice" ? "Venice AI" : "Replicate"}</b><small>{adminSettings.providers?.[p] ? "Key saved · hidden for security" : "No saved key detected"}</small></div><span className={adminSettings.providers?.[p] ? "ok" : "warn"}>{adminSettings.providers?.[p] ? "Configured" : "Missing"}</span></div>)}
          <form className="ccp-key-form" onSubmit={saveAdminSettings}><label>OPENAI API KEY<input type="password" autoComplete="new-password" placeholder="Paste a new OpenAI key" value={adminKeys.OPENAI_API_KEY} onChange={e=>setAdminKeys(v=>({...v,OPENAI_API_KEY:e.target.value}))}/></label><label>VENICE API KEY<input type="password" autoComplete="new-password" placeholder="Paste a new Venice key" value={adminKeys.VENICE_API_KEY} onChange={e=>setAdminKeys(v=>({...v,VENICE_API_KEY:e.target.value}))}/></label><label>REPLICATE API TOKEN<input type="password" autoComplete="new-password" placeholder="Paste a new Replicate token" value={adminKeys.REPLICATE_API_TOKEN} onChange={e=>setAdminKeys(v=>({...v,REPLICATE_API_TOKEN:e.target.value}))}/></label><div className="ccp-two-fields"><label>OPENAI RESPONSE MODEL<input value={adminKeys.OPENAI_RESPONSE_MODEL} onChange={e=>setAdminKeys(v=>({...v,OPENAI_RESPONSE_MODEL:e.target.value}))}/></label><label>VENICE IMAGE MODEL<input value={adminKeys.VENICE_IMAGE_MODEL} onChange={e=>setAdminKeys(v=>({...v,VENICE_IMAGE_MODEL:e.target.value}))}/></label></div><div className="ccp-two-fields"><label>REPLICATE MODEL OWNER<input value={adminKeys.REPLICATE_MODEL_OWNER} onChange={e=>setAdminKeys(v=>({...v,REPLICATE_MODEL_OWNER:e.target.value}))}/></label><label>REPLICATE MODEL NAME<input value={adminKeys.REPLICATE_MODEL_NAME} onChange={e=>setAdminKeys(v=>({...v,REPLICATE_MODEL_NAME:e.target.value}))}/></label></div><button className="ccp-gold-btn" disabled={adminSaving}>{adminSaving ? "Encrypting and saving…" : "Save API keys securely"}</button></form>
        </div>}
        {adminTab === "Models" && <div className="ccp-admin-panel"><div className="ccp-panel-title"><div><h2>Model catalogue</h2><p>Fetch the current model list directly from each provider using your saved API key.</p></div><button className="ccp-outline-btn" disabled={modelsLoading} onClick={fetchProviderModels}><RefreshCw size={15} className={modelsLoading ? "spin" : ""}/> {modelsLoading ? "Fetching…" : "Fetch models"}</button></div>
          <div className="ccp-model-toolbar"><div className="ccp-provider-pills">{["openai","venice","replicate"].map(p=><button key={p} className={modelsProvider===p?"active":""} onClick={()=>{setModelsProvider(p);setModels([]);setModelsError("");}}>{p === "openai" ? "OpenAI" : p === "venice" ? "Venice" : "Replicate"}</button>)}</div><input placeholder="Search model names…" value={modelSearch} onChange={e=>setModelSearch(e.target.value)}/></div>
          {modelsError && <div className="ccp-error"><AlertCircle size={15}/>{modelsError}</div>}
          {models.length ? <div className="ccp-model-table"><div className="ccp-model-head"><span>MODEL ID</span><span>OWNER / TYPE</span><span>ACTION</span></div>{models.filter(m=>(m.id+" "+m.name+" "+m.owner).toLowerCase().includes(modelSearch.toLowerCase())).slice(0,200).map(m=><div className="ccp-model-row" key={m.id}><b>{m.name || m.id}<small>{m.id}</small></b><span>{m.owner || m.type || "—"}</span><button onClick={()=>{if(modelsProvider==="venice"){setVeniceModel(m.id);setAdminKeys(v=>({...v,VENICE_IMAGE_MODEL:m.id}));setProvider("venice");setAdminNotice("Selected "+m.id+". Save API keys to persist it.");}else if(modelsProvider==="replicate"){const bits=m.id.split("/");if(bits.length>=2)setAdminKeys(v=>({...v,REPLICATE_MODEL_OWNER:bits[0],REPLICATE_MODEL_NAME:bits[1]}));setProvider("replicate");setAdminNotice("Selected "+m.id+". Save provider settings to apply the model.");}else{setAdminKeys(v=>({...v,OPENAI_RESPONSE_MODEL:m.id}));setAdminNotice("Selected "+m.id+" as the OpenAI Responses model. Save API keys to apply it.");}}}>Use model</button></div>)}</div> : <div className="ccp-empty-admin"><BookOpen size={24}/><b>No models loaded yet</b><span>Choose a provider and press Fetch models.</span></div>}
        </div>}
        {(adminTab === "Users" || adminTab === "Access") && <div className="ccp-admin-panel"><div className="ccp-panel-title"><div><h2>Authorized users</h2><p>Only enabled email addresses can enter the studio. Your admin account is pre-authorized.</p></div><Users/></div>
          <form className="ccp-add-user" onSubmit={addAccessUser}><input type="email" required placeholder="name@example.com" value={accessEmail} onChange={e=>setAccessEmail(e.target.value)}/><button className="ccp-gold-btn" disabled={accessBusy}><Plus size={15}/> Grant access</button></form>
          <div className="ccp-access-list">{accessUsers.map(user=><div className="ccp-access-row" key={user.email}><div><b>{user.email}</b><small>{user.role.toUpperCase()} · {user.enabled ? "Enabled" : "Disabled"}</small></div><div className="ccp-access-actions"><button className="ccp-outline-btn" disabled={accessBusy || !user.enabled} onClick={()=>sendAccessLink(user.email)}><Mail size={14}/> Send sign-in link</button>{user.role !== "admin" && <button className="ccp-text-btn" disabled={accessBusy} onClick={()=>toggleAccess(user.email,!user.enabled)}>{user.enabled ? "Disable" : "Enable"}</button>}</div></div>)}</div>
          <p className="ccp-help">Sign-in links are emailed by Supabase and expire according to your Supabase Auth settings. A link is a one-click sign-in after the recipient opens it. Sessions persist on the device after successful sign-in.</p>
        </div>}
        {adminTab !== "Overview" && adminTab !== "API Keys" && adminTab !== "Models" && adminTab !== "Users" && adminTab !== "Access" && <div className="ccp-admin-panel ccp-coming"><Settings2 size={26}/><h2>{adminTab}</h2><p>This section is reserved in the Admin V2 navigation. The working controls in this build are API Keys, live Model Discovery and User Access.</p></div>}
      </section> : activeView === "admin" ? <div className="ccp-admin-panel"><h2>Control Room access required</h2><p>This account is not on the administrator allowlist.</p></div> : activeView === "studio" ? <>
        <section className="ccp-hero"><div className="ccp-hero-art"><div className="ccp-hero-glow"/><div className="ccp-hero-copy"><span className="ccp-kicker">AI COMIC CREATION STUDIO</span><h1>Comic Studio</h1><p>Turn your stories into stunning comics</p></div><div className="ccp-hero-orb"/></div></section>
        <div className="ccp-studio-tabs"><button className="active"><ImagePlus/> Create Comic</button><button onClick={()=>setError("Image-to-comic import is coming next; your existing image references can be added below.")}><ImagePlus/> Image to Comic</button><button onClick={()=>navTo("writer")}><BookOpen/> Continue Story</button><button onClick={()=>setAdvanced(v=>!v)}><Palette/> Edit Comic</button></div>
        <div className="ccp-workspace">
          <div className="ccp-builder">
            <section className="ccp-block ccp-characters"><div className="ccp-block-head"><h2><Users/> Characters <span>({characterCards.length})</span></h2><button onClick={()=>navTo("characters")}>Manage Library <span>→</span></button></div>
              <div className="ccp-character-strip">{characterCards.map(([name,ref])=><article className="ccp-character-card" key={name}><img src={ref.url} alt={name}/><b>{name}</b><span>✓</span><button title="Remove character references" onClick={()=>setRefs(old=>old.filter(item=>item.character!==name))}>⋮</button></article>)}<button className="ccp-add-character" onClick={()=>document.getElementById("ccp-ref-upload")?.click()}><Plus size={24}/><span>Add Character</span></button></div>
              <div className="ccp-reference-controls"><Select value={referenceCharacter} onChange={setReferenceCharacter} items={["Character 1","Character 2","Character 3","Character 4","Shared scene reference"]}/><Select value={referenceView} onChange={setReferenceView} items={["Face close-up","Front view","Three-quarter view","Side profile","Full body front","Full body back","Outfit reference","Expression reference","Pose reference","Environment reference"]}/><input id="ccp-ref-upload" type="file" accept="image/png,image/jpeg,image/webp" multiple onChange={handleReferenceFiles}/></div>
            </section>
            <section className="ccp-block"><div className="ccp-block-head"><h2><Palette/> Comic Style</h2><span className="ccp-subtle">Choose your visual language</span></div><div className="ccp-style-strip">{styleShort.map((style,i)=><button key={style} className={config.style===style?"ccp-style-card selected":"ccp-style-card"} onClick={()=>set("style",style)}><span className={"ccp-style-art art-"+(i%7)}>{["漫","✦","WEB","油","R","BD","3D"][i%7]}</span><b>{style.replace("Japanese ","").replace("American ","")}</b></button>)}</div><div className="ccp-style-more"><Select value={config.style} onChange={v=>set("style",v)} items={styles}/></div></section>
            <section className="ccp-block"><div className="ccp-block-head"><h2><LayoutGrid/> Panel Layout & Count</h2><span className="ccp-subtle">Exactly {config.panels} panels</span></div><div className="ccp-panel-picks">{panelCounts.map(n=><button key={n} className={config.panels===n?"selected":""} onClick={()=>set("panels",n)}><span className={"ccp-mini-layout layout-"+n}>{Array.from({length:n},(_,i)=><i key={i}/>)}</span><small>{n} {n===1?"Panel":"Panels"}</small></button>)}</div><div className="ccp-two-fields"><Field label="PANEL ARRANGEMENT"><Select value={config.layout} onChange={v=>set("layout",v)} items={options.layout}/></Field><Field label="PAGE FORMAT"><Select value={config.ratio} onChange={v=>set("ratio",v)} items={options.ratio}/></Field></div></section>
            <div className="ccp-generate-row"><button className="ccp-outline-btn" onClick={()=>setError("Saved setup presets will be added in the next iteration.")}><BookOpen size={16}/> Saved Setups</button><button className="ccp-gold-btn ccp-generate" disabled={busy||!config.scene.trim()} onClick={generate}>{busy?<><LoaderCircle className="spin" size={17}/> Creating comic…</>:<><WandSparkles size={19}/> Generate Comic</>}</button><button className="ccp-outline-btn" onClick={newComic}><RefreshCw size={15}/> Clear</button></div>
          </div>
          <aside className="ccp-story-panel"><div className="ccp-story-tabs"><button className={!advanced?"active":""} onClick={()=>setAdvanced(false)}><BookOpen/> Story & Scene</button><button className={advanced?"active":""} onClick={()=>setAdvanced(true)}><Settings2/> Advanced</button></div>
            {!advanced ? <><Field label="STORY / SCENE IDEA *"><textarea rows="5" value={config.scene} onChange={e=>set("scene",e.target.value)} placeholder="Describe the scene, characters, action and story beats…"/></Field><Field label="GENRE"><Select value={config.genre} onChange={v=>set("genre",v)} items={options.genre}/></Field><Field label="TONE & MOOD"><Select value={config.mood} onChange={v=>set("mood",v)} items={options.mood}/></Field><Field label="STORY ENDING"><Select value={config.ending} onChange={v=>set("ending",v)} items={options.ending}/></Field><Field label="ASPECT RATIO"><Select value={config.ratio} onChange={v=>set("ratio",v)} items={options.ratio}/></Field><Field label="COLOR TREATMENT"><Select value={config.color} onChange={v=>set("color",v)} items={options.color}/></Field><Field label="DIALOGUE"><Select value={config.dialogue} onChange={v=>set("dialogue",v)} items={options.dialogue}/></Field></> : <><Field label="ART TRADITION"><Select value={config.artTradition} onChange={v=>set("artTradition",v)} items={artTraditions}/></Field><Field label="RENDERING TECHNIQUE"><Select value={config.renderingTechnique} onChange={v=>set("renderingTechnique",v)} items={renderingTechniques}/></Field><Field label="VISUAL TREATMENT"><Select value={config.visualTreatment} onChange={v=>set("visualTreatment",v)} items={visualTreatments}/></Field><Field label="ILLUSTRATION DETAIL"><Select value={config.detail} onChange={v=>set("detail",v)} items={options.detail}/></Field><Field label="OUTFIT CONTINUITY"><input value={config.outfit} onChange={e=>set("outfit",e.target.value)}/></Field><Field label="CHARACTER IDENTITY NOTES"><textarea rows="3" value={config.characters} onChange={e=>set("characters",e.target.value)}/></Field><label className="ccp-lock-toggle"><input type="checkbox" checked={config.identityLock!==false} onChange={e=>set("identityLock",e.target.checked)}/> Strict character identity lock</label><Field label="AI PROVIDER"><Select value={provider} onChange={setProvider} items={["openai","venice","replicate"]}/></Field>{provider==="venice"&&<Field label="VENICE MODEL"><input value={veniceModel} onChange={e=>setVeniceModel(e.target.value)}/></Field>}</>}
            <div className="ccp-provider-foot"><span className={health.openai?"ready":""}>● OpenAI {health.openai?"ready":"key needed"}</span><span className={health.venice?"ready":""}>● Venice {health.venice?"ready":"not set"}</span><span className={health.replicate?"ready":""}>● Replicate {health.replicate?"ready":"not set"}</span></div>
          </aside>
        </div>
        {(busy||refining||error||result)&&<section className="ccp-output"><h2>Comic Output</h2>{error&&<div className="ccp-error"><AlertCircle size={16}/>{error}</div>}{result&&<div className="ccp-result"><img src={result} alt="Generated comic page"/><div><button className="ccp-outline-btn" onClick={()=>downloadImage(result)}><Download size={15}/> Download</button><button className="ccp-outline-btn" onClick={generate}><RefreshCw size={15}/> Regenerate</button></div></div>}</section>}
        {busy&&<div className="ccp-render-overlay"><div><div className="ccp-render-ring"><WandSparkles/></div><h2>Creating Your Comic…</h2><p>{status||"Crafting story, panels and illustrations…"}</p><div className="ccp-render-bar"><i/></div><small>Preparing references · Generating illustrations · Composing comic page</small></div></div>}
      </> : activeView === "characters" ? <section className="ccp-library-page"><div className="ccp-page-heading"><span className="ccp-kicker">YOUR CREATIVE CAST</span><h1>Character Library</h1><p>Save reusable character identities and reference sets.</p></div><div className="ccp-admin-panel"><div className="ccp-block-head"><h2>Saved character sets</h2><button onClick={()=>navTo("studio")}>+ Add from Studio</button></div>{saved.length?<div className="ccp-saved-grid">{saved.map(item=><article key={item.id}><div className="ccp-saved-image">{item.refs?.[0]?.url?<img src={item.refs[0].url} alt={item.name}/>:<Users/>}</div><b>{item.name}</b><small>{item.characterIds?.length||1} character records · {item.refs?.length||0} references</small><div><button onClick={()=>{useCharacter(item);navTo("studio");}}>Use in comic</button><button onClick={()=>deleteCharacterSet(item)}><Trash2 size={14}/></button></div></article>)}</div>:<div className="ccp-empty-admin"><Users/><b>Your character library is empty</b><span>Save a character set from Comic Studio to see it here.</span></div>}</div></section> : activeView === "gallery" ? <section className="ccp-library-page"><div className="ccp-page-heading"><span className="ccp-kicker">YOUR WORK</span><h1>My Comics</h1><p>Your recent generated comic pages.</p></div>{history.length?<div className="ccp-gallery-grid">{history.map(item=><button key={item.id} onClick={()=>{setResult(item.image);setConfig(item.config);navTo("studio");}}><img src={item.image} alt={item.title||"Comic page"}/><b>{item.title||item.config.style}</b></button>)}</div>:<div className="ccp-empty-admin"><ImagePlus/><b>No comics saved yet</b></div>}</section> : activeView === "writer" ? <section className="ccp-library-page"><div className="ccp-page-heading"><span className="ccp-kicker">STORY DEVELOPMENT</span><h1>AI Story Writer</h1><p>Build a story brief and send it into Comic Studio.</p></div><StoryWriter onUsePage={page=>{set("scene",page.scene);set("panels",page.panels);set("dialogue",page.dialogue);set("ending",page.ending);navTo("studio");}}/></section> : activeView === "editor" ? <section className="ccp-library-page"><div className="ccp-page-heading"><span className="ccp-kicker">PAGE COMPOSITION</span><h1>Panel Editor</h1><p>Adjust the panel count and arrangement before generating.</p></div><div className="ccp-admin-panel"><div className="ccp-panel-picks">{panelCounts.map(n=><button key={n} className={config.panels===n?"selected":""} onClick={()=>set("panels",n)}><span className={"ccp-mini-layout layout-"+n}>{Array.from({length:n},(_,i)=><i key={i}/>)}</span><small>{n} Panels</small></button>)}</div><Field label="PANEL ARRANGEMENT"><Select value={config.layout} onChange={v=>set("layout",v)} items={options.layout}/></Field><button className="ccp-gold-btn" onClick={()=>navTo("studio")}>Return to Comic Studio</button></div></section> : <section className="ccp-library-page"><div className="ccp-page-heading"><span className="ccp-kicker">PREFERENCES</span><h1>Settings</h1><p>Account and workspace settings.</p></div><div className="ccp-admin-panel"><p>Signed in as <b>{session.user.email}</b></p><button className="ccp-outline-btn" onClick={()=>supabase.auth.signOut()}><LogOut size={15}/> Sign out</button></div></section>}
      <footer className="ccp-footer">COMIC CREATOR PRO <span>Made for storytellers.</span></footer>
    </main>
  </div>;
}

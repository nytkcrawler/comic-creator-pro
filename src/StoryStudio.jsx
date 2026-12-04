import React, { useCallback, useEffect, useMemo, useState } from "react";
import { BookOpen, Plus, Trash2, WandSparkles, RefreshCw, ChevronRight, Layers3, CheckCircle2, Circle, AlertCircle } from "lucide-react";
import { supabase } from "./lib/supabase";

export default function StoryStudio({ onGeneratePage, savedCharacters = [], busy = false }) {
  const [series, setSeries] = useState([]);
  const [episodes, setEpisodes] = useState([]);
  const [pages, setPages] = useState([]);
  const [activeSeries, setActiveSeries] = useState("");
  const [activeEpisode, setActiveEpisode] = useState("");
  const [title, setTitle] = useState("");
  const [premise, setPremise] = useState("");
  const [genre, setGenre] = useState("Romance");
  const [episodeTitle, setEpisodeTitle] = useState("");
  const [synopsis, setSynopsis] = useState("");
  const [pageTitle, setPageTitle] = useState("");
  const [scene, setScene] = useState("");
  const [dialogue, setDialogue] = useState("");
  const [pagePanels, setPagePanels] = useState(8);
  const [panelBeats, setPanelBeats] = useState("");
  const [editingPage, setEditingPage] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const selectedSeries = useMemo(() => series.find(item => item.id === activeSeries), [series, activeSeries]);
  const selectedEpisode = useMemo(() => episodes.find(item => item.id === activeEpisode), [episodes, activeEpisode]);

  const loadSeries = useCallback(async () => {
    const { data, error: queryError } = await supabase.from("comic_series")
      .select("id,title,premise,genre,character_set_id,status,created_at").order("updated_at", { ascending: false });
    if (queryError) throw queryError;
    setSeries(data || []);
    if (!activeSeries && data?.length) setActiveSeries(data[0].id);
    if (activeSeries && !(data || []).some(item => item.id === activeSeries)) setActiveSeries(data?.[0]?.id || "");
  }, [activeSeries]);

  const loadEpisodes = useCallback(async () => {
    if (!activeSeries) { setEpisodes([]); setActiveEpisode(""); return; }
    const { data, error: queryError } = await supabase.from("comic_episodes")
      .select("id,series_id,episode_number,title,synopsis,page_count,status")
      .eq("series_id", activeSeries).order("episode_number", { ascending: true });
    if (queryError) throw queryError;
    setEpisodes(data || []);
    if (activeEpisode && !(data || []).some(item => item.id === activeEpisode)) setActiveEpisode(data?.[0]?.id || "");
    else if (!activeEpisode && data?.length) setActiveEpisode(data[0].id);
  }, [activeSeries, activeEpisode]);

  const loadPages = useCallback(async () => {
    if (!activeEpisode) { setPages([]); return; }
    const { data, error: queryError } = await supabase.from("comic_story_pages")
      .select("id,page_number,title,scene,dialogue,panel_plan,generation_config,comic_id,status")
      .eq("episode_id", activeEpisode).order("page_number", { ascending: true });
    if (queryError) throw queryError;
    setPages(data || []);
  }, [activeEpisode]);

  useEffect(() => { loadSeries().catch(err => setError(err.message)); }, [loadSeries]);
  useEffect(() => { loadEpisodes().catch(err => setError(err.message)); }, [loadEpisodes]);
  useEffect(() => { loadPages().catch(err => setError(err.message)); }, [loadPages]);

  async function createSeries() {
    if (!title.trim()) return setError("Give your comic series a title.");
    setLoading(true); setError(""); setNotice("");
    try {
      const { data: userData, error: userError } = await supabase.auth.getUser();
      if (userError || !userData?.user) throw new Error("Sign in again before creating a story.");
      const { data, error: insertError } = await supabase.from("comic_series").insert({
        user_id: userData.user.id, title: title.trim(), premise: premise.trim(), genre, character_set_id: null
      }).select("id,title,premise,genre,status,created_at").single();
      if (insertError) throw insertError;
      setSeries(items => [data, ...items]); setActiveSeries(data.id);
      setTitle(""); setPremise(""); setNotice("Story series created.");
    } catch (err) { setError(err.message || "Could not create the story."); }
    finally { setLoading(false); }
  }

  async function createEpisode() {
    if (!activeSeries || !episodeTitle.trim()) return setError("Choose a series and enter an episode title.");
    setLoading(true); setError(""); setNotice("");
    try {
      const { data: userData, error: userError } = await supabase.auth.getUser();
      if (userError || !userData?.user) throw new Error("Sign in again before creating an episode.");
      const nextNumber = Math.max(0, ...episodes.map(item => item.episode_number)) + 1;
      const { data, error: insertError } = await supabase.from("comic_episodes").insert({
        user_id: userData.user.id, series_id: activeSeries, episode_number: nextNumber,
        title: episodeTitle.trim(), synopsis: synopsis.trim(), page_count: 1
      }).select("id,series_id,episode_number,title,synopsis,page_count,status").single();
      if (insertError) throw insertError;
      setEpisodes(items => [...items, data]); setActiveEpisode(data.id);
      setEpisodeTitle(""); setSynopsis(""); setNotice("Episode created.");
    } catch (err) { setError(err.message || "Could not create the episode."); }
    finally { setLoading(false); }
  }

  async function savePage() {
    if (!activeEpisode || !pageTitle.trim() || !scene.trim()) return setError("Choose an episode and provide a page title and scene.");
    setLoading(true); setError(""); setNotice("");
    try {
      const { data: userData, error: userError } = await supabase.auth.getUser();
      if (userError || !userData?.user) throw new Error("Sign in again before saving a storyboard page.");
      const pageNumber = editingPage?.page_number || Math.max(0, ...pages.map(item => item.page_number)) + 1;
      const values = {
        user_id: userData.user.id, episode_id: activeEpisode, page_number: pageNumber,
        title: pageTitle.trim(), scene: scene.trim(), dialogue: dialogue.trim(),
        panel_plan: { count: Number(pagePanels), beats: panelBeats.split("\n").map(item => item.trim()).filter(Boolean), reading_order: "top-to-bottom", continuity: "preserve character identity, outfit and location" },
        status: editingPage?.status || "planned"
      };
      const query = editingPage
        ? supabase.from("comic_story_pages").update(values).eq("id", editingPage.id)
        : supabase.from("comic_story_pages").insert(values);
      const { error: saveError } = await query;
      if (saveError) throw saveError;
      setEditingPage(null); setPageTitle(""); setScene(""); setDialogue(""); setPagePanels(8); setPanelBeats("");
      await supabase.from("comic_episodes").update({ page_count: Math.max(selectedEpisode?.page_count || 1, pageNumber) }).eq("id", activeEpisode);
      await loadPages(); setNotice(editingPage ? "Storyboard page updated." : "Storyboard page added.");
    } catch (err) { setError(err.message || "Could not save this page."); }
    finally { setLoading(false); }
  }

  function editPage(page) {
    setEditingPage(page); setPageTitle(page.title || ""); setScene(page.scene || ""); setDialogue(page.dialogue || ""); setPagePanels(Number(page.panel_plan?.count) || 8); setPanelBeats((page.panel_plan?.beats || []).join("\n"));
  }

  async function deletePage(page) {
    if (!window.confirm("Delete this storyboard page? Generated comic artwork is not deleted.")) return;
    const { error: deleteError } = await supabase.from("comic_story_pages").delete().eq("id", page.id);
    if (deleteError) setError(deleteError.message); else { await loadPages(); setNotice("Storyboard page deleted."); }
  }

  async function generatePage(page) {
    if (!onGeneratePage || busy) return;
    setError(""); setNotice("");
    const { error: markError } = await supabase.from("comic_story_pages")
      .update({ status: "generating" }).eq("id", page.id);
    if (markError) return setError(markError.message);
    await loadPages();
    try {
      const selectedCharacter = savedCharacters.find(item => item.id === selectedSeries?.character_set_id);
      const storyContext = [
        "SERIES: " + (selectedSeries?.title || ""),
        selectedSeries?.premise ? "SERIES PREMISE: " + selectedSeries.premise : "",
        "EPISODE: " + (selectedEpisode?.title || ""),
        selectedEpisode?.synopsis ? "EPISODE SYNOPSIS: " + selectedEpisode.synopsis : "",
        "PAGE " + page.page_number + ": " + (page.title || ""),
        "PANEL COUNT: exactly " + (page.panel_plan?.count || 8),
        page.panel_plan?.beats?.length ? "PANEL-BY-PANEL STORYBOARD:\n" + page.panel_plan.beats.map((beat, index) => "Panel " + (index + 1) + ": " + beat).join("\n") : "",
        page.scene,
        page.dialogue ? "DIALOGUE DIRECTION: " + page.dialogue : ""
      ].filter(Boolean).join("\n\n");
      const generated = await onGeneratePage({ scene: storyContext, panels: page.panel_plan?.count || 8, refs: selectedCharacter ? selectedCharacter.refs : undefined });
      if (!generated?.id) throw new Error("The image was generated but its saved comic record was not returned.");
      const { error: updateError } = await supabase.from("comic_story_pages")
        .update({ status: "generated", comic_id: generated.id }).eq("id", page.id);
      if (updateError) throw updateError;
      const { data: pageStates } = await supabase.from("comic_story_pages").select("status").eq("episode_id", activeEpisode);
      const allGenerated = (pageStates || []).length > 0 && pageStates.every(item => item.status === "generated");
      await supabase.from("comic_episodes").update({ status: allGenerated ? "completed" : "in_progress" }).eq("id", activeEpisode);
      setNotice("Page generated and linked to your episode.");
      await loadPages();
    } catch (err) {
      await supabase.from("comic_story_pages").update({ status: "failed" }).eq("id", page.id);
      setError(err.message || "Page generation failed."); await loadPages();
    }
  }

  async function deleteEpisode() {
    if (!selectedEpisode || !window.confirm("Delete this episode and its storyboard? Generated comic images remain in your gallery.")) return;
    const { error: deleteError } = await supabase.from("comic_episodes").delete().eq("id", activeEpisode);
    if (deleteError) setError(deleteError.message);
    else { setActiveEpisode(""); await loadEpisodes(); setNotice("Episode deleted."); }
  }

  async function deleteSeries() {
    if (!selectedSeries || !window.confirm("Delete this series, its episodes and storyboard plans? Generated comic images remain in your gallery.")) return;
    const { error: deleteError } = await supabase.from("comic_series").delete().eq("id", activeSeries);
    if (deleteError) setError(deleteError.message);
    else { setActiveSeries(""); setActiveEpisode(""); await loadSeries(); setNotice("Series deleted."); }
  }

  return <section id="story-studio" className="story-studio-section">
    <div className="section-heading"><div><span className="step">04</span><div><h2>Story & Episode Studio</h2><p>Build a continuing comic, plan its pages and generate each page in sequence.</p></div></div></div>
    {error && <div className="story-feedback error"><AlertCircle size={15}/>{error}</div>}
    {notice && <div className="story-feedback success"><CheckCircle2 size={15}/>{notice}</div>}
    <div className="story-grid">
      <div className="panel-card story-card">
        <div className="card-heading"><span className="icon-tile"><BookOpen size={18}/></span><div><h3>Series bible</h3><p>Store the premise and genre for a continuing story.</p></div></div>
        <label className="field"><span className="field-label">SERIES TITLE</span><input value={title} onChange={e => setTitle(e.target.value)} placeholder="e.g. The Rain Between Us"/></label>
        <label className="field"><span className="field-label">PREMISE</span><textarea rows="3" value={premise} onChange={e => setPremise(e.target.value)} placeholder="The central story, setting, conflict and character relationships…"/></label>
        <label className="field"><span className="field-label">GENRE</span><select value={genre} onChange={e => setGenre(e.target.value)}>{["Romance","Drama","Fantasy","Action","Mystery","Thriller","Horror","Science Fiction","Slice of Life","Historical"].map(item => <option key={item}>{item}</option>)}</select></label>
        <button className="outline-btn" disabled={loading} onClick={createSeries}><Plus size={15}/> Create series</button>
        <label className="field"><span className="field-label">YOUR SERIES</span><select value={activeSeries} onChange={e => { setActiveSeries(e.target.value); setActiveEpisode(""); }}>{series.map(item => <option key={item.id} value={item.id}>{item.title}</option>)}</select></label>
        <label className="field"><span className="field-label">LINK CHARACTER BIBLE</span><select value={selectedSeries?.character_set_id || ""} disabled={!selectedSeries} onChange={async e => { const value = e.target.value || null; const { error: updateError } = await supabase.from("comic_series").update({ character_set_id: value }).eq("id", activeSeries); if (updateError) setError(updateError.message); else { setSeries(items => items.map(item => item.id === activeSeries ? { ...item, character_set_id: value } : item)); setNotice("Character Bible linked to this series."); } }}><option value="">Use current studio references</option>{savedCharacters.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select><small>When a series is linked to a saved character setup, its identity and reference images are reused for every generated page.</small></label>
        {selectedSeries && <div className="story-summary"><b>{selectedSeries.title}</b><p>{selectedSeries.premise || "No premise added yet."}</p><button className="icon-button" onClick={deleteSeries}><Trash2 size={14}/> Delete series</button></div>}
      </div>
      <div className="panel-card story-card">
        <div className="card-heading"><span className="icon-tile"><Layers3 size={18}/></span><div><h3>Episodes</h3><p>Break a series into chapters or episodes.</p></div></div>
        <label className="field"><span className="field-label">EPISODE TITLE</span><input value={episodeTitle} onChange={e => setEpisodeTitle(e.target.value)} placeholder="e.g. The First Encounter"/></label>
        <label className="field"><span className="field-label">EPISODE SYNOPSIS</span><textarea rows="3" value={synopsis} onChange={e => setSynopsis(e.target.value)} placeholder="What happens in this episode?"/></label>
        <button className="outline-btn" disabled={loading || !activeSeries} onClick={createEpisode}><Plus size={15}/> Add episode</button>
        <label className="field"><span className="field-label">SELECT EPISODE</span><select value={activeEpisode} onChange={e => setActiveEpisode(e.target.value)}>{episodes.map(item => <option key={item.id} value={item.id}>{String(item.episode_number).padStart(2,"0")} · {item.title}</option>)}</select></label>
        {selectedEpisode && <div className="story-summary"><b>Episode {selectedEpisode.episode_number}: {selectedEpisode.title}</b><p>{selectedEpisode.synopsis || "No synopsis added yet."}</p><button className="icon-button" onClick={deleteEpisode}><Trash2 size={14}/> Delete episode</button></div>}
      </div>
    </div>
    <div className="panel-card story-page-editor">
      <div className="card-heading"><span className="icon-tile"><WandSparkles size={18}/></span><div><h3>{editingPage ? "Edit storyboard page" : "Plan a comic page"}</h3><p>Each planned page becomes one complete generated comic image.</p></div></div>
      <div className="story-form-grid">
        <label className="field"><span className="field-label">PAGE TITLE</span><input value={pageTitle} onChange={e => setPageTitle(e.target.value)} placeholder="e.g. An Unexpected Reunion"/></label>
        <label className="field"><span className="field-label">SCENE / VISUAL BEAT</span><textarea rows="4" value={scene} onChange={e => setScene(e.target.value)} placeholder="Describe the setting, actions, camera beats and continuity…"/></label>
        <label className="field"><span className="field-label">PAGE PANEL COUNT</span><select value={pagePanels} onChange={e => setPagePanels(Number(e.target.value))}>{[1,2,3,4,5,6,7,8,9,12].map(count => <option key={count} value={count}>{count} panels</option>)}</select><small>One complete generated image will contain this exact requested panel count.</small></label>
        <label className="field"><span className="field-label">PANEL-BY-PANEL BEATS</span><textarea rows="5" value={panelBeats} onChange={e => setPanelBeats(e.target.value)} placeholder={"One line per panel, in reading order. Example:\nWide shot: establish the rainy street\nClose-up: she notices him\nMedium shot: he steps closer"} /><small>Write one visual beat per line. These instructions are added to the single-page generation prompt.</small></label>
        <label className="field"><span className="field-label">DIALOGUE DIRECTION</span><textarea rows="2" value={dialogue} onChange={e => setDialogue(e.target.value)} placeholder="Optional dialogue, narration or speech direction…"/></label>
      </div>
      <div className="story-actions"><button className="generate-btn" disabled={loading || !activeEpisode} onClick={savePage}>{loading ? "Saving…" : <><Plus size={16}/> {editingPage ? "Update page plan" : "Add page to storyboard"}</>}</button>{editingPage && <button className="outline-btn" onClick={() => { setEditingPage(null); setPageTitle(""); setScene(""); setDialogue(""); setPagePanels(8); setPanelBeats(""); }}>Cancel edit</button>}</div>
    </div>
    <div className="panel-card story-board">
      <div className="card-heading"><span className="icon-tile"><Layers3 size={18}/></span><div><h3>Episode storyboard</h3><p>{pages.length} planned page{pages.length === 1 ? "" : "s"} · one image per page</p></div><button className="icon-button" onClick={() => loadPages().catch(err => setError(err.message))}><RefreshCw size={15}/></button></div>
      {!activeEpisode ? <div className="empty-gallery"><BookOpen size={22}/><b>Create or select an episode</b><span>Your page plans will appear here.</span></div> : pages.length === 0 ? <div className="empty-gallery"><Layers3 size={22}/><b>No pages planned yet</b><span>Add the first scene above to begin your episode.</span></div> :
        <div className="story-page-list">{pages.map(page => <article className="story-page-item" key={page.id}>
          <div className="story-page-number">{String(page.page_number).padStart(2,"0")}</div>
          <div className="story-page-copy"><b>{page.title || "Untitled page"}</b><p>{page.scene}</p><small>{page.status === "generated" ? "Generated and saved" : page.status === "generating" ? "Generating…" : page.status === "failed" ? "Generation failed" : "Planned"}{page.comic_id ? " · Linked to gallery" : ""}</small></div>
          <div className="story-page-actions">
            {page.status === "generated" ? <CheckCircle2 size={18}/> : page.status === "generating" ? <RefreshCw size={18} className="spin"/> : <button className="icon-button" title="Generate page" disabled={busy} onClick={() => generatePage(page)}><WandSparkles size={16}/></button>}
            <button className="icon-button" title="Edit page" onClick={() => editPage(page)}><ChevronRight size={16}/></button>
            <button className="icon-button" title="Delete page plan" onClick={() => deletePage(page)}><Trash2 size={14}/></button>
          </div>
        </article>)}</div>}
    </div>
  </section>;
}

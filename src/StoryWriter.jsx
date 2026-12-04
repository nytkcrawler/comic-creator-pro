import React, { useMemo, useState } from "react";
import { BookOpen, WandSparkles, LoaderCircle, ChevronDown, ChevronUp, Copy, ArrowUpRight, Sparkles, AlertCircle } from "lucide-react";
import { supabase } from "./lib/supabase";

const genres = ["Romance","Passionate Romance","Romantic Comedy","Drama","Dark Romance","Thriller","Mystery","Horror","Fantasy","Adventure","Action","Historical","Science Fiction","Slice of Life","Supernatural","Psychological Drama"];
const endings = ["Romantic payoff","Emotional resolution","Dramatic reveal","Action climax","Cliffhanger","Unexpected twist","Open ending"];
const panels = [1,2,3,4,5,6,7,8,9,12];

export default function StoryWriter({ onUsePage }) {
  const [idea,setIdea] = useState("");
  const [genre,setGenre] = useState("Romance");
  const [tone,setTone] = useState("Cinematic, emotional and character-driven");
  const [pageCount,setPageCount] = useState(4);
  const [panelCount,setPanelCount] = useState(8);
  const [ending,setEnding] = useState("Romantic payoff");
  const [characters,setCharacters] = useState("");
  const [style,setStyle] = useState("Keep the visual style open for the Comic Studio settings");
  const [script,setScript] = useState(null);
  const [expanded,setExpanded] = useState(0);
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState("");
  const [notice,setNotice] = useState("");

  const totalPanels = useMemo(() => (script?.pages || []).reduce((sum,page)=>sum + (page.panels?.length || 0),0),[script]);

  async function writeStory() {
    if (!idea.trim()) { setError("Start with a story idea or a scene you want to explore."); return; }
    setBusy(true); setError(""); setNotice(""); setScript(null);
    try {
      const { data, error: authError } = await supabase.auth.getSession();
      if (authError || !data?.session) throw new Error("Your sign-in session expired. Please sign in again.");
      const response = await fetch("/api/story-write", {
        method:"POST",
        headers:{"Content-Type":"application/json",Authorization:"Bearer " + data.session.access_token},
        body:JSON.stringify({idea,genre,tone,pageCount,panelCount,ending,characters,style})
      });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error || "The AI story writer could not complete this script.");
      if (!payload.script?.pages?.length) throw new Error("The story response did not contain any pages. Please try again.");
      setScript(payload.script); setExpanded(0); setNotice("Your comic script is ready. Edit the idea and regenerate any time.");
    } catch (err) { setError(err.message || "Story writing failed."); }
    finally { setBusy(false); }
  }

  function usePage(page,index) {
    const panelBrief = (page.panels || []).map((panel,i) =>
      "Panel " + (i+1) + " | " + panel.shot + ": " + panel.visual + (panel.dialogue ? " | Dialogue: " + panel.dialogue : "") + (panel.narration ? " | Narration: " + panel.narration : "")
    ).join("\n");
    onUsePage?.({
      scene: [script.title, "STORY CONTEXT: " + (script.logline || script.premise || idea), "PAGE " + (index+1) + ": " + page.title, page.scene, "VISUAL STORYBOARD:\n" + panelBrief, "CONTINUITY: " + (script.continuity || "Preserve character identity, outfits, props and location.")].filter(Boolean).join("\n\n"),
      panels: page.panel_count || panelCount,
      dialogue: "Dialogue and Narration",
      ending
    });
    setNotice("Page brief sent to Comic Studio. Your selected image provider will render it as one complete page.");
    document.getElementById("comic-studio")?.scrollIntoView({behavior:"smooth",block:"start"});
  }

  async function copyScript() {
    if (!script) return;
    const text = [script.title,script.logline,script.premise,...(script.pages || []).map((page,i)=>"PAGE "+(i+1)+": "+page.title+"\n"+page.scene+"\n"+(page.panels || []).map((p,j)=>"Panel "+(j+1)+" ("+p.shot+"): "+p.visual+" "+(p.dialogue || "")).join("\n"))].filter(Boolean).join("\n\n");
    try { await navigator.clipboard.writeText(text); setNotice("Full script copied to clipboard."); } catch { setError("Clipboard access was blocked by your browser."); }
  }

  return <section id="story-writer" className="story-writer-section">
    <div className="section-heading"><div><span className="step">04</span><div><h2>AI Story Writer</h2><p>Turn a spark of an idea into a complete, panel-by-panel comic script.</p></div></div><span className="writer-tag"><Sparkles size={12}/> AI powered</span></div>
    <div className="writer-layout">
      <div className="panel-card writer-form">
        <div className="card-heading"><span className="icon-tile"><BookOpen size={18}/></span><div><h3>Build your story</h3><p>Give the writer a premise. It handles structure, pacing and dialogue.</p></div></div>
        <label className="field"><span className="field-label">YOUR STORY IDEA</span><textarea rows="5" value={idea} onChange={e=>setIdea(e.target.value)} placeholder="Example: Two former lovers unexpectedly meet during a citywide power cut. Neither has admitted why they really separated…"/></label>
        <div className="writer-fields">
          <label className="field"><span className="field-label">GENRE</span><select value={genre} onChange={e=>setGenre(e.target.value)}>{genres.map(x=><option key={x}>{x}</option>)}</select></label>
          <label className="field"><span className="field-label">ENDING</span><select value={ending} onChange={e=>setEnding(e.target.value)}>{endings.map(x=><option key={x}>{x}</option>)}</select></label>
          <label className="field"><span className="field-label">NUMBER OF PAGES</span><select value={pageCount} onChange={e=>setPageCount(Number(e.target.value))}>{[1,2,3,4,5,6,8,10,12].map(x=><option key={x} value={x}>{x} pages</option>)}</select></label>
          <label className="field"><span className="field-label">PANELS PER PAGE</span><select value={panelCount} onChange={e=>setPanelCount(Number(e.target.value))}>{panels.map(x=><option key={x} value={x}>{x} panels</option>)}</select></label>
        </div>
        <label className="field"><span className="field-label">CHARACTER NOTES (OPTIONAL)</span><textarea rows="3" value={characters} onChange={e=>setCharacters(e.target.value)} placeholder="Names only if supplied, personalities, relationships, appearance and outfit continuity…"/></label>
        <label className="field"><span className="field-label">EMOTIONAL TONE</span><input value={tone} onChange={e=>setTone(e.target.value)} placeholder="e.g. slow-burn, tense, tender, funny"/></label>
        <label className="field"><span className="field-label">ART DIRECTION NOTE (OPTIONAL)</span><input value={style} onChange={e=>setStyle(e.target.value)}/></label>
        <button className="generate-btn" disabled={busy || !idea.trim()} onClick={writeStory}>{busy ? <><LoaderCircle className="spin" size={18}/> Writing your story…</> : <><WandSparkles size={18}/> Write complete comic script</>}</button>
        <small className="generate-foot">Creates story text only. Image generation happens separately when you send a page to Comic Studio.</small>
      </div>
      <div className="writer-results">
        {error && <div className="story-feedback error"><AlertCircle size={15}/>{error}</div>}
        {notice && <div className="story-feedback success">{notice}</div>}
        {!script && <div className="writer-empty"><div className="writer-orbit"><BookOpen size={28}/></div><b>Your next comic begins with an idea.</b><p>The writer will build a logline, story premise, continuity notes and a full page-by-page storyboard.</p></div>}
        {script && <div className="panel-card writer-script">
          <div className="writer-script-top"><div><span className="step">SCRIPT READY</span><h3>{script.title || "Untitled comic"}</h3><p>{script.logline}</p></div><button className="outline-btn" onClick={copyScript}><Copy size={14}/> Copy script</button></div>
          {script.premise && <div className="writer-premise"><b>Story premise</b><p>{script.premise}</p></div>}
          {script.continuity && <div className="writer-premise"><b>Continuity bible</b><p>{script.continuity}</p></div>}
          <div className="writer-stats"><span>{script.pages.length} pages</span><span>{totalPanels} panel beats</span><span>{script.genre || genre}</span></div>
          <div className="writer-page-list">{script.pages.map((page,index)=><article className="writer-page" key={index}>
            <button className="writer-page-head" onClick={()=>setExpanded(expanded===index?-1:index)}><span className="writer-page-number">{String(index+1).padStart(2,"0")}</span><span className="writer-page-title"><b>{page.title || "Page "+(index+1)}</b><small>{page.scene}</small></span>{expanded===index?<ChevronUp size={17}/>:<ChevronDown size={17}/>}</button>
            {expanded===index && <div className="writer-panel-beats">{(page.panels || []).map((panel,i)=><div className="writer-beat" key={i}><span>{String(i+1).padStart(2,"0")}</span><div><b>{panel.shot || "Cinematic shot"}</b><p>{panel.visual}</p>{panel.dialogue && <small>“{panel.dialogue}”</small>}{panel.narration && <small className="writer-narration">{panel.narration}</small>}</div></div>)}<button className="primary-small" onClick={()=>usePage(page,index)}><ArrowUpRight size={15}/> Use this page in Comic Studio</button></div>}
          </article>)}</div>
        </div>}
      </div>
    </div>
  </section>;
}

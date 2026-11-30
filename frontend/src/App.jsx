import {createContext, useContext, useLayoutEffect, useRef, useState} from 'react'
import {Link, NavLink, Navigate, Route, Routes} from 'react-router-dom'
import {ArrowRight, BookOpen, Building2, CheckCircle2, FileText, GraduationCap, HeartHandshake, Info, Landmark, Megaphone, Menu, Scale, Search, ShieldCheck, UserRound} from 'lucide-react'
import {translateDom} from './i18n'
import SearchPage, {HomeSearchBox} from './LiveSearchPage.jsx'
import ComparePage from './ComparePage.jsx'

const LanguageContext=createContext({language:'en',setLanguage:()=>{}})
const notice='AI-extracted claims are linked to retrieved public sources but are not independently verified. Always check the original source.'

function Logo(){return <Link to="/" className="brand"><span className="brand-mark"><Scale size={19}/></span><span>votelens<span className="brand-ai"> AI</span></span></Link>}

function Navbar(){
  const[open,setOpen]=useState(false);const{language,setLanguage}=useContext(LanguageContext)
  return <header className="topbar"><div className="nav-inner"><Logo/>
    <button className="mobile-menu icon-btn" aria-label="Toggle navigation" aria-expanded={open} onClick={()=>setOpen(!open)}><Menu/></button>
    <nav className={open?'nav-links open':'nav-links'} aria-label="Main navigation">{[['Home','/'],['Research','/research'],['Compare','/compare'],['Methodology','/methodology']].map(([label,path])=><NavLink key={path} to={path} end={path==='/'} onClick={()=>setOpen(false)} className={({isActive})=>isActive?'nav-link active':'nav-link'}>{label}</NavLink>)}</nav>
    <div className="nav-actions"><label className="language-control"><span>Language</span><select value={language} aria-label="Language" onChange={e=>setLanguage(e.target.value)}><option value="en">English</option><option value="ur">اردو</option></select></label><Link className="nav-cta" to="/research"><Search size={16}/> Start research <ArrowRight size={15}/></Link></div>
  </div></header>
}

function Footer(){return <footer className="footer"><div className="footer-inner"><Logo/><div className="footer-links"><Link to="/methodology">Methodology</Link><span>Pakistan candidate research</span></div></div><p>{notice}</p></footer>}

const reportSections=[
  [UserRound,'Candidate identity'],[GraduationCap,'Education'],[Landmark,'Political history'],[CheckCircle2,'Documented achievements'],
  [Scale,'Legal history'],[Building2,'Disclosed assets'],[Megaphone,'Promises & manifesto'],[HeartHandshake,'Issue focus'],
]

function Home(){
  return <main>
    <section className="hero"><div className="hero-grid"><div className="hero-copy">
      <div className="eyebrow"><span className="pulse-dot"/> PUBLIC INFORMATION. CLEAR SOURCES.</div>
      <h1>Know the candidate. <em>Examine the evidence.</em></h1>
      <p className="hero-desc">Search a Pakistani political candidate by name. VoteLens AI retrieves public web sources and organizes what they say into eight categories, with every claim linked to its source.</p>
      <HomeSearchBox/>
      <div className="microcopy"><ShieldCheck size={16}/> AI-extracted claims are source-linked, not independently verified.</div>
      <Link to="/compare" className="text-link home-compare-link">Compare two politicians side by side <ArrowRight size={15}/></Link>
    </div>
    <div className="hero-aside"><div className="aside-top"><div className="aside-label"><span className="live-dot"/> RESEARCH PRINCIPLES</div><span className="aside-date">BETA</span></div>
      <div className="snapshot-main"><div className="snapshot-icon"><FileText size={22}/></div><div><strong>Sources first.<br/>Context always.</strong><p>Every claim shows where it came from.</p></div></div>
      <div className="snapshot-divider"/>
      <div className="snapshot-row"><div className="mini-source official"><Landmark size={15}/></div><div><b>Official sources prioritized</b><span>ECP and assembly sites searched first</span></div></div>
      <div className="snapshot-row"><div className="mini-source report"><BookOpen size={15}/></div><div><b>Allegations are labeled</b><span>Never presented as proven crimes</span></div></div>
      <div className="snapshot-footer"><ShieldCheck size={14}/> No rankings. No voting advice.</div>
    </div></div></section>
    <section className="how-section"><div className="section-top"><div className="eyebrow">HOW IT WORKS</div><h2>From public sources to a structured report.</h2></div>
      <div className="steps-grid">{[['01','Search a candidate','Enter a name and, optionally, a province or region.'],['02','Sources are retrieved','Tavily searches the public web, prioritizing official Pakistani sources.'],['03','Claims are organized','Gemini extracts claims only from retrieved sources and links each to its source.']].map(([n,title,desc])=><div className="step" key={n}><span>{n}</span><div><h3>{title}</h3><p>{desc}</p></div><ArrowRight size={17}/></div>)}</div>
    </section>
    <section className="category-section"><div className="section-heading"><div><div className="eyebrow">WHAT EACH REPORT COVERS</div><h2>Eight categories, one report.</h2></div></div>
      <div className="category-grid">{reportSections.map(([Icon,label])=><div className="category-tile category-tile-static" key={label}><div className="category-icon"><Icon size={19}/></div><div><b>{label}</b><span>Source-linked claims</span></div></div>)}</div>
    </section>
    <div className="principle-banner"><div className="principle-mark"><Scale size={22}/></div><div><b>Evidence is a starting point, not a verdict.</b><p>VoteLens AI does not rank candidates or recommend how you should vote.</p></div><Link to="/methodology" className="text-link">How we work <ArrowRight size={15}/></Link></div>
  </main>
}

const methodItems=[
  ['1. Source retrieval','Tavily, a web search API, runs two searches per request: a general search and a search restricted to official Pakistani domains (Election Commission of Pakistan, National Assembly, Supreme Court and the provincial assemblies). Up to 12 sources are kept, with official sources listed first.'],
  ['2. Structured extraction','Google Gemini reads only the retrieved source text and returns claims in eight categories. It is instructed not to use prior knowledge, not to infer facts, and not to merge people with similar names.'],
  ['3. Source linking','Every claim must reference one of the retrieved sources. Claims that point to a source that was not retrieved are discarded. Each claim shows its source title, publisher, date and link.'],
  ['What source linking does not mean','A link shows where a statement came from. It does not prove the statement is true, complete or current. Sources can be outdated, biased or wrong, and the AI can misread or omit context. VoteLens AI is not a fact-checking authority.'],
  ['Legal information','Legal claims use explicit labels: Allegation, Under Investigation, Charged, Pending, Convicted, Acquitted, Dismissed, Appealed, Overturned, or Unable to Verify. A label reflects what one source reported at its publication date, not necessarily the current status. An allegation is not proof of wrongdoing. Check court records before relying on any legal claim.'],
  ['Missing information','"Not found in retrieved sources" means only that the retrieved sources did not mention it. It is not evidence that something did or did not happen.'],
  ['Side-by-side comparison','Compare researches each politician independently with the same pipeline, then shows their findings next to each other. An AI summary lists similarities and differences only when it can cite findings for both politicians; uncited statements and verdict language are removed. Categories without evidence for both are marked as not compared, and older or undated findings are flagged as possibly outdated.'],
  ['Neutrality','VoteLens AI does not score or rank candidates, declares no winner in comparisons, and never recommends how to vote.'],
  ['Privacy','Searches are not tied to accounts. Reports are held in temporary server memory for about 15 minutes and are not stored in a database. Photo-based identification is intentionally not offered.'],
]

function Methodology(){return <main className="page-shell">
  <div className="breadcrumb"><Link to="/">Home</Link> › Methodology</div>
  <div className="method-hero"><div className="eyebrow">METHODOLOGY & LIMITATIONS</div><h1>Clear sources.<br/><em>Room for your judgment.</em></h1><p>How VoteLens AI builds a candidate report, and what it cannot tell you.</p><div className="method-disclaimer"><ShieldCheck size={17}/><span>No candidate rankings or voting recommendations.</span></div></div>
  <div className="method-layout"><aside className="method-nav"><span className="eyebrow">DESIGN PRINCIPLES</span>{['Search public sources','Link every claim','Label legal status carefully','Show missing information','Keep decisions independent'].map((x,i)=><div className="method-item" key={x}><span>0{i+1}</span><p>{x}</p></div>)}</aside>
    <div className="method-content"><div className="demo-banner"><Info size={17}/><span>{notice}</span></div><h2>How a report is produced</h2>
      <div className="method-copy">{methodItems.map(([title,body])=><article className="method-item" key={title}><span><CheckCircle2 size={17}/></span><p><b>{title}</b><br/>{body}</p></article>)}</div>
    </div></div>
</main>}

function NotFound(){return <main className="page-shell not-found"><span className="eyebrow">PAGE NOT FOUND</span><h1>We couldn’t find that page.</h1><Link className="btn btn-primary" to="/research">Back to research <ArrowRight size={16}/></Link></main>}

export default function App(){
  const[language,setLanguage]=useState('en'),rootRef=useRef(null)
  useLayoutEffect(()=>{const root=rootRef.current;if(!root)return;const direction=language==='ur'?'rtl':'ltr';document.documentElement.lang=language;document.documentElement.dir=direction;root.lang=language;root.dir=direction;translateDom(root,language);const observer=new MutationObserver(()=>translateDom(root,language));observer.observe(root,{subtree:true,childList:true,characterData:true,attributes:true,attributeFilter:['placeholder','aria-label','title','alt']});return()=>observer.disconnect()},[language])
  return <LanguageContext.Provider value={{language,setLanguage}}><div className="app" ref={rootRef} lang={language} dir={language==='ur'?'rtl':'ltr'}><Navbar/>
    <Routes>
      <Route path="/" element={<Home/>}/>
      <Route path="/research" element={<SearchPage/>}/>
      <Route path="/methodology" element={<Methodology/>}/>
      <Route path="/compare" element={<ComparePage/>}/>
      {/* Former demo-only candidate profile pages now redirect to live research. */}
      <Route path="/candidate/*" element={<Navigate to="/research" replace/>}/>
      <Route path="*" element={<NotFound/>}/>
    </Routes><Footer/></div></LanguageContext.Provider>
}

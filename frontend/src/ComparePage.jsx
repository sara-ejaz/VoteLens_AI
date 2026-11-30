import { useState } from 'react'
import { AlertCircle, AlertTriangle, ArrowRight, CheckCircle2, ExternalLink, GitCompareArrows, Info, RotateCcw, ShieldCheck } from 'lucide-react'
import { Link } from 'react-router-dom'
import { regions } from './data'
import { ResearchProgress } from './LiveSearchPage.jsx'
import { compareCandidates } from './researchApi'
import { ClaimCard, SourcesList, safeSourceUrl } from './ResearchReport.jsx'

const compareProgressSteps = [
  [0, 'Searching public sources for both politicians separately'],
  [4000, 'Searching official sources (ECP, National and Provincial Assemblies)'],
  [8000, 'Extracting source-linked claims for each politician'],
  [16000, 'Comparing documented findings and linking every statement to its sources'],
]

// Analysis themes requested for the comparison summary, mapped onto the eight research categories.
const analysisThemes = [
  ['Background and qualifications', ['candidateIdentity', 'education']],
  ['Political experience', ['politicalHistory']],
  ['Documented achievements', ['achievements']],
  ['Publicly stated promises', ['manifestoAndPromises']],
  ['Issue focus', ['politicalIssueFocus']],
  ['Legal and asset information', ['legalHistory', 'assets']],
]

const researchStatusText = {
  completed: 'Research completed',
  no_sources: 'No usable sources found',
  extraction_failed: 'Extraction unavailable',
  failed: 'Research failed',
}

const emptySide = { candidateName: '', region: '' }
const normalizeName = (name) => name.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, ' ').replace(/\s+/g, ' ').trim()

function formatDate(value) {
  if (!value) return 'Date not available'
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString()
}

function CandidateInput({ side, value, onChange, disabled }) {
  const label = `Politician ${side.toUpperCase()}`
  return <fieldset className={`cmp-input-card is-${side}`} disabled={disabled}>
    <legend>{label}</legend>
    <label className="cmp-field"><span>Full name</span>
      <input value={value.candidateName} maxLength={120} placeholder="Enter full name" aria-label={`${label} full name`}
        onChange={(event) => onChange({ ...value, candidateName: event.target.value })}/>
    </label>
    <label className="region-field"><span>Province (optional)</span>
      <select value={value.region} aria-label={`${label} province, optional`} onChange={(event) => onChange({ ...value, region: event.target.value })}>
        <option value="">All Pakistan</option>{regions.map((item) => <option key={item} value={item}>{item}</option>)}
      </select>
    </label>
  </fieldset>
}

function Citation({ citation, sides }) {
  const url = safeSourceUrl(citation.sourceUrl)
  const name = sides[citation.side]?.candidateName || citation.side.toUpperCase()
  const text = `${citation.side.toUpperCase()} · ${citation.sourceId}${citation.legalStatus ? ` · ${citation.legalStatus}` : ''}`
  const title = `${name}: ${citation.sourceTitle || 'Retrieved source'}${citation.publicationDate ? ` (${citation.publicationDate})` : ''}`
  return url
    ? <a className={`cmp-citation is-${citation.side}`} href={url} target="_blank" rel="noreferrer" title={title} aria-label={`Open source for ${title}`}>{text} <ExternalLink size={11}/></a>
    : <span className={`cmp-citation is-${citation.side}`} title={title}>{text}</span>
}

function StatementList({ statements, sides }) {
  return <ul className="cmp-statements">{statements.map((statement, index) => <li key={`${statement.category}-${statement.type}-${index}`}>
    <span className={`cmp-statement-type is-${statement.type}`}>{statement.type === 'similarity' ? 'Similarity' : 'Difference'}</span>
    <p>{statement.text}</p>
    <div className="cmp-citations"><span>Sources:</span>{statement.citations.map((citation) => <Citation key={citation.claimId} citation={citation} sides={sides}/>)}</div>
  </li>)}</ul>
}

function CandidateSummary({ side }) {
  const report = side.report
  const claimCount = report ? ['candidateIdentity', 'education', 'politicalHistory', 'achievements', 'legalHistory', 'assets', 'manifestoAndPromises', 'politicalIssueFocus']
    .reduce((total, key) => total + (Array.isArray(report[key]) ? report[key].length : 0), 0) : 0
  const officialCount = (report?.sources || []).filter((source) => source.sourceType === 'official').length
  const ok = side.researchStatus === 'completed'
  return <article className={`cmp-person is-${side.side}`}>
    <span className="cmp-side-label">{side.label}</span>
    <h3>{side.candidateName}</h3>
    <p className="cmp-person-region">{side.region ? `Province searched: ${side.region}` : 'Searched across Pakistan'}</p>
    <span className={`research-report-status ${ok ? 'is-success' : side.researchStatus === 'no_sources' ? 'is-empty' : 'is-warning'}`}>{researchStatusText[side.researchStatus] || side.researchStatus}</span>
    {side.error && <p className="cmp-person-error"><AlertCircle size={14}/> {side.error.message}</p>}
    <dl className="cmp-person-stats">
      <div><dt>Sources</dt><dd>{report?.sourceCount ?? 0}</dd></div>
      <div><dt>Official</dt><dd>{officialCount}</dd></div>
      <div><dt>Claims</dt><dd>{claimCount}</dd></div>
    </dl>
    <p className="cmp-person-time">Researched: {side.generatedAt ? formatDate(side.generatedAt) : 'Not completed'}{side.reusedRecentResearch ? ' · reused from a recent search' : ''}</p>
  </article>
}

function SideColumn({ side, category }) {
  const coverage = category.coverage[side.side]
  const claims = Array.isArray(side.report?.[category.key]) ? side.report[category.key] : []
  const sourceTypes = new Map((side.report?.sources || []).map((source) => [source.sourceId, source.sourceType]))
  const legal = category.legalStatusSummary?.[side.side] || []
  return <div className={`cmp-column is-${side.side}`}>
    <div className="cmp-column-label"><span>{side.label}</span> {side.candidateName}</div>
    {legal.length > 0 && <p className="cmp-legal-summary">Source-reported statuses: {legal.map(({ status, count }) => `${count} × ${status}`).join(', ')}</p>}
    {coverage === 'unavailable' && <p className="research-empty-value">Research unavailable for this politician, so no findings are shown.</p>}
    {coverage === 'not_found' && <div className="research-empty-value cmp-not-found"><b>Information not found</b>
      {category.key === 'legalHistory' && <span>No legal record in retrieved sources does not mean no cases exist.</span>}
      {category.key === 'assets' && <span>A missing asset declaration does not mean zero assets.</span>}
    </div>}
    {claims.length > 0 && <div className="research-claims">{claims.map((claim) => <ClaimCard key={claim.claimId} claim={claim} sectionKey={category.key} sourceType={sourceTypes.get(claim.sourceId)}/>)}</div>}
  </div>
}

function ComparisonAnalysis({ analysis, sides }) {
  return <section className="cmp-analysis" aria-labelledby="cmp-analysis-title">
    <div className="research-section-heading"><h3 id="cmp-analysis-title">Evidence-based comparison</h3><span>AI-generated · not independently verified</span></div>
    <p className="cmp-analysis-note"><Info size={15}/> Each statement must cite findings for both politicians. Statements without that support, and any ranking or verdict language, are removed automatically. This is not a judgment of who is better.</p>
    {analysis.status !== 'completed' && <div className="research-state research-state-warning" role="status"><AlertTriangle size={18}/><div><b>Comparison analysis not available</b><p>{analysis.message}</p></div></div>}
    {analysis.status === 'completed' && <div className="cmp-themes">{analysisThemes.map(([title, keys]) => {
      const statements = analysis.statements.filter((statement) => keys.includes(statement.category))
      return <div className="cmp-theme" key={title}>
        <h4>{title}</h4>
        {statements.length ? <StatementList statements={statements} sides={sides}/> : <p className="cmp-insufficient">Insufficient evidence for a source-supported comparison.</p>}
      </div>
    })}</div>}
  </section>
}

function ComparisonReport({ comparison }) {
  const { a, b } = comparison.candidates
  const sides = { a, b }
  const complete = comparison.comparisonStatus === 'complete'
  return <section className="candidate-research-report cmp-report" aria-labelledby="cmp-report-title">
    <div className="research-report-heading">
      <div>
        <span className="eyebrow">SIDE-BY-SIDE · SOURCE-LINKED</span>
        <h2 id="cmp-report-title">{a.candidateName} and {b.candidateName}</h2>
        <p>Comparison generated {formatDate(comparison.generatedAt)}</p>
      </div>
      <span className={`research-report-status ${complete ? 'is-success' : 'is-warning'}`}>{complete ? 'Both politicians researched' : 'Incomplete comparison'}</span>
    </div>

    {!complete && <div className="research-state research-state-warning" role="alert"><AlertTriangle size={18}/><div>
      <b>This is not a complete comparison.</b>
      <ul className="cmp-reasons">{comparison.incompleteReasons.map((reason) => <li key={reason}>{reason}</li>)}</ul>
      <p>Only the findings that were retrieved are shown. Missing findings are not evidence that something does not exist.</p>
    </div></div>}

    <div className="cmp-people"><CandidateSummary side={a}/><CandidateSummary side={b}/></div>

    <ComparisonAnalysis analysis={comparison.analysis} sides={sides}/>

    <nav className="research-jump" aria-label="Comparison categories">{comparison.categories.map((category) => <a key={category.key} href={`#cmp-${category.key}`}>{category.label} <span>{category.claimCounts.a} · {category.claimCounts.b}</span></a>)}</nav>

    <div className="research-sections">{comparison.categories.map((category) => <section className="research-section cmp-category" key={category.key} id={`cmp-${category.key}`}>
      <div className="research-section-heading"><h3>{category.label}</h3><span>{a.candidateName}: {category.claimCounts.a} · {b.candidateName}: {category.claimCounts.b}</span></div>
      {category.key === 'legalHistory' && <p className="research-legal-note"><AlertTriangle size={15}/>Statuses are what each source reported at its date. Allegations, investigations and charges are not convictions, and cases may since have been appealed, overturned or dismissed.</p>}
      {(category.possiblyOutdatedOrUndatedCounts.a + category.possiblyOutdatedOrUndatedCounts.b) > 0 && <p className="cmp-outdated-note"><AlertTriangle size={14}/> Some findings here are older than {category.key === 'legalHistory' || category.key === 'assets' ? comparison.staleAfterMonths.legalHistory : comparison.staleAfterMonths.default} months or undated and may be outdated.</p>}
      <div className="cmp-columns"><SideColumn side={a} category={category}/><SideColumn side={b} category={category}/></div>
      {(category.similarities.length > 0 || category.differences.length > 0) && <div className="cmp-findings">
        <StatementList statements={[...category.similarities, ...category.differences]} sides={sides}/>
      </div>}
      {category.evidenceNote && <p className="cmp-evidence-note"><Info size={14}/> {category.evidenceNote}</p>}
    </section>)}</div>

    <div className="cmp-sources">
      <SourcesList sources={a.report?.sources} summaryId="cmp-sources-a" title={`Sources for ${a.candidateName}`}/>
      <SourcesList sources={b.report?.sources} summaryId="cmp-sources-b" title={`Sources for ${b.candidateName}`}/>
    </div>
    {comparison.limitations?.length > 0 && <div className="research-limitations"><b>Read with context</b><ul>{comparison.limitations.map((item) => <li key={item}>{item}</li>)}</ul></div>}
    <p className="research-neutral-note">VoteLens AI does not rank politicians, declare a winner or recommend whom to vote for. Check every finding against its original source.</p>
  </section>
}

export default function ComparePage() {
  const [candidateA, setCandidateA] = useState(emptySide)
  const [candidateB, setCandidateB] = useState(emptySide)
  const [state, setState] = useState('idle')
  const [comparison, setComparison] = useState(null)
  const [error, setError] = useState(null)
  const loading = state === 'loading'

  function validate() {
    const nameA = candidateA.candidateName.trim(), nameB = candidateB.candidateName.trim()
    if (!nameA) return 'Enter a name for Politician A.'
    if (!nameB) return 'Enter a name for Politician B.'
    if (nameA.length < 2 || nameB.length < 2) return 'Each name must contain at least 2 characters.'
    const distinctProvinces = candidateA.region && candidateB.region && candidateA.region !== candidateB.region
    if (normalizeName(nameA) === normalizeName(nameB) && !distinctProvinces) return 'Politician A and Politician B appear to be the same person. Enter two different politicians.'
    return null
  }

  async function runComparison() {
    const problem = validate()
    if (problem) { setError({ message: problem }); setState('error'); return }
    setError(null)
    setComparison(null)
    setState('loading')
    try {
      const result = await compareCandidates(
        { candidateName: candidateA.candidateName.trim(), region: candidateA.region },
        { candidateName: candidateB.candidateName.trim(), region: candidateB.region },
      )
      setComparison(result)
      setState('success')
    } catch (requestError) {
      setError({ message: requestError.message || 'The comparison could not be completed. Try again later.', details: requestError.details })
      setState('error')
    }
  }

  const failedSides = error?.details?.candidates ? Object.values(error.details.candidates).filter((item) => item?.error) : []
  return <main className="page-shell">
    <div className="breadcrumb"><Link to="/">Home</Link><span aria-hidden="true">›</span> Compare</div>
    <div className="page-intro"><div className="eyebrow">COMPARE POLITICIANS · PAKISTAN</div><h1>Compare two politicians side by side.</h1><p>Each politician is researched independently from public sources. Findings are shown next to each other with their sources, plus an AI summary of documented similarities and differences.</p></div>
    <div className="research-transparency-note"><ShieldCheck size={17}/><span>No rankings, scores, winners or voting advice. AI-extracted claims are not independently verified. <Link to="/methodology">How it works</Link></span></div>

    <form className="cmp-form" onSubmit={(event) => { event.preventDefault(); if (!loading) void runComparison() }}>
      <div className="cmp-inputs">
        <CandidateInput side="a" value={candidateA} disabled={loading} onChange={(value) => { setCandidateA(value); if (state === 'error') setError(null) }}/>
        <CandidateInput side="b" value={candidateB} disabled={loading} onChange={(value) => { setCandidateB(value); if (state === 'error') setError(null) }}/>
      </div>
      <div className="cmp-form-actions">
        <button className="btn btn-primary" type="submit" disabled={loading}><GitCompareArrows size={16}/> {loading ? 'Comparing…' : 'Compare'} <ArrowRight size={16}/></button>
        <span>A comparison runs two separate research requests.</span>
      </div>
    </form>

    {error && <div className="form-error research-error" role="alert"><AlertCircle size={15}/><span>{error.message}
      {failedSides.length > 0 && <ul className="cmp-reasons">{failedSides.map((item) => <li key={item.candidateName}>{item.candidateName}: {item.error.message}</li>)}</ul>}
    </span>{candidateA.candidateName.trim() && candidateB.candidateName.trim() && <button type="button" className="text-link" onClick={() => void runComparison()}><RotateCcw size={14}/> Try again</button>}</div>}
    {loading && <ResearchProgress steps={compareProgressSteps} title="Researching both politicians… usually 15–40 seconds"/>}
    {state === 'idle' && <div className="research-empty-state"><GitCompareArrows size={22}/><div><b>Enter two politicians</b><p>Use full names. Adding a province helps when names are common. Results are generated live and kept for about 15 minutes.</p></div></div>}
    {state === 'success' && comparison && <div className="research-success-message" role="status"><CheckCircle2 size={17}/>Comparison generated for {comparison.candidates.a.candidateName} and {comparison.candidates.b.candidateName}.</div>}
    {comparison && <ComparisonReport comparison={comparison}/>}
  </main>
}
